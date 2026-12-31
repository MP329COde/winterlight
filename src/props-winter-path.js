// Chemin de pavés déneigé : ruban de pavés bombé, pavés en volume, neige entre les joints et bourrelets
// de neige le long des bords. Origine au sol, au centre, face vers +Z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { bump, disposeTree, instances, mesh } from './props-kit.js';
import { photoMaterial, worldUv } from './pbr-assets.js';
import { freshSnow } from './outdoor-kit.js';
import { reliefSampler } from './snow-tracks.js';
import { createParticles, fxUpdater } from './motion-fx.js';

const PAVER_MAX = 4000;

export function buildCobblePath(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), length = p.length, width = p.width;
  const NL = Math.max(2, Math.ceil(length / .1)), NW = 16;
  // Axe du chemin : décalage latéral quadratique, nul aux extrémités.
  const center = z => p.curve * length * .25 * (1 - (2 * z / length) ** 2);
  // Point (x, z) à l'abscisse s (0..1, long) et t (-1..1, en travers).
  const point = (s, t) => { const z = (s - .5) * length; return [center(z) + t * width / 2, z]; };
  const cobble = photoMaterial(context, 'cobble', { roughness: .8, normal: 1.3 });
  const snowMat = freshSnow(context);
  const origins = [];

  // 1) Ruban de pavés : bombé, bords irréguliers, UV en mètres le long du chemin.
  const pos = [], index = [];
  for (let i = 0; i <= NL; i++) for (let k = 0; k <= NW; k++) {
    const s = i / NL, t = k / NW * 2 - 1, [x, z] = point(s, t);
    const ragged = 1 + .12 * Math.sin(s * 23 + t * 3) * Math.abs(t);
    // Extrémités irrégulières : le bord de tête et de queue se décale de quelques centimètres.
    const ragEnd = i === 0 || i === NL ? .05 * (bump(k, 4) - .5) : 0;
    pos.push(x * ragged + ragEnd, .02 + .006 * (1 - t * t), z + (i === 0 ? -.03 : i === NL ? .03 : 0));
  }
  for (let i = 0; i < NL; i++) for (let k = 0; k < NW; k++) {
    const a = i * (NW + 1) + k, b = a + NW + 1;
    index.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const ribbonGeo = new THREE.BufferGeometry();
  ribbonGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  ribbonGeo.setIndex(index);
  ribbonGeo.computeVertexNormals();
  worldUv(ribbonGeo, 'cobble');
  const ribbon = mesh(group, ribbonGeo, cobble);
  origins.push(['ribbon', ribbonGeo, Float32Array.from(pos)]);

  // 2) Vrais pavés en volume : rangées décalées, petites rotations, affleurement de 1 à 2 cm.
  const rows = Math.max(1, Math.round(width / .065)), perRow = Math.max(1, Math.round(length / .13));
  const pavers = [], shades = ['#7d7a75', '#6b6862', '#8c8880', '#5f5c58', '#77736c'];
  for (let r = 0; r < rows && pavers.length < PAVER_MAX; r++) for (let c = 0; c < perRow && pavers.length < PAVER_MAX; c++) {
    const id = r * perRow + c, s = (c + (r % 2) * .5 + .5 * bump(id, 2) * .3) / perRow, t = (r + .5) / rows * 2 - 1;
    if (s < 0 || s > 1) continue;
    const [x, z] = point(s, t), jitter = .004 * bump(id, 5);
    pavers.push({ id, x: x + (bump(id, 7) - .5) * .01, z: z + jitter, y: .02 + .006 + .008 * bump(id, 9) + .01 * bump(id, 10),
      rot: (bump(id, 11) - .5) * .2, color: shades[Math.floor(bump(id, 12) * shades.length)] });
  }
  const paverGeo = new RoundedBoxGeometry(.13, .06, .1, 2, .014);
  const paverMat = photoMaterial(context, 'cobble', { roughness: .8, normal: 1.3 });
  const paverSet = instances(group, paverGeo, paverMat, pavers.length, (i, o) => {
    const q = pavers[i];
    o.position.set(q.x, q.y, q.z); o.rotation.set(0, q.rot, 0); o.scale.set(1, 1 + .15 * bump(q.id, 13), 1);
  }, pavers.map(q => q.color));
  // Matrices d'origine mémorisées : place() les décale sans cumuler.
  const paverBase = Float32Array.from(paverSet.instanceMatrix.array);
  origins.push(['pavers', paverSet, paverBase]);

  // 3) Neige entre les pavés et par plaques : ruban très mince, hauteur bruitée selon snow.
  const snowPos = [], snowIdx = [];
  for (let i = 0; i <= NL; i++) for (let k = 0; k <= NW; k++) {
    const s = i / NL, t = k / NW * 2 - 1, [x, z] = point(s, t);
    const patch = .5 + .5 * Math.sin(s * 17 + bump(k, i) * 2) * Math.sin(t * 5 + s * 9);
    const lift = p.snow * Math.max(0, patch - (1 - p.snow) * .6) / .4;
    snowPos.push(x, Math.min(.045, -.01 + .055 * lift * (.6 + .4 * bump(i, k))), z);
  }
  for (let i = 0; i < NL; i++) for (let k = 0; k < NW; k++) {
    const a = i * (NW + 1) + k, b = a + NW + 1;
    snowIdx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.Float32BufferAttribute(snowPos, 3));
  snowGeo.setIndex(snowIdx); snowGeo.computeVertexNormals(); worldUv(snowGeo, 'snow');
  mesh(group, snowGeo, snowMat);
  origins.push(['snow', snowGeo, Float32Array.from(snowPos)]);

  // 4) Deux bourrelets de neige le long des bords : profil bosselé, extrémités effilées.
  const ridge = (side) => {
    const pts = [], idx = [], NS = NL * 2, NP = 6;
    for (let i = 0; i <= NS; i++) {
      const s = i / NS, taper = Math.min(1, Math.sin(Math.PI * s) * 3), [ex, ez] = point(s, side);
      for (let k = 0; k <= NP; k++) {
        const u = k / NP, bulge = .85 + .25 * Math.sin(s * 19 + side) * Math.sin(u * 3);
        const h = (.1 + .07 * bump(i, side + 2)) * taper * Math.sqrt(Math.max(0, 1 - u * u)) * bulge;
        const outward = side * (.04 + .32 * u) * taper;
        pts.push(ex + outward * (1 + .0 * h), h - .03 * (1 - u), ez);
      }
    }
    for (let i = 0; i < NS; i++) for (let k = 0; k < NP; k++) {
      const a = i * (NP + 1) + k, b = a + NP + 1;
      // Le sens d'enroulement s'inverse avec le côté (miroir) : sinon les faces sont retournées.
      if (side < 0) idx.push(a, a + 1, b, a + 1, b + 1, b); else idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    geo.setIndex(idx); geo.computeVertexNormals(); worldUv(geo, 'snow');
    mesh(group, geo, snowMat);
    origins.push(['ridge', geo, Float32Array.from(pts)]);
  };
  ridge(-1); ridge(1);

  const sparkle = fxUpdater(group);

  // Scintillements sur quelques pavés et plaques de neige.
  const sparks = pavers.filter((_, i) => i % 37 === 0).map(q => [q.x, q.y + .03, q.z]);
  group.add(createParticles('glint', sparks, { color: 0xe6f0ff, boost: 1.9, size: .04 }));

  // Relief : décale les sommets des rubans et les instances depuis leurs valeurs d'origine.
  const place = (holder, surfaceAt) => {
    if (!surfaceAt) return;
    // Emprise dans le repère de l'élément, comme l'attend reliefSampler.
    const box = new THREE.Box3(), vertex = new THREE.Vector3();
    for (const [, geo, base] of origins) if (!geo.isInstancedMesh) {
      for (let i = 0; i < base.length; i += 3) box.expandByPoint(vertex.fromArray(base, i));
    }
    const heightAt = reliefSampler(holder, box, surfaceAt);
    for (const [, geo, base] of origins) {
      if (geo.isInstancedMesh) {
        const m = new THREE.Matrix4(), arr = geo.instanceMatrix.array;
        for (let i = 0; i < geo.count; i++) {
          m.fromArray(base, i * 16); const e = m.elements;
          e[13] += heightAt(e[12], e[14]);
          m.toArray(arr, i * 16);
        }
        geo.instanceMatrix.needsUpdate = true; geo.computeBoundingSphere();
        continue;
      }
      const arr = geo.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) arr[i + 1] = base[i + 1] + heightAt(arr[i], arr[i + 2]);
      geo.attributes.position.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
    }
  };

  return { object: group, place, animate(time) { sparkle(time); }, dispose: () => disposeTree(group) };
}
