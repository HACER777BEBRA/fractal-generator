"""Обучает Сновидца: нейронный клеточный автомат, который выращивает из шума манеру картины.

work/venv/Scripts/python train.py --name big --minutes 60            16 снов, 8 наборов правил, 16 каналов, 128 нейронов
work/venv/Scripts/python train.py --name small --small --minutes 10  одно правило, 12 каналов, 96 нейронов

Результат в work/runs/<имя>/: model.pt, sheet.jpg (сны и смеси), paintings.jpg (образцы), log.txt.
"""
import argparse
import json
import math
import os
import time
from pathlib import Path

HERE = Path(__file__).parent
os.environ['TORCH_HOME'] = str(HERE / 'work' / 'torch')

import torch
import torch.nn.functional as F
import torchvision
from torch.utils.checkpoint import checkpoint
from PIL import Image
from torchvision.transforms.functional import to_tensor

# Каждый сон учится у одной картины: если смешать несколько, цвета гасят друг друга и манеры становятся похожи
DREAMS = {
    'Ван Гог: тополя': 'vangogh/cma-135310', 'Ван Гог: автопортрет': 'vangogh/nga-54ee6643',
    'Ван Гог: поле': 'vangogh/nga-b479275a', 'Уистлер: ноктюрн': 'whistler/met-13269',
    'Моне: мостик': 'monet/nga-0b9cefb5', 'Моне: закат': 'monet/nga-9eae6258',
    'Моне: сад': 'monet/nga-9fc88734', 'Моне: Венеция': 'monet/nga-f339a180',
    'Тёрнер: пожар': 'turner/cma-122351', 'Тёрнер: Венеция': 'turner/nga-4f117b4f',
    'Хокусай: красная Фудзи': 'hokusai/cma-111654', 'Хокусай: гроза': 'hokusai/cma-118800',
    'Климт: колыбель': 'klimt/nga-c9129cd8', 'Климт: Мэда': 'klimt/met-436819',
    'Сёра: море': 'seurat/nga-7c815a37', 'Редон: Руссель': 'redon/nga-3a66581f',
    # Дальше — непохожие фактуры. Числа — какую часть снимка брать: слева, сверху, справа, снизу
    'Гоген: у моря': ('gauguin/nga-4f9268d4', 0, .42, 1, 1), 'Гоген: стога': 'gauguin/nga-9f7943f8',
    'Руссо: джунгли': 'rousseau/nga-c6518c61', 'Кросс: облако': 'cross/cma-84371',
    'Кросс: скалы': 'cross/nga-b7ab66f0', 'Марк: ласки': 'marc/nga-726ce5a3',
    'Прендергаст: бухта': 'prendergast/nga-249223aa', 'Хассам: флаги': 'hassam/nga-15f8bb8b',
    'Синьяк: кипарисы': ('signac/cma-129371', .03, .04, .97, .96), 'Тиффани: окно': ('glass/cma-142716', .15, .25, .85, .78),
    'Витраж': ('glass/cma-682088', .55, .06, .96, .94), 'Мозаика: козерог': ('mosaic/cma-144276', .06, .06, .92, .9),
    'Моррис: тюльпаны': ('morris/cma-117034', .04, .05, .96, .95), 'Моррис: фиалки': ('morris/cma-130607', .05, .06, .95, .94),
    'Моррис: павлины': ('morris/cma-130609', .04, .04, .96, .96), 'Шаль': ('textile/cma-107873', .05, .12, .95, .84),
    'Гобелен': ('textile/cma-122570', .06, .14, .94, .86), 'Вышивка: журавль': ('textile/cma-126543', .1, .1, .9, .9),
    'Вышивка: кантха': ('textile/cma-136407', .06, .08, .94, .92), 'Бархат: гвоздики': ('textile/cma-151951', .1, .12, .9, .88),
    'Лоскутное одеяло': ('textile/cma-161699', .15, .15, .85, .85), 'Саронг': ('textile/cma-97626', .38, .1, .96, .9),
    'Изразцы': ('enamel/cma-137298', .12, .1, .88, .6), 'Эмаль: лотос': ('enamel/cma-154775', .23, .22, .77, .75),
}
ARTISTS = list(DREAMS)
D = 'cuda'
LAYERS = [1, 6, 11, 18, 25]  # выходы ReLU в VGG16: от мазка к крупному узору
SHORT = 420  # короткая сторона картины в клетках: при ней мазок ещё виден


class Dreamer(torch.nn.Module):
    """Правило клетки. Набор правил смешивается один раз на сон, поэтому на шаг их число не влияет."""

    def __init__(self, styles, channels, hidden, rules):
        super().__init__()
        self.shape = dict(styles=styles, channels=channels, hidden=hidden, rules=rules)
        self.w1 = torch.nn.Parameter(torch.randn(rules, hidden, channels * 4) * (2 / (channels * 4)) ** 0.5)
        self.b1 = torch.nn.Parameter(torch.zeros(rules, hidden))
        self.w2 = torch.nn.Parameter(torch.randn(rules, channels, hidden) * 0.002)
        # Настройка каждого художника. В полной версии эти числа будет выдавать Читатель
        self.mix = torch.nn.Parameter(torch.randn(styles, rules))
        self.film = torch.nn.Parameter(torch.zeros(styles, hidden * 2))
        k = torch.tensor([[0, 0, 0], [0, 8, 0], [0, 0, 0], [-1, 0, 1], [-2, 0, 2], [-1, 0, 1],
                          [-1, -2, -1], [0, 0, 0], [1, 2, 1], [1, 2, 1], [2, -12, 2], [1, 2, 1]]).float() / 8
        self.register_buffer('kernels', k.view(4, 1, 3, 3))

    def rule(self, blend):
        """blend: доли художников (B, styles) -> готовые веса, такие же уйдут в шейдер."""
        mix, film = (blend @ self.mix).softmax(-1), blend @ self.film
        scale, shift = film.chunk(2, -1)
        w1 = torch.einsum('br,rhi->bhi', mix, self.w1) * (1 + scale)[..., None]
        b1 = (mix @ self.b1) * (1 + scale) + shift
        return w1, b1[..., None], torch.einsum('br,rch->bch', mix, self.w2)

    def step(self, x, rule, turn=None):
        """turn (h, w) или (B, h, w) — на какой угол повёрнуто зрение клетки: при показе от этого полосы закручиваются в вихри."""
        b, c, h, w = x.shape
        p = F.pad(x, (1, 1, 1, 1), 'circular').reshape(b * c, 1, h + 2, w + 2)
        # Порядок входов: сначала все каналы одного фильтра, потом следующего. Так же в nca.js
        p = F.conv2d(p, self.kernels).view(b, c, 4, h * w).transpose(1, 2)
        if turn is not None:
            cos, sin = turn.reshape(-1, 1, h * w).cos(), turn.reshape(-1, 1, h * w).sin()
            p = torch.stack([p[:, 0], cos * p[:, 1] + sin * p[:, 2], cos * p[:, 2] - sin * p[:, 1], p[:, 3]], 1)
        p = p.reshape(b, c * 4, h * w)
        y = torch.baddbmm(rule[1], rule[0], p).relu()
        y = torch.bmm(rule[2], y).view(b, c, h, w)
        return (x + y * (torch.rand(b, 1, h, w, device=x.device) < 0.5)).clamp(-4, 4)


def swirl(h, w, phase, power):
    """Плавные поля углов (B, h, w) из пяти волн: phase (B, 5) — их сдвиг, power (B,) — сила.

    Волны целые, поэтому на краях поля нет шва. То же в nca.js и в сцене.
    """
    y, x = torch.meshgrid((torch.arange(h, device=D) + .5) / h, (torch.arange(w, device=D) + .5) / w, indexing='ij')
    total = 0
    for i, (kx, ky) in enumerate([(1, 0), (0, 1), (1, 1), (2, -1), (-1, 2)]):
        total = total + torch.sin(2 * math.pi * (kx * x + ky * y) + phase[:, i, None, None])
    return total * power[:, None, None]


def run(model, x, rule, steps, turn=None):
    for _ in range(steps):
        x = model.step(x, rule, turn)
    return x


def seed_noise(n, channels, size):
    size = size if isinstance(size, tuple) else (size, size)
    return (torch.rand(n, channels, *size, device=D) - 0.5) * 0.2


vgg = None


def features(rgb):
    """Для каждого слоя (B, каналы, точки). Нулевой слой — сам цвет, иначе VGG теряет палитру."""
    global vgg
    if vgg is None:
        vgg = torchvision.models.vgg16(weights='IMAGENET1K_V1').features[:LAYERS[-1] + 1].to(D).eval().requires_grad_(False)
        for m in vgg:
            if isinstance(m, torch.nn.ReLU):
                m.inplace = False
    mean, std = (torch.tensor(v, device=D).view(1, 3, 1, 1) for v in ([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]))
    out, x = [rgb.flatten(2) * 4], (rgb - mean) / std
    for i, m in enumerate(vgg):
        x = m(x)
        if i in LAYERS:
            out.append(x.flatten(2))
    return out


def vivid(im, chroma=0.42):
    """Растягивает контраст и доводит среднюю насыщенность до одной силы: старые картины сами по себе тусклые."""
    low, high = torch.quantile(im.mean(0).flatten()[::7], torch.tensor([0.01, 0.99], device=D))
    im = (im - low) / (high - low)
    # Общий желтоватый тон лака и бумаги убираем наполовину
    tint = im.mean((1, 2), keepdim=True)
    im = (im - (tint - tint.mean()) * 0.5).clamp(0, 1)
    for _ in range(4):  # после обрезки по краям насыщенность падает, поэтому в несколько заходов
        now = (im.amax(0) - im.amin(0)).mean()
        grey = (im * torch.tensor([0.299, 0.587, 0.114], device=D).view(3, 1, 1)).sum(0, keepdim=True)
        im = (grey + (im - grey) * (chroma / now).clamp(1, 2.5)).clamp(0, 1)
    return im


def interest(im):
    """Вес точки: цветные и фактурные места важнее пустого фона."""
    chroma = im.amax(0) - im.amin(0)
    blur = F.avg_pool2d(im[None], 15, 1, 7)[0]
    detail = F.avg_pool2d((im - blur).abs().mean(0)[None, None], 15, 1, 7)[0, 0]
    return 0.15 + chroma / chroma.mean() * 0.5 + detail / detail.mean() * 0.5


def painting(folder, name, short):
    file, *box = [DREAMS[name]] if isinstance(DREAMS[name], str) else DREAMS[name]
    im = Image.open(HERE / 'work' / folder / f'{file}.jpg')
    if box:
        im = im.crop([round(v * im.size[i % 2]) for i, v in enumerate(box)])
    k = short / min(im.size)
    im = to_tensor(im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)).to(D)
    edge = round((0.12 if 'seurat' in file else 0.033) * short)  # края листа и рамы
    return vivid(im[:, edge:-edge, edge:-edge])


def turned(im, angle):
    """Картина, повёрнутая на angle радиан, и где на ней есть краска: углы кадра после поворота пустые."""
    turn = lambda v: torchvision.transforms.functional.rotate(v, math.degrees(angle), torchvision.transforms.InterpolationMode.BILINEAR)
    full = turn(torch.ones_like(im[:1]))
    return turn(im), (-F.max_pool2d(-full[None], 31, 1, 15)[0, 0] > 0.99).float()


@torch.no_grad()
def targets(points=6144, save=None, angles=(0,)):
    """Запас признаков каждого сна: VGG по картинам проходит один раз, а не на каждом шаге.

    angles — под какими углами смотреть на картину: с вихрями сон повёрнут в каждом месте по-своему, и образец нужен такой же.
    """
    result, shown = [], []
    for name in DREAMS:
        im = painting('paintings', name, SHORT)
        shown.append(im[:, 60:252, 60:252])
        bags = []
        for angle in angles:
            part, whole = turned(im, angle) if angle else (im, torch.ones_like(im[0]))
            weight, bag = (interest(part) * whole)[None, None], []
            for i, v in enumerate(features(part[None])):
                size = [n >> (0 if i == 0 else i - 1) for n in im.shape[1:]]
                w = F.adaptive_avg_pool2d(weight, size).flatten()
                bag.append(v[0][:, torch.multinomial(w, points // len(angles), replacement=True)].half())  # половинная точность: 40 снов иначе не помещаются
            bags.append(bag)
        result.append([torch.cat(v, -1) for v in zip(*bags)])
    if save:
        torchvision.utils.save_image(torch.stack(shown), save, nrow=4, padding=4)
    return [torch.stack([r[i] for r in result]) for i in range(len(LAYERS) + 1)]


def style_loss(rgb, want, blend, points=2048, directions=96):
    """Сравнивает распределения признаков вдоль случайных направлений (sliced Wasserstein)."""
    total = 0
    for i, got in enumerate(features(rgb)):
        b, c, n = got.shape
        got = got[..., torch.randint(n, (points,), device=D)] if n != points else got
        # У смеси часть точек от одного художника, часть от другого
        who = torch.multinomial(blend, points, replacement=True)
        where = torch.randint(want[i].shape[-1], (b, points), device=D)
        ref = want[i].transpose(1, 2)[who, where].transpose(1, 2).float()
        v = F.normalize(torch.randn(c, directions, device=D), dim=0)
        a, r = (torch.einsum('bcn,cd->bdn', t, v).sort(-1).values for t in (got, ref))
        # Делим на разброс образца: иначе слои с большими числами заглушат остальные
        total = total + (((a - r) ** 2).mean((1, 2)) / (r.var(-1).mean(1) + 1e-4)) * (3 if i == 0 else 1)
    return total


@torch.no_grad()
def grow(model, blend, size=192, steps=400, seed=1):
    # Свой сид, но случайность самого обучения не сбиваем
    with torch.random.fork_rng():
        torch.manual_seed(seed)
        x, rule = seed_noise(len(blend), model.shape['channels'], size), model.rule(blend)
        x = run(model, x, rule, steps)
    return (x[:, :3] + 0.5).clamp(0, 1)


def sheet(model, path, steps=400):
    """Сначала чистые сны, потом смеси пополам."""
    n = len(ARTISTS)
    pure = torch.eye(n, device=D)
    mixed = (pure + pure.roll(-5, 0)) / 2
    im = torch.cat([grow(model, b, steps=steps) for b in torch.cat([pure, mixed]).split(8)])
    torchvision.utils.save_image(im, path, nrow=4, padding=4)


def main():
    a = argparse.ArgumentParser()
    a.add_argument('--name', required=True)
    a.add_argument('--small', action='store_true')
    a.add_argument('--minutes', type=float, default=10)
    a.add_argument('--batch', type=int, default=6)
    a.add_argument('--size', type=int, default=128)
    a.add_argument('--lr', type=float, default=1e-3)
    a = a.parse_args()
    out = HERE / 'work' / 'runs' / a.name
    out.mkdir(parents=True, exist_ok=True)
    log = open(out / 'log.txt', 'w', encoding='utf8')

    def say(text):
        print(text, flush=True)
        print(text, file=log, flush=True)

    torch.manual_seed(0)
    n = len(ARTISTS)
    model = Dreamer(n, 12, 96, 1).to(D) if a.small else Dreamer(n, 16, 128, 8).to(D)
    say(f'параметров {sum(p.numel() for p in model.parameters())}, на клетку {sum(p[0].numel() for p in (model.w1, model.b1, model.w2))}')
    want = targets(save=out / 'paintings.jpg')
    (out / 'labels.json').write_text(json.dumps(ARTISTS + [f'{a} + {ARTISTS[(i + 5) % n]}' for i, a in enumerate(ARTISTS)], ensure_ascii=False), encoding='utf8')
    opt = torch.optim.Adam(model.parameters(), a.lr)
    channels = model.shape['channels']
    pool, blends = seed_noise(256, channels, a.size), torch.eye(n, device=D).repeat(256 // n, 1)
    start, seen, shown, i = time.time(), [], 0, 0
    while True:
        spent = (time.time() - start) / 60 / a.minutes
        if spent >= 1:
            break
        for g in opt.param_groups:
            g['lr'] = a.lr * min(1, i / 100 + 0.01) * (1 if spent < 0.5 else 0.3 if spent < 0.8 else 0.1)
        at = torch.randperm(len(pool), device=D)[:a.batch]
        x, blend = pool[at], blends[at]
        # Один сон каждый раз начинаем с шума, треть новых — смеси двух художников: они тоже должны быть устойчивы
        x[:1] = seed_noise(1, channels, a.size)
        pair, t = torch.randperm(n, device=D)[:2], torch.rand(1, device=D) if torch.rand(1) < 0.33 else 1.0
        blend[0] = F.one_hot(pair[0], n) * t + F.one_hot(pair[1], n) * (1 - t)
        with torch.autocast('cuda', torch.bfloat16):
            rule = model.rule(blend)
            # История 80 шагов не помещается в 8 ГБ: храним каждый восьмой, остальные пересчитываем на обратном проходе
            for _ in range(int(torch.randint(4, 10, (1,)))):
                x = checkpoint(run, model, x, rule, 8, use_reentrant=False)
        rgb = x[:, :3] + 0.5
        loss = style_loss(rgb, want, blend)
        over = (x - x.clamp(-1, 1)).abs().mean() * 10  # без этого числа в клетках уползают за край
        (loss.mean() + over).backward()
        for p in model.parameters():
            p.grad /= p.grad.norm() + 1e-8
        opt.step()
        opt.zero_grad()
        pool[at], blends[at] = x.detach(), blend
        seen.append(loss.mean().item())
        i += 1
        if i in (20, 100) or i % 500 == 0:
            say(f'шаг {i}, {(time.time() - start) / 60:.1f} мин, {(time.time() - start) / i:.3f} с/шаг, ошибка {sum(seen[-200:]) / len(seen[-200:]):.3f}, '
                f'память {torch.cuda.max_memory_allocated() / 2**30:.1f} ГБ')
        if spent * max(6, a.minutes / 5) >= shown + 1:  # свежие картинки примерно раз в 5 минут
            shown += 1
            sheet(model, out / 'sheet.jpg')
            torch.save(dict(shape=model.shape, artists=ARTISTS, state=model.state_dict()), out / 'model.pt')
    sheet(model, out / 'sheet.jpg')
    torch.save(dict(shape=model.shape, artists=ARTISTS, state=model.state_dict()), out / 'model.pt')
    # Ошибка по художникам на свежих снах: по ней сравниваем варианты
    pure = torch.eye(n, device=D)
    with torch.no_grad():
        im = grow(model, pure, a.size)
        errors = sum(torch.cat([style_loss(i, want, p) for i, p in zip(im.split(8), pure.split(8))]) for _ in range(20)) / 20
    say('итог: ' + ', '.join(f'{k} {v:.3f}' for k, v in zip(ARTISTS, errors.tolist())) + f', среднее {errors.mean():.3f}')


if __name__ == '__main__':
    main()
