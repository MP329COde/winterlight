// Exécution des outils ajoutés (src/ai/extra-tool-defs.js). `io` : { dir, sceneId, readDoc, operate, editor }.
import { HOURS, WEATHER_PRESETS, weatherMix } from '../../src/editor/weather-mix.js';
import { freeSpot } from '../../src/editor/free-spot.js';
import { sceneBudget } from '../../src/ai/verify.js';
import { addVersion, listVersions } from '../version-files.mjs';

const HEX = /^#[0-9a-f]{6}$/i;
const COLOR_KEYS = ['color', 'paper', 'wax', 'wood', 'metal', 'frameColor', 'accent'];

// Le réglage qui porte la couleur d'un élément.
export function colorChange(element, color) {
  if (element.type === 'model') return { id: element.id, params: { overrideMaterial: true, color } };
  const key = COLOR_KEYS.find(name => HEX.test(element.params?.[name] ?? ''));
  return key ? { id: element.id, params: { [key]: color } } : null;
}

// Emprise approchée au sol (l'éditeur n'est pas nécessaire) : dimensions du type, sinon 30 cm.
export function footprint(element) {
  const p = element.params ?? {}, [sx, , sz] = element.scale;
  const width = (p.width ?? (p.radius ? p.radius * 2 : element.type === 'primitive' ? 1 : .4)) * Math.abs(sx);
  const depth = (p.depth ?? (p.radius ? p.radius * 2 : element.type === 'primitive' ? 1 : .4)) * Math.abs(sz);
  return { width, depth };
}

export function separate(elements, ids) {
  const box = element => { const { width, depth } = footprint(element), [x, , z] = element.position; return { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 }; };
  const settled = elements.filter(element => !ids.includes(element.id) && !element.hidden).map(box), updates = [];
  for (const element of elements.filter(item => ids.includes(item.id))) {
    const [x, y, z] = element.position;
    const [nx, nz] = freeSpot([x, z], settled, [1, 0]);
    settled.push(box({ ...element, position: [nx, y, nz] }));
    if (nx !== x || nz !== z) updates.push({ id: element.id, position: [Math.round(nx * 100) / 100, y, Math.round(nz * 100) / 100] });
  }
  return updates;
}

export const EXTRA = {
  async save_version(args, io) {
    const id = await io.sceneId(), added = await addVersion(io.dir, id, { doc: JSON.stringify(await io.readDoc(id)), author: 'ia' });
    return added ? 'Version gardée.' : 'Rien de neuf depuis la dernière version.';
  },
  async list_versions(args, io) {
    const list = await listVersions(io.dir, await io.sceneId());
    return list.length ? list.map(item => `${item.key} · ${new Date(item.at).toLocaleString('fr-FR')} · ${item.author}`).join('\n') : 'Aucune version gardée.';
  },
  async restore_version(args, io) {
    const id = await io.sceneId(), list = await listVersions(io.dir, id);
    const entry = args.key ? list.find(item => item.key === args.key) : list.at(-1);
    if (!entry) throw new Error('Version introuvable (voir list_versions).');
    const doc = JSON.parse(entry.doc), current = await io.readDoc(id);
    await addVersion(io.dir, id, { doc: JSON.stringify(current), author: 'ia' });
    await io.replace(id, doc);
    return 'Version restaurée (l’état précédent est gardé).';
  },
  async set_color(args, io) {
    if (!HEX.test(args.color)) throw new Error('color : #rrggbb attendu.');
    const doc = await io.readDoc(await io.sceneId()), notes = [];
    if (args.ids?.length) {
      const chosen = doc.elements.filter(element => args.ids.includes(element.id)), updates = chosen.map(element => colorChange(element, args.color)).filter(Boolean);
      if (updates.length) notes.push(await io.operate('update_elements', { updates }));
      const without = args.ids.filter(id => !updates.some(change => change.id === id));
      if (without.length) notes.push(`Sans réglage de couleur ou introuvable : ${without.join(', ')}.`);
    }
    if (args.targets?.length) notes.push(await io.operate('set_base_objects', { overrides: args.targets.map(target => ({ target, color: args.color })) }));
    if (!notes.length) throw new Error('Précisez ids ou targets.');
    return notes.join('\n');
  },
  async set_weather(args, io) {
    const settings = {};
    if (args.preset) Object.assign(settings, WEATHER_PRESETS[args.preset]?.values ?? {});
    if (Number.isFinite(args.intensity)) Object.assign(settings, weatherMix(args.intensity, args.wind));
    if (HOURS.some(([id]) => id === args.hour)) settings.skyMood = args.hour;
    if (Number.isFinite(args.wind)) settings.wind = Math.max(-1, Math.min(1, args.wind));
    if (!Object.keys(settings).length) throw new Error('Précisez preset, intensity, hour ou wind.');
    return io.operate('set_scene_settings', { settings });
  },
  async place_free(args, io) {
    const updates = separate((await io.readDoc(await io.sceneId())).elements, args.ids);
    return updates.length ? io.operate('update_elements', { updates }) : 'Aucun chevauchement.';
  },
  async scene_budget(args, io) { return sceneBudget(await io.readDoc(await io.sceneId())); }
};
