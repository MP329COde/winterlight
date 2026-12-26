// Segments droits d'une image, au sous-pixel : lissage léger, gradient, regroupement des pixels voisins de même
// orientation, droite ajustée en pondérant par la force du bord. Module pur, sans modèle ni dépendance.

function lisser({ data, width, height }) {
  const passe = new Float32Array(data.length), out = new Float32Array(data.length);
  const borne = (v, max) => v < 0 ? 0 : v > max ? max : v;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const l = y * width, at = k => data[l + borne(x + k, width - 1)];
    passe[l + x] = .0625 * (at(-2) + at(2)) + .25 * (at(-1) + at(1)) + .375 * at(0);
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = k => passe[borne(y + k, height - 1) * width + x];
    out[y * width + x] = .0625 * (at(-2) + at(2)) + .25 * (at(-1) + at(1)) + .375 * at(0);
  }
  return out;
}

// Gradient calculé sur la racine de la clarté : une photo de nuit garde ses bords sombres.
export function gradient(gris) {
  const { width, height } = gris, n = width * height;
  const doux = lisser({ data: Float32Array.from(gris.data, v => Math.sqrt(Math.max(0, v)) * 16), width, height });
  const gx = new Float32Array(n), gy = new Float32Array(n), force = new Float32Array(n);
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x;
    gx[i] = (doux[i + 1] - doux[i - 1]) / 2; gy[i] = (doux[i + width] - doux[i - width]) / 2;
    force[i] = Math.hypot(gx[i], gy[i]);
  }
  return { gx, gy, force, width, height };
}

function droite(region, force, width) {
  let s = 0, mx = 0, my = 0;
  for (const i of region) { const p = force[i], x = i % width; s += p; mx += p * x; my += p * ((i - x) / width); }
  mx /= s; my /= s;
  let xx = 0, yy = 0, xy = 0;
  for (const i of region) { const p = force[i], x = i % width, dx = x - mx, dy = (i - x) / width - my; xx += p * dx * dx; yy += p * dy * dy; xy += p * dx * dy; }
  const angle = .5 * Math.atan2(2 * xy, xx - yy), ux = Math.cos(angle), uy = Math.sin(angle);
  let a = Infinity, b = -Infinity, ecart = 0;
  for (const i of region) {
    const x = i % width, dx = x - mx, dy = (i - x) / width - my, t = dx * ux + dy * uy, d = dy * ux - dx * uy;
    if (t < a) a = t; if (t > b) b = t; ecart += force[i] * d * d;
  }
  return { a: [mx + ux * a, my + uy * a], b: [mx + ux * b, my + uy * b], longueur: b - a, ecart: Math.sqrt(ecart / s), poids: s };
}

// Deux morceaux d'une même arête, coupée par une branche ou un poteau, n'en font plus qu'un.
function souder(segments, { ecart = 1.2, trou = .25 } = {}) {
  const liste = segments.slice().sort((p, q) => q.longueur - p.longueur), pris = new Uint8Array(liste.length), out = [];
  for (let i = 0; i < liste.length; i++) {
    if (pris[i]) continue;
    let s = liste[i];
    for (let encore = true; encore;) {
      encore = false;
      const ux = (s.b[0] - s.a[0]) / s.longueur, uy = (s.b[1] - s.a[1]) / s.longueur;
      for (let j = i + 1; j < liste.length; j++) {
        if (pris[j]) continue;
        const q = liste[j];
        if (Math.sign(ux * s.nx + uy * s.ny) && (s.nx * q.nx + s.ny * q.ny) < .9) continue; // même sens de contraste
        const loin = p => Math.abs((p[1] - s.a[1]) * ux - (p[0] - s.a[0]) * uy), pos = p => (p[0] - s.a[0]) * ux + (p[1] - s.a[1]) * uy;
        if (loin(q.a) > ecart || loin(q.b) > ecart) continue;
        const t0 = Math.min(pos(q.a), pos(q.b)), t1 = Math.max(pos(q.a), pos(q.b));
        const vide = Math.max(t0 - s.longueur, -t1);
        if (vide > trou * Math.min(s.longueur, q.longueur) + 3) continue;
        const bouts = [s.a, s.b, q.a, q.b].sort((p, r) => pos(p) - pos(r));
        const longueur = Math.hypot(bouts[3][0] - bouts[0][0], bouts[3][1] - bouts[0][1]);
        s = { ...s, a: bouts[0], b: bouts[3], longueur, poids: s.poids + q.poids };
        pris[j] = 1; encore = true; break;
      }
    }
    out.push(s);
  }
  return out;
}

export function detecterSegments(gris, { longueurMin = Math.max(14, Math.hypot(gris.width, gris.height) * .0175), tolerance = 22, seuil = null } = {}) {
  const g = gradient(gris), { gx, gy, force, width, height } = g, n = width * height;
  if (seuil === null) {
    // Seuil adapté à l'image : au-dessus du bruit, jamais plus haut que le quart le plus fort des bords.
    const tri = Float32Array.from(force.filter((_, i) => i % 7 === 0)).sort();
    seuil = Math.min(4, Math.max(1.2, tri[Math.floor(tri.length * .72)]));
  }
  // Pixels rangés du bord le plus net au plus faible (par paquets : déterministe et rapide).
  const PAQUETS = 512; let max = 0;
  for (let i = 0; i < n; i++) if (force[i] > max) max = force[i];
  const seaux = Array.from({ length: PAQUETS }, () => []);
  for (let i = 0; i < n; i++) if (force[i] >= seuil) seaux[Math.min(PAQUETS - 1, Math.floor(force[i] / max * PAQUETS))].push(i);
  const pris = new Uint8Array(n), cosMin = Math.cos(tolerance * Math.PI / 180), trouves = [];
  for (let k = PAQUETS - 1; k >= 0; k--) for (const graine of seaux[k]) {
    if (pris[graine]) continue;
    const region = [graine]; pris[graine] = 1;
    let sx = gx[graine] / force[graine], sy = gy[graine] / force[graine];
    for (let r = 0; r < region.length; r++) {
      const i = region[r], norme = Math.hypot(sx, sy);
      for (const d of [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]) {
        const j = i + d;
        if (pris[j] || !(force[j] >= seuil)) continue;
        const nx = gx[j] / force[j], ny = gy[j] / force[j];
        if ((nx * sx + ny * sy) / norme < cosMin) continue;
        pris[j] = 1; region.push(j); sx += nx; sy += ny;
      }
    }
    if (region.length < longueurMin) continue;
    const s = droite(region, force, width), norme = Math.hypot(sx, sy);
    // Une vraie arête est longue, fine et bien remplie ; un feuillage ne l'est pas.
    if (s.longueur < longueurMin || s.ecart > 1.5 || region.length < s.longueur * .8) continue;
    trouves.push({ ...s, nx: sx / norme, ny: sy / norme });
  }
  return souder(trouves).map(({ a, b, longueur, ecart, poids, nx, ny }) => ({ a, b, longueur, ecart, poids, nx, ny }));
}
