import * as THREE from 'three';
import { createFireMaterial, fireFlicker } from './fire-shader.js';
import { applyEmberGlow } from './ember-glow.js';
import { createBurningLogs } from './burning-logs.js';
import { noise3 } from './log-geometry.js';
import { createDecoratedTree, lightPalettes, resolveLightPalette, treeDetail } from './christmas-tree.js';
import { createMantelExtras, MANTEL_STYLES } from './mantel-garland.js';
import { createGifts, buildRoom } from './christmas-tree-scene.js';
import { createCardGeometry, createConiferMaterials } from './conifer.js';
import { createCabinEnvironment } from './cabin-scene.js';
import { createHearthFacing } from './hearth.js';
import { buildHearthSlab } from './hearth-stones.js';
import { selectVariant, decorParams, decorBase } from './decor-models.js';
import { defaultParams } from './component-models.js';
import { lightLevel } from './lighting.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createHotChocolate, onSceneRender } from './life-common.js';
import { createGlassReflections } from './life-glass.js';
import { createSleepingCat } from './life-cat.js';
import { createDog, createRabbit, createOwl, createRobin } from './life-pets.js';
import { createAirDust } from './air-dust.js';
import { subsurface } from './subsurface.js';

// Flamme de bougie : goutte en révolution, rendue en émission additive (bords doux, sans voile).
// Vue de face, l'enveloppe jaune-blanc est plus lumineuse sur le pourtour que la zone sombre du
// cœur, juste au-dessus de la mèche (gaz non brûlés) ; base bleue (radicaux CH), pointe orangée
// qui s'estompe. Ondulation propre à chaque flamme (phase tirée de sa position dans le monde).
const candleFlameVertex = `
  uniform float time;
  varying vec3 vPos;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vPos = position;
    vec3 origin = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float phase = origin.x * 37.0 + origin.z * 11.0;
    float y = clamp(position.y / .11, 0.0, 1.0);
    vec3 p = position;
    // Ondulation : la pointe danse, la base reste accrochée à la mèche.
    p.x += y * y * .006 * (sin(time * 11.0 + phase) + .6 * sin(time * 23.0 + phase * 1.7));
    p.z += y * y * .004 * sin(time * 9.0 + phase * 2.3);
    vec4 world = modelMatrix * vec4(p, 1.0);
    vNormal = normalize(mat3(modelMatrix) * normal);
    vView = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const candleFlameFragment = `
  varying vec3 vPos;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    float y = clamp(vPos.y / .11, 0.0, 1.0);
    float facing = abs(dot(normalize(vNormal), normalize(vView)));
    // Enveloppe lumineuse, plus vive sur le pourtour (on la traverse sur une plus grande épaisseur).
    vec3 envelope = vec3(1.0, .74, .36) * 7.0;
    vec3 c = envelope * (.75 + .35 * (1.0 - facing));
    // Cœur sombre au-dessus de la mèche.
    float core = smoothstep(.55, .95, facing) * (1.0 - smoothstep(.12, .45, y)) * smoothstep(.0, .06, y);
    c = mix(c, vec3(.55, .28, .14) * 1.6, core * .8);
    // Base bleue, pointe orange qui s'éteint.
    c = mix(c, vec3(.25, .4, 1.0) * 1.4, (1.0 - smoothstep(.02, .16, y)) * (.4 + .6 * (1.0 - facing)));
    c = mix(c, vec3(1.0, .42, .1) * 4.0, smoothstep(.6, 1.0, y));
    // Bords doux : la silhouette se fond dans l'air, la pointe se dissout.
    float soft = smoothstep(.0, .45, facing) * (1.0 - smoothstep(.82, 1.0, y));
    gl_FragColor = vec4(c * soft, 1.0);
  }
`;

function flameGeometry() {
  const points = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    // Goutte : renflée au tiers inférieur, longue pointe effilée.
    points.push(new THREE.Vector2(Math.sin(Math.PI * Math.pow(t, .62)) * .02 * (1 - t * .5), t * .11));
  }
  return new THREE.LatheGeometry(points, 20);
}

// Corps de bougie : profil tourné centré verticalement (le moteur et applyDecor le mettent à
// l'échelle), sommet creusé par la fonte avec un rebord irrégulier, quelques coulures figées
// sur le flanc. L'attribut `waxGlow` porte la lueur de la flamme à travers la cire : forte au
// sommet, éteinte à quelques centimètres en dessous (diffusion dans une cire translucide).
function candleBodyGeometry(height, seed, extraDrips = false) {
  const r = .06, points = [];
  // Sommet fondu : lèvre arrondie et irrégulière, cuvette de cire liquide creusée autour de la mèche.
  const profile = [[0, 0], [r * 1.04, 0], [r * 1.05, .004], [r * 1.02, height * .5], [r, height - .012],
    [r * .99, height - .004], [r * .955, height], [r * .9, height - .004], [r * .78, height - .016],
    [r * .5, height - .022], [r * .2, height - .024], [0, height - .023]];
  for (const [x, y] of profile) points.push(new THREE.Vector2(x, y));
  const body = new THREE.LatheGeometry(points, 40);
  {
    // Rebord fondu : ondulation de la lèvre selon l'angle.
    const p = body.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y < height - .03) continue;
      const a = Math.atan2(p.getZ(i), p.getX(i)), rim = Math.hypot(p.getX(i), p.getZ(i)) > r * .85 ? 1 : .35;
      // Lèvre affaissée d'un côté (la flamme penche), festonnée ailleurs.
      p.setY(i, y + rim * (.007 * Math.sin(a + seed) + .004 * Math.sin(a * 3 + seed) + .0025 * Math.sin(a * 7 + seed * 2.3)));
    }
  }
  const parts = [body.toNonIndexed()];
  let state = seed * 9301 + 49297;
  const rand = () => ((state = (state * 9301 + 49297) % 233280) / 233280);
  // candleModel.drips : coulures supplémentaires, plus longues (tirées après les coulures
  // d'origine : la bougie neutre reste identique).
  const drips = 3 + Math.floor(rand() * 3), total = drips + (extraDrips ? 5 : 0);
  for (let k = 0; k < total; k++) {
    // Coulure : capsule étirée collée au flanc, partant du rebord.
    const reach = k < drips ? Math.min(.14, height * .45) : Math.min(.3, height * .8);
    const length = .025 + rand() * reach, width = .006 + rand() * .005;
    const drip = new THREE.CapsuleGeometry(width, length, 4, 8);
    drip.scale(.6, 1, 1);
    const a = rand() * Math.PI * 2;
    drip.rotateY(-a);
    drip.translate(Math.cos(a) * (r * 1.01), height - length / 2 - .004, Math.sin(a) * (r * 1.01));
    parts.push(drip.toNonIndexed());
  }
  for (const part of parts) {
    part.deleteAttribute('uv');
    part.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(part.attributes.position.count * 2), 2));
  }
  const geometry = mergeGeometries(parts);
  const p = geometry.attributes.position, glow = new Float32Array(p.count);
  const level = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    glow[i] = Math.exp(-Math.max(0, height - p.getY(i)) / .045);
    level[i] = Math.min(1, Math.max(0, p.getY(i) / height));
  }
  geometry.setAttribute('waxGlow', new THREE.BufferAttribute(glow, 1));
  geometry.setAttribute('waxHeight', new THREE.BufferAttribute(level, 1));
  geometry.translate(0, -height / 2, 0);
  geometry.computeVertexNormals();
  return geometry;
}

// Cire translucide (diffusion sous la surface simulée, sans transmission coûteuse) :
//  - la flamme éclaire la cire de l'intérieur : lueur orangée intense sous la lèvre, qui décroît
//    sur quelques centimètres ; plus forte en bord de silhouette (la lumière y traverse moins de cire) ;
//  - la lumière reçue est « adoucie » (enroulement) et teintée chaude ; le pied, loin de la flamme
//    et dans l'ombre du manteau, reste plus sombre.
// Un seul programme partagé par toutes les bougies.
function createWaxMaterial() {
  const material = new THREE.MeshPhysicalMaterial({ color: 0xd6c6a8, roughness: .55, sheen: .6, sheenColor: 0xffe2bc, sheenRoughness: .5 });
  const glow = { value: 1 };
  material.userData.waxGlow = glow;
  material.onBeforeCompile = shader => {
    shader.uniforms.waxGlowLevel = glow;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float waxGlow;\nattribute float waxHeight;\nvarying float vWaxGlow;\nvarying float vWaxHeight;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWaxGlow = waxGlow;\nvWaxHeight = waxHeight;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float waxGlowLevel;\nvarying float vWaxGlow;\nvarying float vWaxHeight;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Pied plus sombre et plus terne (cire plus épaisse, moins éclairée).
        diffuseColor.rgb *= mix(.5, 1.0, smoothstep(.0, .8, vWaxHeight));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float rim = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
          float sss = vWaxGlow * (.55 + .9 * rim);
          // Rampe de diffusion : jaune-orangé sous la flamme, rouge-orangé plus bas dans la cire.
          vec3 scatter = mix(vec3(.85, .32, .08), vec3(1.0, .62, .3), vWaxGlow);
          totalEmissiveRadiance += scatter * sss * waxGlowLevel * 2.2;
        }`);
  };
  material.customProgramCacheKey = () => 'wl-wax-sss';
  return subsurface(material, 'wax');
}

// Bruit de valeur périodique simple (textures calculées sans canevas).
function valueNoise(size, cells, seed) {
  const grid = new Float32Array(cells * cells);
  let state = seed;
  for (let i = 0; i < grid.length; i++) grid[i] = (state = (state * 16807) % 2147483647) / 2147483647;
  return (x, y) => {
    const fx = x / size * cells, fy = y / size * cells, ix = Math.floor(fx), iy = Math.floor(fy);
    const tx = fx - ix, ty = fy - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const g = (a, b) => grid[((b % cells) + cells) % cells * cells + ((a % cells) + cells) % cells];
    return g(ix, iy) * (1 - sx) * (1 - sy) + g(ix + 1, iy) * sx * (1 - sy) + g(ix, iy + 1) * (1 - sx) * sy + g(ix + 1, iy + 1) * sx * sy;
  };
}
function dataTexture(size, height, fill, srgb = true) {
  const data = new Uint8Array(size * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < size; x++) data.set(fill(x, y), (y * size + x) * 4);
  const texture = new THREE.DataTexture(data, size, height, THREE.RGBAFormat);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true; texture.needsUpdate = true;
  return texture;
}
// Fonte : noir graphité légèrement moucheté, plaques de rouille brun-orangé discrètes.
function rustTexture() {
  const size = 128, a = valueNoise(size, 6, 7), b = valueNoise(size, 23, 11), c = valueNoise(size, 64, 13);
  return dataTexture(size, size, (x, y) => {
    const patch = Math.min(1, Math.max(0, (a(x, y) * .65 + b(x, y) * .35 - .58) / .14));
    const speck = .85 + .3 * c(x, y);
    const iron = [28, 27, 27].map(v => v * speck), rust = [92 + 30 * b(x, y), 46 + 12 * c(x, y), 26];
    return [...iron.map((v, i) => v + (rust[i] - v) * patch * .75), 255];
  });
}
// Cendre poudreuse : alpha irrégulier, dense au fond (contre le foyer), qui s'éclaircit vers l'avant.
function ashTexture() {
  const w = 256, h = 96, a = valueNoise(w, 9, 17), b = valueNoise(w, 31, 19), c = valueNoise(w, 90, 23);
  return dataTexture(w, h, (x, y) => {
    const back = y / h; // v = 1 : côté foyer
    const edge = Math.min(1, Math.min(x, w - 1 - x) / (w * .12));
    const density = Math.max(0, (a(x, y * 2.6) * .6 + b(x, y * 2.6) * .4) - .52 + .6 * back * back) * 2.1;
    // Bord avant fondu (contour irrégulier) : sinon une ligne claire traverse la dalle.
    const t = Math.max(0, Math.min(1, (back - .06 - .22 * a(x * 1.7, y * 1.3)) / .4));
    const alpha = Math.min(1, density * edge) * (.55 + .45 * c(x, y * 2.6)) * t * t * (3 - 2 * t);
    const v = 140 + 70 * b(x * 2.3, y * 4) + 40 * c(x, y * 2.6);
    return [v, v * .98, v * .95, Math.round(255 * Math.min(.85, alpha))];
  });
}

// Nappe de cendre en relief : plan (repère x, y) dont la hauteur z suit `height`.
function ashHeap(width, depth, nx, ny, height) {
  const geometry = new THREE.PlaneGeometry(width, depth, nx, ny), p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, height(p.getX(i), p.getY(i)));
  geometry.computeVertexNormals();
  return geometry;
}

// Halo de flamme : disque additif très doux (diffusion dans l'air et l'objectif).
function haloTexture() {
  // Profil calculé (pas de canevas : la scène se construit aussi hors navigateur, dans les tests).
  const size = 64, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = Math.min(1, Math.hypot(x + .5 - size / 2, y + .5 - size / 2) / (size / 2));
    const a = (.9 * Math.exp(-r * r * 30) + .3 * Math.exp(-r * r * 6)) * (1 - r * r);
    const i = (y * size + x) * 4;
    data[i] = 255; data[i + 1] = 180 + 40 * Math.exp(-r * r * 20); data[i + 2] = 110 + 50 * Math.exp(-r * r * 30);
    data[i + 3] = Math.round(255 * Math.min(1, a));
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true; texture.needsUpdate = true;
  return texture;
}

function addMesh(parent, geometry, material, x, y, z, { cast = true, receive = true } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z); mesh.castShadow = cast; mesh.receiveShadow = receive;
  parent.add(mesh); return mesh;
}

// Boîte dont les UV sont proportionnelles aux dimensions réelles (texture à l'échelle).
function scaledBox(w, h, d, texel = 1, segments = [1, 1, 1]) {
  const geometry = new THREE.BoxGeometry(w, h, d, ...segments);
  const uv = geometry.attributes.uv, normal = geometry.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i));
    const su = nx > .5 ? d : w, sv = ny > .5 ? d : h;
    uv.setXY(i, uv.getX(i) * su / texel, uv.getY(i) * sv / texel);
  }
  return geometry;
}


// Ombrage de la pièce (murs enduits, parquet) chaîné après le détail de surface des textures :
//  - occlusion des angles : jonctions mur/sol, mur/plafond et coins de la pièce plus sombres ;
//  - marbrure basse fréquence de l'enduit (reprises de truelle, chaux inégale) ;
//  - lumière du feu renvoyée (indirecte) : chaude, décroît avec la distance au foyer, suit
//    l'intensité de la lumière du feu ;
//  - parquet : teinte propre à chaque rang de lames (plus blond, plus brun, plus gris).
// Uniforms partagés : un seul programme par matériau, aucune boucle.
const roomShadingChunk = `
  varying vec3 vRoomPos;
  uniform vec3 roomFirePos;
  uniform float roomFire;
  uniform vec4 roomBox; // demi-largeur, z du mur du fond, hauteur, profondeur
  uniform float roomPlanks; // 1 : parquet d'origine à rangs de lames ; 0 : autre sol choisi
  float roomHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float roomNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
    return mix(mix(roomHash(i), roomHash(i + vec2(1, 0)), u.x), mix(roomHash(i + vec2(0, 1)), roomHash(i + vec2(1, 1)), u.x), u.y);
  }
`;
function roomShading(material, uniforms, { plaster = false, planks = false } = {}) {
  const previous = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const previousKey = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey.call(material) : '';
  material.onBeforeCompile = (shader, renderer) => {
    previous?.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRoomPos;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vRoomPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${roomShadingChunk}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          vec3 p = vRoomPos;
          ${plaster ? `
          // Enduit : marbrure large et douce, voile plus fin.
          vec2 q = vec2(p.x + p.z, p.y);
          float m = .6 * roomNoise(q * .45) + .4 * roomNoise(q * 1.7 + 11.0);
          diffuseColor.rgb *= .9 + .2 * m;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.03, 1.0, .95), roomNoise(q * .2 + 3.0));` : ''}
          ${planks ? `
          // Rang de lames (8 par tuile de texture) : teinte et valeur propres.
          #ifdef USE_MAP
            float row = floor(vMapUv.y * 8.0), tileX = floor(vMapUv.x);
            float h = roomHash(vec2(row + 17.0 * floor(vMapUv.y), tileX * 3.1));
            float g = roomHash(vec2(row * 1.7, tileX + 5.0));
            diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(.8, .8, .84), vec3(1.16, 1.07, .96), h) * (.92 + .16 * g), roomPlanks);
          #endif` : ''}
          // Occlusion des angles et jonctions.
          float occ = mix(.55, 1.0, smoothstep(.0, .9, p.y));
          occ *= mix(.6, 1.0, smoothstep(.0, 1.4, roomBox.z - p.y));
          occ *= mix(.5, 1.0, smoothstep(.0, 1.8, roomBox.x - abs(p.x)));
          occ *= mix(.55, 1.0, smoothstep(.0, 1.6, p.z - roomBox.y));
          ${planks ? 'occ = mix(1.0, occ, .6);' : ''}
          diffuseColor.rgb *= occ;
        }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          // Lumière du feu renvoyée par la pièce : décroît avec la distance au foyer.
          vec3 d = vRoomPos - roomFirePos;
          float fall = 1.0 / (1.0 + dot(d, d) * .45);
          // Seule la pièce devant l'ouverture reçoit ce rebond : derrière les jambages, rien.
          fall *= smoothstep(-.15, .7, d.z);
          reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, .5, .2) * roomFire * fall;
        }`);
  };
  material.customProgramCacheKey = () => `${previousKey}|room:${plaster ? 1 : 0}${planks ? 1 : 0}`;
  material.needsUpdate = true;
}

// Finitions de la pièce : plinthes moulurées sur trois murs, chambranle et appui de fenêtre épais.
function refineRoom(root, room, { width, depth, wallZ, window: win }, fireLight, hearth) {
  const uniforms = { roomFirePos: { value: new THREE.Vector3() }, roomFire: { value: 0 }, roomBox: { value: new THREE.Vector4(width / 2, wallZ, 7, depth) }, roomPlanks: { value: 1 } };
  room.setSurfaces.onChange = floorId => { uniforms.roomPlanks.value = floorId === 'classic' ? 1 : 0; };
  const update = () => {
    fireLight.getWorldPosition(uniforms.roomFirePos.value);
    uniforms.roomFire.value = hearth.visible && fireLight.visible ? fireLight.intensity * .012 : 0;
  };
  roomShading(room.plaster, uniforms, { plaster: true });
  const floorMaterial = room.floor.material;
  roomShading(floorMaterial, uniforms, { planks: true });
  // Vernis satiné : le reflet du feu s'allonge sur les lames.
  floorMaterial.roughness = .46;
  // Sous le vernis, le fil du bois se lit à la couleur, à peine au relief : reflet lisse, non bosselé.
  floorMaterial.normalScale.setScalar(.35);
  // Parquet d'origine tel que retouché ici : c'est lui que rétablit le choix « classic ».
  Object.assign(room.surfaces.floor.base, { roughness: floorMaterial.roughness, normalScale: floorMaterial.normalScale.clone() });
  room.floor.onBeforeRender = update;
  // Plinthe d'origine : remplacée par une plinthe plus haute, peinte, à moulure.
  let sill = null, frame = null;
  root.traverse(mesh => {
    const p = mesh.geometry?.parameters;
    if (!mesh.isMesh || mesh.geometry.type !== 'BoxGeometry') return;
    if (Math.abs(p.width - width) < 1e-3 && Math.abs(p.height - .16) < 1e-3) mesh.visible = false;
    if (win && Math.abs(p.width - (win.w + .35)) < 1e-3 && Math.abs(p.height - .06) < 1e-3) { sill = mesh; frame = mesh.material; }
  });
  const paint = new THREE.MeshStandardMaterial({ color: 0xbdb3a2, roughness: .5 });
  const add = (name, geometry, material, x, y, z, ry = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name; mesh.position.set(x, y, z); mesh.rotation.y = ry;
    mesh.castShadow = mesh.receiveShadow = true; root.add(mesh);
    return mesh;
  };
  const skirting = (side, length, x, z, ry) => {
    add(`skirting-${side}`, new THREE.BoxGeometry(length, .2, .028), paint, x, .1, z, ry);
    // Moulure : quart-de-rond en tête et petite doucine.
    const cap = add(`skirting-${side}-moulding`, new THREE.CylinderGeometry(.016, .016, length, 8), paint, x, .2, z, ry);
    cap.rotation.set(0, ry, Math.PI / 2, 'YXZ');
  };
  // Devant le lambris (face avant à 5 cm du mur).
  skirting('back', width, 0, wallZ + .064, 0);
  for (const side of [-1, 1]) skirting(side < 0 ? 'left' : 'right', depth, side * (width / 2 - .014), wallZ + depth / 2, side * Math.PI / 2);
  if (win && frame) {
    const { x, y, w, h } = win, left = x - w / 2, right = x + w / 2, bottom = y - h / 2, top = y + h / 2;
    // Chambranle (12 cm, en saillie de 3 cm) avec chapeau mouluré au-dessus.
    const casing = .13, t = .032, z = wallZ + t / 2;
    add('window-casing-left', new THREE.BoxGeometry(casing, h + casing, t), frame, left - casing / 2, y + casing / 2, z);
    add('window-casing-right', new THREE.BoxGeometry(casing, h + casing, t), frame, right + casing / 2, y + casing / 2, z);
    add('window-casing-top', new THREE.BoxGeometry(w + casing * 2, casing, t), frame, x, top + casing / 2, z);
    add('window-casing-cap', new THREE.BoxGeometry(w + casing * 2 + .08, .045, t + .03), frame, x, top + casing + .022, z + .015);
    // Appui épais (tablette de 4,5 cm qui déborde de 22 cm) et bandeau dessous.
    if (sill) {
      sill.geometry.dispose();
      sill.geometry = new THREE.BoxGeometry(w + casing * 2 + .12, .045, .52);
      sill.position.set(x, bottom - .0225, wallZ + .1);
    }
    add('window-apron', new THREE.BoxGeometry(w + casing * 2, .12, t), frame, x, bottom - .045 - .06, z);
  }
}

// Réglage « Lumière de la pièce » : roomLight multiplie l'intensité des lampes d'ambiance,
// roomLightTint teinte leur couleur (-1 froid, +1 chaud, mélange jusqu'à 60 %). Une émission sans
// lampe (abat-jour d'applique) suit le facteur sur sa couleur.
const ROOM_WARM = new THREE.Color(0xffb36b), ROOM_COOL = new THREE.Color(0xbcd4ff);
function applyRoomLight(lamps, s) {
  const level = s.roomLight ?? 1, tint = s.roomLightTint ?? 0;
  const goal = tint >= 0 ? ROOM_WARM : ROOM_COOL, mix = Math.abs(tint) * .6;
  for (const lamp of lamps) {
    lamp.color.copy(lamp.base).lerp(goal, mix);
    if (lamp.light) lamp.light.intensity = lamp.intensity * level; else lamp.color.multiplyScalar(level);
  }
}

// Applique : platine de laiton, bras court, abat-jour de lin éclairé de l'intérieur (émission),
// et flaque de lumière douce sur le mur (dégradé additif, sans lumière dynamique de plus).
function createSconce(wallX, y, z) {
  const group = new THREE.Group(); group.name = 'wall-sconce';
  group.position.set(wallX, y, z);
  const brass = new THREE.MeshStandardMaterial({ color: 0xa8854a, metalness: .85, roughness: .35 });
  addMesh(group, new THREE.CylinderGeometry(.06, .06, .02, 24).rotateZ(Math.PI / 2), brass, .01, -.12, 0);
  addMesh(group, new THREE.CylinderGeometry(.012, .012, .2, 8).rotateZ(Math.PI / 2), brass, .1, -.1, 0);
  const shade = addMesh(group, new THREE.CylinderGeometry(.09, .14, .2, 32, 1, true), new THREE.MeshStandardMaterial({
    color: 0xeadcc2, emissive: 0xffa85a, emissiveIntensity: 2.2, roughness: .95, side: THREE.DoubleSide }), .2, 0, 0, { cast: false });
  shade.userData.noAO = true; shade.name = 'sconce-shade';
  const size = 64, data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = (i + .5) / size * 2 - 1, v = (j + .5) / size * 2 - 1;
    // Cône de lumière vers le haut et vers le bas depuis l'abat-jour ouvert.
    const a = Math.exp(-(u * u) / (.12 + .3 * Math.abs(v))) * Math.exp(-v * v * 2.2);
    const g = Math.round(255 * Math.min(1, a)); data.set([g, g, g, 255], (j * size + i) * 4);
  }
  const glowMap = new THREE.DataTexture(data, size, size); glowMap.needsUpdate = true;
  glowMap.magFilter = glowMap.minFilter = THREE.LinearFilter;
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.4), new THREE.MeshBasicMaterial({
    color: new THREE.Color(1, .62, .32).multiplyScalar(.22), alphaMap: glowMap, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending }));
  glow.rotation.y = Math.PI / 2; glow.position.set(.006, 0, 0); glow.userData.noAO = true; glow.name = 'sconce-glow';
  group.add(glow);
  return group;
}

// Consommation des bougies au fil de la journée (réglage candleBurn) : pleines à 6 h, 25 % à minuit
// et jusqu'à 6 h, linéaire entre les deux.
export function candleBurnFraction(date) {
  const h = date.getHours() + date.getMinutes()/60;
  return h >= 6 && h < 24 ? 1 - .75*(h - 6)/18 : .25;
}

export function createFireplaceScene(scene, { textures, cabin = false, settings, quality = 'medium' }) {
  const root = new THREE.Group();
  scene.add(root);
  scene.background = new THREE.Color(0x07090c);
  const hemisphere = new THREE.HemisphereLight(0xa8b8d0, 0x2a1810, .12);
  hemisphere.name = 'ambient-light';
  scene.add(hemisphere);
  // Clair de lune froid entrant par la fenêtre.
  const moon = new THREE.DirectionalLight(0x9db4dc, .55);
  moon.name = 'moonlight';
  moon.position.set(-6, 8, -9);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.camera.left = -9; moon.shadow.camera.right = 9;
  moon.shadow.camera.top = 9; moon.shadow.camera.bottom = -9;
  // Portée courte : le biais est relatif à elle, et sur 500 m il laissait filtrer la lune au ras du mur.
  moon.shadow.camera.near = 1; moon.shadow.camera.far = 32;
  moon.shadow.bias = -.0002; moon.shadow.normalBias = .01;
  scene.add(moon);

  // Vie : horloge des éléments animés (recopie du temps du feu, avancé à chaque image par le
  // moteur) et reflets de la pièce dans les vitres (life-glass.js).
  const lifeTime = { value: 0 };
  if (quality !== 'low') scene.add(createAirDust(lifeTime, [-5, .15, -3.4], [5, 3.8, 4]));
  const reflections = createGlassReflections(scene, cabin
    ? { box: { min: [-7.5, 0, -4.1], max: [7.5, 7, 9] }, probe: [0, 1.8, 2.5], enabled: quality !== 'low',
      closure: [{ size: [15, 7], position: [0, 3.5, 9], rotation: [0, Math.PI, 0], color: 0x7a5236 },
        { lamp: [-7, 3.2, 8.8] }, { lamp: [7, 3.2, 8.8] }] }
    : { box: { min: [-9, 0, -4.4], max: [9, 7, 12] }, probe: [0, 1.8, 3], enabled: quality !== 'low',
      closure: [{ size: [18, 7], position: [0, 3.5, 12], rotation: [0, Math.PI, 0], color: 0x9a8b78 },
        { size: [18, 16], position: [0, 7, 4], rotation: [Math.PI / 2, 0, 0], color: 0x9a8b78 }] });
  let floor, room = null;
  const roomSpec = { width: 18, depth: 16, wallZ: -4, window: { x: -4.6, y: 3.4, w: 2.3, h: 2.6 } };
  if (cabin) {
    const floorSet = textures.pbr('planks', { tone: [.4, .26, .15], planks: 8, seed: 3 }, [15/2.4, 12/1.6]);
    // Parquet ciré : légèrement satiné (un vernis clearcoat coûterait un programme de shader de plus).
    floor = addMesh(root, new THREE.PlaneGeometry(15, 12),
      new THREE.MeshStandardMaterial({ ...floorSet, roughness: .82 }), 0, 0, 2, { cast: false });
    floor.rotation.x = -Math.PI/2; floor.name = 'floor';
  } else {
    room = buildRoom(root, textures, { ...roomSpec, quality, lifeTime, reflections });
    floor = room.floor;
  }

  // Cheminée en pierres maçonnées, foyer en briques réfractaires noircies, âtre en ardoise.
  const hearth = new THREE.Group();
  hearth.name = 'hearth';
  root.add(hearth);
  const setFacing = createHearthFacing(hearth, textures);
  // Briques réfractaires (23 × 7,6 cm) noircies par la suie : la texture porte l'appareil, les
  // taches et les fissures ; la densité de suie, elle, dépend de la place dans le foyer et passe par
  // les couleurs de sommets (parois subdivisées) : dense en haut et au-dessus des flammes, plus
  // légère dans les angles bas, où la brique chamois reste visible à la lueur du feu.
  const brickSize = textures.quality === 'low' ? 512 : 1024;
  const sootSet = textures.pbr('firebrick', { size: brickSize });
  // Suie : diffusion pure (Lambert), sans reflet. Même à rugosité maximale, le reflet de Fresnel
  // d'un matériau standard (≈ 4 %) éclaircissait le fond en beige si près de la lumière du feu ;
  // la suie absorbe presque tout.
  const soot = new THREE.MeshLambertMaterial({ map: sootSet.map, normalMap: sootSet.normalMap, vertexColors: true });
  soot.normalScale.set(1.2, 1.2);
  const sootWall = (name, w, h, d, x, y, z, segments) => {
    const geometry = scaledBox(w, h, d, 1.84, segments);
    const p = geometry.attributes.position, colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const px = p.getX(i) + x, py = p.getY(i) + y, pz = p.getZ(i) + z;
      // Panache de fumée : centré sur le feu, s'élargit en montant ; les angles du fond restent plus clairs.
      const height = Math.min(1, Math.max(0, (py - .25) / 2.2));
      const width = .45 + .5 * height;
      const plume = Math.exp(-(px * px) / (2 * width * width));
      const depth = Math.min(1, Math.max(0, (pz + 3.5) / 1));
      const wobble = .08 * Math.sin(px * 7.3 + py * 3.1) * Math.sin(py * 5.7 - px * 2.3);
      const density = Math.min(1, Math.max(0, .32 + .55 * height + .45 * plume * (.3 + height) - .3 * depth + wobble));
      const shade = .2 * Math.pow(1 - density, 1.8) + .018;
      colors[i * 3] = shade; colors[i * 3 + 1] = shade * .93; colors[i * 3 + 2] = shade * .88;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mesh = addMesh(hearth, geometry, soot, x, y, z);
    mesh.name = name;
    return mesh;
  };
  const slateSet = textures.pbr('stone', { tone: [.25, .27, .29], cleft: true, seed: 23 });
  const slate = new THREE.MeshStandardMaterial({ ...slateSet, vertexColors: true, roughness: 1, metalness: 0 });
  // Fond du foyer jusqu'à 2,15 m, puis l'avaloir : une ouverture noire sur toute la largeur utile
  // où la fumée s'engouffre dans le conduit (sans elle, flammes et fumée semblaient s'évaporer
  // contre un plafond plein). Deux retours de briques l'encadrent.
  sootWall('firebox-back', 2.1, 2.15, .1, 0, 1.075, -3.55, [28, 29, 1]);
  for (const side of [-1, 1]) sootWall(`firebox-throat-cheek-${side < 0 ? 'left' : 'right'}`, .3, .55, .1, side * .9, 2.425, -3.55, [4, 8, 1]);
  const throat = addMesh(hearth, new THREE.BoxGeometry(1.5, .55, .16), new THREE.MeshBasicMaterial({ color: 0x030202 }), 0, 2.425, -3.62);
  throat.name = 'firebox-throat'; throat.castShadow = throat.receiveShadow = false; throat.userData.noAO = true;
  sootWall('firebox-side-left', .08, 2.7, 1, -1.02, 1.35, -3.1, [1, 36, 14]);
  sootWall('firebox-side-right', .08, 2.7, 1, 1.02, 1.35, -3.1, [1, 36, 14]);
  addMesh(hearth, buildHearthSlab({ quality: textures.quality }), slate, 0, 0, 0).name = 'hearth-slab';
  // Chenets et grille en fonte : noir mat graphité, rouille légère par plaques (texture calculée,
  // sans canevas : la scène se construit aussi hors navigateur).
  const iron = new THREE.MeshStandardMaterial({ map: rustTexture(), color: 0xffffff, metalness: .55, roughness: .72 });
  for (const [k, x] of [-.55, .55].entries()) {
    addMesh(hearth, new THREE.BoxGeometry(.05, .05, .7), iron, x, .3, -2.65).name = `andiron-${k + 1}`;
    addMesh(hearth, new THREE.CylinderGeometry(.025, .025, .3, 8), iron, x, .3, -2.32).name = `andiron-post-${k + 1}`;
  }
  // Grille à bûches : deux longerons sur pieds courts, barreaux ronds en travers.
  let gratePart = 0;
  for (const [k, x] of [-.46, .46].entries()) {
    addMesh(hearth, new THREE.BoxGeometry(.035, .03, .74), iron, x, .19, -2.7).name = `grate-rail-${k + 1}`;
    for (const z of [-2.38, -3.02]) addMesh(hearth, new THREE.BoxGeometry(.03, .06, .03), iron, x, .16, z).name = `grate-foot-${++gratePart}`;
  }
  const bar = new THREE.CylinderGeometry(.011, .011, .98, 8).rotateZ(Math.PI / 2);
  for (let k = 0; k < 6; k++) addMesh(hearth, bar, iron, 0, .2, -2.4 - k * .12).name = `grate-bar-${k + 1}`;
  // Barreau avant relevé (retient les bûches).
  addMesh(hearth, bar, iron, 0, .28, -2.36).name = 'grate-front-bar';

  // Lit de braises : morceaux de charbon dont la lueur suit l'intensité du feu.
  const coalSet = textures.pbr('stone', { tone: [1, .55, .25], cells: 12, seed: 33 });
  // Charbons : croûte noire, craquelures incandescentes orange-rouge (voir ember-glow.js) ;
  // la couleur d'instance distingue le charbon (presque noir) de la cendre grise, qui ne luit plus.
  const emberMaterial = applyEmberGlow(new THREE.MeshLambertMaterial({ color: 0xffffff, normalMap: coalSet.normalMap,
    emissive: 0xff4a0a, emissiveIntensity: .75 }), { scale: 15, crackWidth: .7, gain: .9, ash: true });
  // Morceau bosselé : icosaèdre subdivisé, déformé par un bruit déterministe puis aplati.
  const coalGeometry = new THREE.IcosahedronGeometry(.06, 2);
  {
    const p = coalGeometry.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      // Éclats de charbon : cassures franches à deux échelles, allongés dans le fil du bois.
      const bump = .62 + .72 * noise3(v.x * 38 + 5, v.y * 38, v.z * 38) + .3 * (noise3(v.x * 95, v.y * 95 + 7, v.z * 95) - .5);
      v.multiplyScalar(bump); v.y *= .6; v.x *= 1.3;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    coalGeometry.computeVertexNormals();
  }
  const coalCount = 120, rand = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const coals = new THREE.InstancedMesh(coalGeometry, emberMaterial, coalCount);
  coals.name = 'ember-bed';
  const t = new THREE.Object3D(), coalColor = new THREE.Color();
  for (let i = 0; i < coalCount; i++) {
    const a = i * 2.4, r = Math.sqrt(i / coalCount) * .6;
    const edge = r / .6;
    t.position.set(Math.cos(a) * r * 1.2, .15 + rand() * .05 - edge * .02, -2.75 + Math.sin(a) * r * .45);
    t.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    t.scale.setScalar(.55 + rand() * .9); t.updateMatrix();
    coals.setMatrixAt(i, t.matrix);
    // Cendre surtout en bordure du lit, charbon au centre.
    const ash = rand() < .08 + .3 * edge * edge;
    coalColor.setRGB(...(ash ? [.16, .155, .15] : [.03, .026, .024])).multiplyScalar(.85 + rand() * .3);
    coals.setColorAt(i, coalColor);
  }
  hearth.add(coals);
  // Lit de cendres sous les charbons : poudre grise mate, quelques points encore rouges.
  const ashMaterial = applyEmberGlow(new THREE.MeshLambertMaterial({ color: 0x3a3634, emissive: 0xff4a0a, emissiveIntensity: .75 }),
    { scale: 34, crackWidth: .22, gain: .18 });
  // Tas irréguliers au contour fondu : le bord passe sous la sole par endroits.
  const ashBed = new THREE.Mesh(ashHeap(2, 2, 72, 72, (x, y) => {
    const r = Math.hypot(x, y) + (noise3(x * 3, y * 3, 2) - .5) * .5;
    return Math.max(0, 1 - r * r) * (.012 + .07 * noise3(x * 3.5 + 9, y * 5, 0) ** 2) - (r > .9 ? .012 : 0)
      + (noise3(x * 19, y * 19, 4) - .5) * .008;
  }), ashMaterial);
  ashBed.name = 'ash-bed';
  ashBed.rotation.x = -Math.PI / 2; ashBed.scale.set(.78, .34, 1); ashBed.position.set(0, .145, -2.75);
  ashBed.receiveShadow = true; ashBed.userData.noAO = true;
  // Même horloge et même intensité que les charbons (pilotés par le moteur) : feu éteint, cendre éteinte.
  ashMaterial.userData.ember.emberTime = emberMaterial.userData.ember.emberTime;
  ashBed.onBeforeRender = () => { ashMaterial.emissiveIntensity = emberMaterial.emissiveIntensity; };
  hearth.add(ashBed);
  // Cendre tombée sur les dalles devant l'ouverture : voile gris clair poudreux, irrégulier,
  // dense contre le foyer et qui s'éclaircit vers la pièce.
  // Quelques petits tas gris près de la grille, jamais jusqu'au bord avant du voile.
  const piles = [[-.55, .25, .24, .045], [-.12, .3, .17, .034], [.38, .27, .28, .052], [.72, .19, .13, .022], [.12, .22, .15, .024]];
  const dustHeaps = ashHeap(2.1, .8, 140, 56, (x, y) => piles.reduce((h, [px, py, r, top]) => {
    const d = Math.hypot(x - px, (y - py) * 1.9) / r + (noise3(x * 14, y * 14, 1) - .5) * .7;
    return h + top * Math.max(0, 1 - d * d);
  }, 0) * (.75 + .5 * noise3(x * 45, y * 45, 3))
    // Mottes et grumeaux : la cendre accroche la lumière rasante des braises.
    * (.8 + .4 * noise3(x * 24, y * 24, 6)));
  const ashDust = new THREE.Mesh(dustHeaps, new THREE.MeshLambertMaterial({ color: 0x8e8882,
    map: ashTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  ashDust.rotation.x = -Math.PI / 2; ashDust.position.set(0, .1405, -2.12); ashDust.receiveShadow = true;
  ashDust.name = 'ash-dust';
  hearth.add(ashDust);
  // Quelques braises tombées sur l'âtre : mêmes morceaux, plus petits, qui rougeoient faiblement.
  const strayMaterial = applyEmberGlow(new THREE.MeshLambertMaterial({ color: 0xffffff, normalMap: coalSet.normalMap,
    emissive: 0xff4a0a, emissiveIntensity: .75 }), { scale: 15, crackWidth: .7, gain: .7, ash: true });
  const strays = new THREE.InstancedMesh(coalGeometry, strayMaterial, 9);
  strays.name = 'stray-embers';
  {
    let seed = 91;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const strayColor = new THREE.Color();
    for (let i = 0; i < strays.count; i++) {
      t.position.set((random() - .5) * 1.3, .148, -2.42 + random() * random() * .45);
      t.rotation.set(random() * .6, random() * 6.28, random() * .6);
      t.scale.setScalar(.25 + random() * .3); t.updateMatrix(); strays.setMatrixAt(i, t.matrix);
      strayColor.setRGB(...(random() < .35 ? [.16, .155, .15] : [.03, .026, .024]));
      strays.setColorAt(i, strayColor);
    }
    t.scale.setScalar(1);
  }
  strays.castShadow = strays.receiveShadow = true;
  strayMaterial.userData.ember.emberTime = emberMaterial.userData.ember.emberTime;
  strays.onBeforeRender = () => { strayMaterial.emissiveIntensity = emberMaterial.emissiveIntensity * .9; };
  hearth.add(strays);

  const burningLogs = createBurningLogs(textures, { name: 'log' });
  burningLogs.root.name = 'burning-logs';
  burningLogs.root.position.set(0, -.08, -.55);
  hearth.add(burningLogs.root);

  const fireMaterial = createFireMaterial();
  const fire = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), fireMaterial);
  fire.scale.set(1.45, 1.8, .7);
  fire.position.set(0, 1.25, -2.85);
  fire.userData.noAO = true; fire.name = 'fire';
  hearth.add(fire);
  const fireLight = new THREE.PointLight(0xff7a2a, 15, 12, 2);
  fireLight.name = 'fire-light';
  // Au milieu des flammes, à l'aplomb de l'ouverture et assez haut : trop près des bûches,
  // l'atténuation en 1/d² surexposait l'écorce (gris clair) et le fond de suie.
  // Un peu en retrait dans le foyer : les jambages de la cheminée font écran et les murs situés
  // derrière eux restent dans l'ombre (la lumière ne « traverse » plus le muret).
  fireLight.position.set(0, 1.45, -2.56);
  fireLight.castShadow = true;
  fireLight.shadow.mapSize.set(1024, 1024);
  // Biais normal plutôt que biais de profondeur seul : pas d'« acné » ni de marches sur l'enduit.
  fireLight.shadow.bias = -.0006; fireLight.shadow.normalBias = .03; fireLight.shadow.radius = 3;
  fireLight.shadow.camera.near = .2;
  hearth.add(fireLight);
  // Lueur portée : le moteur fixe l'intensité à chaque image ; juste avant le rendu (et avant la
  // collecte des lumières), on la module par le même vacillement que les flammes, et on déplace un
  // peu la source (les ombres portées bougent avec les langues). Facteur appliqué sans cumul.
  const flickerState = { written: NaN, base: 0 }, fireLightHome = fireLight.position.clone();
  const previousSceneRender = scene.onBeforeRender;
  scene.onBeforeRender = (...args) => {
    previousSceneRender?.apply(scene, args);
    if (!hearth.parent) return;
    lifeTime.value = fireMaterial.uniforms.time.value;
    reflections.update(args[0], fireMaterial.uniforms.time.value, fireMaterial.uniforms.loopPeriod.value);
    const f = fireFlicker(fireMaterial.uniforms.time.value, fireMaterial.uniforms.loopPeriod.value);
    if (fireLight.intensity !== flickerState.written) flickerState.base = fireLight.intensity;
    flickerState.written = fireLight.intensity = flickerState.base * (1 + .16 * f);
    // Déplacement infime : au-delà, les bords d'ombre « grouillent » d'une image à l'autre sur les murs.
    fireLight.position.set(fireLightHome.x + .008 * f, fireLightHome.y + .006 * f, fireLightHome.z);
  };
  if (room) refineRoom(root, room, roomSpec, fireLight, hearth);
  // Applique murale allumée sur le mur de gauche : un peu de lumière chaude dans la pénombre,
  // et c'est elle que la vitre voisine renvoie (reflet, voir life-glass.js).
  const sconce = room ? createSconce(-roomSpec.width / 2, 3.15, 1.5) : null;
  if (sconce) root.add(sconce);
  // Lampes d'ambiance de la pièce (pas le feu, les bougies ni les guirlandes) : intensité et couleur
  // d'origine, relues par applyRoomLight à chaque changement de réglage.
  const roomLamps = [hemisphere, moon].map(light => ({ light, intensity: light.intensity, color: light.color, base: light.color.clone() }));
  if (sconce) for (const [name, color] of [['sconce-glow', 'color'], ['sconce-shade', 'emissive']]) {
    const material = sconce.getObjectByName(name).material;
    roomLamps.push({ light: null, color: material[color], base: material[color].clone() });
  }

  // Panier de bûches à côté de l'âtre.
  const wicker = new THREE.MeshStandardMaterial({ ...textures.pbr('wicker', {}, [7,2]), roughness: .88 });
  const crateWood = new THREE.MeshStandardMaterial({ ...textures.pbr('planks', { tone: [.5,.32,.18], planks: 1 }), roughness: .86 });
  const baskets = new THREE.Group();
  baskets.name = 'log-basket';
  baskets.position.set(-2.6, 0, -2.2); root.add(baskets);
  const basket = addMesh(baskets, new THREE.CylinderGeometry(.42, .36, .45, 40, 1, true), wicker, 0, .225, 0);
  basket.name = 'wicker'; wicker.side = THREE.DoubleSide;
  // Fond tressé, bord roulé et deux anses : un panier complet, pas un simple tube.
  addMesh(basket, new THREE.CircleGeometry(.36, 40).rotateX(-Math.PI / 2), wicker, 0, -.215, 0);
  addMesh(basket, new THREE.TorusGeometry(.42, .022, 8, 56).rotateX(Math.PI / 2), wicker, 0, .225, 0);
  addMesh(basket, new THREE.TorusGeometry(.36, .016, 6, 48).rotateX(Math.PI / 2), wicker, 0, -.215, 0);
  for (const side of [-1, 1]) {
    const handle = addMesh(basket, new THREE.TorusGeometry(.085, .016, 8, 20, Math.PI), wicker, side * .43, .19, 0);
    handle.rotation.set(0, Math.PI / 2, side * -.25);
  }
  const rack = new THREE.Group(), basketCrate = new THREE.Group();
  rack.name = 'iron'; basketCrate.name = 'crate'; baskets.add(rack, basketCrate);
  const hoop = new THREE.TorusGeometry(.42, .024, 10, 48, Math.PI);
  const batten = new THREE.BoxGeometry(.94, .09, .04);
  for (const z of [-.24, .24]) {
    const m = addMesh(rack, hoop, iron, 0, .45, z);
    m.rotation.z = Math.PI;
    for (const y of [.05,.19,.33]) addMesh(basketCrate, batten, crateWood, 0, y, z);
  }
  for (const x of [-.44,.44]) {
    addMesh(rack, new THREE.BoxGeometry(.045,.045,.58), iron, x, .45, 0);
    addMesh(basketCrate, new THREE.BoxGeometry(.05,.4,.52), crateWood, x, .2, 0);
  }
  // Cinq bûches construites, trois visibles par défaut (basketModel.fill règle le nombre affiché).
  const spare = createBurningLogs(textures, { count: 5, burning: false, name: 'spare-log' });
  spare.root.name = 'spare-logs';
  // Rangées dans le panier (fond à 4 cm), légèrement tournées : elles dépassent du bord comme
  // un vrai panier rempli, au lieu de traîner devant sur le plancher.
  spare.root.scale.setScalar(.43);
  // Les bûches sont bâties dans le repère du foyer (centrées en z = -2,2, y ≈ 0,42) : recentrées
  // sur l'origine pour tourner et se poser dans le panier.
  spare.root.children.forEach(log => { log.position.z += 2.2; log.position.y -= .42; });
  spare.root.position.set(-2.6, .35, -2.2);
  spare.root.rotation.y = .55;
  root.add(spare.root);

  // Bougies : cire translucide éclairée par la flamme, coulures, mèche noircie et halo.
  const candles = new THREE.Group();
  candles.name = 'candles';
  // Plateau commun du chauffe-plat : une seule pièce pour toutes les bougies.
  const warmerPlate = new THREE.Mesh(new THREE.CylinderGeometry(.42, .44, .02, 40), new THREE.MeshStandardMaterial({ color: 0xbb9657, metalness: .78, roughness: .32 }));
  warmerPlate.position.set(0, 3.716, -2.5); warmerPlate.receiveShadow = true; warmerPlate.visible = false;
  candles.add(warmerPlate);
  const wax = createWaxMaterial();
  const wick = new THREE.MeshStandardMaterial({ color: 0x0c0907, roughness: .9 });
  const flameMaterial = new THREE.ShaderMaterial({ vertexShader: candleFlameVertex, fragmentShader: candleFlameFragment, fog: false,
    uniforms: { time: fireMaterial.uniforms.time }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const flameGeo = flameGeometry();
  const halo = new THREE.SpriteMaterial({ map: haloTexture(), color: 0xffffff, blending: THREE.AdditiveBlending,
    depthWrite: false, transparent: true, fog: false });
  // Mèche courbée par la chaleur.
  const wickCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -.012, 0), new THREE.Vector3(0, .004, 0),
    new THREE.Vector3(.003, .016, 0), new THREE.Vector3(.008, .024, 0)]);
  const wickGeo = new THREE.TubeGeometry(wickCurve, 8, .0028, 6, false);
  // Bout de mèche charbonneux, encore rougeoyant (perle de carbone).
  const wickTipGeo = new THREE.SphereGeometry(.0034, 8, 6);
  const wickTip = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, .35, .08) });
  const candleFlames = [], candleLights = [];
  const candleBodies = [];
  const brass = new THREE.MeshStandardMaterial({ color: 0xbb9657, roughness: .32, metalness: .78 });
  const amber = new THREE.MeshPhysicalMaterial({ color: 0xda9a59, transparent: true, opacity: .48, roughness: .13, side: THREE.DoubleSide, depthWrite: false });
  // Vitres de lanterne : presque incolores et très transparentes (l'ambre des photophores, sur trois
  // lanternes qui se recouvrent, donnait des boîtes blanchâtres).
  const pane = new THREE.MeshPhysicalMaterial({ color: 0xffd9a8, transparent: true, opacity: .1, roughness: .06, depthWrite: false });
  const footGeo = new THREE.CylinderGeometry(.052,.09,.08,24);
  // Plateau de chauffe-plat (laiton) et lanterne vitrée : pièces ajoutées selon candleModel.
  const trayGeo = new THREE.CylinderGeometry(.13,.14,.012,32), glassGeo = new THREE.CylinderGeometry(.1,.1,.5,24,1,true);
  // Cage de la lanterne (fils de laiton) et candélabre à trois branches : deux bras reliant le fût central aux bougies latérales.
  // Fils de la cage : seules les arêtes vives (montants et cercles), sans les diagonales du maillage.
  const cageGeo = new THREE.CylinderGeometry(.11,.11,.5,8,1,true), cageEdges = new THREE.EdgesGeometry(cageGeo, 1), cageMat = new THREE.LineBasicMaterial({ color: 0xd9b56a });
  const armPair = new THREE.Group();
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, .02, 0), new THREE.Vector3(side * .065, .12, 0), new THREE.Vector3(side * .13, .2, 0)]), 16, .009, 8, false), brass);
    arm.castShadow = true; armPair.add(arm);
  }
  armPair.visible = false;
  // Chandelier tourné en laiton (≈ 22 cm) : pied en doucine, fût à balustre, bobèche sous la chandelle.
  const stickGeo = new THREE.LatheGeometry([[0,0],[.085,0],[.088,.008],[.07,.02],[.04,.032],[.024,.05],[.02,.08],[.032,.1],[.022,.12],
    [.016,.15],[.018,.18],[.03,.19],[.046,.198],[.044,.208],[.026,.212],[.024,.22],[0,.22]].map(([x, y]) => new THREE.Vector2(x, y)), 32), cupGeo = new THREE.CylinderGeometry(.11,.085,.19,32,1,true);
  const waxBase = wax.color.clone();
  // Intensité des flammes (candleModel.flameIntensity) : le moteur réécrit l'échelle de la flamme
  // et l'intensité de sa lumière à chaque image ; la taille passe donc par un support, la lumière
  // par un facteur appliqué juste avant le rendu de la flamme (sans cumul).
  let flameFactor = 1;
  const original = [[-1.55, .34], [-1.3, .46], [-1.06, .26], [1.4, .38]];
  // Disposition : celle d'origine par défaut ; sinon deux groupes (gauche plus fourni) sur le manteau.
  // Candélabre à trois branches : bougies centrale et latérales alignées ; chauffe-plat : 3 à 5 bougies basses au centre.
  let candelabra = false, warmerCount = 0;
  function candleLayout(n) {
    if (candelabra) return [[-.13, .26], [0, .3], [.13, .26]];
    if (warmerCount) { const m = warmerCount; return Array.from({ length: m }, (_, i) => [(i - (m - 1) / 2) * .2, .3]); }
    if (!n || n === original.length) return original;
    const left = Math.ceil(n * .6), list = [];
    for (let i = 0; i < n; i++) {
      const inLeft = i < left, j = inLeft ? i : i - left, k = inLeft ? left : n - left;
      const x = inLeft ? -1.55 + j * Math.min(.25, 1 / Math.max(1, k - 1)) : 1.4 - (k - 1) * .125 + j * .25;
      list.push([x, .26 + .2 * ((i * 7 + 3) % 5) / 4]);
    }
    return list;
  }
  function buildCandles(n, heightMin, heightMax, drips) {
    for (const { candle, body } of candleBodies) { candles.remove(candle); body.geometry.dispose(); }
    candleBodies.length = candleFlames.length = candleLights.length = 0;
    for (const light of candles.children.filter(child => child.isLight)) { candles.remove(light); light.dispose(); }
    candleLayout(n).forEach(([x, baseHeight], index) => {
      // Hauteurs : l'intervalle d'origine (0,26–0,46 m) remappé entre les facteurs min et max.
      const u = (baseHeight - .26) / .2, height = THREE.MathUtils.lerp(.26 * heightMin, .46 * heightMax, u);
      const candle = new THREE.Group();
      candle.name = `candle-${index + 1}`;
      const body = new THREE.Mesh(candleBodyGeometry(height, index * 3 + 1, drips), wax);
      body.position.y = height/2; body.castShadow = true; body.receiveShadow = true; candle.add(body);
      const thread = new THREE.Mesh(wickGeo, wick);
      thread.position.y = height - .02; candle.add(thread);
      const ember = new THREE.Mesh(wickTipGeo, wickTip);
      ember.position.set(.008, .024, 0); ember.userData.noAO = true; thread.add(ember);
      const holder = new THREE.Group();
      holder.position.y = height - .002;
      const flame = new THREE.Mesh(flameGeo, flameMaterial);
      flame.userData.noAO = true;
      const glow = new THREE.Sprite(halo);
      glow.scale.setScalar(.24); glow.position.y = .045; glow.userData.noAO = true;
      flame.add(glow);
      holder.add(flame); candle.add(holder); candleFlames.push(flame);
      candle.position.set(x, 3.7, -2.5); candles.add(candle);
      // Une bougie éclaire peu : quelques dizaines de centimètres autour d'elle (la hotte juste
      // derrière était surexposée avec .55 sur 3 m).
      const light = new THREE.PointLight(0xffa24a, .18, 1.8, 2);
      light.name = `candle-light-${index + 1}`;
      // Juste au-dessus de la flamme, dans l'axe : la cire proche n'est éclairée qu'en lumière rasante
      // (elle garde sa matière) ; la pièce reçoit la même lumière.
      light.position.set(x, 3.7 + height + .16, -2.48);
      let written = NaN, base = light.intensity;
      flame.onBeforeRender = () => {
        if (light.intensity !== written) base = light.intensity;
        written = light.intensity = base * flameFactor;
      };
      // Candélabre : une seule lumière, sur la bougie centrale ; ses bras portent les bougies latérales.
      light.visible = !candelabra || index === 1;
      if (candelabra && index === 1) candle.add(armPair);
      candleLights.push(light); candles.add(light);
      const foot = addMesh(candle, footGeo, brass, 0,.04,0);
      const cup = addMesh(candle, cupGeo, amber, 0,.095,0);
      const stick = addMesh(candle, stickGeo, brass, 0,0,0);
      stick.castShadow = true;
      const tray = addMesh(candle, trayGeo, brass, 0,.006,0), glass = addMesh(candle, glassGeo, pane, 0,.25,0);
      const cage = new THREE.LineSegments(cageEdges, cageMat); cage.position.set(0, .25, 0); candle.add(cage);
      tray.visible = glass.visible = cage.visible = false;
      candleBodies.push({ candle, body, thread, flame: holder, foot, cup, stick, tray, glass, cage, light, height });
    });
  }
  // Hauteur de chaque bougie : pleine, ou consumée par la base (candleBurn ∈ [.25, 1]). La mèche, la
  // flamme et la lumière suivent le bout ; applyDecor rejoue ce placement après chaque reconstruction.
  let candleStyle = { sy: 1, radius: 1, lift: 0, hpHeight: 1 }, candleBurn = 1;
  function placeCandles() {
    const { sy, radius, lift, hpHeight } = candleStyle;
    for (const { body, thread, flame, light, height } of candleBodies) {
      const h = height*sy*candleBurn;
      body.scale.set(radius, sy*candleBurn, radius);
      body.position.y = h/2 + lift;
      const top = lift + h;
      thread.position.y = top - .02; flame.position.y = top - .002;
      light.position.y = 3.7 + (top + .16) / hpHeight;
    }
  }
  buildCandles(0, 1, 1, false);
  let candleKey = '0|1|1|false';
  hearth.add(candles);

  // Guirlande de sapin sur le manteau : corde dense de rameaux (cartes d'aiguilles disposées en
  // couronne autour de la courbe, pointées vers l'extérieur et dans le sens de la pose), fil vert
  // sombre et ampoules miniatures en goutte avec douille. Une seule instance par élément : les
  // couleurs des ampoules passent par la couleur d'instance (un appel de dessin pour toutes).
  const garland = new THREE.Group();
  garland.name = 'garland';
  // Trois festons sur le devant de la tablette (accroches en haut, creux entre elles) ; retombées
  // aux deux extrémités. La courbe est reconstruite selon la retombée (garlandModel.sag).
  let curve;
  // Arête avant de la tablette : z = −2,18, y = 3,70 (tablette 4,4 × 0,3 × 0,68 m) ; extrémités x = ±2,2.
  function garlandCurve(sag) {
    const edge = 3.69, front = -2.11, dip = THREE.MathUtils.clamp(.16 * sag, .06, .3), drop = .35;
    const anchors = [-2.12, -.71, .71, 2.12];
    const points = [new THREE.Vector3(-2.25, edge - drop, -2.16), new THREE.Vector3(-2.24, edge - drop * .45, -2.13)];
    anchors.forEach((x, i) => {
      // Creux du feston : sous l'arête, un peu bombé vers la pièce (le poids l'écarte du bandeau).
      if (i > 0) points.push(new THREE.Vector3((x + anchors[i - 1]) / 2, edge - dip, front + .04));
      points.push(new THREE.Vector3(x, edge, front));
    });
    points.push(new THREE.Vector3(2.24, edge - drop * .45, -2.13), new THREE.Vector3(2.25, edge - drop, -2.16));
    return new THREE.CatmullRomCurve3(points, false, 'centripetal');
  }
  curve = garlandCurve(1);
  const garlandMaterials = createConiferMaterials(textures, 'fir');
  // Capacités maximales (garlandModel.density ≤ 2,5 ; bulbCount ≤ 200) : on ne change que `count`.
  const SPRIGS = 900, BULBS = 26, MAX_SPRIGS = Math.ceil(SPRIGS * 2.5), MAX_BULBS = 200;
  const cards = new THREE.InstancedMesh(createCardGeometry(true), garlandMaterials.needles, MAX_SPRIGS);
  const dir = new THREE.Vector3(), side = new THREE.Vector3(), normal = new THREE.Vector3(), m = new THREE.Matrix4();
  const tangent = new THREE.Vector3(), radial = new THREE.Vector3(), up = new THREE.Vector3(), point = new THREE.Vector3();
  const scale = new THREE.Vector3(), needleTint = new THREE.Color(), foliage = new THREE.Color();
  // Pas d'ombre portée pour les rameaux : leur ombre sur le mur sortait en points épars (aliasing de la carte d'ombre).
  cards.castShadow = false;
  garland.add(cards);
  // Ampoule miniature : verre en goutte orienté vers le bas, douille sombre.
  const bulbGeometry = new THREE.LatheGeometry([[0, -.034], [.006, -.032], [.012, -.025], [.015, -.015], [.014, -.004],
    [.009, .002], [.007, .004], [0, .004]].map(([r, y]) => new THREE.Vector2(r, y)), 12);
  const socketGeometry = new THREE.CylinderGeometry(.0075, .0085, .016, 10);
  socketGeometry.translate(0, .011, 0);
  const garlandMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const garlandBulbs = new THREE.InstancedMesh(bulbGeometry, garlandMaterial, MAX_BULBS);
  const wireMaterial = new THREE.MeshStandardMaterial({ color: 0x18261a, roughness: .5, metalness: .1 });
  const sockets = new THREE.InstancedMesh(socketGeometry, wireMaterial, MAX_BULBS);
  garlandBulbs.userData.noAO = true;
  garland.add(garlandBulbs, sockets);
  // Baies de houx (≈ 1,2 cm) en grappes de cinq.
  const berries = new THREE.InstancedMesh(new THREE.SphereGeometry(.015, 10, 8),
    new THREE.MeshPhysicalMaterial({ color: 0x9c1a1c, clearcoat: .9, clearcoatRoughness: .2, roughness: .35 }), 90);
  berries.castShadow = true;
  // Pommes de pin : profil tourné à écailles (dents de scie), écailles décalées d'un rang à l'autre.
  const coneGeometry = (() => {
    const points = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18, scale = i % 2 ? .78 : 1;
      points.push(new THREE.Vector2(Math.sin(Math.PI * Math.pow(t, .8)) * .026 * (1 - .35 * t) * scale + .002, t * .085 - .0425));
    }
    const geometry = new THREE.LatheGeometry(points, 12);
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i)), y = p.getY(i);
      const bump = 1 + .14 * Math.max(0, Math.sin(a * 6 + y * 140));
      p.setX(i, p.getX(i) * bump); p.setZ(i, p.getZ(i) * bump);
    }
    geometry.computeVertexNormals();
    return geometry;
  })();
  const pineCones = new THREE.InstancedMesh(coneGeometry, new THREE.MeshStandardMaterial({ color: 0x5a3b22, roughness: .85 }), 14);
  pineCones.castShadow = true;
  // Halo des ampoules : un point additif par ampoule (une seule passe), teinte de l'ampoule.
  const bulbHalo = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ map: haloTexture(), size: .32,
    sizeAttenuation: true, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  bulbHalo.userData.noAO = true;
  bulbHalo.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_BULBS * 3), 3));
  bulbHalo.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAX_BULBS * 3), 3));
  const wire = new THREE.Mesh(new THREE.BufferGeometry(), wireMaterial);
  // Construit rameaux, ampoules, baies et fil pour une densité, un nombre d'ampoules, une
  // retombée (sag : creux du feston, 1 = 0,41 m) et une teinte du feuillage donnés.
  function buildGarland(density, bulbCount, sag, foliageTint) {
    curve = garlandCurve(sag);
    foliage.set(foliageTint);
    const sprigs = Math.min(MAX_SPRIGS, Math.max(1, Math.round(SPRIGS * density)));
    let seed = 11;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < sprigs; i++) {
      const u = Math.min(1, (i + random()) / sprigs);
      curve.getPointAt(u, point); curve.getTangentAt(u, tangent);      up.set(0, 1, 0); side.crossVectors(tangent, up).normalize(); up.crossVectors(side, tangent).normalize();
      // Angle autour de la corde, surtout vers le haut et l'avant (le dos touche le manteau).
      // Vers le haut, l'avant et le bas, jamais vers l'arrière (la pierre du bandeau).
      const a = Math.PI * .5 + random() * Math.PI;
      radial.copy(up).multiplyScalar(Math.sin(a)).addScaledVector(side, -Math.cos(a));
      // Grappes : rameaux regroupés par paquets, plus ou moins écartés de la corde (volume).
      // Festons lisibles : la corde est pincée aux accroches (rameaux plus courts et serrés), pleine aux creux.
      const swag = THREE.MathUtils.clamp((3.69 - point.y) / THREE.MathUtils.clamp(.16 * sag, .06, .3), 0, 1);
      const offset = (.02 + random() * random() * .12) * (.45 + .55 * swag);
      point.addScaledVector(radial, offset);
      // Rameau : vers l'extérieur, incliné dans le sens de la pose (les rameaux se chevauchent).
      dir.copy(radial).multiplyScalar(.75).addScaledVector(tangent, (random() < .5 ? 1 : -1) * (.45 + random() * .35))
        .add(normal.set(random() - .5, random() - .5, random() - .5).multiplyScalar(.35)).normalize();
      if (dir.z < 0) { dir.z *= -.3; dir.normalize(); }
      normal.copy(radial).cross(dir).normalize();
      if (normal.lengthSq() < .01) normal.set(0, 0, 1);
      side.crossVectors(dir, normal).normalize();
      const s = (.15 + random() * .15) * (.75 + .3 * swag);
      m.makeBasis(side, dir, normal).scale(scale.set(s * .75, s, 1)).setPosition(point);
      cards.setMatrixAt(i, m);
      needleTint.setRGB(.78 + random() * .3, .85 + random() * .25, .75 + random() * .25).multiply(foliage);
      cards.setColorAt(i, needleTint);
    }
    cards.count = sprigs;
    cards.instanceMatrix.needsUpdate = true; cards.instanceColor.needsUpdate = true;
    cards.computeBoundingSphere();
    const bulbs = Math.min(MAX_BULBS, Math.round(bulbCount) || BULBS);
    for (let i = 0; i < bulbs; i++) {
      const u = (i + .5) / bulbs;
      t.position.copy(curve.getPointAt(u)); t.position.z += .09; t.position.y -= .045;
      t.rotation.set(.35 + Math.sin(i * 1.7) * .25, 0, Math.sin(i * 2.3) * .35); t.scale.setScalar(1); t.updateMatrix();
      garlandBulbs.setMatrixAt(i, t.matrix);
      sockets.setMatrixAt(i, t.matrix);
    }
    garlandBulbs.count = sockets.count = bulbs;
    {
      const positions = bulbHalo.geometry.attributes.position;
      for (let i = 0; i < bulbs; i++) {
        garlandBulbs.getMatrixAt(i, m);
        // Centre du verre (la goutte pend sous la douille).
        point.set(0, -.018, 0).applyMatrix4(m);
        positions.setXYZ(i, point.x, point.y, point.z + .03);
      }
      positions.needsUpdate = true;
      bulbHalo.geometry.setDrawRange(0, bulbs);
      bulbHalo.geometry.computeBoundingSphere();
    }
    garlandBulbs.instanceMatrix.needsUpdate = sockets.instanceMatrix.needsUpdate = true;
    garlandBulbs.computeBoundingSphere(); sockets.computeBoundingSphere();
    // Grappes de baies et pommes de pin réparties le long des festons, posées sur l'avant des rameaux.
    let decorSeed = 29;
    const decorRandom = () => ((decorSeed = (decorSeed * 16807) % 2147483647) / 2147483647);
    const clusterCenter = new THREE.Vector3();
    // Ordre des grappes en suite de Weyl : les premières (variante sapin, moins de baies) restent réparties.
    for (let c = 0; c < 18; c++) {
      curve.getPointAt(Math.min(1, ((c * .618034 + .1) % 1) * .92 + .04 + (decorRandom() - .5) * .02), clusterCenter);
      clusterCenter.z += .15 + decorRandom() * .03; clusterCenter.y += (decorRandom() - .3) * .06;
      for (let k = 0; k < 5; k++) {
        const a = k * 1.26 + c, r = k ? .025 : 0;
        t.position.set(clusterCenter.x + r * Math.cos(a), clusterCenter.y + r * Math.sin(a), clusterCenter.z + (k ? 0 : .004));
        t.rotation.set(0, 0, 0); t.scale.setScalar(.85 + decorRandom() * .3); t.updateMatrix(); berries.setMatrixAt(c * 5 + k, t.matrix);
      }
    }
    berries.instanceMatrix.needsUpdate = true; berries.computeBoundingSphere();
    for (let i = 0; i < pineCones.count; i++) {
      curve.getPointAt(Math.min(1, (i + .5 + (decorRandom() - .5) * .5) / pineCones.count), point);
      t.position.set(point.x, point.y - .03, point.z + .1 + decorRandom() * .03);
      // Pointe vers le bas et l'avant, chacune un peu de travers.
      t.rotation.set(Math.PI * (.75 + decorRandom() * .3), decorRandom() * 6.28, (decorRandom() - .5) * .8);
      t.scale.setScalar(1.15 + decorRandom() * .45); t.updateMatrix(); pineCones.setMatrixAt(i, t.matrix);
    }
    t.scale.setScalar(1);
    pineCones.instanceMatrix.needsUpdate = true; pineCones.computeBoundingSphere();
    // Fil de la guirlande lumineuse : festonné entre les ampoules, posé sur les rameaux.
    const wirePoints = [];
    for (let i = 0; i <= bulbs * 2; i++) {
      const u = i / (bulbs * 2), p = curve.getPointAt(u);
      p.z += .085; p.y -= .03 + .012 * Math.abs(Math.sin(u * bulbs * Math.PI));
      wirePoints.push(p);
    }
    wire.geometry.dispose();
    wire.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wirePoints), Math.max(160, bulbs * 6), .0035, 5, false);
  }
  buildGarland(1, 0, 1, '#ffffff');
  let garlandKey = '1|0|1|#ffffff';
  cards.name = 'garland-sprigs'; garlandBulbs.name = 'garland-bulbs'; sockets.name = 'garland-sockets';
  berries.name = 'garland-berries'; wire.name = 'garland-wire'; pineCones.name = 'garland-pinecones'; bulbHalo.name = 'garland-halos';
  garland.add(berries, wire, pineCones, bulbHalo); hearth.add(garland);
  const haloColors = bulbHalo.geometry.attributes.color;
  const mantelExtras = createMantelExtras(garland);

  const tree = createDecoratedTree({
    textures, quality: treeDetail(settings, quality), height: 3.1, bulbs: 120, modelName: settings.treeModel,
    palette: settings.ornamentPalette, lightColor: settings.lightColor
  });
  tree.root.position.set(3.6, .02, -2.2);
  root.add(tree.root);
  const gifts = createGifts(textures, [[2.4, -1.4, .55, .42, .55, .3, 0], [4.4, -1.1, .42, .32, .42, -.4, 2], [3.3, -.9, .32, .24, .32, .8, 1]]);
  gifts.name = 'gifts';
  root.add(gifts);

  const cabinEnvironment = cabin ? createCabinEnvironment(scene, { floor, textures, quality, reflections }) : null;

  // Chat endormi sur la pierre tiède de l'âtre, devant le feu (un peu à gauche), et chocolat chaud fumant posé
  // à droite. Enfants de la cheminée (masqués avec elle), contre-mis à l'échelle comme les bougies.
  const cat = createSleepingCat(lifeTime, { scale: 1.15, shells: { low: 3, medium: 6, high: 9 }[quality] ?? 9 });
  cat.position.set(-.62, .14, -2.02); cat.rotation.y = -.25;
  const cocoa = createHotChocolate(lifeTime);
  cocoa.position.set(1.62, .14, -1.98); cocoa.rotation.y = 2.4;
  hearth.add(cat, cocoa);
  // Animaux (réglages pet, windowBird) : construits à la première demande, puis seulement affichés ou
  // masqués. Le chien et le lapin sont posés sur le plancher devant l'âtre ; l'oiseau sur le rebord.
  const animalBuilders = { dog: createDog, rabbit: createRabbit, owl: createOwl, robin: createRobin };
  const animalCache = new Map();
  const animalFor = id => {
    if (!animalCache.has(id)) { const animal = animalBuilders[id](); root.add(animal.group); animalCache.set(id, animal); }
    return animalCache.get(id);
  };
  const petSpots = { dog: [-.95, 0, -.95, .5], rabbit: [.35, 0, -.7, -.9] };
  const sillX = -4.9, sillY = 2.1, sillZ = -3.9;
  onSceneRender(scene, root, () => { for (const animal of animalCache.values()) if (animal.group.visible) animal.update(lifeTime.value); });

  // --- Paramètres des modèles de composants (hearthModel, candleModel, garlandModel, basketModel, logModel) ---
  const params = (s, family) => ({ ...defaultParams(family), ...decorParams(s, family) });
  const facing = hearth.children.filter(child => child.name === 'hearth-facing');
  const finish = facing[0].material;
  const hood = hearth.getObjectByName('hearth-hood');
  // Tablette du manteau (4,4 × 0,3 m posée à y = 3,55) : la seule pièce de la façade à cette hauteur.
  const shelf = facing.find(mesh => Math.abs(mesh.position.y - 3.55) < 1e-3);
  const shelfY = shelf.position.y;
  const facingBase = { color: new THREE.Color(), hood: new THREE.Color(), roughness: 1 };
  const stoneTint = new THREE.Color(), tintColor = new THREE.Color();
  const sootBase = soot.color.clone(), slateBase = slate.color.clone();
  // Suie sur le bord de l'ouverture : voile noir dégradé posé sur la façade, au-dessus du foyer.
  const smudge = (() => {
    const w = 64, h = 32, data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = (x + .5) / w * 2 - 1, v = (y + .5) / h;
      const spread = .55 + .35 * v, a = Math.exp(-(u * u) / (2 * spread * spread * .35)) * Math.pow(1 - v, 1.6);
      data[(y * w + x) * 4 + 3] = Math.round(255 * Math.min(1, a * .85 * (.85 + .15 * Math.sin(x * 1.3 + y * .7))));
    }
    const texture = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    texture.magFilter = THREE.LinearFilter; texture.needsUpdate = true;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1), new THREE.MeshBasicMaterial({ color: 0x050302, map: texture,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    mesh.position.set(0, 2.38 + .5, -2.522); mesh.userData.noAO = true;
    mesh.name = 'soot-smudge';
    hearth.add(mesh);
    return mesh;
  })();
  const coalEmission = { factor: 1, written: NaN, base: 0 };
  coals.onBeforeRender = () => {
    // logModel.embers : le moteur réécrit l'intensité à chaque image ; facteur appliqué sans cumul
    // (le lit de cendres recopie ensuite cette valeur).
    if (emberMaterial.emissiveIntensity !== coalEmission.written) coalEmission.base = emberMaterial.emissiveIntensity;
    coalEmission.written = emberMaterial.emissiveIntensity = coalEmission.base * coalEmission.factor;
  };
  // Réserve de bois : chaque contenant a sa matière (le porte-bûches ne partage plus la fonte des chenets).
  const rackIron = iron.clone();
  rack.traverse(child => { if (child.isMesh) child.material = rackIron; });
  const basketMaterials = [[wicker, wicker.color.clone()], [crateWood, crateWood.color.clone()], [rackIron, rackIron.color.clone()]];
  let facingId, hearthKey, basketKey, logKey;

  const garlandColor = new THREE.Color(), bulbTint = new THREE.Color();
  return {
    hearth, fire, fireMaterial, fireLight, burningLogs, emberMaterial, moon, hemisphere, tree, gifts, cabin: cabinEnvironment, view: room?.view,
    reflections, cat, cocoa, prepareHearth: setFacing.prepare,
    roomDetails: { planks: floor, candles, candleFlames, candleLights, garland, garlandMaterial, garlandBulbs,
      setCandleBurn(fraction) {
        const next = THREE.MathUtils.clamp(fraction, .25, 1);
        if (next === candleBurn) return;
        candleBurn = next; placeCandles();
      } },
    applyDecor(s) {
      // Le chalet a son propre éclairage (cabin-scene.js) : le réglage de pièce ne s'y applique pas.
      if (!cabin) applyRoomLight(roomLamps, s); // Chalet : son éclairage reste celui de cabin-scene.js et des scènes de référence.
      // Réglage « lamps » : l'applique s'éteint (abat-jour, platine et halo), le feu et la guirlande restent.
      if (sconce) sconce.visible = s.lamps !== false;
      const hp = params(s, 'hearthModel'), cp = params(s, 'candleModel'), gp = params(s, 'garlandModel');
      const bp = params(s, 'basketModel'), lp = params(s, 'logModel');
      hearth.visible = s.hearthModel !== 'none';
      setFacing(s.hearthModel);
      if (s.hearthModel !== 'none' && facingId !== s.hearthModel) {
        // Teinte et rugosité d'origine de la finition, relues après chaque changement de base.
        facingBase.color.copy(finish.color); facingBase.hood.copy(hood.material.color); facingBase.roughness = finish.roughness;
        facingId = s.hearthModel; hearthKey = null;
      }
      // Cheminée : dimensions par la mise à l'échelle du groupe autour du mur du fond (z = −3,675),
      // les bougies gardent leurs proportions ; la tablette s'épaissit vers le haut.
      const key = [facingId, hp.width, hp.height, hp.depth, hp.stoneTint, hp.roughness, hp.mantelThickness, hp.soot].join('|');
      if (key !== hearthKey) {
        hearth.scale.set(hp.width, hp.height, hp.depth);
        hearth.position.z = -3.675 * (1 - hp.depth);
        stoneTint.set(hp.stoneTint);
        finish.color.copy(facingBase.color).multiply(stoneTint);
        hood.material.color.copy(facingBase.hood).multiply(stoneTint);
        finish.roughness = Math.min(1, facingBase.roughness * hp.roughness);
        shelf.scale.y = hp.mantelThickness;
        shelf.position.y = shelfY + .15 * (hp.mantelThickness - 1);
        const lift = .3 * (hp.mantelThickness - 1);
        candles.position.y = garland.position.y = lift;
        soot.color.copy(sootBase).multiplyScalar(hp.soot ? .45 : 1);
        slate.color.copy(slateBase).multiplyScalar(hp.soot ? .7 : 1);
        // Voile de suie toujours présent au-dessus de l'ouverture (un foyer qui sert), dense avec « Suie ».
        smudge.material.opacity = hp.soot ? 1 : .8;
        hearthKey = key;
      }
      burningLogs.setModel(s.logModel, lp);
      coalEmission.factor = lp.embers;
      const bkey = [s.basketModel, bp.scale, bp.fill, bp.tint, bp.side, hp.width].join('|');
      if (bkey !== basketKey) {
        selectVariant(baskets, s.basketModel); spare.root.visible = s.basketModel !== 'none';
        // Côté : gauche par défaut ; la réserve s'écarte quand la cheminée s'élargit (bord à x = 1,98 m).
        const sign = bp.side === 'right' ? -1 : 1, x = -(2.6 + 1.98 * (hp.width - 1)) * sign;
        baskets.position.x = x; baskets.scale.setScalar(bp.scale);
        // À droite, la réserve (panier ±0,47 m, bûches jusqu'à +0,61 m, × taille) occuperait le pied du
        // sapin (x = 3,6, rayon bas 0,87 m) et le premier cadeau (x ≥ 2,04) : sapin et cadeaux glissent
        // ensemble vers la droite juste assez pour libérer la place.
        const shift = bp.side === 'right' && s.basketModel !== 'none' ? Math.max(0, x + .61 * bp.scale + .05 - 2.04) : 0;
        tree.root.position.x = 3.6 + shift; gifts.position.x = shift;
        spare.root.position.set(x, .35 * bp.scale, -2.2); spare.root.scale.setScalar(.43 * bp.scale);
        const logs = Math.min(spare.root.children.length, Math.round(3 * bp.fill));
        spare.root.children.forEach((log, i) => { log.visible = i < logs; });
        tintColor.set(bp.tint);
        for (const [material, base] of basketMaterials) material.color.copy(base).multiply(tintColor);
        basketKey = bkey;
      }
      gifts.setModel(s.giftModel, decorParams(s, 'giftModel'));
      room?.setSurfaces({ floor: decorBase('floorModel', s.floorModel), wall: decorBase('wallModel', s.wallModel), floorParams: decorParams(s, 'floorModel'), wallParams: decorParams(s, 'wallModel') });
      room?.setBaseboard(decorBase('baseboardModel', s.baseboardModel), decorParams(s, 'baseboardModel'));
      // Le lambris d'origine (skirting-*) ne reste qu'avec « simple » : sinon il masquerait la plinthe choisie.
      const originalSkirting = (s.baseboardModel ?? 'simple') === 'simple';
      root.traverse(m => { if (m.name?.startsWith('skirting-')) m.visible = originalSkirting; });
      candles.visible = s.candles;
      candelabra = s.candleModel === 'threearm';
      warmerCount = s.candleModel === 'warmers' ? Math.min(5, Math.max(3, Math.round(cp.count) || 3)) : 0;
      const ckey = [cp.count, cp.heightMin, cp.heightMax, cp.drips, candelabra, warmerCount].join('|');
      if (ckey !== candleKey) { buildCandles(candelabra ? 3 : cp.count, cp.heightMin, cp.heightMax, cp.drips); candleKey = ckey; }
      wax.color.copy(waxBase).multiply(tintColor.set(cp.waxColor));
      flameFactor = cp.flameIntensity;
      // Les bougies gardent leurs proportions quelle que soit la taille de la cheminée.
      const inverse = [1 / hp.width, 1 / hp.height, 1 / hp.depth];
      cat.scale.set(1.15 / hp.width, 1.15 / hp.height, 1.15 / hp.depth); cocoa.scale.set(...inverse);
      // Pierre du foyer : 0,14 m sous le repère de la cheminée, quelle que soit sa hauteur.
      cat.position.y = cocoa.position.y = .14;
      // Animal de l'âtre : le chat reste sur la pierre ; chien et lapin sont posés au sol (contact réel).
      const pet = s.pet ?? 'cat';
      cat.visible = pet === 'cat';
      for (const id of ['dog', 'rabbit']) {
        if (pet !== id && !animalCache.has(id)) continue;
        const animal = animalFor(id); const [x, y, z, ry] = petSpots[id];
        animal.group.visible = pet === id;
        animal.group.position.set(x, y, z); animal.group.rotation.y = ry;
      }
      // Oiseau du rebord (seulement quand la fenêtre est dans la pièce).
      const bird = room ? (s.windowBird ?? 'none') : 'none';
      for (const id of ['owl', 'robin']) {
        if (bird !== id && !animalCache.has(id)) continue;
        const animal = animalFor(id);
        animal.group.visible = bird === id;
        animal.group.position.set(sillX, sillY, id === 'robin' ? sillZ + .12 : sillZ); animal.group.rotation.y = .3;
      }
      const taper = s.candleModel === 'tapers', votive = s.candleModel === 'votives', sticks = s.candleModel === 'candlesticks';
      const cierge = s.candleModel === 'cierges', warmer = s.candleModel === 'warmers', lantern = s.candleModel === 'lantern', threearm = s.candleModel === 'threearm';
      // Chauffe-plat : bougies plus hautes que la guirlande (sinon les corps restaient cachés par les rameaux).
      const sy = taper ? 1.45 : votive ? .58 : sticks ? 1.1 : cierge ? 2.6 : warmer ? .8 : lantern ? .9 : 1;
      const radius = taper || sticks || threearm ? .5 : cierge ? 1.6 : warmer ? .95 : lantern ? .8 : 1;
      candleStyle = { sy, radius, lift: taper ? .06 : sticks || threearm ? .215 : warmer ? .02 : votive ? .05 : 0, hpHeight: hp.height };
      warmerPlate.visible = warmer; armPair.visible = threearm;
      for (const [index, { candle, foot, cup, stick, flame, glass, cage }] of candleBodies.entries()) {
        candle.scale.set(...inverse);
        foot.visible = taper; cup.visible = votive; stick.visible = sticks || (threearm && index === 1);
        glass.visible = cage.visible = lantern;
        flame.scale.setScalar(Math.sqrt(Math.max(0, cp.flameIntensity)));
      }
      placeCandles();
      const gkey = [gp.density, gp.bulbCount, gp.sag, gp.foliageTint].join('|');
      if (gkey !== garlandKey) { buildGarland(gp.density, gp.bulbCount, gp.sag, gp.foliageTint); garlandKey = gkey; }
      bulbTint.set(gp.bulbColor);
      // Lumières éteintes : le feuillage et le fil restent, seules les ampoules et leurs halos s'éteignent.
      garland.visible = s.garlandModel !== 'none';
      garlandBulbs.visible = s.lights;
      const style = MANTEL_STYLES[s.garlandModel] ?? MANTEL_STYLES.fir;
      cards.visible = style.sprigs;
      mantelExtras.update(s.garlandModel, curve, gkey);
      berries.visible = style.berries > 0; berries.count = style.berries;
      pineCones.visible = style.cones;
      bulbHalo.visible = s.lights && s.garlandModel !== 'none';
      wire.visible = sockets.visible = s.garlandModel !== 'none';
    },
    animateDecorations(time, mode, strength) {
      tree.animate(time, mode, strength);
      if (!hearth.visible || !garland.visible || !garlandBulbs.visible) return;
      const colors = resolveLightPalette(settings.lightColor, settings.lightCustomColors);
      for (let i = 0; i < garlandBulbs.count; i++) {
        const level = lightLevel(time, mode, i);
        garlandColor.setHex(colors[i % colors.length]).multiply(bulbTint).multiplyScalar(2.5 * level * strength);
        garlandBulbs.setColorAt(i, garlandColor);
        haloColors.setXYZ(i, garlandColor.r, garlandColor.g, garlandColor.b);
      }
      garlandBulbs.instanceColor.needsUpdate = true;
      haloColors.needsUpdate = true;
    },
    set settings(value) { settings = value; },
    dispose() { room?.view?.dispose(); reflections.dispose(); }
  };
}
