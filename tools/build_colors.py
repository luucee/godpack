"""Genera docs/data/colori.bin: i quattro colori dominanti di ogni illustrazione, usati solo dal sito per PC.

Uso: python3 -I tools/build_colors.py docs/data/catalog.json <cartella-miniature> docs/data/colori.bin
Le miniature sono quelle di TCGdex, una per carta con nome <id>.webp.
Formato: per ogni carta, nell'ordine del catalogo, 4 colori da 4 byte (rosso, verde, blu, peso 0-255), dal più esteso.
Quattro byte a zero: colore mancante; carta tutta a zero: immagine non disponibile.
"""
import json
import pathlib
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image

thumbs = pathlib.Path()


def lab(c):
    c = c / 255
    c = np.where(c > .04045, ((c + .055) / 1.055) ** 2.4, c / 12.92)
    m = c @ np.array([[.4122, .2119, .0883], [.5363, .6807, .2817], [.0514, .1074, .6300]])
    return np.cbrt(m) @ np.array([[.2105, 1.9780, .0259], [.7936, -2.4286, .7828], [-.0041, .4506, -.8087]])  # OKLab


def start(folder):
    global thumbs
    thumbs = pathlib.Path(folder)


def of_card(cid):
    p = thumbs / f'{cid}.webp'
    return palette(Image.open(p)) if p.exists() and p.stat().st_size >= 1500 else bytes(16)


def palette(im):
    im = im.convert('RGB')
    w, h = im.size
    im = im.crop((int(w * .1), int(h * .13), int(w * .9), int(h * .47))).resize((40, 26), Image.BOX)  # dentro il riquadro dell'illustrazione
    rgb = np.asarray(im, float).reshape(-1, 3)
    x = lab(rgb)
    k = [x[np.argmin(((x - x.mean(0)) ** 2).sum(1))]]
    for _ in range(5):
        k.append(x[np.argmax(np.min([((x - c) ** 2).sum(1) for c in k], 0))])
    k = np.array(k)
    for _ in range(12):
        a = np.argmin(((x[:, None] - k[None]) ** 2).sum(2), 1)
        k = np.array([x[a == i].mean(0) if (a == i).any() else k[i] for i in range(len(k))])
    n = np.bincount(a, minlength=len(k))
    chroma = np.hypot(k[:, 1], k[:, 2])
    best = np.argsort(-(n * (.6 + 4 * chroma)))[:4]  # un colore vivo conta anche se occupa poco
    best = best[np.argsort(-n[best])]
    o = bytearray()
    for i in best:
        c = np.median(rgb[a == i], 0) if n[i] else np.zeros(3)
        o += bytes([*(int(v) for v in c), int(round(255 * n[i] / len(x)))])
    return bytes(o)


if __name__ == '__main__':
    cat, out = json.load(open(sys.argv[1], encoding='utf-8')), sys.argv[3]
    ids = [f"{s['id']}-{c[0]}" for s in cat['sets'] for c in s['cards']]
    with ProcessPoolExecutor(initializer=start, initargs=(sys.argv[2],)) as ex:
        b = b''.join(ex.map(of_card, ids, chunksize=200))
    open(out, 'wb').write(b)
    print(len(ids), 'carte,', sum(not any(b[i:i + 16]) for i in range(0, len(b), 16)), 'senza colori,', len(b), 'byte')
