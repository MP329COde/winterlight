// Des masques de SAM 3 aux formes de l'atelier de tracé. Module pur.
import { wallsUnder } from './faithful.js';
export const SAM_PROMPTS = ['roof', 'window', 'door', 'staircase', 'balcony railing', 'christmas tree', 'pine tree', 'wall', 'string lights', 'wooden beam',
  'frozen lake', 'log pile', 'wooden chair', 'fire pit', 'lantern', 'wreath', 'tree stump', 'ice',
  'christmas garland', 'birch tree', 'sofa', 'armchair', 'coffee table', 'dining table', 'fireplace stove', 'kitchen cabinets', 'pendant lamp'];
const ROOM = { sofa: 'sofa', armchair: 'armchair', 'coffee table': 'coffeetable', 'dining table': 'diningtable', 'fireplace stove': 'stove', 'pendant lamp': 'pendant' };
// Les façades de placard détectées une à une forment une seule cuisine : leur cadre commun.
function kitchen(masks) {
  const kept = masks.filter(mask => mask.score > .45);
  if (!kept.length) return [];
  const box = [Math.min(...kept.map(m => m.box[0])), Math.min(...kept.map(m => m.box[1])), Math.max(...kept.map(m => m.box[2])), Math.max(...kept.map(m => m.box[3]))];
  return box[2] - box[0] > 90 ? [{ kind: 'furniture', item: 'kitchen', color: best(kept, 1)[0].color, points: [[box[0], box[1]], [box[2], box[3]]] }] : [{ kind: 'furniture', item: 'cabinet', color: kept[0].color, points: [[box[0], box[1]], [box[2], box[3]]] }];
}
export const isInterior = found => {
  const big = (prompt, size) => (found[prompt] ?? []).some(item => item.score > .5 && (item.box[2] - item.box[0]) * (item.box[3] - item.box[1]) > size);
  return big('sofa', 25000) || big('armchair', 12000) && big('coffee table', 6000);
};
const OBJECTS = { 'log pile': 'logpile', 'wooden chair': 'adirondack', 'tree stump': 'stump', 'fire pit': 'firepit', lantern: 'lantern', wreath: 'wreath' };

const area = ([x0, y0, x1, y1]) => Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
const shared = (a, b) => area([Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])]);
const best = (items = [], max = 40) => [...items].sort((a, b) => b.score - a.score).slice(0, max);
// Masques qui recouvrent un masque mieux noté : écartés.
const unique = (items, limit = .6) => items.reduce((kept, item) => kept.some(other => shared(item.box, other.box) > limit * Math.min(area(item.box), area(other.box))) ? kept : [...kept, item], []);

// Quatre coins d'une ouverture : bas gauche, haut gauche, haut droit, bas droit.
export function quad({ polygon, box: [x0, y0, x1, y1] }) {
  // Haut lu près de chaque bord (une baie de pignon suit la pente), pied droit.
  const top = (from, to) => Math.min(...polygon.filter(([x]) => x >= from && x <= to).map(p => p[1]), Infinity);
  const edge = (x1 - x0) * .2, left = top(x0, x0 + edge), right = top(x1 - edge, x1);
  return [[x0, y1], [x0, Number.isFinite(left) ? left : y0], [x1, Number.isFinite(right) ? right : y0], [x1, y1]];
}

// Verrière de pignon : quand le milieu monte bien au-dessus des deux bords, deux baies en pente, une par
// côté de la pointe. Sinon la baie à quatre coins.
export function halves(item) {
  const four = quad(item), [x0, y0, x1, y1] = item.box, width = x1 - x0, height = y1 - y0;
  const apex = item.polygon.filter(([x]) => x > x0 + width * .2 && x < x1 - width * .2).sort((a, b) => a[1] - b[1])[0];
  const [, [, left], [, right]] = four;
  if (item.kind === 'door' || !apex || width < 60 || Math.min(left, right) - apex[1] < height * .18) return [four];
  return [[[x0, y1], [x0, left], [apex[0], apex[1]], [apex[0], y1]], [[apex[0], y1], [apex[0], apex[1]], [x1, right], [x1, y1]]];
}

// Les guirlandes de sapin d'abord : un fil d'ampoules posé au même endroit est la même guirlande.
function garlandMasks(found) {
  const green = unique(best(found['christmas garland'], 10).map(item => ({ ...item, greenery: true })), .6);
  const bare = unique(best(found['string lights'], 10), .8).filter(item => !green.some(other => shared(item.box, other.box) > .5 * area(item.box)));
  return [...green, ...bare];
}

const luminance = hex => [1, 3, 5].reduce((sum, i, k) => sum + parseInt(hex.slice(i, i + 2), 16) * [.3, .6, .1][k], 0);

// Murs : les pans voisins de même clarté (bardage sombre ou bois) forment un corps.
function walls(items = []) {
  const big = items.filter(item => area(item.box) > 1500);
  const groups = [];
  for (const item of best(big).sort((a, b) => a.box[0] - b.box[0])) {
    // Le bardage noir reste froid sur la photo ; le bois, même dans l'ombre, tire vers le rouge.
    // Très sombre : noir aussi, même réchauffé par l'éclairage d'un porche.
    const lum = luminance(item.color), material = lum < 40 && parseInt(item.color.slice(1, 3), 16) - parseInt(item.color.slice(5, 7), 16) < 22 || lum < 55 && parseInt(item.color.slice(1, 3), 16) <= parseInt(item.color.slice(5, 7), 16) + 4 ? 'black' : 'wood', [x0, y0, x1, y1] = item.box;
    const near = groups.find(group => group.material === material && x0 < group.box[2] + 40);
    if (near) {
      near.box = [Math.min(near.box[0], x0), Math.min(near.box[1], y0), Math.max(near.box[2], x1), Math.max(near.box[3], y1)];
      if (area(item.box) > near.largest) Object.assign(near, { color: item.color, largest: area(item.box) });
    } else groups.push({ material, box: [...item.box], color: item.color, largest: area(item.box) });
  }
  return groups.filter(group => group.box[2] - group.box[0] > 40).map(({ material, color, box: [x0, y0, x1, y1] }) => ({ kind: 'volume', material, color, points: [[x0, y1], [x0, y0], [x1, y0], [x1, y1]] }));
}

function shaped(volumes, roofs, openings) {
  if (!volumes.length || !roofs.length) return volumes;
  const floor = Math.max(...volumes.map(v => v.points[0][1]));
  const made = wallsUnder({
    volumes: volumes.map(({ points: [[x0], , , [x1]], ...rest }) => ({ ...rest, outline: [[x0, floor], [x0, floor - 40], [x1, floor - 40], [x1, floor]] })),
    roofs: roofs.map(r => ({ polygon: r.points })), windows: openings.map(o => ({ points: quad(o) }))
  }, floor);
  return made.map(({ outline, ...rest }) => ({ ...rest, points: outline }));
}

function roomShapes(found) {
  const boxed = ({ box: [x0, y0, x1, y1] }) => [[x0, y0], [x1, y1]];
  const furniture = unique(Object.entries(ROOM).flatMap(([prompt, item]) => unique(best(found[prompt], 6)).filter(mask => mask.score > .4).map(mask => ({ ...mask, item }))), .7);
  const windows = unique(best(found.window, 30).filter(item => area(item.box) > 900), .5);
  return [
    ...windows.map(item => ({ kind: 'window', cols: Math.min(8, Math.max(1, Math.round((item.box[2] - item.box[0]) / 60))), rows: item.box[3] - item.box[1] > 300 ? 3 : item.box[3] - item.box[1] > 140 ? 2 : 1, points: quad(item) })),
    ...furniture.map(mask => ({ kind: 'furniture', item: mask.item, color: mask.color, points: boxed(mask) })),
    ...kitchen(found['kitchen cabinets'] ?? []),
    ...unique(best(found['balcony railing'], 3)).filter(item => item.box[2] - item.box[0] > 120).slice(0, 1).map(item => ({ kind: 'deck', points: boxed(item) })),
    ...unique(best(found.staircase, 2)).slice(0, 1).map(item => ({ kind: 'stairs', points: boxed(item) })),
    ...unique(best(found['christmas tree'], 6).filter(item => item.score > .5 && area(item.box) > 1500)).map(item => ({ kind: 'tree', decorated: true, points: boxed(item) })),
    ...best(found['wooden beam'], 20).map(({ box: [x0, y0, x1, y1] }) => ({ kind: 'beam', points: x1 - x0 < (y1 - y0) * .5625 ? [[(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1]] : [[x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]] })),
    ...unique(best(found['string lights'], 10), .8).flatMap(item => item.lines ?? []).filter(line => line.length > 2).map(line => ({ kind: 'garland', colors: 'warm', points: line }))
  ].map(shape => ({ ...shape, points: shape.points.map(([x, y]) => [Math.round(x), Math.round(y)]) }));
}

export function shapesFromSam(found) {
  if (isInterior(found)) return roomShapes(found);
  const volumes = walls(found.wall);
  // Un masque qui contient plusieurs vitres est la baie entière : une seule baie, à autant de carreaux.
  const inside = (item, all) => all.filter(other => other !== item && area(other.box) < .6 * area(item.box) && shared(item.box, other.box) > .8 * area(other.box));
  const all = best(found.window).map(item => ({ ...item, kind: 'window' }));
  const bays = all.filter(item => inside(item, all).length >= 2).map(item => ({ ...item, cols: Math.min(8, Math.max(2, Math.round((item.box[2] - item.box[0]) / Math.max(12, Math.min(...inside(item, all).map(p => p.box[2] - p.box[0])))))) }));
  // La plus grande baie d'abord : une petite mieux notée ne doit pas écarter la verrière entière.
  const openings = unique([...bays.sort((a, b) => area(b.box) - area(a.box)), ...best(found.door, 8).map(item => ({ ...item, kind: 'door' })), ...all]);
  const railings = unique(best(found['balcony railing'], 8));
  const lowest = Math.max(0, ...railings.map(item => item.box[3]));
  // Un escalier descend d'une terrasse : des marches au loin (berge, chemin) ne comptent pas.
  const stairs = unique(best(found.staircase, 4)).filter(item => item.box[1] <= lowest + 40 && item.box[3] >= lowest - 60);
  const ground = Math.max(0, ...stairs.map(item => item.box[3]));
  const decks = railings.map(({ box: [x0, , x1, y1] }) => ({ kind: 'deck', points: [[x0, y1], [x1, y1 > lowest - 40 && ground > y1 ? ground : y1 + 12]] }));
  const house = volumes.length ? [Math.min(...volumes.map(v => v.points[0][0])), Math.max(...volumes.map(v => v.points[2][0]))] : [0, 0];
  const decorated = unique(best(found['christmas tree'], 3).filter(item => item.score > .75 && area(item.box) > 3000));
  const hidden = item => { const x = (item.box[0] + item.box[2]) / 2; return x > house[0] && x < house[1] || decorated.some(other => shared(item.box, other.box) > .5 * area(item.box)); };
  const trees = unique(best(found['pine tree'], 30).filter(item => !hidden(item)), .7).slice(0, 16);
  const tree = (item, extra) => ({ kind: 'tree', ...extra, points: [[item.box[0], item.box[1]], [item.box[2], item.box[3]]] });
  const roofs = unique(best(found.roof, 14)).filter(item => item.polygon.length >= 3 && area(item.box) > 600).map(item => ({ kind: 'roof', points: item.polygon }));
  return [
    // Le haut d'un mur est celui des toits détourés, pas celui du pan de bardage visible.
    // Tous les masques de toit comptent ici : le grand pignon, écarté comme doublon, porte le rampant entier.
    ...shaped(volumes, best(found.roof, 14).filter(item => item.polygon.length >= 3 && area(item.box) > 600).map(item => ({ kind: 'roof', points: item.polygon })), openings),
    ...roofs,
    ...openings.flatMap(item => halves(item).map(points => ({ kind: item.kind, cols: Math.max(1, Math.ceil((item.cols ?? (item.box[2] - item.box[0] > 45 ? 3 : 2)) / halves(item).length)), rows: item.box[3] - item.box[1] > 120 ? 2 : 1, points }))),
    ...decks,
    ...stairs.map(({ box: [x0, y0, x1, y1] }) => ({ kind: 'stairs', points: [[x0, y0], [x1, y1]] })),
    ...best(found['wooden beam'], 24).map(({ box: [x0, y0, x1, y1] }) => ({ kind: 'beam', points: x1 - x0 < (y1 - y0) * .5625 ? [[(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1]] : [[x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]] })),
    ...garlandMasks(found)
      .flatMap(item => (item.lines ?? []).filter(line => line.length > 2).map(line => ({ kind: 'garland', colors: 'warm', greenery: item.greenery === true, points: line }))),
    ...unique(best(found['birch tree'], 6), .5).map(item => tree(item, { tree: 'birch' })),
    ...decorated.map(item => tree(item, { decorated: true })),
    ...trees.map(item => tree(item, { tree: (item.box[2] - item.box[0]) * 16 / 9 / (item.box[3] - item.box[1]) > .5 && item.box[3] - item.box[1] > 300 ? 'pine' : 'fir' })),
    ...unique(best(Object.entries(OBJECTS).flatMap(([prompt, object]) => (found[prompt] ?? []).map(mask => ({ ...mask, object, score: object === 'stump' ? mask.score + .2 : mask.score }))), 40), .4).map(({ object, box: [x0, y0, x1, y1] }) => ({ kind: 'object', object: object === 'logpile' && x1 - x0 < 45 ? 'stump' : object, points: [[x0, y0], [x1, y1]] })),
    ...[...(found['frozen lake']?.length ? found['frozen lake'] : found.ice ?? [])].sort((a, b) => area(b.box) - area(a.box)).slice(0, 1).filter(item => area(item.box) > 8000).map(item => ({ kind: 'water', points: item.polygon })).filter(item => item.points.length > 2)
  ].map(shape => ({ ...shape, points: shape.points.map(([x, y]) => [Math.round(x), Math.round(y)]) }));
}

// Les deux IA ensemble : les contours de SAM priment, le modèle à vision ajoute ce que SAM n'a pas vu.
export function mergeShapes(first, second) {
  const frame = shape => { const xs = shape.points.map(p => p[0]), ys = shape.points.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
  const has = kind => first.some(shape => shape.kind === kind);
  const added = second.filter(shape => {
    // Murs, toits, sapins et lac forment un tout ; poutres et guirlandes sont des lignes, sans surface à
    // comparer : quand SAM en a, on ne les double pas.
    if (['volume', 'roof', 'tree', 'water', 'beam', 'garland'].includes(shape.kind)) return !has(shape.kind);
    const box = frame(shape), size = Math.max(1, area(box));
    return !first.some(other => ['window', 'door'].includes(shape.kind) ? ['window', 'door'].includes(other.kind) && shared(box, frame(other)) > .3 * Math.min(size, area(frame(other)))
      : other.kind === shape.kind && shared(box, frame(other)) > .2 * Math.min(size, Math.max(1, area(frame(other)))));
  });
  return [...first, ...added];
}
