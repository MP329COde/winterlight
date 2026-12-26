// Ménage de la scène : ce qui ne devrait pas apparaître (hors champ, hors de la pièce, en double,
// devant la caméra) et découpe d'une zone de l'image. On masque, on ne supprime pas. Module pur.
import { makeView, project, projectBox } from './photo-layout.js';

const centre = box => box.min.map((v, i) => (v + box.max[i]) / 2);
const size = box => box.max.map((v, i) => v - box.min[i]);
// Lumières et précipitations agissent même hors champ ; on n'y touche pas.
const KEEP = new Set(['light']);

export function planCleanup({ elements, items, camera, room = null, aspect = 16 / 9 }) {
  const view = makeView(camera, aspect);
  const boxes = new Map(items.filter(item => item.box).map(item => [item.id, item.box]));
  const hide = new Map(), seen = [];
  for (const element of elements) {
    if (element.hidden || KEEP.has(element.type)) continue;
    const box = boxes.get(element.id);
    if (!box) continue;
    const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(i => project(view, [0, 1, 2].map(k => (i >> k & 1 ? box.max : box.min)[k])));
    const front = corners.filter(Boolean);
    const screen = front.length ? [Math.min(...front.map(p => p[0])), Math.min(...front.map(p => p[1])), Math.max(...front.map(p => p[0])), Math.max(...front.map(p => p[1]))] : null;
    const middle = centre(box), span = size(box);
    const distance = Math.hypot(...middle.map((v, i) => v - camera.position[i]));
    const twin = seen.find(other => other.type === element.type && other.model === element.model && Math.hypot(...other.middle.map((v, i) => v - middle[i])) < .05 && size(other.box).every((v, i) => Math.abs(v - span[i]) < .05));
    if (!screen || (front.length === 8 && (screen[2] < -.05 || screen[0] > 1.05 || screen[3] < -.05 || screen[1] > 1.05))) hide.set(element.id, 'hors du champ de la caméra');
    else if (room && (Math.abs(middle[0]) > room.width / 2 + .6 || middle[2] < -room.depth / 2 - .6 || middle[1] > room.height + .6)) hide.set(element.id, 'en dehors de la pièce');
    else if (twin) hide.set(element.id, `doublon de ${twin.id}`);
    // Un objet collé à l'objectif bouche la vue.
    else if (distance < 2.2 && screen && (screen[2] - screen[0]) * (screen[3] - screen[1]) > .45 && Math.max(...span) < 3) hide.set(element.id, 'bouche la vue, collé à la caméra');
    else seen.push({ id: element.id, type: element.type, model: element.model, middle, box });
  }
  return [...hide].map(([id, reason]) => ({ id, reason }));
}

// zone : [gauche, haut, droite, bas] sur l'image (0..1). Renvoie les éléments dont le centre y tombe.
export function inZone({ items, camera, zone, aspect = 16 / 9 }) {
  const view = makeView(camera, aspect);
  return items.filter(item => {
    if (!item.box) return false;
    const seen = projectBox(view, item.box);
    if (!seen) return false;
    const x = (seen[0] + seen[2]) / 2, y = (seen[1] + seen[3]) / 2;
    return x >= zone[0] && x <= zone[2] && y >= zone[1] && y <= zone[3];
  }).map(item => item.id);
}
