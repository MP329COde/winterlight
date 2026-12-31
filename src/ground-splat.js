// Pose des matières sur le sol : une carte d'une case tous les 25 cm (matière, couverture), et le
// shader du sol qui mêle les quatre cases voisines, le plus haut relief (caillou, brin) dépassant.
import * as THREE from 'three';
import { GROUND_SIZE, GRID_SIDE, SURFACES } from './ground.js';
import { GROUND_TILES, groundTexture } from './ground-textures.js';
import { PBR } from './pbr-assets.js';

const NAMES = Object.keys(SURFACES), SIZE = 512;
const TILES = NAMES.map(name => name === 'paving' && import.meta.env ? PBR.cobble.size : GROUND_TILES[name]);
const photos = import.meta.env
  ? import.meta.glob('./assets/pbr/cobble-*.webp', { eager: true, query: '?url&no-inline', import: 'default' }) : {};

// Les images des matières sont communes à tous les sols ; chacune n'est calculée qu'à sa première pose.
let shared = null;
function layers() {
  if (shared) return shared;
  const make = srgb => {
    const texture = new THREE.DataArrayTexture(new Uint8Array(SIZE * SIZE * 4 * NAMES.length), SIZE, SIZE, NAMES.length);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.anisotropy = 8;
    texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.generateMipmaps = true;
    if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  };
  return shared = { color: make(true), detail: make(false), done: new Set() };
}

// Les vrais pavés sont photographiés (Poly Haven, CC0) et remplacent le dessin.
async function cobblePhoto(color, detail, offset) {
  const read = async kind => {
    const image = new Image();
    image.src = photos[`./assets/pbr/cobble-${kind}.webp`];
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0, SIZE, SIZE);
    return context.getImageData(0, 0, SIZE, SIZE).data;
  };
  const [base, normal, rough] = await Promise.all(['color', 'normal', 'rough'].map(read));
  for (let k = 0; k < SIZE * SIZE * 4; k += 4) {
    color.image.data.set([base[k], base[k + 1], base[k + 2], Math.round(base[k] * .3 + base[k + 1] * .6 + base[k + 2] * .1)], offset + k);
    detail.image.data.set([normal[k], 255 - normal[k + 1], rough[k], 255], offset + k);
  }
  color.needsUpdate = detail.needsUpdate = true;
}

function need(kind, context) {
  const { color, detail, done } = layers(), name = NAMES[kind - 1];
  if (done.has(kind)) return;
  done.add(kind);
  const offset = (kind - 1) * SIZE * SIZE * 4, made = groundTexture(name, SIZE);
  color.image.data.set(made.color, offset); detail.image.data.set(made.detail, offset);
  color.needsUpdate = detail.needsUpdate = true;
  if (name === 'paving' && import.meta.env) {
    const ready = cobblePhoto(color, detail, offset).then(() => context?.onLoad?.())
      .catch(error => console.error(`Pavés illisibles : ${error.message}`));
    context?.textures?.pending?.add(ready);
    ready.finally(() => context?.textures?.pending?.delete(ready));
  }
}

const float = v => v.toFixed(4);
const FRAGMENT = /* glsl */`
  precision highp sampler2DArray;
  uniform sampler2D wlMap;
  uniform sampler2DArray wlColorMap, wlDetailMap;
  varying vec3 vWlGround;
  const float wlTiles[${NAMES.length}] = float[](${TILES.map(float).join(', ')});`;

const APPLY = /* glsl */`
  if (vWlGround.z > .99) {
    vec2 wlAt = (vWlGround.xy + ${float(GROUND_SIZE / 2)}) * ${float((GRID_SIDE - 1) / GROUND_SIZE)};
    // Lisière légèrement tremblée : la grille des cases ne se voit pas.
    wlAt += .7 * vec2(sin(vWlGround.y * 9.7) + sin(vWlGround.x * 4.3 + vWlGround.y * 13.1), sin(vWlGround.x * 8.9) + sin(vWlGround.y * 5.1 + vWlGround.x * 11.7)) * .5;
    ivec2 wlCell = ivec2(floor(wlAt));
    vec2 wlPart = fract(wlAt), wlDx = dFdx(vWlGround.xy), wlDy = dFdy(vWlGround.xy);
    vec3 wlColor = vec3(0.); vec2 wlSlope = vec2(0.);
    float wlRough = 0., wlSum = 0., wlCover = 0., wlTop = 0.;
    for (int i = 0; i < 4; i++) {
      ivec2 o = ivec2(i & 1, i >> 1);
      vec4 data = texelFetch(wlMap, clamp(wlCell + o, ivec2(0), ivec2(${GRID_SIDE - 1})), 0);
      int kind = int(data.r * 255. + .5);
      float share = (o.x == 1 ? wlPart.x : 1. - wlPart.x) * (o.y == 1 ? wlPart.y : 1. - wlPart.y) * data.g;
      if (kind == 0 || share <= 0.) continue;
      float tile = wlTiles[kind - 1];
      vec3 uv = vec3(vWlGround.xy / tile, float(kind - 1));
      vec4 c = textureGrad(wlColorMap, uv, wlDx / tile, wlDy / tile);
      vec4 d = textureGrad(wlDetailMap, uv, wlDx / tile, wlDy / tile);
      float weight = share * pow(.15 + c.a, 6.);
      wlColor += c.rgb * weight; wlSlope += (d.rg * 2. - 1.) * weight; wlRough += d.b * weight; wlTop += c.a * weight;
      wlSum += weight; wlCover += share;
    }
    if (wlSum > 0.) {
      wlColor /= wlSum; wlSlope /= wlSum; wlRough /= wlSum; wlTop /= wlSum;
      // Les reliefs hauts percent la neige les derniers : brins et cailloux émergent un à un.
      float wlShow = clamp((wlCover - .5 + (wlTop - .45) * .8) * 2.2 + .5, 0., 1.) * step(.001, wlCover);
      // De grandes nuances cassent la répétition.
      float wlWide = textureGrad(wlColorMap, vec3(vWlGround.yx / 9.3, 0.), wlDx.yx / 9.3, wlDy.yx / 9.3).a
        + .5 * sin(vWlGround.x * .71 + sin(vWlGround.y * .53) * 2.) * sin(vWlGround.y * .87);
      wlColor *= .9 + .2 * clamp(wlWide, 0., 1.);
      // Le shader reste après le retrait du terrain : vColor n'existe plus quand les couleurs par sommet sont coupées.
      #if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
        wlColor *= vColor.rgb;
      #endif
      diffuseColor.rgb = mix(diffuseColor.rgb, wlColor, wlShow);
      roughnessFactor = mix(roughnessFactor, wlRough, wlShow);
      normal = normalize(mix(normal, nonPerturbedNormal, wlShow) + (viewMatrix * vec4(wlSlope.x, 0., wlSlope.y, 0.)).xyz * wlShow);
      //WL_GLINTS
    }
  }`;

// Le shader n'est ajouté qu'une fois par matériau et jamais retiré : three.js, en revenant à un
// programme déjà compilé, garde les derniers uniforms et perdrait les images. Sans carte, rien ne change.
const installed = new WeakMap();
let empty = null;
const emptyMap = () => empty ??= dataMap(new Uint8Array(GRID_SIDE * GRID_SIDE * 4));
function dataMap(data) {
  const map = new THREE.DataTexture(data, GRID_SIDE, GRID_SIDE);
  map.magFilter = map.minFilter = THREE.NearestFilter;
  map.needsUpdate = true;
  return map;
}
function install(material) {
  let uniform = installed.get(material);
  if (uniform) return uniform;
  installed.set(material, uniform = { value: emptyMap() });
  const own = key => Object.hasOwn(material, key);
  const before = own('onBeforeCompile') ? material.onBeforeCompile : null, key = own('customProgramCacheKey') ? material.customProgramCacheKey : null;
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    const { color, detail } = layers();
    Object.assign(shader.uniforms, { wlMap: uniform, wlColorMap: { value: color }, wlDetailMap: { value: detail } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float wlGroundMask;\nvarying vec3 vWlGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWlGround = vec3((modelMatrix * vec4(transformed, 1.)).xz, wlGroundMask);');
    // Les paillettes de neige s'éteignent là où une matière la couvre.
    const glints = shader.fragmentShader.includes('soWeight') ? 'soWeight *= 1. - wlShow; soTintA *= 1. - wlShow; soTintB *= 1. - wlShow;' : '';
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${FRAGMENT}`)
      .replace('#include <lights_physical_fragment>', `${APPLY.replace('//WL_GLINTS', glints)}\n#include <lights_physical_fragment>`);
  };
  material.customProgramCacheKey = () => `${key?.call(material) ?? ''}|wl-ground`;
  material.needsUpdate = true;
  return uniform;
}

// Carte d'un sol, et de quoi la brancher. `context` : attente des images avant un précalcul.
export function createGroundSplat(context) {
  const data = new Uint8Array(GRID_SIDE * GRID_SIDE * 4);
  const map = dataMap(data);
  let present = false;

  return {
    get present() { return present; },
    // La couverture est l'inverse de la neige restée sur la case.
    write(field) {
      present = false;
      for (let i = 0; i < field.kind.length; i++) {
        const cover = 1 - field.snow[i], kind = cover > .004 ? field.kind[i] : 0;
        data[i * 4] = kind; data[i * 4 + 1] = kind ? Math.round(cover * 255) : 0;
        if (kind) { present = true; need(kind, context); }
      }
      map.needsUpdate = true;
    },
    // Branche la carte sur le matériau du sol ; la fonction retournée la débranche.
    attach(material) {
      const uniform = install(material);
      uniform.value = map;
      return () => { if (uniform.value === map) uniform.value = emptyMap(); };
    },
    dispose() { map.dispose(); }
  };
}
