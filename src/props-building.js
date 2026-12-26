// Bâti modifiable : mur, toit, dalle (terrasse, sol, berge), escalier et garde-corps.
// Les points sont en mètres, relatifs à la position de l'élément. Chaque élément se supprime seul :
// les fenêtres et portes se posent devant le mur, qui reste entier quand on les retire.
import * as THREE from 'three';
import { photoMaterial } from './pbr-assets.js';

const UP = new THREE.Vector3(0, 1, 0);
const srgb = hex => new THREE.Color().setStyle(hex, THREE.SRGBColorSpace);
// La neige est celle des autres décors de Winterlight.
const snowMaterial = context => photoMaterial(context, 'snow', { roughness: .95 });

function paint(color, context, texture, repeat = 1, roughness = .8) {
  const set = texture && texture !== 'none' && context.textures?.pbr ? context.textures.pbr(texture, {}, [repeat, repeat]) : {};
  return new THREE.MeshStandardMaterial({ ...set, color: srgb(color), roughness });
}

function add(group, geometry, material) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

// Prisme à partir d'un contour plan : la face avant est sur le contour, l'épaisseur va à l'opposé de la normale.
// Les faces avant et arrière portent le matériau 0, la tranche le matériau 1.
export function prismGeometry(points, thickness, { faceUp = false, holes = [] } = {}) {
  if (!points || points.length < 3) return null;
  let outline = points.map(p => new THREE.Vector3(...p));
  const normal = new THREE.Vector3();
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length];
    normal.x += (a.y - b.y) * (a.z + b.z); normal.y += (a.z - b.z) * (a.x + b.x); normal.z += (a.x - b.x) * (a.y + b.y);
  });
  if (normal.lengthSq() < 1e-10) return null;
  normal.normalize();
  if (faceUp && normal.y < 0) { outline = outline.reverse(); normal.negate(); }
  const u = Math.abs(normal.y) > .99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3().crossVectors(UP, normal).normalize();
  const v = new THREE.Vector3().crossVectors(normal, u);
  const flat = outline.map(p => new THREE.Vector2(p.dot(u), p.dot(v)));
  // Les ouvertures sont projetées sur le plan du mur.
  const origin = outline[0].dot(normal);
  const loops = [outline, ...holes.filter(loop => loop.length >= 3).map(loop => loop.map(p => {
    const point = new THREE.Vector3(...p);
    return point.addScaledVector(normal, origin - point.dot(normal));
  }))];
  const flats = loops.map(loop => loop.map(p => new THREE.Vector2(p.dot(u), p.dot(v))));
  const all = loops.flat(), allFlat = flats.flat();
  const back = all.map(p => p.clone().addScaledVector(normal, -thickness));
  const position = [], uv = [];
  const push = (p, s, t) => { position.push(p.x, p.y, p.z); uv.push(s, t); };
  const triangles = THREE.ShapeUtils.triangulateShape(flat, flats.slice(1)).map(tri => {
    // Sens direct vu depuis la normale.
    const [a, b, c] = tri.map(i => allFlat[i]);
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0 ? [tri[0], tri[2], tri[1]] : tri;
  });
  for (const tri of triangles) for (const i of tri) push(all[i], allFlat[i].x, allFlat[i].y);
  for (const tri of triangles) for (const i of [...tri].reverse()) push(back[i], allFlat[i].x, allFlat[i].y);
  const faces = position.length / 3;
  let start = 0;
  loops.forEach((loop, n) => {
    // La tranche regarde hors de la matière : contour extérieur et ouvertures se parcourent en sens opposés.
    const reverse = THREE.ShapeUtils.isClockWise(flats[n]) === (n === 0);
    loop.forEach((_, i) => {
      let a = start + i, b = start + (i + 1) % loop.length;
      if (reverse) [a, b] = [b, a];
      const length = all[a].distanceTo(all[b]);
      for (const [p, s, t] of [[all[a], 0, 0], [back[a], 0, thickness], [back[b], length, thickness],
        [all[a], 0, 0], [back[b], length, thickness], [all[b], length, 0]]) push(p, s, t);
    });
    start += loop.length;
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.addGroup(0, faces, 0);
  geometry.addGroup(faces, position.length / 3 - faces, 1);
  geometry.computeVertexNormals();
  return geometry;
}

// Neige posée sur le dessus, un peu en retrait du bord pour ne jamais déborder dans le vide.
function snowOn(group, context, points, depth) {
  if (!(depth > 0) || points.length < 3) return;
  const centre = points.reduce((sum, p) => sum.add(new THREE.Vector3(...p)), new THREE.Vector3()).divideScalar(points.length);
  const inset = points.map(p => {
    const point = new THREE.Vector3(...p), inward = centre.clone().sub(point);
    point.addScaledVector(inward, Math.min(.5, depth * .6 / (inward.length() || 1)));
    return [point.x, point.y + depth, point.z];
  });
  const geometry = prismGeometry(inset, depth, { faceUp: true });
  if (!geometry) return;
  const white = snowMaterial(context);
  add(group, geometry, [white, white]);
}

function built(group) {
  return {
    object: group,
    dispose() {
      group.traverse(o => {
        if (!o.isMesh) return;
        o.geometry.dispose();
        for (const material of [o.material].flat()) material.dispose();
      });
    }
  };
}

function panel(p, context, { faceUp, snow = 0, holes }) {
  const group = new THREE.Group();
  const geometry = prismGeometry(p.points, p.thickness, { faceUp, holes });
  if (geometry) add(group, geometry, [paint(p.color, context, p.texture, p.textureRepeat), paint(p.sideColor, context, p.texture, p.textureRepeat)]);
  snowOn(group, context, p.points, snow);
  return built(group);
}

export const buildWall = (spec, context = {}) => panel(spec.params, context,
  { faceUp: false, holes: spec.params.openings === false ? [] : spec.params.holes });
export const buildRoof = (spec, context = {}) => panel(spec.params, context, { faceUp: true, snow: spec.params.snow });
export const buildSlab = buildRoof;

// Barre orientée d'un point à l'autre.
function beam(group, from, to, width, height, material) {
  const length = from.distanceTo(to);
  if (length < 1e-4) return;
  const mesh = add(group, new THREE.BoxGeometry(width, height, length), material);
  mesh.position.lerpVectors(from, to, .5);
  mesh.lookAt(to.clone().add(group.position));
}

export function buildStairs(spec, context = {}) {
  const p = spec.params, group = new THREE.Group();
  if (p.points?.length >= 2) {
    const bottom = new THREE.Vector3(...p.points[0]), top = new THREE.Vector3(...p.points[p.points.length - 1]);
    const run = new THREE.Vector3(top.x - bottom.x, 0, top.z - bottom.z);
    const rise = (top.y - bottom.y) / p.steps, tread = run.length() / p.steps, turn = Math.atan2(run.x, run.z);
    const wood = paint(p.color, context, p.texture, p.textureRepeat), white = snowMaterial(context);
    for (let i = 0; i < p.steps; i++) {
      const height = Math.max(.02, Math.abs(rise) * (i + 1));
      const step = add(group, new THREE.BoxGeometry(p.width, height, tread || .3), wood);
      step.position.copy(bottom).addScaledVector(run, (i + .5) / p.steps).setY(bottom.y + height / 2);
      step.rotation.y = turn;
      if (p.snow > 0) {
        const cover = add(group, new THREE.BoxGeometry(p.width * .96, p.snow, (tread || .3) * .9), white);
        cover.position.copy(step.position).setY(bottom.y + height + p.snow / 2);
        cover.rotation.y = turn;
      }
    }
  }
  return built(group);
}

export function buildRailing(spec, context = {}) {
  const p = spec.params, group = new THREE.Group();
  const wood = paint(p.color, context, p.texture, p.textureRepeat), white = snowMaterial(context);
  const rise = y => new THREE.Vector3(0, y, 0);
  const line = (p.points ?? []).map(point => new THREE.Vector3(...point));
  const post = (at, size, height) => add(group, new THREE.BoxGeometry(size, height, size), wood).position.copy(at).add(rise(height / 2));
  line.slice(1).forEach((end, i) => {
    const start = line[i], length = start.distanceTo(end);
    beam(group, start.clone().add(rise(p.height)), end.clone().add(rise(p.height)), .09, .06, wood);
    beam(group, start.clone().add(rise(.12)), end.clone().add(rise(.12)), .05, .05, wood);
    if (p.snow > 0) beam(group, start.clone().add(rise(p.height + .03 + p.snow / 2)), end.clone().add(rise(p.height + .03 + p.snow / 2)), .08, p.snow, white);
    const bars = Math.max(1, Math.round(length / p.spacing));
    for (let k = 1; k < bars; k++) post(new THREE.Vector3().lerpVectors(start, end, k / bars), .035, p.height - .03);
  });
  line.forEach(at => post(at, .1, p.height + .06));
  return built(group);
}
