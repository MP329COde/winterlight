// Format des scènes décrites en données (content/scenes/<id>.json).
// Module pur : aucune dépendance au DOM ni à WebGL, utilisable par l'application,
// l'éditeur, les outils Node (création de scène, précalcul) et les tests.
//
// Une scène JSON :
//  - surcharge une scène procédurale existante quand son id est celui de la scène
//    (« fireplace », « tree », « photo-3 »…) : éléments ajoutés, masqués ou déplacés ;
//  - ou crée un nouveau fond (id libre) construit sur une base procédurale ou « empty ».

import { MOUNTAIN_PARAMS } from './mountain-params.js';
import { DIRECTIONS, DIRECTION_LABELS, DIVISION_LABELS, FRAME_MATERIALS, FRAME_MATERIAL_LABELS, GLASS_LABELS, GLASS_TYPES, HINGES, HINGE_LABELS,
  SHUTTER_STYLES, SHUTTER_STYLE_LABELS, SURROUNDS, SURROUND_LABELS, WINDOW_DEFAULTS, WINDOW_DIVISIONS, WINDOW_OPENINGS, WINDOW_OPENING_LABELS,
  WINDOW_SHAPES, WINDOW_SHAPE_LABELS } from './window-catalog.js';
import { cleanShape } from './furniture-shape.js';
import { applyReleaseGate, elementLocked } from './release-gate.js';
import { baseTreeKey, cleanHiddenEntry } from './base-trees.js';
import { TREE_PRESETS, TREE_PRESET_IDS, cleanDesign } from './tree-design.js';
import { cleanProgram } from './blink-program.js';
import { BLINKS, BULB_SHAPES, FOLIAGE_SPECIES, GARLAND_DECOR, WIRE_STYLES, cleanPalette, cleanSegments, cleanSet } from './garland-wire.js';
import { LIGHT_MOTIONS } from './light-rig.js';
import { FIXTURES, TOYS, GARDEN, DOORS, FURNITURE, PAPERS, PRESENTS, TABLETOP, TIMBERS, WOOD_LABELS } from './element-collections.js';
import { sanitizeSceneWeather } from './weather.js';
import { cleanPlan } from './house/plan.js';
import { cleanStrokes } from './ground.js';
import { cleanWorksite } from './worksite.js';
import { templatePlan, DEFAULT_TEMPLATE } from './house/templates.js';
import { waterFields } from './water-look.js';

export const SCENE_FORMAT = 1;
export const ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/;
export const BASE_SCENES = ['fireplace', 'forest', 'tree', 'night', 'photo', 'cabin'];
export const PHOTO_COMPOSITIONS = 16;
// Bases proposées pour un nouveau fond (la scène « photo » regroupe des compositions).
export const NEW_SCENE_BASES = ['fireplace', 'forest', 'tree', 'night', 'cabin', 'empty'];
export const BASE_LABELS = {
  fireplace: 'Intérieur avec cheminée', forest: 'Forêt enneigée', tree: 'Salon avec sapin',
  night: 'Nuit d’hiver en extérieur', cabin: 'Chalet', empty: 'Studio vide'
};
export const MODEL_EXTENSIONS = ['.glb', '.gltf'];
export const TEXTURES = ['none', 'planks', 'stone', 'plaster', 'bark', 'snow', 'fabric', 'wool', 'paper', 'wicker', 'knit', 'curlywool', 'felt', 'plaid', 'velour', 'leather', 'veinedstone', 'frost'];
export const TEXTURE_LABELS = {
  planks: 'Planches', stone: 'Pierre', plaster: 'Plâtre', bark: 'Écorce', snow: 'Neige', fabric: 'Tissu', wool: 'Tapis de laine',
  paper: 'Papier', wicker: 'Osier', knit: 'Tricot', curlywool: 'Laine bouclée', felt: 'Feutre', plaid: 'Écossais',
  velour: 'Velours', leather: 'Cuir', veinedstone: 'Marbre', frost: 'Givre'
};

export class SceneDataError extends Error {
  constructor(errors) {
    super(`Scène invalide :\n- ${errors.join('\n- ')}`);
    this.name = 'SceneDataError';
    this.errors = errors;
  }
}

// Id d'une scène procédurale surchargeable (les 16 décors s'adressent par « photo-<n> »).
export function isBaseId(id) {
  if (BASE_SCENES.includes(id) && id !== 'photo') return true;
  const match = /^photo-(\d+)$/.exec(id);
  return !!match && Number(match[1]) < PHOTO_COMPOSITIONS && String(Number(match[1])) === match[1];
}

// Un nouveau fond peut aussi partir d'un des décors 3D (« photo-3 »).
export const isDecorBase = base => typeof base === 'string' && base.startsWith('photo-') && isBaseId(base);

// Clé de surcharge des réglages courants : la scène, ou la composition du décor.
export function overlayKey(settings) {
  return settings?.scene === 'photo' ? `photo-${settings.photoIndex ?? 0}` : settings?.scene;
}

const color = { type: 'color' };
const num = (min, max, step = .01) => ({ type: 'number', min, max, step });
const int = (min, max) => ({ type: 'number', min, max, step: 1, integer: true });
const bool = { type: 'bool' };
const choice = (...values) => ({ type: 'enum', values });

// Réglages des montagnes de « Ciel et lointains » : le schéma partagé, au format des éléments.
const mountainFields = Object.fromEntries(Object.entries(MOUNTAIN_PARAMS).map(([key, rule]) => [key,
  [rule.type === 'number' ? { type: 'number', min: rule.min, max: rule.max, step: rule.step, ...(rule.integer ? { integer: true } : {}) }
    : rule.type === 'color' ? { type: 'color' } : { type: 'enum', values: Object.keys(rule.values) }, rule.default, rule.label, rule.help]]));
const mountainValues = Object.assign({}, ...Object.values(MOUNTAIN_PARAMS).map(rule => rule.values ?? {}));

// Paramètres typés de chaque type d'élément ; l'inspecteur de l'éditeur s'en sert
// pour afficher les champs, la validation pour borner les valeurs.
export const MATERIAL_PARAMS = {
  color, roughness: num(0, 1), metalness: num(0, 1), emissive: color, emissiveIntensity: num(0, 20, .1),
  texture: choice(...TEXTURES), textureRepeat: num(.1, 40, .1), opacity: num(0, 1)
};

// Aide des paramètres de matériau (formes simples et modèles 3D).
export const MATERIAL_HELP = {
  color: 'Couleur de base de la surface.',
  roughness: 'Rugosité de 0 (miroir, reflets nets) à 1 (mat, reflets diffus).',
  metalness: 'Aspect métallique de 0 (non métal : bois, tissu, plâtre) à 1 (métal pur).',
  emissive: 'Couleur de la lumière émise par la surface elle-même (noir : aucune émission).',
  emissiveIntensity: 'Puissance de l’émission, multipliée par la couleur d’émission (0 : éteint).',
  texture: 'Motif procédural appliqué à la surface (bois, pierre, tissu…).',
  textureRepeat: 'Nombre de répétitions du motif sur l’objet : plus la valeur est grande, plus le motif est fin.',
  opacity: 'Opacité de 0 (invisible) à 1 (opaque).'
};

// Mouvement facultatif des formes simples et des modèles 3D.
const MOTION_PARAMS = { motion: choice('none', 'spin', 'float', 'sway', 'pulse', 'swing', 'bounce', 'drift', 'orbit'), motionSpeed: num(.1, 4, .1), motionAmount: num(.1, 5, .1) };
const MOTION_LABELS = { motion: 'Mouvement', motionSpeed: 'Vitesse du mouvement', motionAmount: 'Amplitude du mouvement' };
const MOTION_VALUES = { none: 'Aucune', spin: 'Rotation', float: 'Flottement', sway: 'Balancement', pulse: 'Pulsation lente', swing: 'Pendule', bounce: 'Rebond', drift: 'Va-et-vient', orbit: 'Orbite' };
const MOTION_HELP = {
  motion: 'Anime l’objet : rotation, flottement, balancement, pulsation, pendule, rebond, va-et-vient ou orbite. En mouvement, il ne projette plus d’ombre.',
  motionAmount: 'Ampleur du mouvement (1 : normale).',
  motionSpeed: 'Vitesse du mouvement et des animations contenues dans le fichier 3D (1 : normale).'
};

export const ELEMENT_TYPES = {
  // Interne : copie d'un objet du décor de la scène (Copier, Dupliquer). Absente de la bibliothèque.
  decorcopy: {
    label: 'Copie du décor',
    description: 'Copie d’un objet qui fait partie de la scène. Elle n’existe que dans la scène d’origine.',
    hidden: true,
    params: { source: { type: 'path', of: 'target' } },
    defaults: { source: '' }, help: { source: 'Nom de l’objet copié.' }
  },
  tree: {
    label: 'Sapin décoré',
    description: 'Sapin de Noël complet (feuillage, guirlande, boules, pied) généré à partir d’un modèle de conifère. Sert de pièce maîtresse d’une scène intérieure ou à disperser en petit bosquet.',
    params: {
      model: { type: 'treeModel' }, height: num(.4, 8, .05), palette: choice('classic', 'nordic', 'royal', 'emerald', 'rose'),
      lightColor: choice('warm', 'gold', 'cold', 'multicolor', 'candy', 'forest', 'ice', 'sunset', 'heritage'), bulbs: int(20, 400),
      lights: bool, ornaments: bool, snow: bool, decor: choice('model', 'origin', ...TREE_PRESET_IDS),
      design: { type: 'path', of: 'design' }
    },
    defaults: { model: 'nordmann', height: 2.4, palette: 'classic', lightColor: 'warm', bulbs: 140, lights: true, ornaments: true, snow: false, decor: 'model', design: null },
    valueLabels: { model: 'Comme le modèle', origin: 'Habillage d’origine', ...Object.fromEntries(TREE_PRESETS.map(preset => [preset.id, preset.label])) },
    help: {
      model: 'Modèle de conifère (content/trees) : silhouette, densité et port des branches.',
      height: 'Hauteur totale du sapin, pied compris, en mètres.',
      palette: 'Jeu de couleurs des boules et décorations.',
      lightColor: 'Teinte des ampoules de la guirlande.',
      bulbs: 'Nombre d’ampoules de la guirlande (20 à 400) ; plus il y en a, plus le calcul est coûteux.',
      lights: 'Allume ou éteint la guirlande.',
      ornaments: 'Affiche ou masque les boules, nœuds et la cime.',
      snow: 'Dépose de la neige sur les branches (sapin d’extérieur).',
      decor: 'Disposition des boules et des guirlandes ; « Comme le modèle » reprend celle enregistrée dans l’atelier des sapins.'
    }
  },
  conifer: {
    label: 'Conifère', category: 'outdoor',
    description: 'Conifère naturel de la forêt, sans décor : même silhouette que les sapins des scènes extérieures. Sert aussi de sapin de base converti dans l’éditeur.',
    params: { model: { type: 'treeModel' }, height: num(.4, 8, .05) },
    defaults: { model: 'nordmann', height: 3.6 },
    help: {
      model: 'Modèle de conifère (content/trees) : silhouette, densité et port des branches.',
      height: 'Hauteur du conifère, pied compris, en mètres.'
    }
  },
  gift: {
    label: 'Cadeau',
    description: 'Paquet cadeau emballé, à poser au pied du sapin ou sur un meuble. Les dimensions sont celles de la boîte, en mètres.',
    params: { style: choice('parcel', 'hatbox', 'pouch'), width: num(.05, 2), height: num(.05, 2), depth: num(.05, 2), paper: int(0, 3) },
    defaults: { style: 'parcel', width: .42, height: .3, depth: .36, paper: 0 },
    help: {
      style: 'Forme du cadeau : paquet rectangulaire, boîte ronde ou sac en feutre.',
      width: 'Largeur du cadeau (axe X), en mètres.',
      height: 'Hauteur du cadeau, en mètres.',
      depth: 'Profondeur du cadeau (axe Z), en mètres.',
      paper: 'Papier d’emballage : 0 rouge à étoiles dorées, 1 vert rayé, 2 kraft à pois rouges, 3 bleu nuit à flocons. Autre couleur : « Cadeau à composer ».'
    }
  },
  candle: {
    label: 'Bougie',
    description: 'Bougie de cire avec flamme animée et lueur chaude. Idéale sur une table, une cheminée ou un rebord de fenêtre.',
    params: { height: num(.04, .8), radius: num(.01, .2, .005), wax: color, lit: bool, flame: num(0, 3, .05) },
    defaults: { height: .24, radius: .04, wax: '#efe6d2', lit: true, flame: 1 },
    help: {
      height: 'Hauteur de la bougie, en mètres.',
      radius: 'Rayon de la bougie, en mètres (0,04 = 8 cm de diamètre).',
      wax: 'Couleur de la cire.',
      lit: 'Allume la mèche : flamme et lumière portée.',
      flame: 'Intensité de la flamme et de sa lumière (1 : normale, 0 : à peine visible).'
    }
  },
  light: {
    label: 'Lumière',
    description: 'Source de lumière invisible pour éclairer une zone : ponctuelle (rayonne dans toutes les directions) ou projecteur (cône orienté par la rotation).',
    params: { kind: choice('point', 'spot'), color, intensity: num(0, 200, .1), distance: num(0, 60, .1),
      angle: num(.05, 1.5), penumbra: num(0, 1), castShadow: bool, shadowStrength: num(0, 1, .05), motion: choice('none', 'flicker', 'pulse') },
    defaults: { kind: 'point', color: '#ffc27b', intensity: 6, distance: 8, angle: .6, penumbra: .5, castShadow: false, shadowStrength: 1, motion: 'none' },
    labels: { motion: 'Animation de la lumière', shadowStrength: 'Force des ombres' },
    valueLabels: { none: 'Aucune', flicker: 'Vacillement de flamme', pulse: 'Pulsation lente' },
    help: {
      kind: 'Ponctuelle : éclaire tout autour ; projecteur : cône dirigé vers le bas de l’objet.',
      color: 'Couleur de la lumière (orangé : chaleureux, bleuté : froid).',
      intensity: 'Puissance lumineuse (candelas) : 1 à 10 pour une lampe, davantage pour un éclairage fort.',
      distance: 'Portée en mètres au-delà de laquelle la lumière s’éteint (0 : portée infinie).',
      angle: 'Demi-ouverture du cône du projecteur, en radians (0,6 ≈ 34°, 1,5 ≈ 86°).',
      penumbra: 'Douceur du bord du cône, de 0 (bord net) à 1 (bord très flou).',
      castShadow: 'La lumière projette des ombres (plus réaliste mais plus coûteux).',
      shadowStrength: 'Noirceur des ombres de cette lumière (1 : pleines, 0 : invisibles).',
      motion: 'Fait vivre la lumière : vacillement d’une flamme ou pulsation lente.'
    }
  },
  primitive: {
    label: 'Forme simple',
    description: 'Volume géométrique de base (cube, sphère, cylindre…) avec matériau réglable. Sert à bloquer une composition, créer un socle, un mur ou un accessoire simple.',
    params: { shape: choice('box', 'sphere', 'cylinder', 'cone', 'plane', 'torus'), ...MATERIAL_PARAMS, castShadow: bool, ...MOTION_PARAMS },
    labels: MOTION_LABELS, valueLabels: MOTION_VALUES,
    defaults: { shape: 'box', color: '#b8a48c', roughness: .7, metalness: 0, emissive: '#000000', emissiveIntensity: 0,
      texture: 'none', textureRepeat: 1, opacity: 1, castShadow: true, motion: 'none', motionSpeed: 1, motionAmount: 1 },
    help: {
      ...MOTION_HELP,
      shape: 'Forme géométrique, de 1 m de côté ou de diamètre ; ajustez la taille avec l’échelle.',
      ...MATERIAL_HELP,
      castShadow: 'L’objet projette une ombre sur les autres.'
    }
  },
  model: {
    label: 'Modèle 3D (glTF)',
    description: 'Objet importé depuis un fichier .glb ou .gltf de content/models. Son matériau d’origine est conservé, sauf si vous choisissez de le remplacer.',
    params: { overrideMaterial: bool, ...MATERIAL_PARAMS, castShadow: bool, ...MOTION_PARAMS,
      shelterWidth: num(0, 40, .1), shelterHeight: num(0, 20, .1), shelterDepth: num(0, 40, .1) },
    labels: { ...MOTION_LABELS, shelterWidth: 'Abri contre la neige : largeur (m)', shelterHeight: 'Abri : hauteur (m)', shelterDepth: 'Abri : profondeur (m)' }, valueLabels: MOTION_VALUES,
    defaults: { overrideMaterial: false, color: '#ffffff', roughness: .6, metalness: 0, emissive: '#000000', emissiveIntensity: 0,
      texture: 'none', textureRepeat: 1, opacity: 1, castShadow: true, motion: 'none', motionSpeed: 1, motionAmount: 1, shelterWidth: 0, shelterHeight: 0, shelterDepth: 0 },
    help: {
      ...MOTION_HELP,
      shelterWidth: 'Aucun flocon ne tombe dans ce volume (pièce fermée).', shelterHeight: 'Hauteur de l’abri.', shelterDepth: 'Profondeur de l’abri.',
      overrideMaterial: 'Remplace les matériaux du fichier par le matériau réglé ci-dessous.',
      ...MATERIAL_HELP,
      castShadow: 'L’objet projette une ombre sur les autres.'
    }
  }
};

// Éléments de vie (extérieurs surtout) : traces dans la neige et accessoires procéduraux.
// labels : libellés des paramètres propres au type ; valueLabels : libellés des valeurs.
Object.assign(ELEMENT_TYPES, {
  tracks: {
    label: 'Traces dans la neige', category: 'outdoor',
    description: 'Empreintes de pas, d’animaux, traces de luge ou de ski imprimées dans la neige. La piste part du repère de l’élément et avance vers l’avant (axe −Z) ; elle épouse le relief du sol, y compris celui des vues par les fenêtres.',
    params: { kind: choice('boots', 'deer', 'fox', 'hare', 'sled', 'ski'), length: num(.5, 40, .1), curve: num(-180, 180, 1),
      density: int(1, 6), depth: num(.005, .15, .005), seed: int(0, 999) },
    defaults: { kind: 'boots', length: 6, curve: 15, density: 1, depth: .04, seed: 1 },
    labels: { kind: 'Type de traces', length: 'Longueur (m)', curve: 'Courbure (°)', density: 'Densité (passages)', depth: 'Profondeur (m)', seed: 'Variante' },
    valueLabels: { boots: 'Pas de randonneur', deer: 'Chevreuil', fox: 'Renard', hare: 'Lièvre', sled: 'Luge', ski: 'Ski de fond' },
    help: {
      kind: 'Ce qui a laissé la piste : bottes, sabots de chevreuil, renard (pas alignés), lièvre (bonds), patins de luge ou skis avec bâtons.',
      length: 'Longueur de la piste en mètres, depuis le repère de l’élément.',
      curve: 'Virage total de la piste sur sa longueur, en degrés (négatif : vers la gauche).',
      density: 'Nombre de passages côte à côte : 1 pour une piste isolée, davantage pour un sentier battu.',
      depth: 'Profondeur des empreintes en mètres : 1 cm pour une neige dure, 10 cm pour une poudreuse.',
      seed: 'Change le tirage aléatoire (irrégularités des pas, écarts entre passages).'
    }
  },
  snowdrift: {
    label: 'Congère', category: 'outdoor',
    description: 'Tas de neige soufflé par le vent, pente douce d’un côté et corniche plus raide de l’autre. Sert à adoucir un pied de mur, une lisière ou à cacher une jonction de sol.',
    params: { width: num(.3, 12), depth: num(.3, 12), height: num(.05, 2), seed: int(0, 999) },
    defaults: { width: 2.4, depth: 1.4, height: .45, seed: 1 },
    labels: { seed: 'Variante' },
    help: {
      width: 'Largeur de la congère (axe X), en mètres.', depth: 'Profondeur de la congère (axe Z), en mètres.',
      height: 'Hauteur au sommet, en mètres.', seed: 'Change la forme (ondulations, crête).'
    }
  },
  snowman: {
    label: 'Bonhomme de neige', category: 'outdoor',
    description: 'Bonhomme de neige à trois boules tassées, yeux et boutons de charbon, nez en carotte, bras en branches, écharpe et chapeau.',
    params: {
      height: num(.4, 2.5, .05), scarf: choice('red', 'green', 'blue', 'plaid', 'none'), headwear: choice('tophat', 'beanie', 'bucket', 'none'),
      hat: bool, balls: int(2, 3), nose: choice('carrot', 'pinecone', 'pebble'), buttons: int(0, 5), lean: num(-15, 15, 1),
      arms: bool, seed: int(0, 999)
    },
    defaults: { height: 1.5, scarf: 'red', headwear: 'tophat', hat: true, balls: 3, nose: 'carrot', buttons: 3, lean: 0, arms: true, seed: 1 },
    labels: {
      scarf: 'Écharpe', headwear: 'Coiffe', hat: 'Chapeau (ancien réglage)', balls: 'Boules', nose: 'Nez', buttons: 'Boutons',
      lean: 'Inclinaison (°)', arms: 'Bras en branches', seed: 'Variante'
    },
    valueLabels: {
      red: 'Rouge', green: 'Vert', blue: 'Bleu', plaid: 'Tartan', none: 'Aucun', tophat: 'Haut-de-forme', beanie: 'Bonnet',
      bucket: 'Seau renversé', carrot: 'Carotte', pinecone: 'Pomme de pin', pebble: 'Galet'
    },
    help: {
      height: 'Hauteur du corps (les boules), en mètres ; la coiffe se pose par-dessus sans changer la taille.',
      scarf: 'Couleur de l’écharpe en laine, ou aucune écharpe.',
      headwear: 'Coiffe : haut-de-forme, bonnet en laine à pompon, seau renversé galvanisé, ou aucune.',
      hat: 'Ancien réglage conservé pour les scènes existantes : faux équivaut à « Aucun » pour la coiffe.',
      balls: 'Nombre de boules : 3 (corps, tronc, tête) ou 2 (tronc et tête).',
      nose: 'Nez en carotte, pomme de pin ou galet.',
      buttons: 'Nombre de boutons de charbon sur le tronc, de 0 à 5.',
      lean: 'Inclinaison du bonhomme vers l’avant ou l’arrière, de −15° à 15°, comme s’il fondait ; reste posé au sol.',
      arms: 'Ajoute deux branches en guise de bras.',
      seed: 'Change les irrégularités des boules et la pose des bras.'
    }
  },
  lantern: {
    label: 'Lanterne', category: 'outdoor',
    description: 'Lanterne en métal vitrée avec une bougie allumée et sa lueur chaude. À poser sur une marche, un muret, au bord d’un sentier ou sur une table.',
    params: { height: num(.15, 1.2, .01), metal: color, lit: bool, glow: num(0, 4, .05) },
    defaults: { height: .38, metal: '#24262a', lit: true, glow: 1 },
    labels: { metal: 'Métal', glow: 'Intensité de la lueur' },
    help: {
      height: 'Hauteur de la lanterne, anse comprise, en mètres.', metal: 'Couleur du métal (noir, laiton, cuivre…).',
      lit: 'Allume la bougie : flamme et lumière portée.', glow: 'Puissance de la lueur (1 : bougie normale).'
    }
  },
  logpile: {
    label: 'Tas de bûches', category: 'outdoor',
    description: 'Bûches fendues empilées en rangées, écorce et bois de bout visibles, avec une couche de neige sur le dessus en extérieur.',
    params: { length: num(.25, 1.5), width: num(.3, 4), rows: int(1, 8), snow: bool, seed: int(0, 999) },
    defaults: { length: .5, width: 1.1, rows: 4, snow: true, seed: 1 },
    labels: { length: 'Longueur des bûches (m)', width: 'Largeur du tas (m)', rows: 'Rangées', snow: 'Neige sur le dessus', seed: 'Variante' },
    help: {
      length: 'Longueur des bûches (profondeur du tas), en mètres.', width: 'Largeur du tas, en mètres.',
      rows: 'Nombre de rangées empilées.', snow: 'Dépose une couche de neige sur les bûches du dessus.',
      seed: 'Change le diamètre et la disposition des bûches.'
    }
  },
  sled: {
    label: 'Luge', category: 'outdoor',
    description: 'Luge en bois à lattes, patins recourbés à l’avant et corde de traction.',
    params: { length: num(.6, 1.8, .05), wood: color, runners: choice('wood', 'metal'), rope: bool, snow: bool },
    defaults: { length: 1, wood: '#8a5a32', runners: 'metal', rope: true, snow: false },
    labels: { length: 'Longueur (m)', wood: 'Bois', runners: 'Patins', rope: 'Corde', snow: 'Neige sur les lattes' },
    valueLabels: { wood: 'Bois', metal: 'Acier' },
    help: {
      length: 'Longueur de la luge, en mètres.', wood: 'Teinte du bois des lattes.', runners: 'Patins en bois cintré ou cerclés d’acier.',
      rope: 'Corde de traction nouée à l’avant.', snow: 'Un peu de neige déposée sur les lattes.'
    }
  }
});

// Fêtes et village : [règle, défaut, libellé, aide] par paramètre.
// Noms des formes, essences, décors et fils de guirlande (partagés avec l'éditeur et l'application).
export const GARLAND_LABELS = {
  candle: 'Flamme', pearl: 'Perle', snowflake: 'Flocon', heart: 'Cœur', lantern: 'Lanternon', bell: 'Clochette', pinecone: 'Pomme de pin',
  fir: 'Sapin', spruce: 'Épicéa', pine: 'Pin', cedar: 'Cèdre', mixed: 'Mélange', holly: 'Houx', ivy: 'Lierre', mistletoe: 'Gui', eucalyptus: 'Eucalyptus', olive: 'Olivier', laurel: 'Laurier', magnolia: 'Magnolia', boxwood: 'Buis',
  baubles: 'Boules', bows: 'Nœuds', ribbon: 'Ruban enroulé', pinecones: 'Pommes de pin', berries: 'Baies', oranges: 'Tranches d’orange', cinnamon: 'Cannelle', bells: 'Cloches', stars: 'Étoiles de paille', snowflakes: 'Flocons', candycanes: 'Sucres d’orge', gingerbread: 'Pains d’épices', poinsettias: 'Poinsettias', pearls: 'Perles',
  single: 'Fil simple', twisted: 'Fil torsadé', rope: 'Corde', none: 'Sans fil'
};
const festive = (label, category, description, fields, valueLabels) => ({
  label, category, description,
  params: Object.fromEntries(Object.entries(fields).map(([key, f]) => [key, f[0]])),
  defaults: Object.fromEntries(Object.entries(fields).map(([key, f]) => [key, f[1]])),
  labels: Object.fromEntries(Object.entries(fields).map(([key, f]) => [key, f[2]])),
  help: Object.fromEntries(Object.entries(fields).map(([key, f]) => [key, f[3]])),
  ...(valueLabels ? { valueLabels } : {})
});

Object.assign(ELEMENT_TYPES, {
  ornament: festive('Décoration à accrocher', 'toys', 'Boule, étoile, cloche, nœud, pomme de pin ou stalactite de verre, à accrocher une à une.', {
    item: [choice('bauble', 'star', 'bell', 'bow', 'pinecone', 'icicle'), 'bauble', 'Décoration', 'Forme de la décoration.'],
    finish: [choice('glossy', 'matte', 'glitter'), 'glossy', 'Aspect', 'Brillant, mat ou pailleté.'],
    color: [{ type: 'color' }, '#b3202a', 'Couleur', 'Teinte de la décoration.'],
    size: [num(.04, .6, .01), .11, 'Taille (m)', 'Diamètre de la décoration.']
  }, { item: { bauble: 'Boule', star: 'Étoile', bell: 'Cloche', bow: 'Nœud', pinecone: 'Pomme de pin', icicle: 'Stalactite de verre' }, finish: { glossy: 'Brillant', matte: 'Mat', glitter: 'Pailleté' } }),
  terrain: festive('Relief', 'winter', 'Dénivelé : bosse, colline, montagne ou crête, enneigée, rocheuse ou herbeuse.', {
    item: [choice('mound', 'hill', 'mountain', 'ridge', 'sculpt'), 'hill', 'Forme', 'Profil du relief.'],
    surface: [choice('snow', 'rock', 'grass', 'soil'), 'snow', 'Surface', 'Couverture dominante : neige, roche, herbe ou terre.'],
    radius: [num(.5, 30, .5), 4, 'Rayon (m)', 'Étendue au sol.'],
    width: [num(.5, 2, .05), 1, 'Largeur', 'Élargit ou resserre la montagne sans changer sa profondeur.'],
    depth: [num(.5, 2, .05), 1, 'Profondeur', 'Épaissit ou amincit la montagne dans la profondeur.'],
    height: [num(.1, 15, .1), 1.2, 'Hauteur (m)', 'Altitude du sommet.'],
    roughness: [num(0, 1, .05), .35, 'Accidents', 'De lisse à tourmenté.'],
    snowLine: [num(0, 1, .05), .6, 'Neige à partir de', 'Hauteur relative des neiges sur la roche ou l’herbe (1 : aucune).'],
    seed: [int(1, 999), 1, 'Variante', 'Change le dessin des bosses.'],
    peaks: [int(1, 9), 1, 'Nombre de pics', 'Cimes de la montagne ou de la crête.'],
    peakHeight: [num(0, 3, .05), 1, 'Hauteur des pics', 'Fait ressortir les sommets secondaires au-dessus du relief.'],
    peakWidth: [num(.4, 2.5, .05), 1, 'Largeur des pics', 'Pics élancés ou massifs.'],
    sharpness: [num(.5, 2.5, .05), 1, 'Pointe des pics', 'Arrondis (moins) ou effilés (plus).'],
    gullies: [num(0, 1, .05), 0, 'Arêtes et couloirs', 'Plis qui descendent de la cime.'],
    rockFaces: [num(0, 1, .05), 0, 'Faces rocheuses', 'Roche à nu sur les pentes raides.'],
    snowColor: [color, '#ffffff', 'Couleur de la neige', 'Couleur multipliée sur la neige.'],
    rockColor: [color, '#ffffff', 'Couleur de la roche', 'Couleur multipliée sur la roche ou l’herbe.'],
    soilColor: [color, '#806044', 'Couleur de la terre', 'Teinte de la terre visible dans les zones sans neige.'],
    lake: [bool, false, 'Ajouter un lac au pied', 'Creuse une cuvette intégrée au relief et ajoute une surface d’eau ou de glace.'],
    lakeSurface: [choice('water', 'ice'), 'water', 'Surface du lac', 'Eau avec rides ou glace avec givre et traces.'],
    lakeWidth: [num(1, 16, .25), 5, 'Largeur du lac (m)', 'Largeur de la cuvette et de sa surface.'],
    lakeDepth: [num(1, 16, .25), 3.5, 'Profondeur du lac (m)', 'Profondeur de la cuvette et de sa surface.'],
    lakeLevel: [num(.05, 5, .05), .5, 'Niveau de l’eau (m)', 'Hauteur de l’eau au-dessus du pied de la montagne.'],
    waterColor: [color, '#183a47', 'Couleur de l’eau', 'Teinte de l’eau ou de la glace.'],
    waterReflection: [num(0, 1, .05), .75, 'Reflet du lac', 'De mat à miroir.'],
    waterDust: [num(0, 1, .05), .2, 'Neige sur le lac', 'Plaques de neige soufflée sur l’eau gelée.'],
    waterFrost: [num(0, 1, .05), .15, 'Givre', 'Adoucit les reflets de la glace.'],
    waterScratches: [num(0, 1, .05), 0, 'Traces de patins', 'Rayures gravées dans la glace.'],
    waterShoreIce: [num(0, 1, .05), .35, 'Glace de rive', 'Bande de glace le long du bord de l’eau.'],
    waterFloats: [num(0, 1, .05), .15, 'Neige à la dérive', 'Petits paquets de neige et plaques de glace flottants.'],
    ...waterFields(),
    points: [{ type: 'path' }, [], 'Points sculptés', 'Bosses posées au pinceau.']
  }, { item: { mound: 'Bosse', hill: 'Colline', mountain: 'Montagne', ridge: 'Crête', sculpt: 'Sculpté' }, surface: { snow: 'Neige', rock: 'Roche', grass: 'Herbe', soil: 'Terre' }, lakeSurface: { water: 'Eau', ice: 'Glace' } }),
  // Interne : posé par la rubrique « Terrain » de l'éditeur, qui le modifie au pinceau.
  ground: { ...festive('Terrain sculpté', 'winter', 'Sol de la scène modelé à la main : collines, pics, creux, neige, herbe et roche.', {
    strokes: [{ type: 'strokes' }, [], 'Gestes', 'Coups de pinceau et zones remplies, rejoués dans l’ordre.']
  }), hidden: true },
  keepsake: festive('Objet d’hiver', 'yard', 'Skis, pile de boules de neige ou cageot de pommes.', {
    item: [choice('skis', 'snowballs', 'crate'), 'skis', 'Objet', 'Choix de l’objet.'],
    color: [{ type: 'color' }, '#9c2b25', 'Couleur', 'Skis ou pommes.']
  }, { item: { skis: 'Skis et bâtons', snowballs: 'Boules de neige', crate: 'Cageot de pommes' } }),
  hearthcustom: festive('Cheminée sur mesure', 'fixtures', 'Cheminée composée de zéro : forme de la façade, forme du foyer, matière, dimensions, manteau, conduit et feu.', {
    front: [choice('straight', 'arched', 'pointed'), 'straight', 'Forme de la façade', 'Dessus droit, cintré ou en pignon.'],
    opening: [choice('arch', 'square', 'round', 'gothic'), 'arch', 'Forme du foyer', 'Ouverture dans laquelle brûle le feu.'],
    width: [num(.8, 4, .05), 2, 'Largeur (m)', 'Largeur de la façade.'],
    height: [num(.8, 3, .05), 1.5, 'Hauteur (m)', 'Hauteur de la façade.'],
    depth: [num(.25, 1.2, .05), .5, 'Profondeur (m)', 'Profondeur du foyer.'],
    openingWidth: [num(.3, .8, .01), .55, 'Largeur du foyer', 'Part de la largeur de la façade.'],
    openingHeight: [num(.3, .72, .01), .55, 'Hauteur du foyer', 'Part de la hauteur de la façade.'],
    material: [choice('stone', 'veinedstone', 'plaster', 'planks', 'none'), 'stone', 'Matière', 'Pierre, marbre veiné, enduit, bois ou uni.'],
    color: [color, '#b9aa98', 'Couleur', 'Teinte de la façade.'],
    mantel: [bool, true, 'Manteau', 'Tablette de bois au-dessus du foyer.'],
    mantelColor: [color, '#7a4f30', 'Couleur du manteau', 'Teinte de la tablette.'],
    chimney: [num(0, 4, .1), 1.4, 'Conduit (m)', 'Hauteur du conduit au-dessus de la façade ; 0 : aucun.'],
    lit: [bool, true, 'Allumée', 'Flammes, braises et lumière du feu.'],
    flame: [num(.3, 2, .05), 1, 'Force du feu', 'Hauteur des flammes et puissance de la lumière.']
  }, { straight: 'Droite', arched: 'Cintrée', pointed: 'En pignon', arch: 'Voûté', square: 'Carré', round: 'Rond', gothic: 'Ogive', stone: 'Pierre', veinedstone: 'Marbre veiné', plaster: 'Enduit', planks: 'Bois', none: 'Uni' }),
  window: festive('Fenêtre', 'outdoor', 'Fenêtre de Noël à poser sur un mur ou une façade : forme, ouverture, vitrage, menuiserie, givre, rideaux, volets et décor.', {
    style: [choice(...WINDOW_SHAPES), 'classic', 'Forme', 'Forme de la fenêtre et découpage des petits bois.'],
    width: [num(.2, 8, .01), 1.1, 'Largeur (m)', 'Largeur de l’ouverture, en mètres.'],
    height: [num(.2, 6, .01), 1.4, 'Hauteur (m)', 'Hauteur de l’ouverture, en mètres (égale à la largeur pour une fenêtre ronde).'],
    frameWidth: [num(.02, .25, .01), .08, 'Épaisseur du cadre', 'Largeur du cadre autour de la vitre.'],
    frameColor: [color, '#f2ead8', 'Couleur du cadre', 'Peinture ou teinte du bois.'],
    frameDepth: [num(.05, .3, .01), WINDOW_DEFAULTS.frameDepth, 'Profondeur du cadre', 'Épaisseur du dormant, du mur vers la rue.'],
    material: [choice(...Object.keys(FRAME_MATERIALS)), 'paint', 'Matériau', 'Bois peint ou naturel, PVC, aluminium, acier ou métal.'],
    surround: [choice(...SURROUNDS), 'none', 'Encadrement', 'Moulure, pierre, brique ou bois autour de la fenêtre.'],
    opening: [choice(...WINDOW_OPENINGS), 'fixed', 'Ouverture', 'Façon dont la fenêtre s’ouvre.'],
    open: [num(0, 1, .01), 0, 'Ouvert', '0 : fermée ; 1 : ouverte en grand.'],
    hinge: [choice(...HINGES), 'left', 'Gonds', 'Côté des gonds d’un vantail unique.'],
    direction: [choice(...DIRECTIONS), 'in', 'Sens', 'Les battants s’ouvrent vers la pièce ou vers la rue.'],
    transom: [num(0, .45, .01), 0, 'Imposte', 'Part fixe au-dessus des vantaux.'],
    glassType: [choice(...GLASS_TYPES), 'clear', 'Vitrage', 'Clair, isolant, ancien, martelé, cannelé, dépoli, teinté, vitrail ou miroir.'],
    tintColor: [color, WINDOW_DEFAULTS.tintColor, 'Teinte du verre', 'Couleur du verre teinté.'],
    division: [choice(...WINDOW_DIVISIONS), 'auto', 'Petits bois', 'Découpage de la vitre.'],
    gridCols: [int(1, 12), 2, 'Carreaux en largeur', 'Pour le quadrillage, par vantail.'],
    gridRows: [int(1, 12), 3, 'Carreaux en hauteur', 'Pour le quadrillage, par vantail.'],
    view: [choice('warm', 'night', 'dark'), 'warm', 'Vue', 'Ce que montre la vitre : pièce éclairée, ciel de nuit ou obscurité.'],
    glow: [num(0, 4, .05), 1.2, 'Éclat', 'Luminosité de la pièce vue par la vitre.'],
    frost: [num(0, 1, .05), .6, 'Givre', 'Quantité de givre dans les coins de la vitre.'],
    curtains: [choice('none', 'velvet', 'linen', 'sheer'), 'none', 'Rideaux', 'Rideaux retenus par des embrasses, devant la fenêtre.'],
    curtainColor: [color, '#8c1d26', 'Couleur des rideaux', 'Teinte du tissu.'],
    shutters: [bool, false, 'Volets', 'Deux volets, ouverts ou fermés.'],
    shutterStyle: [choice(...SHUTTER_STYLES), 'louvered', 'Type de volets', 'Persiennes, pleins ou planches.'],
    shutterOpen: [num(0, 1, .01), 1, 'Volets ouverts', '1 : rabattus sur le mur ; 0 : fermés.'],
    shutterColor: [color, '#2f5d46', 'Couleur des volets', 'Peinture des volets.'],
    sill: [bool, true, 'Rebord', 'Appui de fenêtre sous le cadre.'],
    sillSnow: [bool, true, 'Neige sur le rebord', 'Bourrelet de neige sur l’appui.'],
    decor: [choice('none', 'wreath', 'garland', 'lights', 'candles', 'flakes'), 'none', 'Décor', 'Couronne, guirlande, ampoules, bougies ou flocons.']
  }, { ...WINDOW_SHAPE_LABELS, ...WINDOW_OPENING_LABELS, ...GLASS_LABELS, ...FRAME_MATERIAL_LABELS, ...DIVISION_LABELS, ...SURROUND_LABELS, ...HINGE_LABELS, ...DIRECTION_LABELS, ...SHUTTER_STYLE_LABELS,
    warm: 'Pièce éclairée', night: 'Nuit étoilée', dark: 'Éteinte', none: 'Aucun', auto: 'Selon la forme', velvet: 'Velours', linen: 'Lin', sheer: 'Voilage',
    wreath: 'Couronne', garland: 'Guirlande de sapin', lights: 'Ampoules', candles: 'Bougies', flakes: 'Flocons' }),
  glazing: festive('Baie vitrée', 'outdoor', 'Baie ou porte à quatre coins libres, à poser sur une façade : carreaux, cadre et pièce éclairée ; le haut peut suivre la pente du toit.', {
    points: [{ type: 'path' }, [], 'Coins', 'Bas gauche, haut gauche, haut droit, bas droit, relatifs à la position ; vide : baie droite.'],
    cols: [int(1, 12), 2, 'Carreaux en largeur', 'Nombre de vitres côte à côte.'],
    rows: [int(1, 8), 1, 'Carreaux en hauteur', 'Nombre de rangées de vitres.'],
    frameWidth: [num(.02, .25, .01), .08, 'Épaisseur du cadre', 'Largeur du cadre et des meneaux.'],
    frameColor: [color, '#1d1f24', 'Couleur du cadre', 'Peinture ou métal du cadre.'],
    material: [choice(...Object.keys(FRAME_MATERIALS)), 'paint', 'Matériau', 'Matière du cadre.'],
    glassType: [choice(...GLASS_TYPES), 'clear', 'Vitrage', 'Vitrage, quand la pièce construite se voit à travers.'],
    view: [choice('warm', 'room', 'photo', 'outdoor', 'night', 'dark'), 'warm', 'Vue', 'Ce que montre la vitre.'],
    glow: [num(0, 4, .05), 1.3, 'Éclat', 'Luminosité de la pièce vue par la vitre.'],
    variant: [int(0, 40), 0, 'Intérieur', 'Choisit la pièce peinte derrière la vitre.'],
    door: [bool, false, 'Porte pleine', 'Panneau plein au lieu d’une vitre.'],
    doorColor: [color, '#3a2a20', 'Couleur de la porte', 'Teinte du panneau.']
  }, { ...GLASS_LABELS, ...FRAME_MATERIAL_LABELS, warm: 'Pièce éclairée', room: 'Pièce en profondeur', outdoor: 'Paysage enneigé', night: 'Nuit étoilée', dark: 'Éteinte' }),
  wreath: festive('Couronne', 'outdoor', 'Couronne de Noël à accrocher à une porte, un mur ou une cheminée.', {
    style: [choice('fir', 'berries', 'eucalyptus', 'golden', 'spruce', 'pine', 'ivy', 'olive', 'laurel', 'magnolia', 'boxwood', 'mixed'), 'fir', 'Style', 'Feuillage et ornements de la couronne.'],
    fullness: [num(.3, 2.5, .05), 1, 'Épaisseur du feuillage', 'Densité des rameaux.'],
    frost: [num(0, 1, .05), 0, 'Givre', 'Part des rameaux blanchis.'],
    decor: [{ type: 'set', values: GARLAND_DECOR }, [], 'Décors', 'Ajoutés à la couronne : nœuds, ruban, agrumes, cloches, étoiles…'],
    decorColors: [{ type: 'colors' }, [], 'Couleurs des décors', 'Boules, nœuds, ruban, fleurs et perles ; vide : teintes traditionnelles.'],
    ornaments: [bool, true, 'Ornements d’origine', 'Boules ou baies et pommes de pin du style.'],
    diameter: [num(.2, 2, .05), .6, 'Diamètre (m)', 'Diamètre de la couronne, en mètres.'],
    bow: [bool, true, 'Nœud', 'Grand nœud en bas de la couronne.'],
    bowColor: [color, '#a5141f', 'Couleur du nœud', 'Teinte du ruban.'],
    lights: [bool, true, 'Ampoules', 'Petites ampoules dans le feuillage.']
  }, { ...GARLAND_LABELS, fir: 'Sapin et boules', berries: 'Baies de houx', eucalyptus: 'Eucalyptus', golden: 'Dorée' }),
  stocking: festive('Chaussette de Noël', 'indoor', 'Chaussette en laine à suspendre sous le manteau de la cheminée.', {
    height: [num(.2, 1.2, .01), .5, 'Hauteur (m)', 'Hauteur de la chaussette.'],
    color: [color, '#a5141f', 'Couleur', 'Teinte de la laine.'],
    cuffColor: [color, '#f2ead8', 'Revers', 'Teinte du revers et des motifs.'],
    pattern: [choice('plain', 'striped', 'dotted', 'flake'), 'striped', 'Motif', 'Motif tricoté.']
  }, { plain: 'Uni', striped: 'Rayures', dotted: 'Pois', flake: 'Flocon' }),
  nutcracker: festive('Casse-noisette', 'indoor', 'Soldat casse-noisette en bois peint.', {
    height: [num(.15, 1.8, .01), .5, 'Hauteur (m)', 'Hauteur totale, coiffe comprise.'],
    coatColor: [color, '#a5141f', 'Uniforme', 'Couleur de la veste.'],
    hatColor: [color, '#1b2a55', 'Coiffe', 'Couleur du shako.']
  }),
  stringlights: festive('Guirlande à tendre', 'outdoor', 'Guirlande lumineuse tendue en festons, avec ou sans branches de sapin.', {
    length: [num(.5, 12, .1), 3, 'Longueur (m)', 'Distance entre les deux extrémités.'],
    sag: [num(0, 1.5, .01), .25, 'Retombée (m)', 'Creux de chaque feston.'],
    swags: [int(1, 12), 3, 'Festons', 'Nombre de festons.'],
    density: [num(2, 20, .5), 9, 'Ampoules par mètre', 'Densité des ampoules.'],
    colors: [choice('warm', 'multicolor', 'cold', 'candy', 'custom'), 'warm', 'Couleurs', 'Teinte des ampoules.'],
    bulbColor: [color, '#ffd23a', 'Couleur libre', 'Utilisée avec la teinte « Couleur libre ».'],
    blink: [choice(...BLINKS), 'scene', 'Clignotement', 'Rythme propre à cette guirlande.'],
    speed: [num(.2, 4, .1), 1, 'Vitesse', 'Vitesse du clignotement.'],
    points: [{ type: 'path' }, [], 'Tracé', 'Points d’accroche, relatifs à la position ; vide : guirlande droite.'],
    program: [{ type: 'path', of: 'program' }, null, 'Mon programme', 'Programme de clignotement dessiné case par case.'],
    segments: [{ type: 'path', of: 'segments' }, [], 'Segments', 'Forme, couleur et clignotement propres à chaque morceau du tracé.'],
    bulb: [choice(...BULB_SHAPES), 'mini', 'Forme des ampoules', 'Petites ampoules, globes, étoiles, glaçons ou grosses ampoules rétro.'],
    greenery: [bool, false, 'Feuillage', 'Habille le fil de branches.'],
    foliage: [choice(...FOLIAGE_SPECIES), 'fir', 'Essence du feuillage', 'Sapin, épicéa, pin, cèdre, houx, lierre, gui, eucalyptus…'],
    fullness: [num(.2, 3, .05), 1, 'Épaisseur du feuillage', 'Densité des rameaux.'],
    foliageSize: [num(.4, 2.5, .05), 1, 'Taille des rameaux', 'Longueur de chaque rameau.'],
    foliageTint: [color, '#ffffff', 'Teinte du feuillage', 'Colore les feuilles (blanc : couleurs naturelles).'],
    frost: [num(0, 1, .05), 0, 'Givre', 'Part des rameaux blanchis.'],
    decor: [{ type: 'set', values: GARLAND_DECOR }, [], 'Décors', 'Boules, nœuds, ruban, pommes de pin, baies, agrumes, cloches, étoiles…'],
    decorDensity: [num(.2, 3, .05), 1, 'Abondance des décors', 'Nombre de décors par mètre.'],
    decorSize: [num(.4, 2.5, .05), 1, 'Taille des décors', 'Taille de chaque décor.'],
    decorColors: [{ type: 'colors' }, [], 'Couleurs des décors', 'Boules, nœuds, ruban, fleurs et perles ; vide : teintes traditionnelles.'],
    lit: [bool, true, 'Ampoules', 'Décochez pour une guirlande purement végétale.'],
    palette: [{ type: 'colors' }, [], 'Suite de couleurs', 'Avec « Couleur libre » : les ampoules suivent cet ordre.'],
    bulbSize: [num(.3, 3, .05), 1, 'Taille des ampoules', 'Grosseur des ampoules.'],
    glow: [num(0, 3, .05), 1, 'Éclat des ampoules', 'Puissance de la lumière.'],
    halo: [num(0, 3, .05), 1, 'Halo', 'Voile de lumière autour des ampoules.'],
    hang: [num(0, .8, .01), 0, 'Pendants (m)', 'Fils qui laissent pendre les ampoules.'],
    sockets: [bool, true, 'Douilles', 'Culot de chaque ampoule.'],
    wire: [choice(...WIRE_STYLES), 'single', 'Fil', 'Simple, torsadé, corde ou invisible.'],
    wireColor: [color, '#1c2a1e', 'Couleur du fil', 'Teinte du câble et des douilles.'],
    wireWidth: [num(.4, 3, .05), 1, 'Épaisseur du fil', 'Grosseur du câble.']
  }, { warm: 'Blanc chaud', multicolor: 'Multicolore', cold: 'Blanc froid', candy: 'Rouge et blanc', custom: 'Couleur libre', scene: 'Comme la scène', blink: 'Tout clignote', alternate: 'Une sur deux', chase: 'Chenillard', wave: 'Vague', steady: 'Toujours allumée', jump: 'Lumière qui saute', sparkle: 'Scintillement', breathe: 'Respiration', flicker: 'Flamme vacillante', comet: 'Comète', ripple: 'Ondes', program: 'Mon programme', mini: 'Mini', globe: 'Globe', star: 'Étoile', icicle: 'Glaçon', retro: 'Rétro', ...GARLAND_LABELS }),
  lightdecor: festive('Décor lumineux', 'outdoor', 'Décors illuminés : sapins, renne, ange, flocon, rideaux, lanternes, balises et plus.', {
    item: [choice('conetree', 'polytree', 'bush', 'curtain', 'iciclelights', 'wiredeer', 'snowflake', 'wireangel', 'comet', 'globes', 'paperlanterns', 'luminaries', 'stakes', 'candles', 'fireflies', 'moon', 'lightgifts'), 'conetree', 'Modèle', 'Objet affiché.'],
    colors: [choice('warm', 'cold', 'gold', 'multicolor', 'candy', 'ice'), 'warm', 'Couleurs', 'Teinte des ampoules.'],
    size: [num(.3, 3, .05), 1, 'Taille', 'Taille relative.'],
    snow: [bool, false, 'Neige', 'Neige au pied du décor.']
  }, { conetree: 'Sapin lumineux en spirale', polytree: 'Sapin géométrique', bush: 'Buisson illuminé', curtain: 'Rideau lumineux', iciclelights: 'Stalactites lumineuses', wiredeer: 'Renne lumineux', snowflake: 'Flocon lumineux', wireangel: 'Ange lumineux', comet: 'Étoile filante', globes: 'Boules lumineuses', paperlanterns: 'Lanternes en papier', luminaries: 'Sacs lumineux', stakes: 'Balises d’allée', candles: 'Bougies géantes', fireflies: 'Nuée de lucioles', moon: 'Croissant de lune', lightgifts: 'Paquets lumineux', warm: 'Blanc chaud', cold: 'Blanc froid', gold: 'Doré', multicolor: 'Multicolore', candy: 'Rouge et blanc', ice: 'Glace' }),
  yarddecor: festive('Décoration de fête', 'outdoor', 'Objets de jardin et de fête : cadeaux, jouets, animaux, tonneaux, puits, boule à neige et plus.', {
    item: [choice('giftpile', 'baubles', 'topiary', 'pottedfir', 'barrel', 'crate', 'milkcan', 'firewood', 'birdhouse', 'signpost', 'skis', 'skates', 'shovel', 'rockinghorse', 'train', 'drum', 'penguin', 'owl', 'rabbit', 'santasack', 'snowglobe', 'wheelbarrow', 'well', 'hay', 'bells', 'gingerbread', 'adventwreath', 'cocoa', 'books', 'pinecones', 'mushrooms', 'boots', 'squirrel', 'hedgehog', 'fawn', 'tit'), 'giftpile', 'Modèle', 'Objet affiché.'],
    color: [color, '#a5141f', 'Couleur', 'Couleur principale de l’objet.'],
    accent: [color, '#c9932e', 'Couleur d’accent', 'Seconde couleur.'],
    size: [num(.3, 3, .05), 1, 'Taille', 'Taille relative.'],
    snow: [bool, false, 'Neige', 'Neige au pied de l’objet.']
  }, { giftpile: 'Pile de cadeaux', baubles: 'Boules géantes', topiary: 'Buis en spirale', pottedfir: 'Petit sapin en pot', barrel: 'Tonneau garni', crate: 'Caisse de pommes', milkcan: 'Bidon à lait fleuri', firewood: 'Panier de bûches', birdhouse: 'Nichoir sur piquet', signpost: 'Poteau du pôle Nord', skis: 'Skis et bâtons', skates: 'Patins à glace suspendus', shovel: 'Pelle à neige', rockinghorse: 'Cheval à bascule', train: 'Petit train de bois', drum: 'Tambour', penguin: 'Pingouin', owl: 'Chouette sur sa bûche', rabbit: 'Lapin des neiges', santasack: 'Hotte du Père Noël', snowglobe: 'Boule à neige géante', wheelbarrow: 'Brouette de sapins', well: 'Puits à souhaits', hay: 'Bottes de paille', bells: 'Cloches suspendues', gingerbread: 'Maison en pain d’épices', adventwreath: 'Couronne de l’Avent', cocoa: 'Chocolat chaud et biscuits', books: 'Pile de livres de contes', pinecones: 'Panier de pommes de pin', mushrooms: 'Champignons des bois', boots: 'Bottes fleuries', squirrel: 'Écureuil à la noisette', hedgehog: 'Hérisson', fawn: 'Faon', tit: 'Mésange charbonnière', warm: 'Blanc chaud', cold: 'Blanc froid', gold: 'Doré', multicolor: 'Multicolore', candy: 'Rouge et blanc', ice: 'Glace' }),
  horizon: festive('Ciel et lointains', 'outdoor', 'Vrai ciel (crépuscule, heure bleue, nuit, aube, jour) et massifs enneigés à l’horizon.', {
    mood: [choice('twilight', 'dusk', 'blueHour', 'night', 'dawn', 'day'), 'blueHour', 'Heure', 'Couleurs du ciel.'],
    mountains: [bool, true, 'Massifs', 'Montagnes enneigées au loin.'],
    relief: [choice('alpine', 'foothills', 'needles'), 'alpine', 'Type de montagnes', 'Sommets alpins, collines ou aiguilles.'],
    ...mountainFields,
    moon: [num(0, 2, .1), .8, 'Lune', 'Éclat de la lune.'],
    light: [num(0, 3, .1), 1.4, 'Lumière du ciel', 'Éclairage donné à la scène.'],
    custom: [bool, false, 'Couleurs libres', 'Remplace les couleurs de l’heure par les trois teintes ci-dessous.'],
    zenithColor: [color, '#27446f', 'Haut du ciel', 'Couleur au zénith (avec « Couleurs libres »).'],
    horizonColor: [color, '#66739c', 'Horizon', 'Couleur du bas du ciel.'],
    glowColor: [color, '#8a6a74', 'Lueur', 'Bande claire au ras de l’horizon.']
  }, { ...mountainValues, alpine: 'Sommets alpins', foothills: 'Collines ondulées', needles: 'Aiguilles rocheuses', twilight: 'Crépuscule violet', dusk: 'Crépuscule', blueHour: 'Heure bleue', night: 'Nuit', dawn: 'Aube', day: 'Jour' }),
  icelake: festive('Lac', 'outdoor', 'Étendue de glace ou d’eau calme qui reflète la scène : maison, arbres et lumières.', {
    surface: [choice('ice', 'water'), 'ice', 'Surface', 'Glace vive ou eau calme.'],
    shape: [choice('rectangle', 'oval'), 'rectangle', 'Contour', 'Forme de la rive.'],
    shore: [{ type: 'path' }, [], 'Rive tracée', 'Points [x, z, 0] de la berge, relatifs au lac : remplace le contour et pose pierres et neige.'],
    side: [choice('front', 'right', 'left', 'outline'), 'front', 'Côté de l’eau', 'Avec une rive tracée : le côté où s’étend l’eau, ou « contour » si la rive est le tour complet du lac.'],
    width: [num(4, 80, .5), 40, 'Largeur (m)', 'Largeur du lac.'],
    depth: [num(4, 80, .5), 20, 'Profondeur (m)', 'Profondeur du lac.'],
    color: [color, '#24344c', 'Teinte', 'Couleur de la glace ou de l’eau.'],
    reflection: [num(0, 1, .05), .75, 'Reflet', '0 : surface mate ; 1 : miroir.'],
    dust: [num(0, 1, .05), .25, 'Neige sur la glace', 'Plaques de neige soufflée (glace).'],
    frost: [num(0, 1, .05), 0, 'Givre', 'Trouble les reflets.'],
    scratches: [num(0, 1, .05), 0, 'Traces de patins', 'Rayures laissées par les patineurs (glace).'],
    ...waterFields(),
    shoreIce: [num(0, 1, .05), .35, 'Glace de rive', 'Plaque mince le long des berges (eau).'],
    floats: [num(0, 1, .05), .15, 'Neige à la dérive', 'Paquets de neige et plaques de glace qui flottent (eau).'],
    rocks: [int(0, 40), 0, 'Rochers', 'Blocs coiffés de neige qui émergent de l’eau.']
  }, { ice: 'Glace', water: 'Eau', rectangle: 'Rectangle', oval: 'Ovale', front: 'Devant', right: 'Droite', left: 'Gauche', outline: 'Contour' }),
  river: festive('Rivière', 'outdoor', 'Eau courante : elle contourne les rochers, passe sur les pierres et tombe en cascade, entre des berges de neige.', {
    points: [{ type: 'path' }, [], 'Cours tracé', 'Points [x, 0, z] de l’amont vers l’aval, relatifs à la rivière ; vide : méandre selon la longueur.'],
    length: [num(4, 60, .5), 14, 'Longueur (m)', 'Longueur du cours, sans tracé.'],
    width: [num(.6, 12, .1), 3, 'Largeur (m)', 'Largeur moyenne du lit.'],
    curve: [num(0, 1, .05), .5, 'Méandres', 'Sinuosité du cours, sans tracé.'],
    speed: [num(0, 2.5, .05), .7, 'Courant (m/s)', '0 : eau dormante ; 2 : torrent.'],
    rocks: [int(0, 40), 12, 'Rochers', 'Blocs émergés et pierres noyées.'],
    rockSize: [num(.3, 2, .05), 1, 'Taille des rochers', 'Grosseur relative des blocs.'],
    drop: [num(0, 2, .05), 0, 'Cascade (m)', 'Hauteur de la chute ; 0 : sans cascade.'],
    dropAt: [num(.15, .85, .01), .45, 'Place de la cascade', 'De l’amont (0) à l’aval (1).'],
    ice: [num(0, 1, .05), .4, 'Glace de rive', 'Plaque mince là où l’eau est lente.'],
    floats: [num(0, 1, .05), .35, 'Neige à la dérive', 'Paquets de neige et plaques de glace emportés.'],
    banks: [bool, true, 'Berges', 'Pierre mouillée et bourrelets de neige le long du cours.'],
    snow: [bool, true, 'Neige sur les rochers', 'Calottes de neige.'],
    color: [color, '#14262e', 'Teinte', 'Couleur de l’eau profonde.'],
    reflection: [num(0, 1, .05), .4, 'Reflet', '0 : on voit le fond ; 1 : miroir.'],
    seed: [int(1, 999), 7, 'Variante', 'Change le tracé et la place des rochers.'],
    ...waterFields({ omit: ['windAngle', 'swell'], defaults: { glitter: .8 } })
  }),
  house: festive('Maison de village', 'outdoor', 'Maison sous la neige : toit à deux pans, stalactites, porte à couronne et fenêtres éclairées.', {
    architecture: [choice('cottage', 'colombage', 'brick', 'stone', 'chalet', 'cabin', 'manor', 'shop', 'chapel'), 'cottage', 'Architecture', 'Style de la maison : matériaux, toiture et détails.'],
    tint: [color, '#ffffff', 'Teinte des matériaux', 'Teinte multipliée sur la brique, la pierre et le bois (blanc : couleurs d’origine).'],
    width: [num(2, 7, .1), 3, 'Largeur (m)', 'Largeur de la façade.'],
    depth: [num(1.5, 5, .1), 2.4, 'Profondeur (m)', 'Profondeur de la maison.'],
    stories: [int(1, 3), 2, 'Étages', 'Nombre de niveaux.'],
    wallColor: [color, '#e8d3b0', 'Façade', 'Couleur des murs enduits (cottage, colombages, boutique).'],
    roofColor: [color, '#ffffff', 'Toit', 'Teinte de la couverture (blanc : couleur d’origine).'],
    doorColor: [color, '#2f5d46', 'Porte', 'Couleur de la porte.'],
    lit: [bool, true, 'Fenêtres allumées', 'Éclaire les fenêtres.'],
    interior: [bool, true, 'Intérieur visible', 'Pièces construites et meublées, visibles à travers des vitres transparentes.'],
    furnished: [bool, true, 'Meublée', 'Meubles d’origine de la maison, tant qu’ils ne sont pas devenus des objets de la scène.'],
    detail: [bool, false, 'Intérieur détaillé', 'Vraies lampes dans les pièces et sapin décoré. Plus lent quand beaucoup de maisons l’ont.'],
    glassColor: [color, '#cfe2f2', 'Teinte des vitres', 'Couleur du verre.'],
    glassTint: [num(0, .85, .01), .1, 'Force de la teinte', 'De 0 (verre clair) à 0,85 (verre presque opaque).'],
    snow: [bool, true, 'Neige', 'Toit enneigé et stalactites.'],
    snowDepth: [num(.3, 2.5, .1), 1, 'Épaisseur de la neige', 'Couche sur le toit, les rebords et au pied de la maison.']
  }, { cottage: 'Cottage enduit', colombage: 'Maison à colombages', brick: 'Maison de brique', stone: 'Longère de pierre', chalet: 'Chalet à balcon', cabin: 'Cabane en rondins', manor: 'Manoir', shop: 'Boutique à auvent', chapel: 'Chapelle' }),
  reindeer: festive('Renne', 'outdoor', 'Renne décoratif à bois ramifiés, collier et grelot.', {
    height: [num(.3, 2.5, .05), 1.3, 'Hauteur (m)', 'Hauteur, bois compris.'],
    finish: [choice('wood', 'white', 'gold'), 'wood', 'Finition', 'Pelage brun, blanc ou métal doré.'],
    redNose: [bool, false, 'Nez rouge', 'Nez lumineux.']
  }, { wood: 'Brun', white: 'Blanc', gold: 'Doré' }),
  streetlamp: festive('Réverbère', 'outdoor', 'Réverbère ancien en fonte avec sa lanterne.', {
    style: [choice('classic', 'crook', 'globe'), 'classic', 'Style', 'Lanterne à six pans, crosse à lanterne suspendue ou globe de verre.'],
    height: [num(1.2, 4.5, .05), 2.6, 'Hauteur (m)', 'Hauteur totale.'],
    metal: [color, '#20252a', 'Métal', 'Couleur de la fonte.'],
    lit: [bool, true, 'Allumé', 'Allume la lanterne.'],
    lightColor: [color, '#ffb866', 'Couleur de la lumière', 'Teinte de la lumière.'],
    glow: [num(0, 3, .05), 1, 'Lueur', 'Puissance de la lumière portée (0 : aucune, plus léger à calculer).'],
    snow: [bool, true, 'Neige', 'Neige sur le chapeau.']
  }, { classic: 'Lanterne ancienne', crook: 'Crosse', globe: 'Globe' }),
  fence: festive('Clôture', 'outdoor', 'Barrière en piquets de bois coiffés de neige.', {
    style: [choice('picket', 'rail', 'iron'), 'picket', 'Style', 'Piquets en pointe, lisses de ranch ou grille de fer.'],
    length: [num(.5, 10, .1), 3, 'Longueur (m)', 'Longueur de la clôture.'],
    height: [num(.3, 1.6, .05), .7, 'Hauteur (m)', 'Hauteur des piquets.'],
    color: [color, '#6b4a30', 'Bois', 'Teinte du bois.'],
    snow: [bool, true, 'Neige', 'Capuchons de neige.']
  }, { picket: 'Piquets', rail: 'Lisses de ranch', iron: 'Grille de fer' })
});

// Décorations extérieures (src/props-outdoor.js).
const bulbColors = [choice('warm', 'multicolor', 'cold', 'candy'), 'warm', 'Couleurs', 'Teinte des ampoules.'];
Object.assign(ELEMENT_TYPES, {
  lightarch: festive('Arche lumineuse', 'outdoor', 'Arche illuminée à placer au-dessus d’une allée ou d’une entrée.', {
    width: [num(.8, 5, .05), 2, 'Largeur (m)', 'Écartement des deux pieds.'],
    height: [num(1, 4, .05), 2.4, 'Hauteur (m)', 'Hauteur au sommet.'],
    colors: bulbColors,
    greenery: [bool, true, 'Branches de sapin', 'Habille l’arche de branches.']
  }, { warm: 'Blanc chaud', multicolor: 'Multicolore', cold: 'Blanc froid', candy: 'Rouge et blanc' }),
  candycane: festive('Sucre d’orge géant', 'outdoor', 'Sucre d’orge planté dans la neige, pour border une allée.', {
    height: [num(.3, 2.5, .05), 1, 'Hauteur (m)', 'Hauteur totale.'],
    color: [color, '#c4121f', 'Couleur des rayures', 'Teinte qui alterne avec le blanc.'],
    snow: [bool, true, 'Neige', 'Petit tas de neige au pied.'],
    lit: [bool, false, 'Lumineux', 'Fait briller légèrement le sucre d’orge.']
  }),
  lightstar: festive('Étoile lumineuse', 'outdoor', 'Étoile éclairée, sur piquet ou à accrocher à une façade.', {
    size: [num(.2, 2, .05), .6, 'Taille (m)', 'Diamètre de l’étoile.'],
    points: [int(4, 10), 5, 'Branches', 'Nombre de branches.'],
    color: [color, '#ffc861', 'Couleur', 'Teinte de la lumière.'],
    glow: [num(0, 4, .05), 1.6, 'Éclat', 'Luminosité de l’étoile.'],
    snow: [bool, false, 'Neige', 'Neige posée sur les branches.'],
    stake: [num(0, 2, .05), .5, 'Piquet (m)', 'Hauteur du piquet (0 : sans piquet).']
  }),
  frontdoor: festive('Porte d’entrée', 'outdoor', 'Porte en bois avec son encadrement, son seuil, une couronne et une guirlande.', {
    width: [num(.7, 1.8, .05), 1, 'Largeur (m)', 'Largeur du battant.'],
    height: [num(1.6, 2.8, .05), 2.1, 'Hauteur (m)', 'Hauteur du battant.'],
    color: [color, '#7d1f24', 'Couleur de la porte', 'Peinture du battant.'],
    frameColor: [color, '#e9e1d0', 'Encadrement', 'Couleur du cadre.'],
    wreath: [bool, true, 'Couronne', 'Couronne de sapin sur la porte.'],
    garland: [bool, true, 'Guirlande', 'Guirlande lumineuse autour de l’encadrement.']
  }),
  mailbox: festive('Boîte aux lettres', 'outdoor', 'Boîte aux lettres au Père Noël, avec sa lettre et son drapeau.', {
    style: [choice('tunnel', 'pillar', 'house'), 'tunnel', 'Style', 'Boîte cintrée sur potence, borne postale ou petite maison.'],
    height: [num(.6, 1.8, .05), 1.15, 'Hauteur (m)', 'Hauteur de la boîte.'],
    color: [color, '#a5141f', 'Couleur', 'Peinture de la boîte.'],
    snow: [bool, true, 'Neige', 'Neige sur le dessus.']
  }, { tunnel: 'Boîte cintrée', pillar: 'Borne postale', house: 'Petite maison' }),
  bench: festive('Banc', 'outdoor', 'Banc de jardin en bois et fonte.', {
    style: [choice('slats', 'log', 'plain'), 'slats', 'Style', 'Lattes et fonte, demi-rondin ou bois massif sans dossier.'],
    width: [num(.8, 2.6, .05), 1.5, 'Largeur (m)', 'Longueur de l’assise.'],
    wood: [color, '#7a5230', 'Bois', 'Teinte des lattes.'],
    snow: [bool, true, 'Neige', 'Neige posée sur l’assise.']
  }, { slats: 'Lattes et fonte', log: 'Demi-rondin', plain: 'Bois massif' }),
  brazier: festive('Braséro', 'outdoor', 'Braséro en fer sur trois pieds, avec ses flammes.', {
    style: [choice('drum', 'bowl', 'cage'), 'drum', 'Style', 'Cuve sur trois pieds, vasque ou panier à barreaux.'],
    metal: [color, '#26221f', 'Métal', 'Couleur du métal.'],
    size: [num(.3, 1.5, .05), .7, 'Taille (m)', 'Taille du braséro.'],
    lit: [bool, true, 'Allumé', 'Allume le feu.'],
    smoke: [bool, false, 'Fumée', 'Fumée au-dessus du feu : à cocher pour un braséro dehors.'],
    glow: [num(0, 3, .05), 1, 'Lueur', 'Puissance de la lumière portée (0 : aucune, plus léger à calculer).']
  }, { drum: 'Cuve', bowl: 'Vasque', cage: 'Panier à barreaux' }),
  icicles: festive('Stalactites', 'outdoor', 'Rangée de stalactites à accrocher au bord d’un toit ou d’un rebord.', {
    length: [num(.3, 8, .1), 2, 'Longueur (m)', 'Longueur de la rangée.'],
    drop: [num(.05, 1, .01), .3, 'Longueur des pointes (m)', 'Longueur des plus grandes stalactites.'],
    density: [num(3, 25, .5), 11, 'Pointes par mètre', 'Densité de la rangée.'],
    snow: [bool, true, 'Neige', 'Bourrelet de neige au-dessus.']
  }),
  marketstall: festive('Étal de marché', 'outdoor', 'Chalet ouvert de marché de Noël : auvent rayé, comptoir garni et lumières.', {
    width: [num(1.2, 4, .05), 2, 'Largeur (m)', 'Largeur de l’étal.'],
    awning: [color, '#a5141f', 'Auvent', 'Couleur des bandes, en alternance avec le blanc.'],
    lights: [bool, true, 'Lumières', 'Guirlande sous l’auvent.'],
    snow: [bool, true, 'Neige', 'Neige sur l’auvent.']
  })
});

// Collections : charpente, portes, mobilier, cadeaux et objets de table, construits à partir des tables de element-collections.js.
const LIGHT_COLORS = { warm: 'Blanc chaud', cold: 'Blanc froid', gold: 'Or', multicolor: 'Multicolore', candy: 'Rouge et blanc' };
Object.assign(ELEMENT_TYPES, {
  timber: festive('Poutre et charpente', 'structure', 'Pièce de charpente en bois : poutres, poteaux, fermes, plafonds à solives, colombages et pergolas, avec décor de fête.', {
    item: [choice(...Object.keys(TIMBERS)), 'beam', 'Modèle', 'Type de pièce de charpente.'],
    width: [num(.3, 8, .05), 3, 'Longueur (m)', 'Longueur de la pièce, en mètres.'],
    height: [num(.4, 6, .05), 2.6, 'Hauteur (m)', 'Hauteur de la pièce ou du portique, en mètres.'],
    depth: [num(.3, 6, .05), 2, 'Profondeur (m)', 'Profondeur de la structure, en mètres.'],
    section: [num(.06, .4, .01), .18, 'Épaisseur du bois (m)', 'Épaisseur du bois de la poutre ou du poteau.'],
    wood: [choice(...Object.keys(WOOD_LABELS)), 'oak', 'Bois', 'Essence et teinte du bois.'],
    panel: [color, '#e8dfcc', 'Torchis', 'Couleur du torchis entre les colombages.'],
    decor: [choice('none', 'garland', 'lights', 'both'), 'none', 'Décor', 'Guirlande de sapin, lumières, ou les deux.'],
    colors: [choice('warm', 'cold', 'gold', 'multicolor', 'candy'), 'warm', 'Couleurs', 'Teinte des ampoules.'],
    snow: [bool, false, 'Neige', 'Neige posée sur les parties horizontales.']
  }, { ...TIMBERS, ...WOOD_LABELS, none: 'Aucun', garland: 'Guirlande de sapin', lights: 'Lumières', both: 'Guirlande et lumières', ...LIGHT_COLORS }),
  door: festive('Porte', 'structure', 'Porte en bois ou peinte, avec son encadrement, sa couronne et sa lumière, entrouvrable.', {
    item: [choice(...Object.keys(DOORS)), 'panel4', 'Modèle', 'Type de porte.'],
    width: [num(.6, 3.4, .05), 1.35, 'Largeur (m)', 'Largeur du battant.'],
    height: [num(1.6, 4.5, .05), 3, 'Hauteur (m)', 'Hauteur du battant.'],
    open: [num(0, 90, 1), 0, 'Ouverture (°)', 'Angle d’ouverture du battant : 0 pour une porte fermée.'],
    wood: [choice(...Object.keys(WOOD_LABELS)), 'oak', 'Bois', 'Essence du bois, quand la porte n’est pas peinte.'],
    painted: [bool, false, 'Peinte', 'Peint la porte dans la couleur choisie au lieu du bois.'],
    color: [color, '#7d1f24', 'Couleur de la porte', 'Peinture du battant, quand la porte est peinte.'],
    frameColor: [color, '#e9e1d0', 'Couleur de l’encadrement', 'Peinture du cadre et du seuil, quand la porte est peinte.'],
    lit: [bool, true, 'Lumière derrière', 'Lumière chaude derrière la porte, visible par les vitres.'],
    wreath: [bool, true, 'Couronne', 'Couronne de sapin sur le battant.'],
    garland: [bool, false, 'Guirlande', 'Guirlande lumineuse autour de l’encadrement.'],
    colors: [choice('warm', 'cold', 'gold', 'multicolor', 'candy'), 'warm', 'Couleurs', 'Teinte des ampoules de la guirlande.'],
    snow: [bool, false, 'Neige', 'Neige posée sur le haut de l’encadrement.']
  }, { ...DOORS, ...WOOD_LABELS, ...LIGHT_COLORS }),
  furniture: festive('Meuble', 'indoor', 'Meuble ou objet de salon : fauteuil, canapé, table, rangement, lampe, avec tissus et décor de fête.', {
    item: [choice(...Object.keys(FURNITURE)), 'armchair', 'Modèle', 'Type de meuble ou d’objet.'],
    wood: [choice(...Object.keys(WOOD_LABELS)), 'walnut', 'Bois', 'Essence du bois.'],
    fabric: [choice('linen', 'knit', 'velvet', 'leather'), 'linen', 'Tissu', 'Étoffe des assises et des coussins.'],
    color: [color, '#7d2626', 'Couleur du tissu', 'Teinte principale de l’étoffe.'],
    accent: [color, '#e6d8b8', 'Couleur d’accent', 'Couleur des coussins et des passepoils.'],
    size: [num(.5, 2.5, .05), 1.5, 'Taille', 'Échelle du meuble.'],
    lit: [bool, true, 'Lumière', 'Lampe ou bougie éclairant le meuble, quand il en a une.'],
    festive: [bool, true, 'Décor de fête', 'Coussins et guirlande de Noël.'],
    wear: [num(0, 1, .05), 0, 'Usure', 'Salissures, zones ternies et éraflures (0 = neuf).']
  }, { ...FURNITURE, ...WOOD_LABELS, linen: 'Lin', knit: 'Maille', velvet: 'Velours', leather: 'Cuir' }),
  present: festive('Cadeau à composer', 'gifts', 'Paquet cadeau dont on choisit la forme, le papier, le nœud et le ruban.', {
    item: [choice(...Object.keys(PRESENTS)), 'cube', 'Forme', 'Forme de la boîte ou du paquet.'],
    paper: [choice(...Object.keys(PAPERS)), 'stripes', 'Papier', 'Motif du papier d’emballage.'],
    bow: [choice('satin', 'rosette', 'pompom', 'twine', 'sprig', 'none'), 'satin', 'Nœud', 'Décor noué sur le paquet.'],
    color: [color, '#a3131d', 'Couleur du papier', 'Couleur principale du papier.'],
    accent: [color, '#f4ead2', 'Couleur d’accent', 'Seconde couleur du motif.'],
    ribbon: [color, '#c9932e', 'Couleur du ruban', 'Couleur du ruban et du nœud.'],
    size: [num(.3, 3, .05), 1.3, 'Taille (m)', 'Côté du paquet, en mètres.'],
    tag: [bool, true, 'Étiquette', 'Petite étiquette attachée au ruban.'],
    snow: [bool, false, 'Neige', 'Neige posée sur le paquet.']
  }, { ...PRESENTS, ...PAPERS, satin: 'Satin', rosette: 'Rosette', pompom: 'Pompon', twine: 'Ficelle', sprig: 'Brin de sapin', none: 'Sans nœud' }),
  garden: festive('Jardin d’hiver', 'outdoor', 'Topiaires, crèche, igloo, balancelle, feux d’artifice et autres décors de jardin sous la neige.', {
    item: [choice(...Object.keys(GARDEN)), 'topiaryball', 'Objet', 'Décor de jardin à poser.'],
    wood: [choice(...Object.keys(WOOD_LABELS)), 'oak', 'Bois', 'Essence ou peinture des parties en bois.'],
    color: [color, '#a3131d', 'Couleur', 'Couleur des peintures, étoffes et rubans.'],
    accent: [color, '#c9932e', 'Accent', 'Couleur des petits détails.'],
    bulbs: [choice('warm', 'cold', 'gold', 'multicolor', 'candy'), 'warm', 'Ampoules', 'Teinte des guirlandes de l’objet.'],
    lit: [bool, true, 'Allumé', 'Lumière intérieure de l’igloo et étoile de la crèche.'],
    snow: [bool, true, 'Neige', 'Neige posée sur l’objet et à son pied.'],
    size: [num(.5, 3, .05), 1.3, 'Taille', 'Échelle de l’objet.']
  }, { ...GARDEN, ...WOOD_LABELS, ...LIGHT_COLORS }),
  toy: festive('Jouet ou instrument', 'toys', 'Peluche, robot, piano, guitare et autres trésors à poser près du sapin.', {
    item: [choice(...Object.keys(TOYS)), 'teddy', 'Objet', 'Jouet ou instrument à poser.'],
    color: [color, '#a3131d', 'Couleur', 'Couleur principale.'],
    accent: [color, '#f0dfb8', 'Accent', 'Seconde couleur.'],
    ribbon: [color, '#c9932e', 'Détails', 'Couleur du nœud et des petits détails.'],
    wood: [choice(...Object.keys(WOOD_LABELS)), 'honey', 'Bois', 'Essence des parties en bois.'],
    size: [num(.4, 3, .05), 1.4, 'Taille', 'Échelle de l’objet.']
  }, { ...TOYS, ...WOOD_LABELS }),
  fixture: festive('Luminaire', 'lighting', 'Suspension, applique, lampadaire ou lampe à poser, avec une vraie source de lumière réglable.', {
    item: [choice(...Object.keys(FIXTURES)), 'tripod', 'Modèle', 'Type de luminaire. Suspensions et appliques se placent par leur point d’accroche.'],
    lit: [bool, true, 'Allumé', 'Allume ou éteint le luminaire.'],
    light: [color, '#ffc27b', 'Couleur de la lumière', 'Teinte de l’ampoule et de la lumière diffusée.'],
    power: [num(0, 4, .05), 1, 'Puissance', 'Intensité de la lumière.'],
    motion: [choice(...Object.keys(LIGHT_MOTIONS)), 'natural', 'Animation', 'Mouvement de la lumière.'],
    shade: [color, '#efe4cd', 'Abat-jour', 'Couleur de l’abat-jour ou du verre teinté.'],
    metal: [choice('brass', 'silver', 'copper', 'iron'), 'brass', 'Métal', 'Nature du métal.'],
    wood: [choice(...Object.keys(WOOD_LABELS)), 'walnut', 'Bois', 'Essence des parties en bois.'],
    size: [num(.5, 3, .05), 1.5, 'Taille', 'Échelle du luminaire.']
  }, { ...FIXTURES, ...LIGHT_MOTIONS, ...WOOD_LABELS, brass: 'Laiton', silver: 'Argent', copper: 'Cuivre', iron: 'Fer' }),
  tabletop: festive('Objet de table', 'table', 'Bougies, vaisselle, douceurs et petits objets à poser sur une table.', {
    item: [choice(...Object.keys(TABLETOP)), 'candles3', 'Objet', 'Objet posé sur la table.'],
    wood: [choice(...Object.keys(WOOD_LABELS)), 'oak', 'Bois', 'Essence du plateau ou du support.'],
    metal: [choice('brass', 'silver', 'copper', 'iron'), 'brass', 'Métal', 'Nature du métal des chandeliers et accessoires.'],
    china: [color, '#f3efe6', 'Porcelaine', 'Couleur de la vaisselle.'],
    color: [color, '#a3131d', 'Couleur', 'Couleur principale des nœuds, serviettes et accents.'],
    wax: [color, '#f3e8d2', 'Cire', 'Couleur des bougies.'],
    bulbs: [choice('warm', 'cold', 'gold', 'multicolor', 'candy'), 'warm', 'Ampoules', 'Teinte des petites ampoules de l’objet.'],
    size: [num(.5, 3, .05), 1.5, 'Taille', 'Échelle de l’objet.']
  }, { ...TABLETOP, ...WOOD_LABELS, brass: 'Laiton', silver: 'Argent', copper: 'Cuivre', iron: 'Fer', ...LIGHT_COLORS })
});

// Objets procéduraux des scènes de base, tels que la hiérarchie de l'éditeur les liste
// (noms Three.js ; les noms « famille:variante » sont décrits par leur famille).
export const BASE_OBJECT_HELP = {
  // Sapin décoré de la scène « Salon avec sapin » et des décors.
  'decorated-tree': 'Sapin décoré de la scène : feuillage, guirlande, décorations et pied.',
  'tree-trunk': 'Tronc du sapin décoré.',
  'tree-snow': 'Neige posée sur les branches du sapin décoré.',
  'tree-ornaments': 'Toutes les décorations du sapin : boules, nœuds, pommes de pin, ruban et cime.',
  'tree-lights': 'Guirlande lumineuse du sapin : ampoules, culots et câble.',
  'tree-ribbon': 'Ruban enroulé autour du sapin.',
  'tree-topper': 'Étoile ou cime au sommet du sapin.',
  'tree-cable': 'Câble de la guirlande lumineuse.',
  'tree-bases': 'Ensemble des pieds possibles du sapin (un seul est visible).',
  'tree-inner-foliage': 'Feuillage intérieur du sapin, qui comble les vides entre les branches.',
  'tree-snow-deposits': 'Dépôts de neige sur les aiguilles du sapin.',
  'tree-branches': 'Branches en bois du sapin.',
  'tree-shadow-proxy': 'Volume simplifié servant uniquement à calculer l’ombre du sapin.',
  'tree-bows': 'Nœuds décoratifs du sapin.', 'tree-caps': 'Attaches métalliques des boules.',
  'tree-hanging-cords': 'Fils de suspension des boules.', 'tree-hooks': 'Crochets des boules.',
  'tree-pinecones': 'Pommes de pin accrochées au sapin.', 'tree-led-filaments': 'Filaments des ampoules de la guirlande.',
  'tree-led-glass': 'Verre des ampoules de la guirlande.', 'tree-led-sockets': 'Culots des ampoules de la guirlande.',
  // Cheminée, salon, chalet.
  'hearth-facing': 'Parement de la cheminée (pierre ou plâtre autour du foyer).',
  'fire-sparks': 'Étincelles qui s’échappent du feu.',
  wicker: 'Panier en osier à bûches près de la cheminée.', iron: 'Support métallique du panier à bûches.', crate: 'Caisse à bûches.',
  woven: 'Tapis tissé posé au sol.', oval: 'Tapis ovale.', runner: 'Chemin de table ou tapis de passage.',
  parcel: 'Paquet cadeau rectangulaire de la scène.', hatbox: 'Boîte cadeau ronde de la scène.', pouch: 'Sac cadeau en feutre de la scène.',
  'floor-lamp': 'Lampadaire du salon (avec sa lumière).', 'wall-painting': 'Tableau accroché au mur.',
  sofa: 'Canapé du chalet.', armchair: 'Fauteuil du chalet.', bench: 'Banc du chalet.',
  // Extérieurs.
  'snow-ground': 'Sol enneigé de la forêt.', rocks: 'Rochers de la forêt.', 'rocks-snow': 'Neige posée sur les rochers.',
  'falling-snow': 'Particules de neige qui tombent (réglées par la chute de neige dans l’ambiance).',
  'chalet-building': 'Bâtiment du chalet vu de l’extérieur.', 'reflecting-lake': 'Lac gelé qui reflète le ciel.',
  'glasshouse-frame': 'Structure vitrée du jardin d’hiver.', 'string-light-bulbs': 'Guirlande d’ampoules tendue dans le décor.',
  // Studio vide.
  'contact-shadow': 'Ombre de contact douce posée sous un objet (assombrit le sol à son pied).',
  haze: 'Voile de brume de la vue par la fenêtre.', 'valley-mist': 'Brume de vallée au loin.',
  curtain: 'Rideau de la fenêtre.', 'window-dressing': 'Habillage de la fenêtre : rideaux et tringle.',
  'tree-contact': 'Ombre douce au pied du sapin.', 'tree-skirt': 'Jupe de sapin posée au sol.',
  'tree-led-halos': 'Halos lumineux des ampoules de la guirlande.', cushions: 'Coussins du canapé.',
  'cabin-bounce': 'Lumière de rebond qui éclaire doucement la pièce.', 'far-range': 'Montagnes lointaines.',
  'life-distant-cabin': 'Chalet lointain aux fenêtres allumées, dans le paysage.', 'chimney-smoke': 'Fumée qui s’échappe d’une cheminée.',
  steam: 'Vapeur qui monte d’une boisson chaude.', plume: 'Panache de fumée ou de vapeur.', 'hot-chocolate': 'Tasse de chocolat chaud fumante.',
  'sleeping-cat': 'Chat endormi en boule.', 'glass-reflection': 'Reflet de la pièce dans la vitre de la fenêtre.',
  'glass-reflection-probe': 'Capture utilisée pour calculer le reflet de la vitre (technique).', 'reflection-closure': 'Fermeture du reflet de la vitre (technique).',
  'sill-snow': 'Neige accumulée sur le rebord de la fenêtre.', 'branch-snowfall': 'Paquets de neige qui tombent des branches.',
  studio: 'Studio vide : sol et éclairage neutres.', 'studio-ground': 'Sol enneigé du studio vide.',
  'studio-sky': 'Lumière d’ambiance du ciel (éclaire tout uniformément).', 'studio-key': 'Lumière principale du studio, qui projette les ombres.',
  // Pièces (salon, cheminée, chalet) : murs, sol, menuiseries.
  floor: 'Plancher de la pièce.', ceiling: 'Plafond en lames du chalet.', 'ceiling-beam': 'Poutre apparente du plafond.',
  'wall-left': 'Mur latéral gauche de la pièce.', 'wall-right': 'Mur latéral droit de la pièce.', 'wall-back': 'Mur du fond (plein, sans fenêtre).',
  'wall-back-left': 'Partie du mur du fond à gauche de la fenêtre.', 'wall-back-right': 'Partie du mur du fond à droite de la fenêtre.',
  'wall-below-window': 'Allège : mur sous la fenêtre.', 'wall-above-window': 'Mur au-dessus de la fenêtre.',
  wainscot: 'Lambris en bois au bas du mur du fond.', 'wainscot-stiles': 'Montants verticaux du lambris.', 'wainscot-rails': 'Traverses horizontales du lambris.',
  'chair-rail': 'Cimaise : moulure en haut du lambris.', baseboard: 'Plinthe d’origine au pied du mur du fond.',
  'skirting-back': 'Plinthe peinte du mur du fond.', 'skirting-left': 'Plinthe peinte du mur gauche.', 'skirting-right': 'Plinthe peinte du mur droit.',
  'skirting-back-moulding': 'Moulure en tête de la plinthe du fond.', 'skirting-left-moulding': 'Moulure en tête de la plinthe gauche.',
  'skirting-right-moulding': 'Moulure en tête de la plinthe droite.',
  'log-walls': 'Murs en rondins du chalet.', 'log-chinking': 'Calfeutrage clair entre les rondins.',
  'window-glass': 'Vitre de la fenêtre.', 'window-sill': 'Appui (tablette) de la fenêtre, côté pièce.',
  'window-frame-top': 'Traverse haute du châssis de la fenêtre.', 'window-frame-bottom': 'Traverse basse du châssis de la fenêtre.',
  'window-frame-left': 'Montant gauche du châssis de la fenêtre.', 'window-frame-right': 'Montant droit du châssis de la fenêtre.',
  'window-mullion': 'Montant central de la fenêtre.', 'window-transom': 'Petit-bois horizontal de la fenêtre.',
  'window-reveal-left': 'Embrasure gauche (épaisseur du mur autour de la fenêtre).', 'window-reveal-right': 'Embrasure droite de la fenêtre.',
  'window-reveal-top': 'Embrasure haute de la fenêtre.', 'window-reveal-bottom': 'Embrasure basse de la fenêtre.',
  'window-casing-left': 'Chambranle gauche autour de la fenêtre.', 'window-casing-right': 'Chambranle droit autour de la fenêtre.',
  'window-casing-top': 'Chambranle haut autour de la fenêtre.', 'window-casing-cap': 'Corniche moulurée au-dessus de la fenêtre.',
  'window-apron': 'Bandeau sous l’appui de la fenêtre.', 'curtain-rod': 'Tringle à rideaux en laiton.',
  'window-left-bar': 'Pièce de menuiserie de la baie gauche (montant, traverse, petit-bois ou appui).',
  'window-right-bar': 'Pièce de menuiserie de la baie droite (montant, traverse, petit-bois ou appui).',
  'window-left-glass': 'Vitrage de la baie gauche.', 'window-right-glass': 'Vitrage de la baie droite.',
  // Cheminée.
  hearth: 'Cheminée complète : façade, foyer, feu, bûches, bougies et guirlande du manteau.',
  'hearth-hood': 'Hotte enduite au-dessus de la cheminée.', 'firebox-back': 'Fond du foyer en briques noircies.',
  'firebox-side-left': 'Paroi gauche du foyer.', 'firebox-side-right': 'Paroi droite du foyer.', 'hearth-slab': 'Âtre : dalle d’ardoise devant le foyer.',
  andiron: 'Chenet en fonte.', 'andiron-post': 'Montant avant d’un chenet.', 'grate-rail': 'Longeron de la grille à bûches.',
  'grate-foot': 'Pied de la grille à bûches.', 'grate-bar': 'Barreau de la grille à bûches.', 'grate-front-bar': 'Barreau avant relevé de la grille.',
  'ember-bed': 'Lit de braises sous les bûches.', 'ash-bed': 'Lit de cendres au fond du foyer.', 'ash-dust': 'Cendre tombée sur l’âtre.',
  'stray-embers': 'Braises tombées sur l’âtre.', 'burning-logs': 'Bûches qui brûlent dans le foyer.', log: 'Bûche du feu.',
  fire: 'Flammes du feu (volume animé).', 'fire-light': 'Lumière du feu, qui éclaire la pièce.', 'soot-smudge': 'Trace de suie au-dessus de l’ouverture du foyer.',
  'log-basket': 'Panier à bûches près de l’âtre (osier, support en fer ou caisse).', 'spare-logs': 'Bûches de réserve dans le panier.',
  'spare-log': 'Bûche de réserve.', candles: 'Bougies posées sur le manteau de la cheminée.', candle: 'Bougie du manteau (cire, mèche, flamme, bougeoir).',
  'candle-light': 'Lumière d’une bougie.', garland: 'Guirlande de sapin sur le manteau de la cheminée.',
  'garland-sprigs': 'Rameaux de sapin de la guirlande.', 'garland-bulbs': 'Ampoules de la guirlande du manteau.',
  'garland-sockets': 'Douilles des ampoules de la guirlande.', 'garland-berries': 'Baies de houx de la guirlande.',
  'garland-wire': 'Fil de la guirlande du manteau.', 'garland-pinecones': 'Pommes de pin de la guirlande.', 'garland-halos': 'Halos lumineux des ampoules de la guirlande.',
  'wall-sconce': 'Applique murale allumée (abat-jour de lin, lumière sur le mur).',
  // Mobilier et décor.
  gifts: 'Paquets cadeaux de la scène.', gift: 'Paquet cadeau (paquet, boîte ronde ou sac selon le modèle).', rug: 'Tapis posé au sol (tissé, ovale ou chemin selon le modèle).',
  'floor-lamp-base': 'Pied en laiton du lampadaire.', 'floor-lamp-pole': 'Tige du lampadaire.', 'floor-lamp-shade': 'Abat-jour du lampadaire.',
  'floor-lamp-light': 'Lumière du lampadaire.', 'painting-canvas': 'Toile peinte du tableau.', 'painting-glass': 'Verre de protection du tableau.',
  'pendant-lamp': 'Suspension du chalet : cordon et luminaire.', 'pendant-cord': 'Cordon de la suspension.', 'pendant-fixture': 'Luminaire de la suspension (abat-jour, cloche, lanterne).',
  'pendant-light': 'Lumière de la suspension.', 'pendant-bulb': 'Ampoule de la suspension.', 'pendant-shade': 'Abat-jour en verre dépoli de la suspension.',
  'pendant-bell': 'Cloche en laiton de la suspension.', 'pendant-cage': 'Cage de lanterne de la suspension.', 'pendant-downlight': 'Faisceau dirigé vers le sol (cloche en laiton).', seating: 'Assises du chalet : canapé, fauteuil et banc.',
  lantern: 'Lanterne à bougie.', chair: 'Chaise en bois.', table: 'Table en bois.', 'string-lights': 'Guirlande lumineuse tendue.', daybed: 'Banquette garnie de coussins.',
  // Lumières et extérieurs.
  'ambient-light': 'Lumière d’ambiance douce venant de toutes les directions.', moonlight: 'Clair de lune, qui projette les ombres.',
  'key-light': 'Lumière principale de la pièce, qui projette les ombres.', 'outdoor-moonlight': 'Clair de lune sur le paysage vu par la fenêtre.',
  sky: 'Ciel (dégradé, lune et étoiles).', 'outdoor-ground': 'Sol enneigé du paysage vu par la fenêtre.', stars: 'Étoiles scintillantes.',
  aurora: 'Aurore boréale.', 'mountain-ranges': 'Chaînes de montagnes à l’horizon.', 'mountain-range': 'Chaîne de montagnes.', clouds: 'Nuages.'
};

export const BASE_FAMILY_HELP = {
  conifer: 'Conifère du paysage (sapins de la forêt ou de l’arrière-plan), un objet par modèle d’arbre.',
  'tree-foliage': 'Feuillage du sapin décoré pour un modèle de conifère.',
  'tree-base': 'Pied du sapin : bois, panier, pot ou support métallique.',
  'tree-baubles': 'Boules du sapin d’une même finition (laquée, satinée, verre…).',
  reference: 'Décor complet d’une composition (chalet, village, lac…).',
  element: 'Élément ajouté depuis l’éditeur.'
};

// Libellés français lisibles des objets de base (la hiérarchie garde le nom technique en petit).
export const BASE_OBJECT_LABELS = {
  'decorated-tree': 'Sapin décoré', 'tree-trunk': 'Tronc du sapin', 'tree-snow': 'Neige du sapin',
  'tree-ornaments': 'Décorations du sapin', 'tree-lights': 'Guirlande du sapin', 'tree-ribbon': 'Ruban du sapin',
  'tree-topper': 'Cime du sapin', 'tree-cable': 'Câble de la guirlande', 'tree-bases': 'Pieds du sapin',
  'tree-inner-foliage': 'Feuillage intérieur', 'tree-snow-deposits': 'Dépôts de neige', 'tree-branches': 'Branches du sapin',
  'tree-shadow-proxy': 'Volume d’ombre du sapin', 'tree-bows': 'Nœuds', 'tree-caps': 'Attaches des boules',
  'tree-hanging-cords': 'Fils des boules', 'tree-hooks': 'Crochets', 'tree-pinecones': 'Pommes de pin',
  'tree-led-filaments': 'Filaments des ampoules', 'tree-led-glass': 'Verre des ampoules', 'tree-led-sockets': 'Culots des ampoules',
  'hearth-facing': 'Parement de la cheminée', 'fire-sparks': 'Étincelles', wicker: 'Panier en osier', iron: 'Support en fer',
  crate: 'Caisse à bûches', woven: 'Tapis tissé', oval: 'Tapis ovale', runner: 'Chemin de tapis',
  parcel: 'Paquet cadeau', hatbox: 'Boîte cadeau ronde', pouch: 'Sac cadeau', 'floor-lamp': 'Lampadaire',
  'wall-painting': 'Tableau', sofa: 'Canapé', armchair: 'Fauteuil', bench: 'Banc',
  'snow-ground': 'Sol enneigé', rocks: 'Rochers', 'rocks-snow': 'Neige des rochers', 'falling-snow': 'Neige qui tombe',
  'chalet-building': 'Chalet', 'reflecting-lake': 'Lac gelé', 'glasshouse-frame': 'Structure vitrée',
  'string-light-bulbs': 'Guirlande d’ampoules', studio: 'Studio', 'studio-ground': 'Sol du studio',
  'studio-sky': 'Lumière du ciel', 'studio-key': 'Lumière principale',
  'contact-shadow': 'Ombre de contact', haze: 'Brume de la vue', 'valley-mist': 'Brume de vallée', curtain: 'Rideau',
  'window-dressing': 'Habillage de fenêtre', 'tree-contact': 'Ombre du sapin', 'tree-skirt': 'Jupe du sapin',
  'tree-led-halos': 'Halos des ampoules', cushions: 'Coussins', 'cabin-bounce': 'Lumière de rebond', 'far-range': 'Montagnes lointaines',
  'life-distant-cabin': 'Chalet lointain', 'chimney-smoke': 'Fumée de cheminée', steam: 'Vapeur', plume: 'Panache de fumée',
  'hot-chocolate': 'Chocolat chaud', 'sleeping-cat': 'Chat endormi', 'glass-reflection': 'Reflet de la vitre',
  'glass-reflection-probe': 'Capture du reflet', 'reflection-closure': 'Fermeture du reflet', 'sill-snow': 'Neige du rebord',
  'branch-snowfall': 'Neige qui tombe des branches', 'valley-mist': 'Brume de vallée', 'falling-snow': 'Neige qui tombe', 'reflection-lamp': 'Lampe du reflet',
  floor: 'Plancher', ceiling: 'Plafond', 'ceiling-beam': 'Poutre', 'wall-left': 'Mur gauche', 'wall-right': 'Mur droit', 'wall-back': 'Mur du fond',
  'wall-back-left': 'Mur du fond (gauche)', 'wall-back-right': 'Mur du fond (droite)', 'wall-below-window': 'Allège', 'wall-above-window': 'Mur au-dessus de la fenêtre',
  wainscot: 'Lambris', 'wainscot-stiles': 'Montants du lambris', 'wainscot-rails': 'Traverses du lambris', 'chair-rail': 'Cimaise', baseboard: 'Plinthe d’origine',
  'skirting-back': 'Plinthe du fond', 'skirting-left': 'Plinthe gauche', 'skirting-right': 'Plinthe droite',
  'skirting-back-moulding': 'Moulure de la plinthe du fond', 'skirting-left-moulding': 'Moulure de la plinthe gauche', 'skirting-right-moulding': 'Moulure de la plinthe droite',
  'log-walls': 'Murs en rondins', 'log-chinking': 'Calfeutrage',
  'window-glass': 'Vitre', 'window-sill': 'Appui de fenêtre', 'window-frame-top': 'Châssis (haut)', 'window-frame-bottom': 'Châssis (bas)',
  'window-frame-left': 'Châssis (gauche)', 'window-frame-right': 'Châssis (droite)', 'window-mullion': 'Montant central', 'window-transom': 'Petit-bois',
  'window-reveal-left': 'Embrasure (gauche)', 'window-reveal-right': 'Embrasure (droite)', 'window-reveal-top': 'Embrasure (haut)', 'window-reveal-bottom': 'Embrasure (bas)',
  'window-casing-left': 'Chambranle (gauche)', 'window-casing-right': 'Chambranle (droite)', 'window-casing-top': 'Chambranle (haut)',
  'window-casing-cap': 'Corniche de fenêtre', 'window-apron': 'Bandeau sous l’appui', 'curtain-rod': 'Tringle',
  'window-left-bar': 'Menuiserie baie gauche', 'window-right-bar': 'Menuiserie baie droite', 'window-left-glass': 'Vitre baie gauche', 'window-right-glass': 'Vitre baie droite',
  hearth: 'Cheminée', 'hearth-hood': 'Hotte', 'firebox-back': 'Fond du foyer', 'firebox-side-left': 'Paroi gauche du foyer', 'firebox-side-right': 'Paroi droite du foyer',
  'hearth-slab': 'Âtre', andiron: 'Chenet', 'andiron-post': 'Montant de chenet', 'grate-rail': 'Longeron de grille', 'grate-foot': 'Pied de grille',
  'grate-bar': 'Barreau de grille', 'grate-front-bar': 'Barreau avant', 'ember-bed': 'Braises', 'ash-bed': 'Lit de cendres', 'ash-dust': 'Cendre sur l’âtre',
  'stray-embers': 'Braises tombées', 'burning-logs': 'Bûches du feu', log: 'Bûche', fire: 'Flammes', 'fire-light': 'Lumière du feu', 'soot-smudge': 'Trace de suie',
  'log-basket': 'Panier à bûches', 'spare-logs': 'Bûches de réserve', 'spare-log': 'Bûche de réserve', candles: 'Bougies', candle: 'Bougie',
  'candle-light': 'Lumière de bougie', garland: 'Guirlande du manteau', 'garland-sprigs': 'Rameaux de la guirlande', 'garland-bulbs': 'Ampoules de la guirlande',
  'garland-sockets': 'Douilles de la guirlande', 'garland-berries': 'Baies de houx', 'garland-wire': 'Fil de la guirlande', 'garland-pinecones': 'Pommes de pin de la guirlande',
  'garland-halos': 'Halos de la guirlande', 'wall-sconce': 'Applique murale',
  gifts: 'Cadeaux', gift: 'Cadeau', rug: 'Tapis', 'floor-lamp-base': 'Pied du lampadaire', 'floor-lamp-pole': 'Tige du lampadaire', 'floor-lamp-shade': 'Abat-jour',
  'floor-lamp-light': 'Lumière du lampadaire', 'painting-canvas': 'Toile', 'painting-glass': 'Verre du tableau',
  'pendant-lamp': 'Suspension', 'pendant-cord': 'Cordon', 'pendant-fixture': 'Luminaire', 'pendant-light': 'Lumière de la suspension', 'pendant-bulb': 'Ampoule',
  'pendant-shade': 'Abat-jour en verre', 'pendant-bell': 'Cloche en laiton', 'pendant-cage': 'Cage de lanterne', 'pendant-downlight': 'Faisceau vers le sol', seating: 'Assises',
  lantern: 'Lanterne', chair: 'Chaise', table: 'Table', 'string-lights': 'Guirlande lumineuse', daybed: 'Banquette',
  'ambient-light': 'Lumière d’ambiance', moonlight: 'Clair de lune', 'key-light': 'Lumière principale', 'outdoor-moonlight': 'Clair de lune extérieur',
  sky: 'Ciel', 'outdoor-ground': 'Sol enneigé extérieur', stars: 'Étoiles', aurora: 'Aurore boréale', 'mountain-ranges': 'Montagnes', 'mountain-range': 'Montagne', clouds: 'Nuages'
};

// Objets purement techniques ou d'ambiance (ombres de contact, brumes, reflets, particules) :
// la hiérarchie les range dans un groupe « Effets » replié.
export const EFFECT_OBJECTS = new Set(['contact-shadow', 'reflection-lamp', 'haze', 'valley-mist', 'tree-contact', 'tree-shadow-proxy', 'cabin-bounce',
  'glass-reflection', 'glass-reflection-probe', 'reflection-closure', 'falling-snow', 'fire-sparks', 'branch-snowfall',
  'chimney-smoke', 'steam', 'plume', 'air-dust', 'tree-glints', 'tree-star-glow', 'studio-sky', 'studio-key']);
export const isEffectObject = name => EFFECT_OBJECTS.has(name);

// Repli lisible pour un nom technique inconnu : « chimney-smoke » → « Chimney smoke ».
export function readableName(name) {
  const text = String(name).replace(/[-_:]+/g, ' ').replace(/\s+/g, ' ').trim();
  return text ? text[0].toUpperCase() + text.slice(1) : String(name);
}

export const BASE_FAMILY_LABELS = {
  conifer: 'Conifères du paysage', 'tree-foliage': 'Feuillage du sapin', 'tree-base': 'Pied du sapin', 'tree-baubles': 'Boules du sapin',
  reference: 'Décor', element: 'Élément ajouté'
};
const TREE_BASE_LABELS = { wood: 'Pied en bois', basket: 'Pied en panier', pot: 'Pied en pot', stand: 'Pied à support métallique' };

// Objet d'un lot numéroté (« candle-2 », « window-left-bar-7 ») : nom de base et rang.
function numberedName(name) {
  const match = /^(.+)-(\d+)$/.exec(name);
  return match ? { base: match[1], number: Number(match[2]) } : null;
}

// Libellé lisible d'un objet de base (ou de sa famille quand le nom finit par « : »).
export function baseObjectLabel(name) {
  if (typeof name !== 'string') return '';
  if (BASE_OBJECT_LABELS[name]) return BASE_OBJECT_LABELS[name];
  const lot = numberedName(name);
  if (lot && BASE_OBJECT_LABELS[lot.base]) return `${BASE_OBJECT_LABELS[lot.base]} ${lot.number}`;
  const index = name.indexOf(':');
  if (index < 0) return readableName(name);
  const family = name.slice(0, index), variant = name.slice(index + 1);
  const label = BASE_FAMILY_LABELS[family];
  if (!label) return readableName(name);
  if (!variant) return label;
  return family === 'tree-base' ? TREE_BASE_LABELS[variant] ?? `${label} · ${variant}` : `${label} · ${variant}`;
}

// Description d'un objet de base d'après son nom (ou sa famille « famille:variante »).
export function describeBaseObject(name) {
  if (typeof name !== 'string') return null;
  if (BASE_OBJECT_HELP[name]) return BASE_OBJECT_HELP[name];
  const lot = numberedName(name);
  if (lot && BASE_OBJECT_HELP[lot.base]) return BASE_OBJECT_HELP[lot.base];
  const family = name.includes(':') ? name.split(':')[0] : null;
  return family ? BASE_FAMILY_HELP[family] ?? null : null;
}

const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
const finite = value => typeof value === 'number' && Number.isFinite(value);
const vector = (value, size = 3) => Array.isArray(value) && value.length === size && value.every(finite);
const HEX = /^#[0-9a-f]{6}$/i;

// Cible d'un objet de base : son nom, ou un chemin « ancre/i/j » (ancre : nom d'un ancêtre,
// vide pour la racine de la scène ; i, j : rangs des enfants). Voir scene-overlay.js.
export function validTarget(target) {
  if (typeof target !== 'string' || !target || target.length > 120) return false;
  if (!target.includes('/')) return true;
  const [anchor, ...rest] = target.split('/');
  return rest.length > 0 && rest.every(part => /^\d{1,4}$/.test(part)) && !/[\s]/.test(anchor);
}

export function validModelPath(path) {
  return typeof path === 'string' && /^content\/models\/[a-z0-9][a-z0-9._-]{0,80}$/i.test(path) &&
    !path.includes('..') && MODEL_EXTENSIONS.some(ext => path.toLowerCase().endsWith(ext));
}

// Maison composée dans l'atelier « Maison » (src/house/) : tout est dans son plan.
Object.assign(ELEMENT_TYPES, {
  customhouse: festive('Maison sur mesure', 'structure', 'Maison composée dans l’atelier : volumes, toits, fenêtres, portes, guirlandes et neige.', {
    plan: [{ type: 'path', of: 'houseplan' }, templatePlan(DEFAULT_TEMPLATE), 'Plan', 'Plan de la maison ; il se modifie dans l’atelier Maison.']
  })
});

// Borne un paramètre selon sa règle ; renvoie undefined si la valeur est inutilisable.
function cleanParam(rule, value) {
  if (rule.type === 'strokes') return cleanStrokes(value);
  if (rule.type === 'bool') return typeof value === 'boolean' ? value : undefined;
  if (rule.type === 'color') return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : undefined;
  if (rule.type === 'enum') return rule.values.includes(value) ? value : undefined;
  if (rule.of === 'segments') return cleanSegments(value);
  if (rule.of === 'program') return value === null ? null : cleanProgram(value);
  if (rule.of === 'design') return value === null ? null : cleanDesign(value);
  if (rule.of === 'target') return typeof value === 'string' && value.length <= 80 ? value : undefined;
  if (rule.of === 'houseplan') return isObject(value) ? cleanPlan(value) : undefined;
  if (rule.type === 'set') return cleanSet(value, rule.values);
  if (rule.type === 'colors') return cleanPalette(value);
  if (rule.of === 'holes') {
    const valid = Array.isArray(value) && value.length <= 16 && value.every(loop => Array.isArray(loop) && loop.length >= 3 && cleanParam({ type: 'path' }, loop));
    return valid ? structuredClone(value) : undefined;
  }
  if (rule.type === 'path') {
    const valid = Array.isArray(value) && value.length <= 64 && value.every(point => Array.isArray(point) && point.length === 3 && point.every(v => finite(v) && Math.abs(v) <= 80));
    return valid ? value.map(point => [...point]) : undefined;
  }
  if (rule.type === 'treeModel') return typeof value === 'string' && /^[a-z0-9-]{1,40}$/.test(value) ? value : undefined;
  if (!finite(value)) return undefined;
  const bounded = Math.max(rule.min, Math.min(rule.max, value));
  return rule.integer ? Math.round(bounded) : bounded;
}

// Paramètres connus du type et valides ; les autres sont ignorés (personnalisation faite dans l'application).
export function cleanElementParams(type, params) {
  const rules = ELEMENT_TYPES[type]?.params;
  if (!rules || !isObject(params)) return {};
  return Object.fromEntries(Object.entries(params).map(([key, value]) => [key, key === 'shape' && type === 'furniture' ? cleanShape(value) : Object.hasOwn(rules, key) ? cleanParam(rules[key], value) : undefined]).filter(([, value]) => value !== undefined));
}

// Teintes d'un modèle 3D : numéro de partie → couleur.
function cleanTints(value) {
  if (!isObject(value)) return null;
  const entries = Object.entries(value);
  return entries.length <= 24 && entries.every(([key, hex]) => /^\d{1,2}$/.test(key) && typeof hex === 'string' && HEX.test(hex))
    ? Object.fromEntries(entries.map(([key, hex]) => [key, hex.toLowerCase()])) : null;
}

// Apparence donnée à un objet du décor : couleur, couleur unie, matière, aspect. Seul ce qui change est gardé.
export function cleanLook(item) {
  const look = {}, bounded = (v, min, max) => Math.round(Math.max(min, Math.min(max, v)) * 1000) / 1000;
  if (typeof item?.color === 'string' && HEX.test(item.color)) look.color = item.color.toLowerCase();
  if (item?.plain === true) look.plain = true;
  if (item?.texture !== 'none' && TEXTURES.includes(item?.texture)) {
    look.texture = item.texture;
    if (finite(item.repeat)) look.repeat = bounded(item.repeat, .1, 40);
  }
  for (const key of ['roughness', 'metalness']) if (finite(item?.[key])) look[key] = bounded(item[key], 0, 1);
  return look;
}

function validateElement(element, index, errors, ids) {
  const where = `éléments[${index}]`;
  if (!isObject(element)) { errors.push(`${where} doit être un objet.`); return null; }
  const type = ELEMENT_TYPES[element.type];
  if (elementLocked(element.type)) return null; // d'une version à venir : ignoré, sans invalider la scène
  if (!type) { errors.push(`${where} : type inconnu « ${element.type} » (attendu : ${Object.keys(ELEMENT_TYPES).join(', ')}).`); return null; }
  if (typeof element.id !== 'string' || !ID_PATTERN.test(element.id)) errors.push(`${where} : id « ${element.id} » invalide (minuscules, chiffres et tirets).`);
  else if (ids.has(element.id)) errors.push(`${where} : id « ${element.id} » en double.`);
  else ids.add(element.id);
  const transform = {};
  for (const [key, fallback] of [['position', [0, 0, 0]], ['rotation', [0, 0, 0]], ['scale', [1, 1, 1]]]) {
    if (element[key] === undefined) transform[key] = fallback;
    else if (!vector(element[key])) errors.push(`${where} : ${key} doit être un tableau de trois nombres.`);
    else transform[key] = [...element[key]];
  }
  if (transform.scale && transform.scale.some(v => v === 0)) errors.push(`${where} : une échelle nulle rendrait l’élément invisible.`);
  if (element.params !== undefined && !isObject(element.params)) errors.push(`${where} : params doit être un objet.`);
  const params = { ...type.defaults };
  for (const [key, value] of Object.entries(element.params || {})) {
    // Forme d'un canapé ou d'un fauteuil : absente tant qu'on garde celle du modèle.
    if (key === 'shape' && element.type === 'furniture') {
      const shape = cleanShape(value);
      if (!shape) errors.push(`${where} : valeur invalide pour « shape ».`);
      else if (Object.keys(shape).length) params.shape = shape;
      continue;
    }
    const rule = type.params[key];
    if (!rule) { errors.push(`${where} : paramètre inconnu « ${key} » pour ${element.type}.`); continue; }
    const clean = cleanParam(rule, value);
    if (clean === undefined) errors.push(`${where} : valeur invalide pour « ${key} ».`);
    else params[key] = clean;
  }
  const result = { id: element.id, type: element.type, ...transform, params };
  if (typeof element.name === 'string' && element.name.trim()) result.name = element.name.trim().slice(0, 80);
  if (element.hidden !== undefined && typeof element.hidden !== 'boolean') errors.push(`${where} : hidden doit être vrai ou faux.`);
  else if (element.hidden) result.hidden = true;
  // Verrou et groupe : réglages de l'éditeur, sans effet sur le rendu.
  if (element.locked === true) result.locked = true;
  // Animation ajoutée à un objet (mêmes mouvements que les formes et les modèles).
  if (isObject(element.motion) && element.motion.kind !== 'none' && MOTION_PARAMS.motion.values.includes(element.motion.kind)) {
    const bounded = (value, rule) => Number.isFinite(value) ? Math.min(rule.max, Math.max(rule.min, value)) : 1;
    result.motion = { kind: element.motion.kind, speed: bounded(element.motion.speed, MOTION_PARAMS.motionSpeed), amount: bounded(element.motion.amount, MOTION_PARAMS.motionAmount) };
  }
  if (typeof element.group === 'string' && ID_PATTERN.test(element.group)) result.group = element.group;
  // Maison dont ce meuble fait partie : il la suit.
  if (typeof element.home === 'string' && ID_PATTERN.test(element.home)) result.home = element.home;
  if (element.type === 'model' && element.tints !== undefined) {
    const tints = cleanTints(element.tints);
    if (!tints) errors.push(`${where} : tints doit associer un numéro de partie à une couleur.`);
    else if (Object.keys(tints).length) result.tints = tints;
  }
  if (element.type === 'model') {
    if (!validModelPath(element.model)) errors.push(`${where} : modèle « ${element.model} » invalide (fichier .glb ou .gltf dans content/models/).`);
    else result.model = element.model;
  }
  return result;
}

function validateCamera(camera, errors) {
  if (camera === undefined || camera === null) return null;
  if (!isObject(camera) || !vector(camera.position) || !vector(camera.target)) {
    errors.push('camera : position et target doivent être des tableaux de trois nombres.');
    return null;
  }
  const fov = camera.fov === undefined ? 40 : camera.fov;
  if (!finite(fov) || fov < 10 || fov > 100) errors.push('camera : fov doit être compris entre 10 et 100 degrés.');
  return { position: [...camera.position], target: [...camera.target], fov };
}

// Valide et normalise une scène ; lève SceneDataError avec la liste complète des problèmes.
export function validateSceneData(data, { expectedId } = {}) {
  const errors = [];
  if (!isObject(data)) throw new SceneDataError(['le fichier doit contenir un objet JSON.']);
  if (data.format !== SCENE_FORMAT) errors.push(`format ${data.format} non pris en charge (attendu : ${SCENE_FORMAT}).`);
  if (typeof data.id !== 'string' || !ID_PATTERN.test(data.id)) errors.push(`id « ${data.id} » invalide (minuscules, chiffres et tirets, 48 caractères au plus).`);
  else if (expectedId && data.id !== expectedId) errors.push(`id « ${data.id} » différent du nom de fichier « ${expectedId} ».`);
  else if (data.id === 'photo' || data.id === 'empty') errors.push(`id « ${data.id} » réservé.`);
  const overlay = typeof data.id === 'string' && isBaseId(data.id);
  const expectedBase = overlay ? (data.id.startsWith('photo-') ? 'photo' : data.id) : null;
  if (overlay && data.base !== expectedBase) errors.push(`base « ${data.base} » : la surcharge de « ${data.id} » doit avoir la base « ${expectedBase} ».`);
  if (!overlay && !NEW_SCENE_BASES.includes(data.base) && !isDecorBase(data.base)) errors.push(`base « ${data.base} » inconnue (attendu : ${NEW_SCENE_BASES.join(', ')}).`);
  const label = {};
  if (data.label !== undefined) {
    if (typeof data.label === 'string') label.fr = data.label;
    else if (isObject(data.label)) {
      for (const [lang, text] of Object.entries(data.label)) {
        if (!/^[a-z]{2}$/.test(lang) || typeof text !== 'string') errors.push(`label.${lang} invalide.`);
        else if (text.trim()) label[lang] = text.trim().slice(0, 80);
      }
    } else errors.push('label doit être un texte ou un objet { fr, en, … }.');
  }
  if (!overlay && !label.fr) errors.push('label.fr est requis pour un nouveau fond.');
  const description = {};
  if (isObject(data.description)) for (const [lang, text] of Object.entries(data.description)) if (typeof text === 'string') description[lang] = text.trim().slice(0, 160);
  if (data.settings !== undefined && !isObject(data.settings)) errors.push('settings doit être un objet.');
  const settings = { ...(data.settings || {}) };
  for (const key of ['scene', 'photoIndex', 'renderMode', 'version']) delete settings[key];
  if (data.elements !== undefined && !Array.isArray(data.elements)) errors.push('elements doit être un tableau.');
  const ids = new Set();
  const elements = (Array.isArray(data.elements) ? data.elements : []).map((element, i) => validateElement(element, i, errors, ids)).filter(Boolean);
  const names = list => Array.isArray(list) && list.every(validTarget);
  if (data.remove !== undefined && !names(data.remove)) errors.push('remove doit être une liste de noms ou de chemins d’objets (« nom » ou « ancre/0/3 »).');
  const overrides = [];
  if (data.overrides !== undefined) {
    if (!Array.isArray(data.overrides)) errors.push('overrides doit être un tableau.');
    else data.overrides.forEach((item, i) => {
      if (!isObject(item) || typeof item.target !== 'string' || !item.target) { errors.push(`overrides[${i}] : target manquant.`); return; }
      if (!validTarget(item.target)) { errors.push(`overrides[${i}] : target « ${item.target} » invalide (nom, ou chemin « ancre/0/3 »).`); return; }
      const entry = { target: item.target, ...cleanLook(item) };
      if (typeof item.name === 'string' && item.name.trim()) entry.name = item.name.trim().slice(0, 60);
      for (const key of ['position', 'rotation', 'scale']) {
        if (item[key] === undefined) continue;
        if (!vector(item[key])) errors.push(`overrides[${i}] : ${key} doit être un tableau de trois nombres.`);
        else entry[key] = [...item[key]];
      }
      overrides.push(entry);
    });
  }
  // Sapins de base retirés (convertis en élément ou supprimés dans l'éditeur) : espèce, étage, rang.
  const hiddenBase = [];
  if (data.hiddenBase !== undefined) {
    if (!Array.isArray(data.hiddenBase)) errors.push('hiddenBase doit être un tableau.');
    else data.hiddenBase.forEach((item, i) => {
      const clean = cleanHiddenEntry(item);
      if (!clean) errors.push(`hiddenBase[${i}] : espèce, étage ou rang invalide.`);
      else if (!hiddenBase.some(other => baseTreeKey(other) === baseTreeKey(clean))) hiddenBase.push(clean);
    });
  }
  const camera = validateCamera(data.camera, errors);
  if (errors.length) throw new SceneDataError(errors);
  const weather = sanitizeSceneWeather(data.weather), worksite = cleanWorksite(data.worksite);
  return {
    format: SCENE_FORMAT, id: data.id, base: data.base, label, ...(Object.keys(description).length ? { description } : {}),
    camera, settings, elements, remove: [...new Set(data.remove || [])], overrides, hiddenBase, ...(weather ? { weather } : {}), ...(worksite ? { worksite } : {})
  };
}

// Scène minimale prête à éditer.
export function createSceneData({ id, base = 'empty', label } = {}) {
  const overlay = isBaseId(id);
  const data = {
    format: SCENE_FORMAT, id, base: overlay ? (id.startsWith('photo-') ? 'photo' : id) : base,
    label: overlay ? {} : { fr: label || id }, camera: null, settings: {}, elements: [], remove: [], overrides: []
  };
  if (base === 'empty' && !overlay) {
    data.camera = { position: [6, 3.2, 8], target: [0, 1.2, 0], fov: 40 };
    data.settings = { skyMood: 'blueHour' };
  }
  return validateSceneData(data);
}

// Écriture stable (ordre des clés constant, diff lisible dans git).
export function serializeSceneData(data) {
  const clean = validateSceneData(data);
  const output = { format: clean.format, id: clean.id, base: clean.base };
  const label = Object.fromEntries(Object.entries(clean.label).filter(([, text]) => text));
  if (Object.keys(label).length) output.label = label;
  if (clean.description) output.description = clean.description;
  if (clean.camera) output.camera = clean.camera;
  if (Object.keys(clean.settings).length) output.settings = clean.settings;
  output.elements = clean.elements;
  if (clean.remove.length) output.remove = clean.remove;
  if (clean.overrides.length) output.overrides = clean.overrides;
  if (clean.hiddenBase.length) output.hiddenBase = clean.hiddenBase;
  if (clean.weather) output.weather = clean.weather;
  if (clean.worksite) output.worksite = clean.worksite;
  // Vecteurs sur une seule ligne : fichiers courts et diffs lisibles.
  return `${JSON.stringify(output, null, 2).replace(/\[\s+(-?[\d.e+-]+(?:,\s+-?[\d.e+-]+)*)\s+\]/g, (_, inner) => `[${inner.split(/,\s+/).join(', ')}]`)}\n`;
}

// Id libre dérivé d'une base (« sapin », « sapin-2 »…).
export function uniqueId(base, taken) {
  const root = String(base).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'element';
  const used = new Set(taken);
  if (!used.has(root)) return root;
  for (let i = 2; ; i++) if (!used.has(`${root}-${i}`)) return `${root}-${i}`;
}

// Effet d'une surcharge sur les objets de base (pur, pour l'éditeur et les tests) :
// chaque descripteur { name, position, rotation, scale } devient visible/masqué et transformé.
export function applyOverlayToDescriptors(descriptors, data) {
  const removed = new Set(data.remove || []);
  const overrides = new Map((data.overrides || []).map(item => [item.target, item]));
  return descriptors.map(item => {
    const override = overrides.get(item.name);
    return {
      ...item, visible: !removed.has(item.name),
      position: override?.position ?? item.position, rotation: override?.rotation ?? item.rotation, scale: override?.scale ?? item.scale
    };
  });
}

// --- Catalogue de précalcul (content/bake-catalog.json) -----------------------------

export const CATALOG_FORMAT = 1;

export function defaultCatalog(customScenes = []) {
  const variants = BASE_SCENES.filter(scene => scene !== 'photo').map(scene => ({ id: scene, scene, settings: {} }));
  for (let i = 0; i < PHOTO_COMPOSITIONS; i++) variants.push({ id: `photo-${i}`, scene: 'photo', settings: { photoIndex: i } });
  for (const data of customScenes) variants.push({ id: data.id, scene: data.id, settings: {}, label: data.label?.fr });
  return { format: CATALOG_FORMAT, preset: 'final', size: '2560x1440', variants };
}

export function validateCatalog(catalog) {
  if (!isObject(catalog) || catalog.format !== CATALOG_FORMAT || !Array.isArray(catalog.variants)) throw new Error('Catalogue de précalcul invalide.');
  return catalog;
}

// Ajoute (ou met à jour) la variante d'un fond ; renvoie un nouveau catalogue.
export function upsertVariant(catalog, { id, scene = id, settings = {}, label }) {
  validateCatalog(catalog);
  const variant = { id, scene, settings, ...(label ? { label } : {}) };
  const index = catalog.variants.findIndex(item => item.id === id);
  const variants = index < 0 ? [...catalog.variants, variant] : catalog.variants.map((item, i) => i === index ? { ...item, ...variant } : item);
  return { ...catalog, variants };
}

export function removeVariant(catalog, id) {
  validateCatalog(catalog);
  return { ...catalog, variants: catalog.variants.filter(item => item.id !== id && item.scene !== id) };
}

// Grands décors d'hiver (src/props-winter-*.js).
// Bâti modifiable (props-building.js) : points en mètres, relatifs à la position de l'élément.
const outline = points => [{ type: 'path' }, points, 'Points', 'Sommets du contour ou du tracé, en mètres.'];
const surface = (color, sideColor, thickness) => ({
  thickness: [num(.01, 2, .01), thickness, 'Épaisseur (m)', 'Épaisseur de la pièce.'],
  color: [color.rule, color.value, 'Couleur', 'Couleur de la face.'],
  sideColor: [color.rule, sideColor, 'Tranche', 'Couleur de la tranche.'],
  texture: [MATERIAL_PARAMS.texture, 'none', 'Texture', MATERIAL_HELP.texture],
  textureRepeat: [MATERIAL_PARAMS.textureRepeat, 1, 'Répétition', MATERIAL_HELP.textureRepeat]
});
const snowDepth = value => [num(0, .6, .01), value, 'Neige (m)', 'Épaisseur de neige posée dessus ; 0 : sans neige.'];
const tinted = value => ({ rule: color, value });
Object.assign(ELEMENT_TYPES, {
  wall: festive('Mur', 'outdoor', 'Pan de mur plein ; fenêtres et portes se posent devant.', {
    points: outline([[-2, 0, 0], [2, 0, 0], [2, 2.6, 0], [-2, 2.6, 0]]), ...surface(tinted('#6b4a33'), '#4a3224', .15),
    holes: [{ type: 'path', of: 'holes' }, [], 'Contours percés', 'Ouvertures dans le plan du mur, pour voir à travers une baie.'],
    openings: [bool, true, 'Ouvertures', 'Décocher pour refermer le mur.']
  }),
  roof: festive('Toit', 'outdoor', 'Pan de toit avec son épaisseur et sa neige.', {
    points: outline([[-2.2, 2.6, 1], [2.2, 2.6, 1], [2.2, 3.8, -1], [-2.2, 3.8, -1]]), ...surface(tinted('#23262b'), '#3a2a20', .12), snow: snowDepth(.1)
  }),
  slab: festive('Dalle ou terrain', 'outdoor', 'Surface épaisse : terrasse, sol, plafond, berge ou rive.', {
    points: outline([[-2, .3, 1.5], [2, .3, 1.5], [2, .3, -1.5], [-2, .3, -1.5]]), ...surface(tinted('#7a5a40'), '#4c4a46', .3), snow: snowDepth(0)
  }),
  stairs: festive('Escalier', 'outdoor', 'Volée de marches entre un point bas et un point haut.', {
    points: outline([[0, 0, 1], [0, .9, -.5]]),
    width: [num(.3, 8, .05), 1.4, 'Largeur (m)', 'Largeur des marches.'],
    steps: [int(1, 40), 5, 'Marches', 'Nombre de marches.'],
    color: [color, '#8a6444', 'Couleur', 'Couleur des marches.'],
    texture: [MATERIAL_PARAMS.texture, 'none', 'Texture', MATERIAL_HELP.texture],
    textureRepeat: [MATERIAL_PARAMS.textureRepeat, 1, 'Répétition', MATERIAL_HELP.textureRepeat],
    snow: snowDepth(.03)
  }),
  railing: festive('Garde-corps', 'outdoor', 'Poteaux, lisses et barreaux le long d’un tracé.', {
    points: outline([[-2, 0, 0], [2, 0, 0]]),
    height: [num(.3, 2, .05), .95, 'Hauteur (m)', 'Hauteur de la main courante.'],
    spacing: [num(.05, 1, .01), .14, 'Écartement (m)', 'Distance entre deux barreaux.'],
    color: [color, '#7a5438', 'Couleur', 'Couleur du bois ou du métal.'],
    texture: [MATERIAL_PARAMS.texture, 'none', 'Texture', MATERIAL_HELP.texture],
    textureRepeat: [MATERIAL_PARAMS.textureRepeat, 1, 'Répétition', MATERIAL_HELP.textureRepeat],
    snow: snowDepth(.03)
  })
});
Object.assign(ELEMENT_TYPES, {
  santa: {
    label: 'Père Noël', category: 'outdoor', description: 'Père Noël grandeur nature : manteau de velours, fourrure, barbe blanche et bonnet à pompon.',
    params: { pose: choice('debout', 'salue', 'hotte', 'assis'), height: num(1, 2.4, .05), color, glasses: bool },
    defaults: { pose: 'debout', height: 1.8, color: '#8c0f18', glasses: true },
    labels: { pose: 'Pose', height: 'Taille (m)', color: 'Manteau', glasses: 'Lunettes' },
    valueLabels: { debout: 'Debout', salue: 'Qui salue', hotte: 'Avec sa hotte', assis: 'Assis' },
    help: { pose: 'Attitude du personnage. Assis : à placer dans un fauteuil.', height: 'Taille du personnage, en mètres.', color: 'Couleur du manteau.', glasses: 'Petites lunettes rondes dorées.' }
  },
  santasleigh: festive('Traîneau du Père Noël', 'outdoor', 'Traîneau ancien laqué, banquette de velours, patins dorés et hotte de cadeaux.', {
    size: [num(.5, 2, .05), 1, 'Taille', 'Échelle (1 : 2,4 m de long).'],
    color: [color, '#8e1520', 'Laque', 'Couleur de la caisse.'],
    velvet: [color, '#4a0d16', 'Velours', 'Couleur de la banquette.'],
    gifts: [bool, true, 'Cadeaux', 'Sac et paquets à l’arrière.'],
    lights: [bool, true, 'Lanternes', 'Deux lanternes allumées à l’avant.'],
    snow: [bool, true, 'Neige', 'Neige sur les rebords.']
  }),
  bandstand: festive('Kiosque', 'outdoor', 'Kiosque à musique octogonal : colonnes, garde-corps, toit enneigé et guirlandes.', {
    width: [num(2, 6, .1), 3.4, 'Largeur (m)', 'Diamètre du kiosque.'],
    color: [color, '#ece7da', 'Peinture', 'Couleur des colonnes et du garde-corps.'],
    roofColor: [color, '#4f6b62', 'Toiture', 'Teinte du toit.'],
    lights: [bool, true, 'Guirlandes', 'Ampoules le long du toit et des colonnes.'],
    greenery: [bool, true, 'Sapin', 'Guirlandes de pin sur le garde-corps.'],
    snow: [bool, true, 'Neige', 'Toit et marches enneigés.']
  }),
  woodbridge: festive('Pont de bois', 'outdoor', 'Passerelle arquée en bois, rambardes et lanternes.', {
    length: [num(2, 8, .1), 3.6, 'Longueur (m)', 'Portée du pont.'],
    width: [num(.8, 2.5, .05), 1.3, 'Largeur (m)', 'Largeur du tablier.'],
    arch: [num(.1, 1.2, .05), .5, 'Cambrure (m)', 'Hauteur du milieu.'],
    lights: [bool, true, 'Guirlandes', 'Ampoules le long des rambardes.'],
    snow: [bool, true, 'Neige', 'Neige sur le tablier et les mains courantes.']
  }),
  icepond: festive('Étang gelé', 'outdoor', 'Glace vive rayée par les patins, bordée de neige et de roseaux givrés.', {
    width: [num(1.5, 14, .1), 5, 'Largeur (m)', 'Largeur de l’étang.'],
    depth: [num(1.5, 14, .1), 3.6, 'Profondeur (m)', 'Profondeur de l’étang.'],
    scratches: [num(0, 1, .05), .5, 'Traces de patins', 'Rayures laissées par les patineurs.'],
    reeds: [bool, true, 'Roseaux', 'Touffes de roseaux givrés sur la rive.'],
    seed: [int(1, 99), 7, 'Variante', 'Change le tracé de la rive.'],
    surface: [choice('ice', 'water'), 'ice', 'Surface', 'Glace vive ou eau calme.'],
    color: [color, '#1c3a4e', 'Teinte', 'Couleur de la glace ou de l’eau.'],
    reflection: [num(0, 1, .05), .6, 'Reflet', '0 : surface mate ; 1 : miroir.'],
    ...waterFields({ defaults: { ripple: .35, swell: .4 } })
  }, { ice: 'Glace', water: 'Eau' }),
  cobblepath: festive('Allée pavée', 'outdoor', 'Chemin de pavés déneigé entre deux bourrelets de neige ; épouse le relief.', {
    length: [num(1, 14, .1), 5, 'Longueur (m)', 'Longueur du chemin.'],
    width: [num(.5, 4, .05), 1.2, 'Largeur (m)', 'Largeur dégagée.'],
    curve: [num(-1, 1, .05), .3, 'Courbure', 'Virage à gauche ou à droite.'],
    snow: [num(0, 1, .05), .4, 'Neige', 'Neige restée sur les pavés.']
  }),
  deciduous: festive('Arbre d’hiver', 'outdoor', 'Arbre ou arbuste sans aiguilles de sapin : ramure d’hiver, neige sur les branches, baies ou feuilles sèches selon l’essence, guirlande au choix.', {
    species: [choice('oak', 'birch', 'beech', 'willow', 'poplar', 'apple', 'rowan', 'dogwood', 'holly', 'pine'), 'oak', 'Essence', 'Silhouette, écorce, feuilles et fruits de l’arbre.'],
    height: [num(.5, 9, .1), 4.5, 'Hauteur (m)', 'Hauteur de l’arbre, en mètres.'],
    snow: [num(0, 1, .05), .6, 'Neige', 'Quantité de neige tenue par les branches ; 0 : branches nues.'],
    lights: [bool, false, 'Guirlande', 'Ampoules enroulées dans la ramure.'],
    lightColor: [choice('warm', 'cold', 'gold'), 'warm', 'Couleur des ampoules', 'Teinte de la guirlande.'],
    seed: [int(0, 999), 1, 'Variante', 'Change la disposition des branches.']
  }, { oak: 'Chêne', birch: 'Bouleau', beech: 'Hêtre aux feuilles sèches', willow: 'Saule pleureur', poplar: 'Peuplier', apple: 'Pommier', rowan: 'Sorbier à baies', dogwood: 'Cornouiller rouge', holly: 'Houx', pine: 'Pin sylvestre', warm: 'Blanc chaud', cold: 'Blanc froid', gold: 'Doré' }),
  drystonewall: festive('Muret de pierres', 'outdoor', 'Muret de pierres sèches coiffé de neige.', {
    length: [num(.6, 10, .1), 3, 'Longueur (m)', 'Longueur du muret.'],
    height: [num(.3, 1.5, .05), .65, 'Hauteur (m)', 'Hauteur du muret.'],
    curve: [num(-1, 1, .05), 0, 'Courbure', 'Arrondi du tracé.'],
    snow: [bool, true, 'Neige', 'Neige sur les pierres de couronnement.']
  }),
  carousel: festive('Manège', 'outdoor', 'Manège à chevaux de bois : toile rayée, miroirs, dorures et ampoules, en rotation.', {
    size: [num(.4, 2, .05), 1, 'Taille', 'Échelle (1 : 4 m de diamètre).'],
    color: [color, '#a3161f', 'Toile', 'Couleur des bandes de la toile.'],
    accent: [color, '#c99a3c', 'Dorures', 'Couleur des moulures.'],
    horses: [int(4, 8), 6, 'Chevaux', 'Nombre de chevaux.'],
    speed: [num(0, 2, .05), .6, 'Vitesse', 'Vitesse de rotation (0 : à l’arrêt).'],
    snow: [bool, true, 'Neige', 'Neige sur le toit.']
  }),
  icesculpture: festive('Sculpture de glace', 'outdoor', 'Bloc de glace sculpté, éclairé par-dessous.', {
    shape: [choice('swan', 'star', 'tree', 'heart', 'castle'), 'swan', 'Forme', 'Sujet sculpté.'],
    size: [num(.4, 3, .05), 1, 'Taille', 'Échelle (1 : 1,4 m de haut).'],
    color: [color, '#8fd0ff', 'Éclairage', 'Couleur de la lumière dans la glace.'],
    glow: [num(0, 3, .05), 1, 'Lueur', 'Intensité de l’éclairage.']
  }, { swan: 'Cygne', star: 'Étoile', tree: 'Sapin', heart: 'Cœur', castle: 'Château' }),
  frozenfountain: festive('Fontaine gelée', 'outdoor', 'Fontaine de pierre à deux vasques, l’eau prise en rideaux de glace.', {
    size: [num(.4, 2.5, .05), 1, 'Taille', 'Échelle (1 : 2,2 m de large).'],
    ice: [num(0, 1, .05), .8, 'Glace', 'Longueur des stalactites.'],
    lights: [bool, true, 'Éclairage', 'Lumière douce dans la vasque.'],
    snow: [bool, true, 'Neige', 'Neige sur la margelle et les vasques.']
  }),
  campfire: festive('Feu de camp', 'outdoor', 'Foyer de pierres, feu vivant et bancs en rondins.', {
    size: [num(.4, 2, .05), 1, 'Taille', 'Échelle du foyer et des bancs.'],
    lit: [bool, true, 'Allumé', 'Allume le feu.'],
    glow: [num(0, 3, .05), 1, 'Lueur', 'Puissance de la lumière portée (0 : aucune, plus léger à calculer).'],
    benches: [int(0, 5), 3, 'Bancs', 'Nombre de bancs en rondins autour du feu.'],
    kettle: [bool, true, 'Chaudron', 'Chaudron fumant sur son trépied.'],
    snow: [bool, true, 'Neige', 'Neige sur les bancs et les pierres.']
  })
});

// Ponts, clôtures à fils et portails (src/props-bridges.js, props-fences.js, props-gates.js).
Object.assign(ELEMENT_TYPES, {
  bridge: festive('Pont', 'outdoor', 'Pont personnalisable : pierre à arches, couvert, suspendu, fer forgé, japonais, rondins ou ponton.', {
    style: [choice('stone', 'covered', 'suspension', 'iron', 'japanese', 'logs', 'ponton'), 'stone', 'Style', 'Construction du pont.'],
    length: [num(2, 12, .1), 4.5, 'Longueur (m)', 'Portée du pont.'],
    width: [num(.8, 3, .05), 1.5, 'Largeur (m)', 'Largeur du tablier.'],
    arch: [num(0, 1.5, .05), .55, 'Cambrure (m)', 'Courbe du tablier ; flèche des cordes pour le pont suspendu.'],
    arches: [int(1, 4), 1, 'Arches', 'Nombre d’arches du pont de pierre.'],
    railing: [choice('auto', 'parapet', 'wood', 'cross', 'balusters', 'rope', 'wire', 'japanese', 'none'), 'auto', 'Garde-corps', 'Selon le style, ou au choix.'],
    color: [color, '#7a5a3c', 'Bois', 'Teinte du bois.'],
    paint: [color, '#6b4a30', 'Rambarde et peinture', 'Couleur des garde-corps, des parois ou de la ferronnerie.'],
    stoneColor: [color, '#ffffff', 'Pierre', 'Teinte de la pierre (blanc : couleur d’origine).'],
    roofColor: [color, '#8a3a2a', 'Toit', 'Teinte des bardeaux.'],
    lights: [bool, true, 'Guirlandes', 'Ampoules le long du pont.'],
    lanterns: [bool, true, 'Lanternes', 'Lanternes en fer aux entrées, ou sous le toit.'],
    snow: [bool, true, 'Neige', 'Neige sur le pont et congères aux accès.']
  }, { stone: 'Pierre à arches', covered: 'Couvert', suspension: 'Suspendu à cordes', iron: 'Fer forgé', japanese: 'Japonais', logs: 'Rondins', ponton: 'Ponton sur pieux',
    auto: 'Selon le style', parapet: 'Parapet de pierre', wood: 'Bois simple', cross: 'Croisillons', balusters: 'Barreaux', rope: 'Cordes', wire: 'Câbles', none: 'Aucun' }),
  wirefence: festive('Clôture à fils', 'outdoor', 'Fils tendus, barbelé, grillage, clôture électrique, ganivelle ou cordage ; suit le relief.', {
    style: [choice('strands', 'barbed', 'diamond', 'welded', 'electric', 'chestnut', 'cord'), 'strands', 'Style', 'Ce qui est tendu entre les poteaux.'],
    layout: [choice('line', 'curve', 'corner', 'enclosure'), 'line', 'Tracé', 'Ligne droite, courbe, angle ou enclos.'],
    length: [num(1, 16, .1), 5, 'Longueur (m)', 'Longueur, ou largeur de l’enclos.'],
    depth: [num(1, 12, .1), 3, 'Profondeur (m)', 'Second côté de l’angle ou de l’enclos.'],
    curve: [num(-1, 1, .05), .5, 'Courbure', 'Arrondi du tracé.'],
    points: [{ type: 'path' }, [], 'Tracé', 'Coins posés dans la vue, relatifs à la clôture ; vide : forme choisie ci-dessus.'],
    opening: [num(0, 3, .05), 0, 'Ouverture (m)', 'Passage laissé libre au milieu de la façade ; 0 : fermée.'],
    height: [num(.4, 2.2, .05), 1.05, 'Hauteur (m)', 'Hauteur des poteaux.'],
    spacing: [num(.6, 3, .05), 1.6, 'Écartement (m)', 'Distance entre deux poteaux.'],
    strands: [int(2, 7), 4, 'Fils', 'Nombre de fils.'],
    sag: [num(0, 1, .05), .25, 'Fils détendus', 'Ventre des fils entre deux poteaux.'],
    post: [choice('wood', 'metal', 'concrete'), 'wood', 'Poteaux', 'Matière des poteaux.'],
    color: [color, '#6b4a30', 'Teinte des poteaux', 'Couleur du bois ou du métal.'],
    wireColor: [color, '#8d949c', 'Fils', 'Couleur des fils ou de la corde.'],
    lights: [bool, false, 'Guirlandes', 'Ampoules de poteau en poteau.'],
    snow: [bool, true, 'Neige', 'Neige sur les poteaux et au pied.']
  }, { strands: 'Fils tendus', barbed: 'Fil barbelé', diamond: 'Grillage losange', welded: 'Panneaux rigides', electric: 'Clôture électrique', chestnut: 'Ganivelle', cord: 'Potelets et cordage',
    line: 'Droit', curve: 'Courbe', corner: 'En angle', enclosure: 'Enclos', wood: 'Bois', metal: 'Métal', concrete: 'Béton' }),
  gate: festive('Portail', 'outdoor', 'Portail ou portillon à un ou deux vantaux, avec ses piliers.', {
    style: [choice('planks', 'farm', 'iron', 'picket', 'wire'), 'planks', 'Style', 'Forme des vantaux.'],
    leaves: [choice('single', 'double'), 'double', 'Vantaux', 'Un portillon ou deux battants.'],
    width: [num(.7, 4, .05), 2.2, 'Largeur (m)', 'Passage entre les piliers.'],
    height: [num(.6, 2.4, .05), 1.2, 'Hauteur (m)', 'Hauteur des vantaux.'],
    open: [num(0, 110, 1), 20, 'Ouverture (°)', 'Angle des vantaux.'],
    pillar: [choice('wood', 'stone', 'brick', 'none'), 'stone', 'Piliers', 'Matière des piliers ; aucun : deux poteaux de fer.'],
    color: [color, '#5c3d28', 'Vantaux', 'Couleur du bois ou du métal.'],
    pillarColor: [color, '#ffffff', 'Teinte des piliers', 'Blanc : couleur d’origine de la pierre ou de la brique.'],
    wreath: [bool, true, 'Couronnes', 'Couronne de sapin sur les vantaux.'],
    lanterns: [bool, true, 'Lanternes', 'Une lanterne sur chaque pilier.'],
    snow: [bool, true, 'Neige', 'Neige sur les piliers et les lisses.']
  }, { planks: 'Bois à écharpe', farm: 'Barrière de pré', iron: 'Fer forgé', picket: 'Piquets', wire: 'Grillage', single: 'Un vantail', double: 'Deux vantaux', wood: 'Bois', stone: 'Pierre', brick: 'Brique', none: 'Aucun' })
});

// Vagues de publication : ce qui n'est pas encore sorti disparaît de la table, donc de tous ses lecteurs.
applyReleaseGate(ELEMENT_TYPES);
