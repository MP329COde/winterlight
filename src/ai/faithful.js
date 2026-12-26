// Du relevé à la 3D sans rien déformer : une seule distance pour la façade, les terrasses devant, et
// chaque mur monte exactement jusqu'aux toits tracés. Tout se reprojette sur le tracé. Module pur.
import { makeDrawingView, onGround } from './drawing.js';
import { verticalSpans } from './house-geometry.js';

const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

// Murs : pour chaque colonne, du sol jusqu'au plus haut des toits, des corps et des vitres tracés.
export function wallsUnder({ volumes, roofs, windows }, floor) {
  const shapes = [...volumes.map(v => v.outline), ...roofs.map(r => r.polygon), ...windows.map(w => w.points.map(([x, y]) => [x, y - 12]))];
  const xs = [...volumes.flatMap(v => v.outline), ...windows.flatMap(w => w.points)].map(p => p[0]);
  const left = Math.min(...xs), right = Math.max(...xs);
  const top = x => Math.min(floor - 40, ...shapes.flatMap(shape => verticalSpans(shape, x).map(span => span[0])));
  const centre = v => (v.outline[0][0] + v.outline.at(-1)[0]) / 2, bodies = [...volumes].sort((a, b) => centre(a) - centre(b));
  return bodies.map((body, i) => {
    const x0 = i ? Math.round((centre(bodies[i - 1]) + centre(body)) / 2) : left;
    const x1 = i + 1 < bodies.length ? Math.round((centre(body) + centre(bodies[i + 1])) / 2) : right;
    const roofline = [];
    for (let x = x0; x < x1; x += 8) roofline.push([x, Math.round(top(x + .5))]);
    roofline.push([x1, Math.round(top(x1 - .5))]);
    // Points alignés retirés : une pente reste une seule arête.
    const lean = roofline.filter((p, k) => {
      const a = roofline[k - 1], b = roofline[k + 1];
      return !a || !b || Math.abs((b[1] - a[1]) * (p[0] - a[0]) / (b[0] - a[0]) + a[1] - p[1]) > 3;
    });
    return { ...body, outline: [[x0, floor], ...lean, [x1, floor]] };
  }).filter(body => body.outline.at(-1)[0] - body.outline[0][0] > 20);
}

export function makeFaithful(plan, aspect) {
  const view = makeDrawingView(plan, aspect), bottoms = plan.volumes.map(v => v.outline[0][1]);
  const low = plan.decks.filter(d => d.base > d.floor_line + 10);
  const floor = low.length ? median(low.map(d => d.floor_line)) : median(bottoms);
  const foot = low.length ? Math.max(...low.map(d => d.base)) : floor;
  const middle = low.length ? (low[0].left + low[0].right) / 2 : 500;
  const ground = -onGround(view, middle / 1000, foot / 1000, 0, 14)[2];
  const wall = Math.min(30, Math.max(8, ground)) + (low.length ? 2.2 : 0);
  const decks = plan.decks.map(deck => {
    const balcony = deck.floor_line < floor - 60, depth = balcony ? 1.1 : 2.2;
    return { ...deck, distance: Math.round((wall - depth) * 100) / 100, depth, base: balcony ? deck.floor_line + 12 : deck.base, balcony };
  });
  return { ...plan, decks, volumes: wallsUnder(plan, floor).map(v => ({ ...v, distance: Math.round(wall * 100) / 100, depth: 7 })) };
}
