// Application d'une scène décrite en données (content/scenes/<id>.json) à la scène 3D :
// éléments ajoutés (sapins, cadeaux, bougies, lumières, formes, modèles glTF), objets de
// base masqués ou déplacés, et studio vide pour les fonds créés de zéro.
import { drift } from './outdoor-kit.js';
import { buildIceLake } from './props-lake.js';
import { buildRiver } from './props-river.js';
import { buildHorizon } from './props-horizon.js';
import { buildRailing, buildRoof, buildSlab, buildStairs, buildWall } from './props-building.js';
import * as THREE from 'three';
import { namedMaterial, namedUv } from './pbr-assets.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createDecoratedTree, treeDetail } from './christmas-tree.js';
import { createGifts } from './christmas-tree-scene.js';
import { createConiferForest } from './conifer.js';
import { buildWinterTree } from './props-trees.js';
import { createParticles, flickerLevel, fxUpdater, setEffectsDetail } from './motion-fx.js';
import { liteRendering } from './settings.js';
import { TREE_MODELS } from './tree-models.js';
import { ELEMENT_TYPES } from './scene-data.js';
import { buildSnowTracks, layoutTracks, reliefSampler } from './snow-tracks.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { snowDepthUniforms, snowRise } from './snow-accumulation.js';
import { enhanceMaterial } from './materials.js';
import { addSnowSurfaceDetail } from './snow-ground.js';
import { updateHouseCuts } from './house-cuts.js';
import { heightBelow, indexable } from './height-index.js';
import { mergeElement } from './element-merge.js';
import { propBuilders } from './props.js';
import { buildKeepsake, buildOrnament, buildTerrain } from './props-decor.js';
import { buildGround } from './ground-mesh.js';
import { buildFireplace } from './props-fireplace.js';
import { modelParts, recolor, shadeOf } from './model-tint.js';
import { candleBody, candleFlame, glowingWax } from './candle-shape.js';
import { buildGlazing, buildWindow } from './props-window.js';
import { buildCustomHouse } from './house/build.js';
import { buildNutcracker, buildStocking, buildStringLights, buildWreath } from './props-festive.js';
import { buildFence, buildReindeer, buildStreetlamp } from './props-village.js';
import { buildHouse } from './props-houses.js';
import { buildLightDecor } from './props-lights.js';
import { buildYardDecor } from './props-yard-toys.js';
import { buildSantaSleigh } from './props-winter-sleigh.js';
import { buildSanta } from './props-santa.js';
import { buildBandstand } from './props-winter-bandstand.js';
import { buildWoodBridge } from './props-winter-bridge.js';
import { buildBridge } from './props-bridges.js';
import { buildWireFence } from './props-fences.js';
import { buildGate } from './props-gates.js';
import { buildIcePond } from './props-winter-pond.js';
import { buildCobblePath } from './props-winter-path.js';
import { buildDryStoneWall } from './props-winter-wall.js';
import { buildCarousel } from './props-winter-carousel.js';
import { buildIceSculpture } from './props-winter-ice.js';
import { buildFrozenFountain } from './props-winter-fountain.js';
import { buildCampfire } from './props-winter-campfire.js';
import { buildTimber } from './props-structure.js';
import { buildDoor } from './props-doors.js';
import { buildFurniture } from './props-furniture.js';
import { buildPresent } from './props-presents.js';
import { buildToy } from './props-toys.js';
import { buildFixture } from './props-fixtures.js';
import { buildTabletop } from './props-tabletop.js';
import { buildGarden } from './props-garden.js';
import { buildBench, buildBrazier, buildCandyCane, buildFrontDoor, buildIcicles, buildLightArch, buildLightStar, buildMailbox, buildMarketStall } from './props-outdoor.js';

// Calque de caméra des repères cliquables : masqués avec les autres aides (aperçu, captures).
export const HELPER_LAYER = 7;
const OVERLAY = 'scene-overlay';

// Modèles livrés : inclus dans le build par Vite. Seuls ceux que les fonds livrés citent sont
// listés ici (les essais de content/models alourdiraient l'application) ; test/release-gate.test.js
// vérifie cette liste. En développement (éditeur), tout modèle est servi depuis le dossier du projet.
const shippedModels = import.meta.env
  ? import.meta.glob([
    '/content/models/meuble-*.glb',
    '/content/models/piece-*-mxz3vzjh.glb',
    '!/content/models/piece-faitiere-mxz3vzjh.glb',
    '!/content/models/piece-mur-gauche-mxz3vzjh.glb',
    '/content/models/poele-suspendue-noel.glb',
    '/content/models/verriere-*.glb'
  ], { eager: true, query: '?url&no-inline', import: 'default' }) : {};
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
// Types jamais fusionnés : lumières, primitives, modèles importés, cadeaux, conifères et sapins (pièces nommées ou animées).
const MERGE_EXCLUDED = new Set(['light', 'primitive', 'model', 'gift', 'conifer', 'tree', 'decorcopy', 'ground', 'river', 'icelake']);

export const builders = {
  // Copie d'un objet du décor : mêmes formes et matières, posée par son pied à l'origine de l'élément.
  decorcopy: (spec, context) => {
    const group = new THREE.Group(), original = context.decor?.(spec.params.source)?.[0], owned = [];
    if (original) {
      original.updateWorldMatrix(true, true);
      const copy = original.clone(true);
      copy.visible = true;
      original.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
      for (const node of [copy]) node.traverse(child => { child.name = ''; });
      const extras = [];
      copy.traverse(child => {
        if (child.isLight || child.userData.editorHelper) { extras.push(child); return; }
        if (!child.isMesh) return;
        const duplicate = material => {
          const next = material.clone();
          next.onBeforeCompile = material.onBeforeCompile; next.customProgramCacheKey = material.customProgramCacheKey;
          owned.push(next); return next;
        };
        child.geometry = child.geometry.clone(); owned.push(child.geometry);
        child.material = Array.isArray(child.material) ? child.material.map(duplicate) : duplicate(child.material);
      });
      extras.forEach(child => child.removeFromParent());
      group.add(copy);
      const box = new THREE.Box3().setFromObject(copy), center = box.getCenter(new THREE.Vector3());
      copy.position.sub(new THREE.Vector3(center.x, box.min.y, center.z));
    }
    return { object: group, dispose: () => owned.forEach(item => item.dispose()) };
  },
  // Traces : le givre des empreintes scintille.
  tracks: spec => {
    const track = buildSnowTracks(spec);
    const prints = layoutTracks(spec.params).prints.filter((_, i, all) => i % Math.max(1, Math.ceil(all.length / 60)) === 0);
    const glints = createParticles('glint', prints.map(print => [print.x, .015, print.z]), { color: 0xdfeaff, boost: 1.8, size: .045 });
    track.object.add(glints);
    return {
      ...track,
      animate: fxUpdater(glints),
      place(holder, surfaceAt) {
        track.place(holder, surfaceAt);
        const at = glints.geometry.attributes.position;
        const heightAt = reliefSampler(holder, new THREE.Box3().setFromBufferAttribute(at), surfaceAt);
        for (let i = 0; i < at.count; i++) at.setY(i, heightAt(at.getX(i), at.getZ(i)) + .015);
        at.needsUpdate = true;
      },
      dispose() { glints.geometry.dispose(); glints.material.dispose(); glints.removeFromParent(); track.dispose(); }
    };
  },
  ...propBuilders,
  hearthcustom: buildFireplace, ornament: buildOrnament, terrain: buildTerrain, ground: buildGround, keepsake: buildKeepsake,
  wall: buildWall, roof: buildRoof, slab: buildSlab, stairs: buildStairs, railing: buildRailing,
  lightarch: buildLightArch, candycane: buildCandyCane, lightstar: buildLightStar, frontdoor: buildFrontDoor,
  mailbox: buildMailbox, bench: buildBench, brazier: buildBrazier, icicles: buildIcicles, marketstall: buildMarketStall,
  customhouse: buildCustomHouse, window: buildWindow, glazing: buildGlazing, wreath: buildWreath, stocking: buildStocking, nutcracker: buildNutcracker, stringlights: buildStringLights,
  santa: buildSanta, santasleigh: buildSantaSleigh, bandstand: buildBandstand, woodbridge: buildWoodBridge, icepond: buildIcePond, cobblepath: buildCobblePath,
  deciduous: buildWinterTree, drystonewall: buildDryStoneWall, carousel: buildCarousel, icesculpture: buildIceSculpture, frozenfountain: buildFrozenFountain, campfire: buildCampfire,
  horizon: buildHorizon, icelake: buildIceLake, river: buildRiver, house: buildHouse, lightdecor: buildLightDecor, yarddecor: buildYardDecor, reindeer: buildReindeer, streetlamp: buildStreetlamp, fence: buildFence,
  bridge: buildBridge, wirefence: buildWireFence, gate: buildGate,
  timber: buildTimber, door: buildDoor, furniture: buildFurniture, present: buildPresent, tabletop: buildTabletop, fixture: buildFixture, toy: buildToy, garden: buildGarden,
  tree(spec, { textures, settings }) {
    const p = spec.params;
    const model = isInterior(p.model) ? p.model : 'nordmann';
    const tree = createDecoratedTree({ textures, quality: treeDetail(settings), modelName: model, height: p.height,
      palette: p.palette, lightColor: p.lightColor, bulbs: p.bulbs });
    const local = s => ({ ...s, treeModel: model, ornamentPalette: p.palette, lightColor: p.lightColor,
      lights: p.lights && s.lights !== false, treeOrnaments: p.ornaments, treeSnow: p.snow, treeDecor: p.decor ?? 'model', treeDesign: p.design ?? null });
    return {
      object: tree.root,
      apply: s => tree.apply(local(s)),
      animate: (time, s) => tree.animate(time, s.lightAnimation, 1),
      dispose: () => disposeObject(tree.root)
    };
  },
  // Conifère naturel (élément « conifer ») : un arbre de la forêt, à l'espèce et à la hauteur demandées.
  // Posé à la main, il est vu de près : un cran de détail au-dessus des arbres du paysage, sans quoi sa
  // couronne se lit comme quelques plans de carton.
  conifer(spec, { textures, settings }) {
    const p = spec.params;
    const quality = { low: 'medium', medium: 'high' }[settings?.treeQuality] ?? 'close';
    const plant = level => createConiferForest({ textures, stands: [{ quality: level, foreground: true, trees: [
      { x: 0, y: 0, z: 0, scale: p.height / 3.6, rotation: 0, seed: 1, model: p.model }] }] });
    // De près, toujours la couronne complète ; au-delà, la forme du réglage de qualité. Le choix suit la caméra
    // à chaque image (précalcul compris).
    const forests = quality === 'close' || settings?.treeQuality === 'low' ? [plant(quality)] : [plant('close'), plant(quality)];
    const groups = forests.map(forest => { const group = new THREE.Group(); group.add(...forest.meshes); return group; });
    let object = groups[0];
    if (groups.length > 1) {
      object = new THREE.LOD();
      object.addLevel(groups[0], 0);
      object.addLevel(groups[1], Math.max(7, p.height * 2.5), .08);
    }
    return {
      object,
      animate: (time, s) => { for (const forest of forests) forest.animateTrees(time, s?.treeMotion === false ? 0 : s?.wind ?? 0); },
      dispose: () => forests.forEach(forest => forest.dispose())
    };
  },
  gift(spec, { textures }) {
    const p = spec.params;
    const gifts = createGifts(textures, [[0, 0, p.width, p.height, p.depth, 0, p.paper]]);
    gifts.setModel(p.style);
    const object = new THREE.Group();
    const glints = createParticles('glint', [[-.5, .9, .5], [0, 1.05, 0], [.5, .6, .52], [.2, .35, .52], [-.3, .2, .52]]
      .map(([x, y, z]) => [x * p.width, y * p.height, z * p.depth]), { color: 0xfff0c8, boost: 2, size: .07 });
    object.add(gifts, glints);
    const update = fxUpdater(glints);
    return { object, animate: update, dispose: () => disposeObject(object) };
  },
  candle(spec) {
    const p = spec.params;
    const group = new THREE.Group();
    const wax = glowingWax(srgb(p.wax), p.height, p.lit), seed = spec.id.length * 1.7;
    const shape = candleBody(p.radius, p.height, seed);
    for (const geometry of [shape.geometry, ...shape.drips]) {
      const part = new THREE.Mesh(geometry, wax);
      part.castShadow = part.receiveShadow = true; group.add(part);
    }
    const wick = new THREE.Mesh(new THREE.CylinderGeometry(.0018, .0018, .022, 6), new THREE.MeshStandardMaterial({ color: 0x1b1410, roughness: 1 }));
    wick.position.y = shape.pool + .011; group.add(wick);
    const flame = candleFlame(.012, .064);
    flame.geometry.translate(0, -.002, 0);
    flame.position.y = shape.pool + .02; group.add(flame);
    const light = new THREE.PointLight(0xffa04a, .6 * p.flame, 3.5, 2);
    light.position.y = p.height + .06; group.add(light);
    flame.visible = light.visible = p.lit;
    const halo = createParticles('halo', [[0, p.height + .04, 0]], { color: 0xff9a40, boost: 1.4, size: .2 * (.4 + .6 * p.flame), opacity: .4 });
    if (p.lit) group.add(halo);
    const update = fxUpdater(group);
    return {
      object: group,
      animate(time, s) {
        if (!p.lit) return;
        update(time);
        const flicker = flickerLevel(time, seed);
        flame.rotation.z = .05 * Math.sin(time * 2.1 + seed) - (s?.wind ?? 0) * .08;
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
    // Portée et biais accordés (ombres au contact), pénombre large : une petite lampe n'a pas de bord net.
    light.shadow.camera.near = .1; light.shadow.camera.far = p.distance > 0 ? p.distance : 60;
    light.shadow.bias = -.0006; light.shadow.normalBias = .03; light.shadow.radius = 3;
    light.shadow.intensity = p.shadowStrength;
    group.add(light);
    if (light.isSpotLight) {
      // Le projecteur éclaire vers le bas de son repère : on l'oriente avec la rotation de l'élément.
      light.target.position.set(0, -1, 0); group.add(light.target);
    }
    return {
      object: group, light,
      animate(time) {
        if (p.motion === 'flicker') light.intensity = p.intensity * (1 + 2.2 * (flickerLevel(time, spec.id.length) - .9));
        else if (p.motion === 'pulse') light.intensity = p.intensity * (.7 + .3 * Math.sin(time * 1.6));
      },
      dispose: () => disposeObject(group)
    };
  },
  primitive(spec, { textures }) {
    const p = spec.params;
    const mesh = new THREE.Mesh(primitiveGeometry(p.shape), buildMaterial(p, textures));
    // Les ombres sont figées : un objet en mouvement n'en projette pas.
    mesh.castShadow = p.castShadow && p.motion === 'none'; mesh.receiveShadow = true;
    return { object: mesh, animate: time => moveObject(mesh, p, time), dispose: () => disposeObject(mesh) };
  },
  model(spec, context) {
    const p = spec.params;
    const group = new THREE.Group();
    let material = null, dyed = [], mixer = null, axis = null, disposed = false, shared = new Set();
    const url = modelUrl(spec.model);
    const loading = url ? context.loadModel(url) : Promise.reject(new Error(`Modèle introuvable : ${spec.model}`));
    const settle = loading.then(gltf => {
      if (disposed) return;
      const clone = cloneSkinned(gltf.scene);
      // Animations du fichier : toutes jouées en boucle, au temps de la scène.
      if (gltf.animations.length) {
        mixer = new THREE.AnimationMixer(clone);
        gltf.animations.forEach(clip => mixer.clipAction(clip).play());
      }
      clone.traverse(child => {
        if (!child.isMesh) return;
        shared.add(child.geometry);
        (Array.isArray(child.material) ? child.material : [child.material]).forEach(m => shared.add(m));
      });
      // Matières photographiques demandées par leur nom (maisons reconstruites d'une photo).
      const named = new Map(), own = [];
      clone.traverse(child => {
        if (!child.isMesh || Array.isArray(child.material)) return;
        const source = child.material.name;
        if (!named.has(source)) { const made = namedMaterial(context, source); named.set(source, made); if (made) own.push(made.material); }
        const found = named.get(source);
        if (found) { namedUv(child.geometry, found); child.material = found.material; }
      });
      dyed = own;
      // Textures vues de biais (sols, murs) : filtrage anisotrope contre le moiré.
      clone.traverse(child => { for (const m of [child.material ?? []].flat()) for (const map of [m.map, m.normalMap]) if (map) map.anisotropy = 8; });
      // Parties du modèle (une par matière), relevées avant tout changement : l'éditeur les propose à la teinte.
      const parts = modelParts(clone);
      group.userData.parts = parts.map(part => ({ name: part.name, size: part.size, shade: () => shadeOf(part.material) }));
      if (p.overrideMaterial) {
        material = buildMaterial(p, context.textures);
        clone.traverse(child => { if (child.isMesh) child.material = material; });
      } else for (const [index, hex] of Object.entries(spec.tints ?? {})) {
        const part = parts[index];
        if (!part) continue;
        const tinted = recolor(part.material, hex);
        dyed.push(tinted);
        if (tinted.map !== part.material.map) dyed.push(tinted.map);
        part.meshes.forEach(mesh => { mesh.material = tinted; });
      }
      shadows(clone, p.castShadow && p.motion === 'none' && !mixer);
      // Le mouvement pivote au milieu de la base du modèle, même si son origine est ailleurs.
      const bounds = new THREE.Box3().setFromObject(clone);
      axis = new THREE.Group();
      if (!bounds.isEmpty()) bounds.getCenter(axis.position).setY(bounds.min.y);
      const inner = new THREE.Group(); inner.position.copy(axis.position).negate(); inner.add(clone);
      axis.add(inner); group.add(axis);
      axis.userData.base = axis.position.y;
      context.onLoad?.();
    }).catch(error => { if (!disposed) context.onError?.(`Modèle 3D « ${spec.model} » illisible : ${error.message}`); });
    context.textures.pending?.add(settle);
    settle.finally(() => context.textures.pending?.delete(settle));
    return {
      object: group, ready: settle,
      animate(time) {
        mixer?.setTime(time * p.motionSpeed);
        if (axis) moveObject(axis, p, time, axis.userData.base);
      },
      dispose() { disposed = true; disposeObject(group, shared); material?.dispose(); dyed.forEach(m => m.dispose()); }
    };
  }
};

// Mouvement facultatif (formes et modèles) : appliqué à l'objet, le repère de l'élément reste fixe.
export function moveObject(object, { motion, motionSpeed, motionAmount = 1 }, time, base = 0) {
  const t = time * motionSpeed, k = motionAmount;
  const home = object.userData.home ??= { x: object.position.x, z: object.position.z };
  if (motion === 'spin') object.rotation.y = t * .8;
  else if (motion === 'float') object.position.y = base + (.12 + .1 * Math.sin(t * 1.5)) * k;
  else if (motion === 'sway') object.rotation.z = .1 * k * Math.sin(t * 1.8);
  else if (motion === 'pulse') object.scale.setScalar(1 + .06 * k * Math.sin(t * 2.2));
  else if (motion === 'swing') object.rotation.x = .25 * k * Math.sin(t * 2);
  else if (motion === 'bounce') object.position.y = base + .25 * k * Math.abs(Math.sin(t * 2.4));
  else if (motion === 'drift') object.position.x = home.x + .4 * k * Math.sin(t * .7);
  else if (motion === 'orbit') {
    object.position.x = home.x + .5 * k * Math.sin(t * .8);
    object.position.z = home.z + .5 * k * Math.cos(t * .8);
    object.rotation.y = t * .8 + Math.PI / 2;
  }
}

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
  // Grands maillages (sol, relief) : index par cases ; les autres au lancer de rayon.
  let found = null;
  const small = candidates.filter(object => {
    if (!indexable(object)) return true;
    const y = heightBelow(object, x, z, fromY);
    if (y !== null && (!found || y > found.y)) found = { y, snow: !!object.material.userData?.snowSurface };
    return false;
  });
  for (const hit of surfaceRay.intersectObjects(small, false)) {
    const normal = hit.face?.normal?.clone().transformDirection(hit.object.matrixWorld);
    if (!normal || Math.abs(normal.y) > .45) {
      const material = Array.isArray(hit.object.material) ? hit.object.material[0] : hit.object.material;
      if (found && found.y >= hit.point.y) return found;
      return { y: hit.point.y, snow: !!material?.userData?.snowSurface };
    }
  }
  return found;
}
export function surfaceHeight(scene, x, z, fromY = 50, skip = null) {
  return surfaceHit(scene, x, z, fromY, skip)?.y ?? null;
}

// Studio vide : sol enneigé, ciel nocturne et lumière principale qui projette des ombres.
export function createEmptyBase(scene, { textures }) {
  const group = new THREE.Group(); group.name = 'studio';
  const snow = textures.pbr('snow', {}, [18, 18]);
  // Plan et non disque : le terrain sculpté redécoupe cette géométrie (ground-mesh.js).
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80),
    // Même neige que la forêt ; sol fixe (rise: false) : les chalets de la bibliothèque y sont posés à y = 0.
    addSnowSurfaceDetail(enhanceMaterial(new THREE.MeshStandardMaterial({ ...snow, color: 0xe8eef6, roughness: .9 }), { glints: 1 }), { rise: false }));
  ground.rotation.x = -Math.PI / 2;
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
    scene, textures, onLoad, onError,
    decor: name => resolveTarget(scene, name),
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
    // Hors éditeur, les pièces immobiles d'un élément sont fusionnées (moins d'appels de dessin) ;
    // dans l'éditeur, chaque pièce reste sélectionnable. Les éléments à repositionnement ou à chargement différé sont exclus.
    if (!editor && !built.place && !built.apply && !built.ready && !MERGE_EXCLUDED.has(spec.type)) mergeElement(built, { settings: current });
    const holder = new THREE.Group();
    holder.name = `element:${spec.id}`;
    holder.userData.elementId = spec.id;
    holder.userData.elementType = spec.type;
    // Épouse le sol par lui-même (chemin, traces, congère) : le suivi du terrain n'y touche pas.
    holder.userData.ownRelief = !!built.place;
    // Animation choisie dans l'éditeur, valable pour tout objet : elle bouge un porteur, l'élément reste à sa place.
    const mover = spec.motion ? new THREE.Group() : null;
    if (mover) { mover.add(built.object); holder.add(mover); } else holder.add(built.object);
    applyTransform(holder, spec);
    if (editor && spec.type === 'light') {
      // Repère cliquable dans l'éditeur (une lumière n'a pas de surface).
      const marker = new THREE.Mesh(new THREE.SphereGeometry(.09, 16, 12),
        new THREE.MeshBasicMaterial({ color: srgb(spec.params.color), toneMapped: false }));
      marker.userData.editorHelper = true; marker.layers.set(HELPER_LAYER); holder.add(marker);
    }
    holder.visible = !spec.hidden;
    root.add(holder);
    const item = { spec, holder, built, mover };
    items.set(spec.id, item);
    built.apply?.(current);
    applyEffects(item, current);
    place(item);
    bank(item);
    if (built.follow) reshape(item);
    return item;
  }
  // Bourrelet de neige au pied de ce qui est posé sur la neige : sinon l'objet semble flotter dessus.
  const BANKED = { snowman: .12, logpile: .11, sled: .06, lantern: .055 };
  function bank(item) {
    const height = BANKED[item.spec.type];
    if (!height) return;
    scene.updateMatrixWorld();
    const { x, y, z } = item.holder.position, ground = surfaceHit(scene, x, z, y + .6, root);
    if (!ground?.snow || Math.abs(ground.y - y) > .2) return;
    const box = new THREE.Box3();
    item.built.object.traverse(child => {
      if (!child.isMesh) return;
      child.geometry.computeBoundingBox();
      box.union(child.geometry.boundingBox.clone().applyMatrix4(child.matrixWorld));
    });
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3()), snow = textures.pbr('snow', {}, [1, 1]);
    const material = addSnowSurfaceDetail(enhanceMaterial(new THREE.MeshStandardMaterial({ ...snow, color: 0xdfe8f2, roughness: .9 }), { glints: 1 }), { rise: false });
    const scale = item.holder.scale;
    const mesh = drift(item.holder, material, size.x / scale.x * .82 + .14, size.z / scale.z * .82 + .14, height, 0, 0, item.spec.id.length);
    mesh.name = 'snow-foot'; mesh.position.y = (ground.y - y) / scale.y - .006; mesh.receiveShadow = true;
  }
  // Le sol change de forme : le terrain s'applique, puis ce qui épouse le sol se recale.
  function reshape(item) {
    item.built.follow(!item.spec.hidden);
    items.forEach(place);
  }
  // Ce qui est posé sur le terrain sculpté se détache avant un changement, puis le reprend.
  let batching = false;
  const unground = () => { if (!batching) items.forEach(item => item.built.release?.()); };
  const reground = () => { if (!batching) items.forEach(item => { if (item.built.follow) reshape(item); }); };

  // Rendu allégé (télé, téléphone) : effets réduits (voir setEffectsDetail), mouvements conservés.
  function applyEffects(item, next) {
    setEffectsDetail(item.holder, liteRendering(next ?? {}));
  }

  // Éléments posés sur le relief (traces dans la neige, congères) : recalés après chaque déplacement.
  // Sur une neige accumulée, l'élément suit le soulèvement du sol (snowRise) ; ailleurs, il reste à plat.
  function place(item) {
    if (!item.built.place) return;
    scene.updateMatrixWorld();
    let onSnow = false;
    item.built.place(item.holder, (x, z, fromY) => {
      // Sur un terrain sculpté, on vise d'au-dessus du relief : un pic ne doit pas passer sous le rayon.
      const relief = groundHeight(x, z);
      const hit = surfaceHit(scene, x, z, fromY === undefined || !relief ? fromY : fromY + Math.max(0, relief), root);
      onSnow ||= !!hit?.snow;
      return hit?.y ?? null;
    });
    item.onSnow = onSnow;
    lift(item);
  }
  function groundHeight(x, z) {
    for (const { built, holder } of items.values()) if (built.ground && holder.visible) return built.ground.heightAt(x, z);
    return null;
  }
  function lift(item) {
    item.built.object.position.y = item.onSnow ? snowRise(snowDepthUniforms.snowThickness.value) : 0;
  }

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function onlyTuned({ spec: before, built }, after) {
    if (!['model', 'motion', 'tints', 'position', 'rotation', 'scale'].every(key => same(before[key], after[key]))) return false;
    return Object.keys({ ...before.params, ...after.params }).every(key => built.tunable.includes(key) || same(before.params[key], after.params[key]));
  }
  function remove(id) {
    const item = items.get(id);
    if (!item) return;
    unground();
    root.remove(item.holder);
    item.built.dispose();
    item.holder.traverse(child => { if (child.userData.editorHelper) { child.geometry.dispose(); child.material.dispose(); } });
    items.delete(id);
    reground();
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

  const tinted = [];
  // Matières choisies pour des objets du décor : un jeu par matière et répétition, réutilisé d'un réglage à l'autre.
  const finishes = new Map();
  function finish(name, repeat) {
    const key = `${name}|${repeat}`;
    if (!finishes.has(key)) finishes.set(key, textures.pbr(name, {}, [repeat, repeat]));
    return finishes.get(key);
  }
  function untint() {
    for (const [mesh, material, copy] of tinted.reverse()) { if (mesh.material === copy) mesh.material = material; copy.dispose(); }
    tinted.length = 0;
  }

  const named = new Set();
  function applyBase(next) {
    data = next ?? data;
    // Le relief se retire avant de replacer le décor, puis revient dessus.
    items.forEach(item => item.built.release?.());
    // Rétablit d'abord les objets modifiés auparavant, puis applique l'état demandé.
    for (const [object, original] of touched) restore(object, original);
    untint();
    for (const object of named) delete object.userData.label;
    named.clear();
    const looks = new Map();
    for (const item of data?.overrides ?? []) {
      const { target, position, rotation, scale, name, ...look } = item;
      for (const object of resolveTarget(scene, target)) { if (name) { object.userData.label = name; named.add(object); } }
      if (Object.keys(look).length) looks.set(target, look);
      for (const object of resolveTarget(scene, item.target)) {
        capture(object);
        if (item.position) object.position.fromArray(item.position);
        if (item.rotation) object.rotation.set(...item.rotation.map(THREE.MathUtils.degToRad));
        if (item.scale) object.scale.fromArray(item.scale);
      }
    }
    // Retouche d'objets du décor : la matière est copiée pour ne pas modifier ses voisins.
    // Celle de l'éditeur (dans le fichier de scène) d'abord, puis celle de la page Décor par-dessus.
    for (const [target, look] of Object.entries(data?.looks ?? {})) looks.set(target, { ...looks.get(target), ...look });
    for (const [target, look] of looks) {
      for (const object of resolveTarget(scene, target)) {
        if (look.offset || look.scale || look.turn) {
          capture(object);
          if (look.offset) object.position.add(new THREE.Vector3(...look.offset));
          if (look.scale) object.scale.multiplyScalar(look.scale);
          if (look.turn) object.rotation.y += THREE.MathUtils.degToRad(look.turn);
        }
        if (look.color === undefined && !look.plain && !look.texture && look.roughness === undefined && look.metalness === undefined) continue;
        object.traverse(mesh => {
          if (!mesh.isMesh || !mesh.material?.color || Array.isArray(mesh.material)) return;
          const copy = mesh.material.clone();
          if (look.color !== undefined) copy.color.set(look.color);
          if (look.plain) for (const map of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'bumpMap']) if (copy[map]) copy[map] = null;
          if (look.roughness !== undefined && 'roughness' in copy) copy.roughness = look.roughness;
          if (look.metalness !== undefined && 'metalness' in copy) copy.metalness = look.metalness;
          copy.onBeforeCompile = mesh.material.onBeforeCompile; copy.customProgramCacheKey = mesh.material.customProgramCacheKey;
          // Nouvelle matière : elle remplace les cartes et les détails de surface d'origine.
          if (look.texture && copy.isMeshStandardMaterial) {
            const { color, ...maps } = finish(look.texture, look.repeat ?? 2);
            copy.metalnessMap = null; copy.bumpMap = null;
            Object.assign(copy, maps);
            if (look.roughness === undefined) copy.roughness = 1;
          }
          tinted.push([mesh, mesh.material, copy]); mesh.material = copy;
        });
      }
    }
    for (const target of data?.remove ?? []) {
      for (const object of resolveTarget(scene, target)) {
        const original = capture(object);
        if (!original.hidden) { original.visible = object.visible; original.hidden = true; }
        object.visible = false;
      }
    }
    items.forEach(item => { if (item.built.follow) item.built.follow(!item.spec.hidden); });
  }

  (data?.elements ?? []).forEach(create);

  return {
    root,
    get data() { return data; },
    get items() { return items; },
    // Réglages appliqués : propagés aux éléments, puis masquage des objets de base (après le moteur).
    apply(next) {
      current = next;
      items.forEach(item => { item.built.apply?.(next); applyEffects(item, next); });
      applyBase();
      // Premier réglage : la scène de base est en place, les éléments posés sur le relief s'y recalent.
      if (!settled) { settled = true; items.forEach(place); }
    },
    animate(time, next = current) {
      updateHouseCuts(items.values());
      items.forEach(item => { item.built.animate?.(time, next); if (item.mover) moveObject(item.mover, { motion: item.spec.motion.kind, motionSpeed: item.spec.motion.speed, motionAmount: item.spec.motion.amount }, time); if (item.onSnow) lift(item); });
    },
    // Mise à jour d'un élément : simple transformation, ou reconstruction si ses paramètres changent.
    setElement(spec) {
      spec = structuredClone(spec);
      const item = items.get(spec.id);
      if (item && item.spec.type === spec.type && item.spec.model === spec.model && JSON.stringify(item.spec.motion) === JSON.stringify(spec.motion) && JSON.stringify(item.spec.tints) === JSON.stringify(spec.tints) &&
          JSON.stringify(item.spec.params) === JSON.stringify(spec.params)) {
        const moved = JSON.stringify([item.spec.position, item.spec.rotation, item.spec.scale]) !== JSON.stringify([spec.position, spec.rotation, spec.scale]);
        const shown = item.holder.visible !== !spec.hidden;
        if (moved || shown) unground();
        item.spec = spec; applyTransform(item.holder, spec);
        item.holder.visible = !spec.hidden;
        if (moved) place(item);
        if (moved || shown) reground();
        return item.holder;
      }
      // Réglages que l'élément sait appliquer à chaud (l'allure de l'eau) : il n'est pas reconstruit.
      if (item?.built.tune && item.spec.type === spec.type && item.spec.hidden === spec.hidden && onlyTuned(item, spec)) {
        item.spec = spec; applyTransform(item.holder, spec);
        item.built.tune(spec.params);
        return item.holder;
      }
      remove(spec.id);
      unground();
      const made = create(spec);
      reground();
      return made.holder;
    },
    removeElement: remove,
    // Plusieurs éléments changés d'un coup : le relief ne se réapplique qu'une fois.
    batch(run) { unground(); batching = true; try { run(); } finally { batching = false; reground(); } },
    // Recale un élément sur le relief (après un déplacement à la poignée).
    placeElement(id) { const item = items.get(id); if (item) { unground(); place(item); reground(); } },
    setBase: applyBase,
    // Remplace les données (page « Décor ») : un élément inchangé n'est pas reconstruit.
    sync(next) {
      const wanted = next?.elements ?? [], ids = new Set(wanted.map(spec => spec.id));
      for (const id of [...items.keys()]) if (!ids.has(id)) remove(id);
      for (const spec of wanted) this.setElement(spec);
      data = next ?? { elements: [] };
      applyBase();
      if (current) items.forEach(item => { item.built.apply?.(current); applyEffects(item, current); });
    },
    // À appeler avant de déplacer un objet de base à la main : son état d'origine est conservé.
    captureBase: capture,
    holder: id => items.get(id)?.holder ?? null,
    groundHeight,
    // Modèle 3D : ses parties une fois le fichier chargé ([] avant).
    parts: id => items.get(id)?.built.object.userData.parts ?? [],
    loaded: id => items.get(id)?.built.ready ?? Promise.resolve(),
    ready: () => Promise.all([...items.values()].map(item => item.built.ready).filter(Boolean)),
    dispose() {
      [...items.keys()].forEach(remove);
      // La scène de base retrouve son état d'origine (une nouvelle surcharge peut suivre).
      untint();
      for (const [object, original] of touched) restore(object, original);
      touched.clear();
      scene.remove(root);
      updateHouseCuts([]);
      for (const promise of models.values()) promise.then(gltf => disposeObject(gltf.scene)).catch(() => {});
      models.clear();
    }
  };
}

export const elementTypes = ELEMENT_TYPES;
