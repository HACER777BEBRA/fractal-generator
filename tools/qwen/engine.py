"""Запуск GGUF через готовую llama.dll (сборка b13709) с перехватом состояний слоёв."""
import base64
import ctypes as C
import mmap
import os
import struct
import subprocess
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

# потоки numpy мешают потокам llama.cpp: с одним снимок слоёв втрое быстрее
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
import numpy as np  # noqa: E402

LLAMA_DIR = os.environ.get("QWEN_LLAMA", r"C:\LLM\llama-cuda-b13709")
MODEL = os.environ.get("QWEN_MODEL", r"C:\LLM\Qwen4-35B-A3B\Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf")

P, I32, U32, F32, B, SZ = C.c_void_p, C.c_int32, C.c_uint32, C.c_float, C.c_bool, C.c_size_t


def pick_gpu():
    """(слоёв на видеокарте, у скольких эксперты в ОЗУ) по свободной видеопамяти."""
    # модель занимает 5,3 ГБ при 34 и 4,4 ГБ при 36; ещё около 1 ГБ оставляем экрану и картинке
    try:
        free = int(subprocess.run(["nvidia-smi", "--query-gpu=memory.free", "--format=csv,noheader,nounits"],
                                  capture_output=True, text=True, timeout=10).stdout.split()[0])
    except (OSError, IndexError, ValueError, subprocess.SubprocessError):
        free = 0
    return (99, 34) if free >= 6300 else (99, 36) if free >= 5400 else (0, 99)


def fields(spec):
    return [(n, t) for t, names in spec for n in names.split()]


# Раскладка структур взята из заголовков llama.cpp b13709. Для другой сборки её надо сверить заново.
class ModelParams(C.Structure):
    _fields_ = fields([
        (P, "devices tensor_buft_overrides"),
        (I32, "n_gpu_layers split_mode load_mode lazy_mode main_gpu"),
        (P, "tensor_split progress_callback progress_callback_user_data kv_overrides"),
        (B, "vocab_only check_tensors use_extra_bufts no_host no_alloc load_mtp"),
    ])


class ContextParams(C.Structure):
    _fields_ = fields([
        (U32, "n_ctx n_batch n_ubatch n_seq_max n_rs_seq n_outputs_max n_outputs_max_per_seq"),
        (I32, "n_threads n_threads_batch ctx_type rope_scaling_type pooling_type attention_type flash_attn_type"),
        (F32, "rope_freq_base rope_freq_scale yarn_ext_factor yarn_attn_factor yarn_beta_fast yarn_beta_slow"),
        (U32, "yarn_orig_ctx"),
        (P, "cb_eval cb_eval_user_data"),
        (I32, "type_k type_v"),
        (SZ, "moe_cache_size"),
        (F32, "moe_cache_cpu_share"),
        (P, "kv_offload_dir abort_callback abort_callback_data"),
        (B, "embeddings offload_kqv no_perf op_offload swa_full kv_unified"),
        (P, "samplers"),
        (SZ, "n_samplers"),
        (P, "ctx_other"),
    ])


class Batch(C.Structure):
    _fields_ = fields([(I32, "n_tokens"), (P, "token embd pos n_seq_id seq_id logits")])


class Tensor(C.Structure):
    _fields_ = [
        ("type", I32), ("buffer", P), ("ne", C.c_int64 * 4), ("nb", SZ * 4), ("op", I32),
        ("op_params", I32 * 16), ("flags", I32), ("src", P * 10), ("view_src", P),
        ("view_offs", SZ), ("data", P), ("name", C.c_char * 64), ("extra", P), ("padding", C.c_char * 8),
    ]


class InitParams(C.Structure):
    _fields_ = [("mem_size", SZ), ("mem_buffer", P), ("no_alloc", B)]


class BuftOverride(C.Structure):
    _fields_ = [("pattern", C.c_char_p), ("buft", P)]


TP = C.POINTER(Tensor)
EVAL_CB = C.CFUNCTYPE(B, TP, B, P)


def read_gguf(path):
    """Метаданные и смещения тензоров из заголовка GGUF."""
    fmt = {0: "B", 1: "b", 2: "H", 3: "h", 4: "I", 5: "i", 6: "f", 7: "?", 10: "Q", 11: "q", 12: "d"}
    with open(path, "rb") as f:
        def rd(c):
            return struct.unpack("<" + c, f.read(struct.calcsize("<" + c)))[0]

        def text():
            return f.read(rd("Q")).decode("utf-8", "replace")

        def val(t):
            if t == 8:
                return text()
            if t == 9:
                et, n = rd("I"), rd("Q")
                return [val(et) for _ in range(n)]
            return rd(fmt[t])

        if f.read(4) != b"GGUF":
            raise ValueError(f"{path}: не GGUF")
        rd("I")
        n_tensors, n_kv = rd("Q"), rd("Q")
        meta = {}
        for _ in range(n_kv):
            k = text()
            meta[k] = val(rd("I"))
        tensors = {}
        for _ in range(n_tensors):
            name = text()
            dims = [rd("Q") for _ in range(rd("I"))]
            tensors[name] = (dims, rd("I"), rd("Q"))
        align = meta.get("general.alignment", 32)
        base = (f.tell() + align - 1) // align * align
    return meta, {k: (d, t, base + o) for k, (d, t, o) in tensors.items()}


class Engine:
    def __init__(self, model=MODEL, n_ctx=2048, threads=5, gpu_layers=0, cpu_moe=99):
        if gpu_layers == 0:
            os.environ["CUDA_VISIBLE_DEVICES"] = "-1"
        os.add_dll_directory(LLAMA_DIR)
        os.environ["PATH"] = LLAMA_DIR + os.pathsep + os.environ["PATH"]
        load = lambda n: C.CDLL(os.path.join(LLAMA_DIR, n), winmode=0)
        self.base, self.ggml, self.ll = load("ggml-base.dll"), load("ggml.dll"), load("llama.dll")
        self._signatures()
        self._log = C.CFUNCTYPE(None, I32, C.c_char_p, P)(self._on_log)
        self.log_lines = []
        self.ll.llama_log_set(self._log, None)
        self.ggml.ggml_backend_load_all_from_path(LLAMA_DIR.encode())
        self.ll.llama_backend_init()

        self.meta, self.tensors = read_gguf(model)
        arch = self.meta["general.architecture"]
        if arch != "qwen4exp":
            raise ValueError(f"Линза написана под qwen4exp, а не под {arch}")
        nextn = self.meta.get(arch + ".nextn_predict_layers", 0)
        self.n_layer = self.meta[arch + ".block_count"] - nextn
        self.n_embd = self.meta[arch + ".embedding_length"]
        self.hc = self.meta[arch + ".hyper_connection.count"]
        self.n_expert = self.meta[arch + ".expert_count"]
        self.eps = self.meta[arch + ".attention.layer_norm_rms_epsilon"]
        self.linear = self.meta[arch + ".attention.recurrent_layers"][: self.n_layer]

        mp = self.ll.llama_model_default_params()
        mp.n_gpu_layers = gpu_layers
        mp.load_mode = 1          # mmap: веса остаются в файле и не съедают файл подкачки
        mp.use_extra_bufts = False  # иначе llama.cpp скопирует веса в ОЗУ
        mp.load_mtp = False
        if gpu_layers and cpu_moe:
            blocks = "|".join(str(i) for i in range(min(cpu_moe, self.n_layer)))
            pat = rf"blk\.({blocks})\.ffn_(up|down|gate|gate_up)_exps".encode()
            self._ovr = (BuftOverride * 2)(BuftOverride(pat, self.base.ggml_backend_cpu_buffer_type()),
                                           BuftOverride(None, None))
            mp.tensor_buft_overrides = C.cast(self._ovr, P)
        self.model = self.ll.llama_model_load_from_file(model.encode(), mp)
        if not self.model:
            raise RuntimeError("Модель не загрузилась:\n" + "".join(self.log_lines[-15:]))
        self.vocab = self.ll.llama_model_get_vocab(self.model)
        self.n_vocab = self.ll.llama_vocab_n_tokens(self.vocab)

        cp = self.ll.llama_context_default_params()
        cp.n_ctx, cp.n_batch, cp.n_ubatch, cp.n_seq_max = n_ctx, 512, 512, 1
        cp.n_threads = cp.n_threads_batch = threads
        self._cb = EVAL_CB(self._on_eval)
        cp.cb_eval = C.cast(self._cb, P)
        self.n_ctx = n_ctx
        self.ctx = self.ll.llama_init_from_model(self.model, cp)
        if not self.ctx:
            raise RuntimeError("Контекст не создан:\n" + "".join(self.log_lines[-15:]))
        self.cap = {}
        self.cb_error = None
        self._pieces = {}
        self._init_lens(model, threads)
        self.pool = ThreadPoolExecutor(threads)
        self._init_dream(model)

    def _signatures(self):
        def sig(lib, name, res, *args):
            fn = getattr(lib, name)
            fn.restype, fn.argtypes = res, list(args)
        L, G, Bs = self.ll, self.ggml, self.base
        sig(L, "llama_log_set", None, P, P)
        sig(L, "llama_backend_init", None)
        sig(L, "llama_model_default_params", ModelParams)
        sig(L, "llama_context_default_params", ContextParams)
        sig(L, "llama_model_load_from_file", P, C.c_char_p, ModelParams)
        sig(L, "llama_init_from_model", P, P, ContextParams)
        sig(L, "llama_model_get_vocab", P, P)
        sig(L, "llama_vocab_n_tokens", I32, P)
        sig(L, "llama_vocab_is_eog", B, P, I32)
        sig(L, "llama_tokenize", I32, P, C.c_char_p, I32, P, I32, B, B)
        sig(L, "llama_token_to_piece", I32, P, I32, P, I32, I32, B)
        sig(L, "llama_batch_get_one", Batch, P, I32)
        sig(L, "llama_decode", I32, P, Batch)
        sig(L, "llama_get_logits_ith", C.POINTER(F32), P, I32)
        sig(L, "llama_get_memory", P, P)
        sig(L, "llama_memory_clear", None, P, B)
        sig(G, "ggml_backend_load_all_from_path", None, C.c_char_p)
        sig(G, "ggml_backend_init_by_type", P, I32, C.c_char_p)
        sig(G, "ggml_backend_reg_by_name", P, C.c_char_p)
        sig(Bs, "ggml_backend_reg_get_proc_address", P, P, C.c_char_p)
        sig(Bs, "ggml_backend_cpu_buffer_type", P)
        sig(Bs, "ggml_backend_tensor_get", None, TP, P, SZ, SZ)
        sig(Bs, "ggml_backend_graph_compute", I32, P, P)
        sig(Bs, "ggml_init", P, InitParams)
        sig(Bs, "ggml_set_no_alloc", None, P, B)
        sig(Bs, "ggml_new_tensor_2d", TP, P, I32, C.c_int64, C.c_int64)
        sig(Bs, "ggml_mul_mat", TP, P, TP, TP)
        sig(Bs, "ggml_new_graph", P, P)
        sig(Bs, "ggml_build_forward_expand", None, P, TP)
        sig(Bs, "ggml_row_size", SZ, I32, C.c_int64)

    def _on_log(self, level, text, _):
        self.log_lines.append((text or b"").decode("utf-8", "replace"))
        del self.log_lines[:-400]

    # ---- перехват ----
    WANT = ("l_last", "ffn_moe_probs", "ffn_moe_topk", "attn_output", "linear_attn_out", "ffn_out")

    def _on_eval(self, t, ask, _):
        try:
            x = t.contents
            name, _sep, il = x.name.decode("ascii", "replace").rpartition("-")
            if name not in self.WANT or not il.isdigit():
                return not ask
            if not ask:
                self.cap[(name, int(il))] = self._last_token(t, x, 2 if name == "l_last" else 1)
            return True
        except Exception as e:  # исключение нельзя выпускать в C
            self.cb_error = e
            return not ask

    def _last_token(self, t, x, dim):
        """Срез последнего токена: ось dim перечисляет токены."""
        dtype = {0: np.float32, 26: np.int32}[x.type]
        n0, rows = x.ne[0], (x.ne[1] if dim == 2 else 1)
        out = np.empty((rows, n0), dtype)
        start = (x.ne[dim] - 1) * x.nb[dim]
        for r in range(rows):
            self.base.ggml_backend_tensor_get(t, out[r].ctypes.data, start + r * x.nb[1], n0 * 4)
        return out if dim == 2 else out[0]

    # ---- линза ----
    def _init_lens(self, path, threads):
        self._file = open(path, "rb")
        self._mm = mmap.mmap(self._file.fileno(), 0, access=mmap.ACCESS_READ)
        self._raw = np.frombuffer(self._mm, np.uint8)

        def small(name):
            dims, typ, off = self.tensors[name]
            n = int(np.prod(dims))
            if typ == 0:
                a = np.frombuffer(self._mm, np.float32, n, off).copy()
            elif typ == 8:  # Q8_0: блок = float16 масштаб + 32 int8
                blk = np.frombuffer(self._mm, np.dtype([("d", "<f2"), ("q", "i1", 32)]), n // 32, off)
                a = (blk["q"].astype(np.float32) * blk["d"].astype(np.float32)[:, None]).ravel()
            else:
                raise ValueError(f"{name}: тип {typ} не поддержан")
            return a.reshape(dims[::-1])

        self.h_norm = small("output_hc_norm.weight").reshape(self.hc, self.n_embd)
        self.h_down = small("output_hc_down.weight")
        self.h_up = small("output_hc_up.weight")

        # словарь остаётся сжатым в файле, умножает его сам ggml
        dims, typ, off = self.tensors["output.weight"]
        self.cpu = self.ggml.ggml_backend_init_by_type(0, None)
        reg = self.ggml.ggml_backend_reg_by_name(b"CPU")
        fn = self.base.ggml_backend_reg_get_proc_address(reg, b"ggml_backend_set_n_threads")
        if fn:
            C.CFUNCTYPE(None, P, I32)(fn)(self.cpu, threads)
        size = self.n_layer * (self.n_embd + self.n_vocab) * 4 + (8 << 20)
        g = self.base.ggml_init(InitParams(size, None, False))
        self._x = self.base.ggml_new_tensor_2d(g, 0, self.n_embd, self.n_layer)
        self.base.ggml_set_no_alloc(g, True)
        w = self.base.ggml_new_tensor_2d(g, typ, *dims)
        w.contents.data = self._raw.ctypes.data + off
        self.base.ggml_set_no_alloc(g, False)
        self._y = self.base.ggml_mul_mat(g, w, self._x)
        self._graph = self.base.ggml_new_graph(g)
        self.base.ggml_build_forward_expand(self._graph, self._y)
        view = lambda t, n: np.ctypeslib.as_array(C.cast(t.contents.data, C.POINTER(F32)), (self.n_layer, n))
        self.x_in, self.y_out = view(self._x, self.n_embd), view(self._y, self.n_vocab)

    def head_mix(self, res):
        """Финальный смеситель модели (build_hc_mix, il = -1). res: [слои, потоки, n_embd]."""
        x = res / np.sqrt((res ** 2).mean(-1, keepdims=True) + self.eps) * self.h_norm
        flat = x.reshape(len(x), -1)
        lo = flat @ self.h_down.T / self.hc
        lo = lo / (1 + np.exp(np.clip(-lo, -60, 60)))
        gate = lo @ self.h_up.T
        return (flat / (1 + np.exp(np.clip(-gate, -60, 60)))).reshape(x.shape).mean(1)

    # ---- сон: состояние слоя -> веса сети, рисующей картинку ----
    DREAM = 72  # на слой: 4 матрицы 4x4 и два сдвига по 4
    CALIB = ("Утром в городе шёл дождь, и люди спешили на работу. The function returns a list of numbers: "
             "for i in range(10): print(i * 2). Почему небо голубое? Потому что свет рассеивается в воздухе. "
             "In 1969 two people walked on the Moon. Рецепт: взять муку, два яйца и щепотку соли.")

    def _init_dream(self, model):
        # у каждого слоя своя постоянная случайная проекция: одна и та же мысль всегда даёт одну и ту же картинку
        self.proj = np.random.default_rng(7).standard_normal((self.n_layer, self.n_embd, self.DREAM), np.float32)
        cache = Path(__file__).with_name("calib.npz")
        key = f"{Path(model).name}:{os.path.getsize(model)}:1"
        if cache.exists():
            with np.load(cache) as z:
                if str(z["key"]) == key:
                    self.d_mean, self.d_std = z["mean"], z["std"]
                    return
        # состояния всех слов похожи друг на друга; вычитаем обычное, чтобы картинку задавало то, чем мысль отличается
        toks = self.tokenize("<|im_start|>user\n" + self.CALIB)
        self.reset()
        seen = []
        for i, t in enumerate(toks):
            self.decode([t])
            if i >= 4:
                seen.append(self._project(self.head_mix(self._residuals())))
        self.reset()
        seen = np.stack(seen)
        self.d_mean, self.d_std = seen.mean(0), seen.std(0) + 1e-6
        np.savez(cache, key=key, mean=self.d_mean, std=self.d_std)

    def _project(self, x):
        return np.einsum("ln,lnd->ld", x, self.proj)

    def _residuals(self):
        return np.stack([self.cap[("l_last", i)] for i in range(self.n_layer)])

    def dream(self):
        """Веса для картинки: примерно N(0, 1), упакованы в int8 с шагом 1/32."""
        w = (self._project(self.x_in) - self.d_mean) / self.d_std
        return base64.b64encode(np.clip(np.round(w * 32), -127, 127).astype(np.int8).tobytes()).decode()

    def lens_logits(self):
        self.x_in[:] = self.head_mix(self._residuals())
        if self.base.ggml_backend_graph_compute(self.cpu, self._graph) != 0:
            raise RuntimeError("Линза: ошибка вычисления")
        return self.y_out

    # ---- текст ----
    def tokenize(self, text):
        raw = text.encode()
        buf = (I32 * (len(raw) + 16))()
        n = self.ll.llama_tokenize(self.vocab, raw, len(raw), buf, len(buf), False, True)
        if n < 0:
            raise RuntimeError("Токенизация не удалась")
        return list(buf[:n])

    def piece_bytes(self, tok):
        if tok not in self._pieces:
            buf = C.create_string_buffer(256)
            n = self.ll.llama_token_to_piece(self.vocab, tok, buf, 256, 0, True)
            self._pieces[tok] = buf.raw[:max(n, 0)]
        return self._pieces[tok]

    def piece(self, tok):
        return self.piece_bytes(int(tok)).decode("utf-8", "replace")

    def decode(self, toks):
        self.cap.clear()
        self.cb_error = None
        for i in range(0, len(toks), 512):
            part = toks[i:i + 512]
            arr = (I32 * len(part))(*part)
            rc = self.ll.llama_decode(self.ctx, self.ll.llama_batch_get_one(arr, len(part)))
            if rc != 0:
                raise RuntimeError(f"llama_decode вернул {rc}")
        if self.cb_error:
            raise self.cb_error
        return np.ctypeslib.as_array(self.ll.llama_get_logits_ith(self.ctx, -1), (self.n_vocab,))

    def reset(self):
        self.ll.llama_memory_clear(self.ll.llama_get_memory(self.ctx), True)

    # ---- один шаг в виде данных для картинки ----
    def snapshot(self, chosen, top=5):
        y = self.lens_logits()

        def one(i):
            row = y[i]
            m = row.max()
            d = row - m
            e = np.exp(d)
            z = float(e.sum())
            entropy = np.log(z) - float(np.dot(e, d)) / z
            near = np.flatnonzero(d > -1.5)  # полная сортировка словаря дорогая, лидеров обычно видно сразу
            if len(near) < top:
                near = np.arange(len(row))
            idx = near[np.argpartition(row[near], -top)[-top:]]
            idx = idx[np.argsort(-row[idx])]
            prob = lambda t: float(np.exp(row[t] - m) / z)
            res = self.cap[("l_last", i)]
            mixer = self.cap.get(("linear_attn_out", i), self.cap.get(("attn_output", i)))
            ffn = self.cap[("ffn_out", i)]
            rms = lambda a: float(np.sqrt((a.astype(np.float64) ** 2).mean()))
            size = rms(res) or 1.0
            ex = self.cap[("ffn_moe_topk", i)]
            pr = self.cap[("ffn_moe_probs", i)]
            return {
                "top": [[self.piece(t), round(prob(t), 4)] for t in idx],
                "p": round(prob(chosen), 5),
                "rank": int((row > row[chosen]).sum()) + 1,
                "mix": round(rms(mixer) / size, 4) if mixer is not None else None,
                "ffn": round(rms(ffn) / size, 4),
                "ex": [[int(k), round(float(pr[k]), 4)] for k in ex],
                "unc": round(float(entropy / np.log(self.n_vocab)), 4),
            }

        return list(self.pool.map(one, range(self.n_layer)))

    BRIEF = "Отвечай только на языке вопроса и коротко: два-три предложения обычным текстом, без разметки, заголовков и смайликов."

    def generate(self, prompt, max_tokens=48, temp=0.7, top_k=20, top_p=0.95, think=False, seed=None, stop=None, brief=False):
        text = f"<|im_start|>system\n{self.BRIEF}<|im_end|>\n" if brief else ""
        text += f"<|im_start|>user\n{prompt}<|im_end|>\n<|im_start|>assistant\n<think>"
        if not think:
            text += "</think>"
        toks = self.tokenize(text)
        if len(toks) + max_tokens > self.n_ctx:
            raise ValueError(f"Слишком длинно: {len(toks)} + {max_tokens} токенов при контексте {self.n_ctx}")
        rng = np.random.default_rng(seed)
        self.reset()
        for step in range(max_tokens):
            t0 = time.perf_counter()
            logits = self.decode(toks)
            t1 = time.perf_counter()
            idx = np.argpartition(logits, -top_k)[-top_k:]
            idx = idx[np.argsort(-logits[idx])]
            if temp <= 0:
                tok = int(idx[0])
            else:
                p = np.exp((logits[idx] - logits[idx[0]]).astype(np.float64) / temp)
                p /= p.sum()
                keep = np.cumsum(p) - p < top_p
                p = p * keep / (p * keep).sum()
                tok = int(rng.choice(idx, p=p))
            layers = self.snapshot(tok)
            eog = bool(self.ll.llama_vocab_is_eog(self.vocab, tok))
            yield {"i": step, "text": self.piece(tok), "bytes": list(self.piece_bytes(tok)), "layers": layers,
                   "w": self.dream(),
                   "eog": eog, "ms": round((t1 - t0) * 1000), "lens_ms": round((time.perf_counter() - t1) * 1000)}
            if eog or (stop and stop()):
                return
            toks = [tok]
