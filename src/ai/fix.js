// Corrections mesurables d'une scène, sans compter sur l'œil du modèle : ce qui flotte ou s'enfonce, ce
// qui s'interpénètre, le cadrage et l'exposition. Rien n'est supprimé. Module pur.
// items : [{ id, box: { min, max }, visible }] mesurés dans l'éditeur ; light : { mean, dark, clipped } du rendu.
import { footprint } from './compose.js';

const round = value => Math.round(value * 100) / 100 || 0;
// Suspendus, posés à plat ou fixés à une façade : leur hauteur est voulue.
const HANGING = new Set(['light', 'stringlights', 'icicles', 'wreath', 'window', 'lightdecor', 'stocking', 'candle', 'gift']);
const FLAT = new Set(['tracks', 'snowdrift', 'light', 'stringlights', 'icicles']);
// Ne se déplacent pas pour faire de la place : on écarte l'autre.
const FIXED = new Set(['house', 'fence', 'wirefence', 'gate', 'lightarch', 'window', 'frontdoor', 'wreath', 'primitive']);
// Ce qui doit rester dans l'image ; la lisière d'une forêt peut déborder.
const SUBJECTS = new Set(['house', 'tree', 'snowman', 'reindeer', 'marketstall', 'lightarch', 'model']);
const ARCHITECTURE = /^(sol|parquet|mur|plafond|poutre|faîtière|faitiere|pignon|baie|mezzanine|garde|escalier|lac|ponton)/i;

const fixedInPlace = element => FIXED.has(element.type) || ARCHITECTURE.test(element.name ?? element.id) || /\/piece-/.test(element.model ?? '');
const size = box => box.max.map((v, i) => v - box.min[i]);

export function planFixes({ elements, items, camera, settings = {}, light = null }) {
  const boxes = new Map(items.filter(item => item.box).map(item => [item.id, { ...item.box, visible: item.visible }]));
  const moves = new Map(), notes = [];
  const byId = new Map(elements.map(element => [element.id, element]));
  const move = (element, axis, amount) => {
    const position = moves.get(element.id) ?? [...element.position];
    position[axis] = round(position[axis] + amount);
    moves.set(element.id, position);
    const box = boxes.get(element.id);
    box.min[axis] += amount; box.max[axis] += amount;
  };
  const solid = elements.filter(element => !element.hidden && boxes.has(element.id) && !FLAT.has(element.type));

  // 1. Posé au sol, ou sur ce qu'il y a dessous.
  for (const element of solid) {
    if (HANGING.has(element.type) || fixedInPlace(element) || element.params?.motion && element.params.motion !== 'none') continue;
    const box = boxes.get(element.id);
    const support = solid.some(other => other !== element && Math.abs(boxes.get(other.id).max[1] - box.min[1]) < .08
      && [0, 2].every(k => Math.min(box.max[k], boxes.get(other.id).max[k]) > Math.max(box.min[k], boxes.get(other.id).min[k])));
    if (box.min[1] > .08 && !support && element.position[1] > .05) {
      // La boîte d'un arbre peut commencer au-dessus du pied : on ne descend pas sous le sol.
      const drop = Math.min(box.min[1], element.position[1]);
      notes.push(`${element.id} : flottait à ${round(box.min[1])} m, reposé.`);
      move(element, 1, -drop);
    } else if (element.position[1] < -.12) {
      notes.push(`${element.id} : enfoncé, remonté.`);
      move(element, 1, -element.position[1]);
    }
  }

  // 2. Deux objets l'un dans l'autre : le plus petit (et mobile) s'écarte.
  // Ce qui est accroché (chaussette, couronne) touche son support par nature.
  const crowd = solid.filter(element => (element.type !== 'conifer' || size(boxes.get(element.id))[1] < 3) && (!HANGING.has(element.type) || ['gift', 'candle'].includes(element.type)));
  const radius = element => footprint(element) || .3;
  for (const [i, a] of crowd.entries()) {
    for (const b of crowd.slice(i + 1)) {
      if (fixedInPlace(a) && fixedInPlace(b)) continue;
      const [still, moving] = fixedInPlace(a) || !fixedInPlace(b) && radius(a) >= radius(b) ? [a, b] : [b, a];
      const from = moves.get(still.id) ?? still.position, to = moves.get(moving.id) ?? moving.position;
      const gap = Math.hypot(to[0] - from[0], to[2] - from[2]), need = (radius(a) + radius(b)) * .75;
      const overlapY = Math.min(boxes.get(a.id).max[1], boxes.get(b.id).max[1]) - Math.max(boxes.get(a.id).min[1], boxes.get(b.id).min[1]);
      if (still.type === 'house') {
        // Une maison est un rectangle, pas un cercle : seul ce qui est dedans en sort, par la façade.
        const house = boxes.get(still.id), own = boxes.get(moving.id), middle = [0, 2].map(k => (own.min[k] + own.max[k]) / 2);
        if (overlapY <= .05 || middle[0] <= house.min[0] || middle[0] >= house.max[0] || middle[1] <= house.min[2] || middle[1] >= house.max[2] - .05) continue;
        move(moving, 2, house.max[2] - own.min[2] + .05);
        notes.push(`${moving.id} : était dans ${still.id}, sorti devant.`);
        continue;
      }
      // La tolérance évite de reprendre indéfiniment un écart dû aux arrondis.
      if (gap >= need - .04 || overlapY <= .05) continue;
      const angle = gap < .01 ? Math.PI / 4 : Math.atan2(to[2] - from[2], to[0] - from[0]);
      move(moving, 0, Math.cos(angle) * (need - gap));
      move(moving, 2, Math.sin(angle) * (need - gap));
      notes.push(`${moving.id} : traversait ${still.id}, écarté.`);
    }
  }

  // 3. Un sujet hors champ : la caméra recule dans son axe.
  let view = null;
  const lost = solid.filter(element => SUBJECTS.has(element.type) && boxes.get(element.id).visible === false && !fixedInPlace(element));
  if (lost.length && camera) {
    const distance = Math.hypot(...camera.position.map((v, i) => v - camera.target[i]));
    if (distance < 30) {
      view = { position: camera.position.map((v, i) => round(camera.target[i] + (v - camera.target[i]) * 1.3)), target: camera.target,
        fov: Math.min(65, (camera.fov ?? 45) + 5) };
      notes.push(`Caméra reculée : ${lost.map(element => element.id).slice(0, 4).join(', ')} hors champ.`);
    }
  }

  // 4. Exposition : d'après le rendu réel.
  let ambience = null;
  if (light) {
    const exposure = settings.exposure ?? 1;
    if ((light.mean < .09 || light.dark > .7) && exposure < 1.8) {
      ambience = { exposure: round(Math.min(1.8, exposure + .3)), moonLight: round(Math.min(2, (settings.moonLight ?? 1) + .3)) };
      notes.push(`Image trop sombre (luminosité ${round(light.mean)}) : exposition ${ambience.exposure}.`);
    } else if (light.clipped > .12 && exposure > .5) {
      ambience = { exposure: round(Math.max(.5, exposure - .25)) };
      notes.push(`Zones brûlées (${Math.round(light.clipped * 100)} %) : exposition ${ambience.exposure}.`);
    }
  }
  return { updates: [...moves].map(([id, position]) => ({ id, position })).filter(change => byId.has(change.id)), camera: view, settings: ambience, notes };
}

// Résumé chiffré du rendu, lisible même par un modèle qui voit mal.
export function describeLight(light) {
  if (!light) return '';
  const verdict = light.mean < .09 || light.dark > .7 ? 'trop sombre' : light.clipped > .12 ? 'trop claire' : 'correcte';
  return `Mesure du rendu : luminosité ${Math.round(light.mean * 100)} %, zones noires ${Math.round(light.dark * 100)} %, zones brûlées ${Math.round(light.clipped * 100)} % — exposition ${verdict}.`;
}
