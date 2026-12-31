// Découpe des vantaux dans la forme de la fenêtre et mouvement de chaque mécanisme. Module pur.
// Polygones convexes, sens direct, points [x, y] en mètres (x centré, y depuis le bas de l'ouverture).

// Garde le côté a·x + b·y ≤ c.
export function clipHalf(points, a, b, c) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i], q = points[(i + 1) % points.length];
    const dp = a * p[0] + b * p[1] - c, dq = a * q[0] + b * q[1] - c;
    if (dp <= 1e-9) out.push(p);
    if ((dp < -1e-9 && dq > 1e-9) || (dp > 1e-9 && dq < -1e-9)) {
      const t = dp / (dp - dq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

export const clipBox = (points, x0, x1, y0, y1) =>
  clipHalf(clipHalf(clipHalf(clipHalf(points, -1, 0, -x0), 1, 0, x1), 0, -1, -y0), 0, 1, y1);

// Décale chaque côté de « by » vers l'intérieur (vers l'extérieur si négatif).
export function inset(points, by) {
  const lines = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i], q = points[(i + 1) % points.length], length = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (length < 1e-6) continue;
    // Normale sortante d'un contour direct.
    const a = (q[1] - p[1]) / length, b = -(q[0] - p[0]) / length;
    lines.push([a, b, a * p[0] + b * p[1] - by]);
  }
  if (by > 0) return lines.reduce((shape, [a, b, c]) => clipHalf(shape, a, b, c), points);
  // Vers l'extérieur : intersection des côtés voisins décalés.
  return lines.map(([a2, b2, c2], i) => {
    const [a1, b1, c1] = lines[(i + lines.length - 1) % lines.length], det = a1 * b2 - a2 * b1;
    return Math.abs(det) < 1e-6 ? [a2 * c2, b2 * c2] : [(c1 * b2 - c2 * b1) / det, (a1 * c2 - a2 * c1) / det];
  });
}

export function bounds(points) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

export function contains(points, x, y) {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i], [bx, by] = points[j];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}

// Partie d'un segment infini (point + direction) comprise dans un polygone convexe : [[x, y], [x, y]] ou null.
export function cutSegment(points, x, y, dx, dy) {
  let from = -1e3, to = 1e3;
  for (let i = 0; i < points.length; i++) {
    const p = points[i], q = points[(i + 1) % points.length];
    const a = q[1] - p[1], b = p[0] - q[0], c = a * p[0] + b * p[1];
    const speed = a * dx + b * dy, gap = c - a * x - b * y;
    if (Math.abs(speed) < 1e-9) { if (gap < 0) return null; continue; }
    const t = gap / speed;
    if (speed > 0) to = Math.min(to, t); else from = Math.max(from, t);
  }
  return to - from > .01 ? [[x + dx * from, y + dy * from], [x + dx * to, y + dy * to]] : null;
}

const RAD = Math.PI / 180;
// Vantaux d'une fenêtre : contour (découpé dans la forme), axe de rotation, rotation et déplacement.
// « top » : haut réservé aux ouvrants (au-dessus : imposte fixe). La profondeur +z regarde dehors.
export function leavesFor({ opening, open = 0, hinge = 'left', direction = 'in', outline, top }) {
  const box = bounds(outline), x0 = box.x0, x1 = box.x1, y0 = box.y0, y1 = top ?? box.y1;
  const width = x1 - x0, height = y1 - y0, middle = (x0 + x1) / 2, centre = (y0 + y1) / 2;
  const out = direction === 'out' ? -1 : 1;
  const leaf = (a, b, c, d, values = {}) => ({ points: clipBox(outline, a, b, c, d), pivot: [middle, centre, 0], rx: 0, ry: 0, move: [0, 0, 0], handle: null, ...values });
  // Battant : à gauche, une rotation positive autour de l'axe vertical rentre le bord libre.
  const swing = (a, b, side, angle = 100) => leaf(a, b, y0, y1, { pivot: [side === 'left' ? a : b, centre, 0],
    ry: (side === 'left' ? 1 : -1) * out * open * angle * RAD, handle: [side === 'left' ? b - .045 : a + .045, y0 + Math.min(height * .45, 1.05), 'turn'] });
  const hung = (values, x = middle, y = y0 + .05) => leaf(x0, x1, y0, y1, { handle: [x, y, 'tilt'], ...values });

  if (opening === 'casement') return [swing(x0, x1, hinge)];
  if (opening === 'double') return [swing(x0, middle, 'left'), swing(middle, x1, 'right')];
  if (opening === 'turntilt') {
    // Jusqu'au quart de la course : bascule d'aération ; au-delà : ouverture à la française.
    if (open > 0 && open <= .25) return [hung({ pivot: [middle, y0, 0], rx: -open * 48 * RAD }, hinge === 'left' ? x1 - .045 : x0 + .045, centre)];
    const full = swing(x0, x1, hinge);
    full.ry = (hinge === 'left' ? 1 : -1) * Math.max(0, (open - .25) / .75) * 100 * RAD;
    return [full];
  }
  if (opening === 'hopper') return [hung({ pivot: [middle, y0, 0], rx: -open * 35 * RAD }, middle, y1 - .06)];
  if (opening === 'awning') return [hung({ pivot: [middle, y1, 0], rx: -open * 45 * RAD })];
  if (opening === 'pivot') return [hung({ ry: open * 90 * RAD }, x1 - .05, centre)];
  if (opening === 'sliding') {
    const count = width > 2.7 ? 3 : 2, step = width / count, lap = .02;
    return Array.from({ length: count }, (_, i) => {
      const leafed = leaf(x0 + step * i - (i ? lap : 0), x0 + step * (i + 1) + (i < count - 1 ? lap : 0), y0, y1,
        { move: [0, 0, -.028 * i], handle: i ? [x0 + step * i + .05, centre, 'pull'] : null });
      // Le premier vantail reste en place, les autres glissent devant lui.
      leafed.move[0] = -step * i * open * .94;
      return leafed;
    });
  }
  if (opening === 'sash') {
    const half = height / 2, lap = .018;
    return [
      leaf(x0, x1, y0 + half - lap, y1, { move: [0, 0, 0] }),
      leaf(x0, x1, y0, y0 + half + lap, { move: [0, open * (half - .08), .03], handle: [middle, y0 + half - .02, 'pull'] })
    ];
  }
  if (opening === 'louver') {
    const count = Math.max(3, Math.round(height / .16)), step = height / count;
    return Array.from({ length: count }, (_, i) => leaf(x0, x1, y0 + step * i, y0 + step * (i + 1),
      { pivot: [middle, y0 + step * (i + .5), 0], rx: -open * 80 * RAD, slat: true }));
  }
  if (opening === 'folding') {
    const count = Math.max(2, Math.min(8, Math.round(width / .65))), step = width / count, angle = open * 84 * RAD;
    let x = x0, z = 0;
    return Array.from({ length: count }, (_, i) => {
      const start = x0 + step * i, turn = i % 2 ? -angle : angle;
      // Chaque vantail repart du bord du précédent : le paquet se replie vers la gauche, dans la pièce.
      const panel = leaf(start, start + step, y0, y1, { pivot: [start, centre, 0], ry: turn, move: [x - start, 0, z], handle: i === count - 1 ? [start + step - .05, centre, 'turn'] : null });
      x += step * Math.cos(turn); z -= step * Math.sin(turn);
      return panel;
    });
  }
  return [leaf(x0, x1, y0, y1)];
}
