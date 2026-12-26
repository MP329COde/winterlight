// Cartes d'une matière, prêtes à entrer dans un GLB : couleur, relief fin (normales), puis occlusion et rugosité dans une même image.
import { encoderJpeg } from './image.mjs';

const lin = Float64Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }), srgb = v => { v = Math.min(1, Math.max(0, v)); return Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055)); };

// La matière garde son dessin ; sa teinte moyenne devient celle que le moteur a lue pour l'objet, lumière déduite.
export function teinter({ data, w, h }, couleur) {
  const s = [0, 0, 0]; for (let i = 0; i < data.length; i++) s[i % 3] += lin[data[i]]; const k = couleur.map((c, j) => lin[Math.round(Math.min(255, Math.max(0, c)))] / Math.max(1e-4, s[j] / (w * h))), t = k.map(f => Uint8Array.from({ length: 256 }, (_, i) => srgb(lin[i] * f)));
  const r = new Uint8Array(data.length); for (let i = 0; i < data.length; i++) r[i] = t[i % 3][data[i]]; return r;
}
export async function preparerCartes(modeles) {
  const faites = new Map();
  for (const p of modeles.flatMap(m => m.pieces)) { if (p.lueur) p.images = { lueur: await encoderJpeg({ data: p.lueur.data, width: p.lueur.w, height: p.lueur.h }, { qualite: 97 }) }; if (!p.carte) continue; const c = p.carte, coteMax = p.cote ?? 1024, cle = `${p.couleur.map(Math.round).join()}|${coteMax}`;
    // Relief et rugosité ne dépendent pas de la teinte : toutes les pièces de même matière partagent les mêmes images.
    if (!faites.has(c)) faites.set(c, new Map()); const f = faites.get(c), img = (data, qualite) => encoderJpeg({ data, width: c.couleur.w, height: c.couleur.h }, { qualite, coteMax });
    if (!f.has(coteMax)) { const n = c.couleur.w * c.couleur.h, orm = new Uint8Array(n * 3); for (let i = 0; i < n; i++) { orm[3 * i] = c.occlusion.data[i]; orm[3 * i + 1] = c.rugosite.data[i]; } const [normale, o] = await Promise.all([img(c.normale.data, 92), img(orm, 85)]); f.set(coteMax, { normale, orm: o }); }
    if (!f.has(cle)) f.set(cle, { couleur: await img(teinter(c.couleur, p.couleur), 88), ...f.get(coteMax), velours: c.matiere === 'laine' ? .8 : c.matiere === 'tissu' ? .5 : 0, sansReflet: !!c.sansReflet });
    p.images = f.get(cle); }
  return modeles;
}
