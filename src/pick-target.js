// Clic sur un objet de l'aperçu : quel réglage ouvrir ? Les noms sont ceux des objets 3D des scènes.
const RULES = [
  [/^(sleeping-cat|pet-)|^(cat|dog|rabbit)\b/, 'pet'],
  [/owl|robin|window-bird/, 'windowBird'],
  [/fox/, 'wildlife'],
  [/^(candle|candles)/, 'candleModel'],
  [/^garland/, 'garlandModel'],
  [/^(fire|fire-sparks|fire-light)$/, 'flameModel'],
  [/^(log-basket|wicker|iron|crate|spare-logs?)$/, 'basketModel'],
  [/^(burning-logs|log|ember-bed|stray-embers)$/, 'logModel'],
  [/^(hearth|firebox|andiron|grate|ash|soot)/, 'hearthModel'],
  [/^(hot-chocolate|steam|cup|mug)/, 'cocoaSteam'],
  [/^(gift|parcel|hatbox|pouch)/, 'giftModel'],
  [/^(wall-painting|painting|photo-frame|frame-photo)/, 'framePhoto-pick'],
  [/^(tree-lights|tree-led|string-light)/, 'lightColor'],
  [/^(tree-ornaments|tree-baubles|tree-ribbon|tree-topper|tree-bows|tree-pinecones|tree-caps|tree-hooks)/, 'ornamentPalette'],
  [/^(decorated-tree|tree-|conifer)/, 'treeModel'],
  [/^(floor-lamp|pendant|wall-sconce|sconce)/, 'lampModel'],
  [/^rug|^(woven|oval|runner)$/, 'rugModel'],
  [/^(floor)$/, 'floorModel'],
  [/^(baseboard|skirting)/, 'baseboardModel'],
  [/^(wall-|wainscot|chair-rail|log-walls)/, 'wallModel'],
  [/^(window|curtain)/, 'windowBird'],
  [/^(falling-snow|snow-ground|outdoor-ground|sill-snow|branch-snowfall)/, 'snow'],
  [/^aurora/, 'aurora'], [/^clouds/, 'clouds'], [/^stars/, 'stars'], [/^(sky)$/, 'skyMood'],
  [/^rocks/, 'rockModel'], [/^(mountain|far-range)/, 'ridgeModel'],
  [/^(seating|sofa|armchair|bench|cushions|chair)/, 'seatModel']
];

/** Premier nom reconnu en remontant de l'objet touché vers la racine : identifiants de réglage candidats. */
export function pickTargets(names) {
  for (const name of names) {
    if (!name) continue;
    const rule = RULES.find(([pattern]) => pattern.test(name));
    if (rule) return { name, control: rule[1] };
  }
  return null;
}
