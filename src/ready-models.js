// Catalogue de modèles prêts à poser : chaque forme de l'application déclinée en finitions harmonisées.
// Sans three ni DOM. readyModels(trees) → [{ id, category, type, label, look, params }]
// label et look sont des clés françaises, traduites séparément à l'affichage.
import { WINDOW_MODELS } from './window-catalog.js';
import { ALIKE } from './alike-variants.js';
import { ELEMENT_TYPES } from './scene-data.js';
import { MODEL_EFFECTS } from './model-effects.js';
import { FIXTURES, TOYS, DOORS, FURNITURE, GARDEN, PRESENTS, TABLETOP, TIMBERS, WOOD_LABELS } from './element-collections.js';

export const READY_CATEGORIES = {
  trees: 'Sapins naturels', deciduous: 'Arbres d’hiver', decorated: 'Sapins décorés', gifts: 'Cadeaux', lights: 'Décors lumineux', strings: 'Guirlandes et lanternes',
  wreaths: 'Couronnes, chaussettes et soldats', fixtures: 'Luminaires', toys: 'Jouets et musique', table: 'Table et goûter', furniture: 'Mobilier', timber: 'Poutres et charpente', doors: 'Portes',
  windows: 'Fenêtres et vitres', yard: 'Décorations de fête', garden: 'Jardin d’hiver', winter: 'Neige, glace et animaux', village: 'Maisons et village'
};

// Accords de couleurs : une teinte principale, un contrepoint et un ruban.
const SCHEMES = {
  red: ['Rouge et or', '#a3131d', '#f0dfb8', '#c9932e'], green: ['Vert sapin et crème', '#1f4a34', '#efe6cf', '#a3131d'],
  blue: ['Bleu nuit et argent', '#1c2f55', '#dfe5ec', '#c3c9d1'], white: ['Blanc et or', '#ece6da', '#c9a04e', '#c9932e'],
  rose: ['Rose poudré et cuivre', '#c98a8c', '#f3e4dc', '#a8623f'], black: ['Noir et or', '#1d1c1f', '#c9a04e', '#c9932e'],
  wine: ['Bordeaux et ivoire', '#5a1222', '#efe6d2', '#efe6d2'], ice: ['Bleu glacier et blanc', '#8fb4c9', '#f4f7f9', '#f4f7f9']
};
const scheme = key => ({ look: SCHEMES[key][0], color: SCHEMES[key][1], accent: SCHEMES[key][2], ribbon: SCHEMES[key][3] });
const COLORS = { warm: 'Blanc chaud', cold: 'Blanc froid', gold: 'Doré', multicolor: 'Multicolore', candy: 'Rouge et blanc', ice: 'Glace' };
const METALS = { brass: 'Laiton', silver: 'Argent', copper: 'Cuivre', iron: 'Fer' };
const FABRICS = [
  { look: 'Velours bordeaux', fabric: 'velvet', color: '#6d1a28', accent: '#e6d8b8', wood: 'walnut' },
  { look: 'Velours vert sapin', fabric: 'velvet', color: '#24483a', accent: '#d9b56a', wood: 'dark' },
  { look: 'Lin naturel', fabric: 'linen', color: '#cbbda3', accent: '#a3131d', wood: 'oak' },
  { look: 'Maille écrue', fabric: 'knit', color: '#e6dcc8', accent: '#8a9a86', wood: 'white' },
  { look: 'Cuir cognac', fabric: 'leather', color: '#8a4b27', accent: '#e6d8b8', wood: 'aged' }
];

const slug = text => text.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const woods = (...ids) => ids.map(wood => ({ look: WOOD_LABELS[wood], wood }));
const lamps = (key, ...ids) => ids.map(id => ({ look: COLORS[id], [key]: id }));

export function readyModels(trees = []) {
  const models = [], seen = new Set();
  // Une finition ne garde que les réglages qui agissent ; deux finitions devenues égales n'en font qu'une.
  const add = (category, type, label, { look = '', ...params }) => {
    const useful = MODEL_EFFECTS[type]?.[params.item]?.split(' ');
    if (useful) for (const key of Object.keys(params)) if (key !== 'item' && !useful.includes(key)) delete params[key];
    const key = `${type}:${JSON.stringify(Object.entries(params).sort(([a], [b]) => a < b ? -1 : 1))}`;
    if (seen.has(key) || ALIKE.has(`${type}|${label}|${look}`)) return;
    seen.add(key);
    models.push({ id: slug([type, params.item, label, look].filter(Boolean).join(' ')), category, type, label, look, params });
  };
  const acts = (type, item, key) => MODEL_EFFECTS[type][item].split(' ').includes(key);
  const each = (table, run) => Object.entries(table).forEach(([item, label], index) => run(item, label, index));

  // Sapins : toutes les silhouettes, nature puis habillées de deux décors chacune.
  const dress = [['classic', 'warm', 'Classique rouge et or'], ['nordic', 'cold', 'Nordique blanc et argent'], ['royal', 'ice', 'Bleu royal'],
    ['emerald', 'gold', 'Émeraude et cuivre'], ['rose', 'warm', 'Rose poudré'], ['classic', 'multicolor', 'Guirlande multicolore']];
  trees.forEach((tree, i) => {
    add('trees', 'conifer', tree.label, { model: tree.id, height: 3.6 });
    if (tree.interior === false) return;
    for (const step of [i, i + 3]) {
      const [palette, lightColor, look] = dress[step % dress.length];
      // Les silhouettes nommées pour leur neige la gardent une fois décorées.
      add('decorated', 'tree', tree.label, { look, model: tree.id, palette, lightColor, ...(/givr|neige|poudr/i.test(tree.label) ? { snow: true } : {}) });
    }
  });

  for (const [item, label] of [['bauble', 'Boule'], ['star', 'Étoile'], ['bell', 'Cloche'], ['bow', 'Nœud'], ['pinecone', 'Pomme de pin'], ['icicle', 'Stalactite de verre']])
    for (const [look, color] of item === 'pinecone' ? [['Naturelle', '#5a3a22']] : item === 'icicle' ? [['Givre', '#cfe6f5']] : [['Rouge', '#b3202a'], ['Doré', '#c9a45c'], ['Bleu', '#28508f'], ['Vert', '#2f6b45']])
      add('toys', 'ornament', `${label} à accrocher`, { item, look, color });
  for (const [item, label] of [['mound', 'Bosse de neige'], ['hill', 'Colline'], ['mountain', 'Montagne'], ['ridge', 'Crête']])
    for (const [surface, look] of [['snow', 'Enneigée'], ['rock', 'Rocheuse'], ['grass', 'Herbeuse']])
      add('winter', 'terrain', label, { item, surface, look, ...(item === 'mountain' ? { radius: 12, height: 7, peaks: 3, sharpness: 1.3, gullies: .7, rockFaces: .6 } : item === 'ridge' ? { radius: 6, height: 2.5 } : item === 'mound' ? { radius: 2, height: .5 } : {}) });
  for (const [item, label] of [['skis', 'Skis et bâtons'], ['snowballs', 'Boules de neige'], ['crate', 'Cageot de pommes']])
    add('yard', 'keepsake', label, { item });

  const PAPERS = [['stripes', 'red', 'satin', 'Rayures'], ['firs', 'green', 'sprig', 'Petits sapins'], ['stars', 'blue', 'rosette', 'Étoiles'], ['foil', 'white', 'satin', 'Papier métallisé'],
    ['dots', 'rose', 'pompom', 'Pois'], ['kraft', 'wine', 'twine', 'Kraft'], ['plaid', 'red', 'rosette', 'Tartan'], ['flakes', 'ice', 'satin', 'Flocons']];
  each(PRESENTS, (item, label) => PAPERS.forEach(([paper, tint, bow, look]) => add('gifts', 'present', label, { item, ...scheme(tint), look, paper, bow })));

  each(FURNITURE, (item, label) => {
    const looks = acts('furniture', item, 'fabric') ? FABRICS : acts('furniture', item, 'wood') ? woods('oak', 'walnut', 'dark', 'white', 'aged')
      : item === 'tablelamp' ? ['red', 'green', 'white', 'blue'].map(scheme) : [{ look: 'Allumé', lit: true }, { look: 'Éteint', lit: false }];
    looks.forEach(look => add('furniture', 'furniture', label, { item, ...look }));
  });

  const chinas = [['Porcelaine blanche', '#f3efe6'], ['Faïence rouge', '#8f1f24'], ['Grès bleu', '#3f5870'], ['Céladon', '#8fa893']];
  each(TABLETOP, (item, label) => {
    const has = key => acts('tabletop', item, key);
    const metals = Object.entries(METALS).map(([metal, look]) => ({ look, metal }));
    // La finition porte le nom de ce qui se voit le plus : porcelaine, teinte, puis métal ou bois.
    const looks = has('china') ? chinas.map(([look, china], i) => ({ ...metals[i], look, china }))
      : has('color') ? ['red', 'green', 'blue', 'white'].map((key, i) => ({ ...metals[i], ...scheme(key) }))
        : has('metal') ? metals : has('wood') ? woods('oak', 'walnut', 'dark', 'white')
          : has('bulbs') ? lamps('bulbs', 'warm', 'cold', 'gold', 'multicolor') : [{ look: '' }];
    looks.forEach(look => add('table', 'tabletop', label, { item, ...look }));
  });

  each(TIMBERS, (item, label) => {
    woods('oak', 'walnut', 'aged', 'dark', 'white').forEach(look => add('timber', 'timber', label, { item, ...look }));
    if (!acts('timber', item, 'decor')) return;
    add('timber', 'timber', label, { item, look: 'Guirlande de sapin', wood: 'honey', decor: 'garland' });
    add('timber', 'timber', label, { item, look: 'Guirlande et lumières', wood: 'aged', decor: 'both' });
  });

  each(DOORS, (item, label) => {
    woods('oak', 'walnut', 'aged', 'dark').forEach(look => add('doors', 'door', label, { item, ...look }));
    [['Laque rouge', '#7d1f24'], ['Laque vert sapin', '#1f4a34'], ['Laque bleu nuit', '#1c2f55'], ['Laque blanche', '#e9e4d8']].forEach(([look, color], i) =>
      add('doors', 'door', label, { item, look, painted: true, color, garland: i % 2 === 0, frameColor: i === 3 ? '#4a3626' : '#e9e1d0' }));
  });

  const windows = { classic: 'Fenêtre classique', georgian: 'Fenêtre à petits carreaux', arched: 'Fenêtre en plein cintre', gothic: 'Fenêtre en ogive', round: 'Œil-de-bœuf', french: 'Porte-fenêtre' };
  const views = [
    { look: 'Bois blanc, couronne', frameColor: '#f2ead8', decor: 'wreath' }, { look: 'Chêne, guirlande de sapin', frameColor: '#7a5230', decor: 'garland' },
    { look: 'Bois sombre, ampoules', frameColor: '#2c1d14', decor: 'lights' }, { look: 'Vert sapin, bougies', frameColor: '#264a37', decor: 'candles' },
    { look: 'Rouge, flocons', frameColor: '#7d1f24', decor: 'flakes' }, { look: 'Rideaux de velours', frameColor: '#e9e1d0', curtains: 'velvet', curtainColor: '#6d1a28' },
    { look: 'Rideaux de lin', frameColor: '#8a6a48', curtains: 'linen', curtainColor: '#d8cbb2' }, { look: 'Voilages', frameColor: '#f2ead8', curtains: 'sheer', curtainColor: '#f6f1e6' },
    { look: 'Volets verts', frameColor: '#f2ead8', shutters: true, shutterColor: '#2f5d46' }, { look: 'Volets rouges', frameColor: '#f2ead8', shutters: true, shutterColor: '#8c1d26' },
    { look: 'Volets bleus', frameColor: '#e9e1d0', shutters: true, shutterColor: '#35506e' }, { look: 'Nuit étoilée', frameColor: '#4a3626', view: 'night', frost: .8 },
    { look: 'Très givrée', frameColor: '#6b4a30', frost: 1 }, { look: 'Éteinte', frameColor: '#3a3d42', view: 'dark' }
  ];
  each(windows, (style, label) => views.forEach(look => add('windows', 'window', label, { style, ...look,
    ...(style === 'french' ? { width: 1.6, height: 2.3 } : style === 'round' ? { width: 1.1, height: 1.1 } : {}) })));
  // Modèles complets : mécanisme, vitrage et menuiserie assortis, fermés ou ouverts.
  WINDOW_MODELS.filter(([, values]) => values.opening !== 'fixed' || values.glassType !== 'clear' || values.surround !== 'none').forEach(([label, { shape, lit, ...values }]) =>
    [['Fermée', 0], ['Ouverte', .8]].slice(0, values.opening === 'fixed' ? 1 : 2).forEach(([look, open]) =>
      add('windows', 'window', label, { look: values.opening === 'fixed' ? 'Éclairée' : look, ...values, curtains: values.curtains ? 'velvet' : 'none', style: shape, open, frameColor: '#f2ead8' })));
  const pane = (width, height) => [[-width / 2, 0, 0], [-width / 2, height, 0], [width / 2, height, 0], [width / 2, 0, 0]];
  [['Baie vitrée à deux vantaux', 2, 1, 2.2, 2.2], ['Baie vitrée à six carreaux', 3, 2, 3, 2.4], ['Grande verrière', 4, 3, 4.4, 3.2]].forEach(([label, cols, rows, width, height]) =>
    [['Acier noir', '#1d1f24'], ['Bois blanc', '#f2ead8'], ['Chêne clair', '#7a5230'], ['Paysage enneigé', '#2c1d14', 'outdoor'], ['Pièce en profondeur', '#4a3626', 'room']]
      .forEach(([look, frameColor, view = 'warm']) => add('windows', 'glazing', label, { look, points: pane(width, height), cols, rows, frameColor, view })));

  const labelsOf = type => Object.fromEntries(ELEMENT_TYPES[type].params.item.values.map(item => [item, ELEMENT_TYPES[type].valueLabels[item]]));
  each(labelsOf('lightdecor'), (item, label) => lamps('colors', 'warm', 'cold', 'gold', 'multicolor', 'candy', 'ice').forEach(look => add('lights', 'lightdecor', label, { item, ...look })));

  const tints = ['red', 'green', 'blue', 'white'].map(scheme), snowy = [{ look: 'Sous la neige', snow: true }, { look: 'Sans neige', snow: false }];
  each(labelsOf('yarddecor'), (item, label) => (acts('yarddecor', item, 'color') ? tints : snowy).forEach(look => add('yard', 'yarddecor', label, { item, snow: true, ...look })));
  each(FIXTURES, (item, label) => {
    [{ look: 'Laiton et blanc chaud', metal: 'brass', shade: '#efe4cd', light: '#ffc27b', wood: 'walnut' }, { look: 'Cuivre et vert sapin', metal: 'copper', shade: '#2c5a43', light: '#ffb867', wood: 'oak' },
      { look: 'Fer et rouge', metal: 'iron', shade: '#8c1f24', light: '#ffa552', wood: 'aged' }, { look: 'Argent et bleu nuit', metal: 'silver', shade: '#33527e', light: '#ffe0b8', wood: 'dark' },
      { look: 'Couleurs changeantes', metal: 'brass', shade: '#f3efe6', motion: 'rainbow', wood: 'white' }].forEach(look => add('fixtures', 'fixture', label, { item, ...look }));
  });
  each(TOYS, (item, label) => (acts('toy', item, 'color') ? ['red', 'green', 'blue', 'white', 'rose', 'black'].map((key, i) => ({ ...scheme(key), wood: ['honey', 'oak', 'walnut', 'white', 'aged', 'dark'][i] }))
    : woods('honey', 'oak', 'walnut', 'white', 'aged', 'dark')).forEach(look => add('toys', 'toy', label, { item, ...look })));
  each(GARDEN, (item, label) => {
    const has = key => acts('garden', item, key), timber = ['aged', 'dark', 'honey', 'white'];
    const looks = has('color') ? tints.map((tint, i) => ({ ...tint, wood: timber[i] })) : has('wood') ? woods(...timber)
      : has('bulbs') ? lamps('bulbs', 'warm', 'cold', 'gold', 'multicolor') : has('snow') ? snowy : [{ look: '' }];
    looks.forEach(look => add('garden', 'garden', label, { item, ...look }));
  });

  // Guirlandes, lanternes et bougies.
  const strings = { mini: 'Guirlande de mini ampoules', globe: 'Guirlande guinguette', star: 'Guirlande d’étoiles', icicle: 'Guirlande de glaçons', retro: 'Guirlande rétro' };
  each(strings, (bulb, label) => lamps('colors', 'warm', 'cold', 'multicolor', 'candy').forEach(look => add('strings', 'stringlights', label, { bulb, ...look })));
  [['Lumière qui saute', 'jump'], ['Chenillard', 'chase'], ['Vague', 'wave'], ['Scintillement', 'sparkle'], ['Respiration', 'breathe'], ['Une sur deux', 'alternate']].forEach(([look, blink]) =>
    add('strings', 'stringlights', 'Guirlande animée', { look, blink, bulb: 'globe', colors: 'multicolor' }));
  lamps('colors', 'warm', 'cold', 'multicolor', 'candy').forEach(look => {
    add('strings', 'stringlights', 'Guirlande de sapin', { ...look, greenery: true });
    add('strings', 'lightarch', 'Arche garnie', { ...look, greenery: true }); add('strings', 'lightarch', 'Arche lumineuse', { ...look, greenery: false });
  });
  const glows = [['Doré', '#ffc861'], ['Blanc froid', '#d5e6ff'], ['Rouge', '#ff4a3a'], ['Glace', '#7cc8ff']];
  [[5, 'Étoile à cinq branches'], [6, 'Étoile à six branches'], [8, 'Étoile polaire']].forEach(([points, label]) => glows.forEach(([look, color]) => add('strings', 'lightstar', label, { look, points, color })));
  const irons = [['Fer noir', '#20252a'], ['Laiton', '#9a7434'], ['Cuivre', '#8a4a2c'], ['Blanc', '#dcdad2'], ['Vert sapin', '#1f3d30']];
  irons.forEach(([look, metal]) => { add('strings', 'lantern', 'Lanterne', { look, metal }); add('strings', 'lantern', 'Grande lanterne', { look, metal, height: .8 }); add('strings', 'streetlamp', 'Réverbère', { look, metal }); });
  const waxes = [['Cire ivoire', '#f3e8d2'], ['Cire rouge', '#8f1a1f'], ['Cire vert sapin', '#24483a'], ['Cire dorée', '#b98a3a']];
  [['Bougie', .16, .035], ['Cierge', .3, .016], ['Grosse bougie', .22, .07]].forEach(([label, height, radius]) => waxes.forEach(([look, wax]) => add('strings', 'candle', label, { look, height, radius, wax })));

  // Couronnes, chaussettes, casse-noisettes et portes décorées.
  const all = Object.keys(SCHEMES).map(scheme);
  each({ fir: 'Couronne de sapin', berries: 'Couronne de houx', eucalyptus: 'Couronne d’eucalyptus', golden: 'Couronne dorée' }, (style, label) => {
    all.slice(0, 6).forEach(({ look, color }) => add('wreaths', 'wreath', label, { look, style, bowColor: color }));
    add('wreaths', 'wreath', label, { look: 'Sans nœud', style, bow: false });
  });
  each({ plain: 'Chaussette unie', striped: 'Chaussette rayée', dotted: 'Chaussette à pois', flake: 'Chaussette à flocon' }, (pattern, label) =>
    all.forEach(({ look, color, accent }) => add('wreaths', 'stocking', label, { look, pattern, color, cuffColor: accent })));
  all.forEach(({ look, color, accent }) => {
    add('wreaths', 'nutcracker', 'Casse-noisette', { look, coatColor: color, hatColor: '#1b1c22' });
    add('wreaths', 'nutcracker', 'Grand casse-noisette', { look, coatColor: color, hatColor: accent, height: 1.6 });
  });

  // Neige, glace et animaux.
  each({ red: 'Écharpe rouge', green: 'Écharpe verte', blue: 'Écharpe bleue', plaid: 'Écharpe tartan' }, (scarf, look, i) => {
    each({ tophat: 'Bonhomme au haut-de-forme', beanie: 'Bonhomme au bonnet', bucket: 'Bonhomme au seau' }, (headwear, label, j) =>
      add('winter', 'snowman', label, { look, scarf, headwear, nose: ['carrot', 'pinecone', 'pebble'][(i + j) % 3], seed: i * 3 + j }));
    add('winter', 'snowman', 'Petit bonhomme à deux boules', { look, scarf, headwear: 'none', balls: 2, height: .9, seed: i + 40 });
  });
  each({ swan: 'Cygne de glace', star: 'Étoile de glace', tree: 'Sapin de glace', heart: 'Cœur de glace', castle: 'Château de glace' }, (shape, label) =>
    [['Bleu glacier', '#8fd0ff'], ['Blanc froid', '#e8f3ff'], ['Rose poudré', '#ffb3c8'], ['Ambre', '#ffc47a'], ['Vert d’eau', '#9fe8cf']].forEach(([look, color]) => add('winter', 'icesculpture', label, { look, shape, color })));
  each({ wood: 'Brun', white: 'Blanc', gold: 'Doré' }, (finish_, look) => { add('winter', 'reindeer', 'Renne', { look, finish: finish_ }); add('winter', 'reindeer', 'Renne au nez rouge', { look, finish: finish_, redNose: true }); });
  each({ boots: 'Pas de randonneur', deer: 'Traces de chevreuil', fox: 'Traces de renard', hare: 'Traces de lièvre', sled: 'Traces de luge', ski: 'Traces de ski de fond' }, (kind, label) => add('winter', 'tracks', label, { kind }));
  [['Bois miel', '#a8743e'], ['Bois sombre', '#4a2d1a'], ['Rouge', '#8c1d22']].forEach(([look, wood]) => ['metal', 'wood'].forEach(runners => add('winter', 'sled', runners === 'metal' ? 'Luge à patins d’acier' : 'Luge à patins de bois', { look, wood, runners })));
  [['Petite', 1.2, .8, .25], ['Moyenne', 2.4, 1.4, .45], ['Grande', 4, 2.2, .8]].forEach(([look, width, depth, height], i) => {
    add('winter', 'snowdrift', 'Congère', { look, width, depth, height, seed: i + 2 });
    add('winter', 'icicles', 'Stalactites', { look, length: width, drop: .2 + i * .18 });
    add('winter', 'frozenfountain', 'Fontaine gelée', { look, size: .7 + i * .4 });
    add('winter', 'icepond', 'Étang gelé', { look, width: 3 + i * 3, depth: 2.2 + i * 2 });
    add('winter', 'logpile', 'Tas de bûches', { look, width: .7 + i * .7, rows: 3 + i * 2, seed: i + 3 });
  });

  // Rivières et cascades.
  [['Ruisseau tranquille', { length: 12, width: 1.6, speed: .45, rocks: 8, curve: .7, seed: 3 }],
    ['Rivière', { length: 18, width: 3.2, speed: .8, rocks: 14, seed: 7 }],
    ['Torrent', { length: 16, width: 2.6, speed: 1.8, rocks: 26, rockSize: 1.3, ice: .15, seed: 9 }],
    ['Cascade', { length: 12, width: 2.4, speed: 1, rocks: 12, drop: 1, curve: .3, seed: 4 }],
    ['Rivière prise par les glaces', { length: 16, width: 3, speed: .2, rocks: 8, ice: 1, floats: .8, seed: 15 }]
  ].forEach(([label, values]) => add('winter', 'river', label, { look: label, ...values }));
  add('winter', 'icelake', 'Lac aux rochers', { look: 'Eau calme', surface: 'water', shape: 'oval', width: 12, depth: 8, rocks: 7, floats: .3, reflection: .6, color: '#1b2c3e' });

  // Maisons et village.
  const homes = [['Naturelle', '#ffffff', '#e8d3b0', '#ffffff', '#2f5d46'], ['Ocre', '#f0c79a', '#d9a25f', '#c99a86', '#7d1f24'], ['Rose poudré', '#efc4bb', '#dba59a', '#b9a8a0', '#1c2f55'],
    ['Bleu gris', '#b9c8d6', '#9db0c2', '#8f97a3', '#a3131d'], ['Vert sauge', '#bccbb2', '#a3b596', '#a09a8e', '#5a3a22']];
  each(Object.fromEntries(ELEMENT_TYPES.house.params.architecture.values.map(id => [id, ELEMENT_TYPES.house.valueLabels[id]])), (architecture, label) => {
    homes.forEach(([look, tint, wallColor, roofColor, doorColor]) => add('village', 'house', label, { look, architecture, tint, wallColor, roofColor, doorColor }));
    add('village', 'house', label, { look: 'De plain-pied', architecture, stories: 1 });
    add('village', 'house', label, { look: 'Haute et étroite', architecture, stories: 3, width: 2.4 });
  });
  all.slice(0, 5).forEach(({ look, color, accent }) => {
    add('village', 'marketstall', 'Étal de marché', { look, awning: color }); add('village', 'carousel', 'Manège', { look, color, accent });
    add('village', 'bandstand', 'Kiosque', { look, color: accent, roofColor: color }); add('village', 'santasleigh', 'Traîneau du Père Noël', { look, color });
    add('village', 'mailbox', 'Boîte aux lettres', { look, color }); add('village', 'candycane', 'Sucre d’orge géant', { look, color });
    add('village', 'frontdoor', 'Porte d’entrée', { look, color });
  });
  [['debout', 'Debout'], ['salue', 'Qui salue'], ['hotte', 'Avec sa hotte'], ['assis', 'Assis']].forEach(([pose, look]) => add('village', 'santa', 'Père Noël', { look, pose }));
  [['Manteau vert', '#1f4a34'], ['Manteau bleu nuit', '#1c2f55']].forEach(([look, color]) => add('village', 'santa', 'Père Noël', { look, color }));
  [['Bois brun', '#6b4a30'], ['Blanc', '#e6e3da'], ['Rouge', '#7d1f24'], ['Vert sapin', '#264a37']].forEach(([look, color]) => { add('village', 'fence', 'Clôture', { look, color }); add('village', 'bench', 'Banc', { look, wood: color }); });
  [['Petit', .7], ['Moyen', 1], ['Grand', 1.4]].forEach(([look, size]) => { add('village', 'campfire', 'Feu de camp', { look, size }); add('village', 'brazier', 'Braséro', { look, size: size * .7 }); });
  [['Droite', 0], ['Sinueuse', .6]].forEach(([look, curve]) => add('village', 'cobblepath', 'Allée pavée', { look, curve }));
  add('village', 'woodbridge', 'Pont de bois', {}); add('village', 'drystonewall', 'Muret de pierres', {});

  // Ponts, clôtures à fils et portails : une carte par style, ses variantes à l'intérieur.
  const variants = (type, label, list) => list.forEach(([look, params]) => add('village', type, label, { look, ...params }));
  variants('bridge', 'Pont de pierre', [['Une arche', { style: 'stone' }], ['Trois arches', { style: 'stone', length: 8, arches: 3, width: 1.8 }]]);
  variants('bridge', 'Pont couvert', [['Rouge', { style: 'covered', paint: '#8e2a22', roofColor: '#4a3a34', length: 5, width: 1.9 }], ['Bois naturel', { style: 'covered', length: 5, width: 1.8 }]]);
  variants('bridge', 'Pont suspendu', [['Cordes', { style: 'suspension', length: 6, width: 1.1 }], ['Grand', { style: 'suspension', length: 10, width: 1.3, arch: .9 }]]);
  variants('bridge', 'Pont en fer forgé', [['Noir', { style: 'iron', paint: '#22262b', length: 5 }], ['Vert', { style: 'iron', paint: '#2c4a3a', length: 5 }]]);
  variants('bridge', 'Pont japonais', [['Rouge', { style: 'japanese', paint: '#a4231c', arch: .7 }], ['Bois naturel', { style: 'japanese', arch: .6, length: 3.5 }]]);
  variants('bridge', 'Pont de rondins', [['Simple', { style: 'logs', length: 3.6, lights: false }], ['Croisillons', { style: 'logs', railing: 'cross' }]]);
  variants('bridge', 'Ponton', [['Cordes', { style: 'ponton', arch: .2, length: 6 }], ['Sans garde-corps', { style: 'ponton', arch: .1, length: 5, railing: 'none' }]]);
  const fences = (label, style, looks) => variants('wirefence', label, looks.map(([look, params]) => [look, { style, ...params }]));
  fences('Clôture à fils tendus', 'strands', [['Droite', {}], ['Courbe', { layout: 'curve', length: 7 }], ['Enclos', { layout: 'enclosure', opening: 1.2 }], ['Illuminée', { lights: true }]]);
  fences('Clôture barbelée', 'barbed', [['Droite', { height: 1.2 }], ['Enclos', { height: 1.2, layout: 'enclosure', opening: 1.2 }]]);
  fences('Clôture grillagée', 'diamond', [['Gris', { post: 'metal', color: '#4a5056', height: 1.4 }], ['Vert', { post: 'metal', color: '#2c4a3a', wireColor: '#2c4a3a', height: 1.4 }]]);
  fences('Clôture à panneaux', 'welded', [['Vert', { post: 'metal', color: '#2c4a3a', wireColor: '#2c4a3a', height: 1.4 }], ['Anthracite', { post: 'metal', color: '#2b2f34', wireColor: '#2b2f34', height: 1.4 }]]);
  fences('Clôture électrique', 'electric', [['Droite', { strands: 3 }], ['Enclos', { strands: 3, layout: 'enclosure', opening: 1.5, length: 7, depth: 5 }]]);
  fences('Clôture en ganivelle', 'chestnut', [['Droite', { color: '#8a7258' }], ['Courbe', { color: '#8a7258', layout: 'curve', length: 6 }]]);
  fences('Clôture à cordage', 'cord', [['Droit', { height: .8, wireColor: '#b09266', spacing: 1.2 }], ['Rouge', { height: .8, wireColor: '#8e1c22', spacing: 1.2 }]]);
  variants('gate', 'Portail en bois', [['Piliers de pierre', {}], ['Portillon', { leaves: 'single', width: 1, pillar: 'wood' }]]);
  variants('gate', 'Barrière de pré', [['Double', { style: 'farm', pillar: 'wood', wreath: false }], ['Simple', { style: 'farm', pillar: 'wood', wreath: false, leaves: 'single', width: 1.6 }]]);
  variants('gate', 'Portail en fer forgé', [['Piliers de pierre', { style: 'iron', color: '#1e2126', height: 1.7 }], ['Piliers de brique', { style: 'iron', color: '#1e2126', pillar: 'brick', height: 1.5 }]]);
  variants('gate', 'Portillon à piquets', [['Blanc', { style: 'picket', leaves: 'single', width: 1, color: '#e6e3da', pillar: 'wood', pillarColor: '#e6e3da' }], ['Bois', { style: 'picket', leaves: 'single', width: 1, pillar: 'wood' }]]);
  variants('gate', 'Portail grillagé', [['Vert', { style: 'wire', color: '#2c4a3a', pillar: 'none', wreath: false }], ['Gris', { style: 'wire', color: '#4a5056', pillar: 'none', wreath: false }]]);

  // Arbres d'hiver : chaque essence en plusieurs tailles, poudrée, nue ou illuminée.
  const kinds = ELEMENT_TYPES.deciduous;
  kinds.params.species.values.forEach((species, i) => {
    const label = kinds.valueLabels[species], size = { dogwood: .35, holly: .55, apple: .8, willow: 1.1, poplar: 1.3, pine: 1.2 }[species] ?? 1;
    const tree = (look, params) => add('deciduous', 'deciduous', label, { look, species, height: +(4.5 * size).toFixed(1), seed: i + 1, ...params });
    tree('Poudré', {});
    tree('Petit', { height: +(2.8 * size).toFixed(1), seed: i + 21 });
    tree('Grand', { height: +(6.5 * size).toFixed(1), seed: i + 41 });
    tree('Sans neige', { snow: 0, seed: i + 61 });
    tree('Chargé de neige', { snow: 1, seed: i + 81 });
    tree('Illuminé blanc chaud', { lights: true });
    tree('Illuminé blanc froid', { lights: true, lightColor: 'cold' });
    tree('Autre port', { seed: i + 101 });
  });
  return models;
}

const fold = text => String(text ?? '').normalize('NFD').replace(/\p{M}+/gu, '').replace(/[’']/g, ' ').toLowerCase();
// Recherche dans le nom, la finition et la catégorie, en français et dans la langue affichée, sans accents.
export function searchModels(models, query, translate = text => text) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return models;
  return models.filter(model => {
    model.words ??= {};
    const text = model.words[translate('Cadeaux')] ??= fold([model.label, model.look, READY_CATEGORIES[model.category]].flatMap(part => [part, translate(part)]).join(' '));
    return words.every(word => text.includes(word));
  });
}
