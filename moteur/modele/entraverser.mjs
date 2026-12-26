// Une barque large à l'image est vue en travers : ajustée dans l'axe du regard, elle s'étirerait sur le double de sa longueur. Elle est alors
// tournée en travers (le bout le plus haut à l'image un peu plus loin), à la longueur vue, avec des proportions de barque. Module pur.
export function entraverser(v, { boite: [x0, y0, x1, y1], vue, metre }) {
  if (!(x1 - x0 > (y1 - y0) * 1.8)) return false;
  const D = Math.hypot(v.x, v.z), milieu = (y0 + y1) / 2, [a, b] = [x0, x1].map(x => { const r = vue.rayon(x, milieu), n = Math.hypot(...r); return r.map(k => k / n); }), angle = Math.acos(Math.min(1, a.reduce((s, k, i) => s + k * b[i], 0)));
  const vu = 2 * D * Math.tan(angle / 2), rx = v.x / D, rz = v.z / D, a0 = v.lacet * Math.PI / 180;
  // Déjà en travers et à la bonne longueur : rien à reprendre.
  if (Math.abs(Math.cos(a0) * rx - Math.sin(a0) * rz) < .6 && v.l < vu * 1.4) return false;
  // En travers : la perpendiculaire au regard, vers la droite de l'image ; puis un quart de biais vers le fond.
  const biais = 25 * Math.PI / 180, dx = -rz * Math.cos(biais) + rx * Math.sin(biais), dz = rx * Math.cos(biais) + rz * Math.sin(biais);
  v.lacet = Math.atan2(-dz, dx) * 180 / Math.PI; v.l = Math.max(2 * metre, Math.min(5.5 * metre, vu / Math.cos(biais))); v.h = Math.min(v.h, .5 * metre); v.p = Math.min(v.p, 1 * metre);
  return true;
}
