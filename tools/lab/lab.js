// Laboratoire des modèles (développement uniquement) : chaque modèle du catalogue est construit par le
// moteur de l'application, éclairé sous plusieurs ambiances, photographié et mesuré.
//   npm run editor puis http://127.0.0.1:<port>/tools/lab/index.html   (à la main)
//   node tools/lab/run.mjs --help                                      (planches et audit en lot)
import * as THREE from 'three';
import { Engine } from '../../src/engine.js';
import { defaults, profiles } from '../../src/settings.js';
import { ELEMENT_TYPES } from '../../src/scene-data.js';
import { readyModels, READY_CATEGORIES } from '../../src/ready-models.js';
import { TREE_MODELS } from '../../src/tree-models.js';
import { liftFor, solidBounds } from '../../src/resting.js';

// Ambiances : la scène « studio » du moteur, dont on règle la lumière principale, le ciel et le fond.
export const LIGHTS = {
  jour: { label: 'Jour d’hiver', key: ['#fff2df', 3.2, [5, 8, 6]], sky: ['#bcd3f5', '#8f8578', 1.25], background: '#aebfd6', env: 1.6, exposure: 1 },
  soir: { label: 'Soir chaud', key: ['#ffbe78', 2.1, [-6, 3.5, 4]], sky: ['#6f7fb0', '#4a3527', .8], background: '#2a2233', env: 1.1, exposure: 1.05 },
  nuit: { label: 'Nuit (réglages du studio)' }
};

const params = new URLSearchParams(location.search);
const view = document.querySelector('#view');
const settings = { ...defaults, ...profiles.balanced, scene: 'home', renderMode: 'realtime', snow: false, fog: false,
  treeQuality: params.get('quality') || 'high', textureQuality: params.get('textures') || 'high', shadows: true,
  automatic: false, adaptScale: false, adaptFps: false, adaptSnow: false, adaptAo: false, memoryLimit: 0, wind: 0 };

class LabEngine extends Engine {
  get editing() { return true; }
  get sceneDataOverride() { return { elements: [], settings: {} }; }
  get freeCamera() { return true; }
  set freeCamera(value) {}
}

const errors = [];
const originalError = console.error, originalWarn = console.warn;
console.error = (...args) => { errors.push(args.map(String).join(' ')); originalError(...args); };
console.warn = (...args) => { errors.push(args.map(String).join(' ')); originalWarn(...args); };

const engine = new LabEngine(view, settings, message => errors.push(String(message)));
engine.apply(settings);
engine.setRunning(false);
const camera = engine.camera;
const models = readyModels(TREE_MODELS);
const studio = () => ({
  key: engine.scene.getObjectByName('studio-key'),
  sky: engine.scene.getObjectByName('studio-sky'),
  ground: engine.scene.getObjectByName('studio-ground')
});
const initial = (() => {
  const { key, sky } = studio();
  return { key: [key.color.clone(), key.intensity, key.position.clone()], sky: [sky.color.clone(), sky.groundColor.clone(), sky.intensity],
    background: engine.scene.background.clone(), fog: engine.scene.fog, env: engine.scene.environmentIntensity, exposure: engine.renderer.toneMappingExposure };
})();

function setLight(name) {
  const preset = LIGHTS[name] ?? LIGHTS.nuit, { key, sky } = studio(), scene = engine.scene;
  if (!preset.key) {
    key.color.copy(initial.key[0]); key.intensity = initial.key[1]; key.position.copy(initial.key[2]);
    sky.color.copy(initial.sky[0]); sky.groundColor.copy(initial.sky[1]); sky.intensity = initial.sky[2];
    scene.background = initial.background; scene.fog = initial.fog; scene.environmentIntensity = initial.env;
    engine.renderer.toneMappingExposure = initial.exposure;
  } else {
    key.color.set(preset.key[0]); key.intensity = preset.key[1]; key.position.fromArray(preset.key[2]);
    sky.color.set(preset.sky[0]); sky.groundColor.set(preset.sky[1]); sky.intensity = preset.sky[2];
    scene.background = new THREE.Color(preset.background); scene.fog = null;
    scene.environmentIntensity = initial.env * preset.env;
    engine.renderer.toneMappingExposure = initial.exposure * preset.exposure;
  }
}

const visibleMeshes = root => {
  const list = [];
  root.traverseVisible(child => { if (child.isMesh || child.isPoints || child.isSprite) list.push(child); });
  return list;
};

function measure(root, box) {
  let triangles = 0, draws = 0, lights = 0, shadowless = 0, broken = 0, untextured = 0;
  root.traverseVisible(child => { if (child.isLight) lights++; });
  for (const mesh of visibleMeshes(root)) {
    draws += [mesh.material].flat().length;
    if (!mesh.isMesh) continue;
    const geometry = mesh.geometry, position = geometry.attributes.position;
    const count = (geometry.index ? geometry.index.count : position.count) / 3;
    triangles += count * (mesh.isInstancedMesh ? mesh.count : 1);
    for (let i = 0; i < position.array.length; i++) if (!Number.isFinite(position.array[i])) { broken++; break; }
    const material = [mesh.material].flat()[0];
    if (material.isMeshStandardMaterial) {
      if (!mesh.castShadow && !material.transparent) shadowless++;
      if (!material.map && !material.normalMap && !material.roughnessMap && !material.vertexColors && !mesh.instanceColor) untextured++;
    }
  }
  const size = box.getSize(new THREE.Vector3());
  return { triangles: Math.round(triangles), draws, lights, size: size.toArray().map(v => +v.toFixed(2)),
    bottom: +box.min.y.toFixed(3), shadowless, broken, untextured };
}

let current = null;
async function build(model) {
  if (current) engine.overlay.removeElement(current);
  errors.length = 0;
  current = 'lab';
  const started = performance.now();
  const holder = engine.overlay.setElement({ id: current, type: model.type, params: { ...ELEMENT_TYPES[model.type].defaults, ...model.params },
    position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });
  const buildMs = Math.round(performance.now() - started);
  await engine.overlay.ready();
  await engine.textures.ready?.();
  engine.overlay.apply(engine.settings);
  engine.overlay.animate(1.3, engine.settings);
  // Même pose que le bouton « Ajouter » de l'éditeur ; lift signale un modèle dont l'origine n'est pas au pied.
  const lift = liftFor(holder, 0);
  holder.position.y = lift;
  return { holder, buildMs, lift };
}

function frame(holder, angle) {
  const box = solidBounds(holder), size = box.getSize(new THREE.Vector3()), target = box.getCenter(new THREE.Vector3());
  const radius = Math.max(.05, size.length() / 2), distance = radius / Math.sin(camera.fov * Math.PI / 360) * 1.02;
  const yaw = THREE.MathUtils.degToRad(angle);
  const floor = size.y < Math.max(size.x, size.z) * .15;
  const direction = new THREE.Vector3(Math.sin(yaw), floor ? .9 : .28, Math.cos(yaw)).normalize();
  camera.position.copy(target).addScaledVector(direction, distance);
  camera.position.y = Math.max(camera.position.y, .05);
  camera.near = Math.max(.01, distance / 100); camera.far = 200; camera.updateProjectionMatrix();
  camera.lookAt(target);
  // Ombres serrées sur l'objet : à l'échelle du studio entier elles disparaissent sur les petits modèles.
  const { key } = studio(), reach = Math.max(1, radius * 1.6);
  Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
  key.shadow.camera.updateProjectionMatrix();
  return box;
}

function draw() {
  engine.renderer.shadowMap.needsUpdate = true;
  engine.renderFrame();
  engine.renderFrame();
}

export async function show(model, { light = 'jour', angle = 32 } = {}) {
  const { holder, buildMs, lift } = await build(model);
  setLight(light);
  const box = frame(holder, angle);
  draw();
  return { id: model.id, category: model.category, label: model.label, look: model.look, type: model.type, buildMs, lift, ...measure(holder, box), errors: [...errors] };
}

const list = category => models.filter(model => !category || model.category === category);

// Planche contact : une vignette par modèle, rendue avec le pipeline complet du moteur.
export async function sheet(selection, { light = 'jour', angle = 32, columns = 5, tile = 400 } = {}) {
  const canvas = document.querySelector('#sheet');
  canvas.width = columns * tile; canvas.height = Math.ceil(selection.length / columns) * tile;
  const context = canvas.getContext('2d'), results = [];
  for (const [index, model] of selection.entries()) {
    const x = index % columns * tile, y = Math.floor(index / columns) * tile;
    try {
      results.push(await show(model, { light, angle }));
      // Même tâche que le rendu : le tampon WebGL n'est pas conservé.
      draw();
      context.drawImage(view, x, y, tile, tile);
    } catch (error) {
      results.push({ id: model.id, category: model.category, type: model.type, errors: [String(error?.stack ?? error)], failed: true });
    }
    context.fillStyle = '#000b'; context.fillRect(x, y + tile - 22, tile, 22);
    context.fillStyle = '#fff'; context.font = '13px system-ui';
    context.fillText(`${index + 1}. ${model.label}${model.look ? ' · ' + model.look : ''}`.slice(0, 58), x + 6, y + tile - 7);
    status(`${index + 1}/${selection.length}`);
  }
  return results;
}

export async function audit(selection = models) {
  const results = [];
  for (const [index, model] of selection.entries()) {
    try { results.push(await show(model)); }
    catch (error) { results.push({ id: model.id, category: model.category, type: model.type, errors: [String(error?.stack ?? error)], failed: true }); }
    if (index % 10 === 9) { status(`${index + 1}/${selection.length}`); await new Promise(resolve => setTimeout(resolve)); }
  }
  status(`Audit de ${results.length} modèles terminé.`);
  return results;
}

const $ = id => document.querySelector('#' + id);
function status(text) { $('status').textContent = text; }
const option = (value, label) => Object.assign(document.createElement('option'), { value, textContent: label });
$('category').append(...Object.entries(READY_CATEGORIES).map(([id, label]) => option(id, `${label} (${list(id).length})`)));
$('light').append(...Object.entries(LIGHTS).map(([id, preset]) => option(id, preset.label)));
const fill = () => $('model').replaceChildren(...list($('category').value).map(model => option(model.id, [model.label, model.look].filter(Boolean).join(' · '))));
const refresh = async () => {
  const model = models.find(item => item.id === $('model').value);
  const result = await show(model, { light: $('light').value, angle: +$('angle').value });
  $('metrics').textContent = Object.entries(result).map(([key, value]) => `${key.padEnd(11)} ${Array.isArray(value) ? value.join(' | ') : value}`).join('\n');
  status(`${models.length} modèles`);
};
$('category').addEventListener('change', () => { fill(); refresh(); });
for (const id of ['model', 'light']) $(id).addEventListener('change', refresh);
$('angle').addEventListener('input', refresh);
$('sheet-button').addEventListener('click', () => sheet(list($('category').value), { light: $('light').value }));
$('audit-button').addEventListener('click', async () => { const results = await audit(); $('metrics').textContent = results.filter(r => r.failed || r.errors.length || r.broken).map(r => `${r.id} : ${r.errors[0] ?? 'géométrie invalide'}`).join('\n') || 'Aucune erreur.'; });

fill();
window.lab = { engine, models, show, sheet, audit, list, setLight };
await refresh();
window.labReady = true;
