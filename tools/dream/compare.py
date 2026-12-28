"""Находит для снов самые похожие куски настоящих картин и собирает фото: картина, её кусок, сон.

work/venv/Scripts/python compare.py second
"""
import sys

from PIL import ImageDraw, ImageFont

import artist
import train
from train import ARTISTS, D, DREAMS, HERE, F, Image, features, run, seed_noise, torch, torchvision

SIDE, SHOW = 512, 5
torch.cuda.set_per_process_memory_fraction(0.3)  # рядом может идти обучение


def print_of(im):
    """Отпечаток куска: средние и разброс признаков на каждом слое. Места в кадре он не помнит."""
    return [torch.cat([v[0].mean(-1), v[0].std(-1)]) for v in features(im[None])]


@torch.no_grad()
def main():
    saved = torch.load(HERE / 'work' / 'runs' / sys.argv[1] / 'model.pt', map_location=D, weights_only=True)
    model, painter = artist.grown(saved), artist.Artist(len(ARTISTS), saved['shape']['channels']).to(D)
    painter.load_state_dict(saved['artist'])
    torch.manual_seed(3)
    dreams = []
    for blend in torch.eye(len(ARTISTS), device=D).split(4):
        x = run(model, seed_noise(len(blend), model.shape['channels'], 128), model.rule(blend), 400)
        dreams += [v[:, :SIDE, :SIDE] for v in painter(x[..., :104, :104], blend).clamp(0, 1).cpu()]
    crops, owner, prints = [], [], []
    for i, name in enumerate(DREAMS):
        im = train.painting('large', name, train.SHORT * artist.ZOOM)
        for _ in range(16):
            y, x = (int(torch.randint(n - SIDE, (1,))) for n in im.shape[1:])
            part = im[:, y:y + SIDE, x:x + SIDE]
            crops.append(part.cpu()), owner.append(i), prints.append(print_of(part))
    owner = torch.tensor(owner)
    real, ours = ([torch.stack(v) for v in zip(*p)] for p in (prints, [print_of(v.to(D)) for v in dreams]))
    # Каждый слой делим на обычное расстояние между картинами: 1 — похожи не больше, чем две случайные
    far = sum((lambda d, base: d / base)(torch.cdist(o, r), torch.cdist(r, r).mean()) for o, r in zip(ours, real)).cpu() / len(real)
    best, at = far.min(1)
    found = owner[at]
    print('ближе всего к своей картине:', int((found == torch.arange(len(ARTISTS))).sum()), 'из', len(ARTISTS))
    order = best.argsort().tolist()
    print('самые похожие:', [(ARTISTS[i], round(float(best[i]), 2), ARTISTS[found[i]]) for i in order[:8]])
    print('самые непохожие:', [(ARTISTS[i], round(float(best[i]), 2), ARTISTS[found[i]]) for i in order[-5:]])
    picked, makers = [], set()
    for i in order:  # не больше одной работы у художника
        maker = ARTISTS[i].split(':')[0]
        if maker not in makers and len(picked) < SHOW:
            picked.append(i), makers.add(maker)
    font, small = (ImageFont.truetype('segoeui.ttf', n) for n in (26, 20))
    page = Image.new('RGB', (3 * 440 + 40, 60 + SHOW * 480), '#14151c')
    draw = ImageDraw.Draw(page)
    for k, title in enumerate(('Картина (краски усилены, как при обучении)', 'Самый похожий кусок', 'Сон нейросети')):
        draw.text((20 + k * 440, 18), title, 'white', small)
    for row, i in enumerate(picked):
        whole = torchvision.transforms.functional.to_pil_image(train.painting('large', ARTISTS[found[i]], 900).cpu())
        whole.thumbnail((420, 420))
        y = 60 + row * 480
        page.paste(whole, (20 + (420 - whole.width) // 2, y + (420 - whole.height) // 2))
        for k, im in enumerate((crops[at[i]], dreams[i])):
            page.paste(torchvision.transforms.functional.to_pil_image(im).resize((420, 420), Image.LANCZOS), (460 + k * 440, y))
        draw.text((20, y + 424), ARTISTS[i], 'white', font)
    page.save(HERE / 'work' / 'compare.jpg', quality=93)


main()
