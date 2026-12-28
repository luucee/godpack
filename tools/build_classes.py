"""Genera docs/data/classi.json: le classi che attraversano le espansioni (cromatiche, dorate, arte alternativa, ...).
Meccaniche e nomi vengono da cards-database di TCGdex (MIT); stampe cromatiche, alternative, arcobaleno e Teracristal
da Bulbapedia (CC BY-NC-SA 2.5), di cui si usano solo i fatti: quali numeri appartengono a quale classe.

Uso: python3 -I tools/build_classes.py <cartella cards-database> <cartella per le pagine scaricate> [senza-rete]
Con senza-rete usa solo i dati di TCGdex: è il modo dell'aggiornamento automatico, che conserva le classi già note.
"""
import collections
import json
import pathlib
import re
import sys
import time
import urllib.parse
import urllib.request

here = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(here))
from tsdata import card, parse  # noqa: E402

root, cache = pathlib.Path(sys.argv[1]) / 'data', pathlib.Path(sys.argv[2])
cache.mkdir(exist_ok=True)
offline = sys.argv[3:] == ['senza-rete']
data = here.parent / 'docs' / 'data'
cat = json.loads((data / 'catalog.json').read_text('utf-8'))
page_of = dict(r.split('=', 1) for r in (here / 'pagine_espansioni.txt').read_text('utf-8').splitlines() if '=' in r and r[0] != '#')


def api(**k):
    u = 'https://bulbapedia.bulbagarden.net/w/api.php?' + urllib.parse.urlencode(dict(k, format='json'))
    time.sleep(.3)
    return json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'godpack-tools'}), timeout=60))


def saved(name, make):
    if offline:
        return {}
    f = cache / name
    if not f.exists():
        f.write_text(json.dumps(make(), ensure_ascii=False), 'utf-8')
    return json.loads(f.read_text('utf-8'))


def pages(titles):
    got, titles = {}, sorted(set(titles))
    for i in range(0, len(titles), 40):
        part = titles[i:i + 40]
        q = api(action='query', prop='revisions', rvprop='content', rvslots='main', redirects=1, titles='|'.join(part))['query']
        to = {n['from']: n['to'] for n in q.get('normalized', []) + q.get('redirects', [])}
        text = {p['title']: p['revisions'][0]['slots']['main']['*'] for p in q['pages'].values() if 'revisions' in p}
        for t in part:
            r = t
            for _ in range(3):
                r = to.get(r, r)
            if r in text:
                got[t] = [r, text[r]]
    return got


def linked(**k):
    out, c = [], {}
    while True:
        r = api(action='query', **k, **c)
        out += [x['title'] for v in r['query'].values() for x in v]
        if 'continue' not in r:
            return out
        c = r['continue']


# ---- carte del catalogo con i campi di TCGdex
parent = lambda sid: re.sub(r'^(swsh[\d.]+)(gg|tg|sv)$', r'\1', sid)  # Gallerie e Tesori Lucenti: pagina dell'espansione principale
files = {}
for f in root.glob('*/*.ts'):
    files[parse(f.read_text('utf-8')).get('id')] = f.with_suffix('')
cards = {}
for s in cat['sets']:
    for i, k in enumerate(s['cards']):
        t = card(files[s['id']] / f'{k[0]}.ts') if s['id'] in files else {}
        cards[f"{s['id']}-{k[0]}"] = dict(set=s['id'], i=i, num=k[0], it=k[1], en=(t.get('name') or {}).get('en') or k[1], rar=cat['rarities'][k[2]], serie=s['serie'], total=s['total'], cat=t.get('category'),
                                          stage=t.get('stage') or '', suffix=t.get('suffix') or '', trainer=t.get('trainerType') or '', energy=t.get('energyType') or '', dex=[d for d in t.get('dexId') or [] if isinstance(d, int)],
                                          fx=[e for _, e in cat['variants'][k[4]]])
flat = lambda x: re.sub(r'[^a-z0-9]', '', x.lower().replace('é', 'e'))
short = lambda n: re.sub(r'^([A-Z]*)0+(?=\d)', r'\1', n.upper())
at = {}  # (nome inglese dell'espansione, numero) -> carta
for cid, c in cards.items():
    if parent(c['set']) in page_of:
        at[flat(page_of[parent(c['set'])]), short(c['num'])] = cid
for sid, name in {'swshp': 'SWSH Promo', 'smp': 'SM Promo', 'xyp': 'XY Promo', 'bwp': 'BW Promo', 'hgssp': 'HGSS Promo', 'svp': 'SVP Promo', 'mep': 'MEP Promo', 'pop5': 'POP Series 5', 'sma': 'Hidden Fates'}.items():
    for cid, c in cards.items():
        if c['set'] == sid:
            at[flat(name), short(c['num'])] = cid
            m = re.match(r'[A-Z]+(\d+\w*)$', c['num'])
            if m and sid != 'sma':
                at[flat(name), short(m.group(1))] = cid

# ---- elenchi delle espansioni: pagina, rarità di Bulbapedia e segno Teracristal di ogni carta
bulba = {}
for sid, (_, text) in ((s, p) for s, name in page_of.items() for p in [saved('sets.json', lambda: pages([n + ' (TCG)' for n in page_of.values()])).get(name + ' (TCG)', ['', ''])]):
    en = page_of[sid]
    for line in text.splitlines():
        if not re.search(r'etlist/\w*entry\|', line):
            continue
        num = re.search(r'entry\|\s*([A-Z]*\d+[a-z]?)', line)
        m = re.search(r'\{\{TCG ID\|([^|{}]+)\|([^|{}]+)\|([^|{}]+)', line)
        title = f'{m.group(2)} ({m.group(1)} {m.group(3)})' if m else (re.search(r'\[\[([^|\]]+\))\|', line) or [0, ''])[1]
        cid = num and at.get((flat(en), short(num.group(1))))
        # il titolo rimanda proprio a questa espansione e a questo numero: esclude gli elenchi giapponesi in fondo alla pagina
        if cid and title and flat(title).endswith(flat(en + num.group(1).lstrip('0'))) or cid and re.search(r'entry\|[^|]*/\D*0*%s\b' % cards[cid]['total'], line):
            bulba.setdefault(cid, dict(page=title, rar=re.split(r'\|', line.rstrip('} '))[-1].strip('} '), tera='{{Tera ex}}' in line))
print('riconosciute negli elenchi', len(bulba))

# ---- didascalie delle singole stampe
want = [b['page'] for cid, b in bulba.items() if cards[cid]['serie'] in ('bw', 'xy', 'sm', 'swsh') and re.search(r'Ultra$|Rainbow|Secret|Shiny', b['rar'])]
caption, by_num = {}, collections.defaultdict(list)
for (st, n), cid in at.items():
    by_num[n].append((st, cid))
for page, text in saved('cards.json', lambda: pages(want)).values():
    for name, cap in re.findall(r'image\d*=([^|\n]+)\n?\s*\|\s*(?:re)?caption\d*=([^\n]*)', text) + re.findall(r'reprint\d+=([^|\n]+)\n?\s*\|\s*recaption\d+=([^\n]*)', text):
        m = re.search(r'([A-Za-z&éÉ\'’-]+?)((?:TG|GG|SV|RC|SWSH|SM|XY|BW)?\d+[a-z]?)\.\w+$', name.strip())
        if not m:
            continue
        for st, cid in by_num[short(m.group(2))]:
            if flat(m.group(1)).endswith(st):
                caption[cid] = re.sub(r'\{\{[^{}|]*\|(?:[^{}|]*\|)*([^{}|]*)\}\}', r'\1', cap.split('<br>')[0])

# le stampe elencate in una pagina: [(espansione, carta)]
PROMO = {'SWSHBlackStarPromos': 'swshp', 'SMBlackStarPromos': 'smp', 'XYBlackStarPromos': 'xyp', 'BWBlackStarPromos': 'bwp', 'HGSSBlackStarPromos': 'hgssp', 'SVPBlackStarPromos': 'svp', 'MEPBlackStarPromos': 'mep'}
promo = {(c['set'], short(re.sub(r'^[A-Z]+(?=\d)', '', c['num']))): cid for cid, c in cards.items() if c['set'] in PROMO.values()}


def prints(text):
    out = []
    for line in re.findall(r'/Expansion\|[^\n]*', text):
        m = re.search(r'\|expansion=\{\{TCG\|(?:[^{}|]*\|)*?([^{}|]+)(?:\|[^{}|]*)?\}\}.*?\|cardno=([^|{}/]+)', line)
        if not m:
            continue
        name, num = m.group(1), m.group(2).strip()
        key = PROMO.get(name.replace(' ', ''))
        cid = promo.get((key, short(re.sub(r'^[A-Z]+(?=\d)', '', num)))) if key else at.get((flat(name), short(num)))
        if cid:
            out.append((name, cid))
    return out


# ---- stampe cromatiche: frasi «The X print features the Shiny version of ...» e «This card features ...»
backs = saved('shiny.json', lambda: pages([t for t in linked(list='backlinks', bltitle='Shiny Pokémon', bllimit=500, blnamespace=0, blredirect=1) if re.search(r' \S*\d\w*\)$', t)]))
shiny, unsure = set(), []
IS = r'(?:features?|is based on|depict(?:s|ing))[^.]*?(?:\{\{[Ss]hiny\}\}|\{\{pkmn2\|Shiny\}\}|\[\[[^\]]*[Ss]hiny[^\]]*\]\]|\bShiny\b)'
tidy = lambda x: re.sub(r"\{\{(?:TCG|tcg)\|(?:[^{}|]*\|)*([^{}|]*)\}\}", r'\1', x)
for title, text in backs.values():
    here_ = re.match(r'(.*) \((.*) (\S+)\)$', title)
    if not here_:
        continue
    name, st, num = here_.groups()
    text_raw, text = text, tidy(text)
    if re.search(r'\bThis (?:\w+ )?(?:card|\w+ card) ' + IS, text) and (cid := at.get((flat(st), short(num)))):
        shiny.add(cid)
    listed = prints(text_raw)
    for m in re.finditer(r'The ([^.\n]{2,70}?) prints? (?:numbered (\S+) )?' + IS, text):
        where, n = m.groups()
        w = flat(re.sub(r'Promotional.*|Black Star.*|Promo\b.*', 'Black Star Promos', where))
        cs = [cid for name, cid in listed if (w.startswith(flat(name)) or w.endswith(flat(name))) and (not n or short(cards[cid]['num']) == short(n))]
        if len(set(cs)) > 1:
            cs = [c for c in cs if re.match(r'\d+$', cards[c]['num']) and int(cards[c]['num']) > cards[c]['total'] > 0] or cs
        if len(set(cs)) == 1:
            shiny.add(cs[0])
        elif not re.search('Shiny|Hidden Fates|Shining Fates|Paldean Fates', where):
            unsure.append((title, where, n, sorted(set(cs))))
hand = [r.split()[:2] for r in (here / 'classi_a_mano.txt').read_text('utf-8').splitlines() if r.strip() and r[0] != '#']
assert all(c in cards for _, c in hand), [c for _, c in hand if c not in cards]
by_hand, alt_hand = ({c for k, c in hand if k == w} for w in ('shiny', 'alt'))
print('cromatiche lette', len(shiny), '| da decidere a mano:', *[u for u in unsure], sep='\n  ')

ancient, future = ({cid for _, text in saved(k + '_carte.json', lambda: pages(linked(list='embeddedin', eititle='Template:Cardtext/' + k, eilimit=500))).values() for _, cid in prints(text)} for k in ('Ancient', 'Future'))

# ---- regole
C = collections.defaultdict(set)
star = re.compile('[☆★]')
for cid, c in cards.items():
    b, cap, en, rar, new = bulba.get(cid, {}), caption.get(cid, ''), c['en'], c['rar'], c['serie'] in ('sv', 'me')
    mon, over = c['cat'] == 'Pokemon', re.match(r'\d+$', c['num']) and 0 < c['total'] < int(c['num'])
    put = lambda k, ok: ok and C[k].add(cid)
    fx = {x for e in c['fx'] for x in e.split('+')}
    # colore
    put('shiny', cid in shiny or cid in by_hand or c['set'] in ('sma', 'swsh4.5sv') and mon and not re.match('Tapu .*GX', en) or rar in ('Shiny rare', 'Shiny Ultra Rare', 'Shiny rare V', 'Shiny rare VMAX', 'Radiant Rare') or mon and (star.search(en) or en.startswith(('Shining ', 'Radiant '))))
    put('rainbow', c['serie'] in ('sm', 'swsh') and cid not in alt_hand and ('Rainbow' in cap or 'rainbow' in fx or b.get('rar') == 'Rare Rainbow' and 'Special' not in cap))
    put('gold', rar in ('Hyper rare', 'Mega Hyper Rare') or 'gold' in fx or c['serie'] in ('sm', 'swsh') and b.get('rar') == 'Rare Secret' and 'Full Art' not in cap and 'Rainbow' not in cap and not (en.endswith(' V') and cid in shiny) and not C['rainbow'] & {cid})
    # illustrazione
    put('alt', 'Special Full Art' in cap or 'Alternate Full Art' in cap or cid in alt_hand)
    put('air', rar == 'Illustration rare')
    put('asir', rar == 'Special illustration rare')
    put('gallery', re.match(r'(TG|GG|RC)\d', c['num']))
    # meccaniche
    put('shining', mon and en.startswith('Shining '))
    put('star', mon and star.search(en))
    put('prism', '◇' in en or '◇' in c['it'])
    put('radiant', rar == 'Radiant Rare' or en.startswith('Radiant ') and mon)
    put('amazing', rar == 'Amazing Rare')
    put('ace', rar == 'ACE SPEC Rare' or 'ACE SPEC' in en)
    put('delta', 'δ' in en and mon)
    put('dark', mon and c['serie'] != 'swsh' and re.match(r'Dark ', en))
    put('light', mon and c['serie'] != 'swsh' and re.match(r'Light ', en))
    put('lvx', re.search(r'LV\.?\s?X', en))
    put('prime', rar == 'Rare PRIME')
    put('legend', rar == 'LEGEND' or re.search(r'LEGEND$', en))
    put('break', mon and re.search(r'BREAK$', en))
    put('tag', mon and ' & ' in en and 'GX' in en)
    put('gx', mon and re.search(r'[ -]GX$', en))
    put('EX', mon and re.search(r'[ -]EX$', en))
    put('ex1', mon and c['serie'] not in ('sv', 'me', 'mep') and re.search(r'[ -]ex( δ)?$', en))
    put('ex2', mon and c['serie'] in ('sv', 'me') and re.search(r'[ -]ex$', en))
    put('tera', b.get('tera'))
    put('union', 'V-UNION' in en)
    put('vstar', mon and re.search(r'VSTAR$', en))
    put('vmax', mon and re.search(r'VMAX$', en))
    put('v', mon and re.search(r'[ -]V$', en))
    put('mega', mon and re.match(r'(M|Mega) ', en))
    put('primal', mon and en.startswith('Primal '))
    put('past', cid in ancient)
    put('future', cid in future)
    put('owner', mon and re.match(r"[^,]*[’']s? ", en) and not re.match(r"Farfetch|Sirfetch|Holon", en))
    for k, w in (('alola', 'Alolan'), ('galar', 'Galarian'), ('hisui', 'Hisuian'), ('paldea', 'Paldean')):
        put(k, mon and re.search(rf'\b{w} ', en))
    put('secret', over)
    # Full Art: elenchi per Nero e Bianco - Spada e Scudo, rarità da Scarlatto e Violetto in poi
    put('full', rar in ('Illustration rare', 'Special illustration rare', 'Hyper rare', 'Mega Hyper Rare', 'Shiny Ultra Rare', 'Black White Rare', 'Mega Attack Rare', 'Full Art Trainer') or new and rar == 'Ultra Rare' and over
        or c['serie'] in ('bw', 'xy', 'sm', 'swsh') and (b.get('rar') in ('Rare Ultra', 'Rare Rainbow') or 'Full Art' in cap or C['rainbow'] & {cid}))
# le ristampe della Collezione Classica seguono l'originale
for new_id, old in cat['twins'].items():
    for k in C:
        if any(o in C[k] for o in old) and k not in ('shiny', 'secret', 'full', 'gold', 'rainbow', 'alt'):
            C[k].add(new_id)

out = {k: {s['id']: sorted(cards[x]['i'] for x in v if cards[x]['set'] == s['id']) for s in cat['sets']} for k, v in C.items() if v}
out = {k: {s: l for s, l in v.items() if l} for k, v in out.items()}
(data / 'classi.json').write_text(json.dumps(out, separators=(',', ':')), 'utf-8')
print({k: len(v) for k, v in C.items()}, (data / 'classi.json').stat().st_size, 'byte')
(cache / 'controllo.json').write_text(json.dumps({k: [[x, cards[x]['en'], cards[x]['rar'], bulba.get(x, {}).get('rar', ''), caption.get(x, '')] for x in sorted(v)] for k, v in C.items()}, ensure_ascii=False), 'utf-8')
(cache / 'tutte.json').write_text(json.dumps({x: [c['en'], c['rar'], c['serie'], bulba.get(x, {}).get('rar', ''), caption.get(x, ''), sorted(k for k in C if x in C[k])] for x, c in cards.items()}, ensure_ascii=False), 'utf-8')
