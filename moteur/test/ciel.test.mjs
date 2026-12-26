import assert from 'node:assert/strict';
import test from 'node:test';
import { viseur } from '../modele/nuage.mjs';
import { ajusterCiel, avantAffichage, parts, teintesCiel } from '../sortie/ciel.mjs';

const lin = v => { const x = v / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }, srgb = x => 255 * (x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055), lire = h => [1, 3, 5].map(i => lin(parseInt(h.slice(i, i + 2), 16)));
test('ciel : les trois teintes trouvées redonnent le ciel vu, même loin du zénith', () => {
  const W = 320, H = 180, vue = viseur({ champ: 40, inclinaison: 3, roulis: 0, cap: -20 }, W, H), vrai = [[.4, .33, .42], [.05, .12, .38], [.3, .1, .02]], data = new Uint8Array(W * H * 3), plages = [];
  const teinte = (l, u, v) => { const q = parts(vue.rayon(u + .5, v + .5)); return [0, 1, 2].map(k => q.reduce((s, p, a) => s + p * l[a][k], 0)); };
  for (let v = 0; v < 95; v++) { plages.push(v * W, W); for (let u = 0; u < W; u++) data.set(teinte(vrai, u, v).map(x => Math.round(srgb(x))), 3 * (v * W + u)); }
  const r = ajusterCiel({ data, width: W, height: H }, { w: W, h: H, plages }, vue), l = [r.horizon, r.zenith, r.lueur].map(lire);
  for (const [u, v] of [[20, 5], [160, 40], [300, 80], [40, 90]]) { const a = teinte(vrai, u, v).map(srgb), b = teinte(l, u, v).map(srgb); a.forEach((x, k) => assert.ok(Math.abs(x - b[k]) < 6, `pixel ${u},${v} canal ${k} : ${x.toFixed(0)} / ${b[k].toFixed(0)}`)); }
});
test('ciel : trop peu de pixels, aucune teinte inventée', () => { assert.equal(teintesCiel({ data: new Uint8Array(300) }, { w: 10, h: 10, plages: [0, 50] }), null); });
test('ciel : la couleur donnée s’affiche comme sur la photo (rendu neutral et contraste)', () => {
  const neutral = c => { const x = Math.min(...c), o = x < .08 ? x - 6.25 * x * x : .04; return c.map(v => v - o); }; // formule de Khronos sous 0,76
  for (const c of [[96, 119, 165], [109, 139, 205], [40, 44, 60], [185, 172, 181]]) neutral(avantAffichage(.9)(c)).forEach((v, k) => { const vu = ((srgb(v) / 255 - .5) * .9 + .5) * 255; assert.ok(Math.abs(vu - c[k]) < 1, `${c} canal ${k} : ${vu.toFixed(1)}`); });
});
test('ciel : un ciel de jour très clair, sous une image réchauffée, garde aussi sa couleur', () => {
  const neutral = c => { const x = Math.min(...c), o = x < .08 ? x - 6.25 * x * x : .04; let l = c.map(v => v - o); const p = Math.max(...l); if (p < .76) return l; const n = 1 - .0576 / (p + .24 - .76), g = 1 - 1 / (.15 * (p - n) + 1); return l.map(v => v * n / p * (1 - g) + n * g); }, t = .27, f = [1 + .12 * t, 1 + .015 * t, 1 - .14 * t];
  for (const c of [[200, 210, 225], [214, 222, 232], [215, 223, 223]]) neutral(avantAffichage(1, t)(c)).forEach((v, k) => { const vu = srgb(v) * f[k]; assert.ok(Math.abs(vu - c[k]) < 1.5, `${c} canal ${k} : ${vu.toFixed(1)}`); });
});
test('ciel : un bleu pâle trop clair pour l’écran reste bleu', () => { const c = avantAffichage(1, .27)([239, 248, 253]); assert.ok(c[2] > c[1] && c[1] > c[0]); assert.ok(Math.max(...c) < 1.35); });
