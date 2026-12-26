// Vue 3D de l'éditeur : le moteur de l'application rend la scène (même rendu que l'app),
// l'éditeur y ajoute une caméra libre, la sélection et les poignées de transformation.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { Engine } from '../engine.js';
import { isEffectObject } from '../scene-data.js';
import { HELPER_LAYER, baseChildren, isRenderable, listBaseObjects, resolveTarget, surfaceHeight, targetOf } from '../scene-overlay.js';
import { DEFAULT_CAMERA, createCameraGizmo, readCameraGizmo, setCameraGizmo } from './camera-gizmo.js';

// Le moteur lit ces réglages pendant sa construction : getters propres à l'éditeur.
const shared = { data: null, freeCamera: false };
const SNOW_TYPES = new Set(['snowdrift', 'tracks']);
// Objet rattaché à la surcharge de l'éditeur (éléments ajoutés) et non à la scène de base.
const insideOverlay = object => { for (let o = object; o; o = o.parent) if (o.name === 'scene-overlay') return true; return false; };
class EditorEngine extends Engine {
  get editing() { return true; }
  get sceneDataOverride() { return shared.data; }
  get freeCamera() { return shared.freeCamera; }
  set freeCamera(value) { shared.freeCamera = value; }
}

export class Viewport {
  constructor(canvas, { settings, data, onSelect, onTransformStart, onTransform, onTransformEnd, onCameraChange, onError }) {
    this.canvas = canvas;
    this.callbacks = { onSelect, onTransformStart, onTransform, onTransformEnd, onCameraChange };
    this.cameraView = null;
    shared.data = data;
    this.engine = new EditorEngine(canvas, settings, onError);
    this.camera = this.engine.camera;
    this.helpers = new THREE.Scene();
    this.orbit = new OrbitControls(this.camera, canvas);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = .12;
    this.orbit.maxPolarAngle = Math.PI / 2 - .03;
    this.orbit.minDistance = .15;
    this.orbit.screenSpacePanning = false;
    this.orbit.target.copy(this.engine.cameraTarget);
    this.orbit.update();
    // La caméra ne passe jamais sous le sol.
    this.orbit.addEventListener('change', () => {
      if (this.orbit.target.y < 0) this.orbit.target.y = 0;
      if (this.camera.position.y < .08) this.camera.position.y = .08;
    });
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
    this.camera.layers.enable(HELPER_LAYER);
    this.showBoxes = true;
    this.snapPrefs = { move: 0, rotate: 15, scale: .05 };
    this.boxFrame = 0;
    this.group = [];
    this.boxes = [];
    // Pivot de la multi-sélection : la poignée le déplace, les objets suivent.
    this.pivot = new THREE.Object3D();
    this.helpers.add(this.pivot);
    // Caméra du précalcul : représentée dans les aides, déplacée comme un élément, écrite à la fin.
    this.cameraGizmo = createCameraGizmo(data?.camera ?? DEFAULT_CAMERA);
    this.helpers.add(this.cameraGizmo);
    this.gizmo.addEventListener('dragging-changed', event => {
      this.orbit.enabled = !event.value && !this.cameraView;
      if (this.selection?.kind === 'camera') {
        if (!event.value) this.callbacks.onCameraChange?.(readCameraGizmo(this.cameraGizmo));
        return;
      }
      if (event.value) {
        // État d'origine des objets de base conservé (annuler, rétablir la position d'origine).
        for (const item of this.group) if (item.kind === 'base' && item.object) this.overlay?.captureBase(item.object);
        this.pivot.updateMatrixWorld(true);
        this.dragStart = { pivot: this.pivot.matrixWorld.clone(), items: this.group.map(item => item.object.matrixWorld.clone()) };
        this.callbacks.onTransformStart?.(this.group);
      } else { this.dragStart = null; this.callbacks.onTransformEnd?.(this.group); }
    });
    const delta = new THREE.Matrix4(), world = new THREE.Matrix4(), parentInverse = new THREE.Matrix4();
    this.gizmo.addEventListener('objectChange', () => {
      if (this.selection?.kind === 'camera') return;
      if (this.gizmo.object === this.pivot && this.dragStart) {
        this.pivot.updateMatrixWorld(true);
        delta.copy(this.pivot.matrixWorld).multiply(new THREE.Matrix4().copy(this.dragStart.pivot).invert());
        this.group.forEach((item, i) => {
          const object = item.object;
          world.copy(delta).multiply(this.dragStart.items[i]);
          parentInverse.copy(object.parent.matrixWorld).invert();
          world.premultiply(parentInverse).decompose(object.position, object.quaternion, object.scale);
          object.updateMatrixWorld(true);
        });
      } else {
        // Le déplacement libre ne doit pas enfoncer un objet sous le sol (les lumières restent libres).
        const object = this.selection?.object;
        if (object && this.selection.kind === 'element' && object.position.y < 0) {
          let light = false;
          object.traverse(child => { light ||= child.isLight; });
          if (!light) object.position.y = 0;
        }
      }
      this.callbacks.onTransform?.(this.selection, this.group);
    });
    this.engine.afterRender = (renderer, camera) => {
      if (shared.freeCamera) this.orbit.update();
      this.updateBoxes();
      if (!this.showHelpers) return;
      const autoClear = renderer.autoClear, toneMapping = renderer.toneMapping;
      renderer.autoClear = false; renderer.toneMapping = THREE.NoToneMapping;
      renderer.clearDepth();
      // Vue depuis la caméra de la scène : son boîtier entoure l'œil et boucherait toute l'image.
      this.cameraGizmo.visible = this.cameraGizmo.position.distanceTo(camera.position) > .6;
      renderer.render(this.helpers, camera);
      renderer.autoClear = autoClear; renderer.toneMapping = toneMapping;
    };
    this.installPicking();
  }

  get overlay() { return this.engine.overlay; }

  // La boîte précise parcourt tous les sommets : recalculée quand l'objet bouge, sinon deux fois par
  // seconde au plus (modèle glTF arrivé après la sélection), pas à chaque image.
  updateBoxes() {
    const refresh = ++this.boxFrame % 30 === 0;
    this.group.forEach((item, i) => {
      const object = item.object, helper = this.boxes[i];
      if (!object || !helper) return;
      const { position: p, quaternion: q, scale: s } = object;
      const state = `${p.x},${p.y},${p.z},${q.x},${q.y},${q.z},${q.w},${s.x},${s.y},${s.z},${object.children.length}`;
      if (!refresh && helper.userData.state === state) return;
      helper.userData.state = state;
      helper.box.setFromObject(object, !object.isInstancedMesh && this.group.length < 8);
    });
  }

  // Applique de nouveaux réglages ; rebuild force la reconstruction complète (changement de base).
  apply(settings, data, { rebuild = false } = {}) {
    const previous = this.selection, extras = this.group.filter(item => item !== previous);
    this.select(null);
    shared.data = data;
    if (rebuild) this.engine.builtKey = null;
    else this.engine.createOverlay(this.engine.settings ?? settings, data);
    this.engine.apply(settings);
    setCameraGizmo(this.cameraGizmo, data?.camera ?? DEFAULT_CAMERA);
    if (previous?.kind === 'camera') this.selectCamera();
    else if (previous) this.reselect(previous, extras);
  }

  // Sélection de la caméra du précalcul : le gizmo de transformation s'y attache (G/R/S comme un élément).
  selectCamera() {
    this.select(null);
    this.selection = { kind: 'camera' };
    this.gizmo.attach(this.cameraGizmo);
  }

  // Vue par la caméra du précalcul (position et orientation de rendu, rotation cameraAngle comprise) ;
  // restoreView() rend la vue libre précédente.
  viewFromSceneCamera() {
    if (this.cameraView) return;
    const camera = this.overlay?.data?.camera ?? DEFAULT_CAMERA;
    const angle = THREE.MathUtils.degToRad(this.engine.requested?.cameraAngle ?? 0);
    const [x, y, z] = camera.position, [tx, ty, tz] = camera.target;
    const dx = x - tx, dz = z - tz;
    const position = new THREE.Vector3(tx + dx * Math.cos(angle) + dz * Math.sin(angle), y, tz + dz * Math.cos(angle) - dx * Math.sin(angle));
    this.cameraView = { position: this.camera.position.clone(), target: this.orbit.target.clone(), fov: this.camera.fov };
    this.gizmo.detach();
    this.orbit.enabled = false;
    this.camera.fov = camera.fov; this.camera.updateProjectionMatrix();
    this.camera.position.copy(position);
    this.orbit.target.set(tx, ty, tz);
    this.camera.lookAt(this.orbit.target);
    // Une caméra de scène peut viser vers le haut : la limite de navigation ne doit pas la redresser.
    this.cameraView.maxPolarAngle = this.orbit.maxPolarAngle;
    this.orbit.maxPolarAngle = Math.PI;
    this.orbit.update();
  }
  restoreView() {
    if (!this.cameraView) return;
    const view = this.cameraView;
    this.cameraView = null;
    this.camera.position.copy(view.position); this.orbit.target.copy(view.target);
    this.camera.fov = view.fov; this.camera.updateProjectionMatrix();
    this.orbit.enabled = true; this.orbit.maxPolarAngle = view.maxPolarAngle; this.orbit.update();
    if (this.selection?.kind === 'camera') this.gizmo.attach(this.cameraGizmo);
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
  // Aimantation proportionnée à l'objet : 1 cm pour une bougie, 5 cm pour un meuble, 25 cm pour un mur.
  setSnap(enabled) { this.snapEnabled = enabled; this.updateSnap(); }
  snapStep() {
    const object = this.group.length > 1 ? null : this.selection?.object;
    if (!object) return .05;
    const size = new THREE.Box3().setFromObject(object, true).getSize(new THREE.Vector3());
    const extent = Math.max(size.x, size.y, size.z) || .5;
    return extent < .25 ? .01 : extent < 3 ? .05 : .25;
  }
  updateSnap() {
    const on = !!this.snapEnabled;
    const { move, rotate, scale } = this.snapPrefs;
    this.gizmo.setTranslationSnap(on ? move || this.snapStep() : null);
    this.gizmo.setRotationSnap(on ? THREE.MathUtils.degToRad(rotate) : null);
    this.gizmo.setScaleSnap(on ? scale : null);
  }
  setHelpersVisible(visible) {
    this.showHelpers = visible;
    this.camera.layers[visible ? 'enable' : 'disable'](HELPER_LAYER);
  }

  // Sélection : { kind: 'element', id } ou { kind: 'base', name } (name : cible, nom ou chemin) ;
  // extras : autres objets de la multi-sélection. object est l'objet 3D.
  select(selection, extras = []) {
    this.gizmo.detach();
    this.box.visible = false;
    this.boxes.forEach(box => { this.helpers.remove(box); box.dispose(); });
    this.boxes = [];
    this.selection = selection;
    this.group = [];
    if (!selection) return;
    const resolve = item => item.kind === 'element' ? this.overlay?.holder(item.id)
      : item.kind === 'tree' ? this.baseTreeProxy(item) : this.baseObject(item.name);
    for (const item of [...extras, selection]) {
      item.object = resolve(item) ?? null;
      if (item.object && !this.group.some(other => other.object === item.object)) this.group.push(item);
    }
    if (!selection.object) return;
    for (let i = 0; i < this.group.length; i++) {
      const box = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color(this.group[i] === selection ? 0x9bd3c0 : 0x6a9fd8));
      box.visible = this.showBoxes;
      this.boxes.push(box); this.helpers.add(box);
    }
    if (this.group.length > 1) {
      const center = new THREE.Vector3();
      this.group.forEach(item => center.add(item.object.getWorldPosition(new THREE.Vector3())));
      this.pivot.position.copy(center.divideScalar(this.group.length));
      this.pivot.quaternion.identity(); this.pivot.scale.set(1, 1, 1);
      this.pivot.updateMatrixWorld(true);
      this.gizmo.attach(this.pivot);
    } else this.gizmo.attach(selection.object);
    this.updateSnap();
  }
  reselect(selection, extras = []) {
    const plain = item => item.kind === 'tree'
      ? { kind: 'tree', species: item.species, stand: item.stand, index: item.index, matrix: item.matrix }
      : { kind: item.kind, id: item.id, name: item.name };
    this.select(plain(selection), extras.map(plain));
  }

  // Sapin de base : instance { species, stand, index } de son InstancedMesh (hors surcharges).
  baseTreeMesh(species, stand) {
    let found = null;
    this.engine.scene.traverse(object => {
      if (!found && object.isInstancedMesh && object.name === species && (object.userData.stand ?? 0) === stand && !insideOverlay(object)) found = object;
    });
    return found;
  }
  // Proxy invisible de la sélection : position, lacet et boîte de l'instance, à partir de la matrice relevée au clic.
  baseTreeProxy(item) {
    const m = item.matrix, height = m[5];
    const proxy = new THREE.Mesh(new THREE.BoxGeometry(height * .55, height, height * .55).translate(0, height / 2, 0));
    proxy.position.set(m[12], m[13], m[14]);
    proxy.rotation.y = Math.atan2(-m[2], m[0]);
    proxy.userData.baseTree = true;
    return proxy;
  }
  // Masque (ou rétablit) une instance de sapin de base en direct : sans reconstruction de la scène.
  setBaseTreeHidden(item, hidden) {
    const mesh = this.baseTreeMesh(item.species, item.stand);
    if (!mesh || item.index >= mesh.count) return;
    const lean = mesh.userData.lean;
    if (hidden) {
      mesh.setMatrixAt(item.index, new THREE.Matrix4().makeScale(0, 0, 0));
      if (lean) { lean[item.index * 2] = 0; lean[item.index * 2 + 1] = 0; }
    } else {
      mesh.setMatrixAt(item.index, new THREE.Matrix4().fromArray(item.matrix));
      if (lean) { lean[item.index * 2] = item.matrix[4]; lean[item.index * 2 + 1] = item.matrix[6]; }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  baseObject(target) { return resolveTarget(this.engine.scene, target)[0] ?? null; }
  baseObjects() {
    const seen = new Map();
    for (const object of listBaseObjects(this.engine.scene)) if (!seen.has(object.name)) seen.set(object.name, object);
    return [...seen.values()];
  }
  // Arborescence des objets de base : racines et enfants affichables.
  baseRoots() { return this.engine.scene ? baseChildren(this.engine.scene).filter(object => !object.isCamera && isRenderable(object)) : []; }
  baseKids(object) { return baseChildren(object).filter(child => !child.isCamera && isRenderable(child)); }
  targetOf(object, counts) { return targetOf(this.engine.scene, object, counts); }
  // Unité sélectionnée par un clic : on remonte du maillage touché vers ses ancêtres tant
  // qu'ils restent compacts (un sapin entier, une bougie, la cheminée), sans jamais prendre
  // tout un décor (« reference:… ») ni une pièce entière.
  selectionUnit(hit) {
    const size = object => {
      const box = new THREE.Box3().setFromObject(object, false);
      return box.isEmpty() ? 0 : box.getSize(new THREE.Vector3()).length();
    };
    let unit = hit, unitSize = size(hit);
    for (let parent = hit.parent; parent && parent !== this.engine.scene; parent = parent.parent) {
      if (parent.name?.startsWith('reference:') || parent.name === 'scene-overlay') break;
      const parentSize = size(parent);
      if (parentSize > 8 || (parentSize > 2 * unitSize + .6 && parentSize > 2.5)) break;
      unit = parent; unitSize = parentSize;
    }
    return unit;
  }

  focus() {
    const object = this.selection?.object;
    if (!object) return;
    const box = new THREE.Box3().setFromObject(object, true);
    if (box.isEmpty()) box.setFromCenterAndSize(object.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(1, 1, 1));
    const center = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()).length();
    const direction = this.camera.position.clone().sub(this.orbit.target).normalize();
    this.orbit.target.copy(center);
    this.camera.position.copy(center).addScaledVector(direction, Math.max(.4, size * 1.7));
    if (this.camera.position.y < .08) this.camera.position.y = .08;
    this.camera.near = Math.min(.1, Math.max(.03, size * .08)); this.camera.updateProjectionMatrix();
  }

  // Point du sol visé par le centre de la vue : position d'un nouvel élément. Premier objet
  // touché s'il regarde vers le haut (sol, table) ; sur un mur, juste devant lui, posé sur le sol.
  dropPoint() {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const round = point => point.toArray().map(v => Math.round(v * 100) / 100);
    const scene = this.engine.scene, overlay = this.overlay?.root;
    const visible = object => { for (let o = object; o; o = o.parent) if (!o.visible || o === overlay) return false; return true; };
    const hit = ray.intersectObjects(scene.children, true).find(item => item.object.isMesh && !item.object.isInstancedMesh && visible(item.object) &&
      !(item.object.material?.transparent && item.object.material.opacity < .9) && item.distance < 60);
    let point = hit ? hit.point.clone() : null;
    if (hit) {
      const normal = hit.face?.normal?.clone().transformDirection(hit.object.matrixWorld);
      if (!normal || normal.y < .6) point.addScaledVector(ray.ray.direction, -.5);
      else return round(point);
    }
    if (!point) point = this.orbit.target.clone();
    const y = surfaceHeight(scene, point.x, point.z, point.y + .5, overlay);
    // Pièce pas encore chargée : le rayon descend jusqu'au paysage lointain ; on reste au sol.
    point.y = y === null || y === undefined || y < -3 ? 0 : y;
    return round(point);
  }

  installPicking() {
    const pointer = new THREE.Vector2(), ray = new THREE.Raycaster();
    let down = null;
    this.canvas.addEventListener('pointerdown', event => { down = [event.clientX, event.clientY]; });
    this.canvas.addEventListener('pointerup', event => {
      if (!down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 4 || this.gizmo.dragging) { down = null; return; }
      down = null;
      // Outil actif (guirlande point par point) : le clic lui revient, sans changer la sélection.
      if (this.clickTool) { this.clickTool(event); return; }
      const rect = this.canvas.getBoundingClientRect();
      pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
      ray.setFromCamera(pointer, this.camera);
      ray.layers.mask = this.camera.layers.mask;
      ray.params.Line.threshold = .04;
      if (this.cameraGizmo.visible && ray.intersectObject(this.cameraGizmo, true).length) { this.selectCamera(); return; }
      this.callbacks.onSelect?.(this.pick(ray, { precise: event.altKey }), { additive: event.shiftKey || event.ctrlKey || event.metaKey });
    });
  }

  // Neige (congères, traces) : fine et au ras du sol, elle se manque au rayon. Emprise de
  // l'élément (+15 cm) traversée par le rayon : distance d'entrée, ou null.
  snowCandidate(ray) {
    let best = null;
    const box = new THREE.Box3(), point = new THREE.Vector3();
    for (const holder of this.overlay?.root?.children ?? []) {
      if (!SNOW_TYPES.has(holder.userData.elementType) || !holder.visible) continue;
      box.setFromObject(holder).expandByScalar(.15);
      if (!ray.ray.intersectBox(box, point)) continue;
      const distance = point.distanceTo(ray.ray.origin);
      if (!best || distance < best.distance) best = { id: holder.userData.elementId, distance };
    }
    return best;
  }

  // precise : l'objet exact sous le curseur (Alt+clic) plutôt que son unité.
  pick(ray, { precise = false } = {}) {
    const visible = object => { for (let o = object; o; o = o.parent) if (!o.visible) return false; return true; };
    const hits = ray.intersectObjects(this.engine.scene.children, true)
      .filter(hit => !hit.object.isPoints && !hit.object.isSprite && !hit.object.isLine && visible(hit.object) && hit.object.material?.visible !== false);
    const effect = object => { for (let o = object; o; o = o.parent) if (isEffectObject(o.name)) return true; return false; };
    const snow = precise ? null : this.snowCandidate(ray);
    for (const hit of hits) {
      for (let object = hit.object; object; object = object.parent) {
        if (object.userData.elementId) return { kind: 'element', id: object.userData.elementId };
      }
      // Une congère traversée avant le sol ou un objet de base est prise.
      if (snow && snow.distance <= hit.distance) return { kind: 'element', id: snow.id };
      // Sapin de base : une instance d'un InstancedMesh par espèce, sélectionnée seule.
      if (hit.object.isInstancedMesh && hit.instanceId !== undefined && hit.object.name.startsWith('conifer:') && !insideOverlay(hit.object)) {
        const matrix = new THREE.Matrix4();
        hit.object.getMatrixAt(hit.instanceId, matrix);
        return { kind: 'tree', species: hit.object.name, stand: hit.object.userData.stand ?? 0, index: hit.instanceId, matrix: [...matrix.elements] };
      }
      // Brumes, ombres de contact, reflets : traversés par le clic (Alt+clic pour les atteindre).
      if (!precise && effect(hit.object)) continue;
      // Objet de base : unité compacte autour du maillage touché, adressée par sa cible.
      const unit = precise ? hit.object : this.selectionUnit(hit.object);
      const target = this.targetOf(unit);
      if (target) return { kind: 'base', name: target };
    }
    return snow ? { kind: 'element', id: snow.id } : null;
  }

  dispose() {
    this.gizmo.dispose(); this.orbit.dispose();
    this.engine.dispose();
  }
}
