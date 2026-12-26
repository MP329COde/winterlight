// Ce que le moteur sait chercher sur une photo. Rien n'est propre à une scène : la liste couvre une maison, un
// intérieur, un jardin et un paysage, en toute saison. Module pur.
//
// mot : texte donné au détecteur ; type : nom dans l'inventaire (deux mots peuvent désigner le même type) ;
// ou : 'dedans', 'dehors' ou 'tous' ; bati : ses arêtes renseignent la caméra ; zoom : petit objet, cherché aussi
// de près ; un : un seul élément attendu (les morceaux sont réunis) ; seuil : confiance minimale.

const E = (mot, type, famille, ou, options = {}) => ({ mot, type, famille, ou, bati: false, zoom: false, un: false, seuil: .5, ...options });
const BATI = { bati: true }, PETIT = { zoom: true };

export const VOCABULAIRE = [
  // Grandes zones, d'abord : elles disent aussi si l'on est dedans ou dehors.
  E('sky', 'ciel', 'zone', 'tous', { un: true }),
  E('ceiling', 'plafond', 'structure', 'dedans', { bati: true }),
  E('floor', 'sol', 'structure', 'dedans', { bati: true }),
  E('house', 'maison', 'structure', 'dehors', BATI),
  E('ground', 'terrain', 'zone', 'dehors', { un: true }),
  E('snow on the ground', 'neige au sol', 'zone', 'dehors', { un: true }),
  E('lake', 'eau', 'zone', 'dehors', { un: true }),
  E('frozen lake', 'eau', 'zone', 'dehors', { un: true, variante: 'gelée' }),
  E('water surface', 'eau', 'zone', 'dehors', { un: true }),
  E('grass', 'herbe', 'zone', 'dehors', { un: true }),
  E('mountain', 'relief', 'zone', 'dehors'),
  E('road', 'chemin', 'zone', 'dehors'),
  E('stone path', 'chemin', 'zone', 'dehors'),

  // Structure.
  E('wall', 'mur', 'structure', 'tous', BATI),
  E('roof', 'toit', 'structure', 'dehors'),
  E('chimney', 'cheminée de toit', 'structure', 'dehors', { ...BATI, ...PETIT }),
  E('ceiling beam', 'poutre', 'structure', 'dedans', BATI),
  E('column', 'poteau', 'structure', 'tous', BATI),
  E('wooden post', 'poteau', 'structure', 'dehors', BATI),
  E('black metal post', 'poteau', 'structure', 'tous', { ...BATI, variante: 'métal' }),
  E('mezzanine', 'mezzanine', 'structure', 'dedans', BATI),
  E('staircase', 'escalier', 'structure', 'tous'),
  E('porch', 'porche', 'structure', 'dehors', BATI),
  E('wooden deck', 'terrasse', 'structure', 'dehors', BATI),
  E('balcony', 'balcon', 'structure', 'dehors', BATI),
  E('railing', 'garde-corps', 'structure', 'tous', BATI),
  E('glass railing', 'garde-corps', 'structure', 'tous', { ...BATI, variante: 'verre' }),
  E('dock', 'ponton', 'structure', 'dehors', PETIT),
  E('fence', 'clôture', 'structure', 'dehors'),
  E('stone wall', 'muret', 'structure', 'dehors'),

  // Ouvertures.
  E('window', 'fenêtre', 'ouverture', 'tous', { ...BATI, zoom: true }),
  E('glass door', 'porte vitrée', 'ouverture', 'tous', BATI),
  E('door', 'porte', 'ouverture', 'tous', BATI),
  E('curtain', 'rideau', 'textile', 'dedans'),

  // Mobilier.
  E('sofa', 'canapé', 'mobilier', 'dedans', BATI),
  E('armchair', 'fauteuil', 'mobilier', 'dedans'),
  E('chair', 'chaise', 'mobilier', 'dedans', PETIT),
  E('stool', 'tabouret', 'mobilier', 'dedans', PETIT),
  E('bench', 'banc', 'mobilier', 'tous', PETIT),
  E('coffee table', 'table basse', 'mobilier', 'dedans', BATI),
  E('side table', 'table d’appoint', 'mobilier', 'dedans', PETIT),
  E('dining table', 'table à manger', 'mobilier', 'dedans', BATI),
  E('desk', 'bureau', 'mobilier', 'dedans', BATI),
  E('bed', 'lit', 'mobilier', 'dedans', BATI),
  E('bookshelf', 'bibliothèque', 'mobilier', 'dedans', BATI),
  E('wall shelf', 'étagère', 'mobilier', 'dedans', { ...BATI, ...PETIT }),
  E('sideboard', 'buffet', 'mobilier', 'dedans', BATI),
  E('television', 'télévision', 'mobilier', 'dedans', BATI),
  E('outdoor wooden chair', 'fauteuil de jardin', 'mobilier', 'dehors', PETIT),
  E('outdoor table', 'table de jardin', 'mobilier', 'dehors', PETIT),
  E('tree stump', 'souche', 'mobilier', 'tous', PETIT),

  // Cuisine.
  E('kitchen island', 'îlot de cuisine', 'cuisine', 'dedans', BATI),
  E('kitchen cabinet', 'meuble de cuisine', 'cuisine', 'dedans', BATI),
  E('refrigerator', 'réfrigérateur', 'cuisine', 'dedans', BATI),
  E('oven', 'four', 'cuisine', 'dedans', { ...BATI, ...PETIT }),
  E('range hood', 'hotte', 'cuisine', 'dedans', { ...BATI, ...PETIT }),
  E('kitchen counter', 'plan de travail', 'cuisine', 'dedans', BATI),
  E('kitchen sink', 'évier', 'cuisine', 'dedans', PETIT),

  // Feu et lumières.
  E('fireplace', 'cheminée', 'feu', 'tous'),
  E('wood stove', 'poêle', 'feu', 'dedans'),
  E('fire pit', 'brasero', 'feu', 'dehors', PETIT),
  E('flame', 'flammes', 'feu', 'tous', PETIT),
  E('recessed ceiling light', 'spot', 'lumière', 'tous', PETIT),
  E('pendant lamp', 'suspension', 'lumière', 'tous', PETIT),
  E('chandelier', 'lustre', 'lumière', 'dedans', PETIT),
  E('table lamp', 'lampe à poser', 'lumière', 'tous', PETIT),
  E('floor lamp', 'lampadaire', 'lumière', 'tous', PETIT),
  E('wall lamp', 'applique', 'lumière', 'tous', PETIT),
  E('lantern', 'lanterne', 'lumière', 'tous', PETIT),
  E('candle', 'bougie', 'lumière', 'tous', PETIT),
  E('string lights', 'guirlande lumineuse', 'lumière', 'tous', PETIT),
  E('street lamp', 'lampadaire extérieur', 'lumière', 'dehors', PETIT),

  // Végétation.
  E('christmas tree', 'sapin décoré', 'végétation', 'tous'),
  E('pine tree', 'conifère', 'végétation', 'tous', { seuil: .4 }),
  E('bare tree', 'arbre nu', 'végétation', 'tous', { seuil: .4 }),
  E('birch tree', 'bouleau', 'végétation', 'tous', { seuil: .4 }),
  E('leafy tree', 'feuillu', 'végétation', 'tous', { seuil: .4 }),
  E('forest', 'forêt', 'végétation', 'tous'),
  E('bush', 'buisson', 'végétation', 'dehors', PETIT),
  E('potted plant', 'plante en pot', 'végétation', 'tous', PETIT),

  // Décorations et objets.
  E('christmas garland', 'guirlande', 'décor', 'tous', PETIT),
  E('wreath', 'couronne', 'décor', 'tous', PETIT),
  E('gift box', 'cadeau', 'décor', 'tous', PETIT),
  E('christmas stocking', 'chaussette', 'décor', 'dedans', PETIT),
  E('snowman', 'bonhomme de neige', 'décor', 'dehors', PETIT),
  E('rug', 'tapis', 'textile', 'dedans'),
  E('throw pillow', 'coussin', 'textile', 'tous', PETIT),
  E('blanket', 'plaid', 'textile', 'tous', PETIT),
  E('picture frame', 'cadre', 'décor', 'dedans', { ...BATI, ...PETIT }),
  E('mirror', 'miroir', 'décor', 'dedans', PETIT),
  E('clock', 'horloge', 'décor', 'dedans', PETIT),
  E('book', 'livre', 'objet', 'dedans', PETIT),
  E('vase', 'vase', 'objet', 'dedans', PETIT),
  E('bowl', 'bol', 'objet', 'dedans', PETIT),
  E('cup', 'tasse', 'objet', 'tous', PETIT),
  E('tray', 'plateau', 'objet', 'dedans', PETIT),
  E('plate', 'assiette', 'objet', 'dedans', PETIT),
  E('bottle', 'bouteille', 'objet', 'dedans', PETIT),
  E('basket', 'panier', 'objet', 'tous', PETIT),
  E('stack of firewood', 'bûches', 'objet', 'tous', PETIT),
  E('rock', 'rocher', 'objet', 'dehors', PETIT),
  E('sled', 'luge', 'objet', 'dehors', PETIT),
  E('car', 'voiture', 'objet', 'dehors'),
  E('boat', 'bateau', 'objet', 'dehors', PETIT),

  // Vivants : signalés, jamais reconstruits à l'identique.
  E('person', 'personne', 'vivant', 'tous'),
  E('dog', 'chien', 'vivant', 'tous', PETIT),
  E('cat', 'chat', 'vivant', 'tous', PETIT)
];

// Types que le moteur déduit d'un autre élément : aucun mot n'est cherché pour eux.
export const DEDUITS = [E(null, 'conduit', 'feu', 'dedans', BATI), E(null, 'bloc de glace', 'objet', 'dehors'), E(null, 'porte-bûches', 'objet', 'tous'), E(null, 'pan de pierre', 'structure', 'dedans', BATI)];

// Mots qui départagent dedans et dehors avant de lancer le reste.
export const INDICES_LIEU = { dedans: ['ceiling', 'floor', 'sofa', 'bed', 'kitchen cabinet'], dehors: ['sky', 'house', 'roof', 'ground', 'snow on the ground', 'grass', 'lake'] };
export const parMot = new Map(VOCABULAIRE.map(v => [v.mot, v]));
export const parType = type => VOCABULAIRE.find(v => v.type === type) ?? DEDUITS.find(v => v.type === type);
// Ce qu'on voit de l'autre côté d'une vitre : le paysage depuis une pièce, le mobilier depuis le jardin.
const PAR_LA_VITRE = {
  dedans: new Set(['terrain', 'neige au sol', 'eau', 'herbe', 'relief', 'chemin', 'ponton', 'rocher', 'buisson', 'terrasse', 'clôture', 'muret']),
  dehors: new Set(['canapé', 'fauteuil', 'chaise', 'table à manger', 'table basse', 'meuble de cuisine', 'bibliothèque', 'rideau', 'lustre', 'poutre'])
};
export const motsPour = lieu => VOCABULAIRE.filter(v => v.ou === 'tous' || v.ou === lieu || PAR_LA_VITRE[lieu].has(v.type));
