"""Abaisse et raccourcit les accents des minuscules de Cormorant Garamond.

Cormorant dessine des accents très hauts et effilés (260 unités, posés 76 unités au-dessus
de la hauteur d'x de 386) : en titre, le circonflexe de « forêt » paraît détaché de sa
lettre. On rapproche ces accents (contours entièrement au-dessus de la hauteur d'x) de leur
lettre et on les ramasse verticalement ; les capitales, déjà correctes, ne changent pas.

Cormorant est sous licence SIL OFL 1.1 sans nom de fonte réservé : une version modifiée peut
garder son nom. La modification est signalée dans la table « name » (version).

  python3 -m venv /tmp/fonts && /tmp/fonts/bin/pip install fonttools brotli
  /tmp/fonts/bin/python tools/fonts/lower-accents.py Winterlight_design-systeme/fonts/cormorant-garamond-latin-*.woff2

Le script est idempotent : une fonte déjà traitée (marquée dans sa version) est ignorée.
"""
import math
import sys
from fontTools.ttLib import TTFont

MARK = 'Winterlight: accents minuscules abaissés'
GAP = 34        # écart visé entre le haut de la lettre et le bas de l'accent (unités)
SCALE = .74     # facteur de hauteur des accents
LOWERCASE = 'àáâãäåèéêëìíîïòóôõöùúûüýÿñœæ'


def contours(glyph):
    start = 0
    for end in glyph.endPtsOfContours:
        yield range(start, end + 1)
        start = end + 1


def process(path):
    font = TTFont(path)
    names = font['name']
    version = names.getDebugName(5) or ''
    if MARK in version:
        print(f'{path} : déjà traité')
        return
    glyf, cmap = font['glyf'], font.getBestCmap()
    x_height = font['OS/2'].sxHeight
    slant = -math.tan(math.radians(font['post'].italicAngle))
    changed = 0
    for ch in LOWERCASE:
        name = cmap.get(ord(ch))
        if not name:
            continue
        glyph = glyf[name]
        if glyph.isComposite() or glyph.numberOfContours <= 0:
            continue
        coords = glyph.coordinates
        accent = [i for c in contours(glyph) if min(coords[j][1] for j in c) > x_height + 40 for i in c]
        if not accent:
            continue
        body_top = max(coords[i][1] for i in range(len(coords)) if i not in set(accent))
        bottom = min(coords[i][1] for i in accent)
        target = max(body_top, x_height) + GAP
        for i in accent:
            x, y = coords[i]
            moved = target + (y - bottom) * SCALE
            # En italique, l'accent glisse le long de la pente pour rester au-dessus de sa lettre.
            coords[i] = (round(x + (moved - y) * slant), round(moved))
        glyph.recalcBounds(glyf)
        changed += 1
    for record in names.names:
        if record.nameID == 5:
            record.string = f'{record.toUnicode()}; {MARK}'
    font.flavor = 'woff2'
    font.save(path)
    print(f'{path} : {changed} glyphes ajustés')


for argument in sys.argv[1:]:
    process(argument)
