"""Dernière couche : grand sapin dense, cadeaux kraft, flambée, étage, cuisine, salle à manger."""
import math
from lib import Local, rng, TAU
from extras import card
from architecture import MH, M1, M2, edge

TREE = (0, 0, -13.6)


def radius(y):
    return 1.45 * max(0, 1 - (y - .9) / 4.75) ** .92 + .08


def tree():
    g = Local('decor')
    # Rameaux supplémentaires : couronne plus dense et plus sombre.
    for i in range(800):
        k = 1 - math.sqrt(1 - rng.random() * .96)
        y = 1.05 + k * 4.45
        a = rng.uniform(0, TAU)
        r = radius(y)
        root = (TREE[0] + math.sin(a) * r * .35, y, TREE[2] + math.cos(a) * r * .35)
        ln = r * rng.uniform(.6, .78)
        card(g, 'rameau-sapin', root, (math.sin(a), rng.uniform(-.25, .1), math.cos(a)),
             ln, ln * .42, ln * .18, rng.uniform(-.8, .8))
    # Lumières semées dans toute la couronne (pas de spirale).
    for i in range(620):
        k = 1 - math.sqrt(1 - rng.random() * .97)
        y = 1.0 + k * 4.55
        a = rng.uniform(0, TAU)
        r = radius(y) * rng.uniform(.72, 1.04)
        g.sphere('ampoule', (TREE[0] + math.sin(a) * r, y, TREE[2] + math.cos(a) * r), .013, 6)


def gift(g, x, z, w, h, d, yaw, paper, ribbon, y=0):
    b = Local('decor', (x, y, z), yaw)
    b.soft(paper, (0, h / 2, 0), (w, h, d), .012, n=3)
    b.box(ribbon, (0, h / 2, 0), (.045, h + .006, d + .006))
    b.box(ribbon, (0, h / 2, 0), (w + .006, h + .006, .045))
    for side in (-1, 1):
        b.tube(ribbon, [(0, h + .005, 0), (side * .07, h + .075, .015), (side * .12, h + .035, 0), (0, h + .008, 0)], .013, 6)
        b.tube(ribbon, [(0, h + .008, 0), (side * .06, h + .012, .07), (side * .11, h + .004, .13)], .009, 5)


def gifts():
    g = Local('decor')
    spots = [(-1.5, -12.75), (-1.0, -12.3), (-.45, -12.05), (.1, -12.2), (.68, -11.95), (1.22, -12.4), (1.6, -12.95),
             (-1.8, -13.3), (-1.2, -13.0), (.42, -12.65), (1.05, -12.9), (-.15, -11.65), (-.78, -11.75), (1.75, -12.2), (-2.0, -12.45)]
    for i, (x, z) in enumerate(spots):
        w, h, d = rng.uniform(.32, .52), rng.uniform(.2, .4), rng.uniform(.3, .45)
        paper, ribbon = [('kraft', 'rouge'), ('kraft', 'rouge'), ('kraft-clair', 'rouge'), ('rouge', 'creme'), ('creme', 'rouge')][i % 5]
        yaw = rng.uniform(-35, 35)
        gift(g, x, z, w, h, d, yaw, paper, ribbon)
        if i % 4 == 1:
            gift(g, x, z, w * .6, h * .6, d * .6, yaw + 25, 'kraft-clair', 'grenat', h + .005)


def flames():
    g = Local('decor')
    cx, cz = 1.93, -10.3
    for i in range(16):
        x = cx + rng.uniform(-.3, .3)
        z = cz + rng.uniform(-.12, .12)
        h = rng.uniform(.18, .46) * (1 - abs(x - cx))
        m = 'flamme' if i % 3 else 'flamme-coeur'
        lean = rng.uniform(-.07, .07)
        g.lathe(m, (x, 1.08, z), [(.001, 0), (.045, h * .2), (.032, h * .5)], 8)
        top = [(.032, h * .5), (.001, h)]
        g.lathe(m, (x + lean * .4, 1.08, z), top, 8)
    for x, ang in ((-.14, 24), (.12, -28), (.0, 3)):
        a = math.radians(ang)
        g.beam('buche', (cx + x - math.cos(a) * .3, 1.07, cz + .1 - math.sin(a) * .3),
               (cx + x + math.cos(a) * .3, 1.14, cz + .1 + math.sin(a) * .3), .1)
    for _ in range(60):
        g.sphere('braise', (cx + rng.uniform(-.4, .4), 1.015, cz + rng.uniform(-.2, .25)), rng.uniform(.015, .04), 6)


def upstairs():
    g = Local('mobilier')
    # Balustres noirs sur la partie gauche de la mezzanine.
    n = 22
    for i in range(n):
        x = M1[0] + i * .17
        g.box('metal', (x, MH + .55, edge(x) - .06), (.022, 1.08, .022))
    # Porte encadrée, bibliothèque et lampadaire.
    for dx in (-.62, .62):
        g.box('noyer', (8.6 + dx, MH + 1.25, -19.1), (.1, 2.5, .08))
    g.box('noyer', (8.6, MH + 2.52, -19.1), (1.34, .1, .08))
    for row in range(4):
        y = MH + .35 + row * .48
        g.box('noyer', (11.9, y, -19.02), (1.5, .04, .32))
        x = 11.22
        while x < 12.55:
            w, h = rng.uniform(.035, .075), rng.uniform(.22, .36)
            g.box(rng.choice(('livre-a', 'livre-b', 'grenat', 'noyer', 'ceramique')), (x, y + h / 2 + .02, -19.02), (w, h, .2))
            x += w + rng.uniform(.004, .03)
    g.tube('metal', [(10.4, MH, -12.6), (10.4, MH + 1.6, -12.6)], .018, 8)
    g.lathe('bandeau', (10.4, MH + 1.45, -12.6), [(.24, 0), (.16, .3)], 24)


def kitchen():
    g = Local('mobilier')
    # Tabourets, cheminée de hotte, veines du marbre, poignées.
    for i in range(3):
        x = 9.5 + i * 1.05
        g.cyl('noyer', (x, .68, -15.95), .19, .05, 24)
        for dx in (-.13, .13):
            for dz in (-.13, .13):
                g.beam('metal', (x + dx * 1.25, 0, -15.95 + dz * 1.25), (x + dx, .68, -15.95 + dz), .022)
        g.tube('metal', [(x + math.sin(a / 16 * TAU) * .17, .28, -15.95 + math.cos(a / 16 * TAU) * .17) for a in range(17)], .009, 6)
    g.box('inox', (11.3, 2.75, -18.95), (.42, 1.2, .32))
    for _ in range(26):
        x, y = rng.uniform(8.4, 13.4), rng.uniform(1.0, 1.8)
        g.tube('veine', [(x, y, -19.14), (x + rng.uniform(.1, .4), y + rng.uniform(-.15, .15), -19.14),
                         (x + rng.uniform(.4, .8), y + rng.uniform(-.25, .25), -19.14)], .004, 4)
    for x in (9.0, 9.6, 10.2, 10.8, 11.4):
        g.box('inox', (x, .72, -16.41), (.3, .018, .018))


def dining():
    g = Local('mobilier')
    g.box('chemin', (6.8, .798, -15), (4.3, .004, .42))
    for i in range(4):
        x = 5.3 + i
        for z, s in ((-14.65, 1), (-15.35, -1)):
            g.box('inox', (x + .2, .8, z), (.02, .006, .2))
            g.lathe('verre', (x - .28, .797, z - s * .1), [(.035, 0), (.03, .11)], 14)


def living():
    g = Local('mobilier')
    # Coin de lecture : revue ouverte, soucoupe et branches sur la table basse.
    for side in (-1, 1):
        g.box('livre-b', (-1.0 + side * .09, .498, -7.55), (.18, .008, .25), yaw=-51, roll=side * 3)
    g.cyl('ceramique', (-.95, .49, -8.7), .09, .012, 20)
    g.cyl('ceramique', (-.95, .5, -8.7), .045, .08, 16)
    d = Local('decor')
    for i in range(18):
        a = i / 18 * TAU
        card(d, 'rameau', (-.66 - .15 * math.cos(a) * 0, .55, -8.05), (math.cos(a), .12, math.sin(a)), .32, .18, .06)


def fur():
    """Mèches de toison sur les fauteuils."""
    for pos, yaw in (((-3.4, 0, -9.9), 40), ((-2.0, 0, -10.9), 14)):
        g = Local('mobilier', pos, yaw)
        for _ in range(2400):
            if rng.random() < .5:
                p = (rng.uniform(-.34, .34), .565, rng.uniform(-.3, .4))
                n = (0, 1, 0)
            else:
                t = rng.uniform(-.29, .29)
                p = (rng.uniform(-.3, .3), .8 + t * .956, -.22 - t * .292 + .04)
                n = (0, .29, .956)
            tip = tuple(p[i] + n[i] * rng.uniform(.015, .04) + rng.uniform(-.025, .025) for i in range(3))
            side = rng.uniform(-.008, .008), rng.uniform(-.008, .008)
            g.face('toison', [(p[0] - .007, p[1], p[2] + side[0]), (p[0] + .007, p[1] + side[1], p[2]), tip])


def build():
    fur()
    tree()
    gifts()
    flames()
    upstairs()
    kitchen()
    dining()
    living()
