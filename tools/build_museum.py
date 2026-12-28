"""Genera docs/data/museo.json, usato solo dal sito per PC: nomi giapponesi degli illustratori, titoli giapponesi delle
espansioni e gruppi di carte con illustrazioni unite o narrative. I fatti vengono da Bulbapedia (CC BY-NC-SA 2.5), i testi
in italiano dei racconti da tools/storie.txt.

Uso: python3 -I tools/build_museum.py docs/data docs/data/museo.json
"""
import json
import pathlib
import re
import sys
import time
import urllib.parse
import urllib.request

data, out, here = pathlib.Path(sys.argv[1]), sys.argv[2], pathlib.Path(__file__).parent
cat = json.load(open(data / 'catalog.json', encoding='utf-8'))
names = json.load(open(data / 'extra.json', encoding='utf-8'))['names']
sets = {s['id']: s for s in cat['sets']}


def table(name):
    return dict(r.split('=', 1) for r in (here / name).read_text(encoding='utf-8').splitlines() if '=' in r and not r.startswith('#'))


def pages(titles):
    got = {}
    for i in range(0, len(titles), 20):
        part = titles[i:i + 20]
        u = 'https://bulbapedia.bulbagarden.net/w/api.php?' + urllib.parse.urlencode(dict(action='query', prop='revisions', rvprop='content', rvslots='main', redirects=1, format='json', titles='|'.join(part)))
        q = json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) godpack-tools'}), timeout=60))['query']
        to = {n['from']: n['to'] for n in q.get('normalized', []) + q.get('redirects', [])}
        text = {p['title']: p['revisions'][0]['slots']['main']['*'] for p in q['pages'].values() if 'revisions' in p}
        for t in part:
            r = t
            for _ in range(3):
                r = to.get(r, r)
            if r in text:
                got[t] = (r, text[r])
        time.sleep(.5)
    return got


def plain(x):
    x = re.sub(r'<ref[^>]*/>|<ref[^>]*>.*?</ref>|<!--.*?-->', '', x, flags=re.S)
    x = re.sub(r'\{\{ruby\|([^|}]*)\|[^}]*\}\}', r'\1', x)
    for _ in range(3):
        x = re.sub(r'\{\{([^{}]*)\}\}', lambda m: m.group(1).split('|')[-1], x)
    return re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]|'''?|<[^>]+>", lambda m: m.group(1) or '', x)


# ---- illustratori: pagina e nome giapponese, solo se la pagina parla davvero di chi illustra carte
artists = {}
for a, (page, t) in pages(names).items():
    if not re.search(r'illustrat|artist|TCG', t[:3000]) or re.search(r'\(.*\d+\)$|contests', page):
        continue
    m = re.search(r'\(\s*Japanese:\s*([^;,)]*)', plain(t[:6000]))
    jp = re.match(r"[^A-Za-z(]*", m.group(1)).group(0).strip(' /') if m else ''
    artists[a] = [page, jp] if jp else [page]

# ---- espansioni: pagina e titolo giapponese tradotto in inglese
titles, info = table('pagine_espansioni.txt'), {}
wiki = pages([f'{n} (TCG)' for n in titles.values()])
for i, n in titles.items():
    if f'{n} (TCG)' not in wiki:
        print('manca', n)
        continue
    page, t = wiki[f'{n} (TCG)']
    m = re.search(r'In Japan, (?:it|the set|Dragon Vault) (?:was|is|released)[^.]{0,20}? (?:released )?as (?:the )?(?:dual )?([A-Z][^.]*?)(?: dual (?:expansions?|sets?)|, collectively|, the| on [A-Z]|,? (?:first|second) expansion|, which|, ?an?|\. )', plain(t))
    info[i] = [page, n] + ([re.sub(r'\s*\([^)]*\)', '', m.group(1)).strip()] if m and len(m.group(1)) < 90 else [])

# titoli che la frase tipo non coglie
for i, t in {'neo1': 'Gold, Silver, to a New World...', 'neo2': 'Crossing the Ruins...', 'neo4': 'Darkness, and to Light...', 'ecard2': 'The Town on No Map and Wind from the Sea', 'ecard3': 'Split Earth and Mysterious Mountains', 'swsh12.5': 'VSTAR Universe',
             'sv01': 'Scarlet ex and Violet ex', 'sv02': 'Triplet Beat, Snow Hazard and Clay Burst', 'sv03': 'Ruler of the Black Flame', 'sv04': 'Ancient Roar and Future Flash', 'sv05': 'Wild Force and Cyber Judge', 'sv06': 'Transformation Mask', 'sv07': 'Stellar Miracle', 'sv08': 'Super Electric Breaker and Paradise Dragona', 'sv09': 'Battle Partners', 'sv10': 'Glory of the Rocket Gang',
             'me01': 'Mega Brave and Mega Symphonia', 'me02': 'Inferno X', 'me03': 'Nihil Zero', 'me04': 'Ninja Spinner', 'me05': 'Abyss Eye', 'me06': 'Storm Emeralda'}.items():
    info[i] = info[i][:2] + [t]

# ---- illustrazioni unite e narrative
code = {n: i for i, n in titles.items()}
code.update({'Southern Islands': 'si1', 'Wizards Promo': 'basep', 'SWSH Promo': 'swshp', 'SVP Promo': 'svp', 'SM Promo': 'smp', 'XY Promo': 'xyp', 'BW Promo': 'bwp', 'DP Promo': 'dpp', 'HGSS Promo': 'hgssp', 'MEP Promo': 'mep', 'Pokémon Rumble': 'ru1', **{f'POP Series {i}': f'pop{i}' for i in range(1, 10)}})
norm = lambda n: re.sub(r'^([A-Z]*)0*(\d)', r'\1\2', n.upper())
index = {i: {norm(c[0]): f'{i}-{c[0]}' for c in s['cards']} for i, s in sets.items()}


def find(p, n):
    i = code.get(p.strip())
    for j in (i, f'{i}tg', f'{i}gg', f'{i}sv') if i else ():
        for v in (n, *(f'{k}{n}' for k in ('SWSH', 'SM', 'XY', 'BW', 'DP', 'HGSS'))):
            if norm(v.strip()) in index.get(j, {}):
                return index[j][norm(v.strip())]
    return None


def groups(title):
    for x in re.findall(r'\{\|.*?\n\|\}', pages([title])[title][1], flags=re.S):
        rows = []
        for r in re.split(r'\n\|-[^\n]*', x):
            line = []
            for cell in re.split(r'\n\|', r):
                m = re.findall(r'\{\{TCG ID\|([^|}]*)\|([^|}]*)\|([^|}]*)', cell)
                if not m or 'File:' not in cell:
                    continue
                k = next((f for f in (find(p, n) for p, _, n in m) if f), None)
                k = k or {'n': m[0][1].strip(), 's': m[0][0].strip()}  # carta che non è nel catalogo
                if not line or line[-1] != k:
                    line.append(k)
            if line:
                rows.append(line)
        have = [i for r in rows for i in r if isinstance(i, str)]
        if len(set(have)) > 1:
            yield rows, have


story, used, scenes = table('storie.txt'), set(), []
for rows, _ in groups('Combined illustration (TCG)'):
    scenes.append({'k': 'unita', 'r': rows})
for rows, have in groups('Narrative illustration (TCG)'):
    line = [i for r in rows for i in r]
    if 'swshp-SWSH211' in line and 'swshp-SWSH190' in line:  # nella pagina manca la carta giusta: l'Eevee nella stanza dei giochi è la 212
        line[line.index('swshp-SWSH190')] = 'swshp-SWSH212'
    line = list(dict.fromkeys(i if isinstance(i, str) else json.dumps(i) for i in line))
    line = [i if not i.startswith('{') else json.loads(i) for i in line]
    have = [i for i in line if isinstance(i, str)]
    key = '+'.join(have[:2])
    t = story.get(key)
    used.add(key)
    if key == 'sv03.5-001+sv03.5-006':  # nella pagina è una griglia: qui una famiglia dopo l'altra
        line.sort()
    scenes.append({'k': 'racconto', 'r': [line], **({'t': t} if t else {})})
print('testi non usati:', sorted(set(story) - used))
print('racconti senza testo:', sum(s['k'] == 'racconto' and 't' not in s for s in scenes))
json.dump({'artists': artists, 'sets': info, 'scenes': scenes}, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(artists), 'illustratori,', len(info), 'espansioni,', len(scenes), 'gruppi')
