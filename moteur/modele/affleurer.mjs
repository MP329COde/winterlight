// Un petit élément que la photo montre ne peut pas être sous la neige : enfoui, il est reposé là où le rayon de son pied touche
// ce qu'on voit (neige ou eau), à la même taille sur l'image. Module pur ; œil en [0, 1, 0].
export const PETITS = new Set(['rocher', 'bloc de glace', 'buisson', 'arbre nu']);

// Caché : le sol coupe le regard vers le haut de l'élément, avant de l'atteindre.
export function enfoui(v, sol) {
  const d = Math.hypot(v.x, v.z), y = v.y + v.h * .6, fin = 1 - Math.max(v.l, v.p) / 2 / d;
  for (let i = 8; i <= 200; i++) { const t = i / 200 * fin; if (1 + (y - 1) * t < sol(v.x * t, -v.z * t)) return true; }
  return false;
}

// boite : en pixels ; sol(x, y = -z) : hauteur de ce qu'on voit. Rend le volume reposé et son facteur, ou null s'il n'y a rien à changer.
export function affleurer({ vue, v, boite, sol }) {
  if (!enfoui(v, sol)) return null;
  const r = vue.rayon((boite[0] + boite[2]) / 2, boite[3]), rh = Math.hypot(r[0], r[2]), D = Math.hypot(v.x, v.z);
  for (let d = .5; d < 1.5 * D; d *= 1.004) {
    const x = r[0] / rh * d, z = r[2] / rh * d, y = 1 + r[1] / rh * d, h = sol(x, -z); if (y > h) continue;
    const k = d / D; if (k < .25) return null;
    return { k, volume: { ...v, x, z, y: h - v.h * k * .1, l: v.l * k, h: v.h * k, p: v.p * k } };
  }
  return null;
}

// Les triangles suivent leur volume : même homothétie autour de son pied.
export const suivre = (triangles, a, b, k) => triangles.map(t => t.map(q => [b.x + (q[0] - a.x) * k, b.y + (q[1] - a.y) * k, b.z + (q[2] - a.z) * k]));

// Une applique est devant le mur qui la porte : rapprochée le long du regard (œil en [0, 1, 0]), elle garde sa place sur l'image.
export const rapprocher = (v, k) => ({ ...v, x: v.x * k, y: 1 + (v.y - 1) * k, z: v.z * k, l: v.l * k, h: v.h * k, p: v.p * k });
