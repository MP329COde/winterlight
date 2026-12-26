// De la photo relevée à la maison : bords détectés, perspective, angle, textures mesurées, puis GLB.
import { detectSegments } from '../../src/ai/segments.js';
import { solvePerspective } from '../../src/ai/perspective.js';
import { findCorner, makeFrame } from '../../src/ai/scene-frame.js';
import { reconstruct } from '../../src/ai/reconstruct.js';
import { meshesToGlb } from '../../src/ai/mesh-glb.js';
import { buildRoom } from '../../src/ai/interior.js';
import { measureBoards } from '../../src/ai/texture-forge.js';

// Les bords des deux directions de fuite, pour les montrer au modèle.
export function perspectiveOverlay(gray) {
  const { width, height } = gray, found = solvePerspective(detectSegments(gray), width, height);
  if (!found) return { lines: [], note: 'pas de perspective lisible' };
  const lines = [[found.first, '#ffe000'], [found.second, '#00e5ff']].flatMap(([family, color]) => family.inliers.map(segment => ({ color, label: '', points: segment.map(([x, y]) => [x / width * 1000, y / height * 1000]) })));
  const horizon = found.horizon === undefined ? null : Math.round(found.horizon / height * 1000);
  return { lines, note: found.focal ? `champ ${Math.round(found.fov)}°, façades à ${found.yaw.map(Math.round).join('° et ')}° de la caméra, horizon y=${horizon}` : 'directions trouvées, focale incertaine' };
}

// gray : { data, width, height }. Renvoie null si la photo n'a pas deux directions de fuite lisibles.
export function rebuild(plan, gray) {
  const { width, height } = gray, aspect = width / height;
  const all = [...plan.volumes.flatMap(v => v.outline), ...plan.roofs.flatMap(r => r.polygon), ...plan.windows.flatMap(w => w.points), ...plan.decks.flatMap(d => [[d.left, d.floor_line], [d.right, d.base]])];
  const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
  const box = [Math.min(...xs) * width / 1000, Math.min(...ys) * height / 1000, Math.max(...xs) * width / 1000, Math.max(...ys) * height / 1000];
  // Petit bâtiment : ses seuls bords ne suffisent pas, on relit toute la photo.
  const usable = seen => seen?.focal && seen.fov >= 25 && seen.fov <= 75;
  let found = solvePerspective(detectSegments(gray, { box }), width, height);
  if (!usable(found)) found = solvePerspective(detectSegments(gray, { minLength: width * .018 }), width, height);
  if (!usable(found)) return null;
  const to = ([x, y]) => [x / width * 1000, y / height * 1000];
  const families = [found.first, found.second].map(family => ({ inliers: family.inliers.map(segment => segment.map(to)) }));
  const horizon = Math.min(800, Math.max(150, found.horizon / height * 1000));
  // Pied du bâtiment : le point bâti le plus bas. Trop près de l'horizon, il enverrait la maison à 30 m.
  const base = Math.max(horizon + 150, ...plan.decks.map(d => d.base), ...plan.volumes.map(v => v.outline[0][1]));
  const corner = findCorner(families, Math.min(...xs) + 40, Math.max(...xs) - 40);
  const frame = makeFrame({ horizon, fov: found.fov, vanishing: [to(found.first.point), to(found.second.point)], cut: corner.cut, sides: corner.sides, base }, aspect);
  // Sens et largeur des lames, lus sur chaque corps de bâtiment.
  const focal = height / 2 / Math.tan(found.fov * Math.PI / 360);
  const volumes = plan.volumes.map(volume => {
    const vx = volume.outline.map(p => p[0] * width / 1000), vy = volume.outline.map(p => p[1] * height / 1000);
    const seen = measureBoards(gray, [Math.min(...vx), Math.min(...vy), Math.max(...vx), Math.max(...vy)]);
    const meters = seen?.pitch ? Math.min(.35, Math.max(.1, seen.pitch * frame.distance / focal)) : .18;
    return { ...volume, boards: { vertical: seen?.vertical ?? true, meters: Math.round(meters * 100) / 100 } };
  });
  const made = reconstruct(frame, { ...plan, volumes });
  return { ...made, distance: frame.distance, span: [Math.min(...xs), Math.max(...xs)], glb: Buffer.from(meshesToGlb(made)), camera: frame.camera, horizon, fov: found.fov,
    note: `perspective lue sur ${found.first.inliers.length + found.second.inliers.length} bords : champ ${Math.round(found.fov)}°, façades à ${found.yaw.map(Math.round).join('° et ')}°, angle à x=${Math.round(corner.cut)}` };
}

const span = window => (Math.max(...window.points.map(p => p[0])) - Math.min(...window.points.map(p => p[0]))) * (Math.max(...window.points.map(p => p[1])) - Math.min(...window.points.map(p => p[1])));

// Intérieur : horizon et champ viennent des lignes de fuite quand elles sont lisibles.
export function rebuildRoom(plan, gray) {
  const { width, height } = gray;
  const found = solvePerspective(detectSegments(gray), width, height);
  const fov = found?.fov > 35 && found.fov < 80 ? found.fov : 55;
  const horizon = found?.horizon === undefined ? 500 : Math.min(720, Math.max(280, found.horizon / height * 1000));
  // Angle de la caméra par rapport aux murs : le point de fuite de droite est celui du mur vitré de gauche.
  let yaw = 0;
  const big = [...(plan.windows ?? [])].sort((a, b) => span(b) - span(a))[0];
  const mirror = !!big && big.points.reduce((s, p) => s + p[0], 0) / big.points.length > 560;
  if (found?.focal && big) {
    // Point de fuite de l'autre côté de l'image que le mur vitré.
    const right = [found.first.point, found.second.point].find(p => mirror ? p[0] < width / 2 : p[0] > width / 2);
    const angle = right ? Math.atan(Math.abs(right[0] - width / 2) / found.focal) * 180 / Math.PI : 0;
    if (angle > 15 && angle < 60) yaw = angle;
  }
  const made = buildRoom(plan, { horizon, fov, camera_height: 1.8, yaw, mirror }, width / height);
  return { ...made, glb: Buffer.from(meshesToGlb(made)), note: `pièce reconstruite : ${made.depth.toFixed(1)} m de profondeur, ${made.height.toFixed(1)} m sous plafond, champ ${Math.round(fov)}°${yaw ? `, murs à ${Math.round(yaw)}°` : ''}` };
}
