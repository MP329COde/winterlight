import test from 'node:test'; import assert from 'node:assert/strict'; import { eclairer } from '../sortie/lumiere.mjs'; import { compresser } from '../inventaire/masques.mjs';
const w = 40, h = 40, moitie = () => { const t = new Uint8Array(w * h).fill(0); t.fill(1, 0, w * 20); return compresser(t, w, h); };
const dehors = (ciel, hex) => { const data = new Uint8Array(w * h * 3); for (let i = 0; i < w * h; i++) data.set(ciel, 3 * i); return eclairer({ objets: [], photo: { width: w, height: h, data }, metre: 2, lieu: 'dehors',
  inventaire: { elements: [{ id: 'ciel-1', type: 'ciel', aire: 50, couleur: hex }, { id: 'neige-1', type: 'neige au sol', aire: 40, couleur: '#bec8dc' }], masques: { 'ciel-1': moitie() } } }); };
test('dehors sous un ciel de plein jour : lumière du ciel mesurée et halo discret, la neige ne voile pas l’image', () => {
  const r = dehors([250, 252, 255], '#fafcff'); assert.equal(r.reglages.skyMood, 'day'); assert.equal(r.reglages.bloomStrength, .08); assert.equal(r.reglages.exposure, 1);
  assert.ok(r.elements.find(e => e.type === 'horizon').params.light <= 1.6);
});
test('à l’heure bleue, rien ne change', () => {
  const r = dehors([100, 120, 170], '#6478aa'); assert.equal(r.reglages.skyMood, 'blueHour'); assert.equal(r.reglages.bloomStrength, undefined);
  assert.ok(r.elements.find(e => e.type === 'horizon').params.light >= 2);
});
