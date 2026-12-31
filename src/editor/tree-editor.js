// Atelier des modèles de sapins (content/trees/<id>.json) : liste, inspecteur, silhouette, aperçu 3D.
// createTreeEditor(container, { api, onChange }) → { element, refresh, select, save, revert, setActive, dirty, destroy }
import { followGestures } from './pointer.js';
import { History } from './state.js';
import { historyFor, keepOnExit, writeHistory } from './history-keep.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { TextureLibrary } from '../textures.js';
import { createConiferGeometry, createConiferMaterials } from '../conifer.js';
import { createDecoratedTree } from '../christmas-tree.js';
import { TREE_MODELS } from '../tree-models.js';
import { foliageShading } from '../surface-detail.js';
import { ID_PATTERN } from '../scene-data.js';
import {
  TREE_SPECIES, TREE_BASES, TREE_NUMBERS, TREE_PARAM_INFO, PROFILE_LENGTH, TREE_ID_MAX, DEFAULT_TINT,
  validateTreeModel, buildTreeModel
} from '../tree-model-data.js';
import { el, field, arrowIcon } from './fields.js';
import { createDecorPanel } from './tree-decor-panel.js';
import { pickAnchor } from '../tree-design-build.js';
import { surfacePoint } from '../tree-garland-paths.js';
import { treeSkeleton } from '../conifer.js';
import { t } from '../i18n.js';
import './tree-editor.css';

const SPECIES_LABELS = { fir: 'Sapin', spruce: 'Épicéa', cedar: 'Cèdre', pine: 'Pin', larch: 'Mélèze', juniper: 'Genévrier', white: 'Sapin blanc' };
const BASE_LABELS = { wood: 'Rondin', pot: 'Pot', stand: 'Pied métallique', basket: 'Panier' };
const KEY_ORDER = ['id', 'name', 'species', 'base', 'tiers', 'droop', 'shoot', 'irregularity', 'seed', 'frosted', 'outdoor',
  'tint', 'branchDensity', 'needleLength', 'crownWidth', 'trunkHeight', 'height', 'profile', 'decor'];
const PREVIEW_DELAY = 150;
const TREE_HEIGHT = 2.4;
const PREVIEW_ID = '__atelier-apercu__';
// Unités affichées à côté des valeurs numériques.
const UNITS = { tiers: 'étages', droop: '', shoot: '× branche', irregularity: '', branchDensity: '×', needleLength: '×', crownWidth: '×', trunkHeight: '× hauteur' };

// ——— Accès au serveur (repli si l'objet api de l'éditeur n'a pas encore les méthodes des sapins) ———
async function request(method, path, body) {
  const response = await fetch(path, {
    method, headers: { 'X-Winterlight-Editor': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Erreur ${response.status}`);
    error.status = response.status; error.details = data.details;
    throw error;
  }
  return data;
}
const fallbackApi = {
  listTrees: () => request('GET', '/__editor/trees'),
  saveTree: data => request('PUT', `/__editor/trees/${data.id}`, data),
  createTree: data => request('POST', `/__editor/trees/${data.id}`, data),
  deleteTree: id => request('DELETE', `/__editor/trees/${id}`)
};

// ——— Données ———
const clone = value => structuredClone(value);
const round = (value, digits = 4) => Math.round(value * 10 ** digits) / 10 ** digits;

// Ne garde que les clés du schéma, dans l'ordre des fichiers ; un optionnel égal à sa valeur neutre est omis.
function normalize(raw) {
  const out = {};
  for (const key of KEY_ORDER) {
    if (raw[key] === undefined) continue;
    if (TREE_NUMBERS[key] && !TREE_NUMBERS[key].required && raw[key] === TREE_NUMBERS[key].default) continue;
    out[key] = clone(raw[key]);
  }
  return out;
}
const snapshot = def => JSON.stringify(normalize(def));

export function slugify(text) {
  return String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, TREE_ID_MAX).replace(/-+$/, '');
}
const validId = id => typeof id === 'string' && ID_PATTERN.test(id) && id.length <= TREE_ID_MAX;
function uniqueSlug(base, taken) {
  const root = (slugify(base) || 'sapin').slice(0, TREE_ID_MAX - 4).replace(/-+$/, '');
  if (!taken.has(root)) return root;
  for (let i = 2; ; i++) if (!taken.has(`${root}-${i}`)) return `${root}-${i}`;
}

// Message de validation → paramètre concerné (pour l'afficher à côté du champ).
function errorKey(message) {
  const text = message.replace(/^l’/, '');
  if (/^id\b/.test(text)) return 'id';
  if (/^name/.test(text)) return 'name';
  const match = /^([a-zA-Z]+)/.exec(text);
  return match && (KEY_ORDER.includes(match[1])) ? match[1] : 'general';
}
function groupErrors(list = []) {
  const out = {};
  for (const message of list) (out[errorKey(message)] ??= []).push(message);
  return out;
}

// ——— Silhouettes prédéfinies (t = 0 au pied, 1 à la pointe) ———
const PRESETS = {
  cone: { label: 'Cône', shape: t => .34 * (1 - t) },
  column: { label: 'Colonne', shape: t => .22 * Math.pow(Math.max(0, 1 - t ** 3), .8) },
  tiers: { label: 'Étages', shape: t => .36 * (1 - t) * (.6 + .4 * (1 - (t * 5 % 1))) },
  ogive: { label: 'Ogive', shape: t => .3 * Math.pow(1 - t, .6) }
};
function presetProfile(name, count) {
  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    const r = PRESETS[name].shape(t) * (i === 0 ? .15 : 1);
    return round(Math.min(1, Math.max(i === count - 1 ? .004 : .002, r)));
  });
}
const hexFromTint = tint => `#${(tint ?? DEFAULT_TINT).map(c => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0')).join('')}`;
const tintFromHex = hex => {
  const value = [1, 3, 5].map(i => round(parseInt(hex.slice(i, i + 2), 16) / 255, 3));
  value[1] = Math.max(value[1], .004);
  return value;
};

// ——— Aperçu 3D ———
export function createPreview(host, { onBuilt, onTap, paint }) {
  const canvas = el('canvas', { className: 'te-canvas' });
  host.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x26302c);
  scene.fog = new THREE.Fog(0x26302c, 9, 18);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, .04).texture;
  scene.environmentIntensity = .55;
  room.traverse(object => { object.geometry?.dispose(); object.material?.dispose?.(); });
  scene.add(new THREE.HemisphereLight(0xe4ecff, 0x3b342a, 1.1));
  const sun = new THREE.DirectionalLight(0xfff0dc, 2.4);
  sun.position.set(3, 6, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -2.5, right: 2.5, top: 3.5, bottom: -1, near: 1, far: 15 });
  sun.shadow.bias = -.0005;
  scene.add(sun);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(7, 64), new THREE.MeshStandardMaterial({ color: 0x5d5f58, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const camera = new THREE.PerspectiveCamera(32, 1, .05, 60);
  camera.position.set(2.6, TREE_HEIGHT * .62, TREE_HEIGHT * 2.3);
  const controls = new OrbitControls(camera, canvas);
  followGestures(controls, camera, canvas);
  controls.target.set(0, TREE_HEIGHT * .46, 0);
  controls.enableDamping = true; controls.dampingFactor = .12;
  controls.minDistance = .6; controls.maxDistance = 14; controls.maxPolarAngle = Math.PI * .52;
  controls.screenSpacePanning = true;
  controls.update();

  const textures = new TextureLibrary('medium', { onLoad: () => requestRender() });
  const bareMaterials = new Map();
  let current = null, frame = 0, width = 0, height = 0, clock = 0;
  const marks = new THREE.Group(); scene.add(marks);
  const markGeometry = new THREE.SphereGeometry(1, 12, 8);
  const markMaterial = new THREE.MeshBasicMaterial({ color: 0x7fe0ff, wireframe: true, depthTest: false, transparent: true });

  // Clic sans glisser : la suspension touchée, et la place visée sur les branches.
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
  let down = null, painting = null;
  const hitAt = event => {
    const box = canvas.getBoundingClientRect();
    pointer.set((event.clientX - box.left) / box.width * 2 - 1, -(event.clientY - box.top) / box.height * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    current.object.updateMatrixWorld(true);
    const meshes = [];
    current.object.traverseVisible(node => { if (node.isInstancedMesh && node.userData.items) meshes.push(node); });
    const hit = raycaster.intersectObjects(meshes, false)[0];
    const local = raycaster.ray.clone().applyMatrix4(current.object.matrixWorld.clone().invert());
    local.direction.normalize();
    return { ornament: hit ? hit.object.userData.items[hit.instanceId] : null,
      anchor: pickAnchor(current.skeleton, local.origin, local.direction, TREE_HEIGHT) };
  };
  // En capture : la vue est figée avant que la rotation ne s'arme (Alt garde la rotation).
  canvas.addEventListener('pointerdown', event => {
    down = event.button === 0 ? [event.clientX, event.clientY] : null;
    if (!down || event.altKey || current?.kind !== 'decorated' || !paint?.()) return;
    painting = { x: event.clientX, y: event.clientY };
    controls.enabled = false; down = null;
    canvas.setPointerCapture(event.pointerId);
    onTap?.({ ...hitAt(event), stroke: 'start' });
  }, true);
  canvas.addEventListener('pointermove', event => {
    if (!painting || Math.hypot(event.clientX - painting.x, event.clientY - painting.y) < 14) return;
    painting = { x: event.clientX, y: event.clientY };
    onTap?.({ ...hitAt(event), stroke: 'move' });
  });
  const endStroke = () => { if (painting) { painting = null; controls.enabled = true; } };
  canvas.addEventListener('pointercancel', endStroke);
  canvas.addEventListener('pointerup', event => {
    if (painting) { endStroke(); return; }
    if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 5 || current?.kind !== 'decorated') return;
    down = null;
    onTap?.(hitAt(event));
  });

  // Les guirlandes clignotent en direct dans l'aperçu, au rythme choisi.
  const ticker = setInterval(() => {
    if (current?.kind !== 'decorated' || !width || document.hidden || !canvas.isConnected) return;
    clock += .05;
    current.tree.animate(clock, 'steady', 1);
    requestRender();
  }, 50);

  // Repères de la suspension choisie et des points du tracé, dans le repère du sapin.
  function setMarks({ ornament = -1, points = [] }, model) {
    marks.clear();
    if (current?.kind !== 'decorated') return;
    const scale = current.object.scale.x;
    const add = (position, size) => {
      const mark = new THREE.Mesh(markGeometry, markMaterial);
      mark.position.copy(position).multiplyScalar(scale); mark.scale.setScalar(size); mark.renderOrder = 10; marks.add(mark);
    };
    current.object.traverse(node => {
      const i = node.userData.items?.indexOf(ornament) ?? -1;
      if (i < 0 || node.name.includes('accent')) return;
      const matrix = new THREE.Matrix4(); node.getMatrixAt(i, matrix);
      add(new THREE.Vector3().setFromMatrixPosition(matrix), Math.hypot(matrix.elements[0], matrix.elements[1], matrix.elements[2]) * scale * 1.5);
    });
    for (const [t, angle, reach] of points) add(surfacePoint(model, TREE_HEIGHT, t, angle, reach), .025);
    requestRender();
  }

  function materialsFor(species, frosted) {
    const key = `${species}:${frosted}`;
    if (bareMaterials.has(key)) return bareMaterials.get(key);
    const m = createConiferMaterials(textures, species);
    m.needles.envMapIntensity = .65; m.bark.envMapIntensity = .5; m.snow.envMapIntensity = .5;
    foliageShading(m.needles, { snow: frosted ? .6 : 0, translucency: .4, silver: species === 'fir' ? .3 : .12, variation: .18 });
    m.crown = new THREE.MeshStandardMaterial({ map: textures.crown({ species, seed: 3, snow: frosted }), alphaTest: .5,
      alphaToCoverage: true, roughness: .88, metalness: 0, envMapIntensity: .55 });
    foliageShading(m.crown, { translucency: .3, variation: .2 });
    const hook = m.crown.onBeforeCompile;
    m.crown.onBeforeCompile = (shader, gl) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
        #if defined( USE_COLOR )
          diffuseColor.rgb *= mix(vColor, vec3(1.), smoothstep(.2, .45, dot(diffuseColor.rgb, vec3(.333))));
        #endif`);
      hook(shader, gl);
    };
    const cacheKey = m.crown.customProgramCacheKey;
    m.crown.customProgramCacheKey = () => `${cacheKey()}|untinted-snow`;
    const list = [m.needles, m.bark, m.snow, m.crown];
    bareMaterials.set(key, list);
    return list;
  }

  function disposeCurrent() {
    if (!current) return;
    current.object.removeFromParent();
    if (current.kind === 'bare') { current.object.geometry.dispose(); current.object.dispose(); }
    else {
      const geometries = new Set(), materials = new Set();
      current.object.traverse(node => {
        if (node.geometry) geometries.add(node.geometry);
        [node.material].flat().filter(Boolean).forEach(material => materials.add(material));
        node.dispose?.();
      });
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => {
        for (const value of Object.values(material)) if (value?.isTexture) { value.dispose(); textures.items.delete(value); }
        material.dispose();
      });
    }
    current = null;
  }

  const structureKey = ({ decor, ...rest }) => JSON.stringify(rest);
  function build(model, decorated) {
    const start = performance.now();
    // Seule la décoration a changé : le feuillage reste en place.
    if (decorated && current?.kind === 'decorated' && current.key === structureKey(model)) {
      current.tree.setDecor(model.decor ?? 'origin');
      current.tree.animate(clock, 'steady', 1);
      requestRender(); onBuilt?.(performance.now() - start);
      return;
    }
    disposeCurrent();
    if (decorated) {
      // createDecoratedTree lit son modèle dans TREE_MODELS : on y inscrit l'aperçu le temps de la construction.
      TREE_MODELS.push({ ...model, id: PREVIEW_ID, interior: true });
      let tree;
      try { tree = createDecoratedTree({ textures, quality: 'medium', modelName: PREVIEW_ID, height: TREE_HEIGHT, bulbs: 120 }); }
      finally { TREE_MODELS.splice(TREE_MODELS.findIndex(item => item.id === PREVIEW_ID), 1); }
      tree.animate(clock, 'steady', 1);
      current = { kind: 'decorated', object: tree.root, tree, skeleton: treeSkeleton(model, TREE_HEIGHT), key: structureKey(model) };
    } else {
      const mesh = new THREE.InstancedMesh(createConiferGeometry(model, 'close'), materialsFor(model.species, model.frosted), 1);
      mesh.setMatrixAt(0, new THREE.Matrix4().makeScale(TREE_HEIGHT, TREE_HEIGHT, TREE_HEIGHT));
      const [r, g, b] = model.tint;
      mesh.setColorAt(0, new THREE.Color(r / g * .95, .95, b / g * .95));
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      current = { kind: 'bare', object: mesh };
    }
    scene.add(current.object);
    requestRender();
    onBuilt?.(performance.now() - start);
  }

  function render() {
    frame = 0;
    if (!width || !height) return;
    const moving = controls.update();
    renderer.render(scene, camera);
    if (moving) requestRender();
  }
  function requestRender() { if (!frame) frame = requestAnimationFrame(render); }
  controls.addEventListener('change', requestRender);

  const resize = new ResizeObserver(() => {
    width = host.clientWidth; height = host.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height; camera.updateProjectionMatrix();
    requestRender();
  });
  resize.observe(host);

  return {
    build, requestRender, setMarks,
    // Soir : la pièce s'éteint presque, les guirlandes portent l'image.
    setNight(night) {
      scene.background.set(night ? 0x070b12 : 0x26302c); scene.fog.color.copy(scene.background);
      scene.environmentIntensity = night ? .12 : .55;
      for (const light of scene.children) if (light.isHemisphereLight) light.intensity = night ? .18 : 1.1;
      sun.intensity = night ? .25 : 2.4;
      requestRender();
    },
    setSpin(spin) { controls.autoRotate = spin; controls.autoRotateSpeed = 2; requestRender(); },
    view(name) {
      const [position, target] = {
        whole: [[2.6, .62, 2.3], .46], front: [[0, .52, 2.4], .46], close: [[.7, .62, .85], .55],
        top: [[.02, 2.3, .5], .5], foot: [[.9, .3, 1.1], .16]
      }[name];
      camera.position.set(position[0] * (name === 'whole' ? 1 : TREE_HEIGHT / 2.4), position[1] * TREE_HEIGHT, position[2] * TREE_HEIGHT);
      controls.target.set(0, target * TREE_HEIGHT, 0); controls.update(); requestRender();
    },
    get visible() { return width > 0 && height > 0 && host.isConnected; },
    resetView() {
      camera.position.set(2.6, TREE_HEIGHT * .62, TREE_HEIGHT * 2.3);
      controls.target.set(0, TREE_HEIGHT * .46, 0); controls.update(); requestRender();
    },
    // Cadre l'objet affiché en gardant l'angle de vue courant (orbite et zoom restent libres).
    fit() {
      if (!current) return;
      const box = new THREE.Box3().setFromObject(current.object, true);
      if (box.isEmpty()) return;
      const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
      const dir = camera.position.clone().sub(controls.target).normalize();
      if (!Number.isFinite(dir.x) || dir.lengthSq() < .5) dir.set(.45, .2, .87).normalize();
      const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      const distance = Math.max(size.y / 2 / tan, Math.max(size.x, size.z) / 2 / (tan * Math.max(.3, camera.aspect))) * 1.18 + Math.max(size.x, size.z) / 2;
      controls.target.copy(center);
      camera.position.copy(center).addScaledVector(dir, Math.min(controls.maxDistance, Math.max(controls.minDistance, distance)));
      controls.update(); requestRender();
    },
    dispose() {
      clearInterval(ticker); markGeometry.dispose(); markMaterial.dispose();
      cancelAnimationFrame(frame); resize.disconnect(); controls.dispose(); disposeCurrent();
      bareMaterials.forEach(list => list.forEach(material => material.dispose()));
      ground.geometry.dispose(); ground.material.dispose(); scene.environment.dispose(); pmrem.dispose();
      textures.dispose(); renderer.dispose(); canvas.remove();
    }
  };
}

// ——— Éditeur de silhouette : profil vertical (pied en bas), points déplaçables horizontalement ———
// Les rayons sont échantillonnés à hauteurs régulières : ajouter ou retirer un point rééchantillonne
// la courbe passant par les points restants (la forme est conservée).
function resampleFrom(points, count) {
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  return Array.from({ length: count }, (_, i) => {
    const t = i / (count - 1);
    let k = 0;
    while (k < sorted.length - 2 && sorted[k + 1][0] < t) k++;
    const [t0, r0] = sorted[k], [t1, r1] = sorted[Math.min(k + 1, sorted.length - 1)];
    const f = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 0;
    return round(Math.min(1, Math.max(0, r0 + (r1 - r0) * f)));
  });
}
const pointsOf = profile => profile.map((r, i) => [i / (profile.length - 1), r]);

function createSilhouette({ getProfile, getEffective, onInput }) {
  const canvas = el('canvas', { className: 'te-silhouette-canvas', tabIndex: 0,
    title: `${t('Glisser un point : rayon · Double-clic : ajouter un point · Clic droit : retirer un point')}\n${t('Flèches ↑↓ : choisir un point, ←→ : l’ajuster (Maj : ×5) · Suppr : retirer le point')}` });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', t('Silhouette du sapin : rayon de la couronne du pied à la pointe'));
  const toggle = (text, title, checked) => {
    const input = el('input', { type: 'checkbox', checked });
    return { input, label: el('label', { className: 'te-inline-switch', title }, input, el('span', { textContent: text })) };
  };
  const smooth = toggle(t('Lissage'), t('Déplacer aussi les points voisins, en douceur'), true);
  const grid = toggle(t('Grille'), t('Afficher une grille fine et aimanter les rayons à 0,01 près'), false);
  const mirror = toggle(t('Symétrie'), 'Afficher les deux moitiés (la couronne est de révolution : elles restent identiques). Décocher pour une demi-silhouette agrandie, plus précise.', true);
  const count = el('output', { className: 'te-count' });
  const remove = el('button', { type: 'button', className: 'ed-tool', textContent: '−', title: t('Un point de moins (la forme est conservée)') });
  const add = el('button', { type: 'button', className: 'ed-tool', textContent: '+', title: t('Un point de plus (la forme est conservée)') });
  const smoothAll = el('button', { type: 'button', className: 'ed-tool te-preset', textContent: 'Adoucir', title: t('Adoucir toute la silhouette (supprime les à-coups)') });
  const presets = Object.entries(PRESETS).map(([name, { label }]) => {
    const button = el('button', { type: 'button', className: 'ed-tool te-preset', textContent: label, title: `Silhouette prédéfinie : ${label.toLowerCase()}` });
    button.addEventListener('click', () => onInput(presetProfile(name, getProfile().length), 'preset'));
    return button;
  });
  // Point sélectionné : saisie exacte.
  const prev = el('button', { type: 'button', className: 'ed-tool', textContent: '‹', title: t('Point précédent (vers le pied)') });
  const next = el('button', { type: 'button', className: 'ed-tool', textContent: '›', title: t('Point suivant (vers la pointe)') });
  const pointLabel = el('span', { className: 'te-count te-point-label' });
  const radiusInput = el('input', { type: 'number', min: 0, max: 1, step: .005, className: 'te-point-radius', title: 'Rayon du point sélectionné, en fraction de la hauteur du sapin (0 à 1)' });
  const heightLabel = el('small', { className: 'te-point-height' });
  const deletePoint = el('button', { type: 'button', className: 'ed-tool', textContent: 'Retirer', title: 'Retirer ce point (Suppr)' });
  const pointRow = el('div', { className: 'te-silhouette-tools te-point-row' },
    el('span', { className: 'te-stepper' }, prev, pointLabel, next),
    el('label', { className: 'te-inline-switch te-point-field' }, el('span', { textContent: 'Rayon' }), radiusInput),
    heightLabel, deletePoint);
  const element = el('div', { className: 'te-silhouette' },
    el('div', { className: 'te-silhouette-frame' }, canvas),
    pointRow,
    el('div', { className: 'te-silhouette-tools' }, smooth.label, grid.label, mirror.label),
    el('div', { className: 'te-silhouette-tools' }, el('small', { className: 'te-help te-flush', textContent: 'Points' }), el('span', { className: 'te-stepper' }, remove, count, add)),
    el('div', { className: 'te-presets' }, ...presets, smoothAll),
    el('p', { className: 'te-help te-flush', textContent: 'Glisser un point pour changer le rayon · double-clic : ajouter un point · clic droit : le retirer.' }));

  let drag = null, hover = -1, focus = 0, range = .45, layout = null, gesture = 0;
  const css = name => getComputedStyle(canvas).getPropertyValue(name).trim() || '#888';
  const HANDLE = 6, HANDLE_ACTIVE = 8.5, HIT = 20;

  function measure() {
    const w = canvas.clientWidth, h = canvas.clientHeight, pad = 16;
    const unit = h - pad * 2 - 14;
    const half = mirror.input.checked;
    const cx = half ? w / 2 : pad + 18;
    const xUnit = (half ? w / 2 - pad : w - cx - pad) / range;
    return { w, h, pad, unit, xUnit, cx, base: h - pad - 10, half };
  }
  const pointAt = (L, i, n, r) => [L.cx + r * L.xUnit, L.base - (i / (n - 1)) * L.unit];
  const sides = L => (L.half ? [-1, 1] : [1]);

  function draw() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const profile = getProfile(), effective = getEffective(), n = profile.length;
    focus = Math.min(Math.max(0, focus), n - 1);
    if (!drag) range = Math.max(.2, Math.max(...profile) * 1.15, Math.max(...(effective ?? [0])) * 1.05);
    const L = layout = measure();
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const muted = css('--border-subtle'), accent = css('--accent-primary'), cool = css('--accent-cool'), text = css('--text-muted');
    ctx.lineWidth = 1; ctx.strokeStyle = muted; ctx.fillStyle = text; ctx.font = '10px ' + css('--font-sans');
    // Grille fine (rayons tous les 0,05, hauteurs tous les 10 %) ou simples quarts de hauteur.
    const rows = grid.input.checked ? [0, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1] : [0, .25, .5, .75, 1];
    for (const t of rows) {
      const y = Math.round(L.base - t * L.unit) + .5;
      ctx.globalAlpha = grid.input.checked && Math.round(t * 100) % 50 ? .45 : 1;
      ctx.beginPath(); ctx.moveTo(L.pad, y); ctx.lineTo(w - L.pad, y); ctx.stroke();
      if (grid.input.checked && t > 0 && t < 1) ctx.fillText(`${Math.round(t * 100)} %`, w - L.pad - 26, y - 2);
    }
    if (grid.input.checked) {
      for (let r = .05; r <= range + 1e-6; r += .05) for (const side of sides(L)) {
        const x = Math.round(L.cx + side * r * L.xUnit) + .5;
        ctx.globalAlpha = Math.round(r * 100) % 10 ? .35 : .7;
        ctx.beginPath(); ctx.moveTo(x, L.base); ctx.lineTo(x, L.base - L.unit); ctx.stroke();
        if (side > 0 && Math.round(r * 100) % 10 === 0) ctx.fillText(r.toFixed(1), x + 2, L.base + 11);
      }
    }
    ctx.globalAlpha = 1;
    ctx.fillText('pointe', L.pad, L.base - L.unit - 4);
    ctx.fillText('pied', L.pad, L.base + 11);
    ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(L.cx + .5, L.base); ctx.lineTo(L.cx + .5, L.base - L.unit); ctx.stroke(); ctx.setLineDash([]);
    // Couronne rendue (flèche complétée, largeur appliquée).
    if (effective) {
      const m = effective.length;
      ctx.beginPath();
      effective.forEach((r, i) => { const [x, y] = pointAt(L, i, m, r); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      if (L.half) for (let i = m - 1; i >= 0; i--) { const [x, y] = pointAt(L, i, m, -effective[i]); ctx.lineTo(x, y); }
      else { ctx.lineTo(L.cx, L.base - L.unit); ctx.lineTo(L.cx, L.base); }
      ctx.closePath();
      ctx.globalAlpha = .16; ctx.fillStyle = cool; ctx.fill(); ctx.globalAlpha = .5; ctx.strokeStyle = cool; ctx.stroke(); ctx.globalAlpha = 1;
    }
    for (const side of sides(L)) {
      ctx.beginPath();
      profile.forEach((r, i) => { const [x, y] = pointAt(L, i, n, side * r); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.globalAlpha = side > 0 ? 1 : .55;
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    for (const side of sides(L)) profile.forEach((r, i) => {
      const [x, y] = pointAt(L, i, n, side * r), active = i === drag?.index || i === hover || i === focus;
      ctx.beginPath(); ctx.arc(x, y, active ? HANDLE_ACTIVE : HANDLE, 0, Math.PI * 2);
      ctx.globalAlpha = side > 0 ? 1 : .6;
      ctx.fillStyle = i === focus ? accent : active ? cool : css('--bg-window'); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = accent; ctx.stroke(); ctx.globalAlpha = 1;
    });
    if (drag || hover >= 0) {
      const i = drag?.index ?? hover;
      const [x, y] = pointAt(L, i, n, profile[i]);
      const tip = `${profile[i].toFixed(3)}`;
      ctx.font = '11px ' + css('--font-mono');
      ctx.fillStyle = css('--text-primary') || accent;
      ctx.fillText(tip, Math.min(w - 44, x + 12), y - 10);
    }
    count.value = `${n} points`;
    remove.disabled = n <= PROFILE_LENGTH.min; add.disabled = n >= PROFILE_LENGTH.max;
    pointLabel.textContent = `Point ${focus + 1}/${n}`;
    if (document.activeElement !== radiusInput) radiusInput.value = profile[focus].toFixed(3);
    heightLabel.textContent = `à ${Math.round(focus / (n - 1) * 100)} % de la hauteur`;
    prev.disabled = focus <= 0; next.disabled = focus >= n - 1;
    deletePoint.disabled = n <= PROFILE_LENGTH.min || focus === 0 || focus === n - 1;
  }

  const local = event => { const box = canvas.getBoundingClientRect(); return [event.clientX - box.left, event.clientY - box.top]; };
  function nearest(x, y, distance = HIT) {
    const profile = getProfile(), n = profile.length, L = layout ?? measure();
    let best = -1;
    profile.forEach((r, i) => {
      for (const side of sides(L)) {
        const [px, py] = pointAt(L, i, n, side * r), d = Math.hypot(px - x, py - y);
        if (d < distance) { distance = d; best = i; }
      }
    });
    return best;
  }
  const snap = r => (grid.input.checked ? Math.round(r * 100) / 100 : r);
  function edit(index, radius, start) {
    const next = [...start], delta = radius - start[index];
    next[index] = radius;
    if (smooth.input.checked) for (let d = 1; d <= 3; d++) {
      const weight = Math.exp(-(d * d) / (2 * 1.1 * 1.1));
      for (const j of [index - d, index + d]) if (j >= 0 && j < next.length) next[j] = start[j] + delta * weight;
    }
    return next.map(r => round(Math.min(1, Math.max(0, r))));
  }
  const radiusAt = x => snap(Math.min(1, Math.abs(x - layout.cx) / layout.xUnit));
  const heightAt = y => { const L = layout ?? measure(); return (L.base - y) / L.unit; };
  function insertAt(t, r) {
    const profile = getProfile(), n = profile.length;
    if (n >= PROFILE_LENGTH.max) return false;
    const next = resampleFrom([...pointsOf(profile), [t, r]], n + 1);
    focus = Math.round(t * n);
    onInput(next, 'points');
    return true;
  }
  function removePoint(index) {
    const profile = getProfile(), n = profile.length;
    if (n <= PROFILE_LENGTH.min || index <= 0 || index >= n - 1) return false;
    const next = resampleFrom(pointsOf(profile).filter((_, i) => i !== index), n - 1);
    focus = Math.min(index, n - 2);
    onInput(next, 'points');
    return true;
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.detail > 1) return;
    const [x, y] = local(event), L = layout ?? measure(), profile = getProfile(), n = profile.length;
    let index = nearest(x, y);
    if (index < 0) {
      const t = heightAt(y);
      if (t < -.05 || t > 1.05) return;
      index = Math.round(Math.min(1, Math.max(0, t)) * (n - 1));
    }
    // Le point ne bouge qu'au premier déplacement : un simple clic (ou un double-clic) le sélectionne sans le modifier.
    drag = { index, start: [...profile], pointer: event.pointerId, x, y, moved: false };
    gesture++;
    focus = index;
    canvas.setPointerCapture(event.pointerId);
    draw();
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    void L;
  });
  canvas.addEventListener('pointermove', event => {
    const [x, y] = local(event);
    if (drag) {
      if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 3) return;
      drag.moved = true; onInput(edit(drag.index, radiusAt(x), drag.start), `drag-${gesture}`); return;
    }
    const near = nearest(x, y);
    canvas.style.cursor = near >= 0 ? 'ew-resize' : 'crosshair';
    if (near !== hover) { hover = near; draw(); }
  });
  const end = () => { if (!drag) return; drag = null; draw(); };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => { if (hover >= 0 && !drag) { hover = -1; draw(); } });
  canvas.addEventListener('dblclick', event => {
    const [x, y] = local(event), t = heightAt(y);
    if (t <= .01 || t >= .99) return;
    const near = nearest(x, y, 8);
    if (near >= 0) return;
    insertAt(t, radiusAt(x));
  });
  canvas.addEventListener('contextmenu', event => {
    event.preventDefault();
    const [x, y] = local(event), index = nearest(x, y);
    if (index >= 0) removePoint(index);
  });
  canvas.addEventListener('focus', draw);
  canvas.addEventListener('blur', draw);
  canvas.addEventListener('keydown', event => {
    const profile = getProfile(), n = profile.length;
    const step = event.shiftKey ? .05 : grid.input.checked ? .01 : .005;
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      focus = Math.min(n - 1, Math.max(0, focus + (event.key === 'ArrowUp' ? 1 : -1))); draw();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      onInput(edit(focus, Math.min(1, Math.max(0, profile[focus] + (event.key === 'ArrowRight' ? step : -step))), profile), `key-${focus}`);
    } else if (event.key === 'Delete' || event.key === 'Backspace') removePoint(focus);
    else return;
    event.preventDefault();
  });
  prev.addEventListener('click', () => { focus--; draw(); });
  next.addEventListener('click', () => { focus++; draw(); });
  radiusInput.addEventListener('change', () => {
    const v = Number(radiusInput.value.replace(',', '.'));
    if (!Number.isFinite(v)) { draw(); return; }
    const profile = getProfile();
    onInput(edit(focus, Math.min(1, Math.max(0, v)), profile), `exact-${focus}`);
    radiusInput.value = getProfile()[focus].toFixed(3);
  });
  radiusInput.addEventListener('keydown', event => { if (event.key === 'Enter') radiusInput.blur(); });
  deletePoint.addEventListener('click', () => removePoint(focus));
  for (const t of [grid, mirror]) t.input.addEventListener('change', draw);
  smoothAll.addEventListener('click', () => {
    const p = getProfile();
    onInput(p.map((r, i) => (i === 0 || i === p.length - 1 ? r : round(r * .5 + (p[i - 1] + p[i + 1]) * .25))), 'smooth');
  });
  add.addEventListener('click', () => { const p = getProfile(); onInput(resampleFrom(pointsOf(p), p.length + 1), 'points'); });
  remove.addEventListener('click', () => { const p = getProfile(); onInput(resampleFrom(pointsOf(p), p.length - 1), 'points'); });
  const resize = new ResizeObserver(draw);
  resize.observe(canvas);
  return { element, draw, dispose: () => resize.disconnect(), reset() { focus = 0; hover = -1; drag = null; } };
}

// ——— Atelier ———
export function createTreeEditor(container, { api = {}, onChange } = {}) {
  const io = Object.fromEntries(Object.entries(fallbackApi).map(([name, fn]) => [name, typeof api[name] === 'function' ? api[name].bind(api) : fn]));
  const state = {
    list: [], drafts: new Map(), id: null, work: null, saved: null, draft: false, entry: null,
    errors: {}, query: '', decorated: false, busy: false, pending: false,
    reference: null, compare: false, active: false, fit: true, history: new History(200)
  };
  // list : liste à jour du serveur (GET /__editor/trees), pour la mise à jour à chaud des scènes.
  const emit = (type, detail = {}) => onChange?.({ type, list: state.list, ...detail });

  // Colonne de gauche : liste et commandes.
  const search = el('input', { type: 'search', className: 'te-search', placeholder: t('Rechercher un modèle…'), ariaLabel: t('Rechercher un modèle') });
  const count = el('small', { className: 'te-list-count' });
  const list = el('ul', { className: 'te-list', role: 'listbox', ariaLabel: t('Modèles de sapins') });
  const button = (text, title, kind = 'secondary') => el('button', { type: 'button', className: `ed-button ${kind}`, textContent: text, title });
  const actions = {
    create: button(t('Nouveau…'), t('Créer un modèle à partir d’un modèle existant')),
    duplicate: button(t('Dupliquer'), t('Copier le modèle affiché (modifications comprises)')),
    rename: button(t('Renommer…'), t('Changer le nom et l’identifiant')),
    remove: button(t('Supprimer'), t('Supprimer ce modèle personnalisé')),
    restore: button(t('Rétablir l’original'), t('Supprimer le remplacement et revenir au modèle intégré'))
  };
  const side = el('aside', { className: 'te-side' },
    el('div', { className: 'te-side-head' }, el('p', { className: 'ed-eyebrow', textContent: 'MODÈLES DE SAPINS' }), count),
    search, list,
    el('div', { className: 'te-side-actions' }, actions.create, actions.duplicate, actions.rename, actions.remove, actions.restore));

  // Centre : en-tête, aperçu 3D, statut.
  const title = el('h2', { className: 'te-title' });
  const idLabel = el('code', { className: 'te-id' });
  const badges = el('span', { className: 'te-badges' });
  const dirtyMark = el('span', { className: 'te-dirty', textContent: "Non enregistré" });
  const revert = button(t('Tout annuler'), 'Abandonner toutes les modifications et revenir à la version enregistrée');
  const undoButton = el('button', { type: 'button', className: 'ed-tool', innerHTML: arrowIcon(false), title: t('Annuler la dernière modification (Ctrl+Z)'), ariaLabel: 'Annuler' });
  const redoButton = el('button', { type: 'button', className: 'ed-tool', innerHTML: arrowIcon(true), title: t('Rétablir (Ctrl+Maj+Z)'), ariaLabel: t('Rétablir') });
  const varyButton = el('button', { type: 'button', className: 'ed-tool', textContent: 'Varier', title: 'Générer une variante plausible : petits écarts sur le port, le volume, la teinte et la silhouette, nouvelle graine' });
  const saveButton = button(t('Enregistrer'), t('Enregistrer dans content/trees (Ctrl+S)'), 'primary');
  const modeBare = el('button', { type: 'button', className: 'ed-tool', textContent: 'Nu', title: t('Sapin seul, tel qu’en forêt') });
  const modeDecorated = el('button', { type: 'button', className: 'ed-tool', textContent: t('Décoré'), title: t('Sapin d’intérieur avec boules, guirlande et étoile') });
  const recenter = el('button', { type: 'button', className: 'ed-tool', textContent: 'Recadrer', title: t('Cadrer le sapin (double-clic dans l’aperçu)') });
  const compareButton = el('button', { type: 'button', className: 'ed-tool', textContent: t('Avant / après'), title: 'Afficher la version de référence (enregistrée, ou modèle de départ d’un brouillon) pour comparer' });
  const compareTag = el('span', { className: 'te-frozen te-compare-tag', textContent: t('AVANT : version de référence') });
  const hint = el('small', { className: 'te-timing te-hint', textContent: t('Glisser : tourner · Molette : zoom · Clic droit : déplacer') });
  const timing = el('small', { className: 'te-timing' });
  const frozen = el('span', { className: 'te-frozen', textContent: t('Aperçu figé : modèle invalide') });
  const stage = el('div', { className: 'te-stage' },
    el('div', { className: 'te-stage-tools' }, el('span', { className: 'ed-segment te-segment' }, modeBare, modeDecorated), recenter, compareButton), frozen, compareTag, hint, timing);
  const status = el('p', { className: 'te-status', role: 'status' });
  const main = el('section', { className: 'te-main' },
    el('header', { className: 'te-head' },
      el('div', { className: 'te-head-text' }, el('div', { className: 'te-title-row' }, title, badges), el('div', { className: 'te-sub' }, idLabel, dirtyMark)),
      el('div', { className: 'te-head-actions' }, undoButton, redoButton, varyButton, revert, saveButton)),
    stage, status);

  // Silhouette et inspecteur.
  const silhouette = createSilhouette({
    getProfile: () => state.work?.profile ?? presetProfile('cone', 17),
    getEffective: () => { try { return buildTreeModel(validateTreeModel(state.work)).profile; } catch { return null; } },
    onInput: (profile, key) => update(work => { work.profile = profile; }, { key: `profile:${key}` })
  });
  const profileError = el('p', { className: 'te-error', role: 'alert' });
  const silhouettePanel = el('section', { className: 'te-shape' },
    el('p', { className: 'ed-eyebrow', textContent: 'SILHOUETTE' }),
    el('p', { className: 'te-help', textContent: TREE_PARAM_INFO.profile.description }),
    silhouette.element, profileError);
  const inspector = el('div', { className: 'te-inspector-body' });
  const generalError = el('p', { className: 'te-error te-general', role: 'alert' });
  const tabShape = el('button', { type: 'button', role: 'tab', className: 'ed-tool', textContent: t('Port') });
  const tabDecor = el('button', { type: 'button', role: 'tab', className: 'ed-tool', textContent: t('Décoration') });
  const decorPanel = createDecorPanel({
    getDesign: () => state.work?.decor ?? null,
    setDesign: (design, key) => update(work => { if (design) work.decor = design; else delete work.decor; }, { key: key ? `decor:${key}` : null, list: false }),
    getSkeleton: () => { const model = builtModel(); return model ? treeSkeleton(model, TREE_HEIGHT) : []; },
    onTool: () => showMarks()
  });
  const right = el('aside', { className: 'te-inspector' }, el('div', { className: 'te-tabs', role: 'tablist' }, tabShape, tabDecor),
    generalError, inspector, decorPanel.element);
  function builtModel() {
    if (!state.work) return null;
    try { return buildTreeModel(validateTreeModel(state.work)); } catch { return null; }
  }
  function showMarks() {
    const model = builtModel(), tool = decorPanel.tool;
    if (!model) return;
    const open = state.tab === 'decor';
    preview.setMarks({ ornament: open ? tool.selected : -1, points: open && tool.garland >= 0 ? state.work.decor?.garlands[tool.garland]?.points ?? [] : [] }, model);
  }
  function showTab(tab) {
    state.tab = tab;
    tabShape.setAttribute('aria-selected', String(tab === 'shape'));
    tabDecor.setAttribute('aria-selected', String(tab === 'decor'));
    inspector.hidden = tab !== 'shape'; decorPanel.element.hidden = tab !== 'decor';
    if (tab === 'decor') { state.decorated = true; if (state.work) decorPanel.render(); refreshChrome(); schedulePreview(true); }
    else showMarks();
  }
  tabShape.addEventListener('click', () => showTab('shape'));
  tabDecor.addEventListener('click', () => showTab('decor'));

  const dialog = el('dialog', { className: 'ed-dialog te-dialog' });
  const element = el('div', { className: 'te' }, side, main, silhouettePanel, right, dialog);
  container.append(element);

  let buildCost = 20, lastBuild = 0;
  const preview = createPreview(stage, {
    onBuilt: ms => { buildCost = ms; timing.textContent = `Aperçu : ${Math.round(ms)} ms`; showMarks(); },
    onTap: hit => { if (state.tab === 'decor' && state.work) decorPanel.tap(hit); },
    paint: () => state.tab === 'decor' && ['paint', 'erase'].includes(decorPanel.tool.mode)
  });
  showTab('shape');
  // Aperçu fluide : pendant un glissement, une reconstruction au plus toutes les 2 × (durée d'une
  // construction) ; la dernière valeur est toujours rendue (construction finale garantie).
  let previewTimer = 0;
  function schedulePreview(immediate = false) {
    if (!state.work) return;
    if (immediate) { clearTimeout(previewTimer); previewTimer = setTimeout(runPreview, 0); return; }
    if (previewTimer) return;
    const interval = Math.min(PREVIEW_DELAY * 3, Math.max(50, buildCost * 2));
    previewTimer = setTimeout(runPreview, Math.max(16, lastBuild + interval - performance.now()));
  }
  function runPreview() { previewTimer = 0; buildPreview(); lastBuild = performance.now(); }
  function buildPreview() {
    if (!preview.visible) { state.pending = true; return; }
    state.pending = false;
    const source = state.compare && state.reference ? state.reference : state.work;
    let def;
    try { def = validateTreeModel(source); } catch { frozen.classList.add('shown'); return; }
    frozen.classList.remove('shown');
    try {
      preview.build(buildTreeModel(def, { seed: def.seed ?? 0, custom: true }), state.decorated);
      if (state.fit) { state.fit = false; preview.fit(); }
    } catch (error) { setStatus(`Aperçu impossible : ${error.message}`, 'error'); console.error(error); }
  }

  // ——— État ———
  const isDirty = () => !!state.work && (state.draft || snapshot(state.work) !== state.saved);
  const allIds = () => new Set([...state.list.map(item => item.id), ...state.drafts.keys()]);
  const entries = () => [...state.list, ...[...state.drafts.values()].map(def => ({ ...def, draft: true }))];
  const nameOf = item => item?.name?.fr || item?.id || '';

  let statusTimer = 0;
  function setStatus(text, tone = 'info') {
    status.textContent = text; status.dataset.tone = tone;
    clearTimeout(statusTimer);
    if (tone === 'success') statusTimer = setTimeout(() => { status.dataset.tone = 'info'; }, 4000);
  }

  function validate() {
    try { validateTreeModel(state.work); state.errors = {}; }
    catch (error) { state.errors = groupErrors(error.errors ?? [error.message]); }
  }
  // Messages du validateur (clés du fichier JSON) → libellés de l'inspecteur.
  const humanize = message => message.replace(/^(l’)?(name\.fr|name\.en|[a-zA-Z]+)\b/, (all, article, key) => {
    const label = key === 'name.fr' ? t('Nom (français)') : key === 'name.en' ? t('Nom (anglais)') : TREE_PARAM_INFO[key]?.label;
    return label ? `« ${label} »` : all;
  });
  function showErrors() {
    inspector.querySelectorAll('[data-error-for]').forEach(node => {
      const messages = state.errors[node.dataset.errorFor]?.map(humanize);
      node.textContent = messages ? messages.join(' ') : '';
      node.closest('.te-field')?.classList.toggle('invalid', !!messages);
    });
    profileError.textContent = state.errors.profile?.map(humanize).join(' ') ?? '';
    generalError.textContent = [...(state.errors.general ?? []), ...(state.errors.id ?? [])].map(humanize).join(' ');
  }

  let wasDirty = false;
  function refreshChrome() {
    const dirty = isDirty(), entry = state.entry, work = state.work;
    element.classList.toggle('is-dirty', dirty);
    title.textContent = work ? nameOf(work) : t('Aucun modèle');
    idLabel.textContent = work ? `content/trees/${work.id}.json` : '';
    badges.replaceChildren(...badgeList(state.draft ? { draft: true } : entry));
    revert.disabled = !dirty || state.busy;
    saveButton.disabled = !work || !dirty || state.busy || Object.keys(state.errors).length > 0;
    saveButton.classList.toggle('dirty', dirty);
    const custom = !!entry?.custom, builtin = !!entry?.builtin;
    actions.duplicate.disabled = !work || state.busy;
    actions.rename.disabled = !work || state.busy;
    actions.remove.hidden = builtin && !state.draft;
    actions.remove.disabled = state.busy || !(state.draft || (custom && !builtin) || entry?.error);
    actions.restore.hidden = !builtin || state.draft;
    actions.restore.disabled = state.busy || !(builtin && custom);
    actions.create.disabled = state.busy;
    undoButton.disabled = !state.history.canUndo || state.busy;
    redoButton.disabled = !state.history.canRedo || state.busy;
    varyButton.disabled = !work || state.busy;
    compareButton.disabled = !work || !state.reference;
    compareButton.setAttribute('aria-pressed', String(state.compare));
    compareTag.classList.toggle('shown', state.compare);
    compareTag.textContent = state.draft ? t('AVANT : modèle de départ') : t('AVANT : version enregistrée');
    modeBare.setAttribute('aria-pressed', String(!state.decorated));
    modeDecorated.setAttribute('aria-pressed', String(state.decorated));
    list.querySelectorAll('.te-row').forEach(row => {
      const current = row.dataset.id === state.id;
      row.setAttribute('aria-selected', String(current));
      row.classList.toggle('dirty', current && dirty);
    });
    if (dirty !== wasDirty) { wasDirty = dirty; emit('dirty', { dirty, id: state.id }); }
  }

  function badgeList(item) {
    if (!item) return [];
    const badge = (text, tone) => el('span', { className: `te-badge ${tone}`, textContent: text });
    if (item.draft) return [badge('brouillon', 'warn')];
    if (item.error) return [badge('erreur', 'danger')];
    if (item.builtin) return item.custom ? [badge(t('intégré'), 'cool'), badge(t('remplacé'), 'gold')] : [badge(t('intégré'), 'cool')];
    return [badge(t('personnalisé'), 'gold')];
  }

  function renderList() {
    const query = slugify(state.query);
    const items = entries().filter(item => !query || slugify(`${item.id} ${nameOf(item)} ${item.name?.en ?? ''}`).includes(query));
    count.textContent = `${items.length} / ${entries().length}`;
    list.replaceChildren(...items.map(item => {
      const swatch = el('span', { className: 'te-swatch' });
      swatch.style.background = item.error ? 'transparent' : hexFromTint(item.tint);
      const row = el('li', { className: 'te-row', role: 'option', tabIndex: -1 },
        swatch,
        el('span', { className: 'te-row-text' }, el('span', { className: 'te-row-name', textContent: nameOf(item) }), el('code', { textContent: item.id })),
        el('span', { className: 'te-row-badges' }, ...badgeList(item)));
      row.dataset.id = item.id;
      row.addEventListener('click', () => select(item.id));
      return row;
    }));
    if (!items.length) list.append(el('li', { className: 'te-empty', textContent: t('Aucun modèle ne correspond.') }));
    refreshChrome();
  }

  // ——— Inspecteur ———
  function wrapField(key, control, { help = TREE_PARAM_INFO[key]?.description, errorKey: errKey = key } = {}) {
    const node = el('div', { className: 'te-field' }, control,
      help ? el('p', { className: 'te-help', textContent: t(help) }) : null,
      el('p', { className: 'te-error', role: 'alert' }));
    node.lastChild.dataset.errorFor = errKey;
    node.dataset.key = key;
    return node;
  }
  const labelled = (text, control, extra = '') => el('label', { className: `ed-field ${extra}` }, el('span', { className: 'ed-field-label', textContent: text }), control);
  // Valeur de référence d'un paramètre (version enregistrée, ou modèle de départ d'un brouillon) : cible du bouton de retour.
  const referenceOf = (key, fallback) => state.reference?.[key] ?? TREE_NUMBERS[key]?.default ?? fallback;
  const resetTitle = t('Revenir à la valeur de référence');
  function selectField(key, values, labels) {
    const control = field(key, { type: 'enum', values: Object.fromEntries(values.map(v => [v, t(labels[v] ?? v)])) }, state.work[key], {
      label: TREE_PARAM_INFO[key].label, defaultValue: referenceOf(key), resetTitle: `${resetTitle} (${t(labels[referenceOf(key)] ?? referenceOf(key))})`,
      onInput: v => update(work => { work[key] = v; }, { key })
    });
    return wrapField(key, control);
  }
  function numberField(key) {
    const rule = TREE_NUMBERS[key];
    const value = state.work[key] ?? rule.default;
    const reference = referenceOf(key, rule.default);
    const control = field(key, { ...rule, step: rule.step ?? 1 }, value, {
      label: TREE_PARAM_INFO[key].label, unit: UNITS[key], defaultValue: reference, resetTitle: `${resetTitle} (${reference})`,
      onInput: v => update(work => { work[key] = rule.integer ? Math.round(v) : round(v, 3); }, { key })
    });
    if (!rule.required) control.title = `Valeur neutre : ${rule.default}`;
    return wrapField(key, control);
  }
  function switchField(key, fallback) {
    const reference = referenceOf(key, fallback);
    return wrapField(key, field(key, { type: 'bool' }, state.work[key] ?? fallback, {
      label: TREE_PARAM_INFO[key].label, defaultValue: reference, resetTitle: `${resetTitle} (${reference ? 'oui' : 'non'})`,
      onInput: v => update(work => { work[key] = v; }, { key })
    }));
  }
  const section = (text, ...children) => el('section', { className: 'te-section' }, el('h3', { textContent: text }), ...children);

  function renderInspector() {
    const work = state.work;
    if (!work) { inspector.replaceChildren(el('p', { className: 'te-help', textContent: t('Choisissez un modèle dans la liste.') })); return; }
    const nameFr = el('input', { type: 'text', value: work.name?.fr ?? '', maxLength: 80 });
    nameFr.addEventListener('input', () => update(w => { w.name = { ...w.name, fr: nameFr.value }; }, { list: true, key: 'name' }));
    const nameEn = el('input', { type: 'text', value: work.name?.en ?? '', maxLength: 80, placeholder: 'Facultatif' });
    nameEn.addEventListener('input', () => update(w => {
      w.name = { fr: w.name?.fr ?? '' };
      if (nameEn.value.trim()) w.name.en = nameEn.value;
    }, { key: 'name-en' }));
    const renameLink = el('button', { type: 'button', className: 'ed-tool te-small', textContent: t('Renommer…') });
    renameLink.addEventListener('click', rename);
    const idRow = el('div', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: TREE_PARAM_INFO.id.label }),
      el('span', { className: 'te-id-row' }, el('code', { textContent: work.id }), renameLink));

    const tint = field('tint', { type: 'color' }, hexFromTint(work.tint), {
      label: TREE_PARAM_INFO.tint.label, defaultValue: hexFromTint(state.reference?.tint), resetTitle,
      onInput: hex => update(w => { w.tint = tintFromHex(hex); }, { list: true, key: 'tint' })
    });
    const seed = el('input', { type: 'number', min: 0, max: 1e6, step: 1, value: work.seed ?? '', placeholder: 'auto' });
    seed.addEventListener('change', () => {
      const n = Math.round(Number(seed.value));
      update(w => { if (seed.value === '' || !Number.isFinite(n)) delete w.seed; else w.seed = Math.min(1e6, Math.max(0, n)); }, { key: 'seed' });
      seed.value = state.work.seed ?? '';
    });
    const dice = el('button', { type: 'button', className: 'ed-tool', textContent: t('Aléatoire'), title: t('Tirer une nouvelle graine') });
    dice.addEventListener('click', () => { const n = Math.floor(Math.random() * 1e6); seed.value = n; update(w => { w.seed = n; }, { key: 'dice' }); });
    const seedRow = el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: TREE_PARAM_INFO.seed.label }),
      el('span', { className: 'te-seed-row' }, seed, dice));

    inspector.replaceChildren(
      section(t('Identité'),
        wrapField('name', labelled(t('Nom (français)'), nameFr), { help: TREE_PARAM_INFO.name.description }),
        wrapField('name-en', labelled(t('Nom (anglais)'), nameEn), { help: null, errorKey: 'name-en' }),
        wrapField('id', idRow)),
      section('Port',
        selectField('species', TREE_SPECIES, SPECIES_LABELS),
        selectField('base', TREE_BASES, BASE_LABELS),
        ...['tiers', 'droop', 'shoot', 'irregularity'].map(numberField)),
      section('Volume', ...['crownWidth', 'branchDensity', 'needleLength', 'trunkHeight'].map(numberField)),
      section('Aspect', wrapField('tint', tint), switchField('frosted', false), switchField('outdoor', true), wrapField('seed', seedRow)));
    decorPanel.render();
    showErrors();
  }

  // Applique une modification au brouillon de travail ; l'aperçu suit après un court délai.
  // Historique : une entrée par geste ; les modifications successives d'une même clé (curseur glissé,
  // frappe dans un champ) sont regroupées tant qu'elles se suivent de près.
  const remember = key => state.history.record(JSON.stringify(state.work), key);
  const historyKey = () => (state.work && state.id ? `sapin.${state.id}` : null);
  keepOnExit(() => (historyKey() ? [[historyKey(), state.history, JSON.stringify(state.work)]] : []));
  function travel(step, label) {
    if (!state.work || !state.history[step === 'undo' ? 'canUndo' : 'canRedo']) return;
    state.work = JSON.parse(state.history[step](JSON.stringify(state.work)));
    if (state.draft) state.drafts.set(state.id, clone(state.work));
    validate(); renderInspector(); renderList(); silhouette.draw(); schedulePreview(true);
    setStatus(label);
  }
  const undo = () => travel('undo', state.history.canUndo ? t('Modification annulée (Ctrl+Maj+Z pour rétablir).') : '');
  const redo = () => travel('redo', t('Modification rétablie.'));

  function update(mutate, { list: relist = false, key = null } = {}) {
    if (!state.work) return;
    remember(key);
    if (state.compare) { state.compare = false; }
    mutate(state.work);
    if (state.draft) state.drafts.set(state.id, clone(state.work));
    validate(); showErrors();
    silhouette.draw();
    if (relist) renderList(); else refreshChrome();
    schedulePreview();
  }

  function load(item, { draft = false } = {}) {
    if (historyKey()) writeHistory(historyKey(), state.history, JSON.stringify(state.work));
    state.id = item?.id ?? null;
    state.entry = item && !draft ? state.list.find(entry => entry.id === item.id) ?? null : null;
    state.draft = draft;
    state.work = item && !item.error ? normalize(item) : null;
    state.saved = state.work && !draft ? snapshot(state.work) : null;
    if (state.work && !state.work.name) state.work.name = { fr: item.id };
    state.reference = state.work ? clone(state.work) : null;
    state.history = historyKey() ? historyFor(historyKey(), JSON.stringify(state.work)) : new History(200); state.compare = false; state.fit = true;
    silhouette.reset(); decorPanel.reset();
    if (state.work) validate(); else state.errors = {};
    if (item?.error) {
      inspector.replaceChildren(el('div', { className: 'te-broken' },
        el('p', { textContent: `content/trees/${item.id}.json est invalide et ignoré par l’application :` }),
        el('pre', { textContent: [item.error, ...(item.details ?? [])].join('\n') }),
        el('p', { className: 'te-help', textContent: t('Corrigez le fichier à la main ou supprimez-le.') })));
      generalError.textContent = '';
    } else renderInspector();
    renderList(); silhouette.draw(); schedulePreview(true);
    list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }

  async function confirmDiscard() {
    if (!isDirty() || state.draft) return true;
    return !!(await ask({ title: t('Modifications non enregistrées'), text: `Abandonner les modifications de « ${nameOf(state.work)} » ?`,
      confirm: 'Abandonner', danger: true }));
  }

  async function select(id, { force = false } = {}) {
    if (id === state.id && !force) return;
    if (!force && !(await confirmDiscard())) return;
    const draft = state.drafts.get(id);
    if (draft) load(draft, { draft: true });
    else load(state.list.find(item => item.id === id) ?? state.list[0]);
  }

  async function refresh(selectId = state.id) {
    try { state.list = await io.listTrees(); }
    catch (error) { setStatus(`Impossible de lire les modèles : ${error.message}`, 'error'); return; }
    if (selectId && (state.drafts.has(selectId) || state.list.some(item => item.id === selectId))) {
      if (selectId === state.id && state.work && isDirty()) { state.entry = state.list.find(e => e.id === selectId) ?? null; renderList(); }
      else await select(selectId, { force: true });
    } else await select(state.list[0]?.id, { force: true });
  }

  // ——— Enregistrement ———
  async function save() {
    if (!state.work || state.busy) return false;
    validate(); showErrors();
    if (Object.keys(state.errors).length) { setStatus(t('Corrigez les paramètres signalés avant d’enregistrer.'), 'error'); return false; }
    const payload = normalize(state.work), wasDraft = state.draft;
    state.busy = true; refreshChrome(); setStatus('Enregistrement…');
    try {
      const result = await (wasDraft ? io.createTree(payload) : io.saveTree(payload));
      state.drafts.delete(payload.id);
      state.list = await io.listTrees();
      load(state.list.find(item => item.id === payload.id) ?? result);
      setStatus(`« ${nameOf(payload)} » enregistré dans content/trees/${payload.id}.json.`, 'success');
      emit(wasDraft ? 'create' : 'save', { id: payload.id, model: result });
      return true;
    } catch (error) {
      if (error.details?.length) { state.errors = groupErrors(error.details); showErrors(); }
      setStatus(error.status === 409 ? `Un modèle « ${payload.id} » existe déjà : renommez ce brouillon.` : `Échec de l’enregistrement : ${error.message}`, 'error');
      return false;
    } finally { state.busy = false; refreshChrome(); }
  }

  function revertChanges() {
    if (!state.work) return;
    if (state.draft) { setStatus(t('Brouillon : utilisez « Supprimer » pour l’abandonner.')); return; }
    load(state.list.find(item => item.id === state.id));
    setStatus(t('Modifications annulées.'));
  }

  // « Varier » : petits écarts aléatoires mais plausibles (une seule entrée d'historique).
  function vary() {
    if (!state.work) return;
    const jitter = (value, rule, amount) => {
      const span = rule.max - rule.min, v = value + (Math.random() * 2 - 1) * span * amount;
      const bounded = Math.min(rule.max, Math.max(rule.min, v));
      return rule.integer ? Math.round(bounded) : round(Math.round(bounded / (rule.step ?? .01)) * (rule.step ?? .01), 3);
    };
    update(work => {
      for (const [key, rule] of Object.entries(TREE_NUMBERS)) {
        const amount = { tiers: .08, trunkHeight: .04, irregularity: .1 }[key] ?? .07;
        const next = jitter(work[key] ?? rule.default, rule, amount);
        if (!rule.required && next === rule.default) delete work[key]; else work[key] = next;
      }
      work.seed = Math.floor(Math.random() * 1e6);
      const tint = work.tint ?? DEFAULT_TINT, shift = (Math.random() * 2 - 1) * .04;
      work.tint = tint.map((c, i) => round(Math.min(1, Math.max(i === 1 ? .02 : 0, c * (1 + (Math.random() * 2 - 1) * .08) + (i === 2 ? shift : 0))), 3));
      // Silhouette : ondulation douce (basse fréquence), pied et pointe préservés.
      const phase = Math.random() * Math.PI * 2, wave = .06 + Math.random() * .05, scale = 1 + (Math.random() * 2 - 1) * .06;
      const n = work.profile.length;
      work.profile = work.profile.map((r, i) => {
        if (i === 0 || i === n - 1) return r;
        const t = i / (n - 1);
        return round(Math.min(1, Math.max(.002, r * scale * (1 + wave * Math.sin(phase + t * Math.PI * 2.2)))));
      });
    }, { list: true, key: 'vary' });
    state.history.group = null;
    renderInspector();
    setStatus('Variante générée : Ctrl+Z pour revenir, « Varier » pour une autre.');
  }

  // ——— Boîte de dialogue maison ———
  function ask({ title: heading, text, fields = [], confirm = 'Valider', danger = false, check }) {
    const inputs = fields.map(spec => {
      const input = spec.options
        ? el('select', { name: spec.name }, ...spec.options.map(([value, label]) => el('option', { value, textContent: label, selected: value === spec.value })))
        : el('input', { type: 'text', name: spec.name, value: spec.value ?? '', placeholder: spec.placeholder ?? '', disabled: !!spec.disabled, maxLength: spec.max ?? 80 });
      return { spec, input, wrap: el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: spec.label }), input,
        spec.help ? el('small', { className: 'te-help', textContent: spec.help }) : null) };
    });
    const message = el('p', { className: 'te-error te-dialog-error', role: 'alert' });
    const cancel = el('button', { type: 'button', className: 'ed-button secondary', textContent: 'Annuler' });
    const ok = el('button', { type: 'submit', className: `ed-button ${danger ? 'danger' : 'primary'}`, textContent: confirm });
    const form = el('form', { method: 'dialog' }, el('h2', { textContent: heading }), text ? el('p', { textContent: text }) : null,
      ...inputs.map(item => item.wrap), message, el('div', { className: 'ed-dialog-actions' }, cancel, ok));
    const values = () => Object.fromEntries(inputs.map(({ spec, input }) => [spec.name, input.value]));
    inputs.forEach(({ spec, input }) => input.addEventListener('input', () => {
      spec.onInput?.(input.value, Object.fromEntries(inputs.map(item => [item.spec.name, item.input])));
      message.textContent = '';
    }));
    dialog.replaceChildren(form);
    return new Promise(resolve => {
      let result = null;
      form.addEventListener('submit', event => {
        const problem = check?.(values());
        if (problem) { event.preventDefault(); message.textContent = problem; return; }
        result = fields.length ? values() : true;
      });
      cancel.addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', () => resolve(result), { once: true });
      dialog.showModal();
      (inputs.find(item => !item.input.disabled)?.input ?? ok).focus();
    });
  }

  // Champs nom/id liés : l'id suit le nom tant qu'on ne l'a pas saisi soi-même.
  function identityFields({ fr, en = '', id, lockId = false }) {
    let manual = lockId;
    return [
      { name: 'fr', label: t('Nom (français)'), value: fr, onInput: (value, inputs) => { if (!manual) inputs.id.value = slugify(value); } },
      { name: 'en', label: t('Nom (anglais, facultatif)'), value: en },
      { name: 'id', label: t('Identifiant (nom du fichier)'), value: id, max: TREE_ID_MAX, disabled: lockId,
        help: lockId ? t('Modèle intégré : son identifiant ne change pas.') : t('Minuscules, chiffres et tirets ; proposé à partir du nom.'),
        onInput: () => { manual = true; } }
    ];
  }
  const checkIdentity = (taken, currentId) => ({ fr, id }) => {
    if (!fr.trim()) return t('Le nom français est obligatoire.');
    if (!validId(id)) return `Identifiant invalide : minuscules, chiffres et tirets, ${TREE_ID_MAX} caractères au plus.`;
    if (id !== currentId && taken.has(id)) return `L’identifiant « ${id} » est déjà utilisé.`;
    return null;
  };
  const named = ({ fr, en }) => (en.trim() ? { fr: fr.trim(), en: en.trim() } : { fr: fr.trim() });

  function addDraft(def, message) {
    state.drafts.set(def.id, def);
    load(def, { draft: true });
    setStatus(message);
  }

  async function createModel() {
    const sources = entries().filter(item => !item.error);
    const answer = await ask({
      title: t('Nouveau modèle de sapin'), confirm: t('Créer'),
      text: 'Le nouveau modèle reprend tous les paramètres du modèle de départ.',
      fields: [{ name: 'source', label: t('À partir de'), value: state.work ? state.id : sources[0]?.id,
        options: sources.map(item => [item.id, `${nameOf(item)}${item.builtin ? t(' (intégré)') : ''}`]) },
      ...identityFields({ fr: '', id: '' })],
      check: checkIdentity(allIds())
    });
    if (!answer || !(await confirmDiscard())) return;
    const source = answer.source === state.id && state.work ? state.work : sources.find(item => item.id === answer.source);
    addDraft({ ...normalize(source), id: answer.id, name: named(answer) }, `Brouillon « ${answer.fr.trim()} » créé : enregistrez-le pour l’écrire dans content/trees.`);
  }

  async function duplicate() {
    if (!state.work) return;
    const fr = `${nameOf(state.work)} (copie)`.slice(0, 80);
    const def = { ...clone(state.work), id: uniqueSlug(`${state.work.id}-copie`, allIds()), name: { fr } };
    if (state.work.name?.en) def.name.en = `${state.work.name.en} (copy)`.slice(0, 80);
    if (!(await confirmDiscard())) return;
    addDraft(def, `Copie créée (« ${def.id} ») : enregistrez-la pour la conserver.`);
  }

  async function rename() {
    if (!state.work) return;
    const builtin = !!state.entry?.builtin, savedCustom = !state.draft && !builtin;
    const answer = await ask({
      title: t('Renommer le modèle'), confirm: t('Renommer'),
      text: savedCustom ? 'Changer l’identifiant renomme aussi le fichier (enregistré immédiatement, modifications comprises).' : null,
      fields: identityFields({ fr: state.work.name?.fr ?? '', en: state.work.name?.en ?? '', id: state.work.id, lockId: builtin }),
      check: checkIdentity(allIds(), state.work.id)
    });
    if (!answer) return;
    const oldId = state.work.id, newId = builtin ? oldId : answer.id;
    if (state.draft) {
      state.drafts.delete(oldId);
      addDraft({ ...state.work, id: newId, name: named(answer) }, t('Brouillon renommé.'));
      return;
    }
    if (newId === oldId) { update(w => { w.name = named(answer); }, { list: true }); renderInspector(); setStatus(t('Nom modifié : pensez à enregistrer.')); return; }
    const payload = normalize({ ...state.work, id: newId, name: named(answer) });
    try { validateTreeModel(payload); } catch (error) { setStatus(`Renommage impossible : ${error.errors?.[0] ?? error.message}`, 'error'); return; }
    state.busy = true; refreshChrome();
    try {
      await io.createTree(payload);
      await io.deleteTree(oldId);
      state.list = await io.listTrees();
      load(state.list.find(item => item.id === newId));
      setStatus(`Modèle renommé en « ${newId} ».`, 'success');
      emit('rename', { id: newId, previous: oldId });
    } catch (error) { setStatus(`Échec du renommage : ${error.message}`, 'error'); }
    finally { state.busy = false; refreshChrome(); }
  }

  async function removeModel() {
    const id = state.id;
    if (!id) return;
    if (state.draft) {
      state.drafts.delete(id);
      await select(state.list[0]?.id, { force: true });
      setStatus(t('Brouillon abandonné.'));
      return;
    }
    const ok = await ask({ title: t('Supprimer le modèle'), text: `Supprimer définitivement content/trees/${id}.json ? Les scènes qui l’utilisent reprendront le modèle par défaut.`,
      confirm: t('Supprimer'), danger: true });
    if (ok) await deleteFile(id, 'delete', `« ${id} » supprimé.`);
  }
  async function restoreOriginal() {
    const id = state.id;
    const ok = await ask({ title: t('Rétablir le modèle intégré'), text: `Supprimer le remplacement de « ${nameOf(state.entry)} » et revenir aux paramètres d’origine ?`,
      confirm: t('Rétablir'), danger: true });
    if (ok) await deleteFile(id, 'restore', `« ${id} » rétabli dans sa version d’origine.`, id);
  }
  async function deleteFile(id, type, message, next) {
    state.busy = true; refreshChrome();
    try {
      await io.deleteTree(id);
      state.list = await io.listTrees();
      await select(next ?? state.list[0]?.id, { force: true });
      setStatus(message, 'success');
      emit(type, { id });
    } catch (error) { setStatus(`Échec : ${error.message}`, 'error'); }
    finally { state.busy = false; refreshChrome(); }
  }

  // ——— Liaisons ———
  search.addEventListener('input', () => { state.query = search.value; renderList(); });
  list.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const rows = [...list.querySelectorAll('.te-row')], index = rows.findIndex(row => row.dataset.id === state.id);
    const next = rows[Math.min(rows.length - 1, Math.max(0, index + (event.key === 'ArrowDown' ? 1 : -1)))];
    if (next) { event.preventDefault(); select(next.dataset.id).then(() => next.focus()); }
  });
  actions.create.addEventListener('click', createModel);
  actions.duplicate.addEventListener('click', duplicate);
  actions.rename.addEventListener('click', rename);
  actions.remove.addEventListener('click', removeModel);
  actions.restore.addEventListener('click', restoreOriginal);
  saveButton.addEventListener('click', save);
  revert.addEventListener('click', revertChanges);
  modeBare.addEventListener('click', () => { state.decorated = false; refreshChrome(); schedulePreview(true); });
  modeDecorated.addEventListener('click', () => { state.decorated = true; refreshChrome(); schedulePreview(true); });
  recenter.addEventListener('click', () => preview.fit());
  stage.addEventListener('dblclick', event => { if (event.target.tagName === 'CANVAS') preview.fit(); });
  compareButton.addEventListener('click', () => { state.compare = !state.compare; refreshChrome(); schedulePreview(true); });
  undoButton.addEventListener('click', undo);
  redoButton.addEventListener('click', redo);
  varyButton.addEventListener('click', vary);
  // Ctrl+Z / Ctrl+Maj+Z (ou Ctrl+Y) propres à l'atelier, actifs quand il est affiché ; les champs
  // texte gardent leur propre annulation.
  const onKey = event => {
    if (!state.active || !element.isConnected || dialog.open || [...document.querySelectorAll('dialog[open]')].some(node => !node.contains(element))) return;
    const mod = event.ctrlKey || event.metaKey, key = event.key.toLowerCase();
    if (!mod && (key === 'delete' || key === 'backspace') && state.tab === 'decor' && decorPanel.tool.selected >= 0
      && !/^(INPUT|TEXTAREA|SELECT|CANVAS)$/.test(document.activeElement?.tagName === 'CANVAS' ? '' : document.activeElement?.tagName)) {
      event.preventDefault(); event.stopPropagation(); decorPanel.remove();
      return;
    }
    if (!mod || (key !== 'z' && key !== 'y')) return;
    const target = document.activeElement;
    if (target?.tagName === 'TEXTAREA' || (target?.tagName === 'INPUT' && /^(text|search)$/.test(target.type))) return;
    event.preventDefault(); event.stopPropagation();
    if (key === 'y' || event.shiftKey) redo(); else undo();
  };
  window.addEventListener('keydown', onKey, true);
  // Un onglet masqué ne reconstruit pas l'aperçu : il le fait quand il redevient visible.
  const visibility = new ResizeObserver(() => { if (state.pending && preview.visible) schedulePreview(true); });
  visibility.observe(stage);

  load(null);
  setStatus(t('Chargement des modèles…'));
  const ready = refresh().then(() => setStatus(`${state.list.length} modèles chargés.`));

  return {
    element, ready, refresh, select, save,
    revert: revertChanges,
    get dirty() { return isDirty() || state.drafts.size > 0; },
    get current() { return state.work ? clone(state.work) : null; },
    // À appeler quand l'onglet devient visible (ou masqué) : relance l'aperçu en attente.
    setActive(active) { state.active = !!active; if (active) { silhouette.draw(); if (state.pending) schedulePreview(true); preview.requestRender(); } },
    undo, redo,
    destroy() {
      clearTimeout(previewTimer); clearTimeout(statusTimer); visibility.disconnect();
      window.removeEventListener('keydown', onKey, true);
      silhouette.dispose(); preview.dispose(); element.remove();
    }
  };
}
