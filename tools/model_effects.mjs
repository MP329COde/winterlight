// Relève, pour chaque modèle des éléments-collections, les réglages qui changent réellement l'objet
// (un igloo n'a pas de bois, une chaise n'a pas de lumière), et l'écrit dans src/model-effects.js.
// Usage : node tools/model_effects.mjs [--check]
import { readFileSync, writeFileSync } from 'node:fs';
import { ELEMENT_TYPES } from '../src/scene-data.js';
import { buildTimber } from '../src/props-structure.js';
import { buildDoor } from '../src/props-doors.js';
import { buildFurniture } from '../src/props-furniture.js';
import { buildPresent } from '../src/props-presents.js';
import { buildTabletop } from '../src/props-tabletop.js';
import { buildToy } from '../src/props-toys.js';
import { buildFixture } from '../src/props-fixtures.js';
import { buildGarden } from '../src/props-garden.js';
import { buildLightDecor } from '../src/props-lights.js';
import { buildYardDecor } from '../src/props-yard-toys.js';

const BUILDERS = { timber: buildTimber, door: buildDoor, furniture: buildFurniture, present: buildPresent, tabletop: buildTabletop, fixture: buildFixture, toy: buildToy,
  garden: buildGarden, lightdecor: buildLightDecor, yarddecor: buildYardDecor };
// Sans canevas (Node), les motifs imprimés sont absents : ces réglages sont tenus pour toujours utiles.
const ALWAYS = { present: ['paper', 'color', 'accent'] };
const FILE = new URL('../src/model-effects.js', import.meta.url);

const hex = value => value?.isColor ? value.getHexString() : '';
export function signature(type, params) {
  const random = Math.random; let seed = 7;
  Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  try {
    const item = BUILDERS[type]({ id: 'effet', type, params }, {}), parts = [];
    item.animate?.(1.3, { wind: 0 });
    item.object.updateMatrixWorld(true);
    item.object.traverse(child => {
      if (child.isLight) parts.push(['l', hex(child.color), child.intensity.toFixed(2)].join());
      if (!child.geometry) return;
      const { position, color } = child.geometry.attributes;
      let sum = 0;
      for (let i = 0; i < position.count * 3; i += 7) sum += position.array[i] * (1 + i % 13);
      for (let i = 0; color && i < color.array.length; i += 5) sum += color.array[i] * (1 + i % 11);
      for (let i = 0; child.instanceColor && i < child.instanceColor.array.length; i++) sum += child.instanceColor.array[i] * (1 + i % 11);
      const looks = [child.material].flat().map(m => [hex(m.color), hex(m.emissive), m.emissiveIntensity, m.roughness, m.metalness, m.sheen, hex(m.sheenColor), m.opacity, !!m.map,
        ...Object.values(m.uniforms ?? {}).map(u => hex(u.value) || (typeof u.value === 'number' ? u.value : ''))].join());
      parts.push([child.type, child.count ?? 1, child.visible, position.count, sum.toFixed(3), child.matrixWorld.elements.map(n => n.toFixed(3)), ...looks].join());
    });
    item.dispose?.();
    return parts.sort().join('|');
  } finally { Math.random = random; }
}

export function modelEffects() {
  const effects = {};
  for (const type of Object.keys(BUILDERS)) {
    const { params, defaults } = ELEMENT_TYPES[type];
    effects[type] = {};
    for (const item of params.item.values) {
      // Relevé sur trois états de départ : un réglage peut n'agir qu'une fois un autre activé (teinte d'une porte peinte).
      const flags = Object.keys(params).filter(key => params[key].type === 'bool');
      const starts = [{}, Object.fromEntries(flags.map(key => [key, true])), Object.fromEntries(flags.map(key => [key, false]))]
        .map(change => ({ ...defaults, ...change, item }));
      if (type === 'timber') starts.push({ ...starts[0], decor: 'both' });
      const useful = [];
      for (const [key, rule] of Object.entries(params)) {
        if (key === 'item') continue;
        const tries = rule.type === 'enum' ? rule.values : rule.type === 'bool' ? [true, false] : rule.type === 'color' ? ['#12ab7f'] : [rule.min, rule.max];
        const acts = ALWAYS[type]?.includes(key) || starts.some(start => {
          const before = signature(type, start);
          return tries.some(value => value !== start[key] && signature(type, { ...start, [key]: value }) !== before);
        });
        if (acts) useful.push(key);
      }
      effects[type][item] = useful;
    }
  }
  return effects;
}

export function effectsSource(effects) {
  return `// Réglages qui changent réellement chaque modèle. Fichier généré : node tools/model_effects.mjs\nexport const MODEL_EFFECTS = {\n${Object.entries(effects)
    .map(([type, items]) => `  ${type}: {\n${Object.entries(items).map(([item, keys]) => `    ${item}: '${keys.join(' ')}'`).join(',\n')}\n  }`).join(',\n')}\n};\n\n// Vrai si le réglage agit sur ce modèle (tout réglage agit sur un type non relevé).\nexport function paramActs(type, params, key) {\n  const keys = MODEL_EFFECTS[type]?.[params.item];\n  return key === 'item' || keys === undefined || keys.split(' ').includes(key);\n}\n`;
}

if (process.argv[1]?.endsWith('model_effects.mjs')) {
  const source = effectsSource(modelEffects());
  if (process.argv.includes('--check')) {
    const same = readFileSync(FILE, 'utf8') === source;
    console.log(same ? 'Relevé à jour.' : 'Relevé périmé : node tools/model_effects.mjs');
    process.exitCode = same ? 0 : 1;
  } else { writeFileSync(FILE, source); console.log('src/model-effects.js écrit.'); }
}
