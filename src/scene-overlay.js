// Application d'une scène décrite en données (content/scenes/<id>.json) à la scène 3D :
// éléments ajoutés (sapins, cadeaux, bougies, lumières, formes, modèles glTF), objets de
// base masqués ou déplacés, et studio vide pour les fonds créés de zéro.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createDecoratedTree, treeDetail } from './christmas-tree.js';
import { createGifts } from './christmas-tree-scene.js';
import { createConiferForest } from './conifer.js';
import { TREE_MODELS } from './tree-models.js';
import { ELEMENT_TYPES } from './scene-data.js';
import { buildSnowTracks } from './snow-tracks.js';
import { snowDepthUniforms, snowRise } from './snow-accumulation.js';
import { propBuilders } from './props.js';

const OVERLAY = 'scene-overlay';

// Modèles livrés : inclus dans le build par Vite. En développement (éditeur), un modèle
// tout juste importé est servi directement depuis le dossier du projet.
const shippedModels = import.meta.env
  ? import.meta.glob('/content/models/*.{glb,gltf}', { eager: true, query: '?url&no-inline', import: 'default' }) : {};
// Modèles des créations installées depuis la bibliothèque : chemin content/models/… → URL.
const libraryModels = new Map();
export function registerLibraryModel(path, url) { libraryModels.set(path, url); }
export function modelUrl(path) {
  return shippedModels[`/${path}`] ?? libraryModels.get(path) ?? (import.meta.env?.DEV ? `/${path}` : null);
}

const tmpColor = new THREE.Color();
function srgb(hex) { return new THREE.Color().setStyle(hex, THREE.SRGBColorSpace); }

function buildMaterial(params, textures) {
  const set = params.texture && params.texture !== 'none'
    ? textures.pbr(params.texture, {}, [params.textureRepeat, params.textureRepeat]) : {};
  const material = new THREE.MeshStandardMaterial({
    ...set, color: srgb(params.color), roughness: params.roughness, metalness: params.metalness,
    emissive: srgb(params.emissive), emissiveIntensity: params.emissiveIntensity,
    transparent: params.opacity < 1, opacity: params.opacity, side: params.shape === 'plane' ? THREE.DoubleSide : THREE.FrontSide
  });
  return material;
}

function primitiveGeometry(shape) {
  // Origine au pied de la forme : elle se pose directement sur le sol.
  switch (shape) {
    case 'sphere': return new THREE.SphereGeometry(.5, 48, 32).translate(0, .5, 0);
    case 'cylinder': return new THREE.CylinderGeometry(.5, .5, 1, 48).translate(0, .5, 0);
    case 'cone': return new THREE.ConeGeometry(.5, 1, 48).translate(0, .5, 0);
    case 'plane': return new THREE.PlaneGeometry(1, 1).translate(0, .5, 0);
    case 'torus': return new THREE.TorusGeometry(.4, .1, 24, 64).translate(0, .5, 0);
    default: return new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0);
  }
}

function disposeObject(object, keep = new Set()) {
  object.traverse(child => {
    if (child.isInstancedMesh) child.dispose();
    if (child.geometry && !keep.has(child.geometry)) child.geometry.dispose();
    const materials = Array.isArray(child.material) ? child.material : child.material ? [child.material] : [];
    materials.forEach(material => { if (!keep.has(material)) material.dispose(); });
    if (child.isLight) child.shadow?.dispose();
  });
}

function shadows(object, cast = true) {
  object.traverse(child => { if (child.isMesh) { child.castShadow = cast; child.receiveShadow = true; } });
}

// Lu à chaque construction : l'éditeur met TREE_MODELS à jour à chaud (modèles créés sans rechargement).
const isInterior = id => TREE_MODELS.some(model => model.id === id && model.interior);

// Fabriques : chacune renvoie { object, apply?(settings), animate?(time, settings), dispose() }.
const builders = {
  tracks: spec => buildSnowTracks(spec),
  ...propBuilders,
  tree(spec, { textures, settings }) {
    const p = spec.params;
    const model = isInterior(p.model) ? p.model : 'nordmann';
    const tree = createDecoratedTree({ textures, quality: treeDetail(settings), modelName: model, height: p.height,
      palette: p.palette, lightColor: p.lightColor, bulbs: p.bulbs });
    const local = s => ({ ...s, treeModel: model, ornamentPalette: p.palette, lightColor: p.lightColor,
      lights: p.lights && s.lights !== false, treeOrnaments: p.ornaments, treeSnow: p.snow });
    return {
      object: tree.root,
      apply: s => tree.apply(local(s)),
      animate: (time, s) => tree.animate(time, s.lightAnimation, 1),
      dispose: () => disposeObject(tree.root)
    };
  },
  // Conifère naturel (élément « conifer ») : un arbre de la forêt, à l'espèce et à la hauteur demandées.
  conifer(spec, { textures }) {
    const p = spec.params;
    const forest = createConiferForest({ textures, stands: [{ quality: 'medium', trees: [
      { x: 0, y: 0, z: 0, scale: p.height / 3.6, rotation: 0, seed: 1, model: p.model }] }] });
    const group = new THREE.Group();
    group.add(...forest.meshes);
    return { object: group, dispose: () => forest.dispose() };
  },
  gift(spec, { textures }) {
    const p = spec.params;
    const gifts = createGifts(textures, [[0, 0, p.width, p.height, p.depth, 0, p.paper]]);
    gifts.setModel(p.style);
    return { object: gifts, dispose: () => disposeObject(gifts) };
  },
  candle(spec) {
    const p = spec.params;
    const group = new THREE.Group();
    const wax = new THREE.MeshPhysicalMaterial({ color: srgb(p.wax), roughness: .55, sheen: .4, sheenColor: 0xfff2dc });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(p.radius, p.radius * 1.02, p.height, 40), wax);
    body.position.y = p.height / 2; body.castShadow = body.receiveShadow = true; group.add(body);
    const wick = new THREE.Mesh(new THREE.CylinderGeometry(.0018, .0018, .022, 6), new THREE.MeshStandardMaterial({ color: 0x1b1410, roughness: 1 }));
    wick.position.y = p.height + .011; group.add(wick);
    const flameMaterial = new THREE.MeshBasicMaterial({ color: tmpColor.setRGB(1, .62, .26).multiplyScalar(6).clone(), transparent: true,
      opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false });
    const flame = new THREE.Mesh(new THREE.SphereGeometry(.012, 20, 14).scale(1, 2.6, 1).translate(0, .03, 0), flameMaterial);
    flame.position.y = p.height + .008; group.add(flame);
    const light = new THREE.PointLight(0xffa04a, .6 * p.flame, 3.5, 2);
    light.position.y = p.height + .06; group.add(light);
    flame.visible = light.visible = p.lit;
    return {
      object: group,
      animate(time) {
        if (!p.lit) return;
        const seed = spec.id.length * 1.7;
        const flicker = .9 + .06 * Math.sin(time * 7.3 + seed) + .04 * Math.sin(time * 17.1 + seed * 2);
        flame.scale.set(.92 + .08 * flicker, flicker, .92 + .08 * flicker);
        light.intensity = .6 * p.flame * flicker;
      },
      dispose: () => disposeObject(group)
    };
  },
  light(spec) {
    const p = spec.params;
    const group = new THREE.Group();
    const color = srgb(p.color);
    const light = p.kind === 'spot'
      ? new THREE.SpotLight(color, p.intensity, p.distance, p.angle, p.penumbra, 2)
      : new THREE.PointLight(color, p.intensity, p.distance, 2);
    light.castShadow = p.castShadow;
    light.shadow.bias = -.0005;
    group.add(light);
    if (light.isSpotLight) {
      // Le projecteur éclaire vers le bas de son repère : on l'oriente avec la rotation de l'élément.
      light.target.position.set(0, -1, 0); group.add(light.target);
    }
    return { object: group, light, dispose: () => disposeObject(group) };
  },
  primitive(spec, { textures }) {
    const p = spec.params;
    const mesh = new THREE.Mesh(primitiveGeometry(p.shape), buildMaterial(p, textures));
    mesh.castShadow = p.castShadow; mesh.receiveShadow = true;
    return { object: mesh, dispose: () => disposeObject(mesh) };
  },
  model(spec, context) {
    const p = spec.params;
    const group = new THREE.Group();
    let material = null, disposed = false, shared = new Set();
    const url = modelUrl(spec.model);
    const loading = url ? context.loadModel(url) : Promise.reject(new Error(`Modèle introuvable : ${spec.model}`));
    const settle = loading.then(gltf => {
      if (disposed) return;
      const clone = gltf.scene.clone(true);
      clone.traverse(child => {
        if (!child.isMesh) return;
        shared.add(child.geometry);
        (Array.isArray(child.material) ? child.material : [child.material]).forEach(m => shared.add(m));
      });
      if (p.overrideMaterial) {
        material = buildMaterial(p, context.textures);
        clone.traverse(child => { if (child.isMesh) child.material = material; });
      }
      shadows(clone, p.castShadow);
      group.add(clone);
      context.onLoad?.();
    }).catch(error => { if (!disposed) context.onError?.(`Modèle 3D « ${spec.model} » illisible : ${error.message}`); });
    context.textures.pending?.add(settle);
    settle.finally(() => context.textures.pending?.delete(settle));
    return {
      object: group, ready: settle,
      dispose() { disposed = true; disposeObject(group, shared); material?.dispose(); }
    };
  }
};

function applyTransform(object, spec) {
  object.position.fromArray(spec.position);
  object.rotation.set(...spec.rotation.map(THREE.MathUtils.degToRad));
  object.scale.fromArray(spec.scale);
}

// Objets de la scène procédurale que l'on peut masquer ou déplacer : nommés, à faible profondeur.
export function listBaseObjects(scene, maxDepth = 3) {
  const found = [];
  const visit = (object, depth) => {
    for (const child of baseChildren(object)) {
      if (child.name && !child.isCamera) found.push(child);
      if (depth < maxDepth) visit(child, depth + 1);
    }
  };
  visit(scene, 1);
  return found;
}

// --- Adressage des objets de base -------------------------------------------------
// Une cible (« target » des surcharges, entrée de « remove ») désigne un objet de la scène
// procédurale :
//  - par son nom quand il est unique (« wicker », « decorated-tree ») ; un nom porté par
//    plusieurs objets (ancien format) les désigne tous ;
//  - sinon par un chemin « ancre/i/j… » : l'ancre est le plus proche ancêtre au nom unique
//    (vide pour la racine de la scène), suivi des rangs des enfants. Les objets ajoutés par
//    l'éditeur ou la surcharge ne comptent pas dans les rangs : les chemins restent stables.
export const isPathTarget = target => typeof target === 'string' && target.includes('/');

// Enfants « de base » : ni la racine de la surcharge, ni les aides de l'éditeur.
export function baseChildren(object) {
  return object.children.filter(child => child.name !== OVERLAY && !child.userData.editorHelper);
}

// Compte des noms dans la scène de base (pour savoir lesquels sont uniques).
export function nameCounts(scene) {
  const counts = new Map();
  const visit = object => {
    for (const child of baseChildren(object)) {
      if (child.name) counts.set(child.name, (counts.get(child.name) ?? 0) + 1);
      visit(child);
    }
  };
  visit(scene);
  return counts;
}

function findNamed(scene, name) {
  const found = [];
  const visit = object => { for (const child of baseChildren(object)) { if (child.name === name) found.push(child); visit(child); } };
  visit(scene);
  return found;
}

// Cible d'un objet de base (counts : cache facultatif de nameCounts).
export function targetOf(scene, object, counts = nameCounts(scene)) {
  const unique = o => o.name && !o.name.includes('/') && counts.get(o.name) === 1;
  if (unique(object)) return object.name;
  const indices = [];
  let node = object;
  while (node && node !== scene && !(node !== object && unique(node))) {
    const parent = node.parent;
    if (!parent) return null;
    const index = baseChildren(parent).indexOf(node);
    if (index < 0) return null;
    indices.unshift(index);
    node = parent;
  }
  if (!node) return null;
  return `${node === scene ? '' : node.name}/${indices.join('/')}`;
}

// Objets désignés par une cible (liste vide si elle ne correspond à rien).
export function resolveTarget(scene, target) {
  if (typeof target !== 'string' || !target) return [];
  if (!isPathTarget(target)) return findNamed(scene, target);
  const [anchorName, ...rest] = target.split('/');
  let node = scene;
  if (anchorName) {
    const anchors = findNamed(scene, anchorName);
    if (anchors.length !== 1) return [];
    node = anchors[0];
  }
  for (const part of rest) {
    if (!/^\d+$/.test(part)) return [];
    node = baseChildren(node)[Number(part)];
    if (!node) return [];
  }
  return node === scene ? [] : [node];
}

// Un objet (ou ses descendants) produit-il quelque chose à l'écran ?
export function isRenderable(object) {
  let found = false;
  object.traverse(child => { found ||= child.isMesh || child.isPoints || child.isLine || child.isSprite || child.isLight; });
  return found;
}

// Hauteur de la surface (sol, neige, plancher) sous le point (x, z), cherchée vers le bas
// depuis fromY : premier maillage opaque dont la face regarde vers le haut. Les arbres
// instanciés, particules et objets transparents sont ignorés. null si rien n'est trouvé.
const surfaceRay = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), origin = new THREE.Vector3();
const surfaceBox = new THREE.Box3();
// { y, snow } : snow vaut vrai si la surface est une neige qui s'affaisse ou se soulève avec
// l'accumulation (matériau de addSnowSurfaceDetail). null si rien n'est trouvé.
export function surfaceHit(scene, x, z, fromY = 50, skip = null) {
  const candidates = [];
  const visit = object => {
    if (!object.visible || object === skip || object.userData.editorHelper) return;
    if (object.isMesh && !object.isInstancedMesh && !object.isSkinnedMesh) {
      const material = Array.isArray(object.material) ? object.material[0] : object.material;
      if (material && !(material.transparent && material.opacity < .9) && material.colorWrite !== false && material.visible !== false) {
        if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
        surfaceBox.copy(object.geometry.boundingBox).applyMatrix4(object.matrixWorld);
        if (x >= surfaceBox.min.x - .01 && x <= surfaceBox.max.x + .01 && z >= surfaceBox.min.z - .01 && z <= surfaceBox.max.z + .01 &&
            surfaceBox.min.y <= fromY) candidates.push(object);
      }
    }
    for (const child of object.children) visit(child);
  };
  visit(scene);
  if (!candidates.length) return null;
  surfaceRay.set(origin.set(x, fromY, z), down);
  surfaceRay.far = 200;
  for (const hit of surfaceRay.intersectObjects(candidates, false)) {
    const normal = hit.face?.normal?.clone().transformDirection(hit.object.matrixWorld);
    if (!normal || Math.abs(normal.y) > .45) {
      const material = Array.isArray(hit.object.material) ? hit.object.material[0] : hit.object.material;
      return { y: hit.point.y, snow: !!material?.userData?.snowSurface };
    }
  }
  return null;
}
export function surfaceHeight(scene, x, z, fromY = 50, skip = null) {
  return surfaceHit(scene, x, z, fromY, skip)?.y ?? null;
}

// Studio vide : sol enneigé, ciel nocturne et lumière principale qui projette des ombres.
export function createEmptyBase(scene, { textures }) {
  const group = new THREE.Group(); group.name = 'studio';
  const snow = textures.pbr('snow', {}, [18, 18]);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 96).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ ...snow, color: 0xe8eef6, roughness: .9 }));
  ground.name = 'studio-ground'; ground.receiveShadow = true; group.add(ground);
  const sky = new THREE.HemisphereLight(0x9fb4d8, 0x2a2e36, .55); sky.name = 'studio-sky'; group.add(sky);
  const key = new THREE.DirectionalLight(0xc7d6ff, 1.4);
  key.name = 'studio-key'; key.position.set(-6, 10, 6); key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: .5, far: 40 });
  key.shadow.bias = -.0004; key.shadow.normalBias = .02;
  group.add(key, key.target);
  scene.add(group);
  scene.background = new THREE.Color(0x0a1421);
  scene.fog = new THREE.FogExp2(0x0a1421, .045);
  return { group, moon: key };
}

export function createSceneOverlay(scene, { textures, settings, data, editor = false, onLoad, onError }) {
  const root = new THREE.Group(); root.name = OVERLAY;
  scene.add(root);
  const loader = new GLTFLoader();
  const models = new Map();
  const items = new Map();
  const touched = new Map();
  let settled = false;
  let current = settings;
  const context = {
    textures, onLoad, onError,
    get settings() { return current; },
    loadModel(url) {
      if (!models.has(url)) models.set(url, loader.loadAsync(url));
      return models.get(url);
    }
  };

  function create(spec) {
    // Copie : le document de l'éditeur est modifié en place avant d'être revalidé.
    spec = structuredClone(spec);
    const built = builders[spec.type](spec, context);
    const holder = new THREE.Group();
    holder.name = `element:${spec.id}`;
    holder.userData.elementId = spec.id;
    holder.userData.elementType = spec.type;
    holder.add(built.object);
    applyTransform(holder, spec);
    if (editor && spec.type === 'light') {
      // Repère cliquable dans l'éditeur (une lumière n'a pas de surface).
      const marker = new THREE.Mesh(new THREE.SphereGeometry(.09, 16, 12),
        new THREE.MeshBasicMaterial({ color: srgb(spec.params.color), toneMapped: false }));
      marker.userData.editorHelper = true; holder.add(marker);
    }
    holder.visible = !spec.hidden;
    root.add(holder);
    const item = { spec, holder, built };
    items.set(spec.id, item);
    built.apply?.(current);
    place(item);
    return item;
  }

  // Éléments posés sur le relief (traces dans la neige, congères) : recalés après chaque déplacement.
  // Sur une neige accumulée, l'élément suit le soulèvement du sol (snowRise) ; ailleurs, il reste à plat.
  function place(item) {
    if (!item.built.place) return;
    scene.updateMatrixWorld();
    let onSnow = false;
    item.built.place(item.holder, (x, z, fromY) => {
      const hit = surfaceHit(scene, x, z, fromY, root);
      onSnow ||= !!hit?.snow;
      return hit?.y ?? null;
    });
    item.onSnow = onSnow;
    lift(item);
  }
  function lift(item) {
    item.built.object.position.y = item.onSnow ? snowRise(snowDepthUniforms.snowThickness.value) : 0;
  }

  function remove(id) {
    const item = items.get(id);
    if (!item) return;
    root.remove(item.holder);
    item.built.dispose();
    item.holder.traverse(child => { if (child.userData.editorHelper) { child.geometry.dispose(); child.material.dispose(); } });
    items.delete(id);
  }

  // État d'origine d'un objet de base, relevé avant toute modification (surcharge ou poignée).
  function capture(object) {
    if (!touched.has(object)) touched.set(object, { position: object.position.clone(), quaternion: object.quaternion.clone(),
      scale: object.scale.clone(), visible: object.visible, hidden: false });
    return touched.get(object);
  }
  function restore(object, original) {
    object.position.copy(original.position); object.quaternion.copy(original.quaternion); object.scale.copy(original.scale);
    // Visibilité : seulement si c'est la surcharge qui l'a masqué (le moteur gère les variantes).
    if (original.hidden && !object.visible) object.visible = original.visible;
    original.hidden = false;
  }

  function applyBase(next) {
    data = next ?? data;
    // Rétablit d'abord les objets modifiés auparavant, puis applique l'état demandé.
    for (const [object, original] of touched) restore(object, original);
    for (const item of data?.overrides ?? []) {
      for (const object of resolveTarget(scene, item.target)) {
        capture(object);
        if (item.position) object.position.fromArray(item.position);
        if (item.rotation) object.rotation.set(...item.rotation.map(THREE.MathUtils.degToRad));
        if (item.scale) object.scale.fromArray(item.scale);
      }
    }
    for (const target of data?.remove ?? []) {
      for (const object of resolveTarget(scene, target)) {
        const original = capture(object);
        if (!original.hidden) { original.visible = object.visible; original.hidden = true; }
        object.visible = false;
      }
    }
  }

  (data?.elements ?? []).forEach(create);

  return {
    root,
    get data() { return data; },
    get items() { return items; },
    // Réglages appliqués : propagés aux éléments, puis masquage des objets de base (après le moteur).
    apply(next) {
      current = next;
      items.forEach(item => item.built.apply?.(next));
      applyBase();
      // Premier réglage : la scène de base est en place, les éléments posés sur le relief s'y recalent.
      if (!settled) { settled = true; items.forEach(place); }
    },
    animate(time, next = current) {
      items.forEach(item => { item.built.animate?.(time, next); if (item.onSnow) lift(item); });
    },
    // Mise à jour d'un élément : simple transformation, ou reconstruction si ses paramètres changent.
    setElement(spec) {
      spec = structuredClone(spec);
      const item = items.get(spec.id);
      if (item && item.spec.type === spec.type && item.spec.model === spec.model &&
          JSON.stringify(item.spec.params) === JSON.stringify(spec.params)) {
        const moved = JSON.stringify([item.spec.position, item.spec.rotation, item.spec.scale]) !== JSON.stringify([spec.position, spec.rotation, spec.scale]);
        item.spec = spec; applyTransform(item.holder, spec);
        item.holder.visible = !spec.hidden;
        if (moved) place(item);
        return item.holder;
      }
      remove(spec.id);
      return create(spec).holder;
    },
    removeElement: remove,
    // Recale un élément sur le relief (après un déplacement à la poignée).
    placeElement(id) { const item = items.get(id); if (item) place(item); },
    setBase: applyBase,
    // À appeler avant de déplacer un objet de base à la main : son état d'origine est conservé.
    captureBase: capture,
    holder: id => items.get(id)?.holder ?? null,
    ready: () => Promise.all([...items.values()].map(item => item.built.ready).filter(Boolean)),
    dispose() {
      [...items.keys()].forEach(remove);
      // La scène de base retrouve son état d'origine (une nouvelle surcharge peut suivre).
      for (const [object, original] of touched) restore(object, original);
      touched.clear();
      scene.remove(root);
      for (const promise of models.values()) promise.then(gltf => disposeObject(gltf.scene)).catch(() => {});
      models.clear();
    }
  };
}

export const elementTypes = ELEMENT_TYPES;
