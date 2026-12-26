// Atelier de tracé : passage entre les formes dessinées sur la photo et le plan du relevé. Module pur.
// Points en coordonnées image 0..1000. Une forme : { kind, points, ...réglages }.

export const KINDS = {
  volume: { label: 'Mur', color: '#ffd23f', closed: true, min: 3, hint: 'Les coins de la face, puis clic sur le premier point pour fermer.' },
  roof: { label: 'Toit', color: '#ff5d5d', closed: true, min: 3, hint: 'Le contour du pan ou de la rive, puis clic sur le premier point.' },
  window: { label: 'Vitre', color: '#3fd8ff', closed: true, min: 4, max: 4, hint: '4 coins : bas gauche, haut gauche, haut droit, bas droit.' },
  door: { label: 'Porte', color: '#7a8cff', closed: true, min: 4, max: 4, hint: '4 coins : bas gauche, haut gauche, haut droit, bas droit.' },
  deck: { label: 'Terrasse', color: '#c58bff', box: true, hint: '2 clics : bout gauche du plancher, puis bout droit au niveau du sol.' },
  stairs: { label: 'Escalier', color: '#ff9f43', box: true, hint: '2 clics : les deux bords de l’escalier.' },
  beam: { label: 'Poutre', color: '#c98a4b', min: 2, max: 2, hint: '2 clics : les deux bouts.' },
  garland: { label: 'Guirlande', color: '#8dff6a', min: 2, hint: 'Des points le long du fil, puis Entrée ou double-clic.' },
  tree: { label: 'Sapin', color: '#2fbf71', box: true, hint: '2 clics : cime à gauche, pied à droite.' },
  object: { label: 'Objet', color: '#ff7ad9', box: true, hint: '2 clics autour d’un brasero, d’un fauteuil, d’un bûcher, d’une lanterne ou d’une couronne.' },
  furniture: { label: 'Meuble', color: '#f2c14e', box: true, hint: 'Intérieur : 2 clics autour d’un meuble, le second à ses pieds.' },
  water: { label: 'Lac', color: '#4aa3ff', closed: true, min: 3, hint: 'Le contour de l’eau, puis clic sur le premier point.' }
};

const xs = points => points.map(p => p[0]), ys = points => points.map(p => p[1]);
const box = points => [Math.min(...xs(points)), Math.min(...ys(points)), Math.max(...xs(points)), Math.max(...ys(points))];
const round = points => points.map(([x, y]) => [Math.round(x), Math.round(y)]);

// Contour d'un mur dans l'ordre attendu : pied gauche, haut (de gauche à droite), pied droit.
export function wallOutline(points) {
  const [x0, , x1] = box(points), middle = (x0 + x1) / 2;
  const lowest = side => points.filter(p => side(p[0])).sort((a, b) => b[1] - a[1])[0];
  const left = lowest(x => x <= middle), right = lowest(x => x > middle);
  if (!left || !right) return round(points);
  const top = points.filter(p => p !== left && p !== right).sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  return round([left, ...top, right]);
}

export function planFromShapes(shapes, settings = {}) {
  const of = kind => shapes.filter(shape => shape.kind === kind);
  if (settings.place === 'interior' || of('furniture').length) return roomPlan(of);
  const volumes = of('volume').map((shape, i) => ({ name: shape.name || `corps ${i + 1}`, material: shape.material ?? 'wood', color: shape.color, outline: wallOutline(shape.points), depth: 6, overhang: .4 }));
  if (!volumes.length) throw new Error('Trace au moins un mur avant de construire.');
  const decks = of('deck').map(shape => {
    const [left, floor, right, base] = box(shape.points);
    return { left, right, floor_line: floor, base, railing: shape.railing ?? 'wood' };
  });
  for (const shape of of('stairs')) {
    const [left, top, right, base] = box(shape.points), middle = (left + right) / 2;
    // L'escalier appartient à la terrasse la plus proche ; sans terrasse, il en porte une étroite.
    // La hauteur compte d'abord : un balcon à l'aplomb ne porte pas l'escalier du sol.
    const gap = d => Math.abs(d.floor_line - top) * 2 + Math.max(0, d.left - middle, middle - d.right);
    const deck = decks.filter(d => !d.stairs && Math.abs(d.floor_line - top) < 80).sort((a, b) => gap(a) - gap(b))[0];
    // La terrasse va jusqu'à son escalier (sous un porche, son garde-corps ne se voit pas).
    if (deck) Object.assign(deck, { stairs: [left, right], left: Math.min(deck.left, left), right: Math.max(deck.right, right), base: Math.max(deck.base, base) });
    else decks.push({ left, right, floor_line: top, base, stairs: [left, right], railing: 'none' });
  }
  const water = of('water')[0];
  return {
    horizon: settings.horizon ?? 550, camera_height: 1.8, sky: settings.sky ?? 'twilight', mountains: true,
    snow: settings.snow ?? 'low', forest: settings.forest !== false, windowView: settings.windowView ?? 'room',
    water: water && { side: 'front', surface: 'ice', outline: true, shore: round(water.points) },
    volumes,
    windows: [...of('window'), ...of('door')].map(shape => ({ type: shape.kind === 'door' ? 'door' : shape.type ?? 'window', points: round(shape.points), cols: shape.cols ?? 2, rows: shape.rows ?? 2 })),
    decks, roofs: of('roof').map(shape => ({ polygon: round(shape.points) })),
    beams: of('beam').map(shape => ({ line: round(shape.points), size: shape.size ?? .1 })),
    trees: of('tree').filter(shape => !shape.decorated).map(shape => ({ box: round([[box(shape.points)[0], box(shape.points)[1]], [box(shape.points)[2], box(shape.points)[3]]]).flat(), kind: shape.tree ?? 'fir' })),
    decorated: of('tree').filter(shape => shape.decorated).map(shape => box(shape.points)),
    objects: of('object').map(shape => ({ box: round([[box(shape.points)[0], box(shape.points)[1]], [box(shape.points)[2], box(shape.points)[3]]]).flat(), kind: shape.object ?? 'logpile' })), garlands: of('garland').map(shape => ({ points: round(shape.points), colors: shape.colors ?? 'warm', greenery: shape.greenery === true, sag: 0 }))
  };
}

// Intérieur : meubles, sapin, baies, poutres et guirlandes ; les murs sont déduits de la photo.
function roomPlan(of) {
  const items = [
    ...of('furniture').map(shape => ({ box: round([[box(shape.points)[0], box(shape.points)[1]], [box(shape.points)[2], box(shape.points)[3]]]).flat(), item: shape.item ?? 'sofa', color: shape.color })),
    ...of('tree').map(shape => ({ box: round([[box(shape.points)[0], box(shape.points)[1]], [box(shape.points)[2], box(shape.points)[3]]]).flat(), item: 'tree' }))
  ];
  return {
    room: { items, mezzanine: of('deck').map(shape => round([[box(shape.points)[0], box(shape.points)[1]], [box(shape.points)[2], box(shape.points)[3]]]).flat())[0],
      stairs: of('stairs').map(shape => round([[box(shape.points)[0], box(shape.points)[1]], [box(shape.points)[2], box(shape.points)[3]]]).flat())[0] }, windows: of('window').concat(of('door')).map(shape => ({ type: 'window', points: round(shape.points), cols: shape.cols ?? 2, rows: shape.rows ?? 2 })),
    beams: of('beam').map(shape => ({ line: round(shape.points) })), garlands: of('garland').map(shape => ({ points: round(shape.points), colors: shape.colors ?? 'warm' })),
    volumes: [], roofs: [], decks: [], trees: []
  };
}

// Le plan relevé par le modèle redevient des formes que l'on corrige à la souris.
export function shapesFromPlan(plan) {
  const corners = ([x0, y0, x1, y1]) => [[x0, y0], [x1, y1]];
  return [
    ...(plan.volumes ?? []).map(v => ({ kind: 'volume', name: v.name, material: v.material, color: v.color, points: v.outline })),
    ...(plan.roofs ?? []).map(r => ({ kind: 'roof', points: r.polygon })),
    ...(plan.windows ?? []).map(w => ({ kind: w.type === 'door' ? 'door' : 'window', type: w.type, cols: w.cols, rows: w.rows, points: w.points })),
    ...(plan.decks ?? []).flatMap(d => [
      { kind: 'deck', railing: d.railing, points: [[d.left, d.floor_line], [d.right, Math.max(d.base, d.floor_line + 6)]] },
      ...(d.stairs ? [{ kind: 'stairs', points: [[d.stairs[0], d.floor_line], [d.stairs[1], Math.max(d.base, d.floor_line + 20)]] }] : [])
    ]),
    ...(plan.beams ?? []).map(b => ({ kind: 'beam', size: b.size, points: b.line })),
    ...(plan.garlands ?? []).map(g => ({ kind: 'garland', colors: g.colors, greenery: g.greenery, points: g.points })),
    ...(plan.trees ?? []).map(tree => ({ kind: 'tree', tree: tree.kind, points: corners(tree.box) })),
    ...(plan.decorated ?? []).map(item => ({ kind: 'tree', decorated: true, points: corners(item) })),
    ...(plan.objects ?? []).map(item => ({ kind: 'object', object: item.kind, points: corners(item.box) })),
    ...(plan.water?.shore?.length > 1 ? [{ kind: 'water', points: plan.water.shore }] : [])
  ].map(shape => ({ ...shape, points: shape.points.map(([x, y]) => [x, y]) }));
}
