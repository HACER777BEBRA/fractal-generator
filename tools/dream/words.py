"""Частые слова из словаря Qwen4 для учебника: python words.py -> work/reader/words.jsonl. Чем меньше номер слова, тем чаще оно в речи."""
import json
import re

from teacher import HERE  # заодно открывает путь к tools/qwen
from engine import MODEL, read_gguf

codes = [*range(33, 127), *range(161, 173), *range(174, 256)]  # запись байтов буквами, как в GPT-2
back = {chr(c): c for c in codes} | {chr(256 + i): c for i, c in enumerate(c for c in range(256) if c not in codes)}
seen, ru, en = set(), [], []
for t in read_gguf(MODEL)[0]['tokenizer.ggml.tokens']:
    try:
        w = bytes(back[c] for c in t).decode('utf8')
    except (KeyError, UnicodeDecodeError):
        continue
    if not w.startswith(' ') or (w := w[1:]).lower() in seen:
        continue
    if re.fullmatch('[а-яё]{4,}', w):
        ru.append(w)
    elif re.fullmatch('[a-z]{4,}', w):
        en.append(w)
    seen.add(w.lower())
print(len(ru), 'русских и', len(en), 'английских;', ru[1500:1530], ru[-20:], en[1000:1020])
# В словаре много обрывков вроде «разме». Обрывок — начало других слов, которого самого нет в обычных текстах
alive = {w for f in ('book', 'extra', 'messages') for v in open(HERE / 'work' / 'reader' / f'{f}.jsonl', encoding='utf8') for w in re.findall('[а-яё]+', json.loads(v)['text'].lower())}
whole = lambda w: w in alive or not (sum(v.startswith(w) for v in ru) > 1 or len(w) < 6 or re.search('[бвгджзклмнпрстфхцчшщ]$', w) and len(w) < 7)
ru = [w for w in ru if whole(w)]
print(len(ru), 'целых;', ru[1000:1040], ru[-20:])
take = ru + en[:1200]
(HERE / 'work' / 'reader' / 'words.jsonl').write_text('\n'.join(json.dumps(dict(text=w, style='word'), ensure_ascii=False) for w in take) + '\n', encoding='utf8')
print('взято', len(take))
