// Relief en géométrie, en mètres. Premier jalon : joints creux entre les lames (bois, métal, autre matière en lames).
// relief({ triangles, matiere, plafond }) → { triangles, normales } ; module pur.
// matiere : 'bois' ou { matiere, sens: 'vertical'|'horizontal', pas_m, joint_m, amplitude_m }.
const sous = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unite = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
const LAMES = { bois: { pas_m: .12, joint_m: .012, amplitude_m: .008 }, 'métal': { pas_m: .4, joint_m: .02, amplitude_m: -.025 } };

// Garde la partie du polygone où signe·(s − borne) ≥ 0.
function couper(poly, s, borne, signe) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = signe * (s(a) - borne), db = signe * (s(b) - borne);
    if (da >= 0) out.push(a);
    if (da * db < 0) out.push(a.map((x, k) => x + (b[k] - x) * da / (da - db)));
  }
  return out;
}
const normale = t => unite(croix(sous(t[1], t[0]), sous(t[2], t[0])));
const lisse = triangles => ({ triangles, normales: triangles.map(t => { const n = normale(t); return [n, n, n]; }) });

export function relief({ triangles, matiere, plafond = 20000 }) {
  const m = typeof matiere === 'string' ? { matiere } : matiere ?? {};
  const base = LAMES[m.matiere] ?? (m.pas_m ? LAMES.bois : null);
  if (!base) return { ...lisse(triangles), raison: `pas encore de relief pour « ${m.matiere ?? 'matière inconnue'} »` };
  const pas = m.pas_m || base.pas_m, amp = m.amplitude_m ?? base.amplitude_m;
  const demi = Math.min(m.joint_m ?? base.joint_m, pas * .45) / 2;
  // profondeur selon la position en travers des lames : un V au joint, plat ailleurs (amplitude négative : une nervure)
  const creux = s => { const d = Math.abs(s - Math.round(s / pas) * pas); return d >= demi ? 0 : amp * (1 - d / demi); };
  const out = [];
  for (const t of triangles) {
    const n = normale(t);
    let axe = m.sens === 'horizontal' ? sous([0, 1, 0], n.map(x => x * n[1])) : croix([0, 1, 0], n);
    if (Math.hypot(...axe) < .1) axe = sous([1, 0, 0], n.map(x => x * n[0]));
    axe = unite(axe);
    // un même sens pour les deux faces d'un mur : les joints se répondent
    if (axe[0] + axe[1] * 1.1 + axe[2] * 1.2 < 0) axe = axe.map(x => -x);
    const s = p => dot(p, axe), vals = t.map(s), min = Math.min(...vals), max = Math.max(...vals);
    if (max - min < demi * 2) { out.push(t); continue; }
    const coupes = [min, max];
    for (let k = Math.floor(min / pas) - 1; k * pas <= max + demi; k++) for (const c of [k * pas - demi, k * pas, k * pas + demi]) if (c > min + 1e-7 && c < max - 1e-7) coupes.push(c);
    coupes.sort((a, b) => a - b);
    for (let i = 0; i + 1 < coupes.length; i++) {
      const poly = couper(couper(t, s, coupes[i], 1), s, coupes[i + 1], -1);
      const q = poly.map(p => { const d = creux(s(p)); return p.map((x, k) => x - n[k] * d); });
      for (let k = 1; k + 1 < q.length; k++) if (Math.hypot(...croix(sous(q[k], q[0]), sous(q[k + 1], q[0]))) > 1e-10) out.push([q[0], q[k], q[k + 1]]);
      if (out.length > plafond) return { ...lisse(triangles), raison: `plus de ${plafond} triangles : relief abandonné` };
    }
  }
  return lisse(out);
}
