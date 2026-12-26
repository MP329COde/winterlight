// Objet 3D d'une recette pour three.js, et son image seule (aperçu demandé par l'IA).
import * as THREE from 'three';
import { FINISHES, TEXTURE_SIZE, boxUv, finishPixels } from '../finishes.js';
import { PART_DEFAULTS, buildPartGeometry, isDoubleSided, partMatrices } from '../model-parts.js';

const finishMaps = new Map();
// Textures partagées entre les aperçus (les pixels sont les mêmes que dans le .glb).
function finishTextures(name) {
  if (!finishMaps.has(name)) {
    const pixels = finishPixels(name);
    const make = (rgb, srgb) => {
      const data = new Uint8Array(TEXTURE_SIZE * TEXTURE_SIZE * 4).fill(255);
      for (let i = 0; i < TEXTURE_SIZE * TEXTURE_SIZE; i++) data.set(rgb.subarray(i * 3, i * 3 + 3), i * 4);
      const map = new THREE.DataTexture(data, TEXTURE_SIZE, TEXTURE_SIZE);
      map.wrapS = map.wrapT = THREE.RepeatWrapping; map.magFilter = THREE.LinearFilter;
      map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 8;
      if (srgb) map.colorSpace = THREE.SRGBColorSpace;
      map.needsUpdate = true;
      return map;
    };
    finishMaps.set(name, { map: make(pixels.color, true), normalMap: make(pixels.normal, false) });
  }
  return finishMaps.get(name);
}

// Un maillage par copie ; userData.part = rang de la pièce, userData.copy = rang de la copie.
export function recipeGroup(recipe) {
  const group = new THREE.Group();
  recipe.parts.forEach((part, index) => {
    const p = { ...PART_DEFAULTS, ...part };
    let geometry = buildPartGeometry(part);
    if (part.finish) {
      geometry.setAttribute('uv', new THREE.BufferAttribute(boxUv(geometry.getAttribute('position').array, geometry.getAttribute('normal').array, FINISHES[part.finish].size), 2));
    }
    const material = new THREE.MeshStandardMaterial({
      color: p.color, roughness: p.roughness, metalness: p.metalness, emissive: p.emissive,
      emissiveIntensity: p.emissive === '#000000' ? 0 : p.emissiveIntensity, side: isDoubleSided(part) ? THREE.DoubleSide : THREE.FrontSide,
      ...(part.finish ? finishTextures(part.finish) : {}),
      ...(p.opacity < 1 ? { transparent: true, opacity: p.opacity, depthWrite: false } : {})
    });
    partMatrices(part).forEach((matrix, copy) => {
      const mesh = new THREE.Mesh(geometry, material);
      matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData = { part: index, copy };
      group.add(mesh);
    });
  });
  return group;
}

export function disposeGroup(group) {
  group?.traverse(child => {
    child.geometry?.dispose();
    [child.material].flat().forEach(material => material?.dispose());
  });
  group?.removeFromParent();
}

export function addStudioLights(scene) {
  scene.add(new THREE.HemisphereLight('#dfe8ff', '#4a3a2c', 1.6));
  const key = new THREE.DirectionalLight('#fff1dc', 2.2);
  key.position.set(2.5, 4, 3);
  const rim = new THREE.DirectionalLight('#9db8ff', 1);
  rim.position.set(-3, 2, -2.5);
  scene.add(key, rim);
}

// Place la caméra de trois quarts, objet entier à l'image.
export function frameObject(camera, object, target = new THREE.Vector3()) {
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) box.set(new THREE.Vector3(-.5, 0, -.5), new THREE.Vector3(.5, 1, .5));
  box.getCenter(target);
  const radius = Math.max(.05, box.getSize(new THREE.Vector3()).length() / 2);
  const distance = radius / Math.sin(camera.fov * Math.PI / 360) * 1.15 / Math.min(1, camera.aspect);
  camera.position.copy(target).add(new THREE.Vector3(.7, .5, 1).normalize().multiplyScalar(distance));
  camera.near = distance / 100; camera.far = distance * 20;
  camera.updateProjectionMatrix();
  camera.lookAt(target);
  return target;
}

// Quatre vues sur une seule image : trois quarts, face, côté droit, dessus.
export function recipePicture(recipe, size = 1024) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  try {
    renderer.setSize(size, size, false);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#5b6470');
    addStudioLights(scene);
    const group = recipeGroup(recipe);
    scene.add(group);
    const camera = new THREE.PerspectiveCamera(30, 1, .01, 100), target = new THREE.Vector3(), half = size / 2;
    frameObject(camera, group, target);
    const distance = camera.position.distanceTo(target);
    const views = [[.7, .5, 1], [0, 0, 1], [1, 0, 0], [0, 1, .001]];
    renderer.setScissorTest(true);
    views.forEach((direction, i) => {
      const x = (i % 2) * half, y = i < 2 ? half : 0;
      renderer.setViewport(x, y, half, half); renderer.setScissor(x, y, half, half);
      camera.position.copy(target).add(new THREE.Vector3(...direction).normalize().multiplyScalar(distance));
      camera.lookAt(target);
      renderer.render(scene, camera);
    });
    const data = renderer.domElement.toDataURL('image/jpeg', .9).split(',')[1];
    disposeGroup(group);
    return { mime: 'image/jpeg', data };
  } finally { renderer.dispose(); renderer.forceContextLoss(); }
}
