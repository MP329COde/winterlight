// Vignettes du catalogue : un seul moteur de rendu hors écran, qui photographie les modèles un par un.
import { followGestures } from './pointer.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ELEMENT_TYPES } from '../scene-data.js';
import { builders } from '../scene-overlay.js';

const SIZE = 240;
// Boîte visible de l'objet, sans les halos ni les zones de lumière (ils élargiraient le cadrage).
function visibleBounds(object) {
  const box = new THREE.Box3(), part = new THREE.Box3();
  object.updateMatrixWorld(true);
  object.traverse(child => {
    if (!child.isMesh || !child.visible || child.material?.blending === THREE.AdditiveBlending) return;
    if (child.isInstancedMesh) { child.computeBoundingBox(); part.copy(child.boundingBox); }
    else { child.geometry.computeBoundingBox(); part.copy(child.geometry.boundingBox); }
    if (!part.isEmpty()) box.union(part.applyMatrix4(child.matrixWorld));
  });
  return box.isEmpty() ? box.setFromObject(object) : box;
}

// Les ampoules sont bien plus vives que le blanc (le halo de la scène en tire leur teinte) : ici, sans
// halo, elles sont ramenées à leur couleur pure. Renvoie la remise en état (matériaux parfois partagés).
function tameLights(object) {
  const undo = [], seen = new Set();
  object.traverse(child => {
    for (const material of [child.material ?? []].flat()) {
      if (seen.has(material)) continue;
      seen.add(material);
      const color = material.color, peak = material.isMeshBasicMaterial ? Math.max(color.r, color.g, color.b) : 0;
      if (peak > 1) { const before = color.clone(); color.multiplyScalar(1 / peak); undo.push(() => color.copy(before)); }
      if (material.emissiveIntensity > 1) { const before = material.emissiveIntensity; material.emissiveIntensity = 1; undo.push(() => { material.emissiveIntensity = before; }); }
    }
    const tints = child.instanceColor;
    if (!tints) return;
    const array = tints.array, before = array.slice();
    for (let i = 0; i < array.length; i += 3) {
      const peak = Math.max(array[i], array[i + 1], array[i + 2]);
      if (peak > 1) { array[i] /= peak; array[i + 1] /= peak; array[i + 2] /= peak; }
    }
    undo.push(() => array.set(before));
  });
  return () => undo.forEach(run => run());
}

// Studio commun aux vignettes et à la vue tournante : même rendu, mêmes lumières.
function createStudio(renderer) {
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = .95;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, .01, 200);
  const pmrem = new THREE.PMREMGenerator(renderer), studio = new RoomEnvironment(), environment = pmrem.fromScene(studio, .04);
  studio.dispose?.(); pmrem.dispose();
  scene.environment = environment.texture; scene.environmentIntensity = .55;
  const key = new THREE.DirectionalLight('#fff1dc', 2.4), rim = new THREE.DirectionalLight('#9db8ff', 1.1);
  key.position.set(2.5, 4, 3); rim.position.set(-3, 2, -2.5);
  scene.add(key, rim, new THREE.HemisphereLight('#dfe8ff', '#4a3a2c', .7));
  return { scene, camera, dispose() { environment.dispose(); renderer.dispose(); renderer.forceContextLoss(); } };
}

// Construit l'élément et le prépare pour le studio ; `release` le rend et le détruit.
async function buildSubject(engine, type, params, extra = {}) {
  const spec = { ...extra, id: 'vignette', type, params: { ...ELEMENT_TYPES[type].defaults, ...params } };
  const context = { textures: engine.textures, get settings() { return engine.settings; } };
  const built = builders[type](spec, context), object = built.object;
  try {
    await engine.textures.ready?.();
    await built.ready; // modèle glTF : chargé à part
    built.apply?.(engine.settings);
    built.animate?.(1.3, { ...engine.settings, wind: 0 });
  } catch (error) { built.dispose(); throw error; }
  // Les lampes propres au modèle changeraient les programmes à chaque vignette : l'éclairage reste celui du studio.
  object.traverse(child => { if (child.isLight) child.visible = false; });
  const restore = tameLights(object);
  return { object, bounds: visibleBounds(object), release() { restore(); object.removeFromParent(); built.dispose(); } };
}

// Distance à laquelle une boîte de cette taille tient dans le cadre.
const fit = (size, fov) => Math.max(.03, size.length() / 2) / Math.sin(fov * Math.PI / 360) * 1.02;

export function createPhotographer(engine, pixels = SIZE) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(pixels, pixels, false);
  const { scene, camera, dispose } = createStudio(renderer);
  const direction = new THREE.Vector3(), target = new THREE.Vector3(), size = new THREE.Vector3();

  return {
    // Image d'un modèle { type, params } → Promise<Blob>.
    async shoot({ type, params }) {
      const subject = await buildSubject(engine, type, params);
      try {
        subject.bounds.getCenter(target); subject.bounds.getSize(size);
        // Objets plats (portes, vitres, couronnes) presque de face, objets posés de trois quarts, sols de plus haut.
        const flat = size.z < Math.max(size.x, size.y) * .3, floor = size.y < Math.max(size.x, size.z) * .15;
        direction.set(flat ? .28 : .62, floor ? 1.1 : flat ? .12 : .38, 1).normalize();
        const distance = fit(size, camera.fov);
        camera.position.copy(target).addScaledVector(direction, distance);
        camera.near = distance / 50; camera.far = distance * 10; camera.updateProjectionMatrix(); camera.lookAt(target);
        scene.add(subject.object);
        renderer.render(scene, camera);
        return await new Promise(done => renderer.domElement.toBlob(done, 'image/webp', .86));
      } finally { subject.release(); }
    },
    dispose
  };
}

export const VIEWS = { threeQuarter: [.62, .38, 1], front: [0, .08, 1], side: [1, .08, 0], back: [0, .25, -1], top: [0, 1, .001], bottom: [0, -1, .001] };

// Vue tournante : glisser pour tourner (dessous compris), molette pour zoomer, clic droit pour déplacer.
export function createViewer(engine, canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const studio = createStudio(renderer), { scene, camera } = studio;
  // Éclaire la face tournée vers la caméra, sinon le dessous et le dos restent noirs.
  const lamp = new THREE.DirectionalLight('#ffffff', .8);
  scene.add(lamp);
  const controls = new OrbitControls(camera, canvas), center = new THREE.Vector3(), size = new THREE.Vector3();
  followGestures(controls, camera, canvas);
  let subject = null, placed = false;

  function draw() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height; camera.updateProjectionMatrix();
    lamp.position.copy(camera.position).sub(controls.target);
    lamp.target.position.set(0, 0, 0);
    renderer.render(scene, camera);
  }
  function look(name) {
    const distance = fit(size, camera.fov) / Math.min(1, camera.aspect || 1) * 1.12;
    controls.target.copy(center);
    camera.position.copy(center).addScaledVector(new THREE.Vector3(...VIEWS[name]).normalize(), distance);
    camera.near = distance / 50; camera.far = distance * 10;
    controls.minDistance = distance * .25; controls.maxDistance = distance * 3;
    controls.update(); draw();
  }
  controls.addEventListener('change', draw);
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);

  return {
    // Remplace le modèle montré sans changer le point de vue (sauf au premier, ou si on le demande).
    async show({ type, params, model, tints }, reframe = false) {
      const next = await buildSubject(engine, type, params, { model, tints });
      subject?.release(); subject = next;
      scene.add(subject.object);
      subject.bounds.getCenter(center); subject.bounds.getSize(size);
      if (!placed || reframe) { placed = true; look('threeQuarter'); } else draw();
    },
    look,
    dispose() { observer.disconnect(); controls.dispose(); subject?.release(); studio.dispose(); }
  };
}
