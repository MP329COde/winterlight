// Trajets des guirlandes d'une décoration : une ou plusieurs courbes posées sur la couronne du sapin.
import * as THREE from 'three';
import { crownRadius } from './tree-models.js';

const TAU = Math.PI * 2;

export function surfacePoint(model, height, t, angle, reach = 1, target = new THREE.Vector3()) {
  const r = height * Math.max(crownRadius(model, t), .02) * reach;
  return target.set(Math.cos(angle) * r, t * height, Math.sin(angle) * r);
}

// Courbe d'après une fonction s → [t, angle, reach], avec « hangs » festons entre les appuis.
function sampled(model, height, at, samples, hangs, sag) {
  const points = [];
  for (let i = 0; i <= samples; i++) {
    const s = i / samples, [t, angle, reach] = at(s), u = (s * hangs) % 1;
    const dip = 4 * u * (1 - u);
    const point = surfacePoint(model, height, t, angle, reach * (1 + .05 * dip * Math.min(1, sag)));
    point.y -= height * .04 * sag * dip;
    points.push(point);
  }
  return new THREE.CatmullRomCurve3(points, false, 'centripetal');
}

export function garlandCurves(spec, model, height) {
  const { path, from, to, turns, phase, sag, reach } = spec, start = phase * TAU;
  if (path === 'drops') {
    const count = Math.max(2, Math.round(turns));
    return Array.from({ length: count }, (_, i) => {
      const angle = start + i / count * TAU;
      return sampled(model, height, s => [to - (to - from) * s, angle + Math.sin(s * 9 + i) * .08, reach * .97], 60, 3, sag * .4);
    });
  }
  if (path === 'rings') {
    const count = Math.max(1, Math.round(turns));
    return Array.from({ length: count }, (_, i) => {
      const t = count === 1 ? (from + to) / 2 : from + (to - from) * i / (count - 1);
      const hangs = Math.max(4, Math.round(10 * (1 - t) + 3));
      return sampled(model, height, s => [t, start + s * TAU, reach * .95], 120, hangs, sag);
    });
  }
  if (path === 'free') {
    const points = spec.points;
    if (points.length < 2) return [];
    // Angle « déroulé » : entre deux points, on tourne par le plus court.
    const angles = [points[0][1]];
    for (let i = 1; i < points.length; i++) {
      const delta = ((points[i][1] - points[i - 1][1]) % TAU + TAU * 1.5) % TAU - Math.PI;
      angles.push(angles[i - 1] + delta);
    }
    const hangs = points.length - 1;
    return [sampled(model, height, s => {
      const x = Math.min(hangs - 1e-6, s * hangs), i = Math.floor(x), u = x - i, a = points[i], b = points[i + 1];
      return [a[0] + (b[0] - a[0]) * u, angles[i] + (angles[i + 1] - angles[i]) * u, (a[2] + (b[2] - a[2]) * u) * reach];
    }, hangs * 28, hangs, sag)];
  }
  // Spirale, ou festons : la même hélice, suspendue à plus ou moins d'appuis par tour.
  const hangs = Math.max(1, Math.round(turns * (path === 'swags' ? 5 : 8)));
  return [sampled(model, height, s => [from + (to - from) * s, start + s * turns * TAU, reach * .96],
    Math.max(120, Math.round(turns * 72)), hangs, path === 'swags' ? sag * 2 : sag * .5)];
}
