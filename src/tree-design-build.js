// Construit une décoration (tree-design.js) sur le squelette d'un sapin : suspensions, guirlandes,
// ampoules et cimier. Les suspensions se rangent par (forme, finition) dans des maillages instanciés ;
// userData.items donne pour chaque instance le rang de la suspension (sélection dans l'éditeur).
import * as THREE from 'three';
import { branchPoint } from './conifer.js';
import { crownRadius } from './tree-models.js';
import { lightLevel } from './lighting.js';
import { blinkLevel } from './garland-wire.js';
import { bulbGeometry } from './garland-bulbs.js';
import { PAINTED_SHAPES, wrapAngle } from './tree-design.js';
import { ornamentGeometry, accentGeometry } from './tree-design-shapes.js';
import { garlandCurves } from './tree-garland-paths.js';
import { buildGarlandMatter } from './tree-garlands.js';
import * as painted from './tree-ornament-shapes.js';

const TAU = Math.PI * 2;

// Branche qui portera une suspension demandée en (t, angle) : la plus proche sur la couronne.
export function branchFor(skeleton, item, height) {
  let best = 0, score = Infinity;
  for (let i = 0; i < skeleton.length; i++) {
    const branch = skeleton[i], turn = Math.abs(wrapAngle(branch.angle - item.angle + Math.PI) - Math.PI);
    const d = ((branch.t - item.t) * height * 2) ** 2 + (turn * branch.length) ** 2 - (branch.length * .04) ** 2;
    if (d < score) { score = d; best = i; }
  }
  return best;
}

// Point d'accroche visé par un rayon (repère du sapin) : le bout de rameau le plus proche du rayon, en
// préférant ceux de devant. Renvoie { t, angle, reach, branch } ou null si le rayon passe à côté.
export function pickAnchor(skeleton, origin, direction, height) {
  const point = new THREE.Vector3(), rel = new THREE.Vector3();
  let best = null, score = Infinity;
  skeleton.forEach((branch, index) => {
    for (let reach = .45; reach <= 1.001; reach += .05) {
      branchPoint(branch, reach, point); rel.subVectors(point, origin);
      const depth = rel.dot(direction), off = Math.sqrt(Math.max(0, rel.lengthSq() - depth * depth));
      if (off > height * .045) continue;
      const value = off + depth * .2;
      if (value < score) { score = value; best = { t: branch.t, angle: wrapAngle(branch.angle), reach: Math.round(reach * 100) / 100, branch: index }; }
    }
  });
  return best;
}

export function createDesignLayer({ height, parent, lightsParent, haloMaterial, quality = 'medium' }) {
  const root = new THREE.Group(); root.name = 'tree-design'; parent.add(root);
  const lamps = new THREE.Group(); lamps.name = 'tree-design-lights'; lightsParent.add(lamps);
  const o = new THREE.Object3D(), color = new THREE.Color();
  let strings = [], key = null;

  function clear() {
    for (const group of [root, lamps]) {
      const geometries = new Set(), materials = new Set();
      group.traverse(node => {
        if (node === group) return;
        if (node.geometry) geometries.add(node.geometry);
        if (node.material) materials.add(node.material);
        if (node.isInstancedMesh) node.dispose();
      });
      geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
      group.clear();
    }
    strings = []; key = null;
  }

  function finishMaterial(finish, vertexColors) {
    const make = options => new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors, side: vertexColors ? THREE.DoubleSide : THREE.FrontSide, ...options });
    if (finish === 'satin') return make({ metalness: .35, roughness: .45, sheen: .6, sheenRoughness: .45 });
    if (finish === 'glass') return make({ metalness: .25, roughness: .05, clearcoat: 1, transparent: true, opacity: .68, envMapIntensity: 1.6 });
    if (finish === 'mirror') return make({ metalness: 1, roughness: .05, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.3 });
    if (finish === 'matte') return make({ metalness: 0, roughness: .84, sheen: .4, sheenRoughness: .7, sheenColor: 0xffffff });
    if (finish === 'glitter') {
      const material = make({ metalness: .72, roughness: .3, clearcoat: .6 });
      material.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGlitter;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlitter = position;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
          varying vec3 vGlitter;
          vec3 glitterHash(vec3 p) { return fract(sin(vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)))) * 43758.5453); }`)
          .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          normal = normalize(normal + (glitterHash(floor(vGlitter * 30.)) - .5) * 1.1);`);
      };
      material.customProgramCacheKey = () => 'design-glitter';
      return material;
    }
    return make({ metalness: .72, roughness: .17, clearcoat: 1, clearcoatRoughness: .08 });
  }

  function instanced(group, name, geometry, material, count) {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = name; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
    return mesh;
  }

  function buildOrnaments(design, skeleton) {
    const list = design.ornaments;
    if (!list.length) return;
    const groups = new Map();
    list.forEach((item, index) => {
      const id = `${item.shape}:${item.finish}`;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(index);
    });
    const metal = new THREE.MeshPhysicalMaterial({ color: 0xd4ae63, metalness: 1, roughness: .28, clearcoat: .35 });
    const caps = instanced(root, 'tree-design-caps', new THREE.CylinderGeometry(.17, .23, .2, 16), metal, list.length);
    const hooks = instanced(root, 'tree-design-hooks', new THREE.TorusGeometry(.14, .026, 5, 14), metal, list.length);
    const cords = instanced(root, 'tree-design-cords', new THREE.CylinderGeometry(1, 1, 1, 4), metal, list.length);
    hooks.castShadow = cords.castShadow = false;
    const places = list.map((item, index) => {
      const branch = skeleton[branchFor(skeleton, item, height)];
      const anchor = branchPoint(branch, item.reach);
      const size = height * .0185 * item.size, cord = height * (.005 + .006 * ((index * .618) % 1));
      const centre = anchor.clone(); centre.y = Math.max(size * 1.4, anchor.y - cord - size * 1.1);
      // Poussée hors des aiguilles : la boule reste devant son rameau.
      const out = Math.hypot(centre.x, centre.z) || 1, push = 1 + size * 1.15 / out;
      centre.x *= push; centre.z *= push;
      return { anchor, centre, size, yaw: Math.atan2(centre.x, centre.z) };
    });
    places.forEach(({ anchor, centre, size, yaw }, index) => {
      const top = centre.y + size;
      o.rotation.set(0, yaw, 0); o.scale.setScalar(size);
      o.position.set(centre.x, top, centre.z); o.updateMatrix(); caps.setMatrixAt(index, o.matrix);
      o.position.y += size * .18; o.updateMatrix(); hooks.setMatrixAt(index, o.matrix);
      const low = o.position.y + size * .14, high = Math.max(low + size * .1, anchor.y);
      o.position.set((centre.x + anchor.x) / 2, (low + high) / 2, (centre.z + anchor.z) / 2);
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(anchor.x - centre.x, high - low, anchor.z - centre.z).normalize());
      o.scale.set(height * .00025, Math.hypot(anchor.x - centre.x, high - low, anchor.z - centre.z), height * .00025);
      o.updateMatrix(); cords.setMatrixAt(index, o.matrix);
    });
    for (const [id, indices] of groups) {
      const [shape, finish] = id.split(':');
      const put = (mesh, tinted) => {
        indices.forEach((index, i) => {
          const { centre, size, yaw } = places[index];
          o.position.copy(centre); o.rotation.set(0, yaw, 0); o.scale.setScalar(size); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
          if (tinted) mesh.setColorAt(i, color.set(list[index].color));
        });
        mesh.userData.items = indices; mesh.computeBoundingSphere();
      };
      const body = instanced(root, `tree-design-ornaments:${id}`, ornamentGeometry(shape), finishMaterial(finish, PAINTED_SHAPES.has(shape)), indices.length);
      put(body, true);
      if (finish === 'glass') body.userData.noAO = true;
      const accent = accentGeometry(shape);
      if (accent) {
        const material = accent.matter === 'gold' ? metal.clone()
          : new THREE.MeshPhysicalMaterial({ color: 0xfbf6ea, roughness: .35, metalness: .15, clearcoat: 1 });
        put(instanced(root, `tree-design-accent:${id}`, accent.geometry, material, indices.length), false);
      }
    }
    caps.computeBoundingSphere(); hooks.computeBoundingSphere(); cords.computeBoundingSphere();
  }

  function buildLights(spec, curves) {
    const lengths = curves.map(curve => curve.getLength()), total = lengths.reduce((a, b) => a + b, 0);
    if (!total) return;
    // « density » : ampoules par mètre d'un sapin de 2,4 m.
    const count = Math.min(900, Math.max(2, Math.round(total * spec.density * 2.4 / height)));
    const places = [];
    curves.forEach((curve, k) => {
      const n = Math.max(1, Math.round(count * lengths[k] / total));
      for (let i = 0; i < n; i++) places.push(curve.getPointAt((i + .5) / n));
    });
    const scale = spec.bulbSize * height / 2.4 * .27;
    const bulbs = instanced(lamps, 'tree-design-bulbs', bulbGeometry(spec.bulb, scale), new THREE.MeshBasicMaterial({ color: 0xffffff }), places.length);
    const halos = instanced(lamps, 'tree-design-halos', new THREE.PlaneGeometry(1, 1), haloMaterial(height * .018 * spec.bulbSize, -height * .004), places.length);
    bulbs.castShadow = halos.castShadow = halos.receiveShadow = false; bulbs.userData.noAO = halos.userData.noAO = true;
    halos.renderOrder = 2; halos.frustumCulled = false;
    places.forEach((point, i) => {
      o.position.copy(point); o.position.x *= 1.015; o.position.z *= 1.015;
      o.rotation.set(0, Math.atan2(point.x, point.z), 0); o.scale.setScalar(1); o.updateMatrix();
      bulbs.setMatrixAt(i, o.matrix); halos.setMatrixAt(i, o.matrix);
    });
    bulbs.computeBoundingSphere();
    const wire = new THREE.MeshStandardMaterial({ color: 0x1c3522, roughness: .7 });
    curves.forEach((curve, k) => {
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.ceil(lengths[k] / height * 70) + 8, height * .00055, 4), wire);
      mesh.name = 'tree-design-cable'; lamps.add(mesh);
    });
    strings.push({ spec, bulbs, halos, count: places.length, palette: spec.bulbColors.map(hex => new THREE.Color(hex)) });
  }

  function buildTopper({ shape, color: hex }) {
    if (shape === 'none' || shape === 'star') return;
    const builders = { starburst: painted.starburstTopper, snowflake: painted.snowflakeTopper, spire: painted.spireTopper, bow: painted.bowTopper, angel: painted.angelTopper };
    const mesh = new THREE.Mesh(builders[shape](), new THREE.MeshPhysicalMaterial({ vertexColors: true, color: hex, metalness: shape === 'angel' ? 0 : .5,
      roughness: .3, clearcoat: .8, side: THREE.DoubleSide }));
    mesh.name = `tree-design-topper:${shape}`; mesh.castShadow = true;
    mesh.scale.setScalar(height * .045); mesh.position.y = height * .975; root.add(mesh);
  }

  return {
    root,
    clear,
    set(design, model, skeleton) {
      const next = JSON.stringify([design, model.id, model.seed, skeleton.length, model.profile]);
      if (next === key) return;
      clear(); key = next;
      buildOrnaments(design, skeleton);
      for (const spec of design.garlands) {
        const curves = garlandCurves(spec, model, height);
        if (!curves.length) continue;
        if (spec.type !== 'lights') {
          const group = new THREE.Group(); group.name = `tree-design-garland:${spec.type}`; root.add(group);
          // La matière passe un peu devant le fil lumineux, pour ne pas le confondre avec lui.
          buildGarlandMatter(group, spec, curves, height);
        }
        if (spec.lit || spec.type === 'lights') buildLights(spec, curves);
      }
      buildTopper(design.topper);
    },
    // Renvoie la couleur moyenne des ampoules et leur éclat moyen (lueur dans la pièce), ou null.
    animate(time, mode, strength, speedScale = 1) {
      if (!strings.length) return null;
      const mean = new THREE.Color(0, 0, 0);
      let sum = 0, total = 0;
      for (const { spec, bulbs, halos, count, palette } of strings) {
        for (let i = 0; i < count; i++) {
          const level = spec.blink === 'scene' ? lightLevel(time, mode, i) : blinkLevel(spec.blink, time, i, spec.speed * speedScale, spec.program);
          color.copy(palette[i % palette.length]).multiplyScalar(2.6 * level * strength);
          bulbs.setColorAt(i, color); halos.setColorAt(i, color); sum += level;
        }
        total += count;
        for (const c of palette) { mean.r += c.r * count / palette.length; mean.g += c.g * count / palette.length; mean.b += c.b * count / palette.length; }
        bulbs.instanceColor.needsUpdate = true; halos.instanceColor.needsUpdate = true;
      }
      return { color: mean.multiplyScalar(1 / total), level: sum / total };
    }
  };
}

// Rayon de la couronne à la hauteur t, pour les repères de l'éditeur.
export const crownAt = (model, t, height) => crownRadius(model, t) * height;
export { TAU };
