import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm } from './textures.js';

// Blocs erratiques : granit arrondi par l'érosion, quelques faces de diaclase adoucies,
// base aplatie (le bloc est à demi enfoui) et une calotte de neige épaisse et lisse.
// Les sommets sont fusionnés avant déformation : normales lissées, sans facettes.

const PERIOD = [256, 256];
// Bruit 3D approché par trois plans croisés (pas de couture sur la sphère).
function noise3(x, y, z, octaves, seed) {
  return (fbm(x + 37, y + 11, PERIOD, octaves, seed) + fbm(y + 5, z + 71, PERIOD, octaves, seed + 3)
    + fbm(z + 19, x + 43, PERIOD, octaves, seed + 7)) / 3;
}

// Faces de diaclase : plans qui aplatissent doucement le bloc (granit fracturé puis émoussé).
const JOINTS = [[.82, .35, .45, .78], [-.6, .25, .75, .8], [.1, .9, -.4, .62], [-.45, .3, -.85, .84], [.7, -.1, -.7, .86]]
  .map(([x, y, z, d]) => ({ normal: new THREE.Vector3(x, y, z).normalize(), d }));
// Variantes : chaque graine tourne le réseau de diaclases et en déplace les plans, pour que
// les blocs d'une même scène n'aient plus tous la même silhouette.
function jointsFor(seed) {
  if (seed === 21) return JOINTS;
  const spin = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(seed) * .5, seed * 2.4, Math.cos(seed * 1.7) * .4));
  return JOINTS.map(({ normal, d }, i) => ({ normal: normal.clone().applyQuaternion(spin), d: d - .1 + .14 * Math.abs(Math.sin(seed * 3.1 + i)) }));
}

export function createBoulderGeometry({ detail = 14, seed = 21 } = {}) {
  const joints = jointsFor(seed);
  let geometry = new THREE.IcosahedronGeometry(1, detail);
  geometry.deleteAttribute('normal'); geometry.deleteAttribute('uv');
  geometry = mergeVertices(geometry);
  const p = geometry.attributes.position, v = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.fromBufferAttribute(p, i).normalize();
    // Masse arrondie, bosses douces puis grain fin.
    const n = noise3(d.x * 1.4, d.y * 1.4, d.z * 1.4, 3, seed) - .5;
    const mid = noise3(d.x * 3.2, d.y * 3.2, d.z * 3.2, 2, seed + 17) - .5;
    const fine = noise3(d.x * 7, d.y * 7, d.z * 7, 2, seed + 30) - .5;
    // Fissures : sillons étroits (bruit « ridged ») qui cassent la surface de galet poli.
    const crack = Math.pow(1 - Math.min(1, Math.abs(noise3(d.x * 2.6, d.y * 2.6, d.z * 2.6, 2, seed + 50) - .5) * 9), 3);
    v.copy(d).multiplyScalar(1 + n * .55 + mid * .12 + fine * .07 - crack * .035);
    for (const { normal, d: distance } of joints) {
      const over = v.dot(normal) - distance;
      // Aplatissement net : faces de diaclase franches, arêtes émoussées sur quelques centimètres.
      if (over > 0) v.addScaledVector(normal, -over * .95 * (1 - Math.exp(-over * 14)));
    }
    v.y *= .8;
    if (v.y < -.28) v.y = -.28 + (v.y + .28) * .25;   // assise aplatie, cachée sous la neige
    p.setXYZ(i, v.x, v.y, v.z);
  }
  // Projection plane inclinée : aucune couture de texture sur un bloc de petite taille.
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = p.getX(i) * .9 + p.getZ(i) * .55;
    uv[i * 2 + 1] = p.getY(i) * 1.1 + p.getZ(i) * .35;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return geometry;
}

// Voisins de chaque sommet d'une géométrie indexée (lissage laplacien).
function neighbours(geometry) {
  const index = geometry.index.array, list = Array.from({ length: geometry.attributes.position.count }, () => new Set());
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]];
    list[a].add(b).add(c); list[b].add(a).add(c); list[c].add(a).add(b);
  }
  return list.map(set => [...set]);
}

// Calotte de neige : épaisse sur le dessus, amincie vers les flancs, lissée comme un coussin.
// Hors de la calotte, les sommets rentrent dans la roche : le bord se fond dans le bloc.
export function createSnowCapGeometry(boulder, { thickness = .2 } = {}) {
  const geometry = boulder.clone();
  const p = geometry.attributes.position, normal = geometry.attributes.normal;
  const weight = new Float32Array(p.count), v = new THREE.Vector3(), n = new THREE.Vector3();
  // La calotte commence à mi-hauteur de la partie émergée (sol vers y = .1), quelle que soit
  // la hauteur du bloc : un bloc bas n'est plus noyé sous un monticule.
  let top = -Infinity;
  for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
  const capFrom = .1 + (top - .1) * .42, capTo = .1 + (top - .1) * .7;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); n.fromBufferAttribute(normal, i);
    const drift = noise3(v.x * 2.2, v.y * 2.2, v.z * 2.2, 2, 61) - .5;
    // Seul le dessus est coiffé : les flancs raides gardent la roche apparente.
    // Et seulement la partie haute du bloc : au moins un tiers de roche reste visible
    // au-dessus du manteau (le sol est vers y = .1, le sommet vers y = .7).
    const w = THREE.MathUtils.smoothstep(n.y + drift * .35, .6, .92) * THREE.MathUtils.smoothstep(v.y + drift * .1, capFrom, capTo);
    weight[i] = w;
    // Passages progressifs entre calotte, bourrelet et partie rentrée dans la roche : une bascule d'un
    // sommet à l'autre découpait le bord de la neige en dents de scie.
    // Bourrelet au pied : la neige soufflée s'adosse au bloc (le sol est vers y = .1) puis rejoint le
    // manteau ; surtout sous le vent (côté +x), il n'entoure pas tout le bloc.
    const lee = THREE.MathUtils.smoothstep(n.x * .6 + drift, -.25, .25);
    const skirt = (1 - THREE.MathUtils.smoothstep(v.y, .03, .2)) * (1 - Math.abs(n.y)) * (.35 + .65 * lee);
    const out = Math.max(0, .16 - v.y) * .26 * skirt + .015, rest = v.clone().multiplyScalar(.9);
    rest.lerp(v.clone().add(new THREE.Vector3(n.x * out, 0, n.z * out)), THREE.MathUtils.smoothstep(skirt, 0, .3));
    v.addScaledVector(n, .012).y += thickness * w * (1 + drift * .5);
    v.lerp(rest, 1 - THREE.MathUtils.smoothstep(w, 0, .22));
    p.setXYZ(i, v.x, v.y, v.z);
  }
  // Lissage limité à la calotte : la neige arrondit les aspérités de la roche.
  const adjacent = neighbours(geometry), next = new Float32Array(p.array.length);
  for (let pass = 0; pass < 4; pass++) {
    next.set(p.array);
    for (let i = 0; i < p.count; i++) {
      if (weight[i] < .2) continue;
      let x = 0, y = 0, z = 0;
      for (const j of adjacent[i]) { x += p.getX(j); y += p.getY(j); z += p.getZ(j); }
      const k = adjacent[i].length, s = .6 * weight[i];
      next[i * 3] += (x / k - p.getX(i)) * s; next[i * 3 + 1] += (y / k - p.getY(i)) * s; next[i * 3 + 2] += (z / k - p.getZ(i)) * s;
    }
    p.array.set(next);
  }
  p.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

// Emplacements des blocs [x, z, taille] (scène forêt/nuit). Paramètres du modèle de rochers :
// density (facteur du nombre de blocs, 1 = les 9 d'origine), layout ('auto' = disposition
// d'origine, 'clustered' = regroupés en amas, 'scattered' = éparpillés). Les valeurs neutres
// rendent exactement la liste d'origine. Déterministe : les blocs ajoutés sont toujours les mêmes.
export const BOULDER_SPOTS = [[-1.6, -4.5, .45], [2.2, -7.5, .35], [-3.8, -10, .7], [4.6, -3.2, .3], [.8, -12, .55],
  [-6.5, -6, .6], [6.5, -12.5, .8], [-1, -15, .5], [3.3, -1.5, .22]];
export const MAX_BOULDERS = BOULDER_SPOTS.length * 3;
const CLUSTERS = [[-3.2, -7], [3.6, -9.5], [.2, -13.5]];
const unit = n => { const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };

export function boulderSpots({ density = 1, layout = 'auto' } = {}) {
  const total = Math.max(0, Math.min(MAX_BOULDERS, Math.round(BOULDER_SPOTS.length * density)));
  const spots = BOULDER_SPOTS.slice(0, total);
  for (let i = spots.length; i < total; i++) {
    spots.push([(unit(i) * 2 - 1) * 8, -2 - unit(i + 40) * 14, .2 + unit(i + 80) * .45]);
  }
  if (layout === 'clustered') {
    return spots.map(([x, z, s], i) => {
      const [cx, cz] = CLUSTERS[i % CLUSTERS.length];
      return [cx + (x - cx) * .3 + (unit(i + 120) - .5) * 1.2, cz + (z - cz) * .3 + (unit(i + 160) - .5) * 1.2, s];
    });
  }
  if (layout === 'scattered') {
    return spots.map(([x, z, s], i) => [
      Math.max(-11, Math.min(11, x * 1.7 + (unit(i + 200) - .5) * 3)),
      Math.max(-19, Math.min(-1.2, -1.2 + (z + 1.2) * 1.25 + (unit(i + 240) - .5) * 2)), s]);
  }
  return spots;
}
