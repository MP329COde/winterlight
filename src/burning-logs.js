import * as THREE from 'three';
import { applyEmberGlow } from './ember-glow.js';

function barkRadius(y, angle, seed) {
  const taper = .15 - y*.023;
  const ridges = 1 + .07*Math.sin(angle*7 + seed) + .035*Math.sin(angle*13 - y*6 + seed);
  return taper*ridges;
}

function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

// Bûche : écorce brun-noir carbonisée (plus noire au centre, là où les flammes lèchent),
// extrémités sciées en bois clair avec cernes et bord charbonneux. L'attribut emberHeat
// (0–1) dit où les craquelures luisent : dessous (sur les braises), face arrière (vers les
// flammes) et milieu de la bûche ; dessus et extrémités restent presque éteints.
// Repère de la bûche : axe y = longueur ; la bûche est couchée (rotation z de 90°), donc
// x local < 0 = dessous et z local < 0 = arrière (vers le fond du foyer).
function logGeometry(seed, burning) {
  const geometry = new THREE.CylinderGeometry(.13, .17, 1.7, 24, 16);
  const positions = geometry.attributes.position;
  const normals = geometry.attributes.normal;
  const colors = new Float32Array(positions.count*3);
  const heat = new Float32Array(positions.count);
  const color = new THREE.Color();
  for (let i=0; i<positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const angle = Math.atan2(x, z), radius = Math.hypot(x, z);
    const end = Math.abs(normals.getY(i)) > .5;
    if (radius > 0) {
      const target = barkRadius(y, angle, seed);
      positions.setXYZ(i, x/radius*target, y, z/radius*target);
    }
    const middle = Math.max(0, 1 - Math.abs(y) / .85);
    const variation = .5 + .5*Math.sin(angle*11 + y*9 + seed)*Math.sin(y*17 + seed);
    if (end) {
      // Bois scié : cernes concentriques, cœur plus foncé, bord carbonisé.
      const r = radius / .16, rings = .5 + .5 * Math.sin(r * 38 + seed);
      const charRim = burning ? Math.min(1, Math.max(0, (r - .7) / .3)) : 0;
      color.setRGB(.5, .34, .2).multiplyScalar(.72 + .2 * rings - .25 * Math.max(0, .25 - r) * 4);
      color.lerp(new THREE.Color(.05, .035, .03), charRim * .9);
      heat[i] = burning ? charRim * .35 : 0;
    } else if (burning) {
      // Charbon de bois : brun très sombre à noir, gris de cendre sur les arêtes du dessus.
      const top = Math.max(0, x / (radius || 1)), under = Math.max(0, -x / (radius || 1)), back = Math.max(0, -z / (radius || 1));
      const char = Math.min(1, .55 + .45 * middle);
      color.setRGB(.12, .085, .06).lerp(new THREE.Color(.022, .018, .016), char);
      color.lerp(new THREE.Color(.16, .155, .15), top * middle * .25 * variation);
      heat[i] = Math.min(1, (.25 + .75 * Math.pow(middle, .7)) * (.35 + .45 * under + .35 * back) * (.75 + .5 * hash(i + seed * 31)));
    } else {
      // Bûche de réserve : écorce brune intacte.
      color.setRGB(.42, .3, .2).multiplyScalar(.75 + variation * .3);
      heat[i] = 0;
    }
    colors[i*3] = color.r; colors[i*3+1] = color.g; colors[i*3+2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('emberHeat', new THREE.BufferAttribute(heat, 1));
  geometry.computeVertexNormals();
  return geometry;
}

export function createBurningLogs(textures, { count = 3, burning = true } = {}) {
  const root = new THREE.Group();
  // Relief de l'écorce (normales) conservé ; la teinte vient des couleurs de sommet.
  const barkSet = textures ? textures.pbr('bark', { tone: [.5, .5, .5], seed: 61 }, [1, 2]) : {};
  // Bûche qui brûle : charbon de bois en diffusion pure (Lambert). Sous la lumière toute proche du
  // feu, le reflet de Fresnel d'un matériau standard (≈ 4 %) la grisait comme de la cendre.
  const bark = burning
    ? new THREE.MeshLambertMaterial({ map: barkSet.map ?? null, normalMap: barkSet.normalMap ?? null, vertexColors: true, color: 0x9a9a9a })
    : new THREE.MeshStandardMaterial({ ...barkSet, vertexColors: true, roughness: 1 });
  // Les bûches qui brûlent portent elles-mêmes leurs craquelures incandescentes.
  if (burning) {
    bark.emissive.setHex(0xff5a10);
    bark.emissiveIntensity = 0;
    applyEmberGlow(bark, { scale: 26, crackWidth: .66, gain: .4, heatAttribute: true });
  }
  for (let i=0; i<count; i++) {
    const log = new THREE.Group();
    const barkMesh = new THREE.Mesh(logGeometry(i*1.7, burning), bark);
    barkMesh.castShadow = true; barkMesh.receiveShadow = true;
    log.add(barkMesh);
    log.rotation.z = Math.PI/2 + (i-1)*.13;
    log.position.set((i-1)*.17, .42+i*.12, -2.2+i*.13);
    root.add(log);
  }
  let model;
  function setModel(id) {
    if (model === id) return;
    root.visible = id !== 'none';
    root.children.forEach((log, i) => {
      log.rotation.set(0, id === 'crossed' ? (i % 2 ? -.52 : .52) : 0, Math.PI/2 + (i-1)*.13);
      log.scale.setScalar(1);
      if (id === 'kindling') log.scale.set(.5,.75,.48);
      log.position.y = id === 'kindling' ? .34 + i*.075 : .42 + i*.12;
    });
    model = id;
  }
  // `glow` : matériau dont l'émission suit l'intensité du feu (piloté par le moteur).
  return { root, glow: burning ? bark : null, setModel };
}
