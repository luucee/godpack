"""Genera docs/data/catalog.json dal repository tcgdex/cards-database (licenza MIT).

Uso: python3 -I tools/build_catalog.py <cartella cards-database>
I file .ts sono letti come testo, mai eseguiti.
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from tsdata import parse  # noqa: E402

# Ristampe che portano il numero dell'originale: il numero di catalogo non è stampato sulla carta.
REPRINT_SETS = {'30th-c', 'cel25cc'}
SKIP_SERIES = {'tcgp'}  # Pokémon Pocket: carte solo digitali


def pick(names):
    for lang in ('it', 'en'):
        if names.get(lang):
            return names[lang].strip(), lang
    return None, None


def cm_id(obj):
    v = (obj.get('thirdParty') or {}).get('cardmarket')
    return v if isinstance(v, int) else 0


def variants(card):
    raw, base = card.get('variants'), cm_id(card)
    if isinstance(raw, list) and raw:
        out = []
        for v in raw:
            extra = [v.get('foil'), v.get('subtype'), *(v.get('stamp') or [])]
            if v.get('size') and v['size'] != 'standard':
                extra.append(v['size'])
            out.append([v.get('type') or 'normal', '+'.join(e for e in extra if e), cm_id(v) or base])
        return out
    raw = raw if isinstance(raw, dict) else {}
    out = []
    for t, default in (('normal', True), ('reverse', False), ('holo', False)):
        if raw.get(t, default) is True:
            out.append([t, '', base])
            if raw.get('firstEdition') is True:
                out.append([t, '1st-edition', base])
    return out or [['normal', '', base]]


def fingerprint(card):
    name = ''.join(ch for ch in (card['name'].get('en') or '').lower() if ch.isalnum())
    attacks = tuple(sorted((a.get('name') or {}).get('en', '').lower() for a in card.get('attacks') or []))
    return (name, card.get('hp') or 0, attacks) if attacks else (name, 0, card.get('illustrator'))


def sort_key(row):
    digits = ''.join(ch for ch in row[0] if ch.isdigit())
    return (''.join(ch for ch in row[0] if ch.isalpha()), int(digits or 0), row[0])


def main(repo):
    root = pathlib.Path(repo) / 'data'
    rarities, vlist, rar_i, var_i = [], [], {}, {}
    sets, errors, prints = [], [], {}

    def intern(table, index, value):
        key = json.dumps(value)
        if key not in index:
            index[key] = len(table)
            table.append(value)
        return index[key]

    for serie_file in sorted(root.glob('*.ts')):
        serie = parse(serie_file.read_text('utf-8'))
        if serie['id'] in SKIP_SERIES:
            continue
        for set_file in sorted((root / serie_file.stem).glob('*.ts')):
            s = parse(set_file.read_text('utf-8'))
            cards, italian = [], False
            for f in (root / serie_file.stem / set_file.stem).glob('*.ts'):
                try:
                    c = parse(f.read_text('utf-8'))
                except ValueError as e:
                    errors.append(f'{f.relative_to(root)}: {e}')
                    continue
                name, lang = pick(c.get('name') or {})
                if not name:
                    continue
                italian |= lang == 'it'
                fp = fingerprint(c)
                for k in (fp, fp[:2]):  # impronta completa e, come ripiego, solo nome e PS
                    prints.setdefault(k, []).append((s['id'], f"{s['id']}-{f.stem}"))
                vs = [[v[0], v[1]] for v in variants(c)]
                ids = [v[2] for v in variants(c)]
                row = [f.stem, name, intern(rarities, rar_i, c.get('rarity') or 'None'),
                       c.get('hp') or 0, intern(vlist, var_i, vs),
                       ids[0] if len(set(ids)) == 1 else ids, 1 if lang == 'it' else 0]
                cards.append(row)
            if not cards:
                continue
            date = s['releaseDate']
            if isinstance(date, dict):
                date = date.get('it') or date.get('en') or next(iter(date.values()))
            sets.append({
                'id': s['id'], 'serie': serie['id'], 'serieName': pick(serie['name'])[0],
                'name': pick(s['name'])[0] or set_file.stem,
                'code': (s.get('abbreviations') or {}).get('official', ''),
                'total': s['cardCount']['official'], 'date': date, 'it': 1 if italian else 0,
                'cards': sorted(cards, key=sort_key),
            })
    sets.sort(key=lambda s: s['date'], reverse=True)
    twins = {}
    for key, group in sorted(prints.items(), key=lambda kv: -len(kv[0])):
        originals = [cid for sid, cid in group if sid not in REPRINT_SETS]
        for sid, cid in group:
            if sid in REPRINT_SETS and not twins.get(cid):
                twins[cid] = originals
    out = pathlib.Path(__file__).resolve().parent.parent / 'docs' / 'data'
    out.mkdir(parents=True, exist_ok=True)
    (out / 'catalog.json').write_text(json.dumps(
        {'rarities': rarities, 'variants': vlist, 'twins': twins, 'sets': sets}, ensure_ascii=False, separators=(',', ':')), 'utf-8')
    n = sum(len(s['cards']) for s in sets)
    it = sum(c[6] for s in sets for c in s['cards'])
    print(f'{len(sets)} set, {n} carte ({it} con nome italiano), {len(errors)} file illeggibili')
    print(f"{len(twins)} ristampe, senza originale: {[k for k, v in twins.items() if not v]}")
    for e in errors:
        print('  saltato', e)


if __name__ == '__main__':
    main(sys.argv[1])
