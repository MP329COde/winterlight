// Rivière d'hiver : l'eau suit son cours, contourne les rochers, passe sur les pierres affleurantes et
// tombe en cascade ; berges de neige, galets mouillés, neige et glace qui dérivent. Origine au sol.
import * as THREE from 'three';
import { createReflectiveSurface } from './reflective-surface.js';
import { WATER_LEVEL, createRiver, riverRows } from './river-flow.js';
import { buildFloats, buildRocks } from './water-kit.js';
import { bump, disposeTree, instances, material, mesh } from './props-kit.js';
import { photoMaterial, worldUv } from './pbr-assets.js';
import { drift, freshSnow } from './outdoor-kit.js';
import { createParticles, fxUpdater } from './motion-fx.js';
import { WATER_KEYS } from './water-look.js';

const LIVE = [...WATER_KEYS, 'color', 'reflection', 'ice'];

const ACROSS = 44, UNDER = .22;
const clamp01 = v => Math.max(0, Math.min(1, v));

// Nappe d'eau dans le plan XY (le miroir la couche) : (x, −z, hauteur), avec le courant par sommet.
export function waterGeometry(river) {
  const rows = riverRows(river), position = [], coord = [], flow = [], dir = [], info = [], stone = [], index = [];
  for (const s of rows) {
    const reach = river.half(s) + UNDER;
    for (let j = 0; j <= ACROSS; j++) {
      const t = (j / ACROSS * 2 - 1) * reach, at = river.place(s, t), f = river.flow(s, t);
      position.push(at.x, -at.z, f.y); coord.push(s, t); flow.push(f.u, f.v); dir.push(at.tx, at.tz);
      info.push(f.depth, f.foam, f.edge, f.fall); stone.push(f.stone);
    }
  }
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < ACROSS; j++) {
    const a = i * (ACROSS + 1) + j, b = a + ACROSS + 1;
    index.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, data, size] of [['position', position, 3], ['wlCoord', coord, 2], ['wlFlow', flow, 2], ['wlDir', dir, 2], ['wlInfo', info, 4], ['wlStone', stone, 1]]) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  }
  geometry.setIndex(index); geometry.computeVertexNormals();
  return geometry;
}

// Balaye un profil [écart depuis le bord de l'eau, hauteur] le long d'une berge (side : −1 ou +1).
function bank(river, side, profile) {
  const rows = riverRows(river), position = [], index = [], m = profile(rows[0]).length;
  rows.forEach((s, i) => {
    profile(s, i).forEach(([out, y]) => {
      const at = river.place(s, side * (river.half(s) + out));
      position.push(at.x, y, at.z);
    });
  });
  for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k + 1 < m; k++) {
    const a = i * m + k, b = a + m;
    // Faces tournées vers le ciel des deux côtés du cours.
    if (side > 0) index.push(a, a + 1, b, a + 1, b + 1, b);
    else index.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index); geometry.computeVertexNormals();
  return geometry;
}

function buildBanks(group, river, context) {
  const snow = freshSnow(context), wet = photoMaterial(context, 'render', { tint: '#3d4247', roughness: .28, normal: 1.6 });
  for (const side of [-1, 1]) {
    // Lèvre de pierre mouillée, qui plonge sous la surface.
    mesh(group, worldUv(bank(river, side, s => {
      const y = river.level(s), j = .03 * Math.sin(s * 9 + side) * Math.sin(s * 4.3);
      return [[-.09 + j, y - .09], [-.015 + j, y + .012], [.06 + j, y + .055], [.14, y + .02]];
    }), 'render'), wet);
    // Neige : bourrelet en surplomb, puis talus qui redescend jusqu'au sol.
    mesh(group, worldUv(bank(river, side, s => {
      const y = river.level(s), foot = river.shore(s, side), rise = Math.max(.04, y - foot);
      const lump = .045 * Math.sin(s * 3.1 + side * 2) + .025 * Math.sin(s * 8.3 + side), outer = .3 + Math.min(3, rise) * .8;
      const over = .035 * Math.sin(s * 5.7 + side * 4);
      return [[.07, y + .035], [.02 + over, y + .07], [.07 + over, y + .115 + lump * .4], [.22, y + .16 + lump],
        [.48, y + .12 + lump * .8], [.48 + outer * .55, foot + rise * .6 + .05], [.62 + outer, foot - .012]];
    }), 'snow'), snow);
  }
  // La source et la sortie disparaissent sous une congère.
  for (const s of [0, river.length]) {
    const at = river.place(s, 0), r = river.half(s) + .55;
    const foot = Math.min(river.shore(s, -1), river.shore(s, 1));
    drift(group, snow, r, r, river.level(s) - foot + .2, at.x, at.z, s + 3).position.y = foot;
  }
}

// Rochers du lit, puis galets semés au fil des deux berges.
export function rockSpots(river) {
  const seed = river.params.seed, spots = river.rocks.filter(rock => !rock.submerged).map((rock, i) => {
    const at = river.place(rock.s, rock.t), level = river.level(rock.s), tall = .7 + .65 * bump(i, seed);
    return { x: at.x, y: level - rock.r * .06, z: at.z, sx: rock.r * 1.02, sy: rock.r * tall, sz: rock.r * 1.02,
      turn: bump(i, seed + 1) * 6.28, level, snow: rock.r > .11 && bump(i, seed + 2) > .2, variant: rock.seed };
  });
  for (const side of [-1, 1]) for (let s = .25, n = 0; s < river.length - .25 && n < 260; n++) {
    const k = n * 2 + (side > 0 ? 1 : 0), size = .045 + .17 * bump(k, seed + 4) ** 2.5;
    s += .14 + bump(k, seed + 5) * .55;
    if (s >= river.length - .2 || river.drop && s > river.lip - .1 && s < river.lip + river.run) continue;
    const at = river.place(s, side * (river.half(s) - .03 + (bump(k, seed + 6) - .6) * .14)), level = river.level(s);
    spots.push({ x: at.x, y: level - size * .1, z: at.z, sx: size * (1 + .4 * bump(k, 7)), sy: size * .75, sz: size,
      turn: bump(k, 8) * 6.28, level, snow: size > .07 && bump(k, 9) > .55, variant: k });
  }
  if (river.drop) spots.push(...cliffSpots(river));
  return spots;
}

// Falaise de la chute : des blocs empilés portent la lèvre de chaque côté, d'autres ferment le fond
// derrière la nappe.
function cliffSpots(river) {
  const spots = [], { drop, lip, run, params: { seed } } = river;
  const rows = Math.ceil(drop / .26) + 1, half = river.half(lip), floor = river.level(lip + run + .1) - WATER_LEVEL;
  let n = 0;
  const add = (s, t, y, r, snow) => {
    const at = river.place(s, t);
    spots.push({ x: at.x, y: floor + y, z: at.z, sx: r * (1.05 + .3 * bump(n, seed + 61)), sy: r * (.9 + .4 * bump(n, seed + 62)), sz: r,
      turn: bump(n, seed + 63) * 6.28, level: river.level(lip + run + .1), snow, variant: n++ });
  };
  for (let row = 0; row < rows; row++) {
    const u = row / Math.max(1, rows - 1), y = u * drop - .08, top = row === rows - 1;
    for (const side of [-1, 1]) for (let k = 0; k < 3; k++) {
      // La paroi recule en montant : le pied avance dans le bassin, le haut tient la lèvre.
      add(lip + run * (1 - u) * .7 - k * .12 + .1, side * (half - .02 + k * .27 + .05 * bump(n, seed)), y - k * .06, .25 + .08 * bump(n, seed + 1), top || k > 0 && bump(n, seed + 2) > .5);
    }
    if (row < rows - 1) for (let k = 0; k < Math.ceil(half * 2 / .42); k++) {
      add(lip - .2 + .08 * bump(n, seed + 3), -half + .2 + k * .42, y, .24, false);
    }
  }
  return spots;
}

// Morceaux emportés par le courant, écartés des rochers.
export function floatAt(river, i, time) {
  const seed = river.params.seed, speed = river.params.speed * (.55 + .45 * bump(i, seed + 11));
  const s = ((bump(i, seed + 12) * river.length + time * speed) % river.length + river.length) % river.length;
  const t = river.around(s, (bump(i, seed + 13) * 2 - 1) * river.half(s) * .82 + .1 * Math.sin(time * .6 + i));
  const at = river.place(s, t), f = river.flow(s, t);
  const fade = clamp01(Math.min(s - .5, river.length - .5 - s) / .7) * (1 - f.fall);
  return { x: at.x, y: f.y, z: at.z, size: (.025 + .1 * bump(i, seed + 14) ** 2) * fade,
    turn: i + time * (bump(i, seed + 15) - .5) * .5 };
}

// Embruns au pied de la chute : des gouttes lancées qui retombent.
function buildSpray(river) {
  const group = new THREE.Group();
  if (!river.drop) return { object: group, animate() {}, dispose() {} };
  const count = Math.round(70 + river.drop * 90), geometry = new THREE.IcosahedronGeometry(1, 0);
  const water = new THREE.MeshStandardMaterial({ color: 0xdfeeff, roughness: .2, emissive: 0x25364a, transparent: true, opacity: .75, depthWrite: false });
  const drops = new THREE.InstancedMesh(geometry, water, count), dummy = new THREE.Object3D();
  drops.frustumCulled = false; drops.name = 'river-spray';
  group.add(drops);
  const foot = river.lip + river.run, base = river.level(foot + .05);
  const animate = time => {
    for (let i = 0; i < count; i++) {
      const up = .35 + 1.3 * bump(i, 21) * Math.min(1.2, .5 + river.drop), life = up / 4.9, age = ((time + bump(i, 22) * 7) % life + life) % life;
      const at = river.place(foot - .06 + age * (.15 + .9 * bump(i, 23)), (bump(i, 24) * 2 - 1) * river.half(foot) * .85);
      dummy.position.set(at.x, base + up * age - 4.9 * age * age, at.z);
      dummy.scale.setScalar(.009 + .016 * bump(i, 25));
      dummy.updateMatrix(); drops.setMatrixAt(i, dummy.matrix);
    }
    drops.instanceMatrix.needsUpdate = true;
  };
  animate(0);
  // Brume au pied de la chute et stalactites accrochées aux deux joues de la lèvre.
  const mist = Array.from({ length: 9 }, (_, i) => {
    const at = river.place(foot + bump(i, 31) * .5, (bump(i, 32) * 2 - 1) * river.half(foot) * .8);
    return [at.x, base + .06 + bump(i, 33) * river.drop * .35, at.z];
  });
  group.add(createParticles('halo', mist, { color: 0x9fb4cc, size: .5 + river.drop * .5, opacity: .06, additive: false }));
  const ice = material('#cfe6ff', { roughness: .08, metalness: .1, transparent: true, opacity: .72 });
  instances(group, new THREE.ConeGeometry(1, 1, 7).rotateX(Math.PI).translate(0, -.5, 0), ice, 40, (i, o) => {
    const side = i % 2 ? 1 : -1, at = river.place(river.lip + .05 + bump(i, 41) * .14, side * (river.half(river.lip) - .06 - bump(i, 42) * .32));
    o.position.set(at.x, river.level(river.lip - .1) + .015 - bump(i, 43) * .05, at.z);
    o.scale.set(.012 + .02 * bump(i, 44), .08 + river.drop * .45 * bump(i, 45) ** 2, .012 + .02 * bump(i, 44));
  });
  const update = fxUpdater(group);
  return { object: group, animate(time) { animate(time); update(time); }, dispose() { drops.dispose(); disposeTree(group); } };
}

// Relevé du sol sous le cours, dans le repère de l'élément : axe et pied des deux berges.
export function surveyRelief(river, holder, surfaceAt) {
  holder.updateWorldMatrix(true, false);
  const origin = new THREE.Vector3().setFromMatrixPosition(holder.matrixWorld);
  const scale = holder.getWorldScale(new THREE.Vector3()).y || 1, point = new THREE.Vector3();
  const count = Math.max(3, Math.min(120, Math.ceil(river.length / .5) + 1));
  const relief = { center: [], left: [], right: [] };
  for (let i = 0; i < count; i++) {
    const s = i / (count - 1) * river.length;
    for (const [key, side] of [['center', 0], ['left', -1], ['right', 1]]) {
      const at = river.place(s, side * (river.half(s) + .7));
      point.set(at.x, 0, at.z).applyMatrix4(holder.matrixWorld);
      const y = surfaceAt(point.x, point.z, origin.y + 1.5);
      relief[key].push(y === null || y === undefined ? 0 : Math.round((y - origin.y) / scale * 100) / 100);
    }
  }
  const flat = Object.values(relief).every(list => list.every(y => Math.abs(y) < .03));
  return flat ? null : relief;
}

export function buildRiver(spec, context = {}) {
  let p = spec.params;
  const group = new THREE.Group(), flat = createRiver(p);
  let water = null, parts = [], current = 'null';
  const release = () => {
    for (const part of parts) { part.object.removeFromParent(); part.dispose(); }
    parts = []; water = null;
  };
  const build = river => {
    release();
    // Le miroir reste à la hauteur de la sortie ; la nappe monte par son maillage.
    const base = river.level(river.length) - WATER_LEVEL, geometry = waterGeometry(river);
    geometry.translate(0, 0, -base);
    const surface = createReflectiveSurface(geometry, { kind: 'river', color: p.color, reflection: p.reflection, shoreIce: p.ice, seed: p.seed % 7, ripple: p.ripple, look: p });
    surface.mesh.rotation.x = -Math.PI / 2; surface.mesh.position.y = base;
    surface.mesh.receiveShadow = true; surface.mesh.name = 'river-water';
    const shore = new THREE.Group();
    if (p.banks) buildBanks(shore, river, context);
    water = surface;
    parts = [{ object: surface.mesh, dispose() { surface.dispose(); geometry.dispose(); } },
      { object: shore, dispose: () => disposeTree(shore) },
      buildRocks(context, rockSpots(river), { snow: p.snow }),
      buildFloats(context, Math.round(p.floats * river.length * 2.2), (i, time) => floatAt(river, i, time)),
      buildSpray(river)];
    group.add(...parts.map(part => part.object));
  };
  build(flat);
  let last = 0;
  const animate = time => { last = time; water.animate(time); for (const part of parts) part.animate?.(time); };
  return {
    object: group, animate,
    tunable: LIVE,
    tune(params) {
      p = { ...p, ...params };
      water.tune({ ...Object.fromEntries(LIVE.map(key => [key, p[key]])), ice: undefined, shoreIce: p.ice });
    },
    // Sur un terrain sculpté, le cours est refait d'après le relief (seulement quand il a changé).
    place(holder, surfaceAt) {
      const relief = surveyRelief(flat, holder, surfaceAt), key = JSON.stringify(relief);
      if (key === current) return;
      current = key;
      build(relief ? createRiver(p, relief) : flat);
      animate(last);
    },
    dispose: release
  };
}
