"""Salon, salle à manger, cuisine."""
import math
from lib import Local, rng


def sofa(pos, yaw, w=4.0, d=1.05, throw=None, cushions=()):
    s = Local('mobilier', pos, yaw)
    s.box('noyer', (0, .08, 0), (w - .2, .1, d - .2))
    s.soft('lin', (0, .28, 0), (w, .3, d), .07)
    s.soft('lin', (0, .62, -d / 2 + .11), (w, .42, .22), .09)
    for side in (-1, 1):
        s.soft('lin', (side * (w / 2 - .14), .52, .01), (.28, .36, d), .1)
    seat = (w - .56) / 3
    for i in range(3):
        x = -(w - .56) / 2 + seat * (i + .5)
        s.soft('lin', (x, .5, .1), (seat - .01, .17, d - .24), .075, puff=.18, n=14)
        s.soft('lin', (x, .73, -d / 2 + .3), (seat - .03, .43, .2), .09, pitch=-9, puff=.45, n=14)
    for x, m, size in cushions:
        s.soft(m, (x, .79, -d / 2 + .46), (size, size * .82, .15), .06, yaw=rng.uniform(-14, 14),
               pitch=-16, roll=rng.uniform(-7, 7), puff=.6, n=14)
    if throw is not None:
        for cy, cz, sy, sz, pitch in ((.87, -d / 2 + .1, .09, .34, 0), (.6, -d / 2 - .04, .6, .07, 0)):
            s.soft('plaid', (throw, cy, cz), (.75, sy, sz), .03, pitch=pitch, noise=.005, n=18)


def armchair(pos, yaw):
    a = Local('mobilier', pos, yaw)
    for x in (-.4, .4):
        a.beam('noyer', (x, 0, .42), (x, .62, .36), .06)
        a.beam('noyer', (x, 0, -.45), (x, .42, -.28), .06)
        a.beam('noyer', (x, .42, -.28), (x, 1.0, -.48), .055)
        a.soft('noyer', (x, .63, .0), (.085, .045, .88), .02)
        a.beam('noyer', (x, .34, -.3), (x, .34, .4), .05)
    a.beam('noyer', (-.4, .34, .39), (.4, .34, .39), .05)
    a.beam('noyer', (-.4, .95, -.47), (.4, .95, -.47), .08, .06)
    a.soft('lin-clair', (0, .43, .03), (.74, .17, .76), .08, puff=.2, noise=.008, n=18)
    a.soft('mouton', (0, .53, .05), (.7, .07, .72), .035, noise=.009, n=26)
    a.soft('lin-clair', (0, .76, -.3), (.72, .6, .14), .07, pitch=-17, puff=.3, n=14)
    a.soft('mouton', (0, .8, -.22), (.62, .62, .07), .035, pitch=-17, noise=.01, n=26)


def mug(t, x, y, z, m='ceramique'):
    t.cyl(m, (x, y, z), .045, .09, 16)
    t.tube(m, [(x + .045, y + .07, z), (x + .08, y + .06, z), (x + .08, y + .03, z), (x + .045, y + .02, z)], .009, 6)


def salon():
    sofa((-2.4, 0, -6.9), 135, throw=-1.55, cushions=((-1.4, 'taupe', .52), (-.95, 'lin-clair', .5), (1.25, 'taupe', .55), (1.55, 'gris-doux', .48)))
    sofa((2.95, 0, -7.4), -125, throw=1.45, cushions=((-1.5, 'lin-clair', .55), (-1.05, 'taupe', .46), (.95, 'taupe', .56), (1.45, 'lin-clair', .5)))
    armchair((-3.4, 0, -9.9), 40)
    armchair((-2.0, 0, -10.9), 14)

    g = Local('mobilier')
    g.face('tapis', [(-4.6, .012, -9.2), (-.4, .012, -11.4), (3.9, .012, -7.4), (1.6, .012, -2.2), (-1.9, .012, -3.4)])

    t = Local('mobilier', (-.66, 0, -8.05), -51)
    t.soft('noyer', (0, .44, 0), (2.2, .09, 1.0), .015)
    for x in (-.82, .82):
        t.soft('noyer', (x, .2, 0), (.13, .4, .82), .012)
    # Plateau de bougies, pommes de pin, tasse et livres.
    t.lathe('buche-coupe', (-.15, .49, 0), [(.001, 0), (.33, 0), (.35, .05), (.32, .05), (.31, .015), (.001, .015)], 40)
    for i in range(26):
        a = i / 26 * math.tau
        for _ in range(3):
            t.blob(('aiguille', 'aiguille-claire', 'aiguille')[_],
                   (-.15 + math.sin(a) * .25 + rng.uniform(-.03, .03), .55, math.cos(a) * .25 + rng.uniform(-.03, .03)),
                   .055, .03, .055, .45, 7, False)
        if i % 3 == 0:
            t.sphere('rouge' if i % 2 else 'buche', (-.15 + math.sin(a) * .26, .58, math.cos(a) * .26), .028, 8)
    mug(t, -.72, .485, -.05)
    for i, (m, s) in enumerate((('livre-a', (.42, .045, .3)), ('livre-b', (.38, .04, .27)), ('noyer', (.3, .012, .2)))):
        t.box(m, (.55, .507 + i * .043, .03), s, yaw=(8, -5, 4)[i])

    # Billot d'appoint.
    g.lathe('buche', (1.1, 0, -5.4), [(.001, 0), (.36, 0), (.34, .1), (.335, .46), (.36, .5)], 40)
    g.lathe('buche-coupe', (1.1, 0, -5.4), [(.36, .5), (.32, .515), (.001, .515)], 40)
    for r in (.07, .15, .23):
        g.lathe('noyer', (1.1, .516, -5.4), [(r, 0), (r - .012, .001)], 40)

    # Panier à plaid près de la cheminée.
    basket(g, (3.2, 0, -10.5), .5, .52)
    g.soft('plaid', (3.1, .55, -10.45), (.66, .22, .55), .1, yaw=20, roll=12, noise=.015, n=20)
    g.soft('plaid', (2.85, .42, -10.18), (.34, .46, .1), .045, yaw=25, noise=.01, n=16)
    # Panier du petit sapin.
    basket(g, (-6.15, 0, -7.9), .36, .55)


def basket(g, c, r, h):
    g.lathe('osier', c, [(.001, .01), (r * .8, .01), (r, h * .5), (r * .93, h), (r * .86, h), (r * .9, h * .5)], 40)
    for i in range(1, 9):
        y = h * i / 9
        rr = r * (.82 + .2 * math.sin(math.pi * min(1, i / 9)))
        g.tube('osier', [(c[0] + math.sin(a / 36 * math.tau) * rr, y, c[2] + math.cos(a / 36 * math.tau) * rr) for a in range(37)], .016, 6)


def chair(pos, yaw):
    c = Local('mobilier', pos, yaw)
    for x in (-.22, .22):
        c.beam('noyer', (x, 0, .22), (x, .45, .21), .045)
        c.beam('noyer', (x, 0, -.24), (x, .95, -.27), .045)
        c.beam('noyer', (x, .24, -.22), (x, .24, .2), .03)
    c.soft('noyer', (0, .46, 0), (.52, .05, .5), .02)
    c.soft('gris-doux', (0, .5, .02), (.45, .05, .42), .022)
    c.soft('noyer', (0, .9, -.265), (.5, .12, .035), .015)
    c.soft('noyer', (0, .72, -.255), (.46, .05, .025), .01)


def dining():
    g = Local('mobilier')
    g.soft('noyer', (6.8, .76, -15), (4.3, .07, 1.2), .015)
    for x in (5.0, 8.6):
        for z in (-15.42, -14.58):
            g.box('noyer', (x, .37, z), (.11, .74, .11))
    for i in range(4):
        x = 5.3 + i * 1.0
        chair((x, 0, -14.15), 180)
        chair((x, 0, -15.85), 0)
    chair((4.35, 0, -15), 90)
    chair((9.25, 0, -15), -90)
    # Vaisselle, verres, centre de table.
    for i in range(4):
        x = 5.3 + i * 1.0
        for z in (-14.65, -15.35):
            g.cyl('ceramique', (x, .797, z), .16, .012, 24)
            g.cyl('ceramique', (x, .81, z), .09, .012, 20)
            g.lathe('verre', (x + .25, .797, z), [(.04, 0), (.005, .01), (.005, .1), (.04, .13), (.045, .2)], 16)
            g.box('inox', (x - .22, .8, z), (.02, .006, .2))
    for i in range(34):
        x = 4.9 + i * .115
        g.blob('aiguille' if i % 2 else 'aiguille-claire', (x, .84, -15 + rng.uniform(-.09, .09)), .12, .055, .1, .5, 8, False)
        if i % 3 == 0:
            g.sphere('rouge', (x, .9, -15 + rng.uniform(-.1, .1)), .04, 8)
    for x in (5.35, 6.2, 6.8, 7.45, 8.2):
        g.cyl('lin-clair', (x, .8, -15.03), .022, .42 if x != 6.8 else .5, 12)
        g.blob('flamme-coeur', (x, 1.28 if x != 6.8 else 1.36, -15.03), .016, .04, .016, 0, 8)


def pendant(g, x, z, y):
    g.tube('metal', [(x, 3.6, z), (x, y + .26, z)], .008, 6)
    g.cyl('metal', (x, y + .24, z), .07, .06, 14)
    for i in range(18):
        a = i / 18 * math.pi
        g.tube('osier', [(x + math.sin(t / 24 * math.tau) * .3 * math.cos(a), y + math.cos(t / 24 * math.tau) * .24,
                          z + math.sin(t / 24 * math.tau) * .3 * math.sin(a)) for t in range(25)], .007, 4)
    for k in (-.6, -.25, .25, .6):
        r = .3 * math.sqrt(1 - k * k)
        g.tube('osier', [(x + math.sin(t / 24 * math.tau) * r, y + k * .24, z + math.cos(t / 24 * math.tau) * r) for t in range(25)], .007, 4)
    g.blob('ampoule', (x, y, z), .09, .11, .09, 0, 12)


def kitchen():
    g = Local('mobilier')
    for x, y in ((5.35, 2.55), (6.8, 2.6), (8.1, 2.55)):
        pendant(g, x, -15, y)
    # Fond : bas, plan, crédence, hauts.
    g.box('chene', (10.9, .45, -18.85), (5.2, .9, .65))
    g.box('marbre', (10.9, .93, -18.82), (5.25, .06, .72))
    g.box('marbre', (10.9, 1.4, -19.17), (5.2, .9, .05))
    g.box('chene', (10.9, 2.55, -18.98), (5.2, 1.35, .42))
    g.box('bandeau', (10.9, 1.86, -18.9), (5.0, .025, .1))
    for i in range(9):
        x = 8.3 + i * .65
        g.box('metal', (x, .45, -18.51), (.012, .86, .01))
        g.box('metal', (x, 2.55, -18.765), (.012, 1.33, .01))
        g.box('inox', (x + .3, .78, -18.5), (.2, .02, .02))
    g.soft('inox', (11.3, 2.05, -18.85), (1.3, .2, .6), .02)
    g.box('noir-brillant', (11.3, .97, -18.75), (.9, .015, .52))
    # Réfrigérateur.
    g.soft('inox', (7.95, 1.15, -18.85), (1.15, 2.3, .7), .02)
    g.box('metal', (7.95, 1.15, -18.49), (.014, 2.26, .01))
    for x in (7.86, 8.04):
        g.box('inox', (x, 1.35, -18.46), (.03, .9, .04))
    # Colonne fours.
    g.box('chene', (14.05, 1.6, -18.7), (1.3, 3.2, .9))
    for y in (1.05, 1.85):
        g.box('inox', (14.05, y, -18.23), (1.0, .68, .03))
        g.box('noir-brillant', (14.05, y - .04, -18.21), (.84, .42, .02))
        g.box('inox', (14.05, y + .25, -18.17), (.8, .03, .03))
    # Îlot.
    g.box('chene', (10.6, .46, -16.9), (3.4, .92, .95))
    g.soft('marbre', (10.6, .955, -16.9), (3.6, .07, 1.15), .012)
    for i in range(6):
        g.box('metal', (9.0 + i * .64, .46, -16.42), (.012, .88, .01))
    # Objets sur les plans.
    for x in (8.95, 9.2, 9.45, 9.8, 12.2, 12.5, 13.0):
        h = rng.uniform(.18, .34)
        g.cyl(rng.choice(('ceramique', 'noyer', 'noir-brillant', 'buche-coupe')), (x, .96, -18.85), rng.uniform(.06, .11), h, 16)
    g.box('noir-brillant', (13.1, 1.2, -18.9), (.3, .45, .35))
    for x, r in ((9.6, .18), (10.4, .1), (11.6, .14)):
        g.lathe('ceramique', (x, .99, -16.9), [(.001, 0), (r * .5, 0), (r, r * .8), (r * .92, r * .8)], 24)
        for i in range(5):
            g.sphere('rouge', (x + rng.uniform(-r, r) * .5, 1.02 + r * .6, -16.9 + rng.uniform(-r, r) * .5), .045, 8)
    # Tabourets non visibles derrière la table, étagère d'entrée.
    g.box('noyer', (4.0, .45, -18.9), (1.0, .9, .4))
    # Canapé de l'étage et guéridon.
    u = Local('mobilier', (8.3, 3.85, -12), -25)
    u.soft('gris-doux', (0, .3, 0), (1.9, .35, .9), .1)
    u.soft('gris-doux', (0, .68, -.33), (1.9, .5, .25), .12, puff=.3)
    for x in (-.85, .85):
        u.soft('gris-doux', (x, .5, 0), (.25, .4, .9), .1)
    u.soft('lin-clair', (-.4, .65, -.1), (.45, .38, .14), .06, pitch=-15, puff=.5)
    u.cyl('noyer', (-1.5, 0, .1), .28, .55, 20)
    # Fauteuil au bord droit.
    armchair((12.6, 0, -13.2), -60)


def build():
    salon()
    dining()
    kitchen()
