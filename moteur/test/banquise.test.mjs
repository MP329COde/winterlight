import test from 'node:test'; import assert from 'node:assert/strict'; import { lireNeige, neigeSurGlace, neigeSurPlan } from '../modele/banquise.mjs'; import { compresser } from '../inventaire/masques.mjs';
// Horizon à la ligne 80 ; l'eau occupe tout ce qui est dessous.
const W = 200, H = 200, vue = { rayon: (x, y) => [0, (80 - y) / 1000, -1], pixel: ([x, y, z]) => Math.abs(z) > 1e4 ? [100, 80] : [x, z] };
const masque = compresser(new Uint8Array(W * H).fill(1, 81 * W), W, H);
const photo = dessin => { const data = new Uint8Array(W * H * 3); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data.set(dessin(x, y), 3 * (y * W + x)); return { data, width: W, height: H }; };
const ciel = [120, 135, 170];
const scene = photo((x, y) => y <= 80 ? ciel : x < 70 ? [170, 180, 200] : x < 140 ? [110, 125, 160] : [240, 190, 110]);
test('plus claire que son miroir, c’est de la neige ; le reflet du ciel et le reflet chaud restent de la glace', () => {
  const bits = lireNeige({ photo: scene, masque, neige: [120, 130, 160], vue });
  assert.equal(bits[150 * W + 30], 1); assert.equal(bits[150 * W + 100], 0); assert.equal(bits[150 * W + 170], 0);
  const h = neigeSurGlace({ photo: scene, masque, neige: [120, 130, 160], vue, eau: 0, metre: 1 }); assert.ok(h(30, -150) > 0 && h(100, -150) < 0 && h(500, -150) < 0);
});
test('les îlots et les trous minuscules disparaissent ; une eau sans neige ne reçoit rien', () => {
  const bits = lireNeige({ photo: photo((x, y) => y <= 80 ? ciel : x < 70 ? (x === 30 && y === 150 ? [20, 20, 30] : [190, 200, 220]) : x === 150 && y === 150 ? [200, 210, 230] : [40, 55, 75]), masque, neige: [180, 190, 210], vue });
  assert.equal(bits[150 * W + 30], 1); assert.equal(bits[150 * W + 150], 0);
  assert.equal(neigeSurGlace({ photo: photo(() => [40, 55, 75]), masque, neige: [180, 190, 210], vue, eau: 0, metre: 1 }), null);
});
test('de près, la glace ne renvoie presque pas le ciel : clair et froid suffit', () => {
  const bits = lireNeige({ photo: scene, masque, neige: [120, 130, 160], vue: { ...vue, rayon: (x, y) => [0, (80 - y) / 300, -1] } }); assert.equal(bits[190 * W + 100], 1); assert.equal(bits[100 * W + 100], 0);
});
test('la neige un peu plus sombre ne compte que si elle touche de la neige franche', () => {
  const lire = dessin => lireNeige({ photo: photo(dessin), masque, neige: [180, 190, 210], vue }), sombre = [165, 175, 195];
  const touche = lire((x, y) => y <= 80 ? ciel : x < 60 ? [190, 200, 220] : x < 100 ? sombre : [110, 128, 160]); assert.equal(touche[150 * W + 80], 1);
  assert.equal(lire((x, y) => y <= 80 ? ciel : x < 100 ? sombre : [110, 128, 160]), null);
});
test('la neige sur la glace reste une couche de 2 à 3 cm, au bord fondu : pas de marche ni de paroi', () => {
  const h = neigeSurGlace({ photo: scene, masque, neige: [120, 130, 160], vue, eau: 0, metre: 1 }), v = Array.from({ length: 200 }, (_, x) => h(x, -150));
  assert.ok(Math.max(...v) <= .03 && Math.max(...v) > .02, `épaisseur ${Math.max(...v)}`);
  assert.ok(Math.max(...v.slice(1).map((y, i) => Math.abs(y - v[i]))) < .008, 'une marche d’un pixel à l’autre');
});
test('la glace claire et proche, un peu plus sombre que la neige de rive, n’est pas de la neige ; la neige aussi claire l’est', () => {
  const pres = { ...vue, rayon: (x, y) => [0, (80 - y) / 300, -1] };
  const lire = c => lireNeige({ photo: photo((x, y) => y <= 80 ? ciel : x < 100 ? c : [110, 128, 160]), masque, neige: [180, 190, 210], vue: pres });
  assert.equal(lire([150, 165, 180]), null);
  assert.equal(lire([185, 195, 215])[150 * W + 50], 1);
});

test('sur une glace sombre, une neige terne compte encore ; sur une glace claire, non', () => {
  // Neige de rive à 200 ; sur l'eau : neige franche à gauche, neige terne (160) à côté, le reste à la teinte « fond ».
  const lis = fond => lireNeige({ photo: photo((x, y) => y <= 80 ? [200, 200, 205] : x < 40 ? [196, 196, 200] : x < 100 ? [160, 160, 165] : [fond, fond, fond + 5]), masque, neige: [200, 200, 205], vue: { ...vue, rayon: (x, y) => [0, (80 - y) / 300, -1] } });
  assert.equal(lis(50)[150 * W + 70], 1, 'glace sombre : la neige terne est lue'); assert.equal(lis(140)[150 * W + 70], 0, 'glace claire : la même teinte terne est un reflet');
});
test('la neige qui touche le cadre de la photo s’éteint au-delà, sans coupure nette', () => {
  const h = neigeSurGlace({ photo: scene, masque, neige: [120, 130, 160], vue: { ...vue, pixel: ([x, y, z]) => [x, z] }, eau: 0, metre: 1 });
  const dehors = Array.from({ length: 40 }, (_, k) => h(-k * 2, -150)), dedans = h(4, -150);
  assert.ok(dedans > 0, 'la neige reste dans le cadre');
  assert.ok(Math.max(...dehors.slice(1).map((v, i) => Math.abs(v - dehors[i]))) < .004, 'pas de marche hors du cadre');
  assert.ok(dehors[dehors.length - 1] <= -.003, 'la neige est éteinte loin du cadre');
});
test('la neige posée sur le lac s’amincit et se fond vers son bord, sans ton uni ni marche', () => {
  const W = 200, H = 200, vue = { rayon: () => [0, 0, 0], pixel: ([x, , z]) => [x + 100, -z + 100] };
  const masque = compresser(Uint8Array.from({ length: W * H }, (_, i) => (i % W) < 120 ? 1 : 0), W, H);
  const photo = { data: new Uint8Array(W * H * 3).fill(200), width: W, height: H };
  const h = neigeSurPlan({ photo, masque, surRive: () => false, vue, eau: 0, metre: 1 });
  assert.ok(h(-40, 0) > h(18, 0) && h(18, 0) > h(30, 0), 'l’épaisseur décroît vers le bord');
  assert.ok(h.ton(-40, 0)[3] === 1 && h.ton(20, 0)[3] < 1, 'le bord devient transparent');
  for (let x = -90; x < 60; x++) assert.ok(h.ton(x, 0).every(v => v >= 0 && v <= 1.1), `ton ${h.ton(x, 0)}`);
});
