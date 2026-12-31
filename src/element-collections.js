// Tables des éléments-collections (charpente, portes, mobilier, cadeaux, table) : clé → libellé français.
// Module pur : aucun import (ni three, ni scene-data.js), pour être lisible par les outils sans rendu.

export const TIMBERS = {
  beam: 'Poutre', hewnbeam: 'Poutre équarrie à la hache', post: 'Poteau', bracedpost: 'Poteau à jambes de force', portal: 'Portique',
  corbelbeam: 'Poutre sur corbeaux', joists: 'Plafond à solives', coffered: 'Plafond à caissons', truss: 'Ferme de charpente', archedtruss: 'Ferme cintrée',
  crosstruss: 'Ferme en ciseaux', halftimber: 'Mur à colombages', crossbrace: 'Croix de Saint-André', hangingbeam: 'Poutre suspendue', pergola: 'Pergola', mantelbeam: 'Linteau de cheminée'
};

export const DOORS = {
  plank: 'Porte à planches', zbrace: 'Porte de chalet en Z', cross: 'Porte à croix', panel4: 'Porte à quatre panneaux', panel6: 'Porte à six panneaux', shaker: 'Porte à cadre simple',
  halfglass: 'Porte à demi vitrée', glazed: 'Porte à petits carreaux', oval: 'Porte à hublot', arched: 'Porte en arc', dutch: 'Porte de ferme coupée', barn: 'Porte coulissante de grange', double: 'Porte double', french: 'Porte-fenêtre double'
};

export const PRESENTS = {
  cube: 'Boîte cubique', flat: 'Boîte plate', tall: 'Boîte haute', long: 'Boîte longue', round: 'Boîte ronde', hexagon: 'Boîte hexagonale', hatbox: 'Boîte à chapeau', cone: 'Cornet surprise',
  cracker: 'Papillote', bottle: 'Bouteille emballée', bag: 'Sac cadeau', pouch: 'Bourse en tissu', star: 'Boîte étoile', heart: 'Boîte cœur', stack: 'Tour de cadeaux', open: 'Boîte ouverte garnie'
};

export const PAPERS = { plain: 'Uni', stripes: 'Rayures', diagonal: 'Rayures obliques', dots: 'Pois', plaid: 'Tartan', gingham: 'Vichy', flakes: 'Flocons', stars: 'Étoiles', firs: 'Petits sapins', chevron: 'Chevrons', kraft: 'Kraft', foil: 'Papier métallisé' };

export const FURNITURE = {
  armchair: 'Fauteuil', wingchair: 'Fauteuil à oreilles', sofa2: 'Canapé deux places', sofa3: 'Canapé trois places', chesterfield: 'Canapé capitonné', sofa4: 'Canapé quatre places', clubchair: 'Fauteuil club', slipper: 'Chauffeuse', bergere: 'Bergère', modernsofa: 'Canapé moderne', lowsofa: 'Canapé bas profond', banquette: 'Banquette capitonnée', rocking: 'Fauteuil à bascule', chair: 'Chaise', stool: 'Tabouret haut',
  pouf: 'Pouf', footbench: 'Repose-pieds', bench: 'Banc d’intérieur', bed: 'Lit double', coffeetable: 'Table basse', logtable: 'Table en rondin', roundtable: 'Table ronde', diningtable: 'Table à manger', diningset: 'Table et quatre chaises',
  sidetable: 'Guéridon', console: 'Console', bookshelf: 'Bibliothèque garnie', dresser: 'Vaisselier', chest: 'Commode', nightstand: 'Table de chevet', trunk: 'Malle ancienne', desk: 'Bureau', clock: 'Horloge comtoise',
  floorlamp: 'Lampadaire de salon', tablelamp: 'Lampe à poser', chandelier: 'Lustre à bougies', antlerlamp: 'Suspension en fer', ladder: 'Échelle à plaids', coatrack: 'Portemanteau', mirror: 'Miroir sur pied', screen: 'Paravent', stove: 'Poêle à bois',
  kitchencounter: 'Plan de travail avec évier', cooker: 'Cuisinière et hotte', fridge: 'Réfrigérateur', bathtub: 'Baignoire sur pieds', toilet: 'Toilettes', washbasin: 'Meuble vasque avec miroir'
};

export const TABLETOP = {
  candles3: 'Trio de bougies', candelabra: 'Candélabre', taper: 'Bougeoir', photophore: 'Photophore en verre', lanternhouse: 'Maison photophore', centerpiece: 'Centre de table en sapin', adventcrown: 'Couronne de l’Avent', belljar: 'Cloche lumineuse',
  teapot: 'Théière et tasses', cocoa: 'Chocolats chauds', wine: 'Verres et carafe', champagne: 'Seau à champagne', placesetting: 'Couvert dressé', fruitbowl: 'Coupe d’oranges', cookies: 'Assiette de biscuits', milk: 'Lait et biscuits du Père Noël',
  yulelog: 'Bûche de Noël', gingerhouse: 'Maison en pain d’épices', cupcakes: 'Présentoir à gâteaux', candyjar: 'Bocal de sucres d’orge', cheese: 'Planche de fromages', nuts: 'Bol de noix', poinsettia: 'Étoile de Noël en pot', vase: 'Vase de houx',
  pineconebowl: 'Coupe de pommes de pin', hourglass: 'Sablier', musicbox: 'Boîte à musique', gramophone: 'Gramophone', letters: 'Lettre au Père Noël', chess: 'Échiquier', minivillage: 'Village miniature', stackedbooks: 'Livres et lunettes'
};

// Décors de jardin (src/props-garden*.js).
export const GARDEN = {
  topiaryball: 'Buis en boule',
  topiarycone: 'Buis en cône lumineux', urn: 'Vasque de branchages', windowbox: 'Jardinière de Noël', basketpost: 'Paniers suspendus',
  arbor: 'Arche de jardin', trellis: 'Treillage garni', birdbath: 'Bain d’oiseaux gelé', sundial: 'Cadran solaire', barreltable: 'Tonneau et chocolats', weathervane: 'Girouette au renne', gate: 'Portillon de jardin',
  nativity: 'Crèche', igloo: 'Igloo', snowfort: 'Fort de neige', kennel: 'Niche du chien', woodshed: 'Abri à bûches', sentry: 'Guérite et soldat de bois', teepee: 'Tipi aux coussins',
  swing: 'Balancelle', cocoacart: 'Chariot à chocolat chaud', gnome: 'Lutin barbu', pinwheel: 'Moulin à vent', windchime: 'Carillon à vent', pump: 'Pompe à eau gelée', wagonwheel: 'Roue de charrette', telescope: 'Longue-vue', skirack: 'Râtelier à skis', fireworks: 'Feux d’artifice'
};

// Jouets et instruments (src/props-toys*.js).
export const TOYS = {
  teddy: 'Ours en peluche', robot: 'Robot de fer-blanc', blocks: 'Cubes en bois', top: 'Toupie', jackbox: 'Diable à ressort', plane: 'Avion de bois', dollhouse: 'Maison de poupée',
  balloon: 'Montgolfière miniature', kite: 'Cerf-volant', marble: 'Circuit de billes', piano: 'Piano droit', guitar: 'Guitare', violin: 'Violon', harp: 'Harpe', trumpet: 'Trompette', radio: 'Poste de radio ancien'
};

// Luminaires (src/props-fixtures*.js).
export const FIXTURES = {
  industrial: 'Suspension d’atelier', globes: 'Trio de globes', wagon: 'Lustre roue de charrette', moravian: 'Étoile de Moravie', hanginglantern: 'Lanterne suspendue', edison: 'Poutre à ampoules',
  sconce: 'Applique à bougies', walllantern: 'Lanterne murale', banker: 'Lampe de banquier', mushroom: 'Lampe champignon', saltlamp: 'Lampe de sel', oillamp: 'Lampe à pétrole',
  fairyjar: 'Bocal de lucioles', paperlamp: 'Lampe en papier', tripod: 'Lampadaire trépied', arc: 'Lampadaire à arc'
};

export const WOOD_LABELS = { oak: 'Chêne clair', walnut: 'Noyer', aged: 'Bois vieilli', honey: 'Pin miel', dark: 'Bois sombre', white: 'Bois blanchi', red: 'Bois peint rouge', green: 'Bois peint vert' };
