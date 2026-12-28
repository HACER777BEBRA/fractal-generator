"""Сохраняет обученную сеть в work/dreamer.js для view.html, а с --app — в сам генератор (сцена dream-paint).

work/venv/Scripts/python export.py second --app
"""
import base64
import json
import sys
from pathlib import Path

import torch

HERE = Path(__file__).parent
saved = torch.load(HERE / 'work' / 'runs' / sys.argv[1] / 'model.pt', map_location='cpu', weights_only=True)
data = {'shape': saved['shape'], 'artists': saved['artists']}
for name in ('w1', 'b1', 'w2', 'mix', 'film'):
    data[name] = base64.b64encode(saved['state'][name].half().numpy().tobytes()).decode()
if 'artist' in saved:
    data['artist'] = saved['artist_shape'] | {k: base64.b64encode(v.half().numpy().tobytes()).decode() for k, v in saved['artist'].items()}
app = '--app' in sys.argv
path = HERE.parents[1] / 'src' / 'dream-paint-data.js' if app else HERE / 'work' / 'dreamer.js'
head = '// Веса сети для «Сон: живопись». Создаёт tools/dream/export.py, вручную не менять\n' if app else ''
path.write_text(head + 'window.DREAMER = ' + json.dumps(data) + ';\n', encoding='utf8')
print(path, f'{path.stat().st_size / 1024:.0f} КБ')
