// Rendu de triangles par tampon de profondeur, pour comparer une caméra estimée à une photo.
// Module pur. Repère : y en haut, la caméra regarde vers -z. Les triangles sont dans les axes du bâtiment,
// la caméra à l'origine. Pas de dépendance hors du dossier moteur.
import { axes, focale } from '../mesures/camera.mjs';

const PROCHE = 0.01;

// Point du bâtiment vers le repère caméra : somme des colonnes des axes, pondérée par les coordonnées.
const versCamera = (A, [x, y, z]) => [0, 1, 2].map(i => x * A[0][i] + y * A[1][i] + z * A[2][i]);

// Découpe d'un polygone par le plan proche (-z = PROCHE), Sutherland-Hodgman.
function decouper(poly) {
  const sortie = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = -a[2] - PROCHE, db = -b[2] - PROCHE;
    if (da >= 0) sortie.push(a);
    if ((da >= 0) !== (db >= 0)) {
      const t = da / (da - db);
      sortie.push([0, 1, 2].map(k => a[k] + (b[k] - a[k]) * t));
    }
  }
  return sortie;
}

// Remplit les pixels couverts par un triangle écran [x, y, w] (w = 1/(-z)), avec test de profondeur.
// w est interpolé linéairement en écran : c'est l'interpolation correcte en perspective.
function tracer(r, [p0, p1, p2], id, couleur) {
  const { W, H, ids, prof, data } = r;
  const det = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p2[0] - p0[0]) * (p1[1] - p0[1]);
  if (Math.abs(det) < 1e-12) return;
  const xs = [p0[0], p1[0], p2[0]], ys = [p0[1], p1[1], p2[1]];
  const xa = Math.max(0, Math.floor(Math.min(...xs) - 0.5)), xb = Math.min(W - 1, Math.ceil(Math.max(...xs) - 0.5));
  const ya = Math.max(0, Math.floor(Math.min(...ys) - 0.5)), yb = Math.min(H - 1, Math.ceil(Math.max(...ys) - 0.5));
  for (let py = ya; py <= yb; py++) {
    const cy = py + 0.5;
    for (let px = xa; px <= xb; px++) {
      const cx = px + 0.5;
      const l1 = ((cx - p0[0]) * (p2[1] - p0[1]) - (p2[0] - p0[0]) * (cy - p0[1])) / det;
      const l2 = ((p1[0] - p0[0]) * (cy - p0[1]) - (cx - p0[0]) * (p1[1] - p0[1])) / det;
      const l0 = 1 - l1 - l2;
      if (l0 < -1e-9 || l1 < -1e-9 || l2 < -1e-9) continue;
      const d = 1 / (l0 * p0[2] + l1 * p1[2] + l2 * p2[2]);
      const i = py * W + px;
      if (d >= prof[i]) continue;
      prof[i] = d;
      ids[i] = id;
      data[i * 3] = couleur[0]; data[i * 3 + 1] = couleur[1]; data[i * 3 + 2] = couleur[2];
    }
  }
}

export function rendre(triangles, camera, largeur, hauteur, { fond = [128, 128, 128], lumiere = [0.4, 0.8, 0.45] } = {}) {
  const W = largeur, H = hauteur, n = W * H;
  const A = axes(camera), f = focale(camera.champ, H);
  const data = new Uint8Array(n * 3), ids = new Int32Array(n).fill(-1), prof = new Float32Array(n).fill(Infinity);
  for (let i = 0; i < n; i++) data.set(fond, i * 3);
  const L = Math.hypot(...lumiere), l = lumiere.map(v => v / L);
  const r = { W, H, ids, prof, data };

  for (const t of triangles) {
    const [a, b, c] = t.p;
    // Normale dans les axes du bâtiment, pour l'ombrage par face.
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
    const nl = Math.hypot(nx, ny, nz);
    if (nl === 0) continue;
    const k = 0.45 + 0.55 * Math.abs((nx * l[0] + ny * l[1] + nz * l[2]) / nl);
    const e = Math.min(1, Math.max(0, t.emission ?? 0));
    const couleur = t.couleur.map((ch, j) => Math.min(255, Math.max(0, Math.round(ch * k * (1 - e) + ch * e))));

    const poly = decouper(t.p.map(p => versCamera(A, p)));
    for (let j = 1; j + 1 < poly.length; j++) {
      const ecran = [poly[0], poly[j], poly[j + 1]].map(([x, y, z]) => {
        const w = -1 / z;
        return [W / 2 + f * x * w, H / 2 - f * y * w, w];
      });
      tracer(r, ecran, t.id, couleur);
    }
  }
  return { image: { width: W, height: H, data }, ids, profondeur: prof };
}

// Sommets d'une liste de triangles, bout à bout : neuf nombres par triangle.
export function aplatir(triangles) { const c = new Float64Array(triangles.length * 9); let i = 0; for (const t of triangles) for (const p of t) { c[i++] = p[0]; c[i++] = p[1]; c[i++] = p[2]; } return c; }

// Seulement « quel objet voit-on à chaque pixel » : les mêmes pixels que rendre(), sans couleur ni ombrage, bien plus vite.
// lots : [{ c: sommets aplatis, id }], dessinés dans l'ordre.
export function identifier(lots, camera, W, H) {
  const A = axes(camera), f = focale(camera.champ, H), ids = new Int32Array(W * H).fill(-1), prof = new Float32Array(W * H).fill(Infinity), [[a0, a1, a2], [b0, b1, b2], [c0, c1, c2]] = A, cx0 = W / 2, cy0 = H / 2;
  const tracerId = (x0, y0, w0, x1, y1, w1, x2, y2, w2, id) => {
    const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (Math.abs(det) < 1e-12) return;
    const xa = Math.max(0, Math.floor(Math.min(x0, x1, x2) - .5)), xb = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2) - .5)), ya = Math.max(0, Math.floor(Math.min(y0, y1, y2) - .5)), yb = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2) - .5));
    for (let py = ya; py <= yb; py++) { const cy = py + .5; for (let px = xa; px <= xb; px++) {
      const cx = px + .5, l1 = ((cx - x0) * (y2 - y0) - (x2 - x0) * (cy - y0)) / det, l2 = ((x1 - x0) * (cy - y0) - (cx - x0) * (y1 - y0)) / det, l0 = 1 - l1 - l2;
      if (l0 < -1e-9 || l1 < -1e-9 || l2 < -1e-9) continue; const d = 1 / (l0 * w0 + l1 * w1 + l2 * w2), i = py * W + px; if (d >= prof[i]) continue; prof[i] = d; ids[i] = id;
    } }
  };
  for (const { c, id } of lots) for (let i = 0; i < c.length; i += 9) {
    // Une face sans surface ne se voit pas : rendre() l'écarte aussi.
    const ux = c[i + 3] - c[i], uy = c[i + 4] - c[i + 1], uz = c[i + 5] - c[i + 2], vx = c[i + 6] - c[i], vy = c[i + 7] - c[i + 1], vz = c[i + 8] - c[i + 2]; if (uy * vz - uz * vy === 0 && uz * vx - ux * vz === 0 && ux * vy - uy * vx === 0) continue;
    const X = k => c[i + k] * a0 + c[i + k + 1] * b0 + c[i + k + 2] * c0, Y = k => c[i + k] * a1 + c[i + k + 1] * b1 + c[i + k + 2] * c1, Z = k => c[i + k] * a2 + c[i + k + 1] * b2 + c[i + k + 2] * c2, z0 = Z(0), z1 = Z(3), z2 = Z(6);
    if (-z0 >= PROCHE && -z1 >= PROCHE && -z2 >= PROCHE) { const w0 = -1 / z0, w1 = -1 / z1, w2 = -1 / z2; tracerId(cx0 + f * X(0) * w0, cy0 - f * Y(0) * w0, w0, cx0 + f * X(3) * w1, cy0 - f * Y(3) * w1, w1, cx0 + f * X(6) * w2, cy0 - f * Y(6) * w2, w2, id); continue; }
    const q = decouper([[X(0), Y(0), z0], [X(3), Y(3), z1], [X(6), Y(6), z2]]).map(([x, y, z]) => { const w = -1 / z; return [cx0 + f * x * w, cy0 - f * y * w, w]; });
    for (let j = 1; j + 1 < q.length; j++) tracerId(...q[0], ...q[j], ...q[j + 1], id);
  }
  return ids;
}
