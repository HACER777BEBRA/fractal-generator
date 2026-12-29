"""Обучает Ткача — маленький трансформер для сцены weaver. Учебные орнаменты придумывает сам, скачивать ничего не надо.

../dream/work/venv/Scripts/python train.py имя [шагов]          учить, снимки сети лягут в work/имя/
../dream/work/venv/Scripts/python train.py имя --save 82,271,7000   записать выбранные снимки в src/weaver-data.js
"""
import base64
import json
import math
import sys
import time
from pathlib import Path

import torch
import torch.nn.functional as F

HERE = Path(__file__).parent
SIDE, COLORS, DIM, HEADS, LAYERS, WIDE = 20, 6, 64, 4, 3, 128
CELLS = SIDE * SIDE
DEV = 'cuda' if torch.cuda.is_available() else 'cpu'

# Челнок идёт туда и обратно: чётные ряды слева направо, нечётные — справа налево
ROW = torch.arange(CELLS) // SIDE
COL = torch.where(ROW % 2 == 0, torch.arange(CELLS) % SIDE, SIDE - 1 - torch.arange(CELLS) % SIDE)


def ornaments(n):
    """Берём вдвое больше и отбрасываем однотонные и полосатые: иначе сеть полюбит гладкую ткань и простые полоски."""
    cloth, at = draw(n * 2)
    grid = torch.empty_like(cloth); grid[:, (ROW * SIDE + COL).to(DEV)] = cloth
    many = F.one_hot(grid.view(-1, SIDE, SIDE), COLORS).float()
    plain = many.mean((1, 2)).amax(-1) + many.mean(1).amax(-1).mean(1) + many.mean(2).amax(-1).mean(1)
    keep = plain.argsort()[:n]
    keep = keep[torch.randperm(n, device=DEV)]
    return cloth[keep], at[keep]


def draw(n, dev=DEV):
    """n случайных орнаментов: цвета клеток в порядке плетения и номер клетки образца, которую каждая повторяет."""
    r = lambda a, b: torch.randint(a, b, (n, 1, 1), device=dev)
    pad = 2
    y, x = torch.meshgrid(torch.arange(-pad, SIDE + pad, device=dev), torch.arange(-pad, SIDE + pad, device=dev), indexing='ij')
    kind = r(0, 6)  # сдвиг, зеркало, два зеркала, полуоборот, кирпичики с зеркалом, звёзды
    px, py = r(5, 9), r(5, 9)
    px = torch.where(kind == 0, r(4, 8), px); py = torch.where(kind == 0, r(4, 8), py)
    px = torch.where(kind == 4, px // 2 * 2, px); py = torch.where(kind == 4, r(4, 7), py)
    py = torch.where(kind == 5, px, py)
    X, Y = x[None] + r(0, 60) + 60, y[None] + r(0, 60) + 60
    X = torch.where(kind == 4, X + (Y // py) % 2 * (px // 2), X)
    u, v = X % px, Y % py
    fu, fv = torch.minimum(u, px - 1 - u), torch.minimum(v, py - 1 - v)
    here, there = v * 16 + u, (py - 1 - v) * 16 + (px - 1 - u)
    turn = torch.minimum(here, there)
    a = torch.where((kind == 1) | (kind == 2) | (kind == 4) | (kind == 5), fu, u)
    b = torch.where((kind == 2) | (kind == 5), fv, v)
    a, b = torch.where(kind == 5, torch.minimum(a, b), a), torch.where(kind == 5, torch.maximum(a, b), b)
    at = torch.where(kind == 3, turn, b * 16 + a)

    def field(blur):  # случайные холмы с той же симметрией: сглаживание её не портит
        f = torch.randn(n, 256, device=dev).gather(1, at.flatten(1)).view(n, 1, SIDE + 2 * pad, SIDE + 2 * pad)
        k = torch.tensor([[1., 2, 1], [2, 4, 2], [1, 2, 1]], device=dev)[None, None] / 16
        g = F.conv2d(f, k); h = F.conv2d(g, k)
        f, g = f[:, 0, 2:-2, 2:-2], g[:, 0, 1:-1, 1:-1]
        return torch.where(blur == 0, f, torch.where(blur == 1, g, h[:, 0]))

    f = field((torch.rand(n, 1, 1, device=dev) * 1.9 + 0.5).long())
    many = r(3, 5)  # холмы режутся на 3–4 яруса, каждому достаётся заметная доля ткани
    cuts = (torch.arange(1, 4, device=dev) + (torch.rand(n, 3, device=dev) - 0.5) * 0.6) / many[:, 0]
    cuts = cuts.clamp(max=0.97)
    ranks = f.flatten(1).sort(1).values
    levels = ranks.gather(1, (cuts * CELLS).long())
    tone = sum(((f > levels[:, i, None, None] + 1e-4) & (i < many - 1)).long() for i in range(3))
    accent = field(torch.zeros_like(kind)) > 1.4  # редкие яркие стежки
    tone = torch.where(accent & (r(0, 2) == 0), 4, tone)
    colors = torch.rand(n, COLORS, device=dev).argsort(1)
    cloth = colors.gather(1, tone.flatten(1))
    order = (ROW * SIDE + COL).to(dev)
    return cloth[:, order], at[:, pad:-pad, pad:-pad].flatten(1)[:, order]


def seen(at):
    """Клетки, чей образец уже соткан: их цвет можно узнать, если найти повтор."""
    first = torch.full((at.shape[0], 256), CELLS, device=at.device)
    first.scatter_reduce_(1, at, torch.arange(CELLS, device=at.device).expand_as(at), 'amin')
    return first.gather(1, at) < torch.arange(CELLS, device=at.device)


def wheel(row, col):
    """Поворот на угол по месту клетки (RoPE): половина чисел головы — столбец, половина — ряд."""
    size = DIM // HEADS // 4
    speed = math.pi / 2 ** torch.linspace(0.5, 4, size)
    angle = torch.cat([col[:, None] * speed, row[:, None] * speed], 1)
    return angle.cos().to(DEV), angle.sin().to(DEV)


def rotate(x, w):
    a, b = x.chunk(2, -1)
    return torch.cat([a * w[0] - b * w[1], a * w[1] + b * w[0]], -1)


def norm(x, k):
    return x * k / (x.pow(2).mean(-1, keepdim=True) + 1e-5).sqrt()


class Weaver(torch.nn.Module):
    def __init__(self):
        super().__init__()
        P = lambda *s, k=1.0: torch.nn.Parameter(torch.randn(*s) * k)
        self.color = P(COLORS + 1, DIM, k=0.5)  # последний — «ткани ещё нет»
        self.rows, self.cols = P(SIDE, DIM, k=0.3), P(SIDE, DIM, k=0.3)
        for i in range(LAYERS):
            for name in ('q', 'k', 'v'):
                self.register_parameter(f'{name}{i}', P(DIM, DIM, k=DIM ** -0.5))
            self.register_parameter(f'o{i}', P(DIM, DIM, k=DIM ** -0.5 * 0.4))
            self.register_parameter(f'a{i}', P(DIM, WIDE, k=DIM ** -0.5))
            self.register_parameter(f'b{i}', P(WIDE, DIM, k=WIDE ** -0.5 * 0.4))
            self.register_parameter(f'c{i}', torch.nn.Parameter(torch.zeros(WIDE)))
            self.register_parameter(f'n{i}', torch.nn.Parameter(torch.ones(DIM)))
            self.register_parameter(f'm{i}', torch.nn.Parameter(torch.ones(DIM)))
        self.last = torch.nn.Parameter(torch.ones(DIM))
        self.out = P(DIM, COLORS, k=0.02)
        self.ask = wheel(ROW, COL)  # вопрос — от новой клетки, ответ — от уже сотканной
        self.key = wheel(torch.cat([ROW[:1], ROW[:-1]]), torch.cat([COL[:1], COL[:-1]]))

    def forward(self, cloth):
        """cloth — цвета по порядку; ответ в позиции i предсказывает клетку i по клеткам до неё."""
        n = cloth.shape[0]
        before = torch.cat([torch.full((n, 1), COLORS, device=cloth.device), cloth[:, :-1]], 1)
        x = self.color[before] + self.rows[ROW] + self.cols[COL]
        for i in range(LAYERS):
            g = lambda s: getattr(self, f'{s}{i}')
            h = norm(x, g('n'))
            split = lambda t: t.view(n, CELLS, HEADS, -1).transpose(1, 2)
            y = F.scaled_dot_product_attention(rotate(split(h @ g('q')), self.ask), rotate(split(h @ g('k')), self.key), split(h @ g('v')), is_causal=True)
            x = x + y.transpose(1, 2).reshape(n, CELLS, DIM) @ g('o')
            x = x + F.relu(norm(x, g('m')) @ g('a') + g('c')) @ g('b')
        return norm(x, self.last) @ self.out


def torn(cloth):
    """В части примеров несколько клеток сотканы с ошибкой: повтор надо узнавать и тогда."""
    rate = (torch.rand(cloth.shape[0], 1, device=cloth.device) - 0.5).clamp(min=0) * 0.08
    return torch.where(torch.rand(cloth.shape, device=cloth.device) < rate, torch.randint_like(cloth, COLORS), cloth)


@torch.no_grad()
def exam(net, n=512):
    state = torch.get_rng_state(), torch.cuda.get_rng_state()
    torch.manual_seed(777)
    cloth, at = ornaments(n)
    torch.set_rng_state(state[0]); torch.cuda.set_rng_state(state[1])
    out, old = net(cloth), seen(at)
    ok = out.argmax(-1) == cloth
    half = torch.arange(CELLS, device=DEV) >= CELLS // 2
    return F.cross_entropy(out.flatten(0, 1), cloth.flatten()).item(), ok[old].float().mean().item(), ok[old & half].float().mean().item(), ok[~old].float().mean().item()


def train(name, steps):
    work = HERE / 'work' / name; work.mkdir(parents=True, exist_ok=True)
    torch.manual_seed(1)
    net = Weaver().to(DEV)
    print('весов', sum(p.numel() for p in net.parameters()), flush=True)
    opt = torch.optim.AdamW(net.parameters(), 3e-3, betas=(0.9, 0.98), weight_decay=0.01)
    marks = sorted({0, steps} | {round(10 * 1.35 ** i) for i in range(40) if 10 * 1.35 ** i < steps}); start = time.time()
    for step in range(steps + 1):
        if step in marks:
            torch.save(net.state_dict(), work / f'{step}.pt')
            loss, old, late, new = exam(net)
            print(f'{step:6d}  {time.time() - start:5.0f} с  ошибка {loss:.3f}  повтор {old:.3f}  во второй половине {late:.3f}  новое {new:.3f}', flush=True)
        for group in opt.param_groups:
            group['lr'] = 3e-3 * min(1, step / 300) * (0.02 + 0.98 * (0.5 + 0.5 * math.cos(math.pi * step / steps)))
        cloth, _ = ornaments(192)
        with torch.autocast(DEV, torch.bfloat16):
            out = net(torn(cloth))
        loss = F.cross_entropy(out.float().flatten(0, 1), cloth.flatten())
        opt.zero_grad(); loss.backward()
        torch.nn.utils.clip_grad_norm_(net.parameters(), 1); opt.step()


def save(name, picks, path):
    """Веса по байту на число, у каждого куска свой масштаб. Рядом — образец, по которому check.mjs сверяет расчёт в браузере."""
    shots = []
    for step in picks:
        net = Weaver().to(DEV); net.load_state_dict(torch.load(HERE / 'work' / name / f'{step}.pt', map_location=DEV, weights_only=True))
        state = net.state_dict(); raw = b''; scale = []
        with torch.no_grad():
            names = ['color', 'rows', 'cols'] + [f'{s}{i}' for i in range(LAYERS) for s in 'qkvoabcnm'] + ['last', 'out']
            for key in names:
                k = max(state[key].abs().max().item() / 127, 1e-9)
                byte = (state[key] / k).round().clamp(-127, 127)
                state[key].copy_(byte * k); raw += byte.to(torch.int8).cpu().numpy().tobytes(); scale.append(float(f'{k:.6g}'))
        loss, old, late, new = exam(net)
        print(f'{step}: ошибка {loss:.3f}, повтор {old:.3f}, во второй половине {late:.3f}, новое {new:.3f}')
        shots.append({'steps': step, 'scale': scale, 'w': base64.b64encode(raw).decode()})
        torch.manual_seed(5); cloth, _ = ornaments(1)
        with torch.no_grad():
            chance = net(cloth)[0].softmax(-1)
        (HERE / 'work' / f'sample{len(shots)}.json').write_text(json.dumps({'cloth': cloth[0].tolist(), 'chance': [[round(v, 5) for v in row] for row in chance.tolist()]}))
    path.write_text('// Веса Ткача для сцены weaver. Создаёт tools/weaver/train.py, вручную не менять\nwindow.WEAVER_DATA = ' + json.dumps(shots) + ';\n', encoding='utf8')
    print(path, f'{path.stat().st_size / 1024:.0f} КБ')


if __name__ == '__main__':
    if '--save' in sys.argv:
        save(sys.argv[1], [int(v) for v in sys.argv[3].split(',')], HERE.parents[1] / 'src' / 'weaver-data.js')
    else:
        train(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 7000)
