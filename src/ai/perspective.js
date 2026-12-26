// Perspective d'après des lignes tracées sur la photo : deux points de fuite horizontaux donnent la focale
// et l'angle du bâtiment. Calcul seul, identique sur tous les systèmes. Module pur ; points en pixels.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lineOf = ([a, b]) => cross([a[0], a[1], 1], [b[0], b[1], 1]);
const length = segment => Math.hypot(...sub(segment[1], segment[0]));

// Écart (degrés) entre un segment et la direction de son milieu vers le point de fuite.
export function deviation(segment, vanishing) {
  const middle = [(segment[0][0] + segment[1][0]) / 2, (segment[0][1] + segment[1][1]) / 2];
  const way = sub(segment[1], segment[0]), aim = sub(vanishing, middle);
  const cos = Math.abs(way[0] * aim[0] + way[1] * aim[1]) / (Math.hypot(...way) * Math.hypot(...aim) || 1);
  return Math.acos(Math.min(1, cos)) * 180 / Math.PI;
}

// Point de fuite le mieux soutenu : chaque paire de segments le propose, les autres votent selon leur longueur.
export function vanishingPoint(segments, tolerance = 2, allowed = () => true) {
  let best = null;
  for (let i = 0; i < segments.length; i++) for (let j = i + 1; j < segments.length; j++) {
    const [x, y, w] = cross(lineOf(segments[i]), lineOf(segments[j]));
    if (Math.abs(w) < 1e-9) continue;
    const point = [x / w, y / w];
    if (!allowed(point)) continue;
    const inliers = segments.filter(segment => deviation(segment, point) <= tolerance);
    const score = inliers.reduce((sum, segment) => sum + length(segment), 0);
    if (inliers.length >= 3 && (!best || score > best.score)) best = { point, inliers, score };
  }
  return best;
}

// Caméra sans roulis, point principal au centre : (v1 − c)·(v2 − c) = −f².
export function solvePerspective(segments, width, height) {
  const slanted = segments.filter(([a, b]) => Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) * .35 && length([a, b]) > width * .025);
  const first = vanishingPoint(slanted);
  if (!first) return null;
  const centre = [width / 2, height / 2];
  const rest = slanted.filter(segment => !first.inliers.includes(segment));
  // Caméra sans roulis : l'autre point de fuite est sur le même horizon, de l'autre côté du centre.
  const level = point => Math.abs(point[1] - first.point[1]) < height * .08 && (point[0] - width / 2) * (first.point[0] - width / 2) < 0;
  const second = vanishingPoint(rest, 2.5, level);
  if (!second) return null;
  const a = sub(first.point, centre), b = sub(second.point, centre), square = -(a[0] * b[0] + a[1] * b[1]);
  if (square <= 0) return { first, second, focal: null };
  const focal = Math.sqrt(square), fov = 2 * Math.atan(height / 2 / focal) * 180 / Math.PI;
  // Angle de chaque direction avec le plan de l'image, vu de dessus.
  const yaw = point => Math.atan2(focal, Math.abs(point[0] - centre[0])) * 180 / Math.PI;
  return { first, second, focal, fov, yaw: [yaw(first.point), yaw(second.point)], horizon: (first.point[1] + second.point[1]) / 2 };
}
