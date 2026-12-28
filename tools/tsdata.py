"""Legge i file dati di tcgdex/cards-database come TESTO: nessun codice viene eseguito."""
import re

TOK = re.compile(r'''
  (?P<ws>\s+|//[^\n]*|/\*.*?\*/)
 |(?P<str>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)
 |(?P<num>-?\d+(?:\.\d+)?)
 |(?P<id>[A-Za-z_$][\w$]*)
 |(?P<p>[{}\[\]:,.])
''', re.X | re.S)
ESC = {'n': '\n', 't': '\t', 'r': '\r'}


class Ref(str):
    """Identificatore non risolto (es. Set, serie)."""


def _tokens(src, pos):
    while pos < len(src):
        m = TOK.match(src, pos)
        if not m:
            yield ('end', None)
            return
        pos = m.end()
        if m.lastgroup != 'ws':
            yield (m.lastgroup, m.group())


def _unq(s):
    s = re.sub(r'\\u([0-9a-fA-F]{4})', lambda m: chr(int(m[1], 16)), s[1:-1])
    return re.sub(r'\\(.)', lambda m: ESC.get(m[1], m[1]), s, flags=re.S)


def card(path):
    """Una carta, o un oggetto vuoto se TCGdex l'ha tolta o il file non si legge."""
    try:
        return parse(path.read_text('utf-8'))
    except (OSError, ValueError):
        return {}


def parse(src):
    """Restituisce l'oggetto letterale di `const x: Tipo = {...}`."""
    m = re.search(r'const\s+\w+\s*(?::\s*\w+)?\s*=\s*(?=\{)', src)
    if not m:
        raise ValueError('nessun oggetto')
    toks = _tokens(src, m.end())
    cur = next(toks)

    def adv():
        nonlocal cur
        old = cur
        cur = next(toks, ('end', None))
        return old

    def value():
        k, v = adv()
        if k == 'str':
            return _unq(v)
        if k == 'num':
            return float(v) if '.' in v else int(v)
        if k == 'id':
            if v in ('true', 'false'):
                return v == 'true'
            if v in ('undefined', 'null'):
                return None
            while cur == ('p', '.'):
                adv()
                v += '.' + adv()[1]
            return Ref(v)
        if (k, v) == ('p', '{'):
            out = {}
            while cur != ('p', '}'):
                kk, kv = adv()
                if kk not in ('id', 'str', 'num'):
                    raise ValueError(f'chiave inattesa {kv!r}')
                key = _unq(kv) if kk == 'str' else kv
                if cur == ('p', ':'):
                    adv()
                    out[key] = value()
                else:
                    out[key] = Ref(key)
                if cur == ('p', ','):
                    adv()
                elif cur != ('p', '}'):
                    raise ValueError(f'atteso , o }} e non {cur}')
            adv()
            return out
        if (k, v) == ('p', '['):
            out = []
            while cur != ('p', ']'):
                out.append(value())
                if cur == ('p', ','):
                    adv()
                elif cur != ('p', ']'):
                    raise ValueError(f'atteso , o ] e non {cur}')
            adv()
            return out
        raise ValueError(f'valore inatteso {v!r}')

    return value()
