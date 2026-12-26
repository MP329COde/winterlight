// La maison reconstruite dans son repère de perspective : murs, toits, poutres, terrasses et escaliers en
// maillages texturés, vitres en « Baies vitrées » de l'éditeur, guirlandes en points 3D. Module pur.
import { clip } from './scene-frame.js';
import { wallsUnder } from './faithful.js';
import { verticalSpans } from './house-geometry.js';

const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const round = value => Math.round(value * 1000) / 1000 || 0;
// Teinte ramenée au gris froid de même clarté : le bardage noir ne vire pas au brun sous les lampes.
const neutral = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), grey = Math.max(14, .2126 * r + .7152 * g + .0722 * b); return `#${[grey * .92, grey * .98, grey * 1.12].map(v => Math.min(255, Math.round(v)).toString(16).padStart(2, '0')).join('')}`; };
// Le bois relevé porte déjà la lumière de la photo : ramené vers un miel à clarté égale, sans rouge acajou.
const soften = hex => { const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), grey = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2]; return `#${[1.22, .98, .68].map((k, i) => Math.min(255, Math.round(rgb[i] + (grey * k - rgb[i]) * .55)).toString(16).padStart(2, '0')).join('')}`; };
const shade = (color, k) => `#${[1, 3, 5].map(i => Math.round(parseInt(color.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
// Bande le long d'un trait de la photo.
const band = ([ax, ay], [bx, by], size) => {
  const length = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / length * size / 2, ny = (bx - ax) / length * size / 2;
  return [[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]];
};
const lerp = (a, b, t) => a + (b - a) * t;
export const DEFAULT_COLORS = { wood: '#9a6b42', darkwood: '#4a3326', black: '#2b2e34', white: '#d9d5cc', plaster: '#cfc6b6', stone: '#77736d', metal: '#2a2d33', concrete: '#8b8a87' };

export function reconstruct(frame, plan) {
  const meshes = [], textures = {};
  const texture = (kind, color, count = 8) => { const key = `${kind}-${color.slice(1)}-${count}`; textures[key] ??= { kind, color, count }; return key; };
  const near = polygon => polygon.filter((p, i) => Math.hypot(p[0] - polygon[(i + 1) % polygon.length][0], p[1] - polygon[(i + 1) % polygon.length][1]) > .4);

  // Une pièce vue sur la photo : son contour posé sur la face, épaissie le long des rayons (silhouette intacte).
  const slab = (name, polygon, { pull = 0, thick = .15, material, tile = 1.2 }) => {
    for (const side of [0, 1]) {
      const part = near(clip(polygon, frame.cut, side === 0));
      if (part.length < 3) continue;
      const front = part.map(([u, v]) => frame.place(u, v, side, pull)), { along } = frame.faces[side];
      const back = front.map(p => frame.eye.map((e, i) => e + (p[i] - e) * (1 + thick / frame.distance)));
      const uvs = front.map(p => [(p[0] * along[0] + p[2] * along[2]) / tile, p[1] / tile]);
      meshes.push({ name, material, front: part, verts: [...front, ...back], uvs: [...uvs, ...uvs] });
    }
  };

  const bottoms = plan.volumes.map(v => v.outline[0][1]), low = plan.decks.filter(d => d.base > d.floor_line + 10);
  const floor = low.length ? median(low.map(d => d.floor_line)) : median(bottoms);
  const foot = low.length ? Math.max(...low.map(d => d.base)) : floor;

  // Murs sous les toits, bardés à la teinte et au pas mesurés. Les ailes noires d'un bâtiment de bois
  // sont en retrait : reculées le long des rayons, la silhouette ne change pas et l'ombre donne le relief.
  const walls = wallsUnder(plan, floor), mixed = walls.some(w => w.material === 'black') && walls.some(w => w.material !== 'black');
  const recess = walls.map(w => mixed && w.material === 'black' ? .9 : 0);
  // Recul du mur qui couvre la colonne u : les vitres le suivent.
  const setback = u => { const k = walls.findIndex(w => u >= w.outline[0][0] && u <= w.outline.at(-1)[0]); return k < 0 ? 0 : recess[k]; };
  for (const [i, wall] of walls.entries()) {
    const name = wall.material ?? 'wood', color = name === 'black' ? neutral(wall.color ?? DEFAULT_COLORS.black) : name === 'wood' ? soften(wall.color ?? DEFAULT_COLORS.wood) : wall.color ?? DEFAULT_COLORS[name] ?? DEFAULT_COLORS.wood;
    const boards = wall.boards ?? { vertical: true, meters: .18 };
    const kind = /plaster|white|concrete/.test(name) ? 'plaster' : name === 'stone' ? 'stone' : name === 'metal' ? 'metal' : boards.vertical ? 'boards' : 'planks';
    slab(`Mur ${wall.name ?? i + 1}`, wall.outline, { thick: .35 + recess[i], pull: -i * .002 - recess[i] / frame.distance, material: texture(kind, color), tile: boards.meters * 8 });
    // Bardage en relief : couvre-joints (debout) ou lames à recouvrement (couché), qui accrochent la lumière.
    if (kind === 'boards' || kind === 'planks') {
      const us = wall.outline.map(p => p[0]), vs = wall.outline.map(p => p[1]), x0 = Math.min(...us), x1 = Math.max(...us);
      const trim = texture(kind, shade(color, .72), 4), front = -i * .002 - recess[i] / frame.distance + .0025;
      const step = Math.max(7, Math.min(16, (boards.meters ?? .18) * 55));
      if (kind === 'boards') {
        for (let u = x0 + step; u < x1 - 2; u += step) for (const [top, bottom] of verticalSpans(wall.outline, u + .7)) slab(`Couvre-joint ${i + 1}`, rect(u, top, u + 1.5, bottom), { pull: front, thick: .07, material: trim });
      } else {
        for (let v = Math.min(...vs) + step; v < Math.max(...vs); v += step) {
          // Étendue du mur à cette hauteur, lue colonne par colonne.
          const inside = [];
          for (let u = x0 + 1; u < x1; u += 4) if (verticalSpans(wall.outline, u).some(([a, b]) => v >= a && v <= b)) inside.push(u);
          if (inside.length > 2) slab(`Lame ${i + 1}`, rect(inside[0], v, inside.at(-1), v + 1.3), { pull: front, thick: .08, material: trim });
        }
      }
    }
    // Rive de toit et neige le long des pentes du mur : un pignon garde ses deux rampants.
    wall.outline.slice(1, -2).forEach((a, k) => {
      const b = wall.outline[k + 2], run = b[0] - a[0], rise = Math.abs(b[1] - a[1]);
      if (run < 30 || rise < run * .25 || rise > run * 3.5) return;
      const lift = ([x, y], by) => [x, y - by];
      slab(`Rampant ${i + 1}`, [lift(a, 14), lift(b, 14), lift(b, -4), lift(a, -4)], { pull: .03, thick: .6, material: texture('metal', '#2c313a', 6), tile: 2.4 });
      slab(`Neige du rampant ${i + 1}`, [lift(a, 21), lift(b, 21), lift(b, 13), lift(a, 13)], { pull: .032, thick: .9, material: texture('snow', '#e9eef8') });
    });
  }
  if (foot > floor + 10) slab('Vide sanitaire', rect(Math.min(...low.map(d => d.left)) + 10, floor, Math.max(...low.map(d => d.right)) - 10, foot - 12), { pull: -.01, material: texture('boards', '#2a1d14'), tile: 1.4 });

  // Toits : pan sombre à joints, neige sur les arêtes du dessus.
  const roofing = texture('metal', '#2c313a', 6), snow = texture('snow', '#e9eef8');
  plan.roofs.forEach((roof, i) => {
    const pull = .035 + i * .001;
    slab(`Toit ${i + 1}`, roof.polygon, { pull, thick: .7, material: roofing, tile: 2.4 });
    // Joints debout de la couverture : des nervures claires dans le sens de la pente.
    const seam = texture('metal', '#48505e', 6), us = roof.polygon.map(p => p[0]);
    for (let u = Math.min(...us) + 6; u < Math.max(...us) - 3; u += 11) for (const [top, bottom] of verticalSpans(roof.polygon, u + .6)) if (bottom - top > 8) slab(`Joint du toit ${i + 1}`, rect(u, top + 1, u + 1.2, bottom - 1), { pull: pull + .0015, thick: .78, material: seam });
    const middle = roof.polygon.reduce((s, p) => s + p[1], 0) / roof.polygon.length;
    roof.polygon.forEach((a, k) => {
      const b = roof.polygon[(k + 1) % roof.polygon.length];
      if (Math.abs(b[0] - a[0]) < 25 || Math.abs(b[1] - a[1]) > Math.abs(b[0] - a[0]) * 1.5 || (a[1] + b[1]) / 2 >= middle) return;
      // Couche bosselée, épaisse vers l'arrière pour couvrir le pan.
      const [from, to] = a[0] < b[0] ? [a, b] : [b, a], count = Math.max(3, Math.round((to[0] - from[0]) / 14));
      const top = [], under = [];
      for (let n = 0; n <= count; n++) {
        const x = lerp(from[0], to[0], n / count), y = lerp(from[1], to[1], n / count), bump = Math.abs(Math.sin((n + 1) * 12.9898 + i * 78.233 + k) * 43758.5453 % 1);
        top.push([x, y - (n === 0 || n === count ? 3 : 7 + bump * 7)]);
        under.push([x, y + 1 + (bump > .7 ? 4 : 0)]);
      }
      slab(`Neige du toit ${i + 1}`, [...top, ...under.reverse()], { pull: pull + .008, thick: 1.4, material: snow });
    });
  });

  // Porche : un toit bas, large, au-dessus d'une terrasse, est porté par des poteaux posés au bord.
  const post = texture('boards', '#4a3425', 4);
  plan.roofs.forEach((roof, i) => {
    const us = roof.polygon.map(p => p[0]), vs = roof.polygon.map(p => p[1]), x0 = Math.min(...us), x1 = Math.max(...us), under = Math.max(...vs);
    const deck = plan.decks.find(d => d.floor_line >= floor - 60 && d.floor_line - under > 40 && d.floor_line - under < 260 && Math.min(x1, d.right) - Math.max(x0, d.left) > (x1 - x0) * .4);
    if (!deck || x1 - x0 < 90) return;
    const from = Math.max(x0 + 6, deck.left), to = Math.min(x1 - 6, deck.right), count = Math.max(1, Math.round((to - from) / 100));
    for (let k = 0; k <= count; k++) {
      const x = lerp(from, to - 6, k / count), pull = Math.max(.1, frame.reach((deck.left + deck.right) / 2, deck.base, frame.sideOf(x)));
      // Le haut du poteau touche le bord bas du toit à cette colonne.
      const hits = roof.polygon.flatMap((a, n) => { const b = roof.polygon[(n + 1) % roof.polygon.length]; return (a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0] ? [a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])] : []; });
      if (hits.length) slab(`Porche ${i + 1} poteau`, rect(x, Math.max(...hits) - 2, x + 6, deck.floor_line), { pull: pull + .003, thick: .18, material: post });
    }
  });

  const timber = texture('boards', '#7a5236', 4);
  // Une « poutre » relevée en travers d'une vitre est un meneau : la baie le dessine déjà.
  const glazed = ([x, y]) => plan.windows.some(w => { const xs = w.points.map(p => p[0]), ys = w.points.map(p => p[1]); return x > Math.min(...xs) - 4 && x < Math.max(...xs) + 4 && y > Math.min(...ys) - 4 && y < Math.max(...ys) + 4; });
  plan.beams.filter(beam => !glazed([(beam.line[0][0] + beam.line[1][0]) / 2, (beam.line[0][1] + beam.line[1][1]) / 2])).forEach((beam, i) => slab(`Poutre ${i + 1}`, band(beam.line[0], beam.line[1], Math.max(2.5, (beam.size ?? .1) * 40)), { pull: .01, thick: .14, material: beam.color ? texture('boards', beam.color, 4) : timber }));

  // Terrasses : plancher, rive, garde-corps, poteaux, neige et escalier, tous lus sur la photo.
  const deckWood = texture('planks', '#9b6f49', 6), rail = texture('boards', '#8a603f', 4);
  plan.decks.forEach((deck, i) => {
    const balcony = deck.floor_line < floor - 60, middle = (deck.left + deck.right) / 2;
    const pull = balcony ? .07 : Math.max(.08, frame.reach(middle, deck.base, frame.sideOf(middle))), name = balcony ? `Balcon ${i + 1}` : `Terrasse ${i + 1}`;
    const { left, right, floor_line: top } = deck, high = balcony ? 42 : 52, edge = balcony ? 14 : 22;
    slab(`${name} rive`, rect(left, top, right, top + edge), { pull, thick: .3, material: deckWood });
    slab(`${name} neige`, rect(left, top - 4, right, top + 1), { pull: pull + .004, material: snow });
    // Plancher : du bord avant jusqu'au mur.
    for (const side of [0, 1]) {
      const [x0, x1] = side === 0 ? [left, Math.min(right, frame.cut)] : [Math.max(left, frame.cut), right];
      if (x1 - x0 < 4) continue;
      const front = [x0, x1].map(x => frame.place(x, top + 4, side, pull)), { normal } = frame.faces[side];
      const back = front.map((p, k) => { const wall = frame.place([x0, x1][k], top + 4, side), d = normal.reduce((s, n, j) => s + n * (p[j] - wall[j]), 0); return p.map((c, j) => c - normal[j] * d); });
      const upper = [front[0], front[1], back[1], back[0]], uvs = upper.map(p => [p[0] / 1.2, p[2] / 1.2]);
      meshes.push({ name: `${name} plancher`, material: deckWood, front: [[x0, top], [x1, top], [x1, top - 1], [x0, top - 1]], verts: [...upper, ...upper.map(p => [p[0], p[1] - .1, p[2]])], uvs: [...uvs, ...uvs] });
    }
    if (deck.railing !== 'none') {
      slab(`${name} main courante`, rect(left, top - high, right, top - high + 6), { pull: pull + .002, material: rail });
      const posts = Math.max(2, Math.round((right - left) / 11));
      for (let k = 0; k <= posts; k++) { const x = lerp(left, right - 2.6, k / posts); slab(`${name} barreau`, rect(x, top - high + 5, x + 2.6, top), { pull, thick: .06, material: rail }); }
      const heads = Math.max(1, Math.round((right - left) / 75));
      for (let k = 0; k <= heads; k++) { const x = lerp(left, right - 7, k / heads); slab(`${name} poteau`, rect(x, top - high - 5, x + 7, top), { pull: pull + .004, thick: .2, material: rail }); slab(`${name} coiffe`, rect(x - 1, top - high - 9, x + 8, top - high - 4), { pull: pull + .006, thick: .24, material: snow }); }
    }
    if (!balcony && deck.base > top + edge + 8) {
      const posts = Math.max(1, Math.round((right - left) / 90));
      for (let k = 0; k <= posts; k++) { const x = lerp(left, right - 8, k / posts); slab(`${name} pilotis`, rect(x, top + edge, x + 8, deck.base - 8), { pull: pull - .01, material: rail }); }
    }
    if (deck.stairs) {
      const [a, b] = deck.stairs, bottom = Math.max(deck.base, top + 60), steps = Math.max(3, Math.round((bottom - top) / 14));
      // Le pied de l'escalier touche la neige : il avance jusque-là.
      const foremost = Math.max(pull + .03, frame.reach((a + b) / 2, bottom, frame.sideOf((a + b) / 2)));
      for (let k = 0; k < steps; k++) {
        const t = (k + 1) / steps, y = lerp(top, bottom, t), grow = (b - a) * .12 * t, step = lerp(pull + .006, foremost, t);
        slab(`${name} marche`, rect(a - grow, y - (bottom - top) / steps, b + grow, y - 2), { pull: step, thick: .4, material: deckWood });
        slab(`${name} marche neige`, rect(a - grow, y - (bottom - top) / steps - 2, b + grow, y - (bottom - top) / steps + 1.5), { pull: step + .002, material: snow });
        // Rampes de chaque côté.
        for (const x of [a - grow, b + grow - 3]) slab(`${name} rampe`, rect(x, y - high * .8, x + 3, y), { pull: step + .003, thick: .08, material: rail });
      }
      for (const x of [a, b]) slab(`${name} main courante d'escalier`, band([x, top - high * .8], [x + (x === a ? -1 : 1) * (b - a) * .12, bottom - high * .8], 4), { pull: lerp(pull, foremost, .5), thick: .08, material: rail });
    }
  });

  // Encadrements : un chambranle épais et sombre autour de chaque baie, comme une vraie menuiserie.
  const frameWood = texture('metal', '#17181c', 4);
  plan.windows.forEach((window, i) => {
    const back = setback(window.points.reduce((s, p) => s + p[0], 0) / window.points.length) / frame.distance;
    window.points.forEach((a, k) => slab(`Chambranle ${i + 1}`, band(a, window.points[(k + 1) % window.points.length], 3.4), { pull: .022 - back, thick: .22, material: frameWood }));
  });

  // Baies : élément de l'éditeur, tourné comme sa face. Une baie à cheval sur l'angle reste du côté de son centre.
  const glazing = plan.windows.map((window, i) => {
    const side = frame.sideOf(window.points.reduce((s, p) => s + p[0], 0) / window.points.length);
    const back = setback(window.points.reduce((s, p) => s + p[0], 0) / window.points.length);
    const face = window.points.map(([u, v]) => frame.place(u, v, side, .016 - back / frame.distance)), { along } = frame.faces[side], origin = face[0];
    const [cols, rows] = window.panes ?? [window.cols ?? 1, window.rows ?? 1];
    return { type: 'glazing', name: `${window.type === 'door' ? 'Porte' : 'Baie'} ${i + 1}`, position: origin.map(round), rotation: [0, round(Math.atan2(-along[2], along[0]) * 180 / Math.PI), 0],
      params: { points: face.map(p => [round((p[0] - origin[0]) * along[0] + (p[2] - origin[2]) * along[2]), round(p[1] - origin[1]), 0]), cols: Math.min(8, Math.max(1, cols)), rows: Math.min(6, Math.max(1, rows)), door: window.type === 'door', glow: 2.9, view: plan.windowView === 'photo' ? 'photo' : 'room', variant: (i * 7) % 41 } };
  });

  // Guirlandes : mêmes points, juste devant la pièce qu'elles longent.
  const garlands = plan.garlands.map((garland, i) => ({ name: `Guirlande ${i + 1}`, greenery: garland.greenery, colors: garland.colors,
    points: garland.points.map(([u, v]) => {
      // Une guirlande de terrasse suit le bord avant de sa terrasse.
      const deck = plan.decks.find(d => u >= d.left - 10 && u <= d.right + 10 && v > d.floor_line - 70 && v < d.floor_line + 40);
      const side = frame.sideOf(u), front = deck && deck.floor_line >= floor - 60 ? Math.max(.08, frame.reach((deck.left + deck.right) / 2, deck.base, side)) : .078;
      return frame.place(u, v, side, front + .008).map(round);
    }) }));
  // Guirlandes de sapin : en festons d'environ 1,2 m, comme accrochées à une main courante.
  for (const garland of garlands.filter(garland => garland.greenery && garland.points.length > 1)) {
    const lengths = garland.points.slice(1).map((p, k) => Math.hypot(...p.map((v, i) => v - garland.points[k][i]))), total = lengths.reduce((s, v) => s + v, 0);
    const level = Math.abs(garland.points.at(-1)[1] - garland.points[0][1]) < total * .35;
    if (!level || total < .8) continue;
    const at = distance => { let k = 0; while (k < lengths.length - 1 && distance > lengths[k]) distance -= lengths[k++]; const t = Math.min(1, distance / (lengths[k] || 1)); return garland.points[k].map((v, i) => v + (garland.points[k + 1][i] - v) * t); };
    const swags = Math.max(1, Math.round(total / 1.2)), count = swags * 6;
    garland.points = Array.from({ length: count + 1 }, (_, n) => { const p = at(total * n / count); return [p[0], p[1] - .16 * Math.abs(Math.sin(n / count * swags * Math.PI)), p[2]].map(round); });
  }

  // Touffes de sapin le long des guirlandes relevées comme telles : les aiguilles du moteur, fines,
  // disparaissent à la distance d'une façade.
  const needles = ['#1f4a2c', '#2d6038'].map(color => texture('plaster', color, 6)), noise = n => Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1;
  garlands.filter(garland => garland.greenery).forEach((garland, g) => {
    let seed = g * 977;
    garland.points.slice(1).forEach((to, k) => {
      const from = garland.points[k], steps = Math.ceil(Math.hypot(...to.map((v, i) => v - from[i])) / .07);
      for (let n = 0; n < steps; n++) {
        const centre = from.map((v, i) => v + (to[i] - v) * n / steps);
        for (let leaf = 0; leaf < 6; leaf++) {
          seed++;
          const verts = [0, 1, 2].map(corner => centre.map((v, i) => round(v + (noise(seed * 7 + corner * 3 + i) - .5) * (i === 2 ? .14 : .34) - (i === 2 ? .08 : 0))));
          meshes.push({ name: 'Branches de guirlande', material: needles[leaf % 2], front: [[0, 0], [1, 0], [0, 1]], verts: [...verts, ...verts.map(v => [v[0], v[1], v[2] - .015])], uvs: [[0, 0], [1, 0], [0, 1], [0, 0], [1, 0], [0, 1]] });
        }
      }
    });
  });
  const wreaths = (plan.objects ?? []).filter(item => item.kind === 'wreath').map((item, i) => {
    const [x0, y0, x1, y1] = item.box, u = (x0 + x1) / 2, side = frame.sideOf(u), { along } = frame.faces[side];
    const centre = frame.place(u, (y0 + y1) / 2, side, .09), edge = frame.place(x1, (y0 + y1) / 2, side, .09), diameter = Math.min(2, Math.max(.3, 2 * Math.hypot(...edge.map((v, k) => v - centre[k]))));
    return { type: 'wreath', name: `Couronne ${i + 1}`, position: [centre[0], centre[1] - diameter / 2, centre[2]].map(round), rotation: [0, round(Math.atan2(-along[2], along[0]) * 180 / Math.PI), 0], params: { diameter: round(diameter) } };
  });
  // La chaleur des baies se répand devant la façade, sur la neige et les terrasses : les plus grandes d'abord.
  // Les baies hautes n'éclairent pas la neige : leur lumière ferait des taches sur les toits.
  const spill = glazing.filter(item => !item.params.door && item.position[1] + Math.min(...item.params.points.map(p => p[1])) < 2.6).map(item => {
    const xs = item.params.points.map(p => p[0]), ys = item.params.points.map(p => p[1]), turn = item.rotation[1] * Math.PI / 180;
    const x = (Math.min(...xs) + Math.max(...xs)) / 2, y = Math.min(...ys) + (Math.max(...ys) - Math.min(...ys)) * .15, out = 1.5;
    const position = [item.position[0] + Math.cos(turn) * x + Math.sin(turn) * out, item.position[1] + y, item.position[2] - Math.sin(turn) * x + Math.cos(turn) * out];
    return { position: position.map(round), size: (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)) };
  }).sort((a, b) => b.size - a.size).slice(0, 8);
  // Appliques et spots sous les rives : de petites lampes chaudes le long du bord bas des toits.
  const eaves = plan.roofs.flatMap(roof => {
    const us = roof.polygon.map(p => p[0]), x0 = Math.min(...us), x1 = Math.max(...us), count = Math.min(4, Math.floor((x1 - x0) / 90));
    return Array.from({ length: count }, (_, k) => {
      const u = x0 + (x1 - x0) * (k + .5) / count, low = verticalSpans(roof.polygon, u).at(-1)?.[1];
      return low === undefined || low > floor - 60 ? null : frame.place(u, low + 34, frame.sideOf(u), .09).map(round);
    }).filter(Boolean);
  }).slice(0, 8);
  return { meshes, textures, glazing, garlands, floor, wreaths, spill, eaves };
}
