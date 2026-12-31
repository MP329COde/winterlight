// Demandes ciblées : retrouver les objets désignés par leur nom, exécuter directement les ordres simples
// (« supprime le traîneau », « tourne l'escalier ») et borner le travail du modèle à ces objets. Module pur.

export const plain = text => String(text ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ').replace(/[_-]/g, ' ').replace(/\s+/g, ' ').trim();

// Mots équivalents entre la demande et les noms (français, anglais).
const SYNONYMS = [['sapin', 'tree', 'arbre', 'conifere'], ['canape', 'sofa'], ['fauteuil', 'armchair'], ['chaise', 'chair'], ['escalier', 'stairs', 'staircase'], ['cadeau', 'gift', 'present'],
  ['bougie', 'candle'], ['lumiere', 'light', 'lueur', 'lampe', 'lamp'], ['guirlande', 'garland'], ['bonhomme', 'snowman'], ['maison', 'house', 'chalet'], ['reverbere', 'streetlamp', 'lampadaire'],
  ['tapis', 'rug'], ['table'], ['fenetre', 'window', 'baie'], ['couronne', 'wreath'], ['cloture', 'fence', 'barriere'], ['pont', 'bridge', 'passerelle'], ['grillage', 'barbele', 'wirefence', 'enclos'], ['portail', 'gate', 'portillon'], ['luge', 'sled', 'traineau'], ['renne', 'reindeer'], ['lanterne', 'lantern']];
const STOP = new Set(['le', 'la', 'les', 'l', 'un', 'une', 'des', 'du', 'de', 'd', 'the', 'a', 'an', 'mon', 'ma', 'mes', 'my', 'ce', 'cet', 'cette', 'ces', 'this', 'that']);
const stem = word => word.length > 3 ? word.replace(/(s|x)$/, '') : word;
const family = word => SYNONYMS.find(group => group.includes(stem(word)))?.[0] ?? stem(word);
const words = text => plain(text).split(' ').filter(word => word && !STOP.has(word) && !/^\d+$/.test(word)).map(family);

// Éléments désignés par quelques mots : tous ceux qui portent le plus de ces mots.
export function findTargets(query, elements, selection = []) {
  const text = plain(query);
  if (/^(ceci|cela|ca|this|it|la selection|selection|l objet selectionne)$/.test(text)) return selection.filter(id => elements.some(element => element.id === id));
  const exact = elements.filter(element => plain(element.id) === text || plain(element.name) === text);
  if (exact.length) return exact.map(element => element.id);
  const wanted = words(query);
  if (!wanted.length) return [];
  const scored = elements.map(element => {
    const own = new Set(words(`${element.name ?? ''} ${element.id} ${element.type}`));
    return { id: element.id, score: wanted.filter(word => own.has(word)).length };
  }).filter(item => item.score);
  const best = Math.max(0, ...scored.map(item => item.score));
  // Au moins la moitié des mots doivent correspondre.
  return best * 2 >= wanted.length ? scored.filter(item => item.score === best).map(item => item.id) : [];
}

const DIRECTIONS = [['left', /\b(a|vers la) gauche\b|\b(to the )?left\b/], ['right', /\b(a|vers la) droite\b|\b(to the )?right\b/],
  ['forward', /\bvers l avant\b|\bvers (la camera|moi)\b|\bdevant\b|\bforward\b|\bcloser\b/], ['back', /\bvers (le fond|l arriere)\b|\ben arriere\b|\bplus loin\b|\bback(ward)?\b/],
  ['up', /\bplus haut\b|\bvers le haut\b|\bmonte(r|z)?\b|\bup\b/], ['down', /\bplus bas\b|\bvers le bas\b|\bdescend(s|re|ez)?\b|\bdown\b/]];
const VERBS = {
  delete: /^(supprime|supprimer|enleve|enlever|retire|retirer|efface|effacer|remove|delete)\b/,
  grow: /^(agrandis|agrandir|grossis|enlarge|make bigger)\b/, shrink: /^(reduis|reduire|rapetisse|diminue|shrink)\b/,
  turn: /^(tourne|tourner|pivote|pivoter|rotate|turn)\b/, mirror: /^(inverse|inverser|retourne|retourner|flip|reverse|change)( le sens)?\b/,
  move: /^(deplace|deplacer|bouge|bouger|pousse|move|monte|descends)\b/, duplicate: /^(duplique|dupliquer|copie|duplicate)\b/
};
const COMPOUND = /[,;]|\b(et|puis|ensuite|aussi|and|then|also|mais|sauf|but)\b/;

// Ordre simple, une seule action sur des objets reconnus : { action, ids, … } ; sinon null (le modèle décide).
export function parseCommand(request, elements, selection = []) {
  let text = plain(request).replace(/[.!]+$/, '').replace(/^(peux tu|pouvez vous|can you|please|stp|svp)\s+/, '').replace(/\s+(stp|svp|s il te plait|please)$/, '');
  if (!text || text.length > 90 || /\?/.test(text) || COMPOUND.test(text)) return null;
  const action = Object.keys(VERBS).find(key => VERBS[key].test(text));
  if (!action) return null;
  const verb = text.match(VERBS[action])[0];
  let rest = text.slice(verb.length).trim();
  const command = { action };
  const amount = rest.match(/\b(de )?(\d+([.]\d+)?) ?(m|cm|metres?|%|degres?|°)(?=\s|$)/);
  if (amount) { rest = rest.replace(amount[0], ''); command.amount = Number(amount[2]); command.unit = amount[4]; }
  if (action === 'move') {
    const found = DIRECTIONS.find(([, pattern]) => pattern.test(rest)) ?? (verb === 'monte' ? ['up'] : verb === 'descends' ? ['down'] : null);
    if (!found) return null;
    command.direction = found[0];
    if (found[1]) rest = rest.replace(found[1], '');
  }
  if (action === 'turn') {
    const side = rest.match(/\b(vers la|a|to the)? ?(gauche|droite|left|right)\b/);
    if (side) { command.side = /gauche|left/.test(side[2]) ? 'left' : 'right'; rest = rest.replace(side[0], ''); }
  }
  rest = rest.replace(/\b(un peu|a little|plus|more)\b/g, m => { if (/peu|little/.test(m)) command.small = true; return ''; }).replace(/^(le sens )?(de |of )/, '').trim();
  if (!rest) return null;
  // Au singulier, un seul objet : s'il y en a plusieurs du même nom, le modèle (ou l'utilisateur) précise.
  const ids = findTargets(rest, elements, selection);
  const plural = /^(les|des|tous|toutes|all)\b/.test(rest) || /^(ceci|cela|ca|this|it|la selection)$/.test(rest);
  if (!ids.length || (ids.length > 1 && !plural)) return null;
  return { ...command, ids };
}

// Une demande qui vise toute la scène n'est pas bornée.
const BROAD = /\b(tout|toute|toutes|ensemble|scene|decor|composition|ambiance|everything|whole|all)\b|\b(ameliore|embellis|enrichis|improve|enhance)\b/;
// Périmètre d'une demande de retouche : ids désignés (et sélection), ou null si elle est large.
export function scopeOf(request, elements, selection = []) {
  const text = plain(request);
  if (!elements.length || BROAD.test(text)) return null;
  if (selection.length && /\b(ceci|cela|ca|this|it|selection)\b/.test(text)) return selection;
  const named = new Set(words(request));
  const ids = elements.filter(element => words(element.name ?? element.id).some(word => word.length > 2 && named.has(word))).map(element => element.id);
  return ids.length ? [...new Set([...ids, ...selection])] : selection.length ? selection : null;
}

const MOVE = { left: [0, -1], right: [0, 1], up: [1, 1], down: [1, -1], forward: [2, 1], back: [2, -1] };
// Changements à appliquer : « left » et « forward » sont vus depuis la caméra, ramenés aux axes du monde.
export function commandChanges(command, elements, camera) {
  const [x, , z] = camera?.position ?? [0, 2, 8], [tx, , tz] = camera?.target ?? [0, 1, 0];
  const depthAxis = Math.abs(tz - z) >= Math.abs(tx - x) ? 2 : 0;
  const forward = Math.sign(depthAxis === 2 ? tz - z : tx - x) || -1;
  const picked = command.ids.map(id => elements.find(element => element.id === id)).filter(Boolean);
  if (command.action === 'delete') return { op: 'remove_elements', args: { ids: picked.map(element => element.id) } };
  if (command.action === 'duplicate') {
    return { op: 'add_elements', args: { elements: picked.map(({ id, ...element }) => ({ ...element, name: `${element.name ?? id} bis`, position: [element.position[0] + .8, element.position[1], element.position[2] + .4] })) } };
  }
  const updates = picked.map(element => {
    const change = { id: element.id };
    if (command.action === 'grow' || command.action === 'shrink') {
      const share = command.unit === '%' ? command.amount / 100 : command.small ? .12 : .25;
      const factor = command.action === 'grow' ? 1 + share : Math.max(.2, 1 - share);
      change.scale = element.scale.map(value => Math.round(value * factor * 1000) / 1000);
    } else if (command.action === 'turn' || command.action === 'mirror') {
      const angle = command.action === 'mirror' ? 180 : (command.unit === 'degres' || command.unit === 'degre' || command.unit === '°' ? command.amount : command.small ? 15 : 90) * (command.side === 'right' ? -1 : 1);
      change.rotation = [element.rotation[0], ((element.rotation[1] + angle + 540) % 360) - 180, element.rotation[2]];
    } else {
      const [kind, sign] = MOVE[command.direction];
      const distance = command.amount === undefined ? (command.small ? .25 : .6) : command.unit === 'cm' ? command.amount / 100 : command.amount;
      const position = [...element.position];
      if (kind === 1) position[1] = Math.max(0, position[1] + sign * distance);
      else if (kind === 2) position[depthAxis] += -sign * forward * distance;
      else position[depthAxis === 2 ? 0 : 2] += sign * (depthAxis === 2 ? -forward : forward) * distance;
      change.position = position.map(value => Math.round(value * 1000) / 1000);
    }
    return change;
  });
  return { op: 'update_elements', args: { updates } };
}

// « Recule la caméra », « vue plus haute » : mouvements nets, sans modèle. null si la demande dit autre chose.
const CAMERA_WORDS = [
  ['farther', /recul|plus loin|[ée]loigne|farther|back up/], ['closer', /avance|rapproche|plus pr[èe]s|closer|nearer/],
  ['higher', /plus haut|monte|sur[ée]l[èe]ve|higher/], ['lower', /plus bas|descend|abaisse|lower/],
  ['turn_left', /(vers|sur|[àa]) la gauche|[àa] gauche|to the left|left/], ['turn_right', /(vers|sur|[àa]) la droite|[àa] droite|to the right|right/],
  ['zoom_in', /zoom ?(avant|in)?\b(?!.*(arri[èe]re|out))/], ['zoom_out', /d[ée]zoom|zoom (arri[èe]re|out)/], ['front', /de face|bien droite?|front view/]
];
export function parseCamera(request) {
  const text = String(request ?? '').toLowerCase().trim();
  if (!/\b(cam[ée]ra|vue|point de vue|camera|view)\b/.test(text) || text.length > 90 || /\bet\b|\bpuis\b|,|\?/.test(text)) return null;
  let found = CAMERA_WORDS.filter(([, pattern]) => pattern.test(text)).map(([move]) => move);
  if (found.includes('zoom_out')) found = found.filter(move => move !== 'zoom_in' && move !== 'farther');
  if (found.length !== 1) return null;
  return { move: found[0], amount: /beaucoup|bien plus|fortement|a lot|much/.test(text) ? 2 : /un peu|l[ée]g[èe]rement|slightly/.test(text) ? .6 : 1 };
}
