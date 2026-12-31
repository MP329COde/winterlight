// Maisons : styles d'ici et d'ailleurs.
export function houses({ add, vol, around, win, door, part }) {
  const win2 = { width: 1, height: 1.45 };

  let v = vol('v1', 8, 7, 2, 2.9, { wall: 'siding', wallColor: '#6d5a7a', pitch: 50, cover: 'slate', axis: 'z' });
  add('victorienne', 'Maison victorienne', 'house', 'Tourelle d’angle, perron, boiseries blanches et grand pignon.', { blocks: [v], trim: '#f4f0e6', base: { height: .7, finish: 'brick' },
    openings: [door(-1, { color: '#7d1f24' }), win('front', -2.9, 1.1, 1, 1.5, { shape: 'arched' }), win('front', -2.7, 3.7, 1, 1.5), win('front', -.6, 3.7, 1, 1.5),
      win('front', 0, 6.2, .9, .9, { shape: 'round', sill: false }), ...around(v, ['left', 'right', 'back'], [0, 1], { ...win2, frame: '#ffffff' })],
    features: [part('tower', { x: 4, width: 3, height: 7.2 }), part('porch', { x: -1.2, y: 2.55, width: 2.6, depth: 1.2 }), part('steps', { x: -1, width: 1.6, height: .3 }), part('chimney', { x: -.55, z: -.2 })],
    decor: { eaves: true, gables: true, frames: false, cornice: true } });

  v = vol('v1', 9, 7, 2, 2.8, { wall: 'timbered', pitch: 55, cover: 'thatch', overhang: .6 });
  add('tudor', 'Chaumière à colombages', 'house', 'Large toit de chaume, pans de bois et lucarnes.', { blocks: [v], trim: '#3a2416', base: { height: .6, finish: 'drystone' },
    openings: [door(0, { color: '#4a3628' }), ...[-3.1, -1.7, 1.7, 3.1].map(x => win('front', x, 1, .9, 1.2, { shape: 'georgian' })), ...[-2.6, 0, 2.6].map(x => win('front', x, 3.7, .9, 1.2, { shape: 'georgian' })),
      ...around(v, ['left', 'right', 'back'], [0, 1], { width: .9, height: 1.2, shape: 'georgian' })],
    features: [part('chimney', { x: .65, z: 0, width: .8, height: 1.4 }), part('dormer', { x: -2.2, width: 1.3, height: 1 }), part('dormer', { x: 2.2, width: 1.3, height: 1 }), part('lantern', { x: .95, y: 1.9 })],
    decor: { eaves: true, icicles: true } });

  v = vol('v1', 6.5, 8, 3, 2.8, { wall: 'brick', roof: 'stepped', pitch: 50, cover: 'tile', axis: 'z' });
  add('flamande', 'Maison flamande', 'house', 'Pignon à redans, briques et hautes fenêtres alignées.', { blocks: [v], trim: '#f2ead8', base: { height: .5, finish: 'ashlar' },
    openings: [door(-1.9, { color: '#2f5d46' }), ...[0, 1.9].map(x => win('front', x, .9, 1.1, 1.6, { shape: 'french' })), ...[-1.9, 0, 1.9].flatMap(x => [3.6, 6.4].map(y => win('front', x, y, 1, 1.6, { shape: 'french' }))),
      win('front', 0, 9, .9, 1.1, { shape: 'arched' }), ...around(v, ['back'], [0, 1, 2], win2)],
    features: [part('flowerbox', { x: 0, y: 3.25 }), part('flowerbox', { x: -1.9, y: 3.25 }), part('flowerbox', { x: 1.9, y: 3.25 }), part('weathervane', { x: 0, z: 0 })],
    decor: { gables: true, cornice: true, quoins: true } });

  v = vol('v1', 10, 8, 2, 2.9, { wall: 'plaster', wallColor: '#e9dcc0', roof: 'mansard', pitch: 46, cover: 'slate', overhang: .25 });
  add('pavillon', 'Hôtel particulier mansardé', 'house', 'Toit à la Mansart, pierre d’angle et perron.', { blocks: [v], trim: '#3a3e46', base: { height: .6, finish: 'ashlar' },
    openings: [door(0, { color: '#27435c', width: 1.3, height: 2.3 }), ...[-3.8, -2.1, 2.1, 3.8].map(x => win('front', x, .9, 1, 1.7, { shape: 'arched' })),
      ...[-3.8, -2.1, 0, 2.1, 3.8].map(x => win('front', x, 3.5, 1, 1.7, { shape: 'french', shutters: false })), ...around(v, ['left', 'right', 'back'], [0, 1], win2)],
    features: [part('steps', { width: 2.2, height: .4 }), part('dormer', { x: -2.6, width: 1.2, height: 1.1 }), part('dormer', { x: 2.6, width: 1.2, height: 1.1 }), part('dormer', { x: 0, width: 1.2, height: 1.1 }),
      part('balcony', { y: 3.05, width: 2, depth: .6 }), part('chimney', { x: -.6, z: 0 }), part('chimney', { x: .6, z: 0 })],
    decor: { eaves: true, cornice: true, quoins: true } });

  v = vol('v1', 11, 8, 2, 3, { wall: 'planks', wallColor: '#7a4a2c', pitch: 24, cover: 'planks', overhang: 1.1, axis: 'z' });
  add('suisse', 'Grand chalet suisse', 'house', 'Balcons de bois sur toute la façade et soubassement de pierre.', { blocks: [v], trim: '#4c2f20', base: { height: 1, finish: 'stone' }, snow: 1,
    openings: [door(0), ...[-4, -2.2, 2.2, 4].map(x => win('front', x, 1.1, 1, 1.2, { shutters: true, shutterColor: '#8c1d26' })),
      ...[-3.6, -1.2, 1.2, 3.6].map(x => win('front', x, 3.9, 1, 1.3, { shutters: true, shutterColor: '#8c1d26' })), win('front', 0, 6.4, .9, .9, { shape: 'round', sill: false }),
      ...around(v, ['left', 'right', 'back'], [0, 1], { ...win2, shutters: true, shutterColor: '#8c1d26' })],
    features: [part('balcony', { y: 3.05, width: 10.6, depth: 1 }), part('flowerbox', { x: -3.6, y: 3.6 }), part('flowerbox', { x: 3.6, y: 3.6 }), part('lantern', { x: -1, y: 1.9 }), part('chimney', { x: .55, z: -.3 })],
    decor: { eaves: true, gables: true, icicles: true } });

  v = vol('v1', 11, 7, 1, 3.2, { wall: 'plaster', wallColor: '#e9e4d8', roof: 'butterfly', pitch: 16, cover: 'metal', overhang: .7 });
  add('papillon', 'Villa papillon', 'house', 'Toit en ailes relevées et façade très vitrée.', { blocks: [v], trim: '#2a2c30', base: { height: .15, finish: 'ashlar' },
    openings: [{ kind: 'bay', block: 'v1', face: 'front', x: -2.4, y: 0, width: 5, height: 2.7, cols: 4, frame: '#1d1f24' }, door(1.3, { color: '#c9932e' }),
      win('front', 3.7, .9, 1.6, 1.5, { frame: '#1d1f24' }), ...around(v, ['left', 'right', 'back'], [0], { width: 1.6, height: 1.8, frame: '#1d1f24' })],
    features: [part('terrace', { x: -2.4, width: 5.6, depth: 2.4, height: .15 })], decor: { eaves: true, colors: 'cold' } });

  v = vol('v1', 8, 7, 1, 2.9, { wall: 'timber', wallColor: '#6e2a22', roof: 'pagoda', pitch: 34, cover: 'tile', overhang: .9 });
  const upper = vol('v2', 4.4, 4, 2, 2.6, { wall: 'timber', wallColor: '#6e2a22', roof: 'pagoda', pitch: 40, cover: 'tile', overhang: .7 });
  add('pagode', 'Pavillon japonais', 'house', 'Deux toits relevés superposés et lanternes.', { blocks: [v, upper], trim: '#2a1c12', base: { height: .5, finish: 'stone' },
    openings: [{ kind: 'bay', block: 'v1', face: 'front', x: 0, y: .1, width: 3.4, height: 2.2, cols: 6, rows: 3, frame: '#2a1c12' }, ...[-3, 3].map(x => win('front', x, 1, 1, 1.2, { shape: 'round', sill: false })),
      win('front', 0, 3.6, 1.4, 1, {}, 'v2'), ...around(v, ['left', 'right'], [0], { width: 1.2, height: 1.3 })],
    features: [part('lantern', { x: -2.1, y: 1.7, width: .4 }), part('lantern', { x: 2.1, y: 1.7, width: .4 }), part('steps', { width: 2.4, height: .4 })], decor: { eaves: true, colors: 'candy' } });

  v = vol('v1', 7.5, 6.5, 1, 3, { wall: 'planks', wallColor: '#8a5226', pitch: 52, cover: 'planks', overhang: .6, axis: 'z' });
  add('painepices', 'Maison en pain d’épices', 'house', 'Glaçage de neige, couleurs de bonbons et guirlandes partout.', { blocks: [v], trim: '#fdf6ea', snow: 1,
    openings: [door(0, { color: '#c4222c' }), ...[-2.4, 2.4].map(x => win('front', x, .9, 1.1, 1.3, { shape: 'arched', frame: '#ffffff', decor: 'wreath' })),
      win('front', 0, 3.6, 1.2, 1.2, { shape: 'round', sill: false, frame: '#ffffff' }), ...around(v, ['left', 'right'], [0], { width: 1, height: 1.2, frame: '#ffffff' })],
    features: [part('chimney', { x: .45, z: -.2 }), part('awning', { x: 0, y: 2.7, width: 2, depth: .5, height: .25 })],
    decor: { eaves: true, gables: true, frames: true, icicles: true, colors: 'candy' } });

  v = vol('v1', 8, 7, 2, 2.8, { wall: 'paint', wallColor: '#a5252f', pitch: 44, cover: 'slate', overhang: .45, axis: 'z' });
  add('perenoel', 'Maison du Père Noël', 'house', 'Rouge et blanc, clocheton, tourelle et ateliers des lutins.', { blocks: [v, vol('v2', 4.5, 5, 1, 2.7, { x: 6.2, wall: 'planks', wallColor: '#2f5d46', pitch: 48, cover: 'planks', axis: 'z' })], trim: '#f4f0e6', base: { height: .6, finish: 'stone' }, snow: 1,
    openings: [door(0, { color: '#2f5d46', width: 1.3, height: 2.35, garland: true }), ...[-2.6, 2.6].map(x => win('front', x, 1, 1.1, 1.4, { shape: 'arched', shutters: false, decor: 'wreath' })),
      ...[-1.6, 1.6].map(x => win('front', x, 3.7, 1.1, 1.3, { shape: 'georgian', decor: 'candles' })), win('front', 0, 6, 1, 1, { shape: 'star', sill: false }), ...spreadRow(around, 'v2')],
    features: [part('tower', { x: -4, width: 2.4, height: 6.4 }), part('belfry', { x: 0, z: .1, width: 1.2, height: 2 }), part('sign', { y: 2.65, width: 2.4, height: .45, text: 'PERE NOEL', color: '#2f5d46' }),
      part('lantern', { x: 1.1, y: 1.8 }), part('chimney', { x: .6, z: -.4 })],
    decor: { eaves: true, gables: true, frames: true, colors: 'multicolor' } });
}

// Rangée de fenêtres de l'atelier des lutins.
function spreadRow(around, id) {
  return around({ id, width: 4.5, depth: 5, height: 2.7, floors: 1 }, ['front', 'right'], [0], { width: .9, height: 1.1, frame: '#ffffff' });
}
