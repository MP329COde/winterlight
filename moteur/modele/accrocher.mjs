// Ce qui tient à un mur ou à un plafond : la surface qui le porte donne sa distance, mieux que le relief. Module pur.

// Une cheminée dehors est adossée à la façade que son regard traverse : alignée sur elle, ouverture vers l'extérieur, contre le mur, à la même largeur sur l'image.
// v : volume ; panneaux : [{ axe, valeur, contour: [[u, y], …] }] ; rapport : profondeur sur largeur. Rend le volume changé, ou null s'il n'y a pas de façade derrière elle.
export function adosser(v, panneaux, metre, rapport = .46) {
  let mieux = null;
  for (const { axe, valeur, contour } of panneaux) {
    const t = valeur / (axe === 0 ? v.x : v.z); if (!(t > .9 && t < 1.25)) continue;
    const u = (axe === 0 ? v.z : v.x) * t, us = contour.map(q => q[0]); if (u < Math.min(...us) || u > Math.max(...us)) continue;
    if (!mieux || Math.abs(t - 1) < Math.abs(mieux.t - 1)) mieux = { t, axe, valeur };
  }
  if (!mieux) return null;
  const { axe, valeur } = mieux, lacet = axe === 0 ? (valeur < 0 ? 90 : -90) : valeur < 0 ? 0 : 180, vers = Math.atan2(-v.x, -v.z), large = a => { const d = a * Math.PI / 180 - vers; return [Math.abs(Math.cos(d)), Math.abs(Math.sin(d))]; };
  const [c0, s0] = large(v.lacet ?? 0), [c, s] = large(lacet); if (c < .2) return null; // vue par la tranche : la façade ne montre pas son ouverture
  const l = (v.l * c0 + v.p * s0) / (c + rapport * s), p = l * rapport, k = (Math.abs(valeur) - .02 * metre) / (Math.abs(axe === 0 ? v.x : v.z) + p / 2);
  return { x: v.x * k, z: v.z * k, l: l * k, p: p * k, h: 1 + (v.y + v.h - 1) * k - v.y, lacet, adosse: true };
}

// Le feu d'une cheminée adossée brûle dans son ouverture : là où son rayon passe la face avant, un peu en retrait.
export function dansLeFoyer(v, rayon) {
  const a = (v.lacet ?? 0) * Math.PI / 180, n = [Math.sin(a), Math.cos(a)], x = v.x + n[0] * v.p * .15, z = v.z + n[1] * v.p * .15, den = rayon[0] * n[0] + rayon[2] * n[1]; if (Math.abs(den) < 1e-6) return null;
  const t = (x * n[0] + z * n[1]) / den; if (!(t > 0)) return null;
  const c = [Math.cos(a), -Math.sin(a)], e = Math.max(-v.l * .2, Math.min(v.l * .2, (rayon[0] * t - x) * c[0] + (rayon[2] * t - z) * c[1])); return { x: x + c[0] * e, z: z + c[1] * e };
}

// Une suspension pend du plafond : le haut de son fil, vu sur la photo, touche ce plafond ; sa distance, sa hauteur et sa largeur en découlent.
// plafonds : [{ valeur, boite }] ; rayon(u, v) en millièmes ; D : distance lue sur le relief ; ouverture : largeur vue pour une distance de 1.
export function pendre({ boite: [x0, y0, x1, y1], plafonds, rayon, D, ouverture }) {
  const u = (x0 + x1) / 2, l = [];
  for (const { valeur, boite: b } of plafonds) {
    if (u < b[0] - 8 || u > b[2] + 8 || y0 < b[1] - 8 || y0 > b[3] + 8) continue;
    const r = rayon(u, y0), t = (valeur - 1) / r[1]; if (!(t > 0)) continue; const d = Math.hypot(r[0], r[2]) * t, ecart = Math.abs(Math.log(d / D)); if (ecart > (d < D ? 1 : .6)) continue; // à travers un abat-jour ajouré, le relief lit le mur du fond : trop loin, jamais trop près
    const q = rayon(u, y1), bas = 1 + q[1] / Math.hypot(q[0], q[2]) * d; l.push({ ecart, v: { x: r[0] * t, y: bas, z: r[2] * t, l: ouverture * d, p: ouverture * d, h: valeur - bas } });
  }
  return l.sort((a, b) => a.ecart - b.ecart)[0]?.v ?? null;
}

// Rosace d'un conduit : là où son contour s'évase, tout en haut, contre le plafond. Rend sa largeur (en fois le tuyau) et sa hauteur (en part du conduit), ou null.
export function rosaceDe({ w, plages }) {
  const lignes = new Map(); for (let i = 0; i < plages.length; i += 2) { const y = Math.floor(plages[i] / w); lignes.set(y, (lignes.get(y) ?? 0) + plages[i + 1]); }
  const y = [...lignes.keys()].sort((a, b) => a - b), n = y.length; if (n < 20) return null; const corps = y.slice(Math.floor(n * .2), Math.ceil(n * .8)).map(k => lignes.get(k)).sort((a, b) => a - b), tube = corps[corps.length >> 1];
  let fin = 0; while (fin < n && lignes.get(y[fin]) > tube * 1.2) fin++; if (fin < n * .015 || fin > n * .2) return null;
  const large = Math.max(...y.slice(0, fin).map(k => lignes.get(k))) / tube; return large > 1.3 && large < 4 ? { l: large, h: fin / n } : null;
}
