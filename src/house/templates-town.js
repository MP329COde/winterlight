// Immeubles et commerces.
export function town({ add, vol, around, win, door, shopfront, part }) {
  const small = { width: 1, height: 1.5 };

  let v = vol('v1', 7, 9, 4, 3, { wall: 'brick', roof: 'flat', cover: 'metal', overhang: .35 });
  add('newyork', 'Immeuble de briques à perron', 'building', 'Façade new-yorkaise, perron de pierre et balcons de fer.', { blocks: [v], trim: '#22252a', base: { height: .9, finish: 'ashlar' },
    openings: [door(-2, { color: '#27435c', height: 2.4 }), ...[.2, 2.2].map(x => win('front', x, 1, 1.1, 1.7, { shape: 'arched' })),
      ...[1, 2, 3].flatMap(f => [-2.2, 0, 2.2].map(x => win('front', x, f * 3 + .8, 1.1, 1.7))), ...around(v, ['back'], [0, 1, 2, 3], small)],
    features: [part('steps', { x: -2, width: 1.8, height: .6, depth: 1.2 }), part('balcony', { x: 0, y: 6.05, width: 6.4, depth: .7 }), part('balcony', { x: 0, y: 9.05, width: 6.4, depth: .7 })],
    decor: { eaves: true, cornice: true, frames: false } });

  // Quatre maisons mitoyennes, chacune sa couleur et son toit.
  const row = [['#c9793a', 8.4, 'gable'], ['#2f5d46', 9.2, 'stepped'], ['#8e2a22', 8, 'gable'], ['#27435c', 9, 'mansard']]
    .map(([color, height, roof], i) => vol(`v${i + 1}`, 4.6, 7, 3, height / 3, { x: (i - 1.5) * 4.62, z: i % 2 ? .12 : 0, wall: 'paint', wallColor: color, roof, axis: 'z', pitch: 46, cover: i % 2 ? 'slate' : 'tile', overhang: .15 }));
  add('ruepignons', 'Rue à pignons', 'building', 'Quatre maisons de ville mitoyennes aux couleurs vives.', { blocks: row, trim: '#f2ead8', base: { height: .35, finish: 'stone' },
    openings: row.flatMap((b, i) => [door(i % 2 ? 1.1 : -1.1, { color: ['#4a3628', '#c9932e', '#27435c', '#7d1f24'][i] }, b.id),
      win('front', i % 2 ? -.9 : .9, .9, 1.4, 1.5, { shape: 'arched' }, b.id),
      ...[1, 2].flatMap(f => [-1.05, 1.05].map(x => win('front', x, f * b.height / 3 + .65, 1, 1.45, { shape: i % 2 ? 'georgian' : 'classic' }, b.id)))]),
    features: [part('chimney', { x: .5, z: 0 }, 'v1'), part('chimney', { x: -.5, z: 0 }, 'v3'), part('lantern', { x: 0, y: 2.1 }, 'v1'), part('awning', { x: .9, y: 2.75, width: 1.9, depth: .6, color: '#c9932e' }, 'v3')],
    decor: { eaves: true, gables: true, frames: true, colors: 'multicolor' } });

  v = vol('v1', 11, 10, 5, 3, { wall: 'plaster', wallColor: '#e3d3b4', roof: 'mansard', pitch: 50, cover: 'slate', overhang: .3 });
  add('dome', 'Immeuble d’angle à rotonde', 'building', 'Tour ronde d’angle, toit mansardé et balcons filants.', { blocks: [v], trim: '#2f5d46', base: { height: .3, finish: 'stone' },
    openings: [...[-3.6, -1.4].map(x => shopfront(x, 1.9, { y: .4, height: 2.1 })), door(1, { color: '#2f5d46', height: 2.4 }),
      ...[1, 2, 3, 4].flatMap(f => [-4, -2, 0, 2].map(x => win('front', x, f * 3 + .75, 1.05, 1.8, { shape: f === 4 ? 'arched' : 'classic' }))),
      ...around(v, ['left', 'back'], [0, 1, 2, 3, 4], small)],
    features: [part('tower', { x: 5.5, width: 3.8, height: 16.4 }), part('balcony', { x: -1, y: 6.05, width: 8, depth: .65 }), part('balcony', { x: -1, y: 12.05, width: 8, depth: .65 }),
      part('chimney', { x: -.7, z: 0 }), part('dormer', { x: -2.5, width: 1.2, height: 1.1 }), part('dormer', { x: .5, width: 1.2, height: 1.1 })],
    decor: { eaves: true, cornice: true, quoins: true } });

  v = vol('v1', 12, 10, 10, 3, { wall: 'plaster', wallColor: '#9fb0c0', roof: 'flat', cover: 'metal', overhang: .2 });
  add('tour', 'Tour de verre', 'building', 'Dix étages vitrés et hall d’entrée.', { blocks: [v], trim: '#22252a', base: { height: .2, finish: 'ashlar' },
    openings: [door(0, { color: '#22252a', width: 1.8, height: 2.6 }), ...[-3.7, 3.7].map(x => ({ kind: 'bay', block: 'v1', face: 'front', x, y: .2, width: 4, height: 2.5, cols: 4, frame: '#1d1f24' })),
      ...Array.from({ length: 9 }, (_, i) => ({ kind: 'bay', block: 'v1', face: 'front', x: 0, y: (i + 1) * 3 + .25, width: 11.4, height: 2.4, cols: 9, frame: '#1d1f24' })),
      ...['left', 'right'].flatMap(face => Array.from({ length: 10 }, (_, i) => ({ kind: 'bay', block: 'v1', face, x: 0, y: i * 3 + .35, width: 8.6, height: 2.2, cols: 7, frame: '#1d1f24' })))],
    features: [part('awning', { y: 2.95, width: 3.4, depth: 1.1, height: .2, color: '#27435c' })], decor: { eaves: true, colors: 'cold' } });

  v = vol('v1', 15, 9, 6, 2.9, { wall: 'render', wallColor: '#d9b98c', roof: 'hip', pitch: 24, cover: 'tile' });
  add('balcons', 'Résidence à balcons', 'building', 'Six étages, longs balcons et jardinières.', { blocks: [v], trim: '#6a4a34', base: { height: .5, finish: 'stone' },
    openings: [door(0, { color: '#4a3628', width: 1.5, height: 2.4 }), ...[-5.6, -3, 3, 5.6].map(x => win('front', x, .9, 1.3, 1.5)),
      ...[1, 2, 3, 4, 5].flatMap(f => [-5.6, -2.8, 0, 2.8, 5.6].map(x => win('front', x, f * 2.9 + .08, 1.3, 2.3, { shape: 'french', sill: false }))),
      ...around(v, ['left', 'right', 'back'], [0, 1, 2, 3, 4, 5], small)],
    features: [1, 2, 3, 4, 5].map(f => part('balcony', { y: f * 2.9 + .05, width: 14, depth: .85 })), decor: { eaves: false, cornice: true } });

  // Commerces : boutique en bas, logement à l'étage.
  const shop = (id, label, text, { wall, color, roof = 'gable', pitch = 42, cover = 'slate', axis = 'x', name, ground, awning, extra = [], trim = '#e9dcc0', quoins = false }) => {
    const b = vol('v1', 8, 7, 2, 3.1, { wall, wallColor: color, roof, pitch, cover, axis });
    add(id, label, 'shop', text, { blocks: [b], trim, base: { height: .3, finish: 'stone' },
      openings: [shopfront(-2.35, 2.7, { y: .45, height: 1.85, frame: ground }), shopfront(2.35, 2.7, { y: .45, height: 1.85, frame: ground }),
        door(0, { color: ground, width: 1.05, height: 2.25 }), ...[-2.4, 0, 2.4].map(x => win('front', x, 4, 1.1, 1.45, { shape: 'georgian' })), ...around(b, ['left', 'right'], [0, 1], small)],
      features: [part('sign', { y: 2.95, width: 6, height: .55, text: name, color: ground }), part('awning', { x: -2.35, y: 2.75, width: 3, depth: .8, height: .4, color: awning }),
        part('awning', { x: 2.35, y: 2.75, width: 3, depth: .8, height: .4, color: awning }), part('lantern', { x: .85, y: 1.7 }), part('flowerbox', { x: -2.4, y: 3.78, width: 1.3 }),
        part('flowerbox', { x: 2.4, y: 3.78, width: 1.3 }), part('chimney', { x: .6, z: -.3 }), ...extra],
      decor: { eaves: true, gables: true, cornice: true, quoins, colors: 'warm' } });
  };
  shop('boulangerie', 'Boulangerie', 'Vitrines dorées, stores rayés et enseigne.', { wall: 'render', color: '#efd9ae', cover: 'tile', name: 'BOULANGERIE', ground: '#7d3b1f', awning: '#c9793a' });
  shop('librairie', 'Librairie', 'Devanture vert sapin sous un toit mansardé.', { wall: 'brick', roof: 'mansard', pitch: 46, name: 'LIBRAIRIE', ground: '#24452f', awning: '#24452f' });
  shop('jouets', 'Magasin de jouets', 'Façade rouge, pignon à redans et couleurs de fête.', { wall: 'paint', color: '#a5252f', roof: 'stepped', pitch: 48, axis: 'z', name: 'JOUETS', ground: '#27435c', awning: '#2f5d46',
    extra: [part('clock', { x: 0, y: 6.55, width: .9 })] });
  shop('fleuriste', 'Fleuriste', 'Boutique claire, jardinières et boiseries vertes.', { wall: 'siding', color: '#8fb3a0', cover: 'planks', axis: 'z', name: 'FLEURS', ground: '#2f5d46', awning: '#d9748a', trim: '#f4f0e6' });
  shop('chocolaterie', 'Chocolaterie', 'Pierre claire, toit d’ardoise et devanture brune.', { wall: 'ashlar', roof: 'hip', pitch: 36, name: 'CHOCOLATS', ground: '#4a2a1a', awning: '#6e2430', quoins: true });

  v = vol('v1', 12, 8, 1, 3.6, { wall: 'timber', wallColor: '#6a4a34', roof: 'hip', pitch: 42, cover: 'tile', overhang: 1 });
  add('halle', 'Halle de marché', 'shop', 'Grande halle ouverte sous un large toit et son clocheton.', { blocks: [v], trim: '#4c2f20', base: { height: .15, finish: 'stone' },
    openings: ['front', 'back'].flatMap(face => [-4.3, -1.45, 1.45, 4.3].map(x => ({ kind: 'bay', block: 'v1', face, x, y: .1, width: 2.4, height: 3, cols: 1, frame: '#4c2f20' }))),
    features: [part('belfry', { x: 0, z: 0, width: 1.4, height: 2.2 }), part('sign', { y: 3.15, width: 3.6, height: .42, text: 'MARCHE', color: '#7d1f24' }), part('lantern', { x: -2.9, y: 2.2 }), part('lantern', { x: 2.9, y: 2.2 })],
    decor: { eaves: true, colors: 'multicolor' } });
}
