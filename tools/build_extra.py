"""Genera docs/data/extra.json (illustratore e numeri di Pokédex di ogni carta), usato solo dal sito per PC.

Uso: python3 -I tools/build_extra.py <cartella cards-database>
"""
import json
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from tsdata import card, parse  # noqa: E402

data = pathlib.Path(__file__).resolve().parent.parent / 'docs' / 'data'
want = {s['id']: [c[0] for c in s['cards']] for s in json.loads((data / 'catalog.json').read_text('utf-8'))['sets']}
root = pathlib.Path(sys.argv[1]) / 'data'
names, at, sets = [], {}, {}
for set_file in sorted(root.glob('*/*.ts')):
    sid = parse(set_file.read_text('utf-8')).get('id')
    if sid not in want:
        continue
    rows = []
    for num in want[sid]:
        c = card(set_file.with_suffix('') / f'{num}.ts')
        who = (c.get('illustrator') or '').strip()
        if who and who not in at:
            at[who] = len(names)
            names.append(who)
        dex = [d for d in c.get('dexId') or [] if isinstance(d, int)]
        i = at[who] if who else -1
        rows.append([i, *dex] if dex else i)
    sets[sid] = rows
for sid in want.keys() - sets.keys():  # espansione tolta da TCGdex
    sets[sid] = [-1] * len(want[sid])
out = data / 'extra.json'
out.write_text(json.dumps({'names': names, 'sets': sets}, ensure_ascii=False, separators=(',', ':')), 'utf-8')
flat = [r for s in sets.values() for r in s]
print(len(flat), 'carte,', len(names), 'illustratori,', sum(isinstance(r, list) for r in flat), 'con Pokédex,', sum((r[0] if isinstance(r, list) else r) < 0 for r in flat), 'senza illustratore,', out.stat().st_size, 'byte')
