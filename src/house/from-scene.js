// Scène reconstruite d'après une photo (moteur/) → plan de maison : murs, baies, portes, toit et couleurs
// relevés deviennent un volume modifiable. Approximation : un seul volume, à retoucher dans l'atelier. Module pur.
import { cleanPlan } from './plan.js';

const absolute = element => {
  const [ox, oy, oz] = element.position ?? [0, 0, 0];
  return (element.params?.points ?? []).map(([x, y, z]) => [ox + x, oy + y, oz + z]);
};
const range = values => [Math.min(...values), Math.max(...values)];

export function planFromScene(scene, current) {
  const elements = Array.isArray(scene?.elements) ? scene.elements : [];
  const of = type => elements.filter(item => item.type === type && !item.hidden);
  const openings = [], notes = [];
  const boxes = [];
  for (const item of of('window')) {
    const p = item.params ?? {};
    boxes.push({ kind: 'window', cx: item.position[0], y: item.position[1], width: p.width ?? 1, height: p.height ?? 1.2, z: item.position[2], extra: { shape: p.style, frame: p.frameColor, shutters: p.shutters, decor: p.decor } });
  }
  for (const item of of('glazing')) {
    const points = absolute(item);
    if (points.length < 4) continue;
    const [x0, x1] = range(points.map(p => p[0])), [y0, y1] = range(points.map(p => p[1]));
    boxes.push({ kind: item.params.door ? 'door' : 'bay', cx: (x0 + x1) / 2, y: y0, width: x1 - x0, height: y1 - y0, z: item.position[2], extra: { cols: item.params.cols, rows: item.params.rows, frame: item.params.frameColor, color: item.params.doorColor } });
  }
  for (const type of ['frontdoor', 'door']) for (const item of of(type)) boxes.push({ kind: 'door', cx: item.position[0], y: 0, width: item.params?.width ?? 1, height: item.params?.height ?? 2.1, z: item.position[2], extra: { color: item.params?.color } });

  const walls = of('wall').flatMap(absolute), roofs = of('roof');
  const spread = walls.length ? walls : boxes.flatMap(b => [[b.cx - b.width / 2 - .4, b.y, b.z], [b.cx + b.width / 2 + .4, b.y + b.height + .4, b.z]]);
  if (!spread.length) throw new Error('Le moteur n’a trouvé ni mur ni fenêtre sur cette photo.');
  const [x0, x1] = range(spread.map(p => p[0])), [, top] = range(spread.map(p => p[1])), [z0, z1] = range(spread.map(p => p[2]));
  const width = Math.min(16, Math.max(3, x1 - x0)), depth = z1 - z0 > 1.5 ? Math.min(10, z1 - z0) : Math.max(3, width * .65);
  const height = Math.min(8, Math.max(2, roofs.length ? Math.min(...roofs.flatMap(item => absolute(item).map(p => p[1]))) : top * .75));
  const scale = width / Math.max(.1, x1 - x0), centre = (x0 + x1) / 2;
  const floor = Math.min(0, ...spread.map(p => p[1]));

  for (const b of boxes) {
    openings.push({ kind: b.kind, block: 'v1', face: 'front', x: (b.cx - centre) * Math.min(1, scale), y: Math.max(0, b.y - floor), width: b.width, height: b.height,
      ...Object.fromEntries(Object.entries(b.extra).filter(([, value]) => value !== undefined && value !== '')) });
  }
  const colorOf = list => list.map(item => item.params?.color).find(Boolean);
  const roofTop = roofs.length ? Math.max(...roofs.flatMap(item => absolute(item).map(p => p[1]))) : height + width * .25;
  const pitch = Math.atan2(Math.max(.3, roofTop - height), depth / 2) * 180 / Math.PI;
  const wallColor = colorOf(of('wall'));
  const plan = cleanPlan({
    ...current, name: scene.label?.fr ?? current?.name, openings, garlands: [], features: [],
    blocks: [{ id: 'v1', width, depth, height, floors: Math.max(1, Math.round(height / 1.6)),
      wall: { finish: of('wall')[0]?.params?.texture === 'stone' ? 'stone' : of('wall')[0]?.params?.texture === 'planks' ? 'planks' : 'render', color: wallColor },
      roof: { type: roofs.length || top > height + .5 ? 'gable' : 'flat', axis: 'x', pitch, finish: 'slate' } }],
    decor: { ...current?.decor, eaves: of('stringlights').length > 0, frames: false }
  });
  notes.push(`${openings.length} ouverture(s) relevée(s)`, `façade d’environ ${plan.blocks[0].width.toFixed(1)} m`);
  if (of('stringlights').length) notes.push('guirlandes repérées');
  return { plan, notes };
}
