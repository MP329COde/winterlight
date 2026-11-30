// Vue 3D de l'éditeur : le moteur de l'application rend la scène (même rendu que l'app),
// l'éditeur y ajoute une caméra libre, la sélection et les poignées de transformation.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { Engine } from '../engine.js';
import { listBaseObjects } from '../scene-overlay.js';

// Le moteur lit ces réglages pendant sa construction : getters propres à l'éditeur.
const shared = { data: null, freeCamera: false };
class EditorEngine extends Engine {
  get editing() { return true; }
  get sceneDataOverride() { return shared.data; }
  get freeCamera() { return shared.freeCamera; }
  set freeCamera(value) { shared.freeCamera = value; }
}

export class Viewport {
  constructor(canvas, { settings, data, onSelect, onTransformStart, onTransform, onTransformEnd, onError }) {
    this.canvas = canvas;
    this.callbacks = { onSelect, onTransformStart, onTransform, onTransformEnd };
    shared.data = data;
    this.engine = new EditorEngine(canvas, settings, onError);
    this.camera = this.engine.camera;
    this.helpers = new THREE.Scene();
    this.orbit = new OrbitControls(this.camera, canvas);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = .12;
    this.orbit.target.copy(this.engine.cameraTarget);
    this.orbit.update();
    shared.freeCamera = true;
    this.gizmo = new TransformControls(this.camera, canvas);
    this.gizmo.setSize(.85);
    this.helpers.add(this.gizmo.getHelper());
    this.box = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color(0x9bd3c0));
    this.box.visible = false;
    this.helpers.add(this.box);
    this.grid = new THREE.GridHelper(30, 60, 0x4f6f66, 0x24342f);
    this.grid.material.transparent = true; this.grid.material.opacity = .16; this.grid.material.depthWrite = false;
    this.helpers.add(this.grid);
    this.selection = null;
    this.showHelpers = true;
    this.gizmo.addEventListener('dragging-changed', event => {
      this.orbit.enabled = !event.value;
      if (event.value) this.callbacks.onTransformStart?.(); else this.callbacks.onTransformEnd?.();
    });
    this.gizmo.addEventListener('objectChange', () => {
      // Le déplacement libre ne doit pas enfoncer un objet sous le sol (les lumières restent libres).
      const object = this.selection?.object;
      if (object && object.position.y < 0) {
        let light = false;
        object.traverse(child => { light ||= child.isLight; });
        if (!light) object.position.y = 0;
      }
      this.callbacks.onTransform?.(this.selection);
    });
    this.engine.afterRender = (renderer, camera) => {
      if (shared.freeCamera) this.orbit.update();
      if (this.selection?.object && this.box.visible) this.box.box.setFromObject(this.selection.object, true);
      if (!this.showHelpers) return;
      const autoClear = renderer.autoClear, toneMapping = renderer.toneMapping;
      renderer.autoClear = false; renderer.toneMapping = THREE.NoToneMapping;
      renderer.clearDepth();
      renderer.render(this.helpers, camera);
      renderer.autoClear = autoClear; renderer.toneMapping = toneMapping;
    };
    this.installPicking();
  }

  get overlay() { return this.engine.overlay; }

  // Applique de nouveaux réglages ; rebuild force la reconstruction complète (changement de base).
  apply(settings, data, { rebuild = false } = {}) {
    const previous = this.selection;
    this.select(null);
    shared.data = data;
    if (rebuild) this.engine.builtKey = null;
    else this.engine.createOverlay(this.engine.settings ?? settings, data);
    this.engine.apply(settings);
    if (previous) this.reselect(previous);
  }

  setFreeCamera(free) {
    shared.freeCamera = free;
    this.orbit.enabled = free;
    if (!free) this.engine.apply(this.engine.requested);
    else this.orbit.target.copy(this.engine.cameraTarget);
  }

  // Vue courante sous forme de caméra de scène (pour le précalcul).
  currentCamera() {
    const round = v => Math.round(v * 1000) / 1000;
    return { position: this.camera.position.toArray().map(round), target: this.orbit.target.toArray().map(round), fov: this.camera.fov };
  }

  setMode(mode) { this.gizmo.setMode(mode); }
  setSnap(enabled) {
    this.gizmo.setTranslationSnap(enabled ? .05 : null);
    this.gizmo.setRotationSnap(enabled ? THREE.MathUtils.degToRad(15) : null);
    this.gizmo.setScaleSnap(enabled ? .05 : null);
  }
  setHelpersVisible(visible) { this.showHelpers = visible; }

  // Sélection : { kind: 'element', id } ou { kind: 'base', name } ; object est l'objet 3D.
  select(selection) {
    this.gizmo.detach();
    this.box.visible = false;
    this.selection = selection;
    if (!selection) return;
    const object = selection.kind === 'element' ? this.overlay?.holder(selection.id) : this.baseObject(selection.name);
    selection.object = object ?? null;
    if (object) { this.gizmo.attach(object); this.box.visible = true; }
  }
  reselect(selection) { this.select({ kind: selection.kind, id: selection.id, name: selection.name }); }

  baseObject(name) { return listBaseObjects(this.engine.scene).find(object => object.name === name) ?? null; }
  baseObjects() {
    const seen = new Map();
    for (const object of listBaseObjects(this.engine.scene)) if (!seen.has(object.name)) seen.set(object.name, object);
    return [...seen.values()];
  }

  focus() {
    const object = this.selection?.object;
    if (!object) return;
    const box = new THREE.Box3().setFromObject(object, true);
    if (box.isEmpty()) box.setFromCenterAndSize(object.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(1, 1, 1));
    const center = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()).length();
    const direction = this.camera.position.clone().sub(this.orbit.target).normalize();
    this.orbit.target.copy(center);
    this.camera.position.copy(center).addScaledVector(direction, Math.max(1.2, size * 1.6));
  }

  // Point du sol (plan y = 0) visé par le centre de la vue : position d'un nouvel élément.
  dropPoint() {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const point = ray.ray.intersectPlane(ground, new THREE.Vector3());
    // Vue vers le ciel ou trop rasante : sous la cible de la caméra.
    const result = point && point.distanceTo(this.camera.position) < 40 ? point : this.orbit.target.clone().setY(0);
    return result.toArray().map(v => Math.round(v * 100) / 100);
  }

  installPicking() {
    const pointer = new THREE.Vector2(), ray = new THREE.Raycaster();
    let down = null;
    this.canvas.addEventListener('pointerdown', event => { down = [event.clientX, event.clientY]; });
    this.canvas.addEventListener('pointerup', event => {
      if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 4 || this.gizmo.dragging) { down = null; return; }
      down = null;
      const rect = this.canvas.getBoundingClientRect();
      pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
      ray.setFromCamera(pointer, this.camera);
      this.callbacks.onSelect?.(this.pick(ray));
    });
  }

  pick(ray) {
    const visible = object => { for (let o = object; o; o = o.parent) if (!o.visible) return false; return true; };
    const hits = ray.intersectObjects(this.engine.scene.children, true).filter(hit => !hit.object.isPoints && !hit.object.isSprite && visible(hit.object));
    const bases = new Set(listBaseObjects(this.engine.scene));
    for (const hit of hits) {
      for (let object = hit.object; object; object = object.parent) {
        if (object.userData.elementId) return { kind: 'element', id: object.userData.elementId };
      }
      // Objet de base : le plus proche ancêtre nommé qui figure dans la liste éditable.
      let named = null;
      for (let object = hit.object; object; object = object.parent) if (bases.has(object)) { named = object; break; }
      if (named) return { kind: 'base', name: named.name };
    }
    return null;
  }

  dispose() {
    this.gizmo.dispose(); this.orbit.dispose();
    this.engine.dispose();
  }
}
