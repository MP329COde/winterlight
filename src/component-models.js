// Modèles de composants du décor (cheminée, bougies, guirlande, feu, neige, nuages, rochers…)
// décrits en données, sur le modèle des sapins (tree-model-data.js + tree-models.js) :
//  - chaque famille de src/decor-models.js a un schéma de paramètres typés ;
//  - chaque choix intégré devient un « preset » intégré (base = son id, params neutres) ;
//  - content/components/<famille>/<id>.json ajoute un preset personnalisé, ou remplace
//    l'intégré de même id. Un preset se construit avec le builder de sa `base`.
// Module sans DOM ni WebGL : application, éditeur, serveur Node et tests.
//
// Convention de neutralité : les paramètres par défaut ne changent rien au rendu de la base.
//  - nombres « facteur » : 1 = inchangé ; nombres « compte » : 0 = automatique (celui de la base) ;
//  - couleurs : teinte multiplicative, #ffffff = inchangé ;
//  - booléens : false = inchangé ; énumérations : 'auto' = inchangé.
// Paramètres effectivement lus par le rendu : voir READ_BY_BUILDERS (les autres sont enregistrés, sans effet).
import { MOUNTAIN_PARAMS } from './mountain-params.js';
import { ID_PATTERN } from './scene-data.js';

export const COMPONENT_ID_MAX = 40;
export const COMPONENT_DIR = 'components';

// Le premier choix est aussi la valeur à utiliser pour une ancienne sauvegarde.
// (Libellés repris tels quels de l'ancienne table de decor-models.js : ils sont traduits par src/locales.)
const hearths = ['fireplace', 'cabin'];
const interiors = ['fireplace', 'cabin', 'tree'];
const outdoors = ['forest', 'night'];
export const BUILTIN_DECOR_MODELS = {
  hearthModel: { label: 'Cheminée', scenes: hearths, choices: {
    granite: 'Moellons de granit', brick: 'Brique rouge', limestone: 'Calcaire crème',
    carved: 'Pierre sculptée', oak: 'Chêne à caissons', iron: 'Marbre et fonte',
    walnut: 'Noyer ouvragé', marble: 'Marbre veiné',
    chalet: 'Pierre de chalet et linteau de bois', georgian: 'Manteau blanc mouluré', stove: 'Poêle en fonte noire',
    bakeoven: 'Briques et four à pain', concrete: 'Béton ciré moderne', none: 'Sans cheminée'
  } },
  flameModel: { label: 'Allure du feu', scenes: hearths, choices: {
    wood: 'Flambée de bois', low: 'Feu couvant', lively: 'Flammes élancées'
  } },
  flakeModel: { label: 'Neige tombante', scenes: [...hearths, ...outdoors], choices: {
    flakes: 'Flocons duveteux', powder: 'Poudre fine', crystals: 'Cristaux étoilés'
  } },
  cloudModel: { label: 'Nuages', scenes: ['night'], choices: {
    bank: 'Bancs de nuages', cirrus: 'Filaments d’altitude', billows: 'Nuages en rouleaux', photo: 'Nuages photo réalistes'
  } },
  auroraModel: { label: 'Aurore boréale', scenes: outdoors, choices: {
    curtains: 'Rideaux verts', arc: 'Arc diffus', ribbons: 'Rubans pourpres'
  } },
  candleModel: { label: 'Bougies', scenes: hearths, choices: {
    pillars: 'Piliers de cire', tapers: 'Chandelles en laiton', candlesticks: 'Chandeliers tournés', votives: 'Photophores ambrés',
    cierges: 'Cierges d’église', warmers: 'Bougies chauffe-plat', lantern: 'Lanterne vitrée', threearm: 'Chandelier à trois branches'
  } },
  garlandModel: { label: 'Guirlande du manteau', scenes: hearths, choices: {
    fir: 'Branches de sapin', berries: 'Feuillage et baies de houx', eucalyptus: 'Eucalyptus argenté', citrus: 'Sapin, oranges et cannelle',
    velvet: 'Sapin et nœuds de velours', bells: 'Sapin et clochettes', baubles: 'Sapin et boules de verre', snowy: 'Sapin enneigé',
    wire: 'Fil de cuivre lumineux', none: 'Sans guirlande'
  } },
  logModel: { label: 'Bois dans le foyer', scenes: hearths, choices: {
    stack: 'Bûches empilées', crossed: 'Rondins croisés', kindling: 'Petit bois', birch: 'Bouleau à écorce blanche',
    yulelog: 'Grosse bûche de Noël', split: 'Quartiers fendus', driftwood: 'Bois flotté gris', none: 'Sans bûches'
  } },
  basketModel: { label: 'Réserve de bois', scenes: hearths, choices: {
    wicker: 'Panier en osier', iron: 'Porte-bûches en acier', crate: 'Caisse à lattes', none: 'Sans réserve'
  } },
  giftModel: { label: 'Emballage des cadeaux', scenes: interiors, choices: {
    parcel: 'Paquets enrubannés', hatbox: 'Boîtes à chapeau', pouch: 'Sachets de fête'
  } },
  rugModel: { label: 'Tapis', scenes: ['tree', 'cabin'], choices: {
    woven: 'Laine à médaillon', oval: 'Ovale tressé', runner: 'Chemin de sol à franges', none: 'Sans tapis'
  } },
  seatModel: { label: 'Assise du chalet', scenes: ['cabin'], choices: {
    sofa: 'Canapé en laine', armchair: 'Fauteuil en velours', bench: 'Banc de chêne', none: 'Sans assise'
  } },
  lampModel: { label: 'Suspension du chalet', scenes: ['cabin'], choices: {
    frosted: 'Vasque en verre dépoli', brass: 'Cloche en laiton', lantern: 'Lanterne à montants', none: 'Sans suspension'
  } },
  floorModel: { label: 'Sol de la pièce', scenes: ['fireplace', 'tree'], choices: {
    classic: 'Parquet à lames', herringbone: 'Parquet à chevrons', wideplanks: 'Grandes lames de chêne', checker: 'Damier noir et blanc',
    terracotta: 'Tomettes en terre cuite', slate: 'Dalles d’ardoise', flagstone: 'Dallage en pierre', marble: 'Marbre veiné',
    concrete: 'Béton ciré', carpet: 'Moquette de laine', cementtile: 'Carreaux de ciment',
    paintedboards: 'Lames de bois peintes en blanc', mosaic: 'Mosaïque de smalt', pebble: 'Galets de rivière', boucle: 'Moquette bouclée',
    versailles: 'Parquet Versailles', basketweave: 'Parquet à damier', hexagon: 'Tomettes hexagonales', terrazzo: 'Terrazzo', cork: 'Liège'
  } },
  wallModel: { label: 'Murs de la pièce', scenes: ['fireplace', 'tree'], choices: {
    classic: 'Revêtement d’origine', limewash: 'Badigeon à la chaux', stripes: 'Papier peint rayé', toile: 'Toile de Jouy',
    brickwall: 'Brique apparente', whitebrick: 'Brique peinte en blanc', logwall: 'Rondins de chalet', shiplap: 'Lambris horizontal',
    beadboard: 'Lambris à baguettes', stonewall: 'Pierre sèche', velvet: 'Tenture de velours', tadelakt: 'Enduit ciré', concretewall: 'Béton banché',
    damask: 'Papier damassé', woodpanel: 'Panneaux de bois peints', roughcast: 'Crépi rustique', faience: 'Carreaux de faïence blancs',
    burntwood: 'Bois brûlé', embossed: 'Papier gaufré', tartan: 'Tartan de laine', snowflakes: 'Papier peint aux flocons',
    firwallpaper: 'Papier peint aux sapins', zellige: 'Zellige émaillé', shingles: 'Bardeaux de cèdre', corduroy: 'Velours côtelé'
  } },
  baseboardModel: { label: 'Plinthes', scenes: ['fireplace', 'tree'], choices: {
    simple: 'Plinthe droite', moulded: 'Plinthe moulurée', tall: 'Plinthe haute', none: 'Sans plinthe'
  } },
  treeStandModel: { label: 'Pied du sapin', scenes: ['fireplace', 'tree'], choices: {
    auto: 'Celui du modèle de sapin', bowl: 'Vasque en céramique', log: 'Rondin', bucket: 'Seau en zinc',
    crossstand: 'Croisillon en bois', crate: 'Caisse de bois', basket: 'Grand panier tressé', pedestal: 'Socle blanc de plâtre', none: 'Sans pied'
  } },
  treeTrimModel: { label: 'Suspensions du sapin', scenes: interiors, choices: {
    mix: 'Assortiment traditionnel', candy: 'Friandises et sucres d’orge', nordic: 'Étoiles de bois et de paille',
    crystal: 'Glaçons et flocons de cristal', bells: 'Clochettes et nœuds de velours', gingerbread: 'Pain d’épices', none: 'Boules seules'
  } },
  treeGarlandModel: { label: 'Guirlande du sapin', scenes: interiors, choices: {
    ribbon: 'Ruban de velours', beads: 'Perles dorées et nacrées', tinsel: 'Lamé scintillant', popcorn: 'Popcorn et canneberges',
    paperchain: 'Chaîne de papier', pompoms: 'Pompons de laine', oranges: 'Oranges séchées et cannelle', bells: 'Cordon à clochettes', none: 'Sans guirlande'
  } },
  treeTopperModel: { label: 'Cimier du sapin', scenes: interiors, choices: {
    star: 'Étoile à cinq branches', starburst: 'Étoile rayonnante', snowflake: 'Flocon de cristal', angel: 'Ange aux ailes déployées',
    spire: 'Flèche de verre soufflé', bow: 'Grand nœud de velours', none: 'Sans cimier'
  } },
  rockModel: { label: 'Rochers', scenes: outdoors, choices: {
    granite: 'Blocs de granit', slate: 'Dalles de schiste', moraine: 'Galets de moraine', none: 'Sans rochers'
  } },
  ridgeModel: { label: 'Montagnes', scenes: outdoors, choices: {
    alpine: 'Sommets alpins', foothills: 'Collines ondulées', needles: 'Aiguilles rocheuses', none: 'Sans montagnes'
  } }
};

// --- Briques de schéma ---------------------------------------------------------------
const factor = (label, help, min = .5, max = 1.5, step = .05) => ({ type: 'number', min, max, step, default: 1, label, help: `${help} (1 = inchangé).` });
const count = (label, help, max, min = 0) => ({ type: 'number', min, max, step: 1, integer: true, default: 0, label, help: `${help} (0 = automatique, celui du modèle de base).` });
const wearParam = { type: 'number', min: 0, max: 1, step: .05, default: 0, label: 'Usure', help: 'Salissures, zones ternies et éraflures (0 = neuf).' };
const tint = (label, help) => ({ type: 'color', default: '#ffffff', label, help: `${help} (blanc = couleur d’origine).` });
const flag = (label, help) => ({ type: 'bool', default: false, label, help });
const pick = (label, help, values) => ({ type: 'enum', values: { auto: 'Comme le modèle de base', ...values }, default: 'auto', label, help });

const FAMILY_INFO = {
  hearthModel: {
    description: 'Cheminée du salon et du chalet : maçonnerie, manteau et foyer.',
    params: {
      width: factor('Largeur', 'Largeur de la cheminée', .6, 1.6),
      height: factor('Hauteur', 'Hauteur de la cheminée, manteau compris', .6, 1.6),
      depth: factor('Profondeur', 'Avancée de la cheminée dans la pièce', .6, 1.6),
      stoneTint: tint('Teinte de la pierre', 'Couleur multipliée sur la maçonnerie'),
      roughness: factor('Rugosité', 'Aspect mat (plus) ou poli (moins) de la pierre', .3, 2),
      mantelThickness: factor('Épaisseur du manteau', 'Épaisseur de la tablette au-dessus du foyer', .5, 2),
      soot: flag('Suie', 'Noircit l’intérieur du foyer et le bord de l’ouverture.')
    }
  },
  flameModel: {
    description: 'Allure des flammes du foyer (forme, vitesse, couleur).',
    params: {
      height: factor('Hauteur des flammes', 'Hauteur des langues de feu', .3, 2),
      width: factor('Largeur des flammes', 'Étalement du feu sur les bûches', .5, 1.8),
      speed: factor('Vitesse', 'Vitesse d’ondulation des flammes', .3, 2.5),
      intensity: factor('Intensité', 'Éclat du feu et de la lumière qu’il projette', .3, 2),
      color: tint('Couleur', 'Teinte multipliée sur les flammes'),
      smokeX: { type: 'number', min: -.45, max: .45, step: .01, default: 0, label: 'Zone de fumée · gauche / droite', help: 'Décale le départ de la fumée dans le foyer.' },
      smokeY: { type: 'number', min: -.4, max: .5, step: .01, default: 0, label: 'Zone de fumée · hauteur', help: 'Déplace le point où le panache commence.' },
      smokeZ: { type: 'number', min: -.4, max: .4, step: .01, default: 0, label: 'Zone de fumée · profondeur', help: 'Déplace le panache vers le fond ou vers la pièce.' },
      smokeWidth: factor('Largeur de la zone de fumée', 'Étendue du panache à sa base', .35, 2.5),
      smokeLeanX: { type: 'number', min: -1, max: 1, step: .01, default: 0, label: 'Orientation · gauche / droite', help: 'Incline le panache vers la gauche ou la droite.' },
      smokeLeanZ: { type: 'number', min: -1, max: 1, step: .01, default: 0, label: 'Orientation · avant / arrière', help: 'Incline le panache vers la pièce ou vers le fond.' }
    }
  },
  flakeModel: {
    description: 'Neige qui tombe devant la scène.',
    params: {
      size: factor('Taille des flocons', 'Taille moyenne des flocons', .4, 2.5),
      density: factor('Densité', 'Nombre de flocons à l’écran', .2, 3),
      fallSpeed: factor('Vitesse de chute', 'Vitesse de descente', .3, 2.5),
      sway: factor('Balancement', 'Amplitude des oscillations latérales', 0, 3),
      color: tint('Couleur', 'Teinte des flocons')
    }
  },
  cloudModel: {
    description: 'Nuages animés du ciel, avec un modèle photo réaliste à volumes et éclairage détaillé.',
    params: {
      coverage: factor('Couverture', 'Part du ciel couverte', .2, 2),
      opacity: factor('Opacité', 'Épaisseur visuelle des nuages', .2, 1.5),
      speed: factor('Vitesse', 'Vitesse de défilement', 0, 3),
      altitude: factor('Altitude', 'Hauteur des nuages dans le ciel', .5, 1.5),
      tint: tint('Teinte', 'Couleur multipliée sur les nuages')
    }
  },
  auroraModel: {
    description: 'Aurore boréale des scènes extérieures.',
    params: {
      intensity: factor('Intensité', 'Luminosité de l’aurore', 0, 3),
      height: factor('Hauteur', 'Étendue verticale des voiles', .4, 2),
      speed: factor('Vitesse', 'Vitesse d’ondulation', 0, 3),
      primary: tint('Couleur principale', 'Teinte du bas des voiles'),
      secondary: tint('Couleur secondaire', 'Teinte du haut des voiles')
    }
  },
  floorModel: {
    description: 'Revêtement du sol des pièces intérieures.',
    params: {
      tint: tint('Teinte', 'Couleur multipliée sur le sol'),
      scale: factor('Taille du motif', 'Taille des lames, carreaux ou dalles', .4, 2.5),
      gloss: factor('Brillance', 'Vernis ou poli : plus haut = reflets plus nets', 0, 2),
      wear: wearParam
    }
  },
  wallModel: {
    description: 'Revêtement des murs des pièces intérieures.',
    params: {
      tint: tint('Teinte', 'Couleur multipliée sur les murs'),
      scale: factor('Taille du motif', 'Taille des briques, lames, carreaux ou motifs', .4, 2.5),
      gloss: factor('Brillance', 'Satiné ou mat', 0, 2),
      wear: wearParam,
      mortarTint: tint('Teinte du joint', 'Couleur multipliée sur les joints de mortier, de coulis ou de rainures (briques, pierres, carreaux)'),
      accentTint: tint('Teinte du motif', 'Couleur des motifs imprimés (papier damassé, toile de Jouy, rayures)')
    }
  },
  baseboardModel: {
    description: 'Plinthe au pied des murs : hauteur, moulure et finition.',
    params: {
      height: factor('Hauteur', 'Hauteur de la plinthe', .5, 2.5),
      tint: tint('Teinte', 'Couleur multipliée sur la plinthe'),
      gloss: factor('Brillance', 'Laque brillante (plus haut) ou peinture mate (moins)', 0, 2)
    }
  },
  treeStandModel: {
    description: 'Pied (socle) du sapin d’intérieur.',
    params: {
      scale: factor('Taille', 'Taille du pied par rapport au tronc', .6, 1.6),
      tint: tint('Teinte', 'Couleur multipliée sur le pied'),
      skirt: flag('Jupe', 'Jupe de tissu écossais autour du pied (toujours présente avec « Celui du modèle de sapin »)'),
      skirtTint: tint('Teinte de la jupe', 'Couleur multipliée sur la jupe')
    }
  },
  treeTrimModel: {
    description: 'Décorations suspendues en plus des boules du sapin.',
    params: {
      density: factor('Quantité', 'Nombre de suspensions', .25, 2),
      scale: factor('Taille', 'Taille des suspensions', .6, 1.6)
    }
  },
  treeGarlandModel: {
    description: 'Guirlande enroulée autour du sapin.',
    params: {
      scale: factor('Taille', 'Grosseur des éléments de la guirlande', .6, 1.6),
      tint: tint('Teinte', 'Couleur multipliée sur la guirlande (le ruban suit la palette)')
    }
  },
  treeTopperModel: {
    description: 'Ornement posé à la cime du sapin.',
    params: {
      scale: factor('Taille', 'Taille du cimier', .6, 1.6)
    }
  },
  candleModel: {
    description: 'Bougies posées sur le manteau de la cheminée.',
    params: {
      count: count('Nombre', 'Nombre de bougies', 12),
      heightMin: factor('Hauteur minimale', 'Hauteur de la plus petite bougie', .3, 2.5),
      heightMax: factor('Hauteur maximale', 'Hauteur de la plus grande bougie', .3, 2.5),
      waxColor: tint('Couleur de la cire', 'Teinte multipliée sur la cire'),
      flameIntensity: factor('Intensité de la flamme', 'Éclat des flammes et de leur lumière', 0, 3),
      drips: flag('Coulures', 'Ajoute des coulures de cire sur les bougies.')
    }
  },
  garlandModel: {
    description: 'Guirlande suspendue au manteau de la cheminée.',
    params: {
      density: factor('Densité du feuillage', 'Quantité de branches le long de la guirlande', .3, 2.5),
      bulbCount: count('Nombre d’ampoules', 'Nombre d’ampoules', 200),
      bulbColor: tint('Couleur des ampoules', 'Teinte multipliée sur les ampoules'),
      foliageTint: tint('Teinte du feuillage', 'Couleur multipliée sur les branches'),
      sag: factor('Retombée', 'Profondeur des festons', 0, 2.5)
    }
  },
  logModel: {
    description: 'Bois qui brûle dans le foyer.',
    params: {
      count: count('Nombre de bûches', 'Nombre de bûches', 12),
      length: factor('Longueur', 'Longueur des bûches', .5, 1.5),
      thickness: factor('Épaisseur', 'Diamètre des bûches', .5, 2),
      barkTint: tint('Couleur du bois', 'Personnalise la teinte des bûches dans le foyer.'),
      embers: factor('Braises', 'Lueur des braises sous les bûches', 0, 3)
    }
  },
  basketModel: {
    description: 'Réserve de bois à côté de la cheminée.',
    params: {
      scale: factor('Taille', 'Taille du contenant', .5, 1.8),
      fill: factor('Remplissage', 'Quantité de bûches rangées', 0, 1.5),
      tint: tint('Teinte', 'Couleur multipliée sur le contenant'),
      side: pick('Côté', 'Côté de la cheminée où poser la réserve.', { left: 'À gauche', right: 'À droite' })
    }
  },
  giftModel: {
    description: 'Cadeaux au pied du sapin et près de la cheminée.',
    params: {
      count: count('Nombre', 'Nombre de cadeaux', 40),
      scale: factor('Taille', 'Taille moyenne des paquets', .5, 1.8),
      paperStyle: pick('Motif du papier', 'Motif imprimé sur l’emballage', { dots: 'Pois', stripes: 'Rayures', stars: 'Étoiles dorées', flakes: 'Flocons dorés' }),
      paperTint: tint('Teinte du papier', 'Couleur multipliée sur l’emballage'),
      ribbonTint: tint('Teinte du ruban', 'Couleur multipliée sur les rubans'),
      bows: flag('Nœuds bouffants', 'Nœuds à boucles plus nombreuses et plus gonflées.'),
      snowDusted: flag('Saupoudrés de neige', 'Pose une fine couche de neige sur les paquets.')
    }
  },
  rugModel: {
    description: 'Tapis au sol.',
    params: {
      width: factor('Largeur', 'Largeur du tapis', .5, 2),
      length: factor('Longueur', 'Longueur du tapis', .5, 2),
      tint: tint('Teinte', 'Couleur multipliée sur le tapis'),
      pile: factor('Épaisseur de la laine', 'Relief du tissage', 0, 2)
    }
  },
  seatModel: {
    description: 'Assise du chalet (canapé, fauteuil, banc).',
    params: {
      scale: factor('Taille', 'Taille du meuble', .7, 1.4),
      fabricTint: tint('Teinte du tissu', 'Couleur multipliée sur le tissu'),
      woodTint: tint('Teinte du bois', 'Couleur multipliée sur le bois'),
      cushions: count('Coussins', 'Nombre de coussins', 6)
    }
  },
  lampModel: {
    description: 'Suspension lumineuse du chalet.',
    params: {
      drop: factor('Hauteur de suspension', 'Longueur de la tige ou de la chaîne', .3, 2),
      scale: factor('Taille', 'Taille de la suspension', .5, 1.8),
      intensity: factor('Intensité', 'Puissance de l’éclairage', 0, 3),
      lightColor: tint('Couleur de la lumière', 'Teinte multipliée sur la lumière émise')
    }
  },
  rockModel: {
    description: 'Rochers des scènes extérieures.',
    params: {
      density: factor('Densité', 'Nombre de rochers', 0, 3),
      scale: factor('Taille', 'Taille moyenne des blocs', .3, 2.5),
      tint: tint('Teinte', 'Couleur multipliée sur la roche'),
      snowCover: factor('Neige', 'Quantité de neige posée sur les rochers', 0, 2),
      layout: pick('Répartition', 'Disposition des rochers.', { clustered: 'En amas', scattered: 'Éparpillés' })
    }
  },
  ridgeModel: {
    description: 'Chaîne de montagnes à l’horizon des scènes extérieures.',
    params: MOUNTAIN_PARAMS
  }
};

// Paramètres réellement lus par le code de construction, par famille (à compléter au câblage).
export const READ_BY_BUILDERS = { ...Object.fromEntries(Object.keys(BUILTIN_DECOR_MODELS).map(family => [family, []])), hearthModel: ['width', 'height', 'depth', 'stoneTint', 'roughness', 'mantelThickness', 'soot'], candleModel: ['count', 'heightMin', 'heightMax', 'waxColor', 'flameIntensity', 'drips'], garlandModel: ['density', 'bulbCount', 'bulbColor', 'foliageTint', 'sag'], basketModel: ['scale', 'fill', 'tint', 'side'], logModel: ['count', 'length', 'thickness', 'barkTint', 'embers'], flameModel: ['height', 'width', 'speed', 'intensity', 'color', 'smokeX', 'smokeY', 'smokeZ', 'smokeWidth', 'smokeLeanX', 'smokeLeanZ'], flakeModel: ['size', 'density', 'fallSpeed', 'sway', 'color'], giftModel: ['count', 'scale', 'paperStyle', 'paperTint', 'ribbonTint', 'bows', 'snowDusted'], rugModel: ['width', 'length', 'tint', 'pile'], seatModel: ['scale', 'fabricTint', 'woodTint', 'cushions'], lampModel: ['drop', 'scale', 'intensity', 'lightColor'], auroraModel: ['intensity', 'height', 'speed', 'primary', 'secondary'], rockModel: ['density', 'scale', 'tint', 'snowCover', 'layout'], cloudModel: ['coverage', 'opacity', 'speed', 'altitude', 'tint'], ridgeModel: Object.keys(MOUNTAIN_PARAMS), floorModel: ['tint', 'scale', 'gloss', 'wear'], wallModel: ['tint', 'scale', 'gloss', 'wear', 'mortarTint', 'accentTint'], baseboardModel: ['height', 'tint', 'gloss'], treeStandModel: ['scale', 'tint', 'skirt', 'skirtTint'], treeTrimModel: ['density', 'scale'], treeGarlandModel: ['scale', 'tint'], treeTopperModel: ['scale'] };

// Registre : familles, schéma et presets intégrés (un par choix existant, 'none' compris).
export const COMPONENT_FAMILIES = Object.fromEntries(Object.entries(BUILTIN_DECOR_MODELS).map(([family, spec]) => [family, {
  label: spec.label,
  description: FAMILY_INFO[family].description,
  scenes: spec.scenes,
  params: FAMILY_INFO[family].params,
  presets: Object.fromEntries(Object.entries(spec.choices).map(([id, label]) => [id, { name: { fr: label }, base: id, params: {} }]))
}]));

export const isComponentFamily = family => typeof family === 'string' && Object.hasOwn(COMPONENT_FAMILIES, family);
export const builtinBases = family => Object.keys(BUILTIN_DECOR_MODELS[family].choices).filter(id => id !== 'none');

export function defaultParams(family) {
  return Object.fromEntries(Object.entries(COMPONENT_FAMILIES[family].params).map(([key, rule]) => [key, rule.default]));
}

// --- Validation ----------------------------------------------------------------------
export class ComponentModelError extends Error {
  constructor(errors) {
    super(`Modèle de composant invalide :\n- ${errors.join('\n- ')}`);
    this.name = 'ComponentModelError';
    this.status = 400;
    this.errors = errors;
  }
}

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fr = list => list.map(value => `« ${value} »`).join(', ');
const COLOR = /^#[0-9a-f]{6}$/;
const KEYS = new Set(['id', 'name', 'base', 'params']);
// Les libellés sont insérés tels quels dans les menus de l'interface : pas de balisage.
const MARKUP = /[<>&"]/;

function validateName(raw, errors) {
  if (!isObject(raw) || typeof raw.fr !== 'string' || !raw.fr.trim()) { errors.push('name.fr (nom français) est obligatoire.'); return; }
  const extra = Object.keys(raw).filter(key => key !== 'fr' && key !== 'en');
  if (extra.length) { errors.push(`name : langue inconnue ${fr(extra)} (fr et en seulement).`); return; }
  for (const lang of ['fr', 'en']) {
    if (raw[lang] === undefined) continue;
    if (typeof raw[lang] !== 'string' || raw[lang].length > 80) { errors.push(`name.${lang} doit être un texte de 80 caractères au plus.`); return; }
    if (MARKUP.test(raw[lang])) { errors.push(`name.${lang} ne doit contenir ni <, >, & ni guillemets droits.`); return; }
  }
  return raw.en?.trim() ? { fr: raw.fr.trim(), en: raw.en.trim() } : { fr: raw.fr.trim() };
}

export function validateParam(rule, value) {
  if (rule.type === 'number') {
    return typeof value === 'number' && Number.isFinite(value) && value >= rule.min && value <= rule.max && (!rule.integer || Number.isInteger(value));
  }
  if (rule.type === 'color') return typeof value === 'string' && COLOR.test(value.toLowerCase());
  if (rule.type === 'bool') return typeof value === 'boolean';
  if (rule.type === 'enum') return typeof value === 'string' && Object.hasOwn(rule.values, value);
  return false;
}

function describe(rule) {
  if (rule.type === 'number') return `${rule.integer ? 'un entier' : 'un nombre'} entre ${rule.min} et ${rule.max}`;
  if (rule.type === 'color') return 'une couleur #rrggbb';
  if (rule.type === 'bool') return 'true ou false';
  return `une valeur parmi ${fr(Object.keys(rule.values))}`;
}

// Valide et normalise { id, name:{fr,en?}, base, params? } ; lève ComponentModelError avec
// la liste complète des problèmes. Les paramètres absents restent absents (défauts à la résolution).
export function validateComponentModel(family, raw, { expectedId } = {}) {
  if (!isComponentFamily(family)) throw new ComponentModelError([`famille « ${family} » inconnue (valeurs : ${fr(Object.keys(COMPONENT_FAMILIES))}).`]);
  if (!isObject(raw)) throw new ComponentModelError(['le fichier doit contenir un objet JSON.']);
  const errors = [], data = {};
  for (const key of Object.keys(raw)) if (!KEYS.has(key)) errors.push(`clé inconnue « ${key} » (id, name, base, params).`);

  if (typeof raw.id !== 'string' || !ID_PATTERN.test(raw.id) || raw.id.length > COMPONENT_ID_MAX) {
    errors.push(`id « ${raw.id} » invalide (minuscules, chiffres et tirets, ${COMPONENT_ID_MAX} caractères au plus).`);
  } else if (raw.id === 'none') errors.push('l’id « none » est réservé (absence du composant).');
  else if (expectedId !== undefined && raw.id !== expectedId) errors.push(`l’id « ${raw.id} » ne correspond pas au fichier « ${expectedId} ».`);
  else data.id = raw.id;

  const name = validateName(raw.name, errors);
  if (name) data.name = name;

  const bases = builtinBases(family);
  if (!bases.includes(raw.base)) errors.push(`base « ${raw.base} » inconnue pour ${family} (valeurs : ${fr(bases)}).`);
  else data.base = raw.base;

  if (raw.params !== undefined) {
    if (!isObject(raw.params)) errors.push('params doit être un objet { paramètre: valeur }.');
    else {
      const schema = COMPONENT_FAMILIES[family].params;
      data.params = {};
      for (const [key, value] of Object.entries(raw.params)) {
        const rule = schema[key];
        if (!rule) { errors.push(`paramètre inconnu « ${key} » (valeurs : ${fr(Object.keys(schema))}).`); continue; }
        if (!validateParam(rule, value)) errors.push(`params.${key} doit être ${describe(rule)} (reçu : ${JSON.stringify(value)}).`);
        else data.params[key] = rule.type === 'color' ? value.toLowerCase() : value;
      }
    }
  }
  if (errors.length) throw new ComponentModelError(errors);
  return data;
}

export function serializeComponentModel(family, raw, options) {
  const data = validateComponentModel(family, raw, options);
  const ordered = { id: data.id, name: data.name, base: data.base };
  if (data.params && Object.keys(data.params).length) {
    // Ordre du schéma, pour des fichiers stables et lisibles.
    ordered.params = Object.fromEntries(Object.keys(COMPONENT_FAMILIES[family].params).filter(key => key in data.params).map(key => [key, data.params[key]]));
  }
  return `${JSON.stringify(ordered, null, 2)}\n`;
}

// --- Fusion intégrés + personnalisés ---------------------------------------------------
// files : liste de [famille, id du fichier, JSON brut]. Un fichier de même id remplace
// l'intégré à sa place ; les autres s'ajoutent (triés par id) avant « none ».
// Résultat : { famille: [{ id, name, base, params, builtin, custom }] } dans l'ordre des menus.
export function mergeComponentPresets(files = [], { onError } = {}) {
  const result = {};
  for (const [family, spec] of Object.entries(COMPONENT_FAMILIES)) {
    result[family] = Object.entries(spec.presets).map(([id, preset]) => ({ id, ...preset, params: { ...preset.params }, builtin: true, custom: false }));
  }
  const sorted = [...files].sort(([fa, a], [fb, b]) => fa.localeCompare(fb) || a.localeCompare(b));
  for (const [family, fileId, raw] of sorted) {
    let data;
    try { data = validateComponentModel(family, raw, { expectedId: fileId }); }
    catch (error) { onError?.(family, fileId, error); continue; }
    const list = result[family];
    const entry = { id: data.id, name: data.name, base: data.base, params: data.params ?? {}, custom: true };
    const index = list.findIndex(item => item.id === data.id);
    if (index >= 0) list[index] = { ...entry, builtin: true };
    else {
      const none = list.findIndex(item => item.id === 'none');
      list.splice(none >= 0 ? none : list.length, 0, { ...entry, builtin: false });
    }
  }
  return result;
}

// Personnalisés de content/components/<famille>/<id>.json, inclus par Vite à la compilation.
// import.meta.env n'existe que sous Vite (absent sous node:test) : la liste est alors vide,
// et le serveur de l'éditeur lit lui-même le disque (tools/scene-files.mjs).
const customFiles = import.meta.env
  ? Object.entries(import.meta.glob('/content/components/*/*.json', { eager: true, import: 'default' }))
    .map(([path, data]) => { const parts = path.split('/'); return [parts.at(-2), parts.at(-1).replace(/\.json$/, ''), data]; })
  : [];

const onError = (family, id, error) => console.error(`content/components/${family}/${id}.json ignoré : ${error.message}`);

export const COMPONENT_PRESETS = mergeComponentPresets(customFiles, { onError });

// Décors des créations installées depuis la bibliothèque ([famille, id, JSON brut]), conservés quand
// l'éditeur recharge les siens.
const libraryComponents = new Map();
export function addLibraryComponents(files) {
  for (const [family, id, raw] of files) if (isComponentFamily(family)) libraryComponents.set(`${family}/${id}`, [family, id, raw]);
  const next = mergeComponentPresets([...customFiles, ...libraryComponents.values()], { onError });
  for (const [family, list] of Object.entries(next)) COMPONENT_PRESETS[family].splice(0, Infinity, ...list);
  return COMPONENT_PRESETS;
}

// Mise à jour à chaud (éditeur) : remplace les modèles personnalisés par files ([famille, id, JSON brut])
// ou par la réponse de GET /__editor/components ({ famille: { presets } }). Les listes de
// COMPONENT_PRESETS sont modifiées en place. Les tables dérivées de decor-models.js se
// recalculent par son propre setCustomComponents, à appeler de préférence.
export function setCustomComponents(files) {
  if (!Array.isArray(files)) {
    files = Object.entries(files).flatMap(([family, spec]) => isComponentFamily(family)
      ? (spec?.presets ?? []).filter(preset => preset.custom && !preset.error)
        .map(({ id, name, base, params }) => [family, id, { id, name, base, ...(params && Object.keys(params).length ? { params } : {}) }])
      : []);
  }
  const next = mergeComponentPresets([...libraryComponents.values(), ...files], { onError });
  for (const [family, list] of Object.entries(next)) COMPONENT_PRESETS[family].splice(0, Infinity, ...list);
  return COMPONENT_PRESETS;
}

// { base, params } prêts pour le builder : params = défauts neutres du schéma + ceux du preset.
// Un id inconnu retombe sur le premier choix de la famille (comme la validation des réglages).
export function resolveComponent(family, id, presets = COMPONENT_PRESETS) {
  if (!isComponentFamily(family)) throw new ComponentModelError([`famille « ${family} » inconnue.`]);
  const list = presets[family];
  const preset = list.find(item => item.id === id) ?? list[0];
  return {
    id: preset.id, base: preset.base, name: preset.name,
    params: { ...defaultParams(family), ...preset.params },
    builtin: preset.builtin, custom: preset.custom
  };
}
