import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mesurerPas, mesurerRondins, redresser } from '../textures/redresser.mjs';
// Caméra à l'origine regardant -z ; mur à 4 m, tourné de 35°, avec des joints tous les « pas » mètres.
const W = 800, H = 500, f = 700;
const vue = { rayon: (x, y) => [(x - W / 2) / f, (H / 2 - y) / f, -1], pixel: ([X, Y, Z]) => Z > -1e-4 ? null : [W / 2 - f * X / Z, H / 2 + f * Y / Z] };
const angle = 35 * Math.PI / 180, u = [Math.cos(angle), 0, -Math.sin(angle)], v = [0, 1, 0], o = [0, 0, -4], n = [Math.sin(angle), 0, Math.cos(angle)];
function mur(motif, plan = { origine: o, u, v }) {
  const data = new Uint8Array(W * H * 3), bits = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const r = vue.rayon(x + .5, y + .5), t = (o[0] * n[0] + o[2] * n[2]) / (r[0] * n[0] + r[2] * n[2]);
    const a = r[0] * t * u[0] + (r[2] * t - o[2]) * u[2], b = r[1] * t;
    const dedans = Math.abs(a) < 1.5 && Math.abs(b) < 1;
    data.fill(dedans ? motif(a, b) : 230, (y * W + x) * 3, (y * W + x) * 3 + 3);
    bits.push(dedans ? 1 : 0);
  }
  const plages = []; for (let i = 0; i < bits.length; i++) if (bits[i]) { const s = i; while (bits[i]) i++; plages.push(s, i - s); }
  return { photo: { data, width: W, height: H }, masque: { w: W, h: H, plages }, plan, vue, metre: 1 };
}
const joint = (x, pas) => (((x % pas) + pas) % pas) < .018 ? 50 : 150;

test('retrouve la taille réelle et le pas de lames verticales malgré le biais', () => {
  const r = redresser(mur(a => joint(a, .2)));
  assert.ok(Math.abs(r.taille_m[0] - 3) < .1 && Math.abs(r.taille_m[1] - 2) < .1, `taille ${r.taille_m}`);
  assert.equal(r.sens, 'vertical');
  assert.ok(Math.abs(r.pas_m - .2) < .012, `pas ${r.pas_m}`);
  assert.ok(r.valide.reduce((a, b) => a + b, 0) > r.valide.length * .9);
});
test('reconnaît des lames horizontales', () => {
  const r = redresser(mur((a, b) => joint(b, .15)));
  assert.equal(r.sens, 'horizontal');
  assert.ok(Math.abs(r.pas_m - .15) < .012, `pas ${r.pas_m}`);
});
test('une surface unie n’a ni pas ni sens', () => {
  const r = redresser(mur(() => 140));
  assert.equal(r.pas_m, null); assert.equal(r.sens, null);
});
test('refuse avec une raison, et donne toujours le même résultat', () => {
  assert.ok(redresser({ ...mur(() => 140), plan: null }).raison);
  assert.ok(redresser({ ...mur(() => 140), masque: { w: W, h: H, plages: [0, 20] } }).raison);
  const m = mur(a => joint(a, .2));
  assert.deepEqual(redresser(m).image.data, redresser(m).image.data);
});

test('plan du sol : vu de dessus, à l’échelle, droite à droite', async () => {
  const { planSol } = await import('../textures/redresser.mjs');
  // caméra inclinée de 25° vers le bas, à 1 unité du sol
  const c = Math.cos(25 * Math.PI / 180), s = Math.sin(25 * Math.PI / 180);
  const incline = { rayon: (x, y) => { const a = (x - W / 2) / f, b = (H / 2 - y) / f; return [a, b * c - s, -c - b * s]; }, pixel: ([X, Y, Z]) => { const y = Y * c - Z * s, z = Y * s + Z * c; return z > -1e-4 ? null : [W / 2 - f * X / z, H / 2 + f * y / z]; } };
  const data = new Uint8Array(W * H * 3), plages = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const r = incline.rayon(x + .5, y + .5), t = -1 / r[1], X = r[0] * t, Z = r[2] * t;
    if (t > 0 && Math.abs(X) < .5 && Z < -1.5 && Z > -3) { data.fill(X > 0 ? 200 : 60, (y * W + x) * 3, (y * W + x) * 3 + 3); plages.push(y * W + x, 1); }
  }
  const masque = { w: W, h: H, plages }, plan = planSol({ vue: incline, masque, largeur: W, hauteur: H });
  const r = redresser({ photo: { data, width: W, height: H }, masque, plan, vue: incline, metre: 1 / 1.6 });
  assert.ok(Math.abs(r.taille_m[0] - 1.6) < .08 && Math.abs(r.taille_m[1] - 2.4) < .12, `taille ${r.taille_m}`);
  const rang = r.image.h >> 1, pixel = i => r.image.data[(rang * r.image.w + i) * 3];
  assert.ok(pixel(5) < 100 && pixel(r.image.w - 6) > 150);
});

test('des planches verticales percées de baies sombres restent verticales, malgré leurs bords horizontaux', () => {
  const w = 240, h = 200, data = new Uint8Array(w * h * 3), valide = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, baie = x > 30 && x < 210 && ((y > 40 && y < 80) || (y > 120 && y < 160));
    const cadre = !baie && x > 30 && x < 210 && ((y >= 36 && y < 84) || (y >= 116 && y < 164));
    const bois = x % 12 < 2 ? 80 : 130 + ((x / 12 | 0) % 3) * 8;
    data.fill(cadre ? 20 : bois, i * 3, i * 3 + 3); valide[i] = baie ? 0 : 1;
  }
  const r = mesurerPas({ data, w, h }, valide, 80);
  assert.equal(r.sens, 'vertical');
  assert.ok(Math.abs(r.pas_m - .15) < .02, `${r.pas_m}`);
});

test('des rondins arrondis sont reconnus avec leur pas ; des planches à joints fins ou un arrondi trop pâle, non', () => {
  const w = 120, h = 240, valide = new Uint8Array(w * h).fill(1), image = clarte => ({ w, h, data: Uint8Array.from({ length: w * h * 3 }, (_, i) => clarte(i / 3 / w | 0)) });
  const rondins = mesurerRondins(image(y => 100 + 45 * Math.sin(2 * Math.PI * y / 25)), valide, 100);
  assert.ok(Math.abs(rondins - .25) < .015, `${rondins}`);
  assert.equal(mesurerRondins(image(y => y % 25 < 2 ? 50 : 140), valide, 100), 0);
  assert.equal(mesurerRondins(image(y => 100 + 6 * Math.sin(2 * Math.PI * y / 25)), valide, 100), 0);
});
