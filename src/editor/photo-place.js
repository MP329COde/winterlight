// La photo sert au cadrage : sa perspective règle la caméra de la scène, et les sapins tracés dessus
// sont posés dans la scène ouverte. Aucun modèle d'IA.
import { detectSegments } from '../ai/segments.js';
import { solvePerspective } from '../ai/perspective.js';
import { ELEMENT_TYPES } from '../scene-data.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round = v => Math.round(v * 1000) / 1000;

// Même visée et même recul que la vue courante ; la focale et l'inclinaison viennent de la photo.
export function cameraFromPerspective(current, { fov, focal, horizon }, height) {
  const [x, y, z] = current.position, [tx, ty, tz] = current.target;
  const distance = Math.hypot(x - tx, y - ty, z - tz), flat = Math.hypot(x - tx, z - tz) || 1;
  const pitch = Math.atan((height / 2 - horizon) / focal); // horizon haut : la caméra plonge
  const away = distance * Math.cos(pitch) / flat;
  return { position: [round(tx + (x - tx) * away), round(ty + distance * Math.sin(pitch)), round(tz + (z - tz) * away)], target: [...current.target], fov: Math.round(clamp(fov, 10, 100) * 10) / 10 };
}

// Rend la caméra à donner à la scène, ou null si les lignes de la photo ne disent rien.
export async function cameraFromPhoto(ed, file) {
  const bitmap = await createImageBitmap(file);
  const width = 1344, height = Math.round(width * bitmap.height / bitmap.width);
  const context = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true });
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const rgba = context.getImageData(0, 0, width, height).data;
  const data = new Uint8Array(width * height);
  for (let i = 0; i < data.length; i++) data[i] = (rgba[i * 4] * 3 + rgba[i * 4 + 1] * 6 + rgba[i * 4 + 2]) / 10 | 0;
  const found = solvePerspective(detectSegments({ width, height, data }), width, height);
  return found?.focal ? cameraFromPerspective(ed.viewport.currentCamera(), found, height) : null;
}

const KINDS = { pine: ['deciduous', { species: 'pine' }], birch: ['deciduous', { species: 'birch' }], baretree: ['deciduous', { species: 'oak', snow: .3 }] };

// Sapins du tracé (coordonnées 0 à 1000) : pied de chacun et hauteur en fraction de l'image.
export function treesOfTrace(shapes) {
  return shapes.filter(shape => shape.kind === 'tree').map(shape => {
    const xs = shape.points.map(point => point[0]), ys = shape.points.map(point => point[1]);
    const [type, params] = shape.decorated ? ['tree', {}] : KINDS[shape.tree] ?? ['conifer', {}];
    return { type, params, u: (Math.min(...xs) + Math.max(...xs)) / 2000, v: Math.max(...ys) / 1000, size: (Math.max(...ys) - Math.min(...ys)) / 1000 };
  });
}

// La vue doit être cadrée comme la photo : chaque pied est posé sur ce que la vue montre à cet endroit.
export function placeTrees(ed, shapes) {
  const rect = ed.viewport.canvas.getBoundingClientRect(), camera = ed.viewport.camera;
  const ids = new Set(ed.doc.elements.map(item => item.id));
  const added = treesOfTrace(shapes).map(tree => {
    let id = 'sapin-photo', n = 1;
    while (ids.has(id)) id = `sapin-photo-${++n}`;
    ids.add(id);
    const position = ed.viewport.pointAt({ clientX: rect.left + tree.u * rect.width, clientY: rect.top + Math.min(.995, tree.v) * rect.height });
    const distance = Math.hypot(camera.position.x - position[0], camera.position.y - position[1], camera.position.z - position[2]);
    const spec = ELEMENT_TYPES[tree.type], rule = spec.params.height;
    const height = Math.round(clamp(tree.size * 2 * distance * Math.tan(camera.fov * Math.PI / 360), rule.min, rule.max) * 10) / 10;
    return { id, type: tree.type, name: `Sapin de la photo ${n}`, position, rotation: [0, 0, 0], scale: [1, 1, 1], params: { ...spec.defaults, ...tree.params, height } };
  });
  if (!added.length || !ed.mutate(doc => { doc.elements.push(...added); }, 'element')) return 0;
  for (const element of added) ed.viewport.overlay.setElement(ed.doc.elements.find(item => item.id === element.id));
  return added.length;
}
