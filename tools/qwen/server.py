"""Показ с живой Qwen4: отдаёт страницу генератора, карту слоёв (/qwen) и мысли модели. Слушает только этот компьютер."""
import argparse
import ctypes
import json
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit

from engine import MODEL, Engine, pick_gpu

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
TYPES = {".js": "text/javascript; charset=utf-8", ".webp": "image/webp"}
ap = argparse.ArgumentParser()
ap.add_argument("--port", type=int, default=8765)
ap.add_argument("--threads", type=int, default=5)
ap.add_argument("--ctx", type=int, default=2048)
ap.add_argument("--gpu-layers", type=int, default=-1, help="-1 = подобрать по свободной видеопамяти, 0 = только процессор")
ap.add_argument("--cpu-moe", type=int, default=34, help="у скольких слоёв держать экспертов в ОЗУ")
ap.add_argument("--open", action="store_true", help="открыть страницу в браузере")
args = ap.parse_args()

if args.gpu_layers < 0:
    args.gpu_layers, args.cpu_moe = pick_gpu()
    print("Считает", "видеокарта" if args.gpu_layers else "процессор", flush=True)
engine = None
load_error = None
lock = threading.Lock()
last = {"id": 0, "q": "", "done": True, "words": []}  # последний ответ: его показывает сцена dream-qwen


def remember(prompt):
    global last
    last = {"id": last["id"] + 1, "q": prompt, "done": False, "words": []}
    return last


def load():
    global engine, load_error
    try:
        with lock:
            engine = Engine(MODEL, args.ctx, args.threads, args.gpu_layers, args.cpu_moe)
        print("Модель готова", flush=True)
    except Exception as e:
        load_error = str(e)
        print("Ошибка загрузки:", e, flush=True)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def reply(self, code, body, ctype="application/json; charset=utf-8"):
        body = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def local(self):
        return self.headers.get("Host", "") in (f"127.0.0.1:{args.port}", f"localhost:{args.port}")

    def do_GET(self):
        if not self.local():
            return self.reply(403, {"error": "host"})
        url = urlsplit(self.path)
        page = {"/": ROOT / "index.html", "/index.html": ROOT / "index.html", "/qwen": HERE / "map.html"}.get(url.path)
        if page:
            return self.reply(200, page.read_bytes(), "text/html; charset=utf-8")
        if url.path == "/map-dream.js":
            return self.reply(200, (HERE / "map-dream.js").read_bytes(), TYPES[".js"])
        part = url.path.split("/")
        if len(part) == 3 and part[1] in ("src", "previews"):  # только файлы страницы, без вложенных путей
            file = ROOT / part[1] / part[2]
            if file.suffix in TYPES and "\\" not in part[2] and ":" not in part[2] and file.is_file():
                return self.reply(200, file.read_bytes(), TYPES[file.suffix])
        if url.path == "/thought":
            # ?id=…&from=… — что уже есть у сцены: отдаём только новое
            q = dict(parse_qsl(url.query))
            now = last
            start = int(q["from"]) if q.get("id") == str(now["id"]) and q.get("from", "").isdigit() else 0
            return self.reply(200, {**now, "ready": bool(engine), "from": start, "words": now["words"][start:]})
        if self.path == "/info":
            if not engine:
                return self.reply(200, {"ready": False, "error": load_error})
            return self.reply(200, {"ready": True, "name": engine.meta.get("general.name"), "layers": engine.n_layer,
                                    "device": "видеокарта" if args.gpu_layers else "процессор",
                                    "experts": engine.n_expert, "linear": engine.linear})
        self.reply(404, {"error": "not found"})

    def do_POST(self):
        # JSON-тип не даёт чужим сайтам дёргать сервер из браузера без CORS-проверки
        if not self.local() or self.headers.get("Content-Type") != "application/json" or self.path != "/generate":
            return self.reply(403, {"error": "forbidden"})
        try:
            q = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
            prompt = str(q["prompt"]).strip()
            n = max(1, min(int(q.get("max_tokens", 40)), 400))
            temp = max(0.0, min(float(q.get("temp", 0.7)), 2.0))
        except (ValueError, KeyError, TypeError):
            return self.reply(400, {"error": "Неверный запрос"})
        if not engine or not prompt:
            return self.reply(409, {"error": "Модель ещё загружается" if prompt else "Пустой вопрос"})
        if not lock.acquire(timeout=5):
            return self.reply(409, {"error": "Предыдущий ответ ещё генерируется"})
        try:
            self.send_response(200)
            self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            note = remember(prompt)
            try:
                for ev in engine.generate(prompt, n, temp, think=bool(q.get("think")), brief=bool(q.get("brief"))):
                    if not ev["eog"]:
                        note["words"].append({"text": ev["text"], "w": ev["w"]})
                    self.send_line(ev)
                self.send_line({"done": True})
            except OSError:
                pass  # страница нажала «Стоп» или закрылась
            except Exception as e:
                self.send_line({"error": str(e)})
            finally:
                note["done"] = True
        finally:
            lock.release()

    def send_line(self, obj):
        self.wfile.write(json.dumps(obj, ensure_ascii=False).encode() + b"\n")
        self.wfile.flush()


if __name__ == "__main__":
    ctypes.windll.kernel32.SetPriorityClass(ctypes.c_void_p(-1), 0x4000)  # ниже обычного: не мешать играм
    srv = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    threading.Thread(target=load, daemon=True).start()
    print(f"Откройте http://127.0.0.1:{args.port}", flush=True)
    if args.open:
        webbrowser.open(f"http://127.0.0.1:{args.port}/?only=dream-qwen")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
