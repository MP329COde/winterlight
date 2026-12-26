import test from 'node:test'; import assert from 'node:assert/strict'; import { eclairer, jourAuxFenetres } from '../sortie/lumiere.mjs'; import { compresser } from '../inventaire/masques.mjs';
const w = 40, h = 40, masque = () => { const t = new Uint8Array(w * h); for (let y = 0; y < 20; y++) t.fill(1, y * w, y * w + 20); return compresser(t, w, h); };
const piece = v => { const data = new Uint8Array(w * h * 3); for (let i = 0; i < w * h; i++) data.set(v, 3 * i); return { photo: { width: w, height: h, data }, inventaire: { elements: [{ id: 'fenetre-1', type: 'fenêtre', aire: 25, couleur: '#888888' }], masques: { 'fenetre-1': masque() } } }; };
test('des vitres claires disent qu’il fait jour, des vitres sombres ne disent rien', () => {
  const jour = piece([200, 212, 228]), nuit = piece([30, 40, 70]); assert.ok(jourAuxFenetres(jour.photo, jour.inventaire)); assert.equal(jourAuxFenetres(nuit.photo, nuit.inventaire), null);
});
test('sans ciel repéré, une grande baie de jour éclaire la pièce', () => {
  const { photo, inventaire } = piece([200, 212, 228]), objets = [{ id: 'fenetre-1', type: 'fenêtre', contour: [[-1, 0], [1, 0], [1, 1.5], [-1, 1.5]], plan: { axe: 2, valeur: -4 } }];
  const r = eclairer({ objets, inventaire, photo, metre: 2.1, lieu: 'dedans' }); assert.equal(r.reglages.skyMood, 'day'); assert.ok(r.elements.some(e => e.id.startsWith('lumiere-jour') && e.params.intensity > 3)); assert.ok(r.elements.some(e => e.type === 'horizon'));
});
test('dedans, le sapin natif n’est pas éclairé deux fois et les ombres restent ouvertes', () => {
  const { photo, inventaire } = piece([200, 212, 228]), objets = [{ id: 'sapin-1', type: 'sapin décoré', volume: { x: 0, y: 0, z: -4, l: 1, h: 2, p: 1 } }], lueur = o => eclairer({ objets, inventaire, photo, metre: 1, lieu: 'dedans', ...o });
  assert.ok(lueur({}).elements.some(e => e.id.startsWith('lumiere-sapin'))); const r = lueur({ natifs: true }); assert.ok(!r.elements.some(e => e.id.startsWith('lumiere-sapin'))); assert.equal(r.reglages.contrast, .9); assert.ok(r.reglages.exposure <= 1.22);
});
