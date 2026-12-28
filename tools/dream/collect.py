"""Собирает учебник для Читателя: Qwen4 пишет разные сообщения, потом сама размечает их снами.

python collect.py write   -> work/reader/messages.jsonl
python extra.py           -> work/reader/extra.jsonl
python collect.py mark    -> work/reader/marks.npz
python collect.py mark book -> work/reader/marks-book.npz (фразы из книги, см. book.py)
"""
import json
import random
import re
import sys
import time

import numpy as np

from phrases import PAIRS
from teacher import HERE, MARKS, MOVE_PROMPT, MOVES, TAIL, Teacher, dream_prompt

OUT = HERE / 'work' / 'reader'
TOPICS = '''любовь;расставание;дружба;ссора;примирение;одиночество;ревность;свидание;свадьба;рождение ребёнка;смерть близкого;бабушка и дедушка;родители;братья и сёстры;дети;школа;экзамены;университет;работа;увольнение;начальник;деньги;долги;покупки;еда;завтрак;готовка;выпечка;фрукты и ягоды;кофе и чай;ресторан;голод;сон;бессонница;кошмары;усталость;болезнь;врач;выздоровление;спорт;футбол;победа;поражение;бег;танцы;музыка;концерт;рок;классическая музыка;песня;кино;театр;книги;стихи;сказки;рыцари и замки;драконы и магия;мифы;история;древний Египет;античность;война;мир;политика;праздник;Новый год;день рождения;каникулы;отпуск;море;пляж;корабли;рыбалка;подводный мир;река;озеро;болото;дождь;гроза;снег;метель;мороз;жара;туман;ветер;закат;рассвет;ночь;звёзды;космос;ракеты;луна;солнце;осень;весна;лето;зима;лес;горы;пустыня;джунгли;вулкан;землетрясение;пожар;потоп;катастрофа;авария;цветы;сад;деревья;огород;деревня;урожай;поле;город;метро;пробки;машины;поезд;самолёт;дорога;путешествие;Япония;Африка;Венеция;Индия;Север;кошки;собаки;птицы;лошади;дикие звери;насекомые;рыбы;математика;физика;химия;программирование;компьютер сломался;интернет;роботы;искусственный интеллект;игры на компьютере;телефон;ремонт;дом;мебель;уборка;одежда;мода;украшения;вязание и шитьё;ремесло;живопись;музей;архитектура;храм;молитва;вера;философия;время;память;детство;старость;мечты;надежда;страх;злость;гнев;радость;счастье;грусть;тоска;скука;стыд;вина;гордость;благодарность;зависть;нежность;удивление;спокойствие;медитация;хаос;порядок;тайна;приключение;опасность;погоня;преступление;полиция;тюрьма;свобода;цирк;ярмарка;шутки;мемы;сплетни;приветствие;прощание;просьба о помощи;извинение;комплимент;приказ;вопрос незнакомцу;новости;погода;планы на вечер;лень;спешка;опоздание;дедлайн;цвета;запахи;звуки;тишина'''.split(';')
STYLES = ['обычные сообщения другу в чате', 'короткие фразы из двух-четырёх слов', 'живые разговорные фразы с опечатками и сленгом', 'образные, поэтичные строки',
          'отдельные слова, по одному в строке, самые разные части речи', 'сообщения с сильным чувством', 'short everyday messages in English', 'фразы, где тема не названа прямо']
WRITE = '<|im_start|>user\nНапиши 25 очень разных сообщений. Тема: {}. Вид: {}. Каждое с новой строки, без номеров, кавычек и пояснений. Не повторяйся.' + TAIL


def talk(t, prompts, limit, temp, rng, seen):
    """Пишет ответы на все запросы сразу: за одно чтение каждый ряд получает по слову."""
    t.reset()
    memory, items, place = t.ll.llama_get_memory(t.ctx), [], {}
    for s, text in enumerate(prompts):
        line = t.tokenize(text)
        items += [(v, k, s, k == len(line) - 1) for k, v in enumerate(line)]
        place[s] = len(line)
    live, raw = list(place), {s: b'' for s in place}
    for _ in range(limit):
        rows, items = t.feed(items), []
        for s, v in zip(live, rows):
            top = np.argpartition(v, -40)[-40:]
            p = np.exp((v[top] - v[top].max()).astype(np.float64) / temp)
            p[p < p.max() * 0.03] = 0
            tok = int(rng.choice(top, p=p / p.sum()))
            if t.ll.llama_vocab_is_eog(t.vocab, tok):
                t.ll.llama_memory_seq_rm(memory, s, -1, -1)
                continue
            raw[s] += t.piece_bytes(tok)
            items.append((tok, place[s], s, True))
            place[s] += 1
        live = [i[2] for i in items]
        if not live:
            break
    return [raw[s].decode('utf8', 'ignore') for s in range(len(prompts))]


def write(minutes):
    OUT.mkdir(parents=True, exist_ok=True)
    path, rng = OUT / 'messages.jsonl', np.random.default_rng(1)
    jobs = [(a, b) for a in TOPICS for b in STYLES]
    random.Random(1).shuffle(jobs)
    t, seen, began = Teacher(seqs=24, n_ctx=10240), set(), time.time()
    with open(path, 'w', encoding='utf8') as f:
        for at in range(0, len(jobs), 24):
            part = jobs[at:at + 24]
            for (topic, style), text in zip(part, talk(t, [WRITE.format(*j) for j in part], 300, 0.95, rng, seen)):
                for line in text.split('\n')[:25]:
                    line = re.sub(r'^\s*(\d+[.)]|[-•*])\s*', '', line).strip(' "«»\t')
                    if 2 <= len(line) <= 120 and line.lower() not in seen:
                        seen.add(line.lower())
                        f.write(json.dumps(dict(text=line, topic=topic, style=STYLES.index(style)), ensure_ascii=False) + '\n')
            f.flush()
            print(f'{at + len(part)}/{len(jobs)} тем, {len(seen)} сообщений, {(time.time() - began) / 60:.1f} мин', flush=True)
            if (time.time() - began) / 60 > minutes:
                break


def mark(name=''):
    texts = [json.loads(v)['text'] for part in ([name] if name else ('messages', 'extra')) for v in open(OUT / f'{part}.jsonl', encoding='utf8')]
    random.Random(3).shuffle(texts)
    pairs = [] if name else PAIRS  # проверочные пары — только в основном учебнике
    texts = [v for p in pairs for v in p] + texts
    path, t, began = OUT / f'marks{name and "-" + name}.npz', Teacher(seqs=40, n_ctx=4096), time.time()
    # Второй порядок букв: если модель любит какую-то букву, а не сон, это сгладится. Каждое сообщение читаем
    # в одном из двух порядков, а движение размечаем у половины: так вчетверо больше разных сообщений за то же время
    orders = [list(range(40)), random.Random(4).sample(range(40), 40)]
    known = 2 * len(pairs)
    dreams, move = np.full((len(texts), 40), np.nan, np.float32), np.full((len(texts), 10), np.nan, np.float32)
    half = [np.arange(k, len(texts), 2) for k in (0, 1)]
    jobs = [(dream_prompt(orders[0]), MARKS, orders[0], half[0]), (dream_prompt(orders[1]), MARKS, orders[1], half[1]),
            (MOVE_PROMPT, MOVES, None, np.r_[:known, known:len(texts):2])]
    for k, (text, answers, order, ids) in enumerate(jobs):
        t.begin(text)
        for at in range(0, len(ids), 400):
            part = ids[at:at + 400]
            v = t.choose([texts[i] for i in part], answers)
            if order:
                dreams[np.ix_(part, order)] = v
            else:
                move[part] = v
            print(f'{k + 1}/3: {at + len(part)}/{len(ids)}, {(time.time() - began) / 60:.1f} мин', flush=True)
            np.savez(path, texts=np.array(texts), dreams=dreams, move=move)
    print('итог: размечено', len(texts), flush=True)


if __name__ == '__main__':
    write(float(sys.argv[2]) if len(sys.argv) > 2 else 22) if sys.argv[1] == 'write' else mark(*sys.argv[2:])
