// Contrôles communs aux fichiers partagés de la main à la main (créations et bibliothèques de modèles) :
// licences proposées à l'export, limites, textes et modèles glTF sans ressource externe.
// Module pur (aucun accès réseau).

export const LICENSES = {
  'CC-BY-4.0': 'Creative Commons Attribution 4.0 : réutilisation libre en citant l’auteur',
  'CC0-1.0': 'Domaine public (CC0) : réutilisation libre sans condition'
};

export const LIMITS = {
  archiveBytes: 200 * 1024 * 1024,
  fileBytes: 60 * 1024 * 1024,
  files: 120,
  name: 80,
  author: 60,
  notes: 2000
};

// Extensions glTF sans code ni ressource externe.
const GLTF_EXTENSIONS = new Set(['KHR_materials_emissive_strength', 'KHR_materials_ior', 'KHR_materials_specular', 'KHR_materials_transmission',
  'KHR_materials_volume', 'KHR_materials_clearcoat', 'KHR_materials_sheen', 'KHR_materials_unlit', 'KHR_texture_transform',
  'KHR_mesh_quantization', 'KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_texture_basisu', 'EXT_texture_webp', 'KHR_lights_punctual']);

// Mots refusés dans les textes visibles (nom, auteur, notes) : liste courte, volontairement
// prudente.
const BANNED = ['nazi', 'hitler', 'porn', 'porno', 'sexe', 'sex', 'xxx', 'nude', 'nu intégral', 'viol', 'rape', 'terror',
  'kill yourself', 'suicide', 'nègre', 'nigger', 'faggot', 'pédé', 'bougnoul', 'youpin', 'casino', 'crypto', 'bitcoin'];
// Marques et franchises fréquemment imitées (Noël, jeux, films) : refus automatique dans les textes.
const TRADEMARKS = ['coca-cola', 'coca cola', 'disney', 'pixar', 'marvel', 'star wars', 'harry potter', 'pokemon', 'pokémon',
  'nintendo', 'mario', 'zelda', 'minecraft', 'fortnite', 'lego', 'barbie', 'grinch', 'frozen', 'reine des neiges', 'netflix',
  'apple', 'google', 'microsoft', 'amazon', 'starbucks', 'mcdonald', 'red bull', 'nike', 'adidas'];

const URL = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|fr|io|gg|xyz|ru|cn|info|biz)\b/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const PHONE = /(?:\+?\d[\s.-]?){9,}/;

function words(text) {
  return ` ${String(text).toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}' -]+/gu, ' ')} `;
}

/** Problèmes d'un texte visible (nom, auteur, notes). */
export function textProblems(label, text, max) {
  const problems = [];
  if (typeof text !== 'string') return problems;
  if (text.length > max) problems.push(`${label} : ${max} caractères au plus.`);
  if (URL.test(text)) problems.push(`${label} : pas de lien ni d’adresse de site.`);
  if (EMAIL.test(text)) problems.push(`${label} : pas d’adresse e-mail (donnée personnelle).`);
  if (PHONE.test(text)) problems.push(`${label} : pas de numéro de téléphone (donnée personnelle).`);
  const spaced = words(text);
  for (const word of BANNED) if (spaced.includes(` ${word} `)) { problems.push(`${label} : terme refusé (« ${word} »).`); break; }
  for (const mark of TRADEMARKS) if (spaced.includes(` ${mark} `)) { problems.push(`${label} : marque ou franchise protégée (« ${mark} »).`); break; }
  return problems;
}

/** Vérifie un fichier glTF (JSON) : aucune ressource externe, aucune extension inconnue. */
export function gltfProblems(path, json) {
  const problems = [];
  const external = uri => typeof uri === 'string' && !uri.startsWith('data:') && (/^[a-z][a-z0-9+.-]*:/i.test(uri) || uri.includes('..') || uri.startsWith('/'));
  for (const list of [json?.buffers, json?.images]) for (const item of list ?? []) {
    if (external(item?.uri)) problems.push(`${path} : ressource externe refusée (${String(item.uri).slice(0, 60)}).`);
  }
  for (const name of [...(json?.extensionsUsed ?? []), ...(json?.extensionsRequired ?? [])]) {
    if (!GLTF_EXTENSIONS.has(name)) problems.push(`${path} : extension glTF non admise (${name}).`);
  }
  return problems;
}
