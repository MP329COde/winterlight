// Tests de l'export glTF binaire : relecture du Buffer produit par versGlb.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { versGlb } from '../io/glb.mjs';

// Relit en-tête, chunk JSON et chunk BIN.
function lire(buf) {
  assert.equal(buf.readUInt32LE(0), 0x46546c67, 'magic');
  assert.equal(buf.readUInt32LE(4), 2, 'version');
  assert.equal(buf.readUInt32LE(8), buf.length, 'longueur');
  const jl = buf.readUInt32LE(12);
  assert.equal(buf.readUInt32LE(16), 0x4e4f534a, 'chunk JSON');
  const json = JSON.parse(buf.subarray(20, 20 + jl).toString('utf8'));
  const debut = 20 + jl;
  if (debut >= buf.length) return { json, bin: Buffer.alloc(0) };
  assert.equal(buf.readUInt32LE(debut + 4), 0x004e4942, 'chunk BIN');
  return { json, bin: buf.subarray(debut + 8, debut + 8 + buf.readUInt32LE(debut)) };
}

// Lit un accesseur float32 en tableau plat.
const acc = (j, bin, idx) => {
  const a = j.accessors[idx];
  const bv = j.bufferViews[a.bufferView];
  return new Float32Array(new Uint8Array(bin.subarray(bv.byteOffset, bv.byteOffset + bv.byteLength)).buffer);
};

const objets = [
  { id: 'sapin', type: 'arbre', pieces: [{ triangles: [[[0, 0, 0], [1, 0, 0], [0, 1, 0]]], couleur: [128, 128, 128] }] },
  { id: 'etoile', type: 'decor', parent: 'sapin', pieces: [{ triangles: [[[0, 2, 0], [1, 2, 0], [0, 3, 0]]], couleur: [255, 0, 0], emission: 0.5, opacite: 0.5 }] },
  { id: 'vide', type: 'vide', parent: 'sapin', pieces: [] },
];

test('en-tête, chunks et bufferViews', () => {
  const { json, bin } = lire(versGlb(objets));
  for (const bv of json.bufferViews) assert.ok(bv.byteOffset + bv.byteLength <= bin.length);
  assert.equal(json.buffers[0].byteLength, bin.length);
});

test('noms, extras, parenté, nœud vide', () => {
  const { json } = lire(versGlb(objets));
  assert.deepEqual(json.nodes.map((n) => n.name), ['sapin', 'etoile', 'vide']);
  assert.deepEqual(json.nodes[0].extras, { type: 'arbre' });
  assert.deepEqual(json.nodes[0].children, [1, 2]);
  assert.equal(json.nodes[2].mesh, undefined);
});

test('min/max, sommets, normale unitaire', () => {
  const { json, bin } = lire(versGlb(objets));
  const prim = json.meshes[json.nodes[0].mesh].primitives[0];
  const pa = json.accessors[prim.attributes.POSITION];
  assert.deepEqual(pa.min, [0, 0, 0]);
  assert.deepEqual(pa.max, [1, 1, 0]);
  assert.equal(pa.count, 3);
  const n = acc(json, bin, prim.attributes.NORMAL);
  assert.ok(Math.abs(Math.hypot(n[0], n[1], n[2]) - 1) < 1e-6);
  assert.deepEqual([...n.slice(0, 3)], [0, 0, 1]);
});

test('matériau : gris 128 linéaire, émission, alpha', () => {
  const { json } = lire(versGlb(objets));
  const m0 = json.materials[json.meshes[0].primitives[0].material];
  assert.ok(Math.abs(m0.pbrMetallicRoughness.baseColorFactor[0] - 0.216) < 0.001);
  assert.equal(m0.doubleSided, true);
  const m1 = json.materials[json.meshes[1].primitives[0].material];
  assert.equal(m1.alphaMode, 'BLEND');
  assert.deepEqual(m1.emissiveFactor.map((x) => Math.round(x * 100) / 100), [0.5, 0, 0]);
});

test('objet vide et liste vide', () => {
  const { json, bin } = lire(versGlb([{ id: 'rien', type: 'vide', pieces: [] }]));
  assert.equal(json.meshes, undefined);
  assert.equal(json.nodes[0].name, 'rien');
  assert.equal(bin.length, 0);
  assert.equal(lire(versGlb([])).json.nodes, undefined);
});

test('lissage : une boule devient douce, une boîte garde ses arêtes', async () => {
  const { lisser } = await import('../io/glb.mjs'), { pave, sphere } = await import('../modele/formes.mjs');
  const boule = sphere(1, 1, 1, 16), nb = lisser(boule); let pire = 1; boule.forEach((t, i) => t.forEach((p, s) => { const v = [p[0], p[1] - 1, p[2]], l = Math.hypot(...v); pire = Math.min(pire, v.reduce((a, x, k) => a + x / l * nb[i][s][k], 0)); })); assert.ok(pire > .97, `écart à la vraie boule : ${pire.toFixed(3)}`);
  for (const t of lisser(pave(1, 1, 1))) for (const n of t) assert.ok(Math.max(...n.map(Math.abs)) > .999, 'face de boîte plate');
});
