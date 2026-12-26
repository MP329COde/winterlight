"""Volume, verrière en biais, mezzanine, escalier, plafond, cheminée suspendue."""
import math
from lib import Local

A, C = (-6.8, -8.2), (-0.3, -18.9)          # verrière : de gauche (près) à droite (loin)
LEN = math.dist(A, C)
DIR = ((C[0] - A[0]) / LEN, (C[1] - A[1]) / LEN)
CEIL = 8.2
M1, M2 = (0.6, -16.9), (10.0, -8.9)         # nez de la mezzanine
MH = 3.85


def wall(t, y=0, off=0):
    """Point de la verrière : t mètres depuis A, off vers l'intérieur."""
    return (A[0] + DIR[0] * t - DIR[1] * off, y, A[1] + DIR[1] * t + DIR[0] * off)


def edge(x):
    return M1[1] + (x - M1[0]) * (M2[1] - M1[1]) / (M2[0] - M1[0])


def build():
    g = Local('arch')
    # Sols : béton poli à gauche, parquet à droite.
    g.face('beton', [(A[0], 0, 3), (3, 0, 3), (3, 0, -6), (7.3, 0, -11.2), (12, 0, -17), (12.5, 0, -19.2),
                     (C[0], 0, -19.2), (C[0], 0, C[1]), (A[0], 0, A[1])])
    g.face('parquet', [(3, .002, 3), (15, .002, 3), (15, .002, -19.2), (12.5, .002, -19.2),
                       (12, .002, -17), (7.3, .002, -11.2), (3, .002, -6)])

    # Murs bois : gauche, arrière, droit.
    g.box('bois-mur', (A[0] - .12, CEIL / 2, -2.6), (.24, CEIL, 11.2))
    g.box('bois-mur', (7.3, 1.9, -19.35), (15.6, 3.8, .3))
    g.box('platre', (7.3, 6, -19.35), (15.6, 4.4, .3))
    g.box('bois-mur', (.5, CEIL / 2, -19.15), (1.7, CEIL, .3))
    g.box('bois-mur', (15.1, CEIL / 2, -8), (.3, CEIL, 23))
    g.box('bois-mur', (4, CEIL / 2, 3.2), (23, CEIL, .3))
    # Étage : pans de bois de part et d'autre, ouverture, tableau et appliques.
    g.box('bois-mur', (1.9, 6, -19.14), (2.9, 4.4, .12))
    g.box('bois-mur', (13.4, 6, -19.14), (3.4, 4.4, .12))
    g.box('bois-mur', (7.6, 7.2, -19.14), (8.2, .25, .14))
    g.box('noyer', (6.0, 5.35, -19.16), (1.5, 1.1, .08))
    g.box('livre-a', (6.0, 5.35, -19.11), (1.3, .9, .02))
    for x in (4.3, 7.6, 10.6):
        g.box('bandeau', (x, 5.9, -19.15), (.14, .3, .08))
    # Porte vitrée derrière l'escalier et porte de l'étage.
    for x in (1.45, 2.25, 3.05):
        g.box('metal', (x, 1.45, -19.17), (.08, 2.9, .06))
    g.box('metal', (2.25, 2.9, -19.17), (1.68, .09, .06))
    g.box('verre', (2.25, 1.45, -19.18), (1.6, 2.85, .02))
    g.box('cuir-blanc', (8.6, MH + 1.2, -19.17), (1.1, 2.4, .08))
    g.box('metal', (8.2, MH + 1.15, -19.11), (.05, .2, .05))

    # Verrière : montants, traverses, vitres.
    yaw = math.degrees(math.atan2(DIR[0], DIR[1]))
    heavy = [0.02, .42, 2.4, 4.65, 7.45, 9.85, LEN]
    for t in heavy:
        g.box('metal', wall(t, CEIL / 2), (.2, CEIL, .11), yaw)
    for t in (1.4, 3.5, 6.05, 8.65, 11.15):
        g.box('metal', wall(t, 5.85), (.1, 4.7, .05), yaw)
    for y, h in ((.05, .12), (3.5, .2), (4.05, .07), (5.95, .08), (8.1, .2)):
        g.box('metal', wall(LEN / 2, y), (.14, h, LEN), yaw)
    for t in (3.5, 8.65):
        g.box('metal', wall(t, 1.75), (.06, 3.5, .05), yaw)

    # Plafond haut, lames dans le sens de la profondeur.
    g.face('bois-plafond', [(A[0] - .2, CEIL, 3.2), (15.2, CEIL, 3.2), (15.2, CEIL, -19.4), (C[0] - .1, CEIL, -19.4),
                            (A[0] - .2, CEIL, A[1])])
    # Rampants bois et poutres noires obliques.
    for a, b, out_a, out_b in (((-6.75, 4.3, -8.7), (-3.55, 6.25, -7.0), (-6.8, 4.45, 2), (-4.4, 6.4, 2)),
                               ((7.2, 4.12, -11.3), (2.9, 6.8, -8.5), (13.5, 4.12, -1), (7.5, 7.4, 1))):
        g.face('bois-plafond', [a, b, out_b, out_a])
        g.beam('metal', a, b, .2, .32)
        g.beam('metal', b, (b[0] + (b[0] - a[0]) * .5, b[1] + (b[1] - a[1]) * .5, b[2] + (b[2] - a[2]) * .5), .2, .32)
    g.beam('metal', (-6.75, 4.3, -8.7), (-6.75, 4.3, 3), .24, .32)
    g.beam('metal', (7.2, 4.12, -11.3), (13.5, 4.12, -1), .24, .32)
    g.beam('metal', wall(8.6, 6.95), (2.9, 6.95, -10.2), .2, .3)
    g.beam('metal', (.3, 7.0, -13.4), (7.5, 6.9, -8.2), .16, .24)
    for x, y, z in ((-2.4, 8.17, -12), (-.6, 8.17, -15), (1.2, 8.17, -12.5), (3.6, 8.17, -14.5), (5.6, 8.17, -12),
                    (-3.6, 8.17, -9.5), (8, 8.17, -15), (10, 8.17, -12),
                    (6.1, 5.65, -7.6), (8.2, 4.9, -6.8), (9.8, 4.55, -5.6), (6.6, 6.0, -5)):
        g.cyl('metal', (x, y - .03, z), .13, .03)
        g.cyl('spot', (x, y - .045, z), .09, .02)

    # Mezzanine : dalle bois dessous, poutre noire, garde-corps vitré.
    poly = [(M1[0], M1[1]), (M2[0], M2[1]), (15, M2[1]), (15, -19.2), (M1[0], -19.2)]
    g.face('bois-plafond', [(x, MH - .28, z) for x, z in poly])
    g.face('parquet', [(x, MH, z) for x, z in reversed(poly)])
    for a, b in ((M1, M2), (M2, (15, M2[1])), ((M1[0], -19.2), M1)):
        g.beam('metal', (a[0], MH - .15, a[1]), (b[0], MH - .15, b[1]), .14, .34)
        n = max(1, round(math.dist(a, b) / 2.3))
        for i in range(n + 1):
            x, z = a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n
            g.box('metal', (x, MH + .55, z), (.07, 1.1, .07))
        g.beam('metal', (a[0], MH + 1.1, a[1]), (b[0], MH + 1.1, b[1]), .07, .06)
        g.beam('verre', (a[0], MH + .55, a[1]), (b[0], MH + .55, b[1]), .015, .95)
    # Balcon côté verrière, derrière le sapin.
    b0, b1 = (wall(8.2, MH, .1)), (M1[0], MH, M1[1])
    g.face('parquet', [b0, b1, (M1[0], MH, -19.2), wall(LEN, MH, .1)])
    g.beam('metal', (b0[0], MH - .12, b0[2]), (b1[0], MH - .12, b1[2]), .12, .26)
    g.beam('metal', (b0[0], MH + 1.1, b0[2]), (b1[0], MH + 1.1, b1[2]), .07, .06)
    g.beam('verre', (b0[0], MH + .55, b0[2]), (b1[0], MH + .55, b1[2]), .015, .95)
    # Poteau noir.
    g.box('metal', (7.2, 2, -11.3), (.24, 4.1, .24))
    # Spots sous la mezzanine.
    for x in (3.5, 5.5, 7.6, 9.6, 11.6, 13.4):
        for z in (-17.2, -13.6, -10.4):
            if z < edge(x) - .5 or (z < M2[1] - .5 and x > M2[0]):
                g.cyl('spot', (x, MH - .3, z), .08, .015)
    stair(g)
    stove(g)


def stair(g):
    bottom, top, steps = (6.0, 0, -16.9), (2.7, MH, -17.6), 17
    for i in range(1, steps):
        k = i / steps
        c = [bottom[j] + (top[j] - bottom[j]) * k for j in range(3)]
        g.box('chene', c, (.3, .08, 1.3), 12)
    for dz in (-.68, .68):
        a = (bottom[0], .05, bottom[2] + dz)
        b = (top[0], MH - .15, top[2] + dz)
        g.beam('metal', a, b, .09, .3)
        g.beam('metal', (a[0], a[1] + 1.05, a[2]), (b[0], b[1] + 1.05, b[2]), .06, .07)
        for i in range(0, 19):
            k = i / 18
            p = [a[j] + (b[j] - a[j]) * k for j in range(3)]
            g.box('metal', (p[0], p[1] + .55, p[2]), (.03, 1.0, .03))


def stove(g):
    c = (1.93, 0, -10.45)
    g.lathe('fonte', c, [(0, 0), (.58, 0), (.58, .06), (.2, .12), (.19, .5), (.3, .56)], 48)
    # Cuve, ouverture vers la caméra, puis coiffe.
    g.lathe('fonte', c, [(.3, .56), (.56, .68), (.69, .86), (.7, .94)], 48)
    g.lathe('metal', c, [(.7, .94), (.73, .95), (.73, 1.0), (.68, 1.01)], 48)
    front = -10
    g.lathe('fonte', c, [(.69, .98), (.69, 1.55)], 40, front + 68, front + 292)
    g.lathe('noir-brillant', c, [(.64, .98), (.64, 1.55)], 40, front + 68, front + 292)
    for ang in (front - 68, front - 24, front + 24, front + 68):
        a = math.radians(ang)
        g.tube('metal', [(c[0] + math.sin(a) * .7, .98, c[2] + math.cos(a) * .7),
                         (c[0] + math.sin(a) * .7, 1.55, c[2] + math.cos(a) * .7)], .018)
    g.lathe('metal', c, [(.69, 1.55), (.72, 1.56), (.72, 1.62), (.69, 1.63)], 48)
    g.lathe('fonte', c, [(.69, 1.63), (.62, 1.8), (.4, 2.05), (.22, 2.25), (.17, 2.45), (.165, 7.7)], 48)
    g.lathe('metal', c, [(.19, 4.3), (.19, 4.38)], 32)
    g.lathe('metal', c, [(.17, 7.55), (.34, 7.62), (.34, 8.2)], 32)
    g.cyl('braise', (c[0], .98, c[2]), .42, .03)
    for i, (dx, dz, ang) in enumerate(((0, .1, 15), (-.05, -.1, -35), (.1, 0, 60), (0, .02, 100))):
        g.beam('buche', (c[0] + dx - math.cos(math.radians(ang)) * .33, 1.06 + i * .04, c[2] + dz - math.sin(math.radians(ang)) * .33),
               (c[0] + dx + math.cos(math.radians(ang)) * .33, 1.09 + i * .04, c[2] + dz + math.sin(math.radians(ang)) * .33), .1)
