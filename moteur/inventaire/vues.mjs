// Vues de contrôle de l'inventaire : zones teintées par famille et contours. Module pur.
import { bord } from './masques.mjs';
import { copier, trait } from '../io/dessin.mjs';

export const TEINTES = { zone: [90, 130, 190], structure: [240, 170, 70], ouverture: [80, 220, 255], mobilier: [255, 110, 110], cuisine: [255, 150, 200], feu: [255, 90, 20], 'lumière': [255, 235, 90],
  'végétation': [80, 210, 110], 'décor': [210, 120, 255], textile: [255, 190, 160], objet: [170, 200, 80], vivant: [255, 255, 255] };

// neufs : identifiants mis en avant ; sans eux, tout l'inventaire est montré.
export function vueInventaire(photo, inventaire, { neufs = null, clarte = .5 } = {}) {
  const image = copier(photo, { clarte }), { width: w } = photo;
  for (const e of inventaire.elements) {
    if (neufs && !neufs.has(e.id)) continue;
    const m = inventaire.masques[e.id], c = TEINTES[e.famille] ?? [200, 200, 200], fond = e.famille === 'zone' ? .18 : .34;
    for (let k = 0; k < m.plages.length; k += 2) for (let i = m.plages[k]; i < m.plages[k] + m.plages[k + 1]; i++) for (let j = 0; j < 3; j++) image.data[3 * i + j] = photo.data[3 * i + j] * (1 - fond) + c[j] * fond;
  }
  for (const e of inventaire.elements) {
    if (neufs && !neufs.has(e.id)) continue;
    const b = bord(inventaire.masques[e.id]), c = TEINTES[e.famille] ?? [200, 200, 200];
    for (let i = 0; i < b.length; i++) if (b[i]) { image.data.set(c, 3 * i); if ((i + 1) % w) image.data.set(c, 3 * i + 3); }
  }
  return image;
}

export function encadrer(image, elements, couleur = [255, 255, 255]) {
  const { width: w, height: h } = image;
  for (const { boite: [x0, y0, x1, y1] } of elements) {
    const [a, b, c, d] = [x0 * w / 1000, y0 * h / 1000, x1 * w / 1000, y1 * h / 1000];
    for (const [p, q] of [[[a, b], [c, b]], [[c, b], [c, d]], [[c, d], [a, d]], [[a, d], [a, b]]]) trait(image, p, q, couleur, { epaisseur: 2 });
  }
  return image;
}
