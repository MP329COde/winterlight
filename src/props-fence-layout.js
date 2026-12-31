// Tracé d'une clôture (vu de dessus) : droit, courbe, en angle ou enclos, avec une ouverture éventuelle, ou
// tracé à la main (p.points).
// Résultat : des poteaux [x, z] et des travées { a, b, length } entre deux poteaux voisins.
export function fenceLayout(p) {
  const L = p.length, D = p.depth, opening = Math.min(p.opening ?? 0, L - .8);
  const line = (a, b) => ({ at: t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], length: Math.hypot(b[0] - a[0], b[1] - a[1]) });
  const curve = (from, to) => {
    const at = t => {
      const x = -L / 2 + L * (from + (to - from) * t);
      return [x, p.curve * L * .2 * (1 - (2 * x / L) ** 2)];
    };
    let length = 0;
    for (let i = 0; i < 24; i++) { const a = at(i / 24), b = at((i + 1) / 24); length += Math.hypot(b[0] - a[0], b[1] - a[1]); }
    return { at, length };
  };
  const gap = opening > 0 ? opening / L / 2 : 0;
  let runs;
  // Tracé dessiné dans la vue : un tronçon par paire de points.
  if (p.points?.length > 1) runs = p.points.slice(1).map((end, i) => line([p.points[i][0], p.points[i][2]], [end[0], end[2]]));
  else if (p.layout === 'curve') runs = gap ? [curve(0, .5 - gap), curve(.5 + gap, 1)] : [curve(0, 1)];
  else if (p.layout === 'corner') runs = [line([-L / 2, -D / 2], [-L / 2, D / 2]),
    ...(gap ? [line([-L / 2, D / 2], [-opening / 2, D / 2]), line([opening / 2, D / 2], [L / 2, D / 2])] : [line([-L / 2, D / 2], [L / 2, D / 2])])];
  else if (p.layout === 'enclosure') runs = [line([opening / 2, D / 2], [L / 2, D / 2]), line([L / 2, D / 2], [L / 2, -D / 2]),
    line([L / 2, -D / 2], [-L / 2, -D / 2]), line([-L / 2, -D / 2], [-L / 2, D / 2]), line([-L / 2, D / 2], [-opening / 2, D / 2])];
  else runs = gap ? [line([-L / 2, 0], [-opening / 2, 0]), line([opening / 2, 0], [L / 2, 0])] : [line([-L / 2, 0], [L / 2, 0])];

  const posts = [], spans = [], seen = new Map();
  const post = (point, end) => {
    const key = point.map(v => v.toFixed(2)).join();
    if (!seen.has(key)) { seen.set(key, posts.length); posts.push({ x: point[0], z: point[1], end: false }); }
    const found = posts[seen.get(key)];
    found.end ||= end;
    return found;
  };
  for (const run of runs) {
    if (run.length < .05) continue;
    const count = Math.max(1, Math.round(run.length / p.spacing));
    let previous = post(run.at(0), true);
    for (let i = 1; i <= count; i++) {
      const next = post(run.at(i / count), i === count);
      spans.push({ a: previous, b: next, length: Math.hypot(next.x - previous.x, next.z - previous.z) });
      previous = next;
    }
  }
  return { posts, spans };
}
