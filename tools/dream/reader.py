"""Учит Читателя: крошечная сеть превращает сообщение в доли снов и силу движения, как это сделала Qwen4.

work/venv/Scripts/python reader.py [--buckets 4096 --dim 48 --minutes 3]

Слово разбирается на кусочки по 3–5 букв, поэтому незнакомые формы и опечатки похожи на знакомые слова.
Номера кусочков, порядок слоёв и формат файла повторяет src/scenes-dream-paint.js.
"""
import argparse
import base64
import json
import re
import time

import numpy as np
import torch
import torch.nn.functional as F

from phrases import PAIRS
from teacher import NAMES
from train import HERE

D = 'cuda'
OUT = HERE / 'work' / 'reader'
WORDS, GRAMS = 24, 28  # сколько слов сообщения и кусочков слова читаем


def number(text, buckets):
    """FNV-1a: одинаковое число в Python и в браузере."""
    h = 2166136261
    for c in text:
        h = (h ^ ord(c)) * 16777619 & 0xffffffff
    return (h ^ h >> 15) % buckets


def grams(text, buckets):
    text = text.lower().replace('ё', 'е')
    found = re.findall(r'[a-zа-я0-9]+|[!?]+|\.{2,}|…|\)+|\(+|[\U0001f300-\U0001faff\u2600-\u27bf]', text)[:WORDS]
    result, last = [], ''
    for w in found:
        if w[0] in '!?.()':
            w = w[:3]  # «!!!!!» и «!!!» — одно и то же
        full, parts = f'<{w}>', [f'={w}']
        if last:
            parts.append(f'{last}_{w}')
        parts += [full[i:i + n] for n in (3, 4, 5) for i in range(len(full) - n + 1) if len(full) > n]
        result.append([number(p, buckets) for p in parts[:GRAMS]])
        last = w
    return result


class Reader(torch.nn.Module):
    def __init__(self, buckets, dim, hidden, outs):
        super().__init__()
        self.table = torch.nn.Parameter(torch.randn(buckets, dim + 1) * 0.1)  # последнее число — важность слова
        self.a, self.b = torch.nn.Linear(dim, hidden), torch.nn.Linear(hidden, outs)

    def forward(self, ids, drop=0.0):  # ids (B, слова, кусочки), -1 — пусто
        there = (ids >= 0).float()
        if drop:
            there = there * (torch.rand_like(there) > drop) * (torch.rand_like(there[:, :, :1]) > drop / 2)
        words = (F.embedding(ids.clamp(min=0), self.table) * there[..., None]).sum(2) / there.sum(2, keepdim=True).clamp(min=1).sqrt()
        weight = words[..., -1:].exp() * (there.sum(2, keepdim=True) > 0)
        x = (words[..., :-1] * weight).sum(1) / (weight.sum(1) + 0.3)
        return self.b(F.dropout(self.a(x).relu(), drop / 2, bool(drop)))


def pack(texts, buckets):
    ids = np.full((len(texts), WORDS, GRAMS), -1, np.int64)
    for i, text in enumerate(texts):
        for j, w in enumerate(grams(str(text), buckets)):
            ids[i, j, :len(w)] = w
    return torch.from_numpy(ids).to(D)


def save(model, a):
    """Веса для браузера: таблица кусочков по байту на число, остальное — половинной точностью. Рядом — ответы для сверки."""
    keys = dict(re.findall(r"'([^']+)': '([a-z]+)'", (HERE.parents[1] / 'src' / 'scenes-dream-paint.js').read_text(encoding='utf8')))
    text = lambda v: base64.b64encode(v.tobytes()).decode()
    st = {k: v.cpu() for k, v in model.state_dict().items()}
    scale = st['table'].abs().amax(0) / 127
    data = dict(shape=dict(buckets=a.buckets, dim=a.dim, hidden=a.hidden, dreams=[keys[n] for n in NAMES]), scale=[float(f'{v:.6g}') for v in scale],
                table=text((st['table'] / scale).round().to(torch.int8).numpy()), **{k: text(st[n].half().numpy()) for k, n in (('a', 'a.weight'), ('ab', 'a.bias'), ('b', 'b.weight'), ('bb', 'b.bias'))})
    path = HERE.parents[1] / 'src' / 'dream-reader-data.js'
    path.write_text('// Веса Читателя для «Сон: сообщение». Создаёт tools/dream/reader.py --save, вручную не менять\nwindow.READER = ' + json.dumps(data) + ';\n', encoding='utf8', newline='\n')
    say = [v for p in PAIRS for v in p] + ['Ёлка!!!!!', 'ааа... 😀 (ой)', 'x', 'very-long_word 123']
    with torch.no_grad():
        out = model(pack(say, a.buckets))
    (OUT / 'check.json').write_text(json.dumps([dict(text=t, p=p.tolist()) for t, p in zip(say, out[:, :40].softmax(-1).cpu())], ensure_ascii=False), encoding='utf8')
    print(path, f'{path.stat().st_size / 1024:.0f} КБ')


def main():
    a = argparse.ArgumentParser()
    a.add_argument('--buckets', type=int, default=4096)
    a.add_argument('--dim', type=int, default=48)
    a.add_argument('--hidden', type=int, default=96)
    a.add_argument('--minutes', type=float, default=1)
    a.add_argument('--drop', type=float, default=0.3)
    a.add_argument('--decay', type=float, default=0.0)
    a.add_argument('--save', action='store_true')
    a = a.parse_args()
    torch.manual_seed(0)
    # Основной учебник первым: в его начале лежат проверочные пары. Остальные файлы добавляют книги
    files = [np.load(f) for f in [OUT / 'marks.npz', *sorted(OUT.glob('marks-*.npz'))]]
    z = {k: np.concatenate([f[k] for f in files]) for k in ('texts', 'dreams', 'move')}
    ready = np.isfinite(z['dreams']).all(1)  # разметка могла ещё не закончиться
    texts, dreams, moves = z['texts'][ready], z['dreams'][ready], z['move'][ready]
    # Qwen4 читала сообщения при двух порядках картин, и место в списке заметно влияет на выбор. Приводим оба
    # прохода к общей частоте картин и немного придерживаем любимчиков: иначе пять снов займут половину сообщений
    turn = np.concatenate([np.arange(len(f['texts'])) % 2 for f in files])[ready]
    often = np.stack([np.log(np.exp(dreams[turn == k]).mean(0) + 1e-3) for k in (0, 1)])
    dreams = dreams - (often - often.mean(0))[turn] - 0.35 * often.mean(0)
    dreams = torch.tensor(dreams, device=D).float().log_softmax(-1)
    felt = torch.tensor(np.isfinite(moves).all(1), device=D).float()  # движение размечено не у всех
    move = torch.tensor(np.nan_to_num(moves), device=D).float()
    ids = pack(texts, a.buckets)
    pairs = PAIRS
    held = {str(v).lower() for p in pairs for v in p}
    rest = np.random.default_rng(0).permutation([i for i in range(2 * len(pairs), len(texts)) if str(texts[i]).lower() not in held])
    test, learn = torch.tensor(rest[:len(rest) // 8], device=D), torch.tensor(rest[len(rest) // 8:], device=D)
    model = Reader(a.buckets, a.dim, a.hidden, 50).to(D)
    opt = torch.optim.AdamW([dict(params=[model.table], weight_decay=a.decay), dict(params=[*model.a.parameters(), *model.b.parameters()], weight_decay=0.02)], lr=1)
    kl = lambda out, i: (F.kl_div(out[:, :40].log_softmax(-1), dreams[i], log_target=True, reduction='none').sum(-1).mean(),
                         (F.kl_div(out[:, 40:].log_softmax(-1), move[i], log_target=True, reduction='none').sum(-1) * felt[i]).sum() / felt[i].sum().clamp(min=1))

    @torch.no_grad()
    def check():
        out = torch.cat([model(ids[i]) for i in test.split(500)])
        p, q = out[:, :40].softmax(-1), dreams[test].exp()
        digits = torch.arange(10., device=D)
        top = p.topk(3).indices
        r = dict(потеря=float(kl(out, test)[0]), первый=float((p.argmax(-1) == q.argmax(-1)).float().mean()), в_тройке=float((top == q.argmax(-1, keepdim=True)).any(-1).float().mean()),
                 общее=float(torch.minimum(p, q).sum(-1).mean()), движение=float((((out[:, 40:].softmax(-1) * digits).sum(-1) - (move[test].exp() * digits).sum(-1)).abs() * felt[test]).sum() / felt[test].sum().clamp(min=1)))
        n = len(pairs)
        pp = torch.cat([model(v) for v in ids[:2 * n].split(500)])[:, :40].softmax(-1).view(n, 2, 40)
        same = torch.minimum(pp[:, 0], pp[:, 1]).sum(-1).mean()
        other = torch.minimum(pp[:, 0], pp[:, 1].roll(1, 0)).sum(-1).mean()
        t = dreams[:2 * n].exp().view(n, 2, 40)
        hit = (pp.flatten(0, 1).topk(3).indices == t.flatten(0, 1).argmax(-1, keepdim=True)).any(-1).float().mean()
        return r | dict(проверка_в_тройке=float(hit), пересказ=float(same), чужое=float(other), пересказ_у_учителя=float(torch.minimum(t[:, 0], t[:, 1]).sum(-1).mean()))

    began, step, best, keep = time.time(), 0, 9, None
    while (spent := (time.time() - began) / 60 / a.minutes) < 1:
        for g in opt.param_groups:
            g['lr'] = 4e-3 * min(1, step / 200 + 0.01) * (1 - spent)
        i = learn[torch.randint(len(learn), (512,), device=D)]
        x, y = kl(model(ids[i], a.drop), i)
        (x + 0.3 * y).backward()
        opt.step()
        opt.zero_grad()
        step += 1
        if step % 100 == 0:
            r = check()
            if step % 1000 == 0:
                print(step, round(r['потеря'], 3), flush=True)
            if r['потеря'] < best:
                best, keep = r['потеря'], {k: v.clone() for k, v in model.state_dict().items()}
    model.load_state_dict(keep)
    print(f'учёба {len(learn)}, шагов {step}, чисел {sum(p.numel() for p in model.parameters())}', {k: round(v, 3) for k, v in check().items()})
    if a.save:
        save(model, a)


if __name__ == '__main__':
    main()
