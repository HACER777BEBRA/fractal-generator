"""Рисует схему трёх сетей: python scheme.py -> docs/dream.svg"""
from pathlib import Path

INK, out = '#363d4f', []
FILL = dict(white=('#fff', INK), orange=('#fdcb93', '#5a4a3a'), blue=('#dce8f6', '#5b82b0'), green=('#e6eedd', INK), red=('#f3d9da', '#b8504f'), purple=('#e0d3e8', '#9370ab'), sand=('#f5e8c4', INK),
            paint=('#fbe9d7', '#8a6a48'), dream=('#e7ecf2', '#4a5468'), read=('#eee6f2', '#7d6291'))


def text(x, y, s, size=19, weight=400, anchor='middle', extra=''):
    out.append(f'<text x="{x}" y="{y}" font-size="{size}" font-weight="{weight}" text-anchor="{anchor}" {extra}>{s}</text>')


def box(x, y, w, h, kind, *lines, size=19, r=6):
    fill, edge = FILL[kind]
    out.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" stroke="{edge}" stroke-width="2.5"/>')
    step = size * 1.22
    for i, s in enumerate(lines):
        text(x + w / 2, y + h / 2 + size * .35 + (i - (len(lines) - 1) / 2) * step, s, size if i == 0 else size - 3, 600 if i == 0 and len(lines) > 1 else 400)


def arrow(*p, dash=False, head=True):
    out.append(f'<polyline points="{" ".join(f"{x},{y}" for x, y in p)}" fill="none" stroke="{INK}" stroke-width="2.2" {"stroke-dasharray='6 6'" if dash else ""} {"marker-end='url(#a)'" if head else ""}/>')


def plus(x, y):
    out.append(f'<circle cx="{x}" cy="{y}" r="17" fill="#fff" stroke="{INK}" stroke-width="2.5"/><path d="M{x - 9} {y}h18M{x} {y - 9}v18" stroke="{INK}" stroke-width="2.5"/>')


def panel(y, h, kind, name, note, block):
    fill, edge = FILL[kind]
    out.append(f'<rect x="400" y="{y}" width="1150" height="{h}" rx="30" fill="{fill}" stroke="{edge}" stroke-width="2.5"/>')
    text(430, y + 38, name, 25, 700, 'start')
    text(430 + len(name) * 17 + 14, y + 37, note, 18, 400, 'start')
    top, bottom = block
    arrow((290, top), (400, y + 24), dash=True, head=False)
    arrow((290, bottom), (400, y + h - 24), dash=True, head=False)


# ---- слева: путь сообщения, снизу вверх ----
box(60, 110, 230, 64, 'sand', 'Экран', 'до 720p', size=22)
box(60, 270, 230, 100, 'paint', 'Художник', 'каждый кадр', size=22)
box(60, 745, 230, 100, 'dream', 'Сновидец', '30 раз в секунду', size=22)
box(60, 945, 230, 86, 'blue', 'Раскладка', 'до 4 картин на экране', size=22)
box(60, 1190, 230, 100, 'read', 'Читатель', 'один раз на сообщение', size=22)
box(60, 1405, 230, 74, 'white', 'Сообщение', '«за окном гроза»', size=22)
for a, b in ((270, 174), (745, 370), (945, 845), (1190, 1031), (1405, 1290)):
    arrow((175, a), (175, b))
text(187, 565, 'состояние:', 17, anchor='start'); text(187, 586, '16 каналов', 17, anchor='start')
text(187, 1100, 'доли картин', 17, anchor='start'); text(187, 1121, 'и движение', 17, anchor='start')
arrow((60, 1442), (28, 1442), (28, 795), (60, 795))
arrow((28, 988), (60, 988))
text(0, 0, 'начальный шум — из самих слов', 17, extra='transform="translate(19 1215) rotate(-90)"')

# ---- Художник ----
panel(90, 440, 'paint', 'Художник', 'попиксельный MLP, 18 776 параметров', (270, 370))
for y, name, note in ((180, '16 каналов клетки', 'B-сплайн, апскейл ×5'), (262, 'Изотропный шум', '4 канала'), (344, 'Шум вдоль форм', '3 канала'), (426, 'Белый шум', '1 канал')):
    box(430, y, 230, 64, 'white' if y == 180 else 'purple', name, note)
    arrow((660, y + 32), (725, y + 32))
box(725, 180, 64, 310, 'orange', '24', size=24)
for x, name in ((840, '24 → 32'), (1030, '32 → 32'), (1220, '32 → 3')):
    box(x, 300, 145, 70, 'green', 'Linear' if x == 1220 else 'Linear + ReLU', name)
    arrow((x + 72, 420), (x + 72, 370))
arrow((789, 335), (840, 335)); arrow((985, 335), (1030, 335)); arrow((1175, 335), (1220, 335)); arrow((1365, 335), (1431, 335))
box(840, 420, 525, 70, 'blue', 'Условие: смесь 8 наборов весов + FiLM', 'на картину: 8 логитов softmax и 64 числа FiLM')
arrow((545, 180), (545, 157), (1450, 157), (1450, 316)); text(1000, 149, 'residual: цвет клетки', 17)
plus(1450, 335)
box(1388, 420, 140, 70, 'sand', 'RGB', '5 × 5 на клетку'); arrow((1450, 352), (1450, 420))

# ---- Сновидец ----
panel(565, 470, 'dream', 'Сновидец', 'нейронный клеточный автомат (NCA), 135 136 параметров', (745, 845))
for y, name in ((650, 'Состояние t + 1'), (850, 'Состояние t')):
    box(430, y, 175, 84, 'white')
    text(517, y + 30, name, 18, 600)
    for i in range(4):
        out.append(f'<circle cx="{478 + i * 26}" cy="{y + 51}" r="8" fill="{("#e2574c", "#4da167", "#4a7fc1", "#fff")[i]}" stroke="{INK}" stroke-width="2"/>')
    text(517, y + 77, 'RGB + 13 скрытых', 14)
arrow((517, 734), (517, 850)); text(530, 798, 'следующий шаг', 17, anchor='start')
for x, w, kind, a, b in ((645, 165, 'orange', 'Свёртка 3 × 3', '4 ядра: 16 → 64'), (850, 135, 'orange', 'Поворот', 'градиентов'), (1025, 150, 'green', '1 × 1 + ReLU', '64 → 128'), (1215, 125, 'green', '1 × 1', '128 → 16'), (1380, 125, 'red', 'Маска', 'p = 0,5')):
    box(x, 857, w, 70, kind, a, b, size=18)
for a, b in ((605, 645), (810, 850), (985, 1025), (1175, 1215), (1340, 1380)):
    arrow((a, 892), (b, 892))
box(1025, 745, 315, 66, 'blue', 'Смесь 12 наборов весов + FiLM', '12 логитов softmax, 256 чисел FiLM', size=17)
arrow((1100, 811), (1100, 857)); arrow((1277, 811), (1277, 857))
arrow((1442, 857), (1442, 709)); plus(1442, 692); arrow((1425, 692), (605, 692))
arrow((517, 934), (517, 985), (1528, 985), (1528, 692), (1459, 692)); text(1000, 1008, 'residual-связь', 17)

# ---- Читатель ----
panel(1070, 410, 'read', 'Читатель', 'n-граммы + MLP, 210 258 параметров, дистилляция Qwen4', (1190, 1290))
for x, kind, a, b in ((430, 'purple', 'Токены', 'n-граммы, n = 3–5'), (650, 'purple', 'Эмбеддинги', 'хеш → 4096 × 49'), (870, 'orange', 'Пулинг', 'взвешенное среднее'), (1090, 'green', 'Linear + ReLU', '48 → 96'), (1310, 'green', 'Linear', '96 → 50')):
    box(x, 1300, 180, 76, kind, a, b)
    if x > 430:
        arrow((x - 40, 1338), (x, 1338))
box(1090, 1170, 180, 70, 'sand', 'Softmax: 40', 'доли картин')
box(1310, 1170, 180, 70, 'sand', 'Softmax: 10', 'сила движения')
arrow((1400, 1300), (1400, 1240)); arrow((1400, 1270), (1180, 1270), (1180, 1240))
text(520, 1408, '«гроза» →', 17); text(520, 1431, 'гро · роз · оза · гроз …', 17)
text(740, 1408, 'эмбеддинг: 48 чисел', 17); text(740, 1431, '+ логит важности', 17)
text(960, 1408, 'всё сообщение', 17); text(960, 1431, 'в одном векторе из 48', 17)

text(60, 55, '«Сон: сообщение»', 32, 700, 'start'); text(370, 54, 'как три маленькие сети превращают слова в картину', 21, 400, 'start')
svg = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1580 1510" font-family="Segoe UI, Arial, sans-serif" fill="#1d2230"><defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto">'
       f'<path d="M0 0L10 5L0 10z" fill="{INK}"/></marker></defs><rect width="1580" height="1510" fill="#fff"/>' + ''.join(out) + '</svg>')
(Path(__file__).parents[2] / 'docs' / 'dream.svg').write_text(svg, encoding='utf8')
