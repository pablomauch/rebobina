#!/usr/bin/env python3
"""Genera songs.js a partir de tools/canciones.txt y valida el banco."""
import json, os, re, sys, unicodedata
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def norm(s):
    s = unicodedata.normalize('NFD', s.lower())
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()

rows, errs = [], []
for n, line in enumerate(open(os.path.join(ROOT, 'tools', 'canciones.txt'), encoding='utf-8'), 1):
    line = line.strip()
    if not line or line.startswith('#'):
        continue
    p = line.split('|')
    if len(p) != 4:
        errs.append(f'línea {n}: formato'); continue
    y, o, a, t = p
    if not re.fullmatch(r'(19[5-9]\d|20[0-2]\d)', y): errs.append(f'línea {n}: año {y}')
    if o not in 'cli': errs.append(f'línea {n}: origen {o}')
    rows.append([int(y), o, a.strip(), t.strip()])

dup = [k for k, c in Counter(norm(r[2].split('&')[0]) + '|' + norm(r[3]) for r in rows).items() if c > 1]
if dup: errs.append('repetidas: ' + ', '.join(dup))
if errs:
    print('\n'.join(errs)); sys.exit(1)

rows.sort(key=lambda r: (r[0], r[2], r[3]))
js = '/* Generado por tools/generar.py: no editar a mano */\nwindow.SONGS=' + json.dumps(rows, ensure_ascii=False, separators=(',', ':')) + ';\n'
open(os.path.join(ROOT, 'songs.js'), 'w', encoding='utf-8').write(js)
c = Counter(r[1] for r in rows); d = Counter(r[0] // 10 * 10 for r in rows)
print(f'{len(rows)} canciones · Chile {c["c"]} · latinas {c["l"]} · internacionales {c["i"]}')
print('por década: ' + ' · '.join(f"{k}s {v}" for k, v in sorted(d.items())))
