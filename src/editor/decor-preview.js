// Aperçu d'un élément du décor : une instance du moteur de l'application, caméra orbitale, et de quoi
// photographier chaque modèle. createPreview(stage, { onError, onBuilt })
import { followGestures } from './pointer.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Box3, Vector3 } from 'three';
import { Engine } from '../engine.js';
import { sceneDataFor } from '../scene-registry.js';
import { COMPONENT_FAMILIES } from '../component-models.js';
import { el } from './fields.js';
import './tree-editor.css';

// Familles du foyer : zone de la cheminée à cadrer.
const HEARTH_ZONES = { hearthModel: { zoom: .75 }, candleModel: { zoom: .6, lift: .9 }, garlandModel: { zoom: .55, lift: .6 }, logModel: { zoom: .45, lift: -1.2 }, flameModel: { zoom: .45, lift: -1.2 } };

// ——— Aperçu : une instance du moteur de l'application, caméra orbitale ———
const previewShared = { settings: null };
class PreviewEngine extends Engine {
  get freeCamera() { return !!this.free; }
  set freeCamera(value) { this.free = value; }
  // Les éléments de la scène JSON restent, mais ses réglages ne doivent pas écraser le modèle étudié.
  get sceneDataOverride() {
    const data = previewShared.settings ? sceneDataFor(previewShared.settings) : null;
    if (!data?.settings) return data;
    const settings = Object.fromEntries(Object.entries(data.settings).filter(([key]) => !(key in COMPONENT_FAMILIES) && key !== 'decorParams' && key !== 'decorOverrides'));
    return { ...data, settings };
  }
}

export function createPreview(stage, { onError, onBuilt }) {
  const canvas = el('canvas', { className: 'te-canvas' });
  stage.prepend(canvas);
  let engine = null, orbit = null, running = false;

  function sceneView() {
    engine.free = false;
    engine.apply(engine.requested);
    engine.free = true;
    orbit.target.copy(engine.cameraTarget); orbit.update();
  }
  function create(settings) {
    previewShared.settings = settings;
    try { engine = new PreviewEngine(canvas, settings, message => onError(message)); }
    catch (error) { engine = null; onError(error.message); console.error(error); return false; }
    orbit = new OrbitControls(engine.camera, canvas);
    followGestures(orbit, engine.camera, canvas);
    orbit.enableDamping = true; orbit.dampingFactor = .12;
    orbit.minDistance = .4; orbit.maxDistance = 40;
    orbit.addEventListener('change', () => { if (!engine.running) engine.render(); });
    engine.afterRender = () => { if (engine.free) orbit.update(); };
    engine.free = true;
    orbit.target.copy(engine.cameraTarget); orbit.update();
    engine.setRunning(running);
    return true;
  }

  // Objet 3D de la variante `base` d'une famille : nommé comme la base, parmi des frères nommés comme les autres choix.
  function findComponent(family, base) {
    const choices = Object.keys(COMPONENT_FAMILIES[family].presets);
    let found = null;
    engine.scene.traverse(object => {
      if (found || object.name !== base || !object.parent) return;
      if (!object.parent.children.some(child => child !== object && choices.includes(child.name))) return;
      for (let node = object; node; node = node.parent) if (!node.visible) return;
      found = object;
    });
    return found;
  }

  return {
    get ready() { return !!engine; },
    get visible() { return canvas.clientWidth > 0 && canvas.clientHeight > 0 && canvas.isConnected; },
    // Applique des réglages ; un changement de scène (ou reframe) replace la caméra de la scène.
    show(settings, { reframe = false } = {}) {
      const start = performance.now();
      if (!engine) { if (!create(settings)) return false; }
      else {
        const sceneChanged = settings.scene !== engine.settings.scene;
        previewShared.settings = settings;
        if (sceneChanged || reframe) engine.free = false;
        try { engine.apply(settings); }
        catch (error) { onError(error.message); console.error(error); return false; }
        finally { engine.free = true; }
        if (sceneChanged || reframe) { orbit.target.copy(engine.cameraTarget); orbit.update(); }
      }
      onBuilt?.(performance.now() - start);
      return true;
    },
    // Cadre le composant s'il est identifiable dans la scène, sinon reprend la vue de la scène.
    frame(family, base) {
      if (!engine) return false;
      const object = base && base !== 'none' ? findComponent(family, base) : null;
      const box = object ? new Box3().setFromObject(object, true) : null;
      const size = box && !box.isEmpty() ? box.getSize(new Vector3()).length() : 0;
      const direction = () => engine.camera.position.clone().sub(orbit.target).normalize();
      if (object && size && size < 25) {
        const center = box.getCenter(new Vector3()), dir = direction();
        orbit.target.copy(center);
        engine.camera.position.copy(center).addScaledVector(dir, Math.max(1.1, size * 1.5));
      } else if (HEARTH_ZONES[family]) {
        // Composants du foyer sans variantes nommées : vue de la scène (cadrée sur la cheminée), rapprochée.
        sceneView();
        const zone = HEARTH_ZONES[family], distance = engine.camera.position.distanceTo(orbit.target), dir = direction();
        if (zone.lift) orbit.target.y = Math.max(.4, orbit.target.y + zone.lift);
        engine.camera.position.copy(orbit.target).addScaledVector(dir, distance * zone.zoom);
      } else { sceneView(); return false; }
      orbit.update();
      if (!engine.running) engine.render();
      return true;
    },
    sceneView() { if (engine) sceneView(); },
    // Place à l'écran des objets visibles dont le nom correspond : [x, y, hauteur] en fractions, ou null.
    locate(pattern) {
      if (!engine) return null;
      const box = new Box3();
      engine.scene.updateMatrixWorld(true);
      engine.scene.traverseVisible(object => { if (pattern.test(object.name)) box.expandByObject(object); });
      if (box.isEmpty()) return null;
      engine.camera.updateMatrixWorld();
      const corners = [0, 1, 2, 3, 4, 5, 6, 7].map(i => new Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(engine.camera));
      const xs = corners.map(v => (v.x + 1) / 2), ys = corners.map(v => (1 - v.y) / 2);
      const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const side = Math.max(bottom - top, (right - left) * canvas.width / canvas.height) * 1.25;
      return [(left + right) / 2, (top + bottom) / 2, Math.max(.12, Math.min(1, side))];
    },
    // Vignette carrée d'une partie de la vue (centre [x, y] et hauteur, en fractions ; tout le centre sinon). Rendu puis copie dans la même tâche : le tampon est encore là.
    async capture(size = 240, [x, y, zoom] = [.5, .5, 1]) {
      if (!engine) return '';
      await engine.textures.ready?.();
      await new Promise(requestAnimationFrame);
      if (!engine) return '';
      engine.render();
      const side = Math.min(canvas.width, canvas.height) * zoom, picture = document.createElement('canvas');
      picture.width = picture.height = size;
      const inside = (center, total) => Math.max(0, Math.min(total - side, center * total - side / 2));
      picture.getContext('2d').drawImage(canvas, inside(x, canvas.width), inside(y, canvas.height), side, side, 0, 0, size, size);
      return picture.toDataURL('image/webp', .86);
    },
    setRunning(value) {
      running = value;
      if (engine && engine.running !== value) engine.setRunning(value);
    },
    dispose() { orbit?.dispose(); engine?.dispose(); engine = null; canvas.remove(); }
  };
}
