// Format des scènes décrites en données (content/scenes/<id>.json).
// Module pur : aucune dépendance au DOM ni à WebGL, utilisable par l'application,
// l'éditeur, les outils Node (création de scène, précalcul) et les tests.
//
// Une scène JSON :
//  - surcharge une scène procédurale existante quand son id est celui de la scène
//    (« fireplace », « tree », « photo-3 »…) : éléments ajoutés, masqués ou déplacés ;
//  - ou crée un nouveau fond (id libre) construit sur une base procédurale ou « empty ».

import { baseTreeKey, cleanHiddenEntry } from './base-trees.js';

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
export const TEXTURES = ['none', 'planks', 'stone', 'plaster', 'bark', 'snow', 'fabric', 'wool', 'paper', 'wicker'];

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

// Clé de surcharge des réglages courants : la scène, ou la composition du décor.
export function overlayKey(settings) {
  return settings?.scene === 'photo' ? `photo-${settings.photoIndex ?? 0}` : settings?.scene;
}

const color = { type: 'color' };
const num = (min, max, step = .01) => ({ type: 'number', min, max, step });
const int = (min, max) => ({ type: 'number', min, max, step: 1, integer: true });
const bool = { type: 'bool' };
const choice = (...values) => ({ type: 'enum', values });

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

export const ELEMENT_TYPES = {
  tree: {
    label: 'Sapin décoré',
    description: 'Sapin de Noël complet (feuillage, guirlande, boules, pied) généré à partir d’un modèle de conifère. Sert de pièce maîtresse d’une scène intérieure ou à disperser en petit bosquet.',
    params: {
      model: { type: 'treeModel' }, height: num(.4, 8, .05), palette: choice('classic', 'nordic', 'royal', 'emerald', 'rose'),
      lightColor: choice('warm', 'gold', 'cold', 'multicolor', 'candy', 'forest', 'ice', 'sunset', 'heritage'), bulbs: int(20, 400),
      lights: bool, ornaments: bool, snow: bool
    },
    defaults: { model: 'nordmann', height: 2.4, palette: 'classic', lightColor: 'warm', bulbs: 140, lights: true, ornaments: true, snow: false },
    help: {
      model: 'Modèle de conifère (content/trees) : silhouette, densité et port des branches.',
      height: 'Hauteur totale du sapin, pied compris, en mètres.',
      palette: 'Jeu de couleurs des boules et décorations.',
      lightColor: 'Teinte des ampoules de la guirlande.',
      bulbs: 'Nombre d’ampoules de la guirlande (20 à 400) ; plus il y en a, plus le calcul est coûteux.',
      lights: 'Allume ou éteint la guirlande.',
      ornaments: 'Affiche ou masque les boules, nœuds et la cime.',
      snow: 'Dépose de la neige sur les branches (sapin d’extérieur).'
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
      paper: 'Numéro du papier d’emballage (0 à 3) : motif et couleur du papier et du ruban.'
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
      angle: num(.05, 1.5), penumbra: num(0, 1), castShadow: bool },
    defaults: { kind: 'point', color: '#ffc27b', intensity: 6, distance: 8, angle: .6, penumbra: .5, castShadow: false },
    help: {
      kind: 'Ponctuelle : éclaire tout autour ; projecteur : cône dirigé vers le bas de l’objet.',
      color: 'Couleur de la lumière (orangé : chaleureux, bleuté : froid).',
      intensity: 'Puissance lumineuse (candelas) : 1 à 10 pour une lampe, davantage pour un éclairage fort.',
      distance: 'Portée en mètres au-delà de laquelle la lumière s’éteint (0 : portée infinie).',
      angle: 'Demi-ouverture du cône du projecteur, en radians (0,6 ≈ 34°, 1,5 ≈ 86°).',
      penumbra: 'Douceur du bord du cône, de 0 (bord net) à 1 (bord très flou).',
      castShadow: 'La lumière projette des ombres (plus réaliste mais plus coûteux).'
    }
  },
  primitive: {
    label: 'Forme simple',
    description: 'Volume géométrique de base (cube, sphère, cylindre…) avec matériau réglable. Sert à bloquer une composition, créer un socle, un mur ou un accessoire simple.',
    params: { shape: choice('box', 'sphere', 'cylinder', 'cone', 'plane', 'torus'), ...MATERIAL_PARAMS, castShadow: bool },
    defaults: { shape: 'box', color: '#b8a48c', roughness: .7, metalness: 0, emissive: '#000000', emissiveIntensity: 0,
      texture: 'none', textureRepeat: 1, opacity: 1, castShadow: true },
    help: {
      shape: 'Forme géométrique, de 1 m de côté ou de diamètre ; ajustez la taille avec l’échelle.',
      ...MATERIAL_HELP,
      castShadow: 'L’objet projette une ombre sur les autres.'
    }
  },
  model: {
    label: 'Modèle 3D (glTF)',
    description: 'Objet importé depuis un fichier .glb ou .gltf de content/models. Son matériau d’origine est conservé, sauf si vous choisissez de le remplacer.',
    params: { overrideMaterial: bool, ...MATERIAL_PARAMS, castShadow: bool },
    defaults: { overrideMaterial: false, color: '#ffffff', roughness: .6, metalness: 0, emissive: '#000000', emissiveIntensity: 0,
      texture: 'none', textureRepeat: 1, opacity: 1, castShadow: true },
    help: {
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
  'chimney-smoke', 'steam', 'plume', 'studio-sky', 'studio-key']);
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

// Borne un paramètre selon sa règle ; renvoie undefined si la valeur est inutilisable.
function cleanParam(rule, value) {
  if (rule.type === 'bool') return typeof value === 'boolean' ? value : undefined;
  if (rule.type === 'color') return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : undefined;
  if (rule.type === 'enum') return rule.values.includes(value) ? value : undefined;
  if (rule.type === 'treeModel') return typeof value === 'string' && /^[a-z0-9-]{1,40}$/.test(value) ? value : undefined;
  if (!finite(value)) return undefined;
  const bounded = Math.max(rule.min, Math.min(rule.max, value));
  return rule.integer ? Math.round(bounded) : bounded;
}

function validateElement(element, index, errors, ids) {
  const where = `éléments[${index}]`;
  if (!isObject(element)) { errors.push(`${where} doit être un objet.`); return null; }
  const type = ELEMENT_TYPES[element.type];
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
  if (!overlay && !NEW_SCENE_BASES.includes(data.base)) errors.push(`base « ${data.base} » inconnue (attendu : ${NEW_SCENE_BASES.join(', ')}).`);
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
      const entry = { target: item.target };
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
  return {
    format: SCENE_FORMAT, id: data.id, base: data.base, label, ...(Object.keys(description).length ? { description } : {}),
    camera, settings, elements, remove: [...new Set(data.remove || [])], overrides, hiddenBase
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
