// Import d'une scène reconstruite (moteur/) : scene.json et, au besoin, les modèles qu'il cite.
import { uniqueId, validateSceneData } from '../scene-data.js';

const fileName = path => String(path).split('/').pop();

// Noms préfixés par l'identifiant final de la scène : un réimport de même nom n'écrase pas les modèles précédents.
// Mêmes règles que modelFileName (tools/scene-files.mjs : 60 caractères au plus) pour que deux modèles ne se confondent pas.
function modelNames(names, id, sourceId) {
  const used = new Set();
  return new Map(names.map(name => {
    const [, stem, extension] = /^(.*)(\.[^.]+)$/.exec(name);
    let clean = stem.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9._-]+/g, '-');
    if (sourceId && clean.startsWith(`${sourceId}-`)) clean = clean.slice(sourceId.length + 1);
    const build = suffix => `${`${id}-${clean}`.slice(0, 60 - suffix.length).replace(/[-.]+$/, '')}${suffix}${extension.toLowerCase()}`;
    let result = build('');
    for (let i = 2; used.has(result); i++) result = build(`-${i}`);
    used.add(result);
    return [name, result];
  }));
}

// taken : identifiants de scènes déjà pris. upload(file) renvoie { path } du modèle enregistré.
export async function importScene(files, { taken = [], upload }) {
  const list = [...files];
  const json = list.filter(file => /\.json$/i.test(file.name));
  const source = json.find(file => file.name === 'scene.json') ?? (json.length === 1 ? json[0] : null);
  if (!source) throw new Error('Choisissez le fichier scene.json (et ses modèles .glb s’il en cite).');
  const raw = JSON.parse(await source.text());
  const elements = Array.isArray(raw.elements) ? raw.elements : [];
  const models = new Map(list.filter(file => /\.(glb|gltf)$/i.test(file.name)).map(file => [file.name, file]));
  const needed = [...new Set(elements.filter(item => item?.type === 'model').map(item => fileName(item.model)))];
  const missing = needed.filter(name => !models.has(name));
  if (missing.length) throw new Error(`Modèles manquants : ${missing.join(', ')}. Sélectionnez-les avec scene.json.`);
  // Valide avant d'écrire le moindre fichier.
  const base = /^[a-z0-9-]{1,40}$/.test(raw.id) && !['photo', 'empty'].includes(raw.id) ? raw.id : 'reconstruction';
  const id = taken.includes(base) ? uniqueId(base, taken) : base;
  const data = validateSceneData({ ...raw, id, base: raw.base ?? 'empty' });
  const paths = new Map();
  for (const [name, target] of modelNames(needed, id, base)) paths.set(name, (await upload(new File([models.get(name)], target))).path);
  for (const element of data.elements) if (element.type === 'model') element.model = paths.get(fileName(element.model));
  return validateSceneData(data);
}
