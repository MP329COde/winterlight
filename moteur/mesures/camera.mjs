// Caméra d'une photo d'après ses arêtes : focale, inclinaison, roulis et orientation du bâtiment, cherchés
// ensemble sous la contrainte des angles droits. La recherche parcourt toute la plage, sans tirage au sort :
// même photo, même résultat. Module pur.
//
// Repère : y en haut ; la caméra regarde vers -z (comme three.js). Angles en degrés.
//   champ : champ vertical ; inclinaison > 0 : vers le haut ; roulis > 0 : tête penchée à gauche ;
//   cap : angle des murs, entre -45 et 45 (un bâtiment se répète tous les 90°).

const RAD = Math.PI / 180;
export const focale = (champ, hauteur) => hauteur / 2 / Math.tan(champ * RAD / 2);

// Colonnes : les axes X, Y (vertical) et Z du bâtiment, vus dans le repère de la caméra.
export function axes({ inclinaison, roulis, cap }) {
  const cp = Math.cos(inclinaison * RAD), sp = Math.sin(inclinaison * RAD), cr = Math.cos(roulis * RAD), sr = Math.sin(roulis * RAD);
  const vue = ([x, y, z]) => { const y1 = cp * y + sp * z, z1 = -sp * y + cp * z; return [cr * x + sr * y1, -sr * x + cr * y1, z1]; };
  const c = Math.cos(cap * RAD), s = Math.sin(cap * RAD);
  return [vue([c, 0, -s]), vue([0, 1, 0]), vue([s, 0, c])];
}

// Point du monde (caméra à l'origine, axes du bâtiment) vers les pixels ; null derrière la caméra.
export function projeter(camera, [x, y, z], width, height) {
  const [X, Y, Z] = axes(camera), f = focale(camera.champ, height);
  const p = [0, 1, 2].map(i => X[i] * x + Y[i] * y + Z[i] * z);
  return p[2] > -1e-6 ? null : [width / 2 + f * p[0] / -p[2], height / 2 - f * p[1] / -p[2]];
}

export function preparer(segments, width, height) {
  const n = segments.length, m = { n, width, height, x: new Float64Array(n), y: new Float64Array(n), ux: new Float64Array(n), uy: new Float64Array(n), bruit: new Float64Array(n), poids: new Float64Array(n), toit: Uint8Array.from(segments, s => s.toit ? 1 : 0) };
  // credit (0 à 1) : ce qu'une arête vaut pour la caméra ; une rive de lac ou un toit en pente ne vaut rien.
  segments.forEach(({ a, b, credit = 1 }, i) => {
    const dx = b[0] - a[0], dy = -(b[1] - a[1]), l = Math.hypot(dx, dy);
    m.x[i] = (a[0] + b[0]) / 2 - width / 2; m.y[i] = height / 2 - (a[1] + b[1]) / 2;
    m.ux[i] = dx / l; m.uy[i] = dy / l;
    // Incertitude d'orientation : un demi-pixel aux extrémités, plus un reste dû à l'objectif et au bois réel.
    m.bruit[i] = Math.hypot(1 / l, .35 * RAD);
    m.poids[i] = Math.sqrt(l / width) * credit;
  });
  return m;
}

// Écart (radians) entre le segment i et la direction v, donnée dans le repère de la caméra.
function ecart(m, i, f, v) {
  const w = -v[2], dx = f * v[0] - m.x[i] * w, dy = f * v[1] - m.y[i] * w;
  return Math.asin(Math.min(1, Math.abs(dx * m.uy[i] - dy * m.ux[i]) / (Math.hypot(dx, dy) || 1e-9)));
}

// Ce qu'on sait avant de regarder : appareils courants, photo tenue à peu près droite. Le champ usuel (42°)
// vaut pour le petit côté : une photo verticale a un champ vertical plus grand.
export function apriori({ champ, inclinaison, roulis }, width = 1, height = 1) {
  const petit = 2 * Math.atan(Math.tan(champ * RAD / 2) * Math.min(width, height) / height) / RAD;
  return -.5 * ((Math.log(petit / 42) / .45) ** 2 + (inclinaison / 16) ** 2 + (roulis / 1.5) ** 2);
}

// Un instrument extérieur (GeoCalib, Depth Anything) témoigne : il pèse dans le choix quand les arêtes hésitent,
// mais son poids est plafonné, car il peut se tromper franchement.
export function temoigner(camera, indices = []) {
  let total = 0;
  for (const i of indices) {
    let d = (Math.log(camera.champ / i.champ) / .14) ** 2;
    if (i.inclinaison !== undefined) d += ((camera.inclinaison - i.inclinaison) / 2) ** 2;
    if (i.roulis !== undefined) d += ((camera.roulis - i.roulis) / 1.5) ** 2;
    total += 2 * Math.log(.05 + .95 * Math.exp(-.5 * d));
  }
  return total;
}

// Toits en pente : dans le plan d'une façade, deux versants d'un même angle (penteX le long de X, penteZ de Z).
function directionsPente({ penteX, penteZ }, [X, Y, Z]) {
  const out = [];
  for (const [angle, axe] of [[penteX, X], [penteZ, Z]]) if (angle) for (const s of [1, -1]) out.push(axe.map((v, i) => Math.cos(angle * RAD) * v + s * Math.sin(angle * RAD) * Y[i]));
  return out;
}

// Pente la mieux soutenue par les arêtes de toit, pour chaque façade ; null si rien de net.
function lirePentes(m, camera) {
  const f = focale(camera.champ, m.height), [X, Y, Z] = axes(camera), out = {};
  for (const [nom, axe] of [['penteX', X], ['penteZ', Z]]) {
    let mieux = { note: 0 };
    for (let angle = 8; angle <= 62; angle += 1) {
      let note = 0;
      for (const s of [1, -1]) { const v = axe.map((c, i) => Math.cos(angle * RAD) * c + s * Math.sin(angle * RAD) * Y[i]); let un = 0; for (let i = 0; i < m.n; i++) if (m.toit[i] && ecart(m, i, f, v) < 2 * RAD + m.bruit[i]) un += m.poids[i]; note += un; }
      if (note > mieux.note) mieux = { note, angle };
    }
    out[nom] = mieux.note > .45 ? mieux.angle : null;
  }
  return out;
}

const HASARD = 1 / (Math.PI / 2);
// Note d'une caméra : chaque arête s'explique par un des trois axes, sinon elle ne compte pas.
export function noter(m, camera, { flou = 0, apriori: avec = 1, tirage = null, indices = [] } = {}) {
  const f = focale(camera.champ, m.height), A = axes(camera), P = directionsPente(camera, A);
  let total = 0;
  for (let i = 0; i < m.n; i++) {
    const fois = tirage ? tirage[i] : 1;
    if (!fois) continue;
    const s = m.bruit[i] + flou, k = .7979 / s; // demi-gaussienne
    let p = 0;
    for (let a = 0; a < 3; a++) { const e = ecart(m, i, f, A[a]) / s; if (e < 5) p += k * Math.exp(-.5 * e * e); }
    if (m.toit[i] && P.length) for (const v of P) { const e = ecart(m, i, f, v) / s; if (e < 5) p += k * Math.exp(-.5 * e * e); }
    total += fois * m.poids[i] * Math.log(.55 + .45 * p / (m.toit[i] ? 3 + P.length : 3) / HASARD);
  }
  return total + avec * apriori(camera, m.width, m.height) + temoigner(camera, indices);
}

const normaliser = c => ({ ...c, cap: ((c.cap + 45) % 90 + 90) % 90 - 45 });
const permis = c => c.champ >= 12 && c.champ <= 110 && Math.abs(c.inclinaison) <= 50 && Math.abs(c.roulis) <= 12 && [c.penteX, c.penteZ].every(p => !p || (p > 5 && p < 66));

// Montée locale : on essaie chaque réglage dans les deux sens, puis on resserre le pas.
export function affiner(m, depart, options = {}) {
  const { fige = [], pas = { champ: 3, inclinaison: 1.5, roulis: .6, cap: 1.5, penteX: 2, penteZ: 2 }, fin = .02 } = options;
  const cles = ['champ', 'cap', 'inclinaison', 'roulis', 'penteX', 'penteZ'].filter(k => !fige.includes(k) && Number.isFinite(depart[k]));
  let c = { ...depart }, note = noter(m, c, options), p = { ...pas }, elan = null;
  const tenter = suivant => { if (!permis(suivant)) return false; const v = noter(m, suivant, options); if (v <= note + 1e-9) return false; c = suivant; note = v; return true; };
  for (let tour = 0; tour < 200 && p.champ > fin; tour++) {
    const avant = c; let bouge = false;
    for (const k of cles) for (const s of [1, -1]) if (tenter({ ...c, [k]: c[k] + s * p[k] })) { bouge = true; break; }
    if (bouge) { elan = Object.fromEntries(cles.map(k => [k, c[k] - avant[k]])); tenter({ ...c, ...Object.fromEntries(cles.map(k => [k, c[k] + elan[k]])) }); }
    else for (const k in p) p[k] /= 2;
  }
  return { ...normaliser(c), note };
}

const loin = (a, b) => {
  const cap = Math.abs(((a.cap - b.cap + 45) % 90 + 90) % 90 - 45);
  return Math.max(Math.abs(Math.log(a.champ / b.champ)) / .1, Math.abs(a.inclinaison - b.inclinaison) / 2.5, cap / 5, Math.abs(a.roulis - b.roulis) / 2);
};

// Parcours complet, grossier et flou, puis chaque sommet distinct est affiné.
async function parcourir(m, indices, avance) {
  const champs = []; for (let v = 18; v <= 95; v *= 1.12) champs.push(v);
  const forts = Array.from({ length: m.n }, (_, i) => i).sort((a, b) => m.poids[b] - m.poids[a]).slice(0, 350);
  const r = { ...m, n: forts.length }; for (const k of ['x', 'y', 'ux', 'uy', 'bruit', 'poids']) r[k] = Float64Array.from(forts, i => m[k][i] * (k === 'poids' && m.toit[i] ? .4 : 1));
  r.toit = Uint8Array.from(forts, i => m.toit[i]);
  const out = [];
  for (const [i, champ] of champs.entries()) {
    const ici = [];
    for (let inclinaison = -36; inclinaison <= 36; inclinaison += 3) for (const roulis of [-4, -2, 0, 2, 4]) for (let cap = -45; cap < 45; cap += 3) {
      const c = { champ, inclinaison, roulis, cap }; ici.push({ ...c, note: noter(r, c, { flou: 1.3 * RAD, indices }) });
    }
    ici.sort((a, b) => b.note - a.note);
    const gardes = []; for (const c of ici) { if (gardes.length >= 6) break; if (gardes.every(g => loin(g, c) > 1.5)) gardes.push(c); }
    out.push(...gardes); await avance?.((i + 1) / champs.length * .6, { type: 'champ', camera: gardes[0], numero: i + 1, total: champs.length });
  }
  return out;
}

function hasard(graine) { let a = graine >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const quantile = (liste, q) => liste.slice().sort((a, b) => a - b)[Math.min(liste.length - 1, Math.floor(q * liste.length))];

// Arêtes expliquées par chaque axe, pour le contrôle visuel et l'erreur restante.
export function soutiens(m, camera) {
  const f = focale(camera.champ, m.height), A = axes(camera), P = directionsPente(camera, A), familles = [[], [], [], []];
  let somme = 0, longueur = 0, tout = 0;
  for (let i = 0; i < m.n; i++) {
    const e = A.map(v => ecart(m, i, f, v)); e.push(m.toit[i] && P.length ? Math.min(...P.map(v => ecart(m, i, f, v))) : Infinity);
    const a = e.indexOf(Math.min(...e)), l = m.poids[i] ** 2;
    tout += l;
    if (e[a] < 3 * m.bruit[i]) { familles[a].push(i); somme += l * e[a] ** 2; longueur += l; }
  }
  return { familles, erreur: longueur ? Math.sqrt(somme / longueur) / RAD : null, part: tout ? longueur / tout : 0 };
}

// La caméra donnée, ramenée à un autre champ, avec les arêtes qu'elle explique alors : pour montrer les deux cadrages.
export function auChamp(segments, width, height, camera, champ, indices = []) {
  const m = preparer(segments, width, height), c = affiner(m, { ...camera, champ }, { fige: ['champ'], indices });
  return { camera: c, familles: soutiens(m, c).familles };
}

// indices : caméras proposées par un outil extérieur ({ champ, inclinaison, roulis, source }) ; elles partent
// dans la même course et sont jugées sur les mêmes arêtes. avance(fraction) est attendue entre deux morceaux de
// calcul : l'appelant peut y écrire l'avancement ou lever une erreur pour annuler.
export async function chercherCamera(segments, width, height, { nombre = 12, tirages = 24, indices = [], impose, avance } = {}) {
  const m = preparer(segments, width, height);
  const depart = (await parcourir(m, indices, avance)).map(c => ({ ...c, source: 'arêtes' }));
  for (const indice of indices) for (let cap = -45; cap < 45; cap += 9) depart.push({ roulis: 0, inclinaison: 2, ...indice, cap });
  const affines = [], toits = m.toit.some(Boolean);
  for (const [i, { source, note, ...c }] of depart.entries()) {
    let c1 = affiner(m, c, { flou: .5 * RAD, fin: .2, indices });
    if (toits) c1 = { ...c1, ...lirePentes(m, c1) };
    affines.push({ ...affiner(m, c1, { indices }), source });
    if (i % 8 === 7) await avance?.(.6 + .2 * (i + 1) / depart.length);
  }
  affines.sort((a, b) => b.note - a.note);
  const hypotheses = [];
  for (const seuil of [1, .5, .2]) for (const c of affines) {
    if (hypotheses.length >= nombre) break;
    if (hypotheses.every(h => loin(h, c) > seuil)) hypotheses.push(c);
  }
  // Si peu de sommets distincts existent, on complète par des caméras au champ imposé : la liste reste comparable.
  for (const facteur of [.8, 1.25, .65, 1.5, .9, 1.1, .5, 1.9, .72, 1.35, .58, 1.7]) {
    if (hypotheses.length >= nombre) break;
    const champ = hypotheses[0].champ * facteur;
    if (champ < 12 || champ > 110) continue;
    hypotheses.push({ ...affiner(m, { ...hypotheses[0], champ }, { fige: ['champ'], indices }), source: 'champ imposé' });
  }
  hypotheses.sort((a, b) => b.note - a.note);
  // Champ choisi par l'utilisateur : le reste de la caméra s'y ajuste, et cette caméra passe devant.
  if (impose) hypotheses.unshift({ ...affiner(m, { ...hypotheses[0], champ: impose }, { fige: ['champ'], indices }), note: hypotheses[0].note + 3, source: 'champ choisi' });
  const total = hypotheses.reduce((s, h) => s + Math.exp(h.note - hypotheses[0].note), 0);
  const liste = hypotheses.map(h => { const { familles, erreur, part } = soutiens(m, h); return { ...h, confiance: Math.exp(h.note - hypotheses[0].note) / total, erreur, part, aretes: familles.map(x => x.length) }; });
  // Stabilité : on rejoue le choix en retirant ou doublant des arêtes au hasard (graine fixe).
  const alea = hasard(20261224), tires = [];
  for (let t = 0; t < tirages; t++) {
    const tirage = new Uint8Array(m.n); for (let i = 0; i < m.n; i++) tirage[Math.floor(alea() * m.n)]++;
    const essais = liste.slice(0, 5).map(h => affiner(m, h, { tirage, fin: .1, indices })); tires.push(essais.sort((a, b) => b.note - a.note)[0]);
    await avance?.(.8 + .2 * (t + 1) / tirages);
  }
  const plage = cle => tires.length ? [quantile(tires.map(t => t[cle]), .1), quantile(tires.map(t => t[cle]), .9)] : null;
  return { camera: liste[0], hypotheses: liste, incertitude: { champ: plage('champ'), inclinaison: plage('inclinaison'), roulis: plage('roulis') }, familles: soutiens(m, liste[0]).familles, segments: m.n };
}
