// Vignettes du catalogue : un seul moteur de rendu hors écran, qui photographie les modèles un par un.
import * as THREE from 'three';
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

export function createPhotographer(engine) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = .95;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, .01, 200);
  const pmrem = new THREE.PMREMGenerator(renderer), studio = new RoomEnvironment(), environment = pmrem.fromScene(studio, .04);
  studio.dispose?.(); pmrem.dispose();
  scene.environment = environment.texture; scene.environmentIntensity = .55;
  const key = new THREE.DirectionalLight('#fff1dc', 2.4), rim = new THREE.DirectionalLight('#9db8ff', 1.1);
  key.position.set(2.5, 4, 3); rim.position.set(-3, 2, -2.5);
  scene.add(key, rim, new THREE.HemisphereLight('#dfe8ff', '#4a3a2c', .7));
  const direction = new THREE.Vector3(), target = new THREE.Vector3(), size = new THREE.Vector3();

  return {
    // Image d'un modèle { type, params } → Promise<Blob>.
    async shoot({ type, params }) {
      const spec = { id: 'vignette', type, params: { ...ELEMENT_TYPES[type].defaults, ...params } };
      const context = { textures: engine.textures, get settings() { return engine.settings; } };
      const built = builders[type](spec, context), object = built.object;
      let restore = null;
      try {
        await engine.textures.ready?.();
        built.apply?.(engine.settings);
        built.animate?.(1.3, { ...engine.settings, wind: 0 });
        // Les lampes propres au modèle changeraient les programmes à chaque vignette : l'éclairage reste celui du studio.
        object.traverse(child => { if (child.isLight) child.visible = false; });
        const box = visibleBounds(object);
        box.getCenter(target); box.getSize(size);
        // Objets plats (portes, vitres, couronnes) presque de face, objets posés de trois quarts, sols de plus haut.
        const flat = size.z < Math.max(size.x, size.y) * .3, floor = size.y < Math.max(size.x, size.z) * .15;
        direction.set(flat ? .28 : .62, floor ? 1.1 : flat ? .12 : .38, 1).normalize();
        const radius = Math.max(.03, size.length() / 2), distance = radius / Math.sin(camera.fov * Math.PI / 360) * 1.02;
        camera.position.copy(target).addScaledVector(direction, distance);
        camera.near = distance / 50; camera.far = distance * 10; camera.updateProjectionMatrix(); camera.lookAt(target);
        scene.add(object);
        restore = tameLights(object);
        renderer.render(scene, camera);
        return await new Promise(done => renderer.domElement.toBlob(done, 'image/webp', .86));
      } finally { restore?.(); object.removeFromParent(); built.dispose(); }
    },
    dispose() { environment.dispose(); renderer.dispose(); renderer.forceContextLoss(); }
  };
}
