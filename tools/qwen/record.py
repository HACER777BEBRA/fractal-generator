"""Записывает мысли Qwen4 для показа без сервера: python tools/qwen/record.py -> src/dream-qwen-data.js"""
import json
from pathlib import Path

from engine import Engine, pick_gpu

ASK = ["Что снится нейросети? Ответь одной фразой.", "Почему небо голубое? Ответь кратко.",
       "Опиши море одной фразой.", "Что такое время? Ответь одной фразой."]
WORDS = 18

if __name__ == "__main__":
    gpu, moe = pick_gpu()
    engine = Engine(gpu_layers=gpu, cpu_moe=moe)
    out = []
    for q in ASK:
        words = [{"text": e["text"], "w": e["w"]} for e in engine.generate(q, WORDS, temp=0) if not e["eog"]]
        out.append({"q": q, "words": words})
        print(q, "->", "".join(w["text"] for w in words), flush=True)
    path = Path(__file__).resolve().parents[2] / "src" / "dream-qwen-data.js"
    path.write_text("// Записанные мысли Qwen4: по 72 числа на каждый из 40 слоёв для каждого слова ответа.\n"
                    "// Файл создаёт tools/qwen/record.py, вручную не правьте.\n"
                    "window.QWEN_DREAMS = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n",
                    encoding="utf-8", newline="\n")
    print(path.stat().st_size // 1024, "КБ")
