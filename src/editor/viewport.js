// Vue 3D de l'éditeur : le moteur de l'application rend la scène (même rendu que l'app),
// l'éditeur y ajoute une caméra libre, la sélection et les poignées de transformation.
import { baseTreeKey } from '../base-trees.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { Engine } from '../engine.js';
import { isEffectObject } from '../scene-data.js';
import { HELPER_LAYER, baseChildren, isRenderable, listBaseObjects, resolveTarget, surfaceHeight, targetOf } from '../scene-overlay.js';
import { isBackdrop } from './backdrop.js';
import { freeSpot } from './free-spot.js';
import { installSteps } from './step-transform.js';
import { DEFAULT_CAMERA, createCameraGizmo, readCameraGizmo, setCameraGizmo } from './camera-gizmo.js';

const isHaze = material => !!material?.transparent && material.depthWrite === false && (material.blending === THREE.AdditiveBlending || material.opacity < .35);

// Le moteur lit ces réglages pendant sa construction : getters propres à l'éditeur.
const shared = { data: null, freeCamera: false };
const SNOW_TYPES = new Set(['snowdrift', 'tracks']);
// Objet rattaché à la surcharge de l'éditeur (éléments ajoutés) et non à la scène de base.
const insideOverlay = object => { for (let o = object; o; o = o.parent) if (o.name === 'scene-overlay') return true; return false; };
class EditorEngine extends Engine {
  // Un élément créé ou reconstruit apporte des matières neuves : leurs shaders sont compilés en
  // parallèle avant le dessin, au lieu de figer l'éditeur (15 s pour un horizon de montagnes).
  createOverlay(...args) {
    super.createOverlay(...args);
    const overlay = this.overlay;
    if (!overlay) return;
    const set = overlay.setElement.bind(overlay);
    overlay.setElement = spec => {
      const before = overlay.items.get(spec.id)?.built;
      const holder = set(spec);
      if (overlay.items.get(spec.id)?.built !== before) this.compileSoon();
      return holder;
    };
  }
  compileSoon() {
    if (this.compileQueued) return;
    this.compileQueued = true;
    // Après le geste en cours, avant la prochaine image.
    queueMicrotask(() => { this.compileQueued = false; if (!this.disposed && !this.baking) this.warmup(); });
  }
  get editing() { return true; }
  get sceneDataOverride() { return shared.data; }
  get freeCamera() { return shared.freeCamera; }
  set freeCamera(value) { shared.freeCamera = value; }
}

export class Viewport {
  constructor(canvas, { settings, data, onSelect, onContext, onTransformStart, onTransform, onTransformEnd, canTransform, onCameraChange, onError }) {
    this.canvas = canvas;
    this.callbacks = { onSelect, onContext, onTransformStart, onTransform, onTransformEnd, canTransform, onCameraChange };
    this.cameraView = null;
    shared.data = data;
    this.engine = new EditorEngine(canvas, settings, onError);
    this.camera = this.engine.camera;
    this.helpers = new THREE.Scene();
    this.orbit = new OrbitControls(this.camera, canvas);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = .12;
    this.seeFar();
    this.orbit.maxPolarAngle = Math.PI / 2 - .03;
    this.orbit.minDistance = .15;
    // Au-delà, le décor sort de la portée de la caméra et le vide apparaît autour.
    this.orbit.maxDistance = 90;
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
    this.gizmo.setSize(1.15);
    this.helpers.add(this.gizmo.getHelper());
    this.directionsOnly();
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
    // Le cube central agrandit selon le geste (droite ou haut) : la mesure d'origine, prise depuis le centre,
    // multipliait la taille au moindre mouvement.
    const pointer = { x: 0, y: 0 };
    let resize = null;
    for (const type of ['pointerdown', 'pointermove']) addEventListener(type, event => { pointer.x = event.clientX; pointer.y = event.clientY; }, { capture: true });
    this.gizmo.addEventListener('dragging-changed', event => {
      resize = event.value && this.gizmo.mode === 'scale' && this.gizmo.object ? { ...pointer, scale: this.gizmo.object.scale.clone() } : null;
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
      if (resize) {
        const scale = this.gizmo.object.scale;
        if (this.gizmo.axis === 'XYZ') {
          let factor = Math.exp((pointer.x - resize.x - (pointer.y - resize.y)) / 160);
          if (this.snapEnabled) factor = Math.round(factor / this.snapPrefs.scale) * this.snapPrefs.scale;
          scale.copy(resize.scale).multiplyScalar(THREE.MathUtils.clamp(factor, .05, 20));
        } else scale.set(Math.max(.05, Math.abs(scale.x)), Math.max(.05, Math.abs(scale.y)), Math.max(.05, Math.abs(scale.z)));
      }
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
      if (this.grid.visible) this.writeDepth(renderer, camera);
      // Vue depuis la caméra de la scène : son boîtier entoure l'œil et boucherait toute l'image.
      this.cameraGizmo.visible = this.cameraGizmo.position.distanceTo(camera.position) > .6;
      renderer.render(this.helpers, camera);
      renderer.autoClear = autoClear; renderer.toneMapping = toneMapping;
    };
    this.onResized = () => this.engine.resize();
    addEventListener('ed-resized', this.onResized);
    this.steps = installSteps(this);
    this.installPicking();
  }

  get overlay() { return this.engine.overlay; }

  // Profondeur de la scène seule, sans couleur : la grille passe ensuite derrière les murs et les meubles.
  writeDepth(renderer, camera) {
    const scene = this.engine.scene, hidden = [];
    this.depthOnly ??= new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    scene.traverseVisible(node => {
      if (node.isPoints || node.isSprite || node.isLine || (node.isMesh && node.material?.transparent)) hidden.push(node);
    });
    for (const node of hidden) node.visible = false;
    const { background, overrideMaterial } = scene, { autoUpdate } = renderer.shadowMap;
    scene.background = null; scene.overrideMaterial = this.depthOnly; renderer.shadowMap.autoUpdate = false;
    renderer.render(scene, camera);
    scene.background = background; scene.overrideMaterial = overrideMaterial; renderer.shadowMap.autoUpdate = autoUpdate;
    for (const node of hidden) node.visible = true;
  }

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
  // reframe : on ouvre une autre scène, la vue libre reprend son cadrage.
  apply(settings, data, { rebuild = false, reframe = false } = {}) {
    const previous = this.selection, extras = this.group.filter(item => item !== previous);
    this.select(null);
    shared.data = data;
    if (rebuild) this.engine.builtKey = null;
    else if (this.engine.overlay) {
      // Seuls les éléments changés sont reconstruits : « Annuler » ne fige plus une scène chargée.
      const overlay = this.engine.overlay;
      overlay.batch(() => overlay.sync(data));
      this.engine.shelterDirty = true;
      this.engine.renderer.shadowMap.needsUpdate = true;
    } else this.engine.createOverlay(this.engine.settings ?? settings, data);
    if (reframe) { this.restoreView(); shared.freeCamera = false; }
    this.engine.apply(settings);
    if (!rebuild) this.syncBaseTrees(data?.hiddenBase);
    if (reframe) {
      shared.freeCamera = true;
      this.orbit.target.copy(this.engine.cameraTarget);
      this.orbit.update();
    }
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
  // Seulement les directions X, Y, Z (et le cube central en taille) : les carrés de plan, le centre libre et
  // l'anneau d'écran se saisissaient par mégarde.
  directionsOnly() {
    const controls = this.gizmo._gizmo;
    for (const group of [controls.gizmo, controls.picker]) for (const mode of ['translate', 'rotate', 'scale']) {
      const unwanted = mode === 'translate' ? ['XY', 'YZ', 'XZ', 'XYZ'] : mode === 'rotate' ? ['E', 'XYZE'] : ['XY', 'YZ', 'XZ'];
      for (const handle of [...group[mode].children]) if (unwanted.includes(handle.name)) group[mode].remove(handle);
    }
  }
  // Réglages de confort choisis dans les paramètres : navigation, couleurs des repères, animation.
  setLook({ orbitSpeed, zoomSpeed, panSpeed, zoomToCursor, gridColor, selectionColor, arrival }) {
    this.orbitSpeed = orbitSpeed;
    if (!this.inside) Object.assign(this.orbit, { rotateSpeed: orbitSpeed, zoomToCursor });
    Object.assign(this.orbit, { zoomSpeed, panSpeed });
    this.arrivals = arrival;
    this.selectionColor = selectionColor;
    this.box.material.color.set(selectionColor);
    this.group.forEach((item, i) => { if (item === this.selection) this.boxes[i]?.material.color.set(selectionColor); });
    // La grille porte ses couleurs sur ses sommets : le matériau blanc les multiplie, on la recolore.
    const colors = this.grid.geometry.getAttribute('color'), tone = new THREE.Color(gridColor);
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, tone.r, tone.g, tone.b);
    colors.needsUpdate = true;
  }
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
    this.steps?.flush();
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
      const box = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color(this.group[i] === selection ? this.selectionColor ?? 0x9bd3c0 : 0x6a9fd8));
      box.visible = this.showBoxes;
      this.boxes.push(box); this.helpers.add(box);
    }
    if (selection.kind === 'base' && this.group.length === 1 && this.isFixed(selection.name, selection.object)) { this.boxes.forEach(box => { box.visible = false; }); return; }
    // Un élément verrouillé se choisit mais n'a pas de poignée.
    if (this.group.some(item => item.kind === 'element' && this.isLocked?.(item.id))) return;
    if (this.group.length > 1) {
      const center = new THREE.Vector3();
      this.group.forEach(item => center.add(item.object.getWorldPosition(new THREE.Vector3())));
      this.pivot.position.copy(center.divideScalar(this.group.length));
      this.pivot.quaternion.identity(); this.pivot.scale.set(1, 1, 1);
      this.pivot.updateMatrixWorld(true);
      this.gizmo.attach(this.pivot);
    } else {
      this.gizmo.attach(selection.object);
    }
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
    const lean = mesh.userData.lean, removed = mesh.userData.removed ??= new Map();
    if (hidden) {
      if (!removed.has(item.index)) {
        const current = new THREE.Matrix4();
        mesh.getMatrixAt(item.index, current);
        removed.set(item.index, item.matrix ?? current.toArray());
      }
      mesh.setMatrixAt(item.index, new THREE.Matrix4().makeScale(0, 0, 0));
      if (lean) { lean[item.index * 2] = 0; lean[item.index * 2 + 1] = 0; }
    } else {
      const matrix = removed.get(item.index) ?? item.matrix;
      if (!matrix) return;
      removed.delete(item.index);
      mesh.setMatrixAt(item.index, new THREE.Matrix4().fromArray(matrix));
      if (lean) { lean[item.index * 2] = matrix[4]; lean[item.index * 2 + 1] = matrix[6]; }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  // Sapins de base retirés ou rétablis (annuler, avant / après) : seules les instances concernées changent.
  syncBaseTrees(list = []) {
    const back = [];
    this.engine.scene?.traverse(object => {
      if (!object.isInstancedMesh || !object.userData.removed || insideOverlay(object)) return;
      const stand = object.userData.stand ?? 0;
      for (const index of object.userData.removed.keys()) {
        const item = { species: object.name, stand, index };
        if (!list.some(entry => baseTreeKey(entry) === baseTreeKey(item))) back.push(item);
      }
    });
    for (const item of back) this.setBaseTreeHidden(item, false);
    for (const item of list) this.setBaseTreeHidden(item, true);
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

  // Caméra posée dans la pièce du bas, dos au mur avant ; leaveHouse rend la vue d'où l'on venait.
  enterHouse(id, plan, floor = 0) {
    const holder = this.houseHolder(id);
    const block = plan?.blocks[0];
    if (!holder || !block) return;
    this.restoreView();
    this.outside ??= { position: this.camera.position.clone(), target: this.orbit.target.clone(), fov: this.camera.fov };
    this.inside = id; this.insideFloor = floor; this.insideLevel = floor * block.height / block.floors;
    const level = block.height / block.floors, at = (x, y, z) => holder.localToWorld(new THREE.Vector3(block.x + x, floor * level + y, block.z + z));
    holder.updateWorldMatrix(true, false);
    // Caméra du côté gauche, hors des cloisons qui partagent la largeur au milieu.
    const x = plan.interior.partitions ? -block.width / (2 * (plan.interior.partitions + 1)) * plan.interior.partitions : 0;
    // Yeux d'une personne debout.
    this.camera.position.copy(at(x, Math.min(level * .8, 1.65), block.depth / 2 - .35));
    // Cible tout près de l'œil : glisser fait regarder autour de soi, la molette fait avancer.
    const ahead = at(x, Math.min(level * .4, .9), -block.depth * .2).sub(this.camera.position).normalize();
    this.orbit.target.copy(this.camera.position).addScaledVector(ahead, .05);
    Object.assign(this.orbit, { minDistance: .02, maxDistance: .06, maxPolarAngle: Math.PI * .85, enableZoom: false, enablePan: false, rotateSpeed: -.35 });
    this.camera.near = .03; this.camera.fov = 68; this.camera.updateProjectionMatrix();
    this.orbit.update();
    // Molette : avancer ou reculer, sans traverser les murs.
    this.walk ??= event => {
      if (!this.inside) return;
      event.preventDefault();
      const house = this.houseHolder(this.inside);
      if (!house) return;
      const forward = this.orbit.target.clone().sub(this.camera.position).setY(0).normalize();
      const next = house.worldToLocal(this.camera.position.clone().addScaledVector(forward, -Math.sign(event.deltaY) * .25));
      const { bounds } = this;
      next.x = Math.max(bounds.x0, Math.min(bounds.x1, next.x)); next.z = Math.max(bounds.z0, Math.min(bounds.z1, next.z));
      const move = house.localToWorld(next).sub(this.camera.position);
      this.camera.position.add(move); this.orbit.target.add(move); this.orbit.update();
    };
    // Un mur retiré laisse sortir la caméra par ce côté.
    const gone = side => plan.interior.removed?.includes(side), far = 30;
    this.bounds = { x0: block.x - block.width / 2 + (gone('left') ? -far : .3), x1: block.x + block.width / 2 - (gone('right') ? -far : .3),
      z0: block.z - block.depth / 2 + (gone('back') ? -far : .3), z1: block.z + block.depth / 2 - (gone('front') ? -far : .3) };
    this.canvas.addEventListener('wheel', this.walk, { passive: false });
  }
  houseHolder(id) { return this.overlay?.root.children.find(item => item.userData.elementId === id); }
  leaveHouse() {
    const view = this.outside;
    this.outside = null; this.inside = null;
    if (this.walk) this.canvas.removeEventListener('wheel', this.walk);
    if (!view) return;
    Object.assign(this.orbit, { minDistance: .15, maxDistance: 90, maxPolarAngle: Math.PI / 2 - .03, enableZoom: true, enablePan: true, rotateSpeed: this.orbitSpeed ?? 1 });
    this.camera.position.copy(view.position); this.orbit.target.copy(view.target);
    this.camera.near = .1; this.camera.fov = view.fov; this.camera.updateProjectionMatrix();
    this.orbit.update();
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
  dropPoint({ avoid = false, wall = false } = {}) {
    if (this.inside) { const spot = this.roomPoint({ avoid, wall }); if (spot) return spot; }
    const spot = avoid && !wall ? this.openSpot() : null;
    if (spot) return spot.toArray().map(v => Math.round(v * 100) / 100);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const round = point => point.toArray().map(v => Math.round(v * 100) / 100);
    const scene = this.engine.scene, overlay = this.overlay?.root;
    const visible = object => { for (let o = object; o; o = o.parent) if (!o.visible || o === overlay) return false; return true; };
    // Pour un élément mural, les briques et pierres répétées comptent aussi : sinon le rayon traverse la cheminée.
    const hit = ray.intersectObjects(scene.children, true).find(item => item.object.isMesh && (wall || !item.object.isInstancedMesh) && visible(item.object) &&
      !(item.object.material?.transparent && item.object.material.opacity < .9) && item.distance < 60);
    let point = hit ? hit.point.clone() : null;
    if (hit) {
      const normal = hit.face?.normal?.clone().transformDirection(hit.object.matrixWorld);
      if (!normal || normal.y < .6) point.addScaledVector(ray.ray.direction, -.5);
      else if (!avoid) return round(point);
      else return round(this.clearOfElements(point));
    }
    if (!point) point = this.orbit.target.clone();
    const y = surfaceHeight(scene, point.x, point.z, point.y + .5, overlay);
    // Pièce pas encore chargée : le rayon descend jusqu'au paysage lointain ; on reste au sol.
    point.y = y === null || y === undefined || y < -3 ? 0 : y;
    return round(avoid ? this.clearOfElements(point) : point);
  }

  // À l'intérieur d'une maison, l'objet se pose dans la pièce : sur le plancher ou le meuble visé, jamais dehors.
  roomPoint({ avoid = false, wall = false } = {}) {
    const house = this.houseHolder(this.inside);
    if (!house || !this.bounds) return null;
    const ray = new THREE.Raycaster(), solid = hit => hit.object.isMesh && !hit.object.userData.glass && !(hit.object.material?.transparent && hit.object.material.opacity < .9);
    ray.setFromCamera(new THREE.Vector2(0, wall ? 0 : -.4), this.camera);
    const hit = ray.intersectObjects([house, ...this.overlay.root.children.filter(item => item !== house && item.visible)], true).find(solid);
    const normal = hit?.face?.normal.clone().transformDirection(hit.object.matrixWorld);
    let point = hit?.point.clone() ?? this.camera.position.clone().addScaledVector(this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize(), 2);
    if (wall && hit) point.addScaledVector(ray.ray.direction, -.04);
    house.updateWorldMatrix(true, false);
    const floor = house.localToWorld(new THREE.Vector3(0, this.insideLevel, 0)).y;
    if (!wall && (!hit || normal.y < .6)) point.y = floor + .04;
    const clamped = house.worldToLocal(point.clone()), { bounds } = this;
    clamped.x = Math.max(bounds.x0, Math.min(bounds.x1, clamped.x)); clamped.z = Math.max(bounds.z0, Math.min(bounds.z1, clamped.z));
    point = house.localToWorld(clamped);
    if (avoid && !wall && point.y < floor + .1) point = this.clearOfElements(point).setY(point.y);
    return point.toArray().map(v => Math.round(v * 100) / 100);
  }

  // Premier sol (ou dessus de meuble) dégagé, du centre de la vue vers le bas : un point coincé
  // contre un mur ou dans le foyer d'une cheminée est écarté au profit d'un point plus proche.
  openSpot() {
    const ray = new THREE.Raycaster(), overlay = this.overlay?.root;
    const solid = item => {
      const object = item.object, material = [object.material].flat()[0];
      if (!object.isMesh || !material || material.blending === THREE.AdditiveBlending || (material.transparent && material.opacity < .9)) return false;
      for (let o = object; o; o = o.parent) if (!o.visible || o === overlay) return false;
      return true;
    };
    const first = () => ray.intersectObjects(this.engine.scene.children, true).find(solid);
    const ahead = this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
    for (const y of [0, -.3, -.45, -.6, -.75]) {
      ray.setFromCamera(new THREE.Vector2(0, y), this.camera);
      ray.far = 60;
      const hit = first();
      const normal = hit?.face?.normal.clone().transformDirection(hit.object.matrixWorld);
      if (!hit || normal.y < .6) continue;
      // Il faut de la place derrière : environ la moitié d'un grand meuble.
      ray.set(hit.point.clone().add(new THREE.Vector3(0, .35, 0)), ahead);
      ray.far = 1.1;
      if (first()) continue;
      return this.clearOfElements(hit.point.clone());
    }
    return null;
  }

  // Décale le point visé s'il tombe dans un élément déjà posé (les très grands, guirlandes au loin
  // ou traces, ne comptent pas).
  clearOfElements(point) {
    const boxes = [];
    for (const holder of this.overlay?.root?.children ?? []) {
      // Une maison n'est pas un obstacle : on doit pouvoir poser dedans.
      if (!holder.visible || holder.userData.elementType === 'house' || holder.userData.elementType === 'customhouse') continue;
      const box = new THREE.Box3().setFromObject(holder, false);
      if (box.isEmpty() || box.max.x - box.min.x > 3 || box.max.z - box.min.z > 3 || box.max.y - box.min.y < .05) continue;
      boxes.push({ minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z });
    }
    const [rightX, , rightZ] = this.camera.matrixWorld.elements;
    const [x, z] = freeSpot([point.x, point.z], boxes, [rightX, rightZ]);
    if (x === point.x && z === point.z) return point;
    const y = surfaceHeight(this.engine.scene, x, z, point.y + .5, this.overlay?.root);
    return new THREE.Vector3(x, y === null || y === undefined || y < -3 ? point.y : y, z);
  }

  installPicking() {
    let down = null;
    // Un clic sur une flèche sans bouger ne doit pas désélectionner : la poignée a déjà noté son axe.
    this.canvas.addEventListener('pointerdown', event => { down = this.gizmo.enabled && this.gizmo.axis ? null : [event.clientX, event.clientY, event.button]; });
    this.canvas.addEventListener('contextmenu', event => event.preventDefault());
    this.canvas.addEventListener('pointerup', event => {
      const moved = !down || Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 6, button = down?.[2];
      down = null;
      if (moved || this.gizmo.dragging) return;
      // Clic droit sans glisser : menu d'actions (le glisser déplace toujours la vue).
      if (button === 2) { if (!this.clickTool) this.callbacks.onContext?.(this.hitAt(event), event); return; }
      if (button !== 0) return;
      // Outil actif (guirlande point par point) : le clic lui revient, sans changer la sélection.
      if (this.clickTool) { this.clickTool(event); return; }
      const hit = this.hitAt(event);
      if (hit?.kind === 'camera') { this.selectCamera(); return; }
      this.callbacks.onSelect?.(hit, { additive: event.shiftKey || event.ctrlKey || event.metaKey });
    });
  }

  // Recul : sans cela le brouillard, réglé pour quelques mètres, noyait tout le décor dans le noir. Sa densité
  // diminue au-delà de 18 m de la cible (vue de l'éditeur seulement), et le lointain n'est plus coupé.
  seeFar() {
    const { scene, camera } = this.engine;
    camera.far = 400; camera.updateProjectionMatrix();
    let base = 0, set = null;
    const previous = scene.onBeforeRender;
    scene.onBeforeRender = (...args) => {
      previous?.apply(scene, args);
      const fog = scene.fog;
      if (!fog?.isFogExp2 || args[2] !== camera) return;
      if (fog.density !== set) base = fog.density;
      set = base * Math.min(1, 18 / Math.max(1, camera.position.distanceTo(this.orbit.target)));
      fog.density = set;
    };
  }

  // Ce qui se trouve sous le pointeur : la caméra du précalcul, un objet, ou rien.
  hitAt(event) {
    const pointer = new THREE.Vector2(), ray = new THREE.Raycaster(), rect = this.canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
    ray.setFromCamera(pointer, this.camera);
    ray.layers.mask = this.camera.layers.mask;
    ray.params.Line.threshold = .04;
    if (this.cameraGizmo.visible && ray.intersectObject(this.cameraGizmo, true).length) return { kind: 'camera' };
    return this.pick(ray, { precise: event.altKey });
  }

  // Point de la scène sous le pointeur (dépôt d'une carte glissée) ; sans surface touchée, à la hauteur du point visé.
  pointAt(event) {
    const rect = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1), this.camera);
    ray.far = 80;
    const hit = ray.intersectObjects(this.engine.scene.children, true).find(item => {
      const material = [item.object.material].flat()[0];
      if (!item.object.isMesh || !material || (material.transparent && material.opacity < .9)) return false;
      for (let o = item.object; o; o = o.parent) if (!o.visible) return false;
      return true;
    });
    const point = hit?.point.clone() ?? ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.orbit.target.y), new THREE.Vector3()) ?? this.orbit.target.clone();
    // Sur un mur : légèrement devant lui.
    const normal = hit?.face?.normal.clone().transformDirection(hit.object.matrixWorld);
    if (normal && Math.abs(normal.y) < .6) point.addScaledVector(normal, .05);
    return point.toArray().map(v => Math.round(v * 100) / 100);
  }

  // Objet posé : il descend à sa place et grandit un instant, pour qu'on voie où il est arrivé.
  arrive(holder) {
    if (!holder || this.arrivals === false || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const scale = holder.scale.clone(), y = holder.position.y, start = performance.now();
    const step = now => {
      const k = Math.min(1, (now - start) / 420), e = 1 - (1 - k) ** 3;
      // Un réglage fait pendant la chute a reconstruit l'élément : rien à remettre.
      if (!holder.parent) return;
      holder.scale.copy(scale).multiplyScalar(.6 + .4 * e);
      holder.position.y = y + (1 - e) * .5;
      if (!this.engine.running) this.engine.renderStill?.();
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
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

  // Sol, mur, plafond : son apparence se règle, mais il n'a ni poignée ni barre de placement.
  isFixed(target, object) { return isBackdrop(target, new THREE.Box3().setFromObject(object, false).getSize(new THREE.Vector3()).toArray()); }

  // precise : l'objet exact sous le curseur (Alt+clic) plutôt que son unité.
  pick(ray, { precise = false } = {}) {
    const visible = object => { for (let o = object; o; o = o.parent) if (!o.visible) return false; return true; };
    const hits = ray.intersectObjects(this.engine.scene.children, true)
      .filter(hit => !hit.object.isPoints && !hit.object.isSprite && !hit.object.isLine && visible(hit.object) && hit.object.material?.visible !== false
        // Les vitres claires se traversent : on clique ce qui est dans la maison. Alt+clic les atteint.
        && (precise || !hit.object.userData.glass)
        // Halos, fumées et rayons du décor ne volent pas le clic à l'objet qui est derrière.
        && (precise || insideOverlay(hit.object) || !isHaze([hit.object.material].flat()[0])));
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
      // Sol, murs, plafond : la neige posée dessus passe avant eux.
      if (target && !precise && snow && this.isFixed(target, unit)) return { kind: 'element', id: snow.id };
      if (target) return { kind: 'base', name: target };
    }
    return snow ? { kind: 'element', id: snow.id } : null;
  }

  dispose() {
    removeEventListener('ed-resized', this.onResized);
    this.gizmo.dispose(); this.orbit.dispose();
    this.engine.dispose();
  }
}
