// Règles de la bibliothèque partagée : ce qu'une création proposée doit respecter pour être
// examinée puis publiée. Module pur (aucun accès réseau) : utilisé à la proposition, de nouveau
// à l'acceptation par la personne qui gère la bibliothèque, et par les tests.
//
// Les contrôles automatiques écartent ce qui peut l'être sans regarder la création (formats,
// tailles, liens externes, données personnelles, mots interdits) ; l'examen humain reste
// obligatoire avant toute publication (images, modèles, ressemblance avec une œuvre protégée).

export const RULES_VERSION = '2026-12';
export const LICENSES = {
  'CC-BY-4.0': 'Creative Commons Attribution 4.0 : réutilisation libre en citant l’auteur',
  'CC0-1.0': 'Domaine public (CC0) : réutilisation libre sans condition'
};

// Texte présenté avant toute proposition (éditeur et ligne de commande).
export const RULES = [
  'La création est entièrement mon œuvre, ou n’utilise que des éléments sous licence libre compatible dont je cite la source.',
  'Elle ne reprend aucune marque, logo, personnage, œuvre, musique ou modèle 3D protégé, ni l’apparence d’une personne réelle.',
  'Elle ne contient aucune donnée personnelle (nom complet, adresse, téléphone, e-mail, photo d’une personne).',
  'Elle ne contient rien de violent, haineux, sexuel, discriminatoire, illégal ou destiné à tromper.',
  'J’accepte qu’elle soit publiée sous la licence choisie, examinée avant publication, refusée ou retirée à tout moment sans justification.',
  'J’accepte que le dépôt de la bibliothèque ne soit pas responsable de ma création : en cas de réclamation, elle est retirée et je reste seul responsable de son contenu.'
];

export const LIMITS = {
  archiveBytes: 200 * 1024 * 1024,
  fileBytes: 60 * 1024 * 1024,
  files: 120,
  name: 80,
  author: 60,
  notes: 2000
};

// Fichiers admis dans une création (chemins déjà filtrés par library.mjs › allowedPath).
const ALLOWED_EXTENSIONS = /\.(json|glb|gltf|bin|png|jpe?g|webp|ktx2|mp4|webm|m4v)$/i;
// Extensions glTF sans code ni ressource externe.
const GLTF_EXTENSIONS = new Set(['KHR_materials_emissive_strength', 'KHR_materials_ior', 'KHR_materials_specular', 'KHR_materials_transmission',
  'KHR_materials_volume', 'KHR_materials_clearcoat', 'KHR_materials_sheen', 'KHR_materials_unlit', 'KHR_texture_transform',
  'KHR_mesh_quantization', 'KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_texture_basisu', 'EXT_texture_webp', 'KHR_lights_punctual']);

// Mots refusés dans les textes visibles (nom, auteur, notes) : liste courte, volontairement
// prudente ; l'examen humain juge le reste.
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

/**
 * Contrôle complet d'une proposition.
 * @param meta inventaire winterlight-item.json (avec license, rulesVersion, notes)
 * @param files [{ path, bytes, gltf?: objet JSON du glTF }]
 * @param archiveBytes taille de l'archive
 * @returns {{ ok: boolean, errors: string[], review: string[] }} review : points à vérifier à la main
 */
export function checkProposal(meta, files = meta?.files ?? [], archiveBytes = 0) {
  const errors = [];
  if (meta?.rulesVersion !== RULES_VERSION) errors.push('Les règles de la bibliothèque doivent être acceptées (version actuelle).');
  if (!LICENSES[meta?.license]) errors.push(`Licence à choisir : ${Object.keys(LICENSES).join(' ou ')}.`);
  errors.push(...textProblems('Nom', meta?.name ?? '', LIMITS.name));
  errors.push(...textProblems('Auteur', meta?.author ?? '', LIMITS.author));
  errors.push(...textProblems('Notes', meta?.notes ?? '', LIMITS.notes));
  if (archiveBytes > LIMITS.archiveBytes) errors.push(`Archive trop lourde : ${Math.round(LIMITS.archiveBytes / 1048576)} Mio au plus.`);
  if (files.length > LIMITS.files) errors.push(`Trop de fichiers : ${LIMITS.files} au plus.`);
  for (const file of files) {
    if (!ALLOWED_EXTENSIONS.test(file.path)) errors.push(`Type de fichier refusé : ${file.path}.`);
    if (file.bytes > LIMITS.fileBytes) errors.push(`Fichier trop lourd : ${file.path} (${Math.round(LIMITS.fileBytes / 1048576)} Mio au plus).`);
    if (file.gltf) errors.push(...gltfProblems(file.path, file.gltf));
  }
  const models = files.filter(file => /^content\/models\//.test(file.path)).map(file => file.path.split('/').pop());
  const review = [
    'Regarder la boucle précalculée en entier : aucun texte, logo, visage ou contenu inapproprié.',
    models.length ? `Ouvrir chaque modèle importé (${models.join(', ')}) : œuvre originale ou licence libre citée.` : null,
    'Vérifier que le nom et les notes ne désignent pas une œuvre ou une marque existante.'
  ].filter(Boolean);
  return { ok: errors.length === 0, errors, review };
}
