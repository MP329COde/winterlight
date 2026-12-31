// Atelier « Montagnes » : les chaînes de l'horizon et les montagnes posées, avec un aperçu 3D tournant,
// les réglages rangés par sujet et des silhouettes prêtes à l'emploi.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createAlpineMaterial } from '../alpine.js';
import { createMountains, FOREST_RANGES, HORIZON_RANGES, NIGHT_RANGES } from '../mountains.js';
import { resolveComponent } from '../component-models.js';
import { MOUNTAIN_PARAMS, MOUNTAIN_PRESETS } from '../mountain-params.js';
import { ELEMENT_TYPES } from '../scene-data.js';
import { skyMoods } from '../sky.js';
import { t } from '../i18n.js';
import { el, field } from './fields.js';
import { createViewer } from './element-picture.js';
import { followGestures } from './pointer.js';
import './furniture-builder.css';

export const isMountain = element => element?.type === 'horizon' || (element?.type === 'terrain' && element.params.item !== 'sculpt');

// Montagnes intégrées à la scène de base : réglées par le modèle de décor « ridgeModel ».
const SCENE_TARGET = 'scene';
const SCENE_RANGES = { night: NIGHT_RANGES, forest: FOREST_RANGES };
const LAKE_FIELDS = ['lakeSurface', 'lakeWidth', 'lakeDepth', 'lakeLevel', 'waterColor', 'waterReflection', 'waterDust', 'waterFrost', 'waterScratches', 'waterShoreIce', 'waterFloats', 'ripple', 'waveSize', 'waveSpeed', 'windAngle', 'swell', 'drops', 'glitter', 'moonPath', 'moonAngle', 'moonColor', 'caustics', 'clarity', 'glow', 'glowColor', 'stretch', 'distortion', 'blur', 'boost', 'tint'];
const FROZEN_FIELDS = ['waterDust', 'waterFrost', 'waterScratches'];
const OPEN_WATER_FIELDS = ['waterShoreIce', 'waterFloats', 'ripple', 'waveSize', 'waveSpeed', 'windAngle', 'swell', 'drops', 'caustics', 'clarity', 'glow', 'glowColor'];
const TERRAIN_PRESETS = [
  { name: 'Pic enneigé', params: { item: 'mountain', surface: 'rock', radius: 12, height: 7, peaks: 4, peakHeight: 1.25, peakWidth: .8, sharpness: 1.45, gullies: .55, snowLine: .48, rockFaces: .65 } },
  { name: 'Lac glaciaire', params: { item: 'mountain', surface: 'rock', radius: 12, height: 7, peaks: 4, peakHeight: 1.1, sharpness: 1.3, snowLine: .5, lake: true, lakeSurface: 'ice', lakeWidth: 6, lakeDepth: 4, lakeLevel: .55, waterDust: .3, waterFrost: .3 } },
  { name: 'Crête herbeuse', params: { item: 'ridge', surface: 'grass', radius: 8, height: 3.2, peaks: 5, peakHeight: .8, sharpness: .8, gullies: .25, snowLine: 1 } },
  { name: 'Relief de terre', params: { item: 'mountain', surface: 'soil', radius: 9, height: 4, peaks: 3, peakHeight: .8, sharpness: .9, soilColor: '#806044', snowLine: 1 } }
];
const TABS = {
  scene: {
    'Relief': ['relief', 'height', 'width', 'depth', 'roughness', 'gullies', 'variant', 'distance'],
    'Sommets et pics': ['peaks', 'peakHeight', 'peakWidth', 'sharpness', 'mainSummit', 'mainPosition', 'mainShape'],
    'Neige': ['snowLine', 'snowAmount', 'snowSlopes', 'snowEdge', 'snowColor', 'glaciers'],
    'Roche et lumière': ['tint', 'rockColor', 'strata', 'forestLine', 'haze', 'alpenglow', 'alpenglowColor']
  },
  horizon: {
    'Relief': ['mood', 'relief', 'height', 'width', 'depth', 'roughness', 'gullies', 'variant', 'distance'],
    'Sommets et pics': ['peaks', 'peakHeight', 'peakWidth', 'sharpness', 'mainSummit', 'mainPosition', 'mainShape'],
    'Neige': ['snowLine', 'snowAmount', 'snowSlopes', 'snowEdge', 'snowColor', 'glaciers'],
    'Roche et lumière': ['tint', 'rockColor', 'strata', 'forestLine', 'haze', 'alpenglow', 'alpenglowColor', 'moon']
  },
  terrain: {
    'Relief': ['item', 'radius', 'width', 'depth', 'height', 'roughness', 'seed'],
    'Sommets et pics': ['peaks', 'peakHeight', 'peakWidth', 'sharpness', 'gullies'],
    'Sol et neige': ['surface', 'snowLine', 'snowColor', 'rockColor', 'soilColor', 'rockFaces'],
    'Lac': ['lake', 'lakeSurface', 'lakeWidth', 'lakeDepth', 'lakeLevel', 'waterColor', 'waterReflection', 'waterDust', 'waterFrost', 'waterScratches', 'waterShoreIce', 'waterFloats'],
    'Mouvement de l’eau': ['ripple', 'waveSize', 'waveSpeed', 'windAngle', 'swell', 'drops', 'caustics', 'clarity', 'glow', 'glowColor'],
    'Reflets et lumière': ['glitter', 'moonPath', 'moonAngle', 'moonColor', 'stretch', 'distortion', 'blur', 'boost', 'tint']
  }
};
// Réglages remis à zéro avant d'appliquer une silhouette (l'heure et la lune restent).
const neutral = () => Object.fromEntries(Object.keys(MOUNTAIN_PARAMS).map(key => [key, MOUNTAIN_PARAMS[key].default]));

// Aperçu des chaînes : les mêmes montagnes que la scène, sur un sol de neige et un ciel uni.
function createRangeViewer(canvas, specs) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.55; // un peu plus clair que la scène : les détails se jugent mieux
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, .5, 900);
  const rock = createAlpineMaterial();
  const ridge = createMountains(specs, rock, .6);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(150, 64).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#aab8d4', roughness: .95 }));
  ground.position.set(0, -1.6, -55);
  const moon = new THREE.DirectionalLight('#cfdcff', 1);
  moon.position.set(-8, 5, 3);
  const sky = new THREE.HemisphereLight('#8fa8d8', '#20242e', .8);
  scene.add(ridge.group, ground, moon, sky);
  const controls = new OrbitControls(camera, canvas);
  followGestures(controls, camera, canvas);
  controls.target.set(0, 9, -55);
  controls.minDistance = 25; controls.maxDistance = 190;
  controls.minPolarAngle = .25; controls.maxPolarAngle = Math.PI / 2 + .02;

  function draw() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height; camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  const VIEWS = { front: [0, 9, 48], close: [-14, 8, -2], aerial: [0, 75, 40], side: [-120, 26, -30] };
  function look(name) { camera.position.set(...VIEWS[name]); controls.update(); draw(); }
  controls.addEventListener('change', draw);
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  look('front');

  return {
    show(params) {
      const name = params.mood === 'twilight' ? 'blueHour' : params.mood, mood = skyMoods[name] ?? skyMoods.night;
      ridge.apply(params, params.relief);
      rock.userData.setMood(name, params.moon);
      scene.background = new THREE.Color().setRGB(...mood.horizon).lerp(new THREE.Color().setRGB(...mood.zenith), .35);
      sky.intensity = name === 'day' ? 1.8 : .8;
      moon.intensity = name === 'day' ? 2 : .9;
      draw();
    },
    look,
    dispose() {
      observer.disconnect(); controls.dispose(); ridge.dispose(); rock.dispose();
      ground.geometry.dispose(); ground.material.dispose();
      renderer.dispose(); renderer.forceContextLoss();
    }
  };
}

export function mountMountainEditor(ed, ui) {
  const button = (text, kind = 'secondary') => el('button', { type: 'button', className: `ed-button ${kind}`, textContent: text });
  const mini = (text, run) => { const node = el('button', { type: 'button', className: 'ed-mini', textContent: text }); node.addEventListener('click', run); return node; };
  const close = button(t('Fermer')), revert = button(t('Annuler les changements'));
  const apply = button(t('Appliquer à la scène'), 'primary'), place = button(t('Ajouter à la scène'), 'primary');
  const relief = button(t('Créer une montagne de terrain'));
  const targets = el('select', { ariaLabel: t('Montagne à modifier') });
  const stage = el('div', { className: 'fb-stage' }), views = el('div', { className: 'fb-views', role: 'group' });
  const presets = el('div', { className: 'fb-views', role: 'group', ariaLabel: t('Silhouettes') });
  const tabs = el('div', { className: 'fb-tabs', role: 'tablist', ariaLabel: t('Réglages des montagnes') }), form = el('div', { className: 'fb-form' });
  const studio = el('div', { className: 'fb-studio' },
    el('div', { className: 'fb-view' }, stage, views, el('p', { className: 'fb-hint', textContent: t('Glissez pour tourner, molette pour zoomer, clic droit pour déplacer.') })),
    el('div', { className: 'fb-side' }, presets, tabs, form, el('div', { className: 'ed-actions' }, revert, apply, place, relief)));
  const dialog = el('dialog', { className: 'ab-dialog fb-dialog', ariaLabel: t('Montagnes') },
    el('header', { className: 'ab-head' }, el('h2', { textContent: t('Montagnes') }), targets, close), studio);
  ui.root.append(dialog);

  const sceneRanges = () => SCENE_RANGES[ed.doc.base ?? ed.doc.id];
  const sceneSettings = () => ({ ...ed.baseSettings, ...ed.doc.settings });
  let type = 'horizon', target = null, params = null, start = '', tab = 'Relief', viewer = null, pending = false;

  const list = () => ed.doc.elements.filter(isMountain);

  // Une seule image par rafraîchissement d'écran, même pendant qu'un curseur glisse.
  function refresh() {
    apply.disabled = revert.disabled = JSON.stringify(params) === start;
    if (pending) return;
    pending = true;
    requestAnimationFrame(async () => {
      pending = false;
      if (!dialog.open || !viewer) return;
      try {
        if (type === 'horizon') viewer.show(params);
        else if (type === SCENE_TARGET) viewer.show({ ...params, mood: sceneSettings().skyMood, moon: sceneSettings().moonLight });
        else await viewer.show({ type: 'terrain', params: structuredClone(params) });
      } catch (error) { console.warn('Aperçu impossible :', error); }
    });
  }

  function set(key, value) {
    params[key] = value;
    if (type === 'terrain' && ['lake', 'lakeSurface'].includes(key)) drawForm();
    refresh();
  }

  function drawForm() {
    const spec = ELEMENT_TYPES[type === SCENE_TARGET ? 'horizon' : type];
    const names = Object.keys(TABS[type]).filter(name => !(type === 'terrain' && (
      (!params.lake && ['Mouvement de l’eau', 'Reflets et lumière'].includes(name))
      || (params.lakeSurface === 'ice' && name === 'Mouvement de l’eau')
    )));
    if (!names.includes(tab)) tab = type === 'terrain' ? 'Lac' : 'Relief';
    tabs.replaceChildren(...names.map(name => {
      const node = mini(t(name), () => { tab = name; drawForm(); });
      node.setAttribute('role', 'tab'); node.setAttribute('aria-selected', String(name === tab));
      return node;
    }));
    form.replaceChildren(...TABS[type][tab].filter(key => {
      if (!params.lake && LAKE_FIELDS.includes(key)) return false;
      if (params.lakeSurface === 'ice' && OPEN_WATER_FIELDS.includes(key)) return false;
      if (params.lakeSurface === 'water' && FROZEN_FIELDS.includes(key)) return false;
      return true;
    }).map(key => {
      // Libellés des choix : à plat ou rangés par réglage selon le type ; le relief « Sculpté » se fait au pinceau.
      const rule = key === 'item' ? { ...spec.params[key], values: spec.params[key].values.filter(value => value !== 'sculpt') } : spec.params[key];
      const node = field(key, { ...rule, labels: spec.valueLabels?.[key] ?? spec.valueLabels }, params[key], {
        label: spec.labels[key], defaultValue: spec.defaults[key],
        onInput: value => set(key, value)
      });
      node.title = t(spec.help?.[key] ?? '');
      return node;
    }));
    const choices = type === 'terrain' ? TERRAIN_PRESETS : MOUNTAIN_PRESETS;
    presets.hidden = false;
    presets.replaceChildren(...choices.map(preset => mini(t(preset.name), () => {
      if (type === 'terrain') params = { ...ELEMENT_TYPES.terrain.defaults, ...preset.params };
      else Object.assign(params, neutral(), preset.params);
      drawForm(); refresh();
    })));
  }

  // Aperçu neuf : un contexte libéré ne se réutilise pas, et les deux sortes ont chacune le leur.
  function openViewer() {
    viewer?.dispose();
    const canvas = el('canvas', { className: 'fb-canvas', ariaLabel: t('Aperçu des montagnes') });
    stage.replaceChildren(canvas);
    const names = type !== 'terrain' ? { front: 'Face', close: 'De près', side: 'Côté', aerial: 'Dessus' } : { threeQuarter: 'Trois quarts', front: 'Face', side: 'Côté', top: 'Dessus' };
    viewer = type !== 'terrain' ? createRangeViewer(canvas, type === SCENE_TARGET ? sceneRanges() : HORIZON_RANGES) : createViewer(ed.viewport.engine, canvas);
    views.replaceChildren(...Object.entries(names).map(([name, label]) => mini(t(label), () => viewer?.look(name))));
  }

  // element : un élément de la scène, SCENE_TARGET pour les montagnes intégrées, rien pour une chaîne neuve.
  function load(element) {
    if (element === SCENE_TARGET) {
      const settings = sceneSettings(), model = resolveComponent('ridgeModel', settings.ridgeModel);
      type = target = SCENE_TARGET;
      params = { ...model.params, ...settings.decorOverrides?.ridgeModel, relief: model.base === 'none' ? 'alpine' : model.base };
    } else {
      type = element?.type ?? 'horizon';
      target = element?.id ?? null;
      params = { ...ELEMENT_TYPES[type].defaults, ...structuredClone(element?.params ?? {}) };
    }
    start = JSON.stringify(params);
    if (!(tab in TABS[type])) tab = 'Relief';
    place.hidden = !!target; apply.hidden = !target;
    relief.hidden = !!target;
    openViewer(); drawForm(); refresh();
  }

  function applyScene() {
    const { relief, ...values } = params;
    ed.mutate(doc => {
      const base = resolveComponent('ridgeModel', relief).params;
      const changed = Object.fromEntries(Object.entries(values).filter(([key, value]) => base[key] !== value));
      doc.settings.ridgeModel = relief;
      doc.settings.decorOverrides = { ...sceneSettings().decorOverrides, ridgeModel: changed };
    }, 'settings');
  }

  targets.addEventListener('change', () => load(targets.value === SCENE_TARGET && sceneRanges() ? SCENE_TARGET : list().find(element => element.id === targets.value)));
  revert.addEventListener('click', () => { params = JSON.parse(start); drawForm(); refresh(); });
  apply.addEventListener('click', () => {
    if (type === SCENE_TARGET) applyScene();
    else ed.updateElement(target, item => { item.params = structuredClone(params); }, 'element');
    start = JSON.stringify(params); refresh();
  });
  place.addEventListener('click', () => { ed.addElement('horizon', { params: structuredClone(params), at: [0, 0, 0] }); dialog.close(); });
  relief.addEventListener('click', () => {
    ed.addElement('terrain', { params: {
      item: 'mountain', surface: 'rock', radius: 10, height: 6, peaks: 4, peakHeight: 1.2,
      peakWidth: .9, sharpness: 1.25, gullies: .45, snowLine: .55, rockFaces: .55
    } });
    load(ed.doc.elements.at(-1));
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('close', () => { viewer?.dispose(); viewer = null; stage.replaceChildren(); });

  return {
    // Sans argument : les montagnes de la scène, sinon la première posée, sinon une chaîne neuve à ajouter.
    open(element) {
      const all = list(), own = sceneRanges() ? SCENE_TARGET : null;
      const chosen = isMountain(element) ? element : own ?? all.find(item => item.type === 'horizon') ?? all[0];
      const options = [...(own ? [[own, t('Montagnes de la scène')]] : []), ...all.map(item => [item.id, item.name || item.id])];
      targets.replaceChildren(...options.map(([value, textContent]) => el('option', { value, textContent })));
      targets.hidden = options.length < 2;
      if (chosen) targets.value = chosen === SCENE_TARGET ? chosen : chosen.id;
      dialog.showModal();
      load(chosen);
    }
  };
}
