"""Режет книгу epub на короткие фразы для учебника: python -I book.py <книга.epub> [сколько] -> work/reader/book.jsonl"""
import html
import json
import random
import re
import sys
import zipfile
from pathlib import Path

z, lines = zipfile.ZipFile(sys.argv[1]), {}
for name in z.namelist():
    if not re.search(r'\.x?html?$', name):
        continue
    page = z.read(name).decode('utf8', 'ignore')
    for p in re.findall(r'<p[^>]*>(.*?)</p>', page, re.S):
        p = html.unescape(re.sub(r'<(sup|a)\b.*?</\1>|<[^>]+>', '', p, flags=re.S))
        p = re.sub(r'\[\d+\]|\s+', ' ', p)
        for v in re.split(r'(?<=[.!?…])\s+|\s[–—]\s', p):
            v = v.strip(' –—«»",;:\u00a0')
            if 2 <= len(v.split()) <= 14 and len(v) <= 100 and len(re.findall('[а-яё]', v.lower())) > len(v) * 0.6:
                lines.setdefault(v.lower(), v)
found = list(lines.values())
random.Random(7).shuffle(found)
some = found[:int(sys.argv[2]) if len(sys.argv) > 2 else 1500]
(Path(__file__).parent / 'work' / 'reader' / 'book.jsonl').write_text('\n'.join(json.dumps(dict(text=v, style='book'), ensure_ascii=False) for v in some) + '\n', encoding='utf8')
print(len(found), 'фраз, взято', len(some))
print('\n'.join(some[:20]))
