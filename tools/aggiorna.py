"""Aggiorna da solo i dati dell'app quando TCGdex aggiunge carte. Lo avvia .github/workflows/catalogo.yml due volte a settimana.

Uso: python3 -I tools/aggiorna.py <cartella cards-database>
Rifà catalogo, illustratori e classi; scarica solo le miniature che mancano e ne aggiunge impronte e colori, senza toccare
quelli esistenti. Se c'è qualcosa da pubblicare alza la versione, altrimenti rimette i file com'erano.
Le carte che TCGdex toglie restano: potrebbero essere in una collezione. Se ne spariscono troppe si ferma senza pubblicare.
Servono numpy e Pillow. Con GITHUB_OUTPUT scrive «pubblica», «versione» e «titolo».
"""
import datetime
import io
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image

here = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(here))
import build_art  # noqa: E402
import build_colors  # noqa: E402

root = here.parent
data = root / 'docs' / 'data'
LOST = 20  # carte sparite oltre le quali TCGdex ha probabilmente cambiato struttura
REFRESH = 30  # giorni dopo i quali si pubblicano anche le sole correzioni
WRONG = {'cel25cc'}  # espansioni le cui miniature su TCGdex sono di altre carte
MONTHS = 'gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre'.split()
today = datetime.date.today()


def read(name):
    return json.loads((data / name).read_text('utf-8'))


def write(name, value):
    (data / name).write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')), 'utf-8')


def ids_of(cat):
    return [f"{s['id']}-{c[0]}" for s in cat['sets'] for c in s['cards']]


def rows_of(cat):
    return {f"{s['id']}-{c[0]}": (s, c) for s in cat['sets'] for c in s['cards']}


def tool(name, *args):
    print(f'== {name}', flush=True)
    subprocess.run([sys.executable, '-I', str(here / name), *map(str, args)], check=True)


# ---------- catalogo ----------
def keep_lost(new, old):
    """Rimette nel catalogo nuovo le carte del vecchio che non ci sono più."""
    from build_catalog import sort_key
    now, before = rows_of(new), rows_of(old)
    lost = [i for i in before if i not in now]
    if len(lost) > LOST:
        raise SystemExit(f'Mi fermo: {len(lost)} carte non ci sono più, per esempio {lost[:5]}. Va guardato a mano.')
    sets = {s['id']: s for s in new['sets']}
    for i in lost:
        s, c = before[i]
        c = list(c)
        for at, table in ((2, 'rarities'), (4, 'variants')):
            v = old[table][c[at]]
            if v not in new[table]:
                new[table].append(v)
            c[at] = new[table].index(v)
        if s['id'] not in sets:
            sets[s['id']] = {**s, 'cards': []}
            new['sets'].append(sets[s['id']])
        sets[s['id']]['cards'].append(c)
        sets[s['id']]['cards'].sort(key=sort_key)
        if i in old['twins']:
            new['twins'].setdefault(i, old['twins'][i])
    new['sets'].sort(key=lambda s: s['date'], reverse=True)
    return lost


def check(cat):
    """Il contenuto arriva da fuori e nessuno lo rilegge: passa solo ciò che ha la forma attesa."""
    ids = ids_of(cat)
    bad = [i for i in ids if not re.fullmatch(r"[\w.\-!?'%]{3,40}", i)]
    bad += [s['id'] for s in cat['sets'] if not re.fullmatch(r'[\w.\-]{2,20}', s['id']) or not re.fullmatch(r'\d{4}-\d\d-\d\d', s['date']) or not re.fullmatch(r'[\w.\-]{1,20}', s['serie'])]
    bad += [c[1] for s in cat['sets'] for c in s['cards'] if re.search(r'[<>\x00-\x1f]', c[1]) or len(c[1]) > 120]
    bad += [x for s in cat['sets'] for x in (s['name'], s['serieName'] or '', s['code'] or '') if re.search(r'[<>\x00-\x1f]', x) or len(x) > 120]
    if bad or len(set(ids)) != len(ids) or len(ids) > 65000:
        raise SystemExit(f'Mi fermo: dati fuori formato {bad[:5]}, {len(ids)} carte, {len(ids) - len(set(ids))} ripetute')
    return ids


# ---------- miniature ----------
def get(url):
    """Contenuto, None se il file non esiste; solleva un errore se il sito non risponde."""
    for t in range(4):
        try:
            return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'godpack-tools'}), timeout=30).read()
        except urllib.error.HTTPError as e:
            if e.code in (403, 404, 410):
                return None
        except OSError:
            pass
        time.sleep(2 * 2 ** t)
    raise OSError(f'nessuna risposta da {url}')


def thumb(job):
    s, num = job
    for sid in dict.fromkeys((s['id'], re.sub(r'(?<=\d)(gg|tg|sv)$', '', s['id']))):  # le gallerie stanno nella cartella principale
        for lang in ('it', 'en'):
            b = get(f"https://assets.tcgdex.net/{lang}/{s['serie']}/{sid}/{urllib.parse.quote(num)}/low.webp")
            if b and len(b) >= 1500:
                try:
                    im = Image.open(io.BytesIO(b))
                    im.load()
                    if im.width * im.height < 4e6:
                        return im.convert('RGB')
                except (OSError, ValueError):
                    pass
    return None


# ---------- impronte e colori ----------
class Prints:
    """docs/data/art.bin: legge le impronte e ne aggiunge con la stessa proiezione, così le soglie imparate restano valide."""

    def __init__(self, path, ids):
        b = path.read_bytes()
        magic, n, have, dim, out = np.frombuffer(b, '<u4', 5)
        assert b[:4] == b'ART1' and n == len(ids), 'impronte di un altro catalogo'
        self.dim, self.out = int(dim), int(out)
        self.scale, self.ps = (float(x) for x in np.frombuffer(b, '<f4', 2, 20))
        at = 28
        row = np.frombuffer(b, '<u2', n, at)
        at += n * 2 + (-int(n) * 2) % 4
        self.mean = np.frombuffer(b, '<f4', dim, at)
        at += dim * 4
        self.proj = np.frombuffer(b, '<i2', dim * out, at)
        at += dim * out * 2
        codes = np.frombuffer(b, 'i1', have * out, at).reshape(have, out)
        self.of = {i: codes[r] for i, r in zip(ids, row) if r != 65535}

    def make(self, im):
        a = np.asarray(im, np.float32)
        if a.shape[1] > a.shape[0]:  # carte stampate in orizzontale
            a = np.rot90(a, -1).copy()
        y = (build_art.features(build_art.sample(a, build_art.frame(a))) - self.mean) @ (self.proj.reshape(self.dim, self.out) / self.ps)
        return np.clip(np.round(y / np.linalg.norm(y) * self.scale), -127, 127).astype(np.int8)

    def save(self, path, ids):
        have = [i for i in ids if i in self.of]
        row = np.full(len(ids), 65535, '<u2')
        at = {i: n for n, i in enumerate(ids)}
        row[[at[i] for i in have]] = np.arange(len(have))
        path.write_bytes(b'ART1' + np.array([len(ids), len(have), self.dim, self.out], '<u4').tobytes() + np.array([self.scale, self.ps], '<f4').tobytes()
                         + row.tobytes() + bytes(-len(ids) * 2 % 4) + self.mean.tobytes() + self.proj.tobytes() + np.stack([self.of[i] for i in have]).tobytes())


# ---------- illustratori, classi, Pokédex ----------
def merge_extra(old, old_ids, lost):
    """Alle carte tolte da TCGdex restano illustratore e Pokémon di prima."""
    new, cat = read('extra.json'), read('catalog.json')
    for s in cat['sets']:
        for k, c in enumerate(s['cards']):
            i = f"{s['id']}-{c[0]}"
            if i in lost:
                r = old['sets'][s['id']][old_ids[s['id']][c[0]]]
                r = r if isinstance(r, list) else [r]
                who = old['names'][r[0]] if r[0] >= 0 else None
                if who and who not in new['names']:
                    new['names'].append(who)
                r = [new['names'].index(who) if who else -1, *r[1:]]
                new['sets'][s['id']][k] = r if len(r) > 1 else r[0]
    write('extra.json', new)
    return new


def merge_classes(old, old_ids):
    """Le classi delle carte già note sono state controllate con altre fonti: restano. Alle nuove si applicano le regole."""
    new, cat, out = read('classi.json'), read('catalog.json'), {}
    pos = {s['id']: {c[0]: k for k, c in enumerate(s['cards'])} for s in cat['sets']}
    for k in dict.fromkeys([*old, *new]):
        v = {}
        for s in cat['sets']:
            was = old_ids.get(s['id'], {})
            num = {n: c for c, n in was.items()}
            l = {pos[s['id']][num[n]] for n in old.get(k, {}).get(s['id'], [])} | {n for n in new.get(k, {}).get(s['id'], []) if s['cards'][n][0] not in was}
            if l:
                v[s['id']] = sorted(l)
        if v:
            out[k] = v
    write('classi.json', out)


def pokedex(extra):
    """Pokémon mai visti (una generazione nuova): rifà la scheda da PokeAPI. Se non ci riesce il sito mostra solo il numero."""
    seen = {d for rows in extra['sets'].values() for r in rows if isinstance(r, list) for d in r[1:]}
    old = read('pokedex.json')
    miss = {d for d in seen if str(d) not in old['species']}
    if not miss:
        return
    print('Pokémon nuovi:', sorted(miss))
    raw = (data / 'pokedex.json').read_bytes()
    with tempfile.TemporaryDirectory() as t:
        try:
            subprocess.run(['git', 'clone', '-q', '--depth', '1', '--filter=blob:none', '--sparse', 'https://github.com/PokeAPI/pokeapi.git', t], check=True, timeout=300)
            subprocess.run(['git', '-C', t, 'sparse-checkout', 'set', 'data/v2/csv'], check=True, timeout=300)
            tool('build_pokedex.py', pathlib.Path(t) / 'data' / 'v2' / 'csv')
            if set(old['species']) - set(read('pokedex.json')['species']):
                raise ValueError('mancano Pokémon che prima c’erano')
        except (subprocess.SubprocessError, OSError, ValueError) as e:
            print('Pokédex non aggiornato:', e)
            (data / 'pokedex.json').write_bytes(raw)


# ---------- versione e README ----------
def bump():
    f, w = root / 'docs' / 'js' / 'version.js', root / 'docs' / 'sw.js'
    t = f.read_text('utf-8')
    v = re.search(r"VERSION = '(\d+)\.(\d+)\.(\d+)'", t)
    old, new = '.'.join(v.groups()), f'{v[1]}.{v[2]}.{int(v[3]) + 1}'
    t = t.replace(f"VERSION = '{old}'", f"VERSION = '{new}'")
    f.write_text(re.sub(r"DATE = '[^']*'", f"DATE = '{today.day} {MONTHS[today.month - 1]} {today.year}'", t), 'utf-8')
    w.write_text(w.read_text('utf-8').replace(f'godpack-{old}', f'godpack-{new}'), 'utf-8')
    return new


def readme(cat, prints):
    cards = [c for s in cat['sets'] for c in s['cards']]
    dot = lambda n: f'{n:,}'.replace(',', '.')
    many = lambda c: len(cat['variants'][c[4]]) > 1 and (not isinstance(c[5], list) or len(set(c[5])) < len(c[5]))
    n, blind = dot(len(cards)), dot(len(cards) - len(prints))
    f = root / 'README.md'
    t = f.read_text('utf-8')
    for a, b in ((r'(catalogo TCGdex \()[\d.]+( carte)', n), (r'(\n- )[\d.]+( carte non hanno un)', blind), (r'(\n- )[\d.]+( sono presenti solo in inglese)', dot(sum(not c[6] for c in cards))),
                 (r'(\n- )[\d.]+( non sono collegate a Cardmarket)', dot(sum(not (any(c[5]) if isinstance(c[5], list) else c[5]) for c in cards))),
                 (r'(senza prezzo; in )[\d.]+( )', dot(sum(map(many, cards)))), (r'(immagini per le )[\d.]+( carte)', blind)):
        t, k = re.subn(a, lambda m: m[1] + b + m[2], t)
        if k != 1:
            print('README: frase non trovata', a)
    f.write_text(t, 'utf-8')


def tell(**k):
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as f:
            f.writelines(f'{a}={b}\n' for a, b in k.items())
    print(k)


def main(db):
    names = ['catalog.json', 'extra.json', 'classi.json', 'art.bin', 'colori.bin', 'pokedex.json']
    saved = {n: (data / n).read_bytes() for n in names}
    old, old_extra, old_classes = read('catalog.json'), read('extra.json'), read('classi.json')
    was, before = ids_of(old), rows_of(old)
    index = {s['id']: {c[0]: k for k, c in enumerate(s['cards'])} for s in old['sets']}
    done = False
    try:
        tool('build_catalog.py', db)
        cat = read('catalog.json')
        lost = keep_lost(cat, old)
        ids, now = check(cat), rows_of(cat)
        age = (today - datetime.date.fromisoformat(old.get('made', '2000-01-01'))).days
        full = age >= REFRESH
        added = [i for i in ids if i not in before]
        italian = [i for i in ids if i in before and now[i][1][6] and not before[i][1][6]]
        prints = Prints(data / 'art.bin', was)
        raw = saved['colori.bin']
        colors = {i: raw[n * 16:n * 16 + 16] for n, i in enumerate(was)}
        recent = str(today - datetime.timedelta(365))
        want = [i for i in ids if i not in prints.of and now[i][0]['id'] not in WRONG and (full or i not in before or now[i][0]['date'] >= recent)]
        print(f'{len(added)} carte nuove, {len(italian)} ora anche in italiano, {len(lost)} tolte da TCGdex e tenute, {len(want)} miniature da cercare', flush=True)
        with ThreadPoolExecutor(6) as ex:
            seen = {i: im for i, im in zip(want, ex.map(thumb, [(now[i][0], now[i][1][0]) for i in want])) if im}
        print(f'{len(seen)} miniature trovate', flush=True)
        if not (added or italian or seen or full):
            return tell(pubblica='no')
        cat['made'] = str(today)
        write('catalog.json', cat)
        for i, im in seen.items():
            prints.of[i], colors[i] = prints.make(im), build_colors.palette(im)
        prints.save(data / 'art.bin', ids)
        (data / 'colori.bin').write_bytes(b''.join(colors.get(i, bytes(16)) for i in ids))
        tool('build_extra.py', db)
        extra = merge_extra(old_extra, index, set(lost))
        with tempfile.TemporaryDirectory() as t:
            tool('build_classes.py', db, t, 'senza-rete')
        merge_classes(old_classes, index)
        pokedex(extra)
        readme(cat, prints.of)
        version = bump()
        fresh = [s['name'] for s in cat['sets'] if s['id'] not in index]
        what = [f"nuove espansioni {', '.join(fresh)}" if len(fresh) > 1 else f'nuova espansione {fresh[0]}'] if fresh else []
        what += [f'{len(added)} carte nuove' if len(added) > 1 else 'una carta nuova'] if added else []
        what += [f'{len(italian)} ora in italiano'] if italian else []
        what += [f'{len(seen)} immagini riconoscibili in più'] if seen and not added else []
        done = True
        tell(pubblica='si', versione=version, titolo=f"{version}: catalogo aggiornato, {', '.join(what) or 'correzioni di TCGdex'}")
    finally:
        if not done:
            for n, b in saved.items():
                (data / n).write_bytes(b)


if __name__ == '__main__':
    main(sys.argv[1])
