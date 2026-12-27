"""Genera docs/data/pokedex.json (dati dei Pokémon in italiano) dai CSV di PokeAPI, usato solo dal sito per PC.

Uso: python3 -I tools/build_pokedex.py <cartella con i file di PokeAPI/pokeapi data/v2/csv>
Le descrizioni del Pokédex non sono incluse: il sito le chiede a PokeAPI quando apri un Pokémon.
"""
import csv
import json
import pathlib
import sys

src = pathlib.Path(sys.argv[1])
rows = lambda f: list(csv.DictReader((src / f'{f}.csv').open(encoding='utf-8')))


def names(f, key, lang='local_language_id'):
    out = {}
    for r in rows(f):
        if r[lang] in ('8', '9') and (r[lang] == '8' or r[key] not in out):
            out[r[key]] = r['name']
    return out


types, abilities, items = names('type_names', 'type_id'), names('ability_names', 'ability_id'), names('item_names', 'item_id')
genus = {r['pokemon_species_id']: r['genus'] for r in rows('pokemon_species_names') if r['local_language_id'] == '8'}
called = names('pokemon_species_names', 'pokemon_species_id')


def how(e):
    if e['minimum_level']:
        return f"dal livello {e['minimum_level']}"
    if e['trigger_item_id']:
        return f"con {items.get(e['trigger_item_id'], 'uno strumento')}"
    if e['evolution_trigger_id'] == '2':
        return 'con uno scambio'
    if e['minimum_happiness'] or e['minimum_affection']:
        return 'con molta amicizia'
    return 'in condizioni speciali'


evo = {}
for e in rows('pokemon_evolution'):
    if e['is_default'] == '1' or e['evolved_species_id'] not in evo:
        evo.setdefault(e['evolved_species_id'], how(e))
ptypes, stats, abil = {}, {}, {}
for r in sorted(rows('pokemon_types'), key=lambda r: int(r['slot'])):
    ptypes.setdefault(r['pokemon_id'], []).append(int(r['type_id']))
for r in sorted(rows('pokemon_stats'), key=lambda r: int(r['stat_id'])):
    if int(r['stat_id']) <= 6:
        stats.setdefault(r['pokemon_id'], []).append(int(r['base_stat']))
for r in sorted(rows('pokemon_abilities'), key=lambda r: int(r['slot'])):
    n = abilities.get(r['ability_id'])
    if n and n not in abil.setdefault(r['pokemon_id'], []):
        abil[r['pokemon_id']].append(n)


def body(p):  # id del disegno, altezza (dm), peso (hg), tipi, statistiche, abilità
    return [int(p['id']), int(p['height']), int(p['weight']), ptypes.get(p['id'], []), stats.get(p['id'], []), abil.get(p['id'], [])]


base, regional = {}, {}
for p in rows('pokemon'):
    if p['is_default'] == '1':
        base[p['species_id']] = body(p)
    else:
        for region in ('alola', 'galar', 'hisui', 'paldea'):
            tail = p['identifier'].split('-')[1:]
            if region in tail and 'totem' not in tail and 'cap' not in tail:
                regional.setdefault(p['species_id'], {}).setdefault(region, body(p))
species = {}
for s in rows('pokemon_species'):
    i = s['id']
    species[i] = {'n': called[i], 'g': genus.get(i, ''), 'gen': int(s['generation_id']), 'b': base[i]}
    if s['evolves_from_species_id']:
        species[i]['from'] = int(s['evolves_from_species_id'])
        species[i]['how'] = evo.get(i, '')
    kind = 'misterioso' if s['is_mythical'] == '1' else 'leggendario' if s['is_legendary'] == '1' else 'baby' if s['is_baby'] == '1' else ''
    if kind:
        species[i]['kind'] = kind
    if i in regional:
        species[i]['reg'] = regional[i]
ids = {r['id']: r['identifier'] for r in rows('versions')}
ver = {ids[k]: v for k, v in names('version_names', 'version_id').items()}
regions = {g['id']: n for g in rows('generations') for k, n in names('region_names', 'region_id').items() if k == g['main_region_id']}
out = pathlib.Path(__file__).resolve().parent.parent / 'docs' / 'data' / 'pokedex.json'
out.write_text(json.dumps({'types': {int(k): v for k, v in types.items() if int(k) < 19}, 'regions': regions, 'versions': ver, 'species': species}, ensure_ascii=False, separators=(',', ':')), 'utf-8')
print(len(species), 'Pokémon,', sum(not s['g'] for s in species.values()), 'senza categoria,', len(regional), 'con forme regionali,', out.stat().st_size, 'byte')
