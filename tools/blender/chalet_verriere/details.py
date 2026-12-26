"""Couche de détails : boules du grand sapin, objets, textiles, chalet sur l'autre rive."""
import math
from lib import Local, rng, TAU
from extras import prop
from exterieur import garland, swag
from architecture import MH, wall, LEN

TREE = (0, 0, -13.6)


def baubles():
    g = Local('decor')
    for i in range(150):
        k = (i + .5) / 150
        k = 1 - math.sqrt(1 - k * .97)          # plus dense en bas, comme la couronne
        y = 1.05 + k * 4.25
        a = i * 2.39996
        r = 1.42 * (1 - (y - .9) / 4.75) ** .95 * rng.uniform(.86, 1.0) + .07
        c = (TREE[0] + math.sin(a) * r, y + rng.uniform(-.08, .08), TREE[2] + math.cos(a) * r)
        size = rng.uniform(.055, .095) * (1 - k * .35)
        m = rng.choice(('or', 'or', 'creme', 'creme', 'creme', 'or', 'grenat'))
        g.sphere(m, c, size, 14)
        g.cyl('or', (c[0], c[1] + size * .92, c[2]), size * .25, size * .3, 8)


def fringe(g, a, b, length=.09, step=.035, lift=.0, m='frange'):
    n = int(math.dist(a, b) / step)
    for i in range(n):
        t = (i + .5) / n
        p = tuple(a[j] + (b[j] - a[j]) * t for j in range(3))
        dx, dz = -(b[2] - a[2]), b[0] - a[0]
        ln = math.hypot(dx, dz) or 1
        e = (p[0] + dx / ln * length + rng.uniform(-.012, .012), p[1] - lift, p[2] + dz / ln * length + rng.uniform(-.012, .012))
        g.tube(m, [p, e], .0045, 4)


def textiles():
    g = Local('mobilier')
    rug = [(-4.6, .016, -9.2), (-.4, .016, -11.4), (3.9, .016, -7.4), (1.6, .016, -2.2), (-1.9, .016, -3.4)]
    for i in range(len(rug)):
        a, b = rug[i], rug[(i + 1) % len(rug)]
        g.tube('frange', [a, b], .018, 6)
        if i in (0, 2):
            fringe(g, a, b, .13, .05)
    # Pans de plaid à franges au dos des canapés.
    for pos, yaw, x in (((-2.4, 0, -6.9), 135, -1.55), ((2.95, 0, -7.4), -125, 1.45)):
        s = Local('mobilier', pos, yaw)
        s.soft('plaid', (x, .52, -.625), (.73, .62, .035), .015, noise=.006, n=18)
        fringe(s, (x + .36, .22, -.64), (x - .36, .22, -.64), .02, .03, .09, 'plaid')
        # Passepoil et pieds.
        for px in (-1.85, -.6, .6, 1.85):
            s.cyl('noyer', (px, 0, .4), .035, .09, 10)
        for i in range(3):
            cx = -1.147 + 1.147 * i
            s.tube('gris-doux', [(cx - .53, .585, .505), (cx + .53, .585, .505)], .008, 6)


def bottle(g, x, y, z, m, h=.32):
    g.lathe(m, (x, y, z), [(.001, 0), (.042, 0), (.044, h * .6), (.014, h * .78), (.014, h), (.001, h)], 16)


def objects():
    g = Local('mobilier')
    # Table basse.
    prop('mobilier', 'wooden_bowl_01', (-.15, .49, -7.3), width=.3)
    prop('mobilier', 'ceramic_vase_01', (-1.25, .49, -8.55), height=.28)
    for i in range(4):
        g.sphere(('or', 'grenat', 'creme', 'or')[i], (-.15 + rng.uniform(-.07, .07), .57, -7.3 + rng.uniform(-.07, .07)), .05, 14)
    mug(g, .95, .52, -5.45)
    # Table à manger : chandeliers, serviettes, bouteilles.
    for x in (5.75, 7.75):
        prop('mobilier', 'brass_candleholders', (x, .8, -15), height=.4, yaw=rng.uniform(0, 180))
    for i in range(4):
        x = 5.3 + i
        for z in (-14.65, -15.35):
            g.soft('rouge', (x, .83, z), (.09, .025, .16), .01, yaw=rng.uniform(-10, 10))
    for x in (6.45, 7.2):
        bottle(g, x, .8, -14.9, 'bouteille')
    # Cuisine : étagères, vaisselle, pots, bouteilles.
    for y in (1.3, 1.62):
        g.box('noyer', (12.9, y, -19.02), (1.0, .035, .26))
        for i in range(5):
            x = 12.5 + i * .2
            if i % 2:
                bottle(g, x, y + .02, -19.02, rng.choice(('bouteille', 'verre', 'ceramique')), rng.uniform(.2, .26))
            else:
                g.cyl(rng.choice(('ceramique', 'buche-coupe', 'noir-brillant')), (x, y + .02, -19.02), .065, rng.uniform(.09, .18), 14)
    prop('mobilier', 'brass_pot_01', (11.15, .985, -18.75), height=.22)
    prop('mobilier', 'jug_01', (9.9, .965, -18.85), height=.34)
    prop('mobilier', 'ceramic_vase_02', (9.15, .99, -16.75), height=.34)
    prop('mobilier', 'potted_plant_02', (12.95, .97, -18.75), height=.42)
    for i in range(4):
        bottle(g, 10.75 + i * .12, .99, -17.1 - (i % 2) * .08, 'bouteille', .3)
    g.box('noyer', (11.9, 1.0, -16.85), (.55, .035, .35), yaw=8)
    for i in range(14):
        g.sphere('rouge' if i % 3 else 'buche-coupe', (11.9 + rng.uniform(-.2, .2), 1.05, -16.85 + rng.uniform(-.12, .12)), .038, 10)
    # Console et objets sous la mezzanine.
    g.box('noyer', (4.15, .84, -18.9), (1.3, .05, .42))
    prop('mobilier', 'ceramic_vase_01', (3.7, .9, -18.9), height=.42)
    prop('mobilier', 'wooden_lantern_01', (4.5, .9, -18.85), height=.45)
    g.box('noyer', (4.15, 1.9, -19.17), (.95, .75, .06))
    g.box('livre-b', (4.15, 1.9, -19.13), (.82, .62, .02))
    g.box('livre-a', (4.15, 1.76, -19.115), (.82, .3, .01))
    # Plantes et lanternes au sol.
    prop('mobilier', 'potted_plant_02', (13.9, 0, -15.3), height=1.3)
    prop('mobilier', 'potted_plant_02', (13.6, MH, -10.4), height=1.1, yaw=60)
    for x, z, h in ((-5.55, -10.3, .62), (-5.1, -10.85, .44), (-1.3, -15.9, .55)):
        prop('mobilier', 'wooden_lantern_01', (x, 0, z), height=h, yaw=rng.uniform(0, 90))
        g.blob('flamme-coeur', (x, h * .36, z), .025, .05, .025, 0, 8)
    # Panier à bûches près de la cheminée.
    prop('mobilier', 'wicker_basket_01', (3.85, 0, -11.7), width=.75)
    for i in range(9):
        x, y = 3.62 + (i % 4) * .15 + rng.uniform(-.03, .03), .22 + (i // 4) * .12
        g.beam('buche', (x, y, -11.95), (x + rng.uniform(-.06, .06), y + rng.uniform(0, .08), -11.45), .11)
        g.sphere('buche-coupe', (x, y, -11.43), .05, 8)


def mug(g, x, y, z):
    g.cyl('ceramique', (x, y, z), .05, .095, 18)
    g.cyl('noyer', (x, y + .093, z), .043, .004, 18)


def wreath(c, r, n=34):
    path = [(c[0] + math.cos(i / n * TAU) * r, c[1] + math.sin(i / n * TAU) * r, c[2]) for i in range(n + 1)]
    garland(path, .11, 7)
    g = Local('decor')
    for dx, rz in ((-.09, 25), (.09, -25)):
        g.soft('grenat', (c[0] + dx, c[1] - r, c[2] + .14), (.2, .1, .05), .02, roll=rz)
        g.box('grenat', (c[0] + dx * .7, c[1] - r - .18, c[2] + .14), (.07, .3, .02), roll=rz * .5)


def festive():
    # Couronne au-dessus de la cuisine, guirlande le long de l'escalier et du plan de travail.
    wreath((11.3, 2.75, -18.55), .34)
    garland([(5.6, 1.25, -16.25), (4.4, 2.6, -16.55), (3.1, 4.0, -16.9)], .12, 10)
    garland([(3.55, .92, -18.72), (4.75, .92, -18.72)], .09, 10)
    for i in range(3):
        garland(swag((8.3 + i * 1.9, 3.35, -18.6), (10.2 + i * 1.9, 3.35, -18.6), .18), .07, 9)


def star():
    g = Local('decor')
    c, out = (TREE[0], 5.82, TREE[2] + .12), []
    for i in range(10):
        a, r = i / 10 * TAU, .26 if i % 2 == 0 else .11
        out.append((c[0] + math.sin(a) * r, c[1] + math.cos(a) * r, c[2]))
    for i in range(10):
        a, b = out[i], out[(i + 1) % 10]
        g.face('bandeau', [(c[0], c[1], c[2] + .07), a, b])
        g.tube('or', [a, b], .014, 6)


def build():
    star()
    baubles()
    textiles()
    objects()
    festive()
