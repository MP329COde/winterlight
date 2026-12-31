// Eau du terrain sculpté : une surface réfléchissante par étendue, découpée sur la grille du sol ; le
// relief qui dépasse la cache, ce qui dessine la rive. Reconstruite seulement quand l'eau change.
import * as THREE from 'three';
import { cellAt, cellPoint, GRID_SIDE } from './ground.js';
import { MIRRORS, WATER_FIELDS, WATER_LIMIT, waterBody } from './pond.js';
import { buildFloats, buildRocks } from './water-kit.js';
import { createReflectiveSurface } from './reflective-surface.js';
import { applyWaterPreset, WATER_DEFAULTS } from './water-look.js';

export const WATER_NAME = 'ground-water';

// Carrés de grille touchant au moins une case mouillée ; wlEdge grandit avec la profondeur.
function surfaceGeometry(body, heightOf) {
  const positions = [], edge = [], index = [], ids = new Map(), quads = new Set();
  for (const cell of body.cells) for (const corner of [cell, cell - 1, cell - GRID_SIDE, cell - GRID_SIDE - 1]) if (corner >= 0) quads.add(corner);
  const vertex = cell => {
    if (!ids.has(cell)) {
      const [x, z] = cellPoint(cell);
      ids.set(cell, ids.size);
      positions.push(x, -z, 0);
      edge.push(Math.max(-.2, (body.level - heightOf(cell)) * 3));
    }
    return ids.get(cell);
  };
  for (const a of quads) {
    const b = a + 1, c = a + GRID_SIDE, d = c + 1;
    const [p, q, r, s] = [vertex(a), vertex(b), vertex(c), vertex(d)];
    index.push(p, r, q, q, r, s);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, i) => i % 3 === 2 ? 1 : 0), 3));
  geometry.setAttribute('wlEdge', new THREE.Float32BufferAttribute(edge, 1));
  geometry.computeBoundingSphere(); geometry.computeBoundingBox();
  return geometry;
}

const chance = (i, k) => Math.abs((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1);
const DEFAULTS = Object.fromEntries(Object.entries(WATER_FIELDS).map(([key, [value]]) => [key, value]));

// Réglages d'une eau : départ, puis allure choisie, puis retouches. Immobile : ni vagues ni ronds.
export function waterLook({ ice, look, set }) {
  const merged = applyWaterPreset({ ...WATER_DEFAULTS, ...DEFAULTS, color: '#17374a', moving: true }, look);
  Object.assign(merged, set);
  if (!merged.moving) Object.assign(merged, { waveSpeed: 0, drops: 0 });
  // Sur la glace, la neige est posée en plaques ; sur l'eau, elle flotte en paquets.
  if (ice && set?.snow === undefined) merged.snow = .25;
  return merged;
}

const tuned = (look, ice) => ({ ...Object.fromEntries(Object.keys(WATER_DEFAULTS).map(key => [key, look[key]])),
  color: look.color, reflection: look.reflection, shoreIce: ice ? 0 : look.shoreIce, dust: ice ? look.snow : 0 });

// Paquets de neige qui dérivent sur les cases assez profondes.
function floes(context, body, look, heightOf) {
  const deep = [...body.cells].filter(cell => body.level - heightOf(cell) > .12);
  const count = deep.length ? Math.min(140, Math.round(look.snow * body.cells.size / 16 * 1.5)) : 0;
  return buildFloats(context, count, (i, time) => {
    const [x, z] = cellPoint(deep[Math.floor(chance(i, 3) * deep.length)]), t = look.moving ? time * look.waveSpeed : 0;
    return { x: x + .15 * Math.sin(t * .2 + i), y: body.level, z: z + .12 * Math.cos(t * .17 + i * 2),
      size: .04 + .14 * chance(i, 5) ** 2, turn: i + t * .02 * (chance(i, 7) - .5) };
  });
}

// Blocs de pierre le long de la rive : sur les cases peu profondes, répartis sur tout le tour.
function boulders(context, body, count, heightOf) {
  const shore = [...body.cells].filter(cell => body.level - heightOf(cell) < .22).sort((a, b) => a - b);
  const total = shore.length ? Math.min(count, shore.length) : 0;
  return buildRocks(context, Array.from({ length: total }, (_, i) => {
    const [x, z] = cellPoint(shore[Math.floor((i + chance(i, 11) * .8) / total * shore.length)]), r = .14 + .36 * chance(i, 13) ** 2;
    return { x, y: body.level - r * .12, z, sx: r, sy: r * (.6 + .6 * chance(i, 15)), sz: r * (.8 + .3 * chance(i, 17)),
      turn: chance(i, 19) * 6.28, level: body.level, snow: chance(i, 23) > .25, variant: i };
  }));
}

export function createGroundWater(context = {}) {
  const object = new THREE.Group(); object.name = WATER_NAME;
  let surfaces = [], signature = '';
  const clear = () => {
    for (const { surface, geometry, floats, rocks } of surfaces) {
      object.remove(surface.mesh, floats.object, rocks.object); surface.dispose(); geometry.dispose(); floats.dispose(); rocks.dispose();
    }
    surfaces = []; signature = '';
  };
  return {
    object,
    // Étendues réellement visibles : { index (rang de l'eau versée), level, cells, ice, look }.
    bodies(water, heightOf, open) {
      const found = [];
      water.forEach((item, index) => {
        const seed = cellAt(item.x, item.z);
        if (found.some(body => body.cells.has(seed))) return;
        const body = found.length < WATER_LIMIT && waterBody(heightOf, GRID_SIDE, seed, item.level, open);
        if (body) found.push({ ...body, index, ice: item.ice, look: item.look, set: item.set });
      });
      return found;
    },
    rebuild(water, heightOf, open) {
      const bodies = this.bodies(water, heightOf, open);
      const next = bodies.map(body => {
        let sum = 0;
        for (const cell of body.cells) sum = (sum + cell * 31 + Math.round(heightOf(cell) * 100)) % 1000000007;
        return `${body.level.toFixed(3)}/${body.ice}/${body.look}/${JSON.stringify(body.set)}/${body.cells.size}/${sum}`;
      }).join('|');
      if (next === signature) return;
      clear(); signature = next;
      // Les plus grandes eaux rendent le reflet ; les autres relisent celui de la hauteur la plus proche.
      const mirrors = [], followers = [], reader = new Map();
      for (const body of [...bodies].sort((a, b) => b.cells.size - a.cells.size)) {
        const near = [...mirrors].sort((a, b) => Math.abs(a.level - body.level) - Math.abs(b.level - body.level))[0];
        if (!near || (mirrors.length < MIRRORS && Math.abs(near.level - body.level) > .25)) mirrors.push(body);
        else reader.set(body, near);
      }
      const made = new Map();
      for (const body of [...mirrors, ...reader.keys()]) {
        const geometry = surfaceGeometry(body, heightOf), look = waterLook(body);
        const surface = createReflectiveSurface(geometry, { kind: body.ice ? 'ice' : 'water', color: look.color, reflection: look.reflection,
          ripple: look.ripple, dust: body.ice ? look.snow : 0, shore: 'mesh', resolution: 512, shoreIce: body.ice ? 0 : look.shoreIce, look,
          from: made.get(reader.get(body)) ?? null, hidden: () => followers });
        surface.mesh.rotation.x = -Math.PI / 2; surface.mesh.position.y = body.level; surface.mesh.receiveShadow = true;
        surface.mesh.name = WATER_NAME;
        // Rendu même hors champ : d'autres eaux peuvent relire son image.
        if (reader.has(body)) followers.push(surface.mesh); else surface.mesh.frustumCulled = false;
        made.set(body, surface);
        const floats = floes(context, body, { ...look, snow: body.ice ? 0 : look.snow }, heightOf);
        const rocks = boulders(context, body, look.rocks, heightOf);
        object.add(surface.mesh, floats.object, rocks.object);
        surfaces.push({ surface, geometry, floats, rocks, body, moving: look.moving });
      }
    },
    // Aperçu d'un réglage pendant qu'on le déplace ; `index` : rang de l'eau versée.
    tune(index, set) {
      const item = surfaces.find(entry => entry.body.index === index);
      if (!item) return;
      const look = waterLook({ ...item.body, set });
      item.moving = look.moving;
      item.surface.tune(tuned(look, item.body.ice));
    },
    animate(time) {
      for (const { surface, floats, rocks, moving } of surfaces) if (moving) { surface.animate(time); floats.animate(time); rocks.animate(time); }
    },
    dispose: clear
  };
}
