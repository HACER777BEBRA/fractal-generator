"""Доучивает поверх Сновидца Художника: маленькую сеть, которая рисует каждую клетку кусочком 5×5 точек.

work/venv/Scripts/python artist.py --base painter --name second --minutes 110
work/venv/Scripts/python artist.py --base second --name swirls --minutes 35 --swirl   (доучить готовую пару с вихрями)

Результат в work/runs/<имя>/: model.pt (Сновидец и Художник вместе), sheet.jpg, paintings.jpg, log.txt.
"""
import argparse
import json
import math
import time

import train
from train import ARTISTS, D, DREAMS, HERE, SHORT, F, Image, checkpoint, features, interest, run, seed_noise, style_loss, to_tensor, torch, torchvision, vivid

ZOOM = 5
RULES, HANDS, WIDE = 12, 8, 32
# Все размеры в точках, те же числа в nca.js
GRAIN = [(0, 1.5), (0, 4), (0, 9), (0.35, 2.5)]  # зерно холста: (угол, размер)
STROKES = [(14, 2), (28, 4), (8, 1.3)]  # волокна мазка: (длина, толщина)
TILE = 15  # шаг мазков: внутри одного мазка волокна прямые и лежат вдоль формы
NOISE = 256


def spline(n, device):
    """Плавное увеличение (кубический B-сплайн): в отличие от обычного не оставляет сетки по границам клеток и гасит рябь."""
    at = (torch.arange(n * ZOOM, device=device) + 0.5) / ZOOM - 0.5
    d = (at[:, None] - torch.arange(-2, n + 2, device=device)).abs()
    w = torch.where(d < 1, 2 / 3 - d * d + d ** 3 / 2, (2 - d).clamp(0) ** 3 / 6)
    w[:, 2] += w[:, :2].sum(1)
    w[:, -3] += w[:, -2:].sum(1)
    return w[:, 2:-2]


def lookup(noise, u, v):
    """Повторяющаяся таблица случайных чисел с плавным переходом, как текстура в шейдере."""
    iu, iv = u.floor(), v.floor()
    fu, fv = u - iu, v - iv
    iu, iv = iu.long(), iv.long()
    at = lambda i, j: noise[(j % NOISE) * NOISE + i % NOISE]
    return (at(iu, iv) * (1 - fu) + at(iu + 1, iv) * fu) * (1 - fv) + (at(iu, iv + 1) * (1 - fu) + at(iu + 1, iv + 1) * fu) * fv


def fibres(flow, h, w):
    """Зерно и волокна (B, 8, h, w). flow (B, 2, клетки) — куда класть мазок."""
    b, d = len(flow), flow.device
    noise = torch.rand(len(GRAIN) + len(STROKES) + 1, NOISE * NOISE, device=d) * 2 - 1
    y, x = torch.meshgrid(torch.arange(h, device=d) + 0.5, torch.arange(w, device=d) + 0.5, indexing='ij')
    shift = torch.rand(b, 2, 1, 1, device=d) * NOISE
    out = [lookup(noise[i], (x * math.cos(a) + y * math.sin(a)) / size + shift[:, 0], (y * math.cos(a) - x * math.sin(a)) / size + shift[:, 1])
           for i, (a, size) in enumerate(GRAIN)]
    ny, nx = h // TILE + 2, w // TILE + 2
    cy, cx = torch.meshgrid(torch.arange(ny, device=d) * TILE, torch.arange(nx, device=d) * TILE, indexing='ij')
    way = F.grid_sample(flow, torch.stack([cx / w * 2 - 1, cy / h * 2 - 1], -1).expand(b, -1, -1, -1), mode='bilinear', padding_mode='border', align_corners=False)
    way = way / (way.square().sum(1, keepdim=True) + 1e-6).sqrt()
    luck = torch.rand(b, 3, ny, nx, device=d)
    sums, power = [0] * (len(STROKES) + 1), 0
    jy, jx = (y / TILE).floor().long(), (x / TILE).floor().long()
    # Точку накрывают четыре соседних мазка и плавно переходят друг в друга
    for ty, tx in ((0, 0), (0, 1), (1, 0), (1, 1)):
        ky, kx = jy + ty, jx + tx
        dy, dx = y - ky * TILE, x - kx * TILE
        soft = lambda v: (lambda t: t * t * (3 - 2 * t))(1 - v.abs() / TILE)
        weight = soft(dy) * soft(dx)
        c, s, l = way[:, 0, ky, kx], way[:, 1, ky, kx], luck[:, :, ky, kx]
        along, across = dx * c + dy * s, dy * c - dx * s
        for i, (long, thin) in enumerate(STROKES):
            sums[i] = sums[i] + weight * lookup(noise[len(GRAIN) + i], along / long + l[:, 0] * NOISE, across / thin + l[:, 1] * NOISE)
        sums[-1] = sums[-1] + weight * (l[:, 2] * 2 - 1)
        power = power + weight * weight
    return torch.stack(out + [v / power.sqrt() for v in sums], 1)


class Artist(torch.nn.Module):
    """Точка экрана: 16 чисел клетки (плавно между соседями) и случайные волокна -> поправка к цвету.

    Места внутри клетки сеть не знает нарочно: иначе она рисует в каждой клетке один и тот же узор, и видна сетка.

    «Рук» несколько, но на один сон они смешиваются в одну, как правила у Сновидца: видеокарта считает только смесь.
    """

    def __init__(self, styles, channels, hands=HANDS, wide=WIDE):
        super().__init__()
        self.shape = dict(hands=hands, wide=wide, inputs=channels + 8)
        n = channels + 8
        self.d1 = torch.nn.Parameter(torch.randn(hands, wide, n) * (2 / n) ** 0.5)
        self.e1 = torch.nn.Parameter(torch.zeros(hands, wide))
        self.d2 = torch.nn.Parameter(torch.randn(hands, wide, wide) * (2 / wide) ** 0.5)
        self.e2 = torch.nn.Parameter(torch.zeros(hands, wide))
        # Почти нули: в начале обучения картинка такая же, как без Художника
        self.d3 = torch.nn.Parameter(torch.randn(hands, 3, wide) * 0.002)
        self.e3 = torch.nn.Parameter(torch.zeros(hands, 3))
        # Направление мазка: сначала вдоль границ светлого и тёмного, дальше сеть решает сама
        self.flow = torch.nn.Parameter(torch.zeros(hands, 2, channels))
        self.flow.data[:, 0, :3] = torch.tensor([0.299, 0.587, 0.114])
        self.amix = torch.nn.Parameter(torch.randn(styles, hands))
        self.afilm = torch.nn.Parameter(torch.zeros(styles, wide * 2))

    def forward(self, x, blend):
        b, c, h, w = x.shape
        mix, (scale, shift) = (blend @ self.amix).softmax(-1), (blend @ self.afilm).chunk(2, -1)
        with torch.autocast('cuda', enabled=False):
            x = x.float()
            k = torch.tensor([[-1, 0, 1], [-2, 0, 2], [-1, 0, 1]], device=x.device).float()
            gx, gy = F.conv2d(F.pad(x, (1, 1, 1, 1), 'replicate').reshape(b * c, 1, h + 2, w + 2), torch.stack([k, k.T])[:, None]).view(b, c, 2, h, w).unbind(2)
            f = torch.einsum('bk,kic->bic', mix.float(), self.flow)
            along, over = f[:, 0, :, None, None], f[:, 1, :, None, None]
            flow = torch.stack([(over * gx - along * gy).sum(1), (over * gy + along * gx).sum(1)], 1)
            big = torch.einsum('yh,bchw,xw->bcyx', spline(h, x.device), x, spline(w, x.device))
            p = torch.cat([big, fibres(flow, h * ZOOM, w * ZOOM)], 1).flatten(2)
        pick = lambda t: torch.einsum('bk,k...->b...', mix, t)
        y = torch.baddbmm(pick(self.e1)[..., None], pick(self.d1), p)
        y = (y * (1 + scale)[..., None] + shift[..., None]).relu()
        y = torch.baddbmm(pick(self.e2)[..., None], pick(self.d2), y).relu()
        y = torch.baddbmm(pick(self.e3)[..., None], pick(self.d3), y)
        return big[:, :3] + 0.5 + y.view(b, 3, h * ZOOM, w * ZOOM)


@torch.no_grad()
def close_targets(save, points=6144, crops=12, side=512, angles=(0,)):
    """Отпечатки крупных снимков. Целиком такой снимок через VGG не помещается, поэтому берём вырезки."""
    result, shown = [], []
    for name in DREAMS:
        im = train.painting('large', name, SHORT * ZOOM)
        weight, bags = interest(im), []
        for k in range(crops):
            angle = angles[k % len(angles)]
            room = side * 3 // 2 if angle else side  # с запасом, чтобы после поворота в вырезку не попали пустые углы
            y, x = (int(torch.randint(n - room, (1,))) for n in im.shape[1:])
            part, w = im[:, y:y + room, x:x + room], weight[None, None, y:y + room, x:x + room]
            if angle:
                part, w = (train.turned(v, angle)[0][:, room // 6:room // 6 + side, room // 6:room // 6 + side] for v in (part, w[0]))
                w = w[None]
            bags.append([v[0][:, torch.multinomial(F.adaptive_avg_pool2d(w, side >> max(0, i - 1)).flatten(), points // crops, replacement=True)].half()
                         for i, v in enumerate(features(part[None]))])
        shown.append(part[:, :320, :320])
        result.append([torch.cat(v, -1) for v in zip(*bags)])
    torchvision.utils.save_image(torch.stack(shown), save, nrow=4, padding=4)
    return [torch.stack(v) for v in zip(*result)]


def grown(saved):
    """Сновидец с большим числом снов и наборов правил: старое остаётся как было, новое учится рядом."""
    old, shape = saved['state'], dict(saved['shape'], styles=len(ARTISTS), rules=RULES)
    assert ARTISTS[:len(saved['artists'])] == saved['artists'], 'Новые картины надо дописывать в конец списка'
    model = train.Dreamer(**shape).to(D)
    n, r = saved['shape']['styles'], saved['shape']['rules']
    with torch.no_grad():
        for k in ('w1', 'b1', 'w2'):
            v = getattr(model, k)
            v[:r] = old[k]
            extra = old[k][torch.randint(r, (RULES - r,), device=D)]
            v[r:] = extra + torch.randn_like(extra) * old[k].std() * 0.2
        model.mix[:n] = -3
        model.mix[:n, :r] = old['mix']
        model.film[:n] = old['film']
    return model


@torch.no_grad()
def sheet(model, artist, path, swirled=False, cells=64, steps=400):
    """Сначала чистые сны, потом они же с вихрями или смеси пополам."""
    n, tiles = len(ARTISTS), []
    pure = torch.eye(n, device=D)
    with torch.random.fork_rng():
        torch.manual_seed(1)
        for i, blend in enumerate(torch.cat([pure, pure if swirled else (pure + pure.roll(-5, 0)) / 2]).split(8)):
            turn = train.swirl(128, 128, torch.rand(len(blend), 5, device=D) * 2 * math.pi, torch.full((len(blend),), 0.7, device=D)) if swirled and i * 8 >= n else None
            x = run(model, seed_noise(len(blend), model.shape['channels'], 128), model.rule(blend), steps, turn)
            tiles.append(artist(x[..., :cells, :cells], blend).clamp(0, 1))
    torchvision.utils.save_image(torch.cat(tiles), path, nrow=4, padding=4)


def main():
    a = argparse.ArgumentParser()
    a.add_argument('--base', required=True)
    a.add_argument('--name', required=True)
    a.add_argument('--minutes', type=float, default=110)
    a.add_argument('--batch', type=int, default=6)
    a.add_argument('--cells', type=int, default=52, help='сторона куска, который рисует Художник')
    a.add_argument('--swirl', action='store_true', help='доучить готовую пару: половина снов растёт с вихрями')
    a = a.parse_args()
    out = HERE / 'work' / 'runs' / a.name
    out.mkdir(parents=True, exist_ok=True)
    log = open(out / 'log.txt', 'w', encoding='utf8')

    def say(text):
        print(text, flush=True)
        print(text, file=log, flush=True)

    torch.manual_seed(0)
    n, size = len(ARTISTS), 128
    saved = torch.load(HERE / 'work' / 'runs' / a.base / 'model.pt', map_location=D, weights_only=True)
    model = grown(saved)
    channels = model.shape['channels']
    artist = Artist(n, channels).to(D)
    if a.swirl:
        artist.load_state_dict(saved['artist'])
    say(f'Художник: параметров {sum(p.numel() for p in artist.parameters())}, на точку {sum(p[0].numel() for p in (artist.d1, artist.e1, artist.d2, artist.e2, artist.d3, artist.e3, artist.flow))}')
    (out / 'labels.json').write_text(json.dumps(ARTISTS + [f'{v}, вихри' if a.swirl else f'{v} + {ARTISTS[(i + 5) % n]}' for i, v in enumerate(ARTISTS)], ensure_ascii=False), encoding='utf8')
    far, near = train.targets(), close_targets(out / 'paintings.jpg')
    if a.swirl:  # вторая половина образцов — те же картины под углами, какие бывают в вихрях
        field = train.swirl(64, 64, torch.rand(64, 5, device=D) * 2 * math.pi, torch.full((64,), 0.7, device=D)).flatten()
        angles = [float(v) for v in torch.quantile(field[::4], torch.linspace(0.04, 0.96, 12, device=D))]
        far = [torch.cat(v) for v in zip(far, train.targets(angles=angles))]
        near = [torch.cat(v) for v in zip(near, close_targets(out / 'turned.jpg', angles=angles))]
    torch.cuda.empty_cache()

    def store():
        sheet(model, artist, out / 'sheet.jpg', a.swirl)
        torch.save(dict(shape=model.shape, artists=ARTISTS, state=model.state_dict(), artist_shape=artist.shape, artist=artist.state_dict()), out / 'model.pt')

    opt = torch.optim.Adam([dict(params=model.parameters(), lr=8e-4 * (0.3 if a.swirl else 1)), dict(params=artist.parameters(), lr=2e-3 * (0.3 if a.swirl else 1))])
    base = [g['lr'] for g in opt.param_groups]
    blends = torch.eye(n, device=D).repeat(320 // n, 1)
    # Свои вихри у каждого сна из запаса. Нечётные растут без них, чтобы ползунок «Вихри» работал и на нуле
    phase, power = torch.rand(len(blends), 5, device=D) * 2 * math.pi, 0.4 + 0.6 * torch.rand(len(blends), device=D)
    power *= (torch.arange(len(blends), device=D) // n % 2 == 0) * a.swirl
    turns = lambda k: train.swirl(size, size, phase[k], power[k]) if a.swirl else None
    with torch.no_grad():
        pool = torch.cat([run(model, seed_noise(len(k), channels, size), model.rule(blends[k]), 200, turns(k)) for k in torch.arange(len(blends), device=D).split(16)])
    start, seen, shown, i = time.time(), [], 0, 0
    while True:
        spent = (time.time() - start) / 60 / a.minutes
        if spent >= 1:
            break
        for g, lr in zip(opt.param_groups, base):
            g['lr'] = lr * min(1, i / 100 + 0.01) * (1 if spent < 0.5 else 0.3 if spent < 0.8 else 0.1)
        at = torch.randperm(len(pool), device=D)[:a.batch]
        x, blend = pool[at], blends[at]
        x[:1] = seed_noise(1, channels, size)
        if torch.rand(1) < 0.5:  # рану в готовом сне сеть должна зарастить: так при показе можно подсыпать шум
            yy, xx = torch.meshgrid(*[(torch.arange(size, device=D) - int(torch.randint(size, (1,)))) % size - size // 2 for _ in 'yx'], indexing='ij')
            x[1:2] = torch.where(yy ** 2 + xx ** 2 < (size * (0.1 + 0.15 * torch.rand(1, device=D))) ** 2, seed_noise(1, channels, size), x[1:2])
        phase[at] += (torch.rand(len(at), 5, device=D) - 0.5) * 0.2  # при показе вихри тоже плывут
        turn, spun = turns(at), (power[at] > 0).float()[:, None]
        # Смеси нужны только без вихрей: в сцене картины живут рядом, а не усредняются
        pair, t = torch.randperm(n, device=D)[:2], torch.rand(1, device=D) if not a.swirl and torch.rand(1) < 0.33 else 1.0
        blend[0] = F.one_hot(pair[0], n) * t + F.one_hot(pair[1], n) * (1 - t)
        with torch.autocast('cuda', torch.bfloat16):
            rule = model.rule(blend)
            for _ in range(int(torch.randint(4, 10, (1,)))):
                x = checkpoint(run, model, x, rule, 8, turn, use_reentrant=False)
            cy, cx = (int(v) for v in torch.randint(size - a.cells + 1, (2,)))
            fine = artist(x[..., cy:cy + a.cells, cx:cx + a.cells], blend)
        want = torch.cat([blend * (1 - spun), blend * spun], 1) if a.swirl else blend
        wide, close = style_loss(x[:, :3] + 0.5, far, want).mean(), style_loss(fine.float(), near, want).mean()
        over = (x - x.clamp(-1, 1)).abs().mean() * 10 + (fine - fine.clamp(0, 1)).abs().mean()
        (wide + close + over).backward()
        for p in [*model.parameters(), *artist.parameters()]:
            p.grad /= p.grad.norm() + 1e-8
        opt.step()
        opt.zero_grad()
        pool[at], blends[at] = x.detach(), blend
        seen.append((wide.item(), close.item()))
        i += 1
        if i in (20, 100) or i % 500 == 0:
            w, c = (sum(v) / len(v) for v in zip(*seen[-200:]))
            say(f'шаг {i}, {(time.time() - start) / 60:.1f} мин, {(time.time() - start) / i:.3f} с/шаг, ошибка {c:.3f}, издали {w:.3f}, '
                f'память {torch.cuda.max_memory_allocated() / 2**30:.1f} ГБ')
        if spent * max(6, a.minutes / 5) >= shown + 1:
            shown += 1
            store()
    store()
    say(f'итог: среднее {sum(v[1] for v in seen[-200:]) / len(seen[-200:]):.3f}')


if __name__ == '__main__':
    main()
