import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SceneDataError, serializeSceneData, validateSceneData } from '../src/scene-data.js';
import { createSceneOverlay } from '../src/scene-overlay.js';
import { snowDepthUniforms, snowRise } from '../src/snow-accumulation.js';
import { buildSnowTracks, reliefSampler } from '../src/snow-tracks.js';
import { propBuilders } from '../src/props.js';

const scene = (elements) => ({ format: 1, id: 'neige', base: 'empty', label: { fr: 'Neige' }, elements });
const trace = { id: 'traces', type: 'tracks', position: [0, 0, 0], params: { kind: 'deer', length: 4, curve: -20, density: 2, depth: .05, seed: 7 } };
const drift = { id: 'congere', type: 'snowdrift', position: [2, 0, -1], rotation: [0, 30, 0], params: { width: 3, depth: 1.6, height: .5, seed: 4 } };

// Sol qui ressemble à celui d'une scène de plein air : matériau de neige (addSnowSurfaceDetail)
// ou sol nu (studio). Les rayons ne voient que la géométrie posée, comme dans le moteur.
function ground({ snow = true, y = 0 } = {}) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial());
  mesh.position.y = y;
  mesh.material.userData.snowSurface = snow ? { tracks: { value: 0 } } : undefined;
  mesh.name = 'snow-ground';
  return mesh;
}

function overlayWith(elements, floor) {
  const root = new THREE.Scene();
  root.add(floor);
  const overlay = createSceneOverlay(root, { textures: null, settings: {}, data: validateSceneData(scene(elements)) });
  overlay.apply({});
  return { root, overlay, item: id => overlay.items.get(id) };
}

test('traces et congères : réglages bornés, validés et conservés à l’enregistrement', () => {
  const data = validateSceneData(scene([
    { ...trace, params: { ...trace.params, length: 900, density: 9, depth: 1 } },
    { ...drift, params: { width: 40, depth: .01, height: -1, seed: 4 } }
  ]));
  const [tracks, snowdrift] = data.elements;
  assert.equal(tracks.params.length, 40);
  assert.equal(tracks.params.density, 6);
  assert.equal(tracks.params.depth, .15);
  assert.equal(snowdrift.params.width, 12);
  assert.equal(snowdrift.params.depth, .3);
  assert.equal(snowdrift.params.height, .05);
  const again = validateSceneData(JSON.parse(serializeSceneData(data)));
  assert.deepEqual(again.elements, data.elements);
  assert.equal(again.elements[1].rotation[1], 30);
  assert.throws(() => validateSceneData(scene([{ ...trace, params: { kind: 'yeti' } }])), SceneDataError);
  assert.throws(() => validateSceneData(scene([{ ...drift, params: { colour: 'red' } }])), /paramètre inconnu/);
});

test('relief : l’échantillonnage suit une pente et tient compte de la transformation de l’élément', () => {
  const holder = new THREE.Group();
  holder.position.set(1, 0, 2);
  holder.updateMatrixWorld(true);
  // Pente en X : hauteur monde = 0.1 × x.
  const sampler = reliefSampler(holder, new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 0, 1)), x => .1 * x);
  assert.ok(Math.abs(sampler(0, 0) - .1) < 1e-6, `centre ${sampler(0, 0)}`);
  assert.ok(Math.abs(sampler(1, 0) - .2) < 1e-6);
  assert.ok(Math.abs(sampler(-1, 0) - 0) < 1e-6);
  // Sans surface : hauteur de l’élément (repère local à 0).
  const flat = reliefSampler(holder, new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 0, 1)), () => null);
  assert.ok(Math.abs(flat(0.5, 0.5)) < 1e-6);
});

test('traces : le relief déplace chaque empreinte d’un même écart', () => {
  const built = buildSnowTracks(trace);
  const holder = new THREE.Group();
  const heights = () => {
    const ys = [], matrix = new THREE.Matrix4();
    built.object.traverse(c => { if (c.isInstancedMesh) for (let i = 0; i < c.count; i++) { c.getMatrixAt(i, matrix); ys.push(matrix.elements[13]); } });
    return ys;
  };
  let prints = 0;
  built.object.traverse(c => { if (c.isInstancedMesh) prints += c.count; });
  assert.ok(prints > 0);
  built.place(holder, () => .5);
  const high = heights();
  built.place(holder, () => 0);
  const low = heights();
  assert.equal(high.length, low.length);
  high.forEach((y, i) => assert.ok(Math.abs(y - low[i] - .5) < 1e-5, `empreinte ${i}`));
  built.dispose();
});

test('congère : le pied épouse le sol sous chaque sommet', () => {
  const built = propBuilders.snowdrift({ id: 'c', type: 'snowdrift', params: { width: 3, depth: 1.6, height: .5, seed: 4 } }, { textures: null });
  const holder = new THREE.Group();
  const position = built.object.geometry.attributes.position;
  built.place(holder, () => .5);
  const high = Float32Array.from({ length: position.count }, (_, i) => position.getY(i));
  built.place(holder, () => 0);
  for (let i = 0; i < position.count; i++) assert.ok(Math.abs(high[i] - position.getY(i) - .5) < 1e-5, `sommet ${i}`);
  built.dispose();
});

test('neige accumulée : traces et congères suivent le soulèvement du sol, le sol nu ne bouge pas', () => {
  const saved = snowDepthUniforms.snowThickness.value;
  try {
    // Sol de neige : au départ (épaisseur .12), le sol s’affaisse ; les éléments le suivent.
    const snowy = overlayWith([trace, drift], ground({ snow: true }));
    snowDepthUniforms.snowThickness.value = .12;
    snowy.overlay.animate(0);
    assert.ok(Math.abs(snowy.item('traces').built.object.position.y - snowRise(.12)) < 1e-9);
    assert.ok(Math.abs(snowy.item('congere').built.object.position.y - snowRise(.12)) < 1e-9);
    assert.ok(snowy.item('congere').built.object.position.y < -.3);
    // Épaisseur de référence : aucun décalage.
    snowDepthUniforms.snowThickness.value = 1;
    snowy.overlay.animate(0);
    assert.equal(snowy.item('traces').built.object.position.y, 0);
    // Sol nu (studio) : jamais de décalage, même avec une épaisseur de neige réduite.
    const bare = overlayWith([trace, drift], ground({ snow: false }));
    snowDepthUniforms.snowThickness.value = .12;
    bare.overlay.animate(0);
    assert.equal(bare.item('traces').built.object.position.y, 0);
    assert.equal(bare.item('congere').built.object.position.y, 0);
  } finally {
    snowDepthUniforms.snowThickness.value = saved;
  }
});
