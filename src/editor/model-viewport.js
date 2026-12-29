// Vue 3D de l'atelier : orbite, grille, poignées de la pièce choisie, clic pour sélectionner.
import { followGestures } from './pointer.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PART_DEFAULTS } from '../model-parts.js';
import { addStudioLights, disposeGroup, frameObject, recipeGroup } from './model-picture.js';

const round = value => Math.round(value * 1000) / 1000 || 0;

// onPick(i) ; onDrag(phase, patch) : phase = 'start' | 'move' | 'end'.
export function createModelViewport(canvas, { onPick, onDrag } = {}) {
  let renderer = null, group = null, selected = -1, active = false, frame = 0, part = null, token = 0;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#232a31');
  addStudioLights(scene);
  const grid = new THREE.GridHelper(4, 40, '#56616c', '#38424c');
  scene.add(grid);
  const camera = new THREE.PerspectiveCamera(35, 1, .01, 200);
  camera.position.set(1.4, 1, 2);
  const orbit = new OrbitControls(camera, canvas);
  followGestures(orbit, camera, canvas);
  const gizmo = new TransformControls(camera, canvas);
  scene.add(gizmo.getHelper());
  const outline = new THREE.BoxHelper(undefined, '#e8c46a');
  outline.visible = false;
  scene.add(outline);

  gizmo.addEventListener('dragging-changed', event => { orbit.enabled = !event.value; onDrag?.(event.value ? 'start' : 'end'); });
  gizmo.addEventListener('objectChange', () => {
    const mesh = gizmo.object;
    if (!mesh || !part) return;
    const patch = {};
    if (gizmo.mode === 'translate') patch.position = mesh.position.toArray().map(round);
    else if (gizmo.mode === 'rotate') patch.rotation = [mesh.rotation.x, mesh.rotation.y, mesh.rotation.z].map(v => round(v * 180 / Math.PI));
    else patch.size = (part.size ?? PART_DEFAULTS.size).map((v, i) => Math.max(.001, round(v * Math.abs(mesh.scale.getComponent(i)))));
    outline.setFromObject(mesh);
    onDrag?.('move', patch);
  });

  const raycaster = new THREE.Raycaster();
  let down = null;
  canvas.addEventListener('pointerdown', event => { down = [event.clientX, event.clientY]; });
  canvas.addEventListener('pointerup', event => {
    if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 4 || gizmo.dragging || !group) return;
    const rect = canvas.getBoundingClientRect();
    raycaster.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), camera);
    const hit = raycaster.intersectObject(group, true)[0];
    if (hit && hit.object.userData.part !== undefined) onPick?.(hit.object.userData.part);
  });

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!renderer || !width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }
  function loop() {
    frame = active ? requestAnimationFrame(loop) : 0;
    orbit.update();
    renderer.render(scene, camera);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  // La poignée suit la première copie (seule à porter exactement la position de la pièce).
  function attach() {
    const mesh = group?.children.find(child => child.userData.part === selected && child.userData.copy === 0);
    if (!mesh) { gizmo.detach(); outline.visible = false; return; }
    gizmo.attach(mesh);
    outline.setFromObject(mesh);
    outline.visible = true;
  }

  function replace(next) {
    gizmo.detach();
    disposeGroup(group);
    group = next;
    if (group) scene.add(group);
  }

  return {
    // recipe null : vue vide. Une recette momentanément invalide garde l'image précédente.
    show(recipe, index = -1) {
      token++;
      selected = index;
      part = recipe?.parts[index] ?? null;
      if (!recipe) { replace(null); outline.visible = false; return; }
      replace(recipeGroup(recipe));
      attach();
    },
    // Pendant un glissement, la scène n'est pas reconstruite : seules les données suivent.
    get dragging() { return gizmo.dragging; },
    // Modèle importé (lecture seule).
    async showFile(url) {
      const mine = ++token;
      replace(null); outline.visible = false; part = null;
      const gltf = await new GLTFLoader().loadAsync(url);
      if (mine !== token) return false;
      replace(gltf.scene);
      this.frame();
      return true;
    },
    frame() { if (group) orbit.target.copy(frameObject(camera, group)); },
    setMode(mode) { gizmo.setMode(mode); },
    setSnap(on) {
      gizmo.setTranslationSnap(on ? .05 : null);
      gizmo.setRotationSnap(on ? Math.PI / 12 : null);
    },
    setActive(value) {
      active = !!value;
      if (active && !renderer) { renderer = new THREE.WebGLRenderer({ canvas, antialias: true }); renderer.setPixelRatio(Math.min(2, devicePixelRatio)); }
      cancelAnimationFrame(frame); frame = 0;
      if (active) { resize(); loop(); }
    },
    dispose() { this.setActive(false); observer.disconnect(); replace(null); gizmo.dispose(); orbit.dispose(); renderer?.dispose(); }
  };
}
