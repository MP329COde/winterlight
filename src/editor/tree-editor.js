// Atelier des modèles de sapins (content/trees/<id>.json) : liste, inspecteur, silhouette, aperçu 3D.
// createTreeEditor(container, { api, onChange }) → { element, refresh, select, save, revert, setActive, dirty, destroy }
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
import { el, field } from './fields.js';
import './tree-editor.css';

const SPECIES_LABELS = { fir: 'Sapin', spruce: 'Épicéa', cedar: 'Cèdre', pine: 'Pin' };
const BASE_LABELS = { wood: 'Rondin', pot: 'Pot', stand: 'Pied métallique', basket: 'Panier' };
const KEY_ORDER = ['id', 'name', 'species', 'base', 'tiers', 'droop', 'shoot', 'irregularity', 'seed', 'frosted', 'outdoor',
  'tint', 'branchDensity', 'needleLength', 'crownWidth', 'trunkHeight', 'profile'];
const PREVIEW_DELAY = 150;
const TREE_HEIGHT = 2.4;
const PREVIEW_ID = '__atelier-apercu__';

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
function resample(profile, count) {
  const last = profile.length - 1;
  return Array.from({ length: count }, (_, i) => {
    const x = i / (count - 1) * last, k = Math.floor(x), f = x - k;
    return round(profile[k] * (1 - f) + profile[Math.min(k + 1, last)] * f);
  });
}

const hexFromTint = tint => `#${(tint ?? DEFAULT_TINT).map(c => Math.round(Math.min(1, Math.max(0, c)) * 255).toString(16).padStart(2, '0')).join('')}`;
const tintFromHex = hex => {
  const value = [1, 3, 5].map(i => round(parseInt(hex.slice(i, i + 2), 16) / 255, 3));
  value[1] = Math.max(value[1], .004);
  return value;
};

// ——— Aperçu 3D ———
function createPreview(host, { onBuilt }) {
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
  controls.target.set(0, TREE_HEIGHT * .46, 0);
  controls.enableDamping = true; controls.dampingFactor = .12;
  controls.minDistance = 1.5; controls.maxDistance = 12; controls.maxPolarAngle = Math.PI * .52;
  controls.update();

  const textures = new TextureLibrary('medium', { onLoad: () => requestRender() });
  const bareMaterials = new Map();
  let current = null, frame = 0, width = 0, height = 0;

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

  function build(model, decorated) {
    const start = performance.now();
    disposeCurrent();
    if (decorated) {
      // createDecoratedTree lit son modèle dans TREE_MODELS : on y inscrit l'aperçu le temps de la construction.
      TREE_MODELS.push({ ...model, id: PREVIEW_ID, interior: true });
      let tree;
      try { tree = createDecoratedTree({ textures, quality: 'medium', modelName: PREVIEW_ID, height: TREE_HEIGHT, bulbs: 120 }); }
      finally { TREE_MODELS.splice(TREE_MODELS.findIndex(item => item.id === PREVIEW_ID), 1); }
      tree.animate(1.3, 'steady', 1);
      current = { kind: 'decorated', object: tree.root };
    } else {
      const mesh = new THREE.InstancedMesh(createConiferGeometry(model, 'medium'), materialsFor(model.species, model.frosted), 1);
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
    build, requestRender,
    get visible() { return width > 0 && height > 0 && host.isConnected; },
    resetView() {
      camera.position.set(2.6, TREE_HEIGHT * .62, TREE_HEIGHT * 2.3);
      controls.target.set(0, TREE_HEIGHT * .46, 0); controls.update(); requestRender();
    },
    dispose() {
      cancelAnimationFrame(frame); resize.disconnect(); controls.dispose(); disposeCurrent();
      bareMaterials.forEach(list => list.forEach(material => material.dispose()));
      ground.geometry.dispose(); ground.material.dispose(); scene.environment.dispose(); pmrem.dispose();
      textures.dispose(); renderer.dispose(); canvas.remove();
    }
  };
}

// ——— Éditeur de silhouette : profil vertical (pied en bas), points déplaçables horizontalement ———
function createSilhouette({ getProfile, getEffective, onInput, onCommit }) {
  const canvas = el('canvas', { className: 'te-silhouette-canvas', tabIndex: 0,
    title: 'Glisser un point pour changer le rayon · Flèches : choisir un point et l’ajuster (Maj : ×5)' });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Silhouette du sapin : rayon de la couronne du pied à la pointe');
  const smooth = el('input', { type: 'checkbox', checked: true });
  const count = el('output', { className: 'te-count' });
  const remove = el('button', { type: 'button', className: 'ed-tool', textContent: '−', title: 'Retirer un point (rééchantillonne la silhouette)' });
  const add = el('button', { type: 'button', className: 'ed-tool', textContent: '+', title: 'Ajouter un point (rééchantillonne la silhouette)' });
  const presets = Object.entries(PRESETS).map(([name, { label }]) => {
    const button = el('button', { type: 'button', className: 'ed-tool te-preset', textContent: label, title: `Silhouette prédéfinie : ${label.toLowerCase()}` });
    button.addEventListener('click', () => { const p = presetProfile(name, getProfile().length); onInput(p); onCommit(p); });
    return button;
  });
  const element = el('div', { className: 'te-silhouette' },
    el('div', { className: 'te-silhouette-frame' }, canvas),
    el('div', { className: 'te-silhouette-tools' },
      el('label', { className: 'te-inline-switch', title: 'Déplacer aussi les points voisins, en douceur' }, smooth, el('span', { textContent: 'Lissage' })),
      el('span', { className: 'te-stepper' }, remove, count, add)),
    el('div', { className: 'te-presets' }, ...presets));

  let drag = null, hover = -1, focus = -1, range = .45, layout = null;
  const css = name => getComputedStyle(canvas).getPropertyValue(name).trim() || '#888';

  function measure() {
    const w = canvas.clientWidth, h = canvas.clientHeight, pad = 14;
    const unit = h - pad * 2 - 14, xUnit = (w / 2 - pad) / range;
    return { w, h, pad, unit, xUnit, cx: w / 2, base: h - pad - 10 };
  }
  const pointAt = (L, i, n, r) => [L.cx + r * L.xUnit, L.base - (i / (n - 1)) * L.unit];

  function draw() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const profile = getProfile(), effective = getEffective(), n = profile.length;
    if (!drag) range = Math.max(.45, Math.max(...profile) * 1.12, Math.max(...(effective ?? [0])) * 1.05);
    const L = layout = measure();
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const muted = css('--border-subtle'), accent = css('--accent-primary'), cool = css('--accent-cool'), text = css('--text-muted');
    // Repères : quarts de hauteur et axe.
    ctx.lineWidth = 1; ctx.strokeStyle = muted; ctx.fillStyle = text; ctx.font = '10px ' + css('--font-sans');
    for (const t of [0, .25, .5, .75, 1]) {
      const y = Math.round(L.base - t * L.unit) + .5;
      ctx.beginPath(); ctx.moveTo(L.pad, y); ctx.lineTo(w - L.pad, y); ctx.stroke();
    }
    ctx.fillText('pointe', L.pad, L.base - L.unit - 4);
    ctx.fillText('pied', L.pad, L.base + 11);
    ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(L.cx + .5, L.base); ctx.lineTo(L.cx + .5, L.base - L.unit); ctx.stroke(); ctx.setLineDash([]);
    // Couronne rendue (flèche complétée, largeur appliquée), en symétrie.
    if (effective) {
      const m = effective.length;
      ctx.beginPath();
      effective.forEach((r, i) => { const [x, y] = pointAt(L, i, m, r); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      for (let i = m - 1; i >= 0; i--) { const [x, y] = pointAt(L, i, m, -effective[i]); ctx.lineTo(x, y); }
      ctx.closePath();
      ctx.globalAlpha = .16; ctx.fillStyle = cool; ctx.fill(); ctx.globalAlpha = .5; ctx.strokeStyle = cool; ctx.stroke(); ctx.globalAlpha = 1;
    }
    // Profil brut : moitié gauche en reflet, moitié droite éditable.
    for (const side of [-1, 1]) {
      ctx.beginPath();
      profile.forEach((r, i) => { const [x, y] = pointAt(L, i, n, side * r); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.strokeStyle = accent; ctx.lineWidth = side > 0 ? 1.75 : 1; ctx.globalAlpha = side > 0 ? 1 : .35;
      if (side < 0) ctx.setLineDash([3, 3]);
      ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    profile.forEach((r, i) => {
      const [x, y] = pointAt(L, i, n, r), active = i === drag?.index || i === hover || i === focus;
      ctx.beginPath(); ctx.arc(x, y, active ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = active ? accent : css('--bg-window'); ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = accent; ctx.stroke();
    });
    if (focus >= 0 && document.activeElement === canvas) {
      ctx.fillStyle = css('--text-secondary');
      ctx.fillText(`point ${focus + 1} · rayon ${profile[focus].toFixed(3)}`, L.pad, L.pad);
    }
    count.value = `${n} points`;
    remove.disabled = n <= PROFILE_LENGTH.min; add.disabled = n >= PROFILE_LENGTH.max;
  }

  const local = event => { const box = canvas.getBoundingClientRect(); return [event.clientX - box.left, event.clientY - box.top]; };
  function nearest(x, y) {
    const profile = getProfile(), n = profile.length, L = layout ?? measure();
    let best = -1, distance = 14;
    profile.forEach((r, i) => {
      for (const side of [-1, 1]) {
        const [px, py] = pointAt(L, i, n, side * r), d = Math.hypot(px - x, py - y);
        if (d < distance) { distance = d; best = i; }
      }
    });
    return best;
  }
  function edit(index, radius, start) {
    const next = [...start], delta = radius - start[index];
    next[index] = radius;
    if (smooth.checked) for (let d = 1; d <= 3; d++) {
      const weight = Math.exp(-(d * d) / (2 * 1.1 * 1.1));
      for (const j of [index - d, index + d]) if (j >= 0 && j < next.length) next[j] = start[j] + delta * weight;
    }
    return next.map(r => round(Math.min(1, Math.max(0, r))));
  }
  const radiusAt = x => Math.min(1, Math.abs(x - layout.cx) / layout.xUnit);

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    const [x, y] = local(event), L = layout ?? measure(), profile = getProfile(), n = profile.length;
    let index = nearest(x, y);
    if (index < 0) {
      const t = (L.base - y) / L.unit;
      if (t < -.05 || t > 1.05) return;
      index = Math.round(Math.min(1, Math.max(0, t)) * (n - 1));
    }
    drag = { index, start: [...profile], pointer: event.pointerId };
    focus = index;
    canvas.setPointerCapture(event.pointerId);
    onInput(edit(index, radiusAt(x), drag.start));
    event.preventDefault();
  });
  canvas.addEventListener('pointermove', event => {
    const [x, y] = local(event);
    if (drag) { onInput(edit(drag.index, radiusAt(x), drag.start)); return; }
    const next = nearest(x, y);
    canvas.style.cursor = next >= 0 ? 'ew-resize' : 'crosshair';
    if (next !== hover) { hover = next; draw(); }
  });
  const end = () => { if (!drag) return; drag = null; onCommit(getProfile()); draw(); };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => { if (hover >= 0 && !drag) { hover = -1; draw(); } });
  canvas.addEventListener('focus', () => { if (focus < 0) focus = 0; draw(); });
  canvas.addEventListener('blur', draw);
  canvas.addEventListener('keydown', event => {
    const profile = getProfile(), n = profile.length;
    const step = event.shiftKey ? .05 : .01;
    if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      focus = Math.min(n - 1, Math.max(0, (focus < 0 ? 0 : focus) + (event.key === 'ArrowUp' ? 1 : -1))); draw();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      if (focus < 0) focus = 0;
      const next = edit(focus, Math.min(1, Math.max(0, profile[focus] + (event.key === 'ArrowRight' ? step : -step))), profile);
      onInput(next); onCommit(next);
    } else return;
    event.preventDefault();
  });
  add.addEventListener('click', () => { const p = resample(getProfile(), getProfile().length + 1); onInput(p); onCommit(p); });
  remove.addEventListener('click', () => { const p = resample(getProfile(), getProfile().length - 1); onInput(p); onCommit(p); });
  const resize = new ResizeObserver(draw);
  resize.observe(canvas);
  return { element, draw, dispose: () => resize.disconnect() };
}

// ——— Atelier ———
export function createTreeEditor(container, { api = {}, onChange } = {}) {
  const io = Object.fromEntries(Object.entries(fallbackApi).map(([name, fn]) => [name, typeof api[name] === 'function' ? api[name].bind(api) : fn]));
  const state = {
    list: [], drafts: new Map(), id: null, work: null, saved: null, draft: false, entry: null,
    errors: {}, query: '', decorated: false, busy: false, pending: false
  };
  // list : liste à jour du serveur (GET /__editor/trees), pour la mise à jour à chaud des scènes.
  const emit = (type, detail = {}) => onChange?.({ type, list: state.list, ...detail });

  // Colonne de gauche : liste et commandes.
  const search = el('input', { type: 'search', className: 'te-search', placeholder: 'Rechercher un modèle…', ariaLabel: 'Rechercher un modèle' });
  const count = el('small', { className: 'te-list-count' });
  const list = el('ul', { className: 'te-list', role: 'listbox', ariaLabel: 'Modèles de sapins' });
  const button = (text, title, kind = 'secondary') => el('button', { type: 'button', className: `ed-button ${kind}`, textContent: text, title });
  const actions = {
    create: button('Nouveau…', 'Créer un modèle à partir d’un modèle existant'),
    duplicate: button('Dupliquer', 'Copier le modèle affiché (modifications comprises)'),
    rename: button('Renommer…', 'Changer le nom et l’identifiant'),
    remove: button('Supprimer', 'Supprimer ce modèle personnalisé'),
    restore: button('Rétablir l’original', 'Supprimer le remplacement et revenir au modèle intégré')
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
  const revert = button('Annuler les changements', 'Revenir à la version enregistrée');
  const saveButton = button('Enregistrer', 'Enregistrer dans content/trees (Ctrl+S)', 'primary');
  const modeBare = el('button', { type: 'button', className: 'ed-tool', textContent: 'Nu', title: 'Sapin seul, tel qu’en forêt' });
  const modeDecorated = el('button', { type: 'button', className: 'ed-tool', textContent: 'Décoré', title: 'Sapin d’intérieur avec boules, guirlande et étoile' });
  const recenter = el('button', { type: 'button', className: 'ed-tool', textContent: 'Recadrer', title: 'Revenir au cadrage initial' });
  const timing = el('small', { className: 'te-timing' });
  const frozen = el('span', { className: 'te-frozen', textContent: 'Aperçu figé : modèle invalide' });
  const stage = el('div', { className: 'te-stage' },
    el('div', { className: 'te-stage-tools' }, el('span', { className: 'ed-segment te-segment' }, modeBare, modeDecorated), recenter), frozen, timing);
  const status = el('p', { className: 'te-status', role: 'status' });
  const main = el('section', { className: 'te-main' },
    el('header', { className: 'te-head' },
      el('div', { className: 'te-head-text' }, el('div', { className: 'te-title-row' }, title, badges), el('div', { className: 'te-sub' }, idLabel, dirtyMark)),
      el('div', { className: 'te-head-actions' }, revert, saveButton)),
    stage, status);

  // Silhouette et inspecteur.
  const silhouette = createSilhouette({
    getProfile: () => state.work?.profile ?? presetProfile('cone', 17),
    getEffective: () => { try { return buildTreeModel(validateTreeModel(state.work)).profile; } catch { return null; } },
    onInput: profile => update(work => { work.profile = profile; }),
    onCommit: () => {}
  });
  const profileError = el('p', { className: 'te-error', role: 'alert' });
  const silhouettePanel = el('section', { className: 'te-shape' },
    el('p', { className: 'ed-eyebrow', textContent: 'SILHOUETTE' }),
    el('p', { className: 'te-help', textContent: TREE_PARAM_INFO.profile.description }),
    silhouette.element, profileError);
  const inspector = el('div', { className: 'te-inspector-body' });
  const generalError = el('p', { className: 'te-error te-general', role: 'alert' });
  const right = el('aside', { className: 'te-inspector' }, el('p', { className: 'ed-eyebrow', textContent: 'PARAMÈTRES' }), generalError, inspector);

  const dialog = el('dialog', { className: 'ed-dialog te-dialog' });
  const element = el('div', { className: 'te' }, side, main, silhouettePanel, right, dialog);
  container.append(element);

  const preview = createPreview(stage, { onBuilt: ms => { timing.textContent = `Aperçu : ${Math.round(ms)} ms`; } });
  let previewTimer = 0;
  function schedulePreview(immediate = false) {
    clearTimeout(previewTimer);
    if (!state.work) return;
    previewTimer = setTimeout(buildPreview, immediate ? 0 : PREVIEW_DELAY);
  }
  function buildPreview() {
    if (!preview.visible) { state.pending = true; return; }
    state.pending = false;
    let def;
    try { def = validateTreeModel(state.work); } catch { frozen.classList.add('shown'); return; }
    frozen.classList.remove('shown');
    try { preview.build(buildTreeModel(def, { seed: def.seed ?? 0, custom: true }), state.decorated); }
    catch (error) { setStatus(`Aperçu impossible : ${error.message}`, 'error'); console.error(error); }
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
  function showErrors() {
    inspector.querySelectorAll('[data-error-for]').forEach(node => {
      const messages = state.errors[node.dataset.errorFor];
      node.textContent = messages ? messages.join(' ') : '';
      node.closest('.te-field')?.classList.toggle('invalid', !!messages);
    });
    profileError.textContent = state.errors.profile?.join(' ') ?? '';
    generalError.textContent = [...(state.errors.general ?? []), ...(state.errors.id ?? [])].join(' ');
  }

  let wasDirty = false;
  function refreshChrome() {
    const dirty = isDirty(), entry = state.entry, work = state.work;
    element.classList.toggle('is-dirty', dirty);
    title.textContent = work ? nameOf(work) : 'Aucun modèle';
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
    if (item.builtin) return item.custom ? [badge('intégré', 'cool'), badge('remplacé', 'gold')] : [badge('intégré', 'cool')];
    return [badge('personnalisé', 'gold')];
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
    if (!items.length) list.append(el('li', { className: 'te-empty', textContent: 'Aucun modèle ne correspond.' }));
    refreshChrome();
  }

  // ——— Inspecteur ———
  function wrapField(key, control, { help = TREE_PARAM_INFO[key]?.description, errorKey: errKey = key } = {}) {
    const node = el('div', { className: 'te-field' }, control,
      help ? el('p', { className: 'te-help', textContent: help }) : null,
      el('p', { className: 'te-error', role: 'alert' }));
    node.lastChild.dataset.errorFor = errKey;
    node.dataset.key = key;
    return node;
  }
  const labelled = (text, control, extra = '') => el('label', { className: `ed-field ${extra}` }, el('span', { className: 'ed-field-label', textContent: text }), control);
  function selectField(key, values, labels) {
    const select = el('select', {}, ...values.map(value => el('option', { value, textContent: labels[value] ?? value, selected: state.work[key] === value })));
    select.addEventListener('change', () => update(work => { work[key] = select.value; }));
    return wrapField(key, labelled(TREE_PARAM_INFO[key].label, select));
  }
  function numberField(key) {
    const rule = TREE_NUMBERS[key];
    const value = state.work[key] ?? rule.default;
    const control = field(key, { ...rule, step: rule.step ?? 1 }, value, {
      label: TREE_PARAM_INFO[key].label,
      onInput: v => update(work => { work[key] = rule.integer ? Math.round(v) : round(v, 3); })
    });
    if (!rule.required) control.title = `Valeur neutre : ${rule.default}`;
    return wrapField(key, control);
  }
  function switchField(key, fallback) {
    return wrapField(key, field(key, { type: 'bool' }, state.work[key] ?? fallback, {
      label: TREE_PARAM_INFO[key].label, onInput: v => update(work => { work[key] = v; })
    }));
  }
  const section = (text, ...children) => el('section', { className: 'te-section' }, el('h3', { textContent: text }), ...children);

  function renderInspector() {
    const work = state.work;
    if (!work) { inspector.replaceChildren(el('p', { className: 'te-help', textContent: 'Choisissez un modèle dans la liste.' })); return; }
    const nameFr = el('input', { type: 'text', value: work.name?.fr ?? '', maxLength: 80 });
    nameFr.addEventListener('input', () => update(w => { w.name = { ...w.name, fr: nameFr.value }; }, { list: true }));
    const nameEn = el('input', { type: 'text', value: work.name?.en ?? '', maxLength: 80, placeholder: 'Facultatif' });
    nameEn.addEventListener('input', () => update(w => {
      w.name = { fr: w.name?.fr ?? '' };
      if (nameEn.value.trim()) w.name.en = nameEn.value;
    }));
    const renameLink = el('button', { type: 'button', className: 'ed-tool te-small', textContent: 'Renommer…' });
    renameLink.addEventListener('click', rename);
    const idRow = el('div', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: TREE_PARAM_INFO.id.label }),
      el('span', { className: 'te-id-row' }, el('code', { textContent: work.id }), renameLink));

    const tint = field('tint', { type: 'color' }, hexFromTint(work.tint), {
      label: TREE_PARAM_INFO.tint.label, onInput: hex => update(w => { w.tint = tintFromHex(hex); }, { list: true })
    });
    const seed = el('input', { type: 'number', min: 0, max: 1e6, step: 1, value: work.seed ?? '', placeholder: 'auto' });
    seed.addEventListener('change', () => {
      const n = Math.round(Number(seed.value));
      update(w => { if (seed.value === '' || !Number.isFinite(n)) delete w.seed; else w.seed = Math.min(1e6, Math.max(0, n)); });
      seed.value = state.work.seed ?? '';
    });
    const dice = el('button', { type: 'button', className: 'ed-tool', textContent: 'Aléatoire', title: 'Tirer une nouvelle graine' });
    dice.addEventListener('click', () => { const n = Math.floor(Math.random() * 1e6); seed.value = n; update(w => { w.seed = n; }); });
    const seedRow = el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: TREE_PARAM_INFO.seed.label }),
      el('span', { className: 'te-seed-row' }, seed, dice));

    inspector.replaceChildren(
      section('Identité',
        wrapField('name', labelled('Nom (français)', nameFr), { help: TREE_PARAM_INFO.name.description }),
        wrapField('name-en', labelled('Nom (anglais)', nameEn), { help: null, errorKey: 'name-en' }),
        wrapField('id', idRow)),
      section('Port',
        selectField('species', TREE_SPECIES, SPECIES_LABELS),
        selectField('base', TREE_BASES, BASE_LABELS),
        ...['tiers', 'droop', 'shoot', 'irregularity'].map(numberField)),
      section('Volume', ...['crownWidth', 'branchDensity', 'needleLength', 'trunkHeight'].map(numberField)),
      section('Aspect', wrapField('tint', tint), switchField('frosted', false), switchField('outdoor', true), wrapField('seed', seedRow)));
    showErrors();
  }

  // Applique une modification au brouillon de travail ; l'aperçu suit après un court délai.
  function update(mutate, { list: relist = false } = {}) {
    if (!state.work) return;
    mutate(state.work);
    if (state.draft) state.drafts.set(state.id, clone(state.work));
    validate(); showErrors();
    silhouette.draw();
    if (relist) renderList(); else refreshChrome();
    schedulePreview();
  }

  function load(item, { draft = false } = {}) {
    state.id = item?.id ?? null;
    state.entry = item && !draft ? state.list.find(entry => entry.id === item.id) ?? null : null;
    state.draft = draft;
    state.work = item && !item.error ? normalize(item) : null;
    state.saved = state.work && !draft ? snapshot(state.work) : null;
    if (state.work && !state.work.name) state.work.name = { fr: item.id };
    if (state.work) validate(); else state.errors = {};
    if (item?.error) {
      inspector.replaceChildren(el('div', { className: 'te-broken' },
        el('p', { textContent: `content/trees/${item.id}.json est invalide et ignoré par l’application :` }),
        el('pre', { textContent: [item.error, ...(item.details ?? [])].join('\n') }),
        el('p', { className: 'te-help', textContent: 'Corrigez le fichier à la main ou supprimez-le.' })));
      generalError.textContent = '';
    } else renderInspector();
    renderList(); silhouette.draw(); schedulePreview(true);
    list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }

  async function confirmDiscard() {
    if (!isDirty() || state.draft) return true;
    return !!(await ask({ title: 'Modifications non enregistrées', text: `Abandonner les modifications de « ${nameOf(state.work)} » ?`,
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
    if (Object.keys(state.errors).length) { setStatus('Corrigez les paramètres signalés avant d’enregistrer.', 'error'); return false; }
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
    if (state.draft) { setStatus('Brouillon : utilisez « Supprimer » pour l’abandonner.'); return; }
    load(state.list.find(item => item.id === state.id));
    setStatus('Modifications annulées.');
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
      { name: 'fr', label: 'Nom (français)', value: fr, onInput: (value, inputs) => { if (!manual) inputs.id.value = slugify(value); } },
      { name: 'en', label: 'Nom (anglais, facultatif)', value: en },
      { name: 'id', label: 'Identifiant (nom du fichier)', value: id, max: TREE_ID_MAX, disabled: lockId,
        help: lockId ? 'Modèle intégré : son identifiant ne change pas.' : 'Minuscules, chiffres et tirets ; proposé à partir du nom.',
        onInput: () => { manual = true; } }
    ];
  }
  const checkIdentity = (taken, currentId) => ({ fr, id }) => {
    if (!fr.trim()) return 'Le nom français est obligatoire.';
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
      title: 'Nouveau modèle de sapin', confirm: 'Créer',
      text: 'Le nouveau modèle reprend tous les paramètres du modèle de départ.',
      fields: [{ name: 'source', label: 'À partir de', value: state.work ? state.id : sources[0]?.id,
        options: sources.map(item => [item.id, `${nameOf(item)}${item.builtin ? ' (intégré)' : ''}`]) },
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
      title: 'Renommer le modèle', confirm: 'Renommer',
      text: savedCustom ? 'Changer l’identifiant renomme aussi le fichier (enregistré immédiatement, modifications comprises).' : null,
      fields: identityFields({ fr: state.work.name?.fr ?? '', en: state.work.name?.en ?? '', id: state.work.id, lockId: builtin }),
      check: checkIdentity(allIds(), state.work.id)
    });
    if (!answer) return;
    const oldId = state.work.id, newId = builtin ? oldId : answer.id;
    if (state.draft) {
      state.drafts.delete(oldId);
      addDraft({ ...state.work, id: newId, name: named(answer) }, 'Brouillon renommé.');
      return;
    }
    if (newId === oldId) { update(w => { w.name = named(answer); }, { list: true }); renderInspector(); setStatus('Nom modifié : pensez à enregistrer.'); return; }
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
      setStatus('Brouillon abandonné.');
      return;
    }
    const ok = await ask({ title: 'Supprimer le modèle', text: `Supprimer définitivement content/trees/${id}.json ? Les scènes qui l’utilisent reprendront le modèle par défaut.`,
      confirm: 'Supprimer', danger: true });
    if (ok) await deleteFile(id, 'delete', `« ${id} » supprimé.`);
  }
  async function restoreOriginal() {
    const id = state.id;
    const ok = await ask({ title: 'Rétablir le modèle intégré', text: `Supprimer le remplacement de « ${nameOf(state.entry)} » et revenir aux paramètres d’origine ?`,
      confirm: 'Rétablir', danger: true });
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
  recenter.addEventListener('click', () => preview.resetView());
  // Un onglet masqué ne reconstruit pas l'aperçu : il le fait quand il redevient visible.
  const visibility = new ResizeObserver(() => { if (state.pending && preview.visible) schedulePreview(true); });
  visibility.observe(stage);

  load(null);
  setStatus('Chargement des modèles…');
  const ready = refresh().then(() => setStatus(`${state.list.length} modèles chargés.`));

  return {
    element, ready, refresh, select, save,
    revert: revertChanges,
    get dirty() { return isDirty() || state.drafts.size > 0; },
    get current() { return state.work ? clone(state.work) : null; },
    // À appeler quand l'onglet devient visible (ou masqué) : relance l'aperçu en attente.
    setActive(active) { if (active) { silhouette.draw(); if (state.pending) schedulePreview(true); preview.requestRender(); } },
    destroy() {
      clearTimeout(previewTimer); clearTimeout(statusTimer); visibility.disconnect();
      silhouette.dispose(); preview.dispose(); element.remove();
    }
  };
}
