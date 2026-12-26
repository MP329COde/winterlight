"""Lac gelé, ponton, rochers, pins, rive boisée, ciel ; guirlandes de sapin."""
import math
import bpy
from lib import Local, mat, rng, TAU
from extras import card, cloud_sky, prop
from architecture import wall, LEN, MH, M1, M2


def needles(g, m, c, r, n=34, w=.035, flat=.45):
    for _ in range(n):
        a, b = rng.uniform(0, TAU), rng.uniform(-1, 1)
        s = math.sqrt(1 - b * b)
        d = (s * math.cos(a), b * flat, s * math.sin(a))
        root = tuple(c[i] + d[i] * r * .25 + rng.uniform(-.25, .25) * r for i in range(3))
        tip = tuple(root[i] + d[i] * r * .9 for i in range(3))
        side = (-d[2] * w, w * .6, d[0] * w)
        g.face(m, [tuple(root[i] - side[i] for i in range(3)), tuple(root[i] + side[i] for i in range(3)), tip])


def pine(g, x, z, h, spread):
    g.lathe('pin-ecorce', (x, -.3, z), [(h * .022, 0), (h * .012, h * .6), (.01, h)], 10)
    levels = int(h * 1.9)
    for i in range(levels):
        k = i / levels
        y = -.3 + h * (.3 + .68 * k)
        reach = spread * (1 - k) ** .85 + .3
        count = rng.randint(3, 7)
        turn = rng.uniform(0, TAU)
        for b in range(count):
            a = turn + b * TAU / count + rng.uniform(-.25, .25)
            length = reach * rng.uniform(.45, 1.45)
            root = (x, y + rng.uniform(-.12, .12), z)
            d = (math.cos(a), rng.uniform(-.12, .1), math.sin(a))
            card(g, 'rameau-neige', root, d, length, length * .75, length * .22, rng.uniform(-.25, .25))
            card(g, 'rameau', (root[0], root[1] - .1, root[2]), d, length * .92, length * .6, length * .26, rng.uniform(.8, 1.3))
    for b in range(6):
        a = b * TAU / 6
        card(g, 'rameau', (x, -.3 + h - .5, z), (math.cos(a) * .35, 1, math.sin(a) * .35), .75, .4)


def far_tree(g, x, z, h, snowy):
    for i in range(9):
        y = h * (.06 + .1 * i) - .3
        r = h * .21 * (1 - i * .095) * rng.uniform(.8, 1.2)
        far = math.hypot(x, z) > 68
        m = ('brume-neige' if far else 'pin-loin-neige') if (snowy and rng.random() < .5) else ('brume' if far else 'pin-loin')
        ring = [(x + math.cos(k * TAU / 11) * r * (1 if k % 2 else .55), y + rng.uniform(-.06, .06) * h * .3,
                 z + math.sin(k * TAU / 11) * r * (1 if k % 2 else .55)) for k in range(11)]
        for k in range(11):
            g.face(m, [ring[k], ring[(k + 1) % 11], (x, y + h * .18, z)])


def rock(g, x, z, r):
    asset = rng.choice(('namaqualand_boulder_02', 'namaqualand_boulder_05'))
    prop('exterieur', asset, (x, -.45, z), width=r * 2.2, yaw=rng.uniform(0, 360), faces=3500)
    g.blob('neige', (x, -.2 + r * .42, z), r * .62, r * .17, r * .5, .3, 16)


def outdoors():
    g = Local('exterieur')
    g.face('neige', [(-90, -.32, 10), (60, -.32, 10), (60, -.32, -90), (-90, -.32, -90)])
    # Lac : contour irrégulier.
    shore = [(-9, -14), (-16, -10), (-45, -6), (-70, -35), (-45, -62), (-15, -58), (-2, -44), (-10, -30), (-8.5, -22)]
    g.face('glace', [(x, -.3, z) for x, z in shore])
    for i, (ax, az) in enumerate(shore):
        bx, bz = shore[(i + 1) % len(shore)]
        for k in range(int(math.dist((ax, az), (bx, bz)) / 1.1)):
            t = k * 1.1 / math.dist((ax, az), (bx, bz))
            g.blob('neige', (ax + (bx - ax) * t + rng.uniform(-.6, .6), -.34, az + (bz - az) * t + rng.uniform(-.6, .6)),
                   rng.uniform(.7, 1.7), rng.uniform(.15, .35), rng.uniform(.7, 1.7), .25, 10)
    # Terrasse le long de la verrière, garde-corps et congères.
    for k in range(34):
        x, _, z = wall(k * LEN / 33, 0, -rng.uniform(.8, 1.5))
        g.blob('neige', (x, -.2, z), rng.uniform(.4, .9), rng.uniform(.1, .28), rng.uniform(.4, .9), .2, 12)
    # Ponton.
    for i in range(22):
        x, z = -14.2 + i * .24, -20.5 + i * .13
        g.box('ponton', (x, -.08, z), (.22, .08, 1.5), 62 - 90 + 90)
        if i % 5 == 0:
            for dz in (-.68, .68):
                g.cyl('ponton', (x + dz * .45, -.35, z + dz * .88), .07, .75, 8)
                g.blob('neige', (x + dz * .45, .42, z + dz * .88), .11, .07, .11, .2, 8)
    for i in range(48):
        g.sphere('ampoule', (-13.85 + i * .11, -.02, -19.65 + i * .06), .025, 6)
    g.box('metal', (-9.3, .18, -17.4), (.2, .3, .2))
    g.sphere('ampoule', (-9.3, .18, -17.29), .07, 8)
    for x, z, r in ((-7.4, -20.5, 1.5), (-6.0, -19.6, .9), (-8.8, -23, 1.1), (-4.5, -22, 1.3), (-11.5, -14.5, .8),
                    (-10, -13, .5), (-6.8, -17.6, .6), (-3, -25, 1.6), (-18, -12, 1.2)):
        rock(g, x, z, r)
    # Buissons nus.
    for bx, bz in ((-9.6, -12.6), (-8.4, -15.8), (-5.6, -18.2)):
        for i in range(30):
            a, l = rng.uniform(0, TAU), rng.uniform(.3, .8)
            g.tube('pin-ecorce', [(bx, -.3, bz), (bx + math.cos(a) * l * .35, -.3 + l * .6, bz + math.sin(a) * l * .35),
                                  (bx + math.cos(a) * l * .65, -.3 + l * rng.uniform(.8, 1.2), bz + math.sin(a) * l * .65)], .008, 4)
    # Grands pins proches.
    for x, z, h, s in ((-8.4, -29, 10.5, 1.9), (-5.0, -36, 12.5, 2.0), (-13.5, -34, 6.5, 1.5), (-2.4, -33, 10, 1.8),
                       (-25, -7, 9, 2.4)):
        pine(g, x, z, h, s)
    # Rive boisée au-delà du lac.
    for _ in range(1100):
        a = rng.uniform(math.radians(-88), math.radians(8))
        r = rng.uniform(63, 78)
        x, z = math.sin(a) * r, -math.cos(a) * r
        far_tree(g, x, z, rng.uniform(2.2, 4.6) * (1 + (r - 63) / 40), rng.random() < .7)
    for _ in range(120):
        far_tree(g, rng.uniform(-18, -3), rng.uniform(-66, -52), rng.uniform(2.5, 5.5), True)


def sky():
    img = cloud_sky()
    mat('ciel', '#000000', 1, emit='#000000', strength=1.05, img=img)
    g = Local('ciel')
    R, seg, rows = 88, 48, 16
    for i in range(seg):
        for j in range(rows):
            pts, uv = [], []
            for a, b in ((i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)):
                th, fi = TAU * a / seg, -.06 + (math.pi / 2 + .06) * b / rows
                pts.append((math.cos(fi) * math.sin(th) * R, math.sin(fi) * R, math.cos(fi) * math.cos(th) * R))
                uv.append((a / seg, max(0, fi / (math.pi / 2))))
            g.face('ciel', pts, True, uv)


def garland(path, r=.17, bulbs=9):
    """Guirlande de sapin le long d'une polyligne, avec ampoules chaudes."""
    g = Local('decor')
    carry = 0
    for a, b in zip(path, path[1:]):
        d = math.dist(a, b)
        for k in range(int(d / .085) + 1):
            c = tuple(a[i] + (b[i] - a[i]) * k * .085 / d for i in range(3))
            needles(g, 'aiguille' if rng.random() < .65 else 'aiguille-claire', c, r * 1.15, 34, .011, 1)
        for k in range(max(1, int(d * bulbs))):
            t = (k + rng.random() * .5) / max(1, int(d * bulbs))
            c = [a[i] + (b[i] - a[i]) * t + rng.uniform(-r, r) * .7 for i in range(3)]
            g.sphere('ampoule', tuple(c), .022, 6)


def swag(a, b, sag, n=14):
    return [tuple(a[i] + (b[i] - a[i]) * k / n - (sag * 4 * (k / n) * (1 - k / n) if i == 1 else 0) for i in range(3))
            for k in range(n + 1)]


def decor():
    garland([(-6.6, 4.08, -8.55), (-5.0, 5.05, -7.8), (-3.5, 5.98, -7.05), (-2.4, 6.6, -6.6)], .24, 14)
    garland([(-6.62, 4.05, -8.6), (-6.62, 4.05, -3)], .2, 12)
    garland([(2.95, 6.52, -8.55), (4.4, 5.65, -9.45), (5.8, 4.8, -10.3), (7.1, 4.0, -11.2)], .2, 14)
    # Festons sur le garde-corps.
    for a, b, n in ((M1, M2, 4), ((M2[0], M2[1]), (13.5, M2[1]), 2)):
        for i in range(n):
            p = (a[0] + (b[0] - a[0]) * i / n, MH + 1.12, a[1] + (b[1] - a[1]) * i / n + .08)
            q = (a[0] + (b[0] - a[0]) * (i + 1) / n, MH + 1.12, a[1] + (b[1] - a[1]) * (i + 1) / n + .08)
            garland(swag(p, q, .28), .13, 11)
    # Terrasse : garde-corps et guirlande extérieure.
    g = Local('decor')
    a, b = wall(5.4, 1.0, -2.2), wall(LEN, 1.0, -2.2)
    g.beam('metal', a, b, .06)
    for i in range(7):
        p = [a[j] + (b[j] - a[j]) * i / 6 for j in range(3)]
        g.box('metal', (p[0], .4, p[2]), (.06, 1.3, .06))
    for i in range(3):
        p = tuple(a[j] + (b[j] - a[j]) * i / 3 for j in range(3))
        q = tuple(a[j] + (b[j] - a[j]) * (i + 1) / 3 for j in range(3))
        garland(swag(p, q, .14), .08, 9)
    # Rondelles et pommes de pin au pied du sapin de gauche, lueurs près de l'escalier.
    for x, z in ((5.5, -16.0), (5.9, -15.6)):
        needles(g, 'aiguille', (x, .5, z), .35, 160, .02, 1.6)
        for _ in range(30):
            g.sphere('ampoule', (x + rng.uniform(-.2, .2), .5 + rng.uniform(-.3, .4), z + rng.uniform(-.2, .2)), .016, 5)
        g.cyl('osier', (x, 0, z), .2, .25, 14)


def build():
    outdoors()
    sky()
    decor()
