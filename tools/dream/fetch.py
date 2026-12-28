"""Скачивает картины для обучения Сновидца из открытых собраний музеев (только общественное достояние).

Запуск: work/venv/Scripts/python fetch.py
Картины ложатся в work/paintings/<художник>/, повторный запуск докачивает недостающее.
С ключом --large качает крупные снимки для Художника в work/large/.
"""
import io
import json
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

LARGE = '--large' in sys.argv
SIDE = 3600 if LARGE else 1400
OUT = Path(__file__).parent / 'work' / ('large' if LARGE else 'paintings')
NGA = f'https://api.nga.gov/iiif/{{}}/full/!{SIDE},{SIDE}/0/default.jpg'
# Картины одного художника подобраны близкими по манере: разные манеры сеть усреднила бы в грязь
PAINTINGS = {
    'vangogh': [('nga', 'f07617e8-43ad-4954-8223-4b40dce37061'), ('nga', 'b479275a-4f8a-4702-83c2-9dcc4cbe60ce'),
                ('nga', 'bef8c58d-15ae-4649-b2ff-ae0ead24714e'), ('cma', 125249), ('cma', 135310),
                ('nga', '54ee6643-e0f9-4b92-a1d2-441e5108724d')],
    'whistler': [('met', 13269), ('met', 13223), ('nga', 'c1c74893-90dd-4f36-8201-36db7f2cf241'),
                 ('nga', 'ac936d8c-9ae1-491f-8848-421016c51c9b')],
    'monet': [('nga', '0b9cefb5-1ee4-401a-8154-8d4039191a28'), ('nga', '9eae6258-ec1c-442f-b353-a89cff510113'),
              ('nga', 'e5c0853d-e3ac-49c2-884e-c0ac3b0af597'), ('nga', '31a2c319-1d47-4119-82c1-dbe8f9ed2e58'),
              ('nga', '98e60cb0-0cd5-42ec-8e2f-373104b12e3f'),
              ('nga', '9fc88734-2f9a-4da8-8d46-2b570b201223'), ('nga', 'f339a180-c87a-446b-8605-060f7b53f1a3')],
    'turner': [('nga', '4f117b4f-4efe-4b2e-88e7-a01975003d95'), ('nga', 'c1e33e8d-ffe4-4d20-a267-87ffcf94f7ce'),
               ('nga', '4dc1a054-675f-4efa-bfcc-60d51bc3465d'), ('cma', 122351)],
    'hokusai': [('cma', 111654), ('cma', 118800), ('cma', 120239), ('cma', 106959), ('cma', 95381)],
    'klimt': [('nga', 'c9129cd8-4893-443a-ac43-8a64fdab5852'), ('met', 436819)],
    'seurat': [('nga', 'f395c5e5-6711-487e-8c1b-747c698d1ef9'), ('nga', '68979753-2414-4f87-9111-8f7566d54077'),
               ('nga', '7c815a37-b831-46dd-9530-90d98a7b7d4c')],
    'redon': [('nga', '14918d11-0824-4a85-aa84-579d9434d7dc'), ('nga', '3a66581f-ed84-47d2-994c-de44b957caef'),
              ('nga', 'f6d58869-3d3a-480d-bf1b-0eeddee012a3'), ('cma', 148753)],
    # Непохожие фактуры: чистые точки, витражи, ткани, эмаль, мраморная бумага
    'gauguin': [('nga', '4f9268d4-c250-4dd8-9bee-d08d8942b8d1'), ('nga', '9f7943f8-f2c8-4e4e-9c46-78fff42696d8'), ('cma', 149410)],
    'rousseau': [('nga', 'c6518c61-98bb-4759-9042-b4bc2ec343ef')],
    'cross': [('nga', 'b7ab66f0-1522-46e6-b6e0-128875563fbb'), ('cma', 84371)],
    'marc': [('nga', '726ce5a3-7af2-455e-a82b-21ab9cfddd31')],
    'prendergast': [('nga', '249223aa-3fd2-4591-ae57-8a472e8ba5fc')],
    'hassam': [('nga', '15f8bb8b-ad0f-49e1-9948-60e87ede6be6')],
    'signac': [('cma', 129371)],
    'glass': [('cma', 682088), ('cma', 142716)],
    'mosaic': [('cma', 144274), ('cma', 144276)],
    'morris': [('cma', 117034), ('cma', 130607), ('cma', 130609)],
    'textile': [('cma', 129346), ('cma', 107873), ('cma', 122570), ('cma', 107858), ('cma', 97626), ('cma', 136407),
                ('cma', 161699), ('cma', 151951), ('cma', 126543)],
    'marbled': [('cma', 170774)],
    'enamel': [('cma', 152818), ('cma', 154775), ('cma', 137298), ('cma', 153738)],
}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'painting-fetch/1.0'}), timeout=90) as r:
        return r.read()


def links(museum, key):
    """Адреса снимков: (имя файла, адрес, название)."""
    if museum == 'nga':
        return [(f'nga-{key[:8]}', NGA.format(key), key)]
    if museum == 'cma':
        d = json.loads(get(f'https://openaccess-api.clevelandart.org/api/artworks/{key}'))['data']
        assert d['share_license_status'] == 'CC0'
        return [(f'cma-{key}', d['images']['print' if LARGE else 'web']['url'], d['title'])]
    d = json.loads(get(f'https://collectionapi.metmuseum.org/public/collection/v1/objects/{key}'))
    assert d['isPublicDomain']
    return [(f'met-{key}', d['primaryImage'], d['title'])]


def job(item):
    artist, (museum, key) = item
    done = []
    try:
        for name, url, title in links(museum, key):
            path = OUT / artist / f'{name}.jpg'
            if not path.exists():
                im = Image.open(io.BytesIO(get(url))).convert('RGB')
                im.thumbnail((SIDE, SIDE), Image.LANCZOS)
                path.parent.mkdir(parents=True, exist_ok=True)
                im.save(path, quality=93)
            done.append(f'{artist:9} {name:14} {Image.open(path).size} {title[:60]}')
        return done
    except Exception as e:
        return done + [f'{artist:9} {museum} {key}: ОШИБКА {e}']


if __name__ == '__main__':
    with ThreadPoolExecutor(3) as pool:
        for lines in pool.map(job, [(a, p) for a, ps in PAINTINGS.items() for p in ps]):
            print(*lines, sep='\n', flush=True)
