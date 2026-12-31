// Monuments (églises, clochers, tours, châteaux) et bâtiments de campagne.
export function landmarks({ add, vol, around, win, door, part }) {
  const lancet = { shape: 'gothic', sill: false };
  const sides = (block, zs, y, width, height) => ['left', 'right'].flatMap(face => zs.map(x => win(face, x, y, width, height, lancet, block)));
  const faces = ['front', 'right', 'back', 'left'];
  const monument = (id, label, text, plan) => add(id, label, 'monument', text, plan);

  let nave = vol('v1', 7, 12, 1, 6, { wall: 'stone', pitch: 52, cover: 'slate', axis: 'z', overhang: .35 });
  let tower = vol('v2', 3.4, 3.4, 4, 3, { z: 7.2, wall: 'stone', roof: 'spire', pitch: 66, cover: 'slate' });
  monument('eglise', 'Église de village', 'Nef de pierre et clocher à flèche avec horloge.', { blocks: [nave, tower], trim: '#4a4038', base: { height: .5, finish: 'ashlar' },
    openings: [door(0, { color: '#5a2f1e', width: 1.5, height: 2.8 }, 'v2'), win('front', 0, 4, 1, 1.9, lancet, 'v2'), win('front', 0, 9.8, .9, 1.6, lancet, 'v2'),
      ...['left', 'right'].map(face => win(face, 0, 9.8, .9, 1.6, lancet, 'v2')), ...sides('v1', [-3.6, -.8, 2], 1.6, 1.1, 3)],
    features: [part('clock', { x: 0, y: 7.4, width: 1.5 }, 'v2'), part('rose', { x: 0, y: 6.4, width: 1.3 }, 'v1', 'back'), part('steps', { width: 2.4, height: .3 }, 'v2'), part('cross', { x: 0, z: -.95, height: 1.2 })],
    decor: { eaves: true, icicles: true, quoins: true } });

  tower = vol('v1', 4.4, 4.4, 5, 3.2, { wall: 'ashlar', roof: 'onion', pitch: 40, cover: 'metal' });
  tower.roof.color = '#3f7d6a';
  monument('clocher', 'Clocher à bulbe', 'Tour isolée, horloges sur quatre faces et bulbe vert-de-gris.', { blocks: [tower], trim: '#efe8d8', base: { height: .8, finish: 'stone' },
    openings: [door(0, { color: '#4a3628', width: 1.4, height: 2.6 }), win('front', 0, 4, .9, 1.7, lancet), win('front', 0, 7.3, .9, 1.7, lancet),
      ...faces.flatMap(face => [-.8, .8].map(x => win(face, x, 13.3, .8, 1.9, { shape: 'arched', sill: true })))],
    features: faces.map(face => part('clock', { x: 0, y: 10.9, width: 1.8 }, 'v1', face)), decor: { eaves: true, cornice: true, quoins: true } });

  nave = vol('v1', 10, 16, 1, 9, { wall: 'ashlar', pitch: 54, cover: 'slate', axis: 'z', overhang: .3 });
  const twins = [-1, 1].map((s, i) => vol(`v${i + 2}`, 3.6, 3.6, 5, 3.4, { x: s * 5, z: 7.4, wall: 'ashlar', roof: 'spire', pitch: 68, cover: 'slate' }));
  monument('cathedrale', 'Cathédrale', 'Deux hautes flèches, grande rosace et portail.', { blocks: [nave, ...twins], trim: '#5a5048', base: { height: .6, finish: 'stone' },
    openings: [door(0, { color: '#5a2f1e', width: 2.4, height: 3.8 }), ...[-2.4, 2.4].map(x => win('front', x, 1.6, .8, 2.6, lancet)),
      ...twins.flatMap(b => [door(0, { color: '#5a2f1e', width: 1.2, height: 2.4 }, b.id), win('front', 0, 5, 1, 2.6, lancet, b.id), win('front', 0, 9.6, 1, 2.6, lancet, b.id), win('front', 0, 13.6, 1, 2.2, lancet, b.id)]),
      ...sides('v1', [-5.6, -2.8, 0, 2.8], 2.4, 1.3, 4.6)],
    features: [part('rose', { x: 0, y: 5, width: 3.4 }), part('steps', { width: 5, height: .5, depth: 1.4 }), part('cross', { x: 0, z: .96, width: 1, height: 1.6 })],
    decor: { eaves: true, cornice: true, quoins: true } });

  const body = vol('v1', 7, 7, 1, 4.2, { wall: 'plaster', wallColor: '#efe9dc', roof: 'hip', pitch: 26, cover: 'slate' });
  const drum = vol('v5', 3, 3, 2, 3.7, { wall: 'plaster', wallColor: '#efe9dc', roof: 'onion', pitch: 40, cover: 'metal' });
  drum.roof.color = '#c9a227';
  const domes = [[-4.2, 1.6, '#2f6fa0'], [4.2, 1.6, '#2f6fa0'], [0, 4.6, '#c9a227']].map(([x, z, color], i) => {
    const b = vol(`v${i + 2}`, 2.4, 2.4, 2, i === 2 ? 3.6 : 2.6, { x, z, wall: 'plaster', wallColor: '#efe9dc', roof: 'onion', pitch: 36, cover: 'metal' });
    b.roof.color = color; return b;
  });
  monument('bulbes', 'Chapelle à coupoles dorées', 'Bulbes dorés et bleus, inspirée des églises d’hiver.', { blocks: [body, ...domes, drum], trim: '#8c5a2a', base: { height: .5, finish: 'ashlar' },
    openings: [door(0, { color: '#27435c', width: 1.2, height: 2.6 }, 'v4'), ...domes.slice(0, 2).map(b => win('front', 0, 1.4, .8, 1.7, { shape: 'arched' }, b.id)), win('front', 0, 4.6, .7, 1.4, { shape: 'arched' }, 'v4'),
      ...['left', 'right', 'back'].map(face => win(face, 0, 1.4, 1, 2, { shape: 'arched' }))],
    features: [part('steps', { width: 2, height: .3 }, 'v4'), ...[2, 3, 4, 5].map(i => part('cross', { x: 0, z: 0, width: .5, height: .9 }, `v${i}`))],
    decor: { eaves: true, cornice: true } });

  const keep = vol('v1', 5.6, 5.6, 4, 3.3, { wall: 'stone', roof: 'crenel' });
  const hall = vol('v2', 8, 6, 2, 3.2, { x: 6.8, wall: 'stone', pitch: 46, cover: 'slate' });
  monument('beffroi', 'Beffroi et hôtel de ville', 'Grande tour à créneaux, horloge et corps de logis.', { blocks: [keep, hall], trim: '#3a3e46', base: { height: .6, finish: 'ashlar' },
    openings: [door(0, { color: '#27435c', width: 1.4, height: 2.6 }), win('front', 0, 4.2, 1, 1.8, lancet), ...[-1.3, 1.3].map(x => win('front', x, 7.4, .8, 1.6, lancet)),
      ...around(hall, ['front', 'back'], [0, 1], { width: 1, height: 1.8, shape: 'arched' })],
    features: [part('clock', { x: 0, y: 10, width: 2.2 }), part('belfry', { x: 0, z: 0, width: 2.4, height: 3.4 })], decor: { eaves: true, cornice: true, quoins: true } });

  const castle = vol('v1', 12, 9, 2, 3.6, { wall: 'stone', roof: 'crenel' });
  const turrets = [[-7, 4.5], [7, 4.5], [-7, -4.5], [7, -4.5]].map(([x, z], i) => vol(`v${i + 2}`, 3.2, 3.2, 3, 3.6, { x, z, wall: 'stone', roof: 'spire', pitch: 62, cover: 'slate' }));
  monument('chateaufort', 'Château fort', 'Quatre tours coiffées, courtine crénelée et grande porte.', { blocks: [castle, ...turrets], trim: '#3a2a20', base: { height: .7, finish: 'ashlar' },
    openings: [door(0, { color: '#4a3628', width: 2.4, height: 3.2 }), ...[-4.2, -2.6, 2.6, 4.2].map(x => win('front', x, 4.4, .7, 1.6, lancet)),
      ...turrets.slice(0, 2).flatMap(b => [1.6, 5, 8.4].map(y => win('front', 0, y, .7, 1.4, lancet, b.id)))],
    features: [part('steps', { width: 3.2, height: .3 }), ...[2, 3, 4, 5].map(i => part('weathervane', { x: 0, z: 0 }, `v${i}`))], decor: { eaves: true, icicles: true, quoins: true } });

  const manor = vol('v1', 11, 8, 2, 3.4, { wall: 'ashlar', roof: 'hip', pitch: 50, cover: 'slate' });
  monument('tourelles', 'Château à tourelles', 'Façade de pierre claire encadrée de deux tours rondes.', { blocks: [manor], trim: '#efe8d8', base: { height: .6, finish: 'stone' },
    openings: [door(0, { color: '#27435c', width: 1.6, height: 2.8 }), ...[-2.7, 2.7].map(x => win('front', x, 1, 1.2, 1.9, { shape: 'arched' })),
      ...[-2.7, 0, 2.7].map(x => win('front', x, 4.2, 1.2, 1.9, { shape: 'french' })), ...around(manor, ['back'], [0, 1], { width: 1.1, height: 1.8 })],
    features: [part('tower', { x: -5.5, width: 3.2, height: 9.4 }), part('tower', { x: 5.5, width: 3.2, height: 9.4 }), part('steps', { width: 3, height: .45, depth: 1.4 }),
      part('dormer', { x: -2.2, width: 1.2, height: 1.2 }), part('dormer', { x: 2.2, width: 1.2, height: 1.2 }), part('chimney', { x: -.45, z: 0, height: 1.6 }), part('chimney', { x: .45, z: 0, height: 1.6 })],
    decor: { eaves: true, cornice: true, quoins: true } });

  const temple = vol('v1', 14, 10, 2, 3.6, { wall: 'plaster', wallColor: '#e9e2d0', roof: 'hip', pitch: 22, cover: 'slate', overhang: .25 });
  const cupola = vol('v2', 5, 5, 1, 9.6, { wall: 'plaster', wallColor: '#e9e2d0', roof: 'dome', pitch: 40, cover: 'metal' });
  cupola.roof.color = '#3f7d6a';
  monument('opera', 'Théâtre à colonnade', 'Six colonnes, fronton et grande coupole.', { blocks: [temple, cupola], trim: '#8c6a3a', base: { height: .5, finish: 'ashlar' },
    openings: [door(0, { color: '#6e2430', width: 1.6, height: 2.8 }), ...[-2.6, 2.6].map(x => door(x, { color: '#6e2430', height: 2.6 })),
      ...[-5.6, 5.6].flatMap(x => [1, 4.3].map(y => win('front', x, y, 1.3, 2, { shape: 'arched' }))), ...[-2.6, 0, 2.6].map(x => win('front', x, 4.3, 1.3, 1.8, { shape: 'arched' })),
      ...around(temple, ['left', 'right'], [0, 1], { width: 1.2, height: 1.9, shape: 'arched' })],
    features: [part('columns', { width: 8.4, height: 6.6, depth: 1.6 }), part('steps', { width: 9, height: .45, depth: 2.4 }), part('lantern', { x: -6.6, y: 2.4 }), part('lantern', { x: 6.6, y: 2.4 })],
    decor: { eaves: true, cornice: true, quoins: true } });

  const obs = vol('v1', 6, 6, 2, 3, { wall: 'brick', roof: 'dome', pitch: 45, cover: 'metal' });
  obs.roof.color = '#9aa6b2';
  monument('observatoire', 'Observatoire', 'Grande coupole de métal sur une tour de briques.', { blocks: [obs, vol('v2', 6, 5, 1, 3.2, { x: 6, wall: 'brick', roof: 'flat', cover: 'metal' })], trim: '#f2ead8', base: { height: .4, finish: 'stone' },
    openings: [door(0, { color: '#27435c' }), ...[-1.9, 1.9].map(x => win('front', x, 1, .9, 1.6, { shape: 'round', sill: false })), ...[-1.5, 0, 1.5].map(x => win('front', x, 3.8, .9, 1.5, { shape: 'arched' })),
      ...[-1.6, 1.6].map(x => win('front', x, .9, 1.4, 1.7, {}, 'v2'))],
    decor: { eaves: true, cornice: true } });

  const light = vol('v1', 6, 5, 1, 3, { x: 3.4, wall: 'paint', wallColor: '#f2ead8', pitch: 40, cover: 'tile' });
  const shaft = vol('v2', 3, 3, 6, 2.8, { x: -1.3, wall: 'paint', wallColor: '#a5252f', roof: 'dome', pitch: 30, cover: 'metal' });
  shaft.roof.color = '#2a2e33';
  monument('phare', 'Phare et maison du gardien', 'Haute tour rouge à coupole et petite maison blanche.', { blocks: [light, shaft], trim: '#f4f0e6', base: { height: .8, finish: 'stone' },
    openings: [door(0, { color: '#27435c' }), win('front', -1.9, .9, 1, 1.3), win('front', 1.9, .9, 1, 1.3),
      ...[2.2, 6, 9.8].map(y => win('front', 0, y, .7, .9, { shape: 'round', sill: false }, 'v2')),
      ...faces.map(face => ({ kind: 'bay', block: 'v2', face, x: 0, y: 14.3, width: 2.5, height: 1.9, cols: 4, frame: '#2a2e33' }))],
    features: [part('balcony', { y: 14, width: 3, depth: .5 }, 'v2'), part('chimney', { x: .5, z: -.3 })], decor: { eaves: true, cornice: true } });

  // Campagne.
  const rural = (id, label, text, plan) => add(id, label, 'rural', text, plan);
  const mill = vol('v1', 5, 5, 3, 2.9, { wall: 'stone', roof: 'dome', pitch: 30, cover: 'planks' });
  rural('moulin', 'Moulin à vent', 'Tour de pierre et grandes ailes qui tournent.', { blocks: [mill], trim: '#4c2f20', base: { height: .5, finish: 'drystone' },
    openings: [door(0, { color: '#7d1f24' }), win('front', 0, 3.6, .8, 1, { shutters: true }), ...['left', 'right'].map(face => win(face, 0, 3.6, .8, 1, { shutters: true }))],
    features: [part('mill', { x: 0, y: 7.4, width: 9 })], decor: { eaves: true } });

  const stable = vol('v1', 14, 7, 1, 3.4, { wall: 'planks', wallColor: '#7a4a2c', pitch: 36, cover: 'planks', overhang: .8 });
  rural('ecurie', 'Écurie', 'Longue écurie de bois aux portes à croisillons.', { blocks: [stable], trim: '#efe6d4', base: { height: .5, finish: 'stone' }, snow: 1,
    openings: [...[-4.8, -1.6, 1.6, 4.8].map(x => ({ kind: 'garage', block: 'v1', face: 'front', x, width: 2, height: 2.4, color: '#8e2a22' })), win('left', 0, 1.3, 1, 1), win('right', 0, 1.3, 1, 1)],
    features: [part('weathervane', { x: 0, z: 0 }), ...[-3.2, 0, 3.2].map(x => part('lantern', { x, y: 2 }))], decor: { eaves: true, gables: true, icicles: true } });

  const glass = vol('v1', 10, 6, 1, 2.9, { wall: 'paint', wallColor: '#e8ede8', roof: 'hip', pitch: 34, cover: 'metal', overhang: .25 });
  glass.roof.color = '#5f7a6e';
  rural('serre', 'Jardin d’hiver', 'Serre blanche entièrement vitrée, sous un toit vert.', { blocks: [glass], trim: '#f4f0e6', base: { height: .5, finish: 'brick' },
    openings: [door(0, { color: '#2f5d46' }), ...[-3, 3].map(x => ({ kind: 'bay', block: 'v1', face: 'front', x, y: .55, width: 3.7, height: 2.2, cols: 5, rows: 3, frame: '#f4f0e6' })),
      ...['left', 'right', 'back'].map(face => ({ kind: 'bay', block: 'v1', face, x: 0, y: .55, width: face === 'back' ? 9.2 : 5.2, height: 2.2, cols: face === 'back' ? 11 : 6, rows: 3, frame: '#f4f0e6' }))],
    features: [part('belfry', { x: 0, z: 0, width: 1, height: 1.4 })], decor: { eaves: true, colors: 'warm' } });

  const refuge = vol('v1', 7, 6, 1, 3, { wall: 'logs', pitch: 58, cover: 'planks', overhang: .9, axis: 'z' });
  rural('refuge', 'Refuge de montagne', 'Rondins, toit très pentu et grosse cheminée.', { blocks: [refuge], trim: '#3a2416', base: { height: .6, finish: 'stone' }, snow: 1,
    openings: [door(0, { color: '#4a3628' }), ...[-2.3, 2.3].map(x => win('front', x, 1, 1, 1.1, { shutters: true, shutterColor: '#7d1f24' })), win('front', 0, 3.6, 1, 1, { shape: 'heart', sill: false }),
      win('left', 0, 1, 1.2, 1.1), win('right', 0, 1, 1.2, 1.1)],
    features: [part('chimney', { x: .6, z: -.3, width: .9, height: 1.5 }), part('lantern', { x: .95, y: 1.9 }), part('terrace', { width: 6.4, depth: 1.8, height: .2 })], decor: { eaves: true, gables: true, icicles: true } });
}
