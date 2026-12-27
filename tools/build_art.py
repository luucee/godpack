#!/usr/bin/env python3
"""Crea docs/data/art.bin: un'impronta di 128 byte per ogni carta, calcolata dalle miniature TCGdex.

Uso: python3 -I tools/build_art.py <catalog.json> <cartella miniature (id.webp)> <uscita art.bin>
Servono numpy e Pillow. Le immagini non finiscono nell'app, solo le impronte.
features() deve restare identica a quella di docs/js/art.js.
"""
import json, os, sys, struct
from multiprocessing import Pool
from urllib.parse import quote
import numpy as np
from PIL import Image

GW, GH, CX, CY, BINS, DIM = 72, 100, 9, 10, 4, 128  # campioni, celle, direzioni dei contorni, byte finali


def sample(img, quad):
    """Campiona la carta (4 angoli: as, ad, bd, bs) su una griglia GW x GH, bilineare."""
    h, w = img.shape[:2]
    (x0, y0), (x1, y1), (x2, y2), (x3, y3) = quad
    dx1, dx2, dx3 = x1 - x2, x3 - x2, x0 - x1 + x2 - x3
    dy1, dy2, dy3 = y1 - y2, y3 - y2, y0 - y1 + y2 - y3
    den = dx1 * dy2 - dx2 * dy1
    g, i = (dx3 * dy2 - dx2 * dy3) / den, (dx1 * dy3 - dx3 * dy1) / den
    a, b, d, e = x1 - x0 + g * x1, x3 - x0 + i * x3, y1 - y0 + g * y1, y3 - y0 + i * y3
    U, V = np.meshgrid((np.arange(GW) + .5) / GW, (np.arange(GH) + .5) / GH)
    z = g * U + i * V + 1
    X = np.clip((a * U + b * V + x0) / z - .5, 0, w - 1.001)
    Y = np.clip((d * U + e * V + y0) / z - .5, 0, h - 1.001)
    xi, yi = X.astype(int), Y.astype(int)
    fx, fy = (X - xi)[..., None], (Y - yi)[..., None]
    p = img
    return (p[yi, xi] * (1 - fx) + p[yi, xi + 1] * fx) * (1 - fy) + (p[yi + 1, xi] * (1 - fx) + p[yi + 1, xi + 1] * fx) * fy


def features(s):
    """s: GH x GW x 3 (0..255) -> colori medi per cella + istogrammi dei contorni."""
    cells = s.reshape(CY, GH // CY, CX, GW // CX, 3).mean((1, 3))
    col = cells - cells.mean((0, 1))
    col = col / (np.sqrt((col ** 2).mean()) + 4)
    l = s @ np.array([.3, .59, .11])
    gx, gy = np.zeros_like(l), np.zeros_like(l)
    gx[1:-1, 1:-1] = l[1:-1, 2:] - l[1:-1, :-2]
    gy[1:-1, 1:-1] = l[2:, 1:-1] - l[:-2, 1:-1]
    m = np.hypot(gx, gy)
    t = np.mod(np.arctan2(gy, gx), np.pi) / np.pi * BINS
    lo = np.floor(t).astype(int) % BINS
    f = t - np.floor(t)
    H = np.zeros((GH, GW, BINS))
    yy, xx = np.mgrid[:GH, :GW]
    H[yy, xx, lo] += m * (1 - f)
    H[yy, xx, (lo + 1) % BINS] += m * f
    H = H.reshape(CY, GH // CY, CX, GW // CX, BINS).mean((1, 3))
    H = np.sqrt(H / (H.sum(2, keepdims=True) + 6))
    return np.concatenate([col.ravel() * .5, H.ravel()]).astype(np.float32)


def load(path):
    im = Image.open(path).convert('RGB')
    return np.asarray(im, np.float32)


def frame(a):
    h, w = a.shape[:2]
    return np.array([[0, 0], [w, 0], [w, h], [0, h]], float)


def fake(a, r):
    """La stessa carta come la vedrebbe la fotocamera."""
    h, w = a.shape[:2]
    q = frame(a) + r.normal(0, .008, (4, 2)) * w
    if r.random() < .3:  # bustina: il ritaglio comprende il suo margine
        q = (q - [w / 2, h / 2]) * (1 + r.uniform(.02, .06)) + [w / 2, h / 2]
    k = r.choice([1, 1, 2, 3])
    if k > 1:
        im = Image.fromarray(a.astype(np.uint8))
        a = np.asarray(im.resize((w // k, h // k), Image.BOX).resize((w, h), Image.BILINEAR), np.float32)
    s = sample(a, q)
    s = 255 * np.clip(s / 255, 0, 1) ** r.uniform(.7, 1.5) * r.uniform(.55, 1.15) * r.uniform(.85, 1.15, 3)
    Y, X = np.mgrid[:GH, :GW]
    for _ in range(r.integers(0, 3)):  # riflessi
        d = ((X - r.uniform(0, GW)) / r.uniform(8, 40)) ** 2 + ((Y - r.uniform(0, GH)) / r.uniform(8, 50)) ** 2
        s = s + (r.uniform(20, 170) * np.exp(-d))[..., None] * r.uniform(.8, 1.1, 3)
    if r.random() < .25:  # dito su un bordo
        x, y = r.choice([0, GW]), r.uniform(30, 90)
        s[((X - x) / r.uniform(5, 10)) ** 2 + ((Y - y) / r.uniform(4, 8)) ** 2 < 1] = [215, 165, 140]
    return np.clip(s + r.normal(0, r.uniform(0, 6), s.shape), 0, 255)


def work(job):
    n, path = job
    try:
        a = load(path)
        if a.shape[1] > a.shape[0]:  # carte stampate in orizzontale
            a = np.rot90(a, -1).copy()
        r = np.random.default_rng(n)
        return n, features(sample(a, frame(a))), [features(fake(a, r)) for _ in range(3)]
    except Exception as e:
        return n, None, str(e)


def weigh(Q, truth, codes):
    """Probabilità che la prima sia giusta, da somiglianza e distacco: regressione logistica su carte mai viste.
    A una su sette toglie l'impronta, come alle carte che nel catalogo non hanno immagine. Scale uguali a row() in docs/js/trust.js."""
    X, y, r = [], [], np.random.default_rng(1)
    for q in Q:
        S = q @ codes
        gone = r.random(len(S)) < 1 / 7
        S[np.flatnonzero(gone), truth[gone]] = -1
        first = S.argmax(1); top = -np.partition(-S, 1, 1)[:, :2]
        X.append(np.stack([np.ones(len(S)), (np.minimum(.95, top[:, 0]) - .7) / .15, np.clip(top[:, 0] - top[:, 1], -.1, .4) / .15], 1))
        y.append((first == truth) & ~gone)
    X, y, w = np.concatenate(X), np.concatenate(y).astype(float), np.zeros(3)
    for _ in range(30):
        p = 1 / (1 + np.exp(-X @ w))
        w += np.linalg.solve((X * (p * (1 - p))[:, None]).T @ X + np.eye(3) * 1e-3, X.T @ (y - p) - w * 1e-3)
    p = 1 / (1 + np.exp(-X @ w))
    for a in (.5, .75, .9, .95, .99):
        print(f'  sopra {a}: {(p >= a).mean():.3f} delle carte, giuste {y[p >= a].mean():.4f}')
    return w


def main(cat, thumbs, out):
    ids = [f"{s['id']}-{c[0]}" for s in json.load(open(cat))['sets'] for c in s['cards']]
    jobs = [(n, p) for n, i in enumerate(ids) if os.path.exists(p := os.path.join(thumbs, quote(i, safe="!'()*~-._") + '.webp'))]
    clean, noisy = {}, {}
    with Pool() as pool:
        for n, c, f in pool.imap_unordered(work, jobs, 64):
            if c is None: print('saltata', ids[n], f)
            else: clean[n], noisy[n] = c, f
    have = sorted(clean)
    C = np.stack([clean[n] for n in have]); N = np.stack([noisy[n] for n in have])
    mean = C.mean(0)
    train = np.arange(len(have)) % 10 != 0  # una carta su dieci resta fuori per misurare
    D = (N[train] - C[train][:, None]).reshape(-1, C.shape[1])
    Sw = D.T @ D / len(D)
    Sw += np.eye(len(Sw)) * np.trace(Sw) / len(Sw) * .15
    val, vec = np.linalg.eigh(Sw)
    white = vec / np.sqrt(val)
    Z = (C[train] - mean) @ white
    v2, u2 = np.linalg.eigh(Z.T @ Z / len(Z))
    P = white @ (u2[:, ::-1][:, :DIM] / np.maximum(v2[::-1][:DIM], 1e-6) ** .15)

    def embed(x):
        y = (x - mean) @ P
        return y / np.linalg.norm(y, axis=-1, keepdims=True)
    scale = 127 / np.abs(embed(C)).max()
    E = np.round(embed(C) * scale).astype(np.int8)
    Q = embed(N[~train][:, 0]); truth = np.flatnonzero(~train)
    S = Q @ (E.T.astype(np.float32) / scale)
    print('carte', len(have), 'di', len(ids), '- mai viste: prima', round(float((S.argmax(1) == truth).mean()), 4),
          'fra le prime 5', round(float((np.argsort(-S, 1)[:, :5] == truth[:, None]).any(1).mean()), 4))
    print('pesi di partenza per trust.js (base, disegno, distacco):', *np.round(weigh(embed(N[~train]).transpose(1, 0, 2), truth, E.T.astype(np.float32) / scale), 2))
    row = np.full(len(ids), 65535, np.uint16); row[have] = np.arange(len(have))
    with open(out, 'wb') as f:  # testata, righe, media, proiezione (int16), impronte
        ps = 32767 / np.abs(P).max()
        f.write(struct.pack('<4sIIIIff', b'ART1', len(ids), len(have), C.shape[1], DIM, scale, ps))
        f.write(row.tobytes()); f.write(b'\0' * (-len(ids) * 2 % 4))
        f.write(mean.astype('<f4').tobytes()); f.write(np.round(P * ps).astype('<i2').tobytes()); f.write(E.tobytes())
    print(out, os.path.getsize(out))


if __name__ == '__main__':
    main(*sys.argv[1:])
