// Terrain sculpté (élément « ground ») : il déforme le sol de la scène, quel qu'il soit (neige, plancher,
// paysage vu par la fenêtre), sans changer sa matière. Ce qui est posé dessus suit (ground-follow.js).
import * as THREE from 'three';
import { buildField, cellAt, cellPoint, GRID_SIDE, GRID_HALF, heightAt } from './ground.js';
import { createGroundWater, WATER_NAME } from './ground-water.js';
import { findBasin } from './pond.js';
import { createGroundSplat } from './ground-splat.js';
import { followGround } from './ground-follow.js';

const NAMES = new Set(['studio-ground', 'snow-ground', 'floor', 'outdoor-ground']);
const OUTDOOR = new Set(['studio-ground', 'snow-ground', 'outdoor-ground']);
const FINE = .25, COARSE = 1.5;

// Lignes de la grille sur un côté du sol : serrées dans l'emprise modelable, espacées au-delà.
function lines(size, segments, centre) {
  const values = [];
  const wide = Math.max(COARSE, size / segments);
  for (let v = -size / 2; v < size / 2 - 1e-6;) {
    values.push(v);
    const world = centre + v;
    const step = world >= -GRID_HALF && world < GRID_HALF ? FINE : Math.min(wide, world < -GRID_HALF ? -GRID_HALF - world : wide);
    v += Math.max(.05, step);
  }
  values.push(size / 2);
  return values;
}

// Valeur d'un attribut du plan d'origine au point local (x, y).
function sampler({ width, height, widthSegments: nx, heightSegments: ny }, attribute) {
  return (x, y, k) => {
    const u = THREE.MathUtils.clamp((x + width / 2) / width * nx, 0, nx), v = THREE.MathUtils.clamp((height / 2 - y) / height * ny, 0, ny);
    const i = Math.min(nx - 1, Math.floor(u)), j = Math.min(ny - 1, Math.floor(v)), a = u - i, b = v - j;
    const at = (p, q) => attribute.array[(q * (nx + 1) + p) * attribute.itemSize + k];
    return at(i, j) * (1 - a) * (1 - b) + at(i + 1, j) * a * (1 - b) + at(i, j + 1) * (1 - a) * b + at(i + 1, j + 1) * a * b;
  };
}

// Sol d'une scène rendu déformable : sa géométrie est remplacée par une version fine, rendue ensuite.
function deformable(mesh, splat) {
  const original = mesh.geometry;
  mesh.updateWorldMatrix(true, false);
  const origin = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld);
  const { width, height, widthSegments, heightSegments } = original.parameters;
  const xs = lines(width, widthSegments, origin.x), ys = lines(height, heightSegments, -origin.z).reverse();
  const count = xs.length * ys.length, positions = new Float32Array(count * 3), uv = new Float32Array(count * 2), colors = new Float32Array(count * 3);
  const base = new Float32Array(count), shade = new Float32Array(count * 3).fill(1), index = [];
  const z = sampler(original.parameters, original.attributes.position), st = sampler(original.parameters, original.attributes.uv);
  const tinted = original.attributes.color && sampler(original.parameters, original.attributes.color);
  ys.forEach((y, j) => xs.forEach((x, i) => {
    const n = j * xs.length + i;
    base[n] = z(x, y, 2);
    positions.set([x, y, base[n]], n * 3);
    uv.set([st(x, y, 0), st(x, y, 1)], n * 2);
    if (tinted) for (let k = 0; k < 3; k++) shade[n * 3 + k] = tinted(x, y, k);
    if (i < xs.length - 1 && j < ys.length - 1) index.push(n, n + xs.length, n + 1, n + 1, n + xs.length, n + xs.length + 1);
  }));
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  // Distingue ce sol des autres objets qui partageraient son matériau.
  geometry.setAttribute('wlGroundMask', new THREE.BufferAttribute(new Float32Array(count).fill(1), 1));
  mesh.geometry = geometry;
  const material = mesh.material, vertexColors = material.vertexColors;
  material.vertexColors = true; material.needsUpdate = true;
  colors.set(shade);
  const up = new THREE.Vector3();
  let detach = null;

  return {
    mesh,
    outdoor: OUTDOOR.has(mesh.name),
    // Hauteur d'origine sous un point du monde, null hors du sol.
    baseAt(x, worldZ) {
      const lx = x - origin.x, ly = origin.z - worldZ;
      return Math.abs(lx) > width / 2 || Math.abs(ly) > height / 2 ? null : origin.y + z(lx, ly, 2);
    },
    show(field) {
      for (let n = 0; n < count; n++) {
        up.set(positions[n * 3], positions[n * 3 + 1], 0);
        positions[n * 3 + 2] = base[n] + heightAt(field, origin.x + up.x, origin.z - up.y);
      }
      // Les matières ne sont branchées que si une surface a été posée.
      if (splat.present) detach ??= splat.attach(material);
      geometry.attributes.position.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    },
    restore() {
      mesh.geometry = original; geometry.dispose(); detach?.(); detach = null;
      material.vertexColors = vertexColors; material.needsUpdate = true;
    }
  };
}

export function buildGround(spec, context) {
  const { scene } = context;
  const object = new THREE.Group();
  let surfaces = null, field = buildField(spec.params.strokes), restore = null, bases = null;
  const water = createGroundWater(context);
  object.add(water.object);
  const splat = createGroundSplat(context);

  const prepare = () => {
    if (surfaces) return;
    const found = [];
    scene.traverse(node => { if (node.isMesh && NAMES.has(node.name) && node.geometry.type === 'PlaneGeometry') found.push(node); });
    surfaces = found.map(mesh => deformable(mesh, splat));
  };
  const baseAt = (x, z, outdoorOnly = false) => {
    let best = null;
    for (const surface of surfaces ?? []) {
      if (outdoorOnly && !surface.outdoor) continue;
      const y = surface.baseAt(x, z);
      if (y !== null && (best === null || y > best)) best = y;
    }
    return best;
  };

  // Hauteur totale d'une case (sol d'origine et relief) : c'est elle qui retient l'eau.
  const heightOf = (cell, source = field) => {
    bases ??= new Float32Array(GRID_SIDE * GRID_SIDE).fill(NaN);
    if (Number.isNaN(bases[cell])) { prepare(); bases[cell] = baseAt(...cellPoint(cell)) ?? 0; }
    return bases[cell] + source.height[cell];
  };
  // Sol que les gestes n'ont pas déplacé : l'eau ne s'y étale pas.
  const untouched = (source = field) => cell => Math.abs(source.height[cell]) < .02;

  const carry = () => followGround(scene, {
    lift: (x, z) => heightAt(field, x, z),
    base: (x, z, outdoorOnly) => baseAt(x, z, outdoorOnly),
    isGround: object => NAMES.has(object.name) || object.name === WATER_NAME
  });

  const release = () => { restore?.(); restore = null; };
  const control = {
    get meshes() { prepare(); return surfaces.map(surface => surface.mesh); },
    // Aperçu pendant un geste : le sol seul.
    show(next) { field = next; prepare(); splat.write(field); for (const surface of surfaces) surface.show(field); },
    heightAt(x, z) { prepare(); return (baseAt(x, z) ?? 0) + heightAt(field, x, z); },
    // Creux sous un point, et eaux visibles : pour l'outil « Eau » de l'éditeur.
    // `trial` : un relief pas encore enregistré (lac tout prêt, avant de le remplir).
    basin(x, z, trial = field) { return findBasin(cell => heightOf(cell, trial), GRID_SIDE, cellAt(x, z), { open: untouched(trial) }); },
    bodies() { return water.bodies(field.water, heightOf, untouched()); },
    tuneWater(index, set) { water.tune(index, set); }
  };
  object.userData.ground = control;

  return {
    object,
    ground: control,
    // Après toute remise en place du décor : sol, puis ce qui est posé dessus.
    follow(visible = true) {
      release();
      water.object.visible = visible;
      if (!visible) { for (const surface of surfaces ?? []) surface.restore(); surfaces = null; return; }
      control.show(field); restore = carry(); water.rebuild(field.water, heightOf, untouched());
    },
    release,
    animate(time) { water.animate(time); },
    dispose() { water.dispose(); splat.dispose(); release(); for (const surface of surfaces ?? []) surface.restore(); surfaces = null; }
  };
}
