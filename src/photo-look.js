// Essai « rendu photo » : brillance des matières, nuances des grandes surfaces, rebonds de lumière,
// arêtes adoucies. Appliqué une seule fois par matériau, géométrie ou scène.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PARQUET } from './textures.js';

const done = new WeakSet();

// Lame de parquet affichée (calepinage PARQUET de textures.js) : chaque lame du sol, même là où le motif
// se répète, reçoit sa teinte, son usure et une inclinaison infime. C'est cette inclinaison qui casse le
// reflet d'une lame à l'autre, comme sur un vrai plancher.
const glsl = list => `float[${list.length}](${list.map(x => x.toFixed(4)).join(', ')})`;
const BOARDS = `
  vec2 plTile = floor(vMapUv); float plV = fract(vMapUv.y) * ${PARQUET.rows}.; int plRow = int(plV);
  float plOffset[${PARQUET.rows}] = ${glsl(PARQUET.offset)}; float plSplit[${PARQUET.rows}] = ${glsl(PARQUET.split)};
  float plU = vMapUv.x + plOffset[plRow];
  vec3 plId = vec3(floor(plU) * 2. + step(plSplit[plRow], fract(plU)), plTile.y * ${PARQUET.rows}. + float(plRow), 3.);
  float plA = plRand(plId), plB = plRand(plId + 11.3), plC = plRand(plId + 23.7);
  diffuseColor.rgb *= (.86 + .28 * plA) * (1. + (plB - .5) * vec3(.1, 0., -.12));
  roughnessFactor *= .92 + .2 * plC;
  // Cire usée sur les passages (mate), micro-rayures dans tous les sens près de la caméra.
  float plWear = smoothstep(.45, .75, plNoise(plWorld * vec3(.9, 1., .9) + 4.)) * plNoise(plWorld * 5.);
  roughnessFactor = clamp(roughnessFactor + .07 * plWear, .05, 1.);
  vec3 plTilt = vec3(plB - .5, 0., plC - .5) * .016 + vec3(0., 0., (fract(plV) - .5) * .014)
    + vec3(plNoise(plWorld * 3.1) - .5, 0., plNoise(plWorld * 3.1 + 9.) - .5) * .012;
  normal = normalize(normal + (viewMatrix * vec4(plTilt, 0.)).xyz);`;

// Le sol peut changer de revêtement (carrelage, moquette) sans changer de matériau : les lames ne sont
// nuancées que tant que la carte affichée est le parquet d'origine, reconnu à son échelle de 2,40 × 1,60 m.
const parquet = ({ geometry }, material) => ({ get value() {
  const { width = 0, height = 0 } = geometry?.parameters ?? {}, repeat = material.map?.repeat;
  return repeat && Math.abs(repeat.x * 2.4 - width) < .01 && Math.abs(repeat.y * 1.6 - height) < .01 ? 1 : 0;
} });

// Grandes surfaces : nuances larges (enduit, bois) et léger assombrissement du pied et du haut des murs.
// Inséré juste avant l'éclairage : le détail de surface (surface-detail.js) a déjà développé les fragments
// de couleur, de rugosité et de normale, une insertion à ces endroits resterait sans effet.
function weather(material, { amount, floorShade, key, boards = null }) {
  const compile = material.onBeforeCompile, cache = material.customProgramCacheKey.bind(material);
  const previous = cache();
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    if (boards) shader.uniforms.plBoards = boards;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 plWorld;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 plP = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          plP = instanceMatrix * plP;
        #endif
        plWorld = (modelMatrix * plP).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 plWorld;
        ${boards ? 'uniform float plBoards;' : ''}
        float plRand(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        float plNoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
          return mix(mix(mix(plRand(i), plRand(i + vec3(1,0,0)), f.x), mix(plRand(i + vec3(0,1,0)), plRand(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(plRand(i + vec3(0,0,1)), plRand(i + vec3(1,0,1)), f.x), mix(plRand(i + vec3(0,1,1)), plRand(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <lights_physical_fragment>', `
        float plMacro = .55 * plNoise(plWorld * .7) + .3 * plNoise(plWorld * 2.3) + .15 * plNoise(plWorld * 9.) - .5;
        diffuseColor.rgb *= 1. + ${amount.toFixed(3)} * plMacro;
        ${floorShade ? 'diffuseColor.rgb *= mix(.9, 1., smoothstep(0., 1.3, plWorld.y)) * mix(1., .86, smoothstep(3.6, 7., plWorld.y));' : ''}
        roughnessFactor = clamp(roughnessFactor * (1. - ${(amount * 1.5).toFixed(3)} * plMacro), .03, 1.);
        #ifdef USE_MAP
        ${boards ? `if (plBoards > .5) {${BOARDS}\n}` : ''}
        #endif
        #include <lights_physical_fragment>`);
  };
  material.customProgramCacheKey = () => previous + key;
  material.needsUpdate = true;
}

// Lin éclairé de l'intérieur : plus clair à hauteur de l'ampoule, plus sombre vers les bords.
function linen(material) {
  if (typeof document === 'undefined') return;
  const W = 1024, H = 256, canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const context = canvas.getContext('2d'), gradient = context.createLinearGradient(0, H, 0, 0);
  // Halo de l'ampoule : décroissance douce, sans palier visible.
  for (let i = 0; i <= 16; i++) { const level = Math.round(105 + 145 * Math.exp(-(((i / 16 - .46) / .3) ** 2))); gradient.addColorStop(i / 16, `rgb(${level},${level},${level})`); }
  context.fillStyle = gradient; context.fillRect(0, 0, W, H);
  // Trame de lin : fils d'épaisseur et de densité inégales, quelques nœuds allongés (flammes du lin).
  const rand = n => { const x = Math.sin(n * 91.7 + 3.1) * 43758.5453; return x - Math.floor(x); };
  for (let i = 0; i < W; i += 2) { context.fillStyle = `rgba(${rand(i) > .5 ? '255,240,215' : '40,20,5'},${.03 + .11 * rand(i + .5) ** 2})`; context.fillRect(i, 0, 1 + (rand(i + .7) > .8), H); }
  for (let i = 0; i < H; i += 2) { context.fillStyle = `rgba(${rand(i + 7e3) > .5 ? '255,240,215' : '40,20,5'},${.03 + .13 * rand(i + 7e3 + .5) ** 2})`; context.fillRect(0, i, W, 1); }
  for (let i = 0; i < 260; i++) { context.fillStyle = `rgba(60,30,8,${.03 + .07 * rand(i + 9e3)})`; context.fillRect(rand(i + 9.1e3) * W, rand(i + 9.2e3) * H, 8 + 40 * rand(i + 9.3e3), 1.4); }
  material.emissiveMap = new THREE.CanvasTexture(canvas);
  material.emissiveMap.wrapS = THREE.RepeatWrapping; material.emissiveMap.anisotropy = 8;
  material.emissiveMap.colorSpace = THREE.SRGBColorSpace;
  material.emissiveIntensity = 1.15;
  material.needsUpdate = true;
}

function surfaces(object, material) {
  if (done.has(material) || !material.isMeshStandardMaterial) return;
  done.add(material);
  // Copie d'une surface déjà traitée (élément tiré d'un mur, matière recolorée) : elle a repris son crochet avec sa clé.
  // Le poser une seconde fois déclarerait tout en double, et la surface ne se dessinerait plus.
  if (/\|pl-/.test(material.customProgramCacheKey())) return;
  const name = object.name || '';
  // Textures vues en rasant (parquet, murs) : filtrage anisotrope, le détail reste net au loin.
  for (const map of [material.map, material.normalMap, material.roughnessMap]) if (map) map.anisotropy = 16;
  if (name === 'floor-lamp-shade') { linen(material); return; }
  if (name === 'floor') {
    material.roughness *= .95; // vernis satiné : plus bas, le sol paraissait mouillé
    weather(material, { amount: .16, floorShade: false, key: '|pl-floor', boards: parquet(object, material) });
    return;
  }
  if (/^wall-(back|left|right)/.test(name) || name === 'log-walls') {
    weather(material, { amount: .14, floorShade: true, key: '|pl-wall' });
    return;
  }
  // Pierre, brique et enduit : un relief plus marqué accroche la lumière rasante.
  if (material.normalMap && /stone|brick|chimney|hearth|firebox|mantel|wall/.test(name)) material.normalScale.multiplyScalar(1.7);
  // Suie du foyer : assez claire pour que les briques se lisent à la lueur des flammes.
  if (/^firebox-(back|side|throat-cheek)/.test(name)) { material.color.multiplyScalar(2.1); return; }
  // Laine : la lueur propre ajoutée aux chaussettes les aplatissait comme du plastique.
  if (material.map && material.emissiveIntensity === .1 && material.roughness === 1) { material.emissiveIntensity = .025; material.normalScale?.multiplyScalar(1.3); return; }
  // Papiers et rubans des cadeaux : leur brillance est réglée à la source, ne pas les polir.
  if (/^gift-/.test(material.name)) return;
  if (name === 'tree-topper') { material.envMapIntensity *= 2.2; material.emissive.set(0xc98a2a); material.emissiveIntensity = .28; return; } // assez peu pour que les facettes se lisent
  if (material.transparent || material.emissive?.getHex() > 0 && material.emissiveIntensity > .5) return;
  // Laine bouillie du canapé : sans fibres ni nuances, elle passait pour du plastique moulé.
  if (material.map && material.sheen === .85) {
    material.sheen = .6; material.specularIntensity = .3; material.color.multiply(new THREE.Color(.74, .84, .9));
    // Fibres déjà posées par la scène : on les rend seulement plus lisibles.
    material.userData.fiber?.wlFiber.value.set(.34, .6);
    weather(material, { amount: .34, floorShade: false, key: '|pl-wool' });
    return;
  }
  // Papiers et tissus à motifs : un reflet fort les délave, on les laisse tels quels.
  if (material.map && material.metalness < .5) return;
  if (material.metalness >= .35 || material.clearcoat >= .5) {
    material.roughness = Math.max(.03, material.roughness * .5);
    material.envMapIntensity *= 1.55;
    if (material.isMeshPhysicalMaterial && material.clearcoat > 0) material.clearcoatRoughness *= .5;
  } else if (material.roughness < .75) {
    material.roughness *= .8; material.envMapIntensity *= 1.05;
  }
}

// Une arête vive parfaite n'existe pas : un léger arrondi accroche la lumière et casse l'aspect dessiné.
// La répétition des textures de chaque face (pierres, planches) est conservée.
function bevel(object) {
  const geometry = object.geometry, p = geometry?.parameters;
  if (!object.isMesh || object.isInstancedMesh || geometry?.type !== 'BoxGeometry' || !p || done.has(object)) return;
  done.add(object);
  const material = [object.material].flat()[0];
  if (!material?.isMeshStandardMaterial || Array.isArray(object.material) || geometry.attributes.color || object.userData.noAO) return;
  const small = Math.min(p.width, p.height, p.depth);
  if (small < .025 || Math.max(p.width, p.height, p.depth) > 8) return;
  const rounded = new RoundedBoxGeometry(p.width, p.height, p.depth, 3, Math.min(material.map ? .03 : .014, small * .3));
  const before = geometry.attributes.uv, after = rounded.attributes.uv;
  // Six faces dans le même ordre pour les deux géométries.
  const corners = before.count / 6, points = after.count / 6;
  if (before && Number.isInteger(corners) && Number.isInteger(points)) for (let face = 0; face < 6; face++) {
    let su = 0, sv = 0;
    for (let i = face * corners; i < (face + 1) * corners; i++) { su = Math.max(su, before.getX(i)); sv = Math.max(sv, before.getY(i)); }
    for (let i = face * points; i < (face + 1) * points; i++) after.setXY(i, after.getX(i) * su, after.getY(i) * sv);
  }
  object.geometry = rounded;
}

// Rebonds : la lumière du feu et des lampes revient du sol et des murs, avec une chute réelle.
const BOUNCES = {
  // Sous le plancher : le sol n'est pas touché (aucune tache), les objets et le bas des murs sont
  // éclairés par en dessous, comme par un rebond.
  fireplace: [[0, -.5, -1.2, 0xff8a42, 4, 6], [2.9, -.5, -1.6, 0xffb46b, 1.2, 4]],
  cabin: [[0, -.5, -1.1, 0xff8a42, 3.6, 6], [-1, -.5, 1.2, 0xffc28c, 1.8, 5]],
  tree: [[0, -.6, .9, 0xffb46b, 2.4, 5], [3.4, -.5, -3.9, 0xffb070, 2.4, 4]]
};

const EXTERIOR = new Set(['forest', 'night', 'cabin']);

export function applyPhotoLook(scene, kind) {
  if (!scene) return;
  scene.traverse(object => {
    for (const material of [object.material].flat()) if (material) surfaces(object, material);
    bevel(object);
  });
  if (!done.has(scene) || !scene.getObjectByName('photo-bounce')) {
    done.add(scene);
    const group = new THREE.Group(); group.name = 'photo-bounce';
    for (const [x, y, z, color, power, reach] of BOUNCES[kind] ?? []) {
      const light = new THREE.PointLight(color, power, reach, 2);
      light.position.set(x, y, z); group.add(light);
    }
    scene.add(group);
    // En forêt : la lumière chaude du chalet déborde sur la neige, contre le bleu de la nuit.
    const cabin = EXTERIOR.has(kind) && kind !== 'cabin' && scene.getObjectByName('life-distant-cabin');
    if (cabin) {
      cabin.updateWorldMatrix(true, false);
      for (const [dx, dy, dz, power, reach] of [[.3, 1.1, 2, 16, 11], [-.4, 2.6, 1.6, 6, 7]]) {
        const light = new THREE.PointLight(0xff9440, power, reach, 2);
        light.position.setFromMatrixPosition(cabin.matrixWorld).add(new THREE.Vector3(dx, dy, dz)); group.add(light);
      }
    }
    // Moins de remplissage uniforme, davantage de lumière dirigée : les ombres retrouvent de la profondeur.
    const fill = scene.getObjectByName('ambient-light');
    if (fill) fill.intensity *= EXTERIOR.has(kind) && kind !== 'cabin' ? .65 : .9;
    const moon = scene.getObjectByName('moonlight');
    if (moon && (kind === 'forest' || kind === 'night')) { moon.intensity *= 1.45; moon.color.set(0xc4d8ff); }
  }
}
