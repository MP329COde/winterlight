import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { decorBase, decorParams, selectVariant } from './decor-models.js';

// Teinte multiplicative d'un modèle de composant (#ffffff = couleur d'origine).
export function tintColor(base, tint) {
  return base.clone().multiply(new THREE.Color(tint ?? '#ffffff'));
}

// Mémorise la couleur d'origine d'un matériau puis lui applique une teinte multiplicative.
export function tintMaterial(material, tint, key = 'color') {
  material.userData.baseColors ??= {};
  const base = material.userData.baseColors[key] ??= material[key].clone();
  material[key].copy(tintColor(base, tint));
}

// ── Ombres de contact ──────────────────────────────────────────────────────────────────
// Sans occlusion ambiante (profil Équilibré), un meuble posé au sol paraît flotter : un voile
// sombre et flou, plaqué sous l'objet, figure la lumière du ciel et des murs qu'il masque.
// Textures (alpha en niveaux de gris) et matériaux partagés : un seul tirage par objet, sans
// éclairage ni ombre portée.
const shadowTextures = {};
function shadowTexture(kind) {
  if (shadowTextures[kind]) return shadowTextures[kind];
  // DataTexture (pas de canvas) : utilisable aussi sous Node (tests unitaires). Ligne 0 = v = 0 :
  // on remplit de haut en bas comme une image (j = 0 en haut, v = 1).
  const size = 128, data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = (i + .5) / size * 2 - 1, y = (j + .5) / size * 2 - 1;
    let a;
    if (kind === 'edge') a = Math.pow(1 - (j + .5) / size, 2.4); // pied de mur : plus sombre contre le mur (haut de l'image)
    else {
      // Emprise de l'objet (|x|,|y| < .58) : cœur sombre ; dégradé quasi gaussien au-delà.
      const inner = .5;
      const d = kind === 'round' ? Math.max(0, Math.hypot(x, y) - inner)
        : Math.hypot(Math.max(0, Math.abs(x) - inner), Math.max(0, Math.abs(y) - inner));
      const core = kind === 'round' ? Math.hypot(x, y) / inner : Math.max(Math.abs(x), Math.abs(y)) / inner;
      a = (.65 * Math.exp(-Math.pow(d / .12, 2)) + .35 * Math.exp(-d / .16)) * (.8 + .2 * Math.min(1, core));
      a *= 1 - Math.pow(Math.max(Math.abs(x), Math.abs(y)), 8); // bord nul : pas de cadre visible
    }
    const k = ((size - 1 - j) * size + i) * 4, g = Math.round(Math.max(0, Math.min(1, a)) * 255);
    data[k] = data[k + 1] = data[k + 2] = g; data[k + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true; texture.needsUpdate = true;
  texture.colorSpace = THREE.NoColorSpace;
  return shadowTextures[kind] = texture;
}
const shadowPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const shadowMaterials = new Map();
// Voile d'ombre de contact sous une emprise width × depth (repère local de l'objet, posé en y = 0).
// kind : 'box' (emprise rectangulaire), 'round', ou 'edge' (dégradé linéaire, pied de mur).
export function contactShadow(width, depth, { opacity = .5, kind = 'box', spread = 2 } = {}) {
  const key = `${kind}|${opacity}`;
  let material = shadowMaterials.get(key);
  if (!material) {
    material = new THREE.MeshBasicMaterial({
      color: 0x000000, alphaMap: shadowTexture(kind), transparent: true, opacity, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: false
    });
    shadowMaterials.set(key, material);
  }
  const mesh = new THREE.Mesh(shadowPlane, material);
  const k = kind === 'edge' ? 1 : spread;
  mesh.scale.set(width * k, 1, depth * k);
  mesh.position.y = .003;
  mesh.name = 'contact-shadow'; mesh.renderOrder = 1;
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.userData.noAO = true;
  mesh.raycast = () => {};
  return mesh;
}

// ── Fibres des textiles ───────────────────────────────────────────────────────────────
// Les textures procédurales (512 px pour un tapis de 4 m) dessinent le motif mais pas la
// matière : touffes de laine, fils, poils. Une petite carte de fibres raccordable, répétée
// tous les quelques centimètres, module l'albédo et incline la normale (relief des touffes).
let fiberCanvasTexture = null;
function fiberTexture() {
  if (fiberCanvasTexture) return fiberCanvasTexture;
  if (typeof document === 'undefined') return null; // Node (tests) : pas de canvas, pas de fibres
  const size = 256, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#7a7a7a'; ctx.fillRect(0, 0, size, size);
  let state = 91;
  const rand = () => (state = (state * 16807) % 2147483647) / 2147483647;
  // Rangs de nœuds (trame) : légères ondulations sombres.
  for (let y = 0; y < size; y += 4) { ctx.fillStyle = `rgba(0,0,0,${.06 + rand() * .06})`; ctx.fillRect(0, y, size, 1); }
  // Touffes : brins courts et courbés, clairs (pointes) ou sombres (creux entre les touffes).
  ctx.lineCap = 'round';
  for (let n = 0; n < 7000; n++) {
    const x = rand() * size, y = rand() * size, len = 2 + rand() * 6, a = rand() * Math.PI * 2, bend = (rand() - .5) * 3;
    const light = rand() > .45;
    ctx.strokeStyle = light ? `rgba(255,255,255,${.12 + rand() * .22})` : `rgba(0,0,0,${.12 + rand() * .25})`;
    ctx.lineWidth = .6 + rand() * 1.1;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      const sx = x + ox, sy = y + oy;
      if (sx < -10 || sx > size + 10 || sy < -10 || sy > size + 10) continue;
      ctx.beginPath(); ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(sx + Math.cos(a) * len * .5 - Math.sin(a) * bend, sy + Math.sin(a) * len * .5 + Math.cos(a) * bend,
        sx + Math.cos(a) * len, sy + Math.sin(a) * len);
      ctx.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 4;
  return fiberCanvasTexture = texture;
}

// Ajoute les fibres à un matériau à carte de couleur (vMapUv), en chaînant le crochet de détail de
// surface éventuel (textures.pbr). repeat : nombre de répétitions de la carte de fibres sur l'UV 0–1.
export function addFiberDetail(material, repeat, { strength = .32, relief = .5 } = {}) {
  const map = fiberTexture();
  if (!map || material.userData.fiber) return material; // une seule fois : deux insertions casseraient le shader
  const uniforms = {
    wlFiberMap: { value: map },
    wlFiberRepeat: { value: new THREE.Vector2(...repeat) },
    wlFiber: { value: new THREE.Vector2(strength, relief) }
  };
  material.userData.fiber = uniforms;
  const previous = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const previousKey = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey.call(material) : '';
  material.onBeforeCompile = (shader, renderer) => {
    Object.assign(shader.uniforms, uniforms);
    // Insertions faites avant le crochet précédent : il remplace les mêmes #include, et nos lignes
    // restent à la suite de son code.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D wlFiberMap; uniform vec2 wlFiberRepeat; uniform vec2 wlFiber;`)
      .replace('#include <map_fragment>', `#ifdef USE_MAP
          // Deux échelles : le brin, et la touffe de un à deux centimètres (lecture tournée, sans répétition).
          vec2 wlFiberUv = vMapUv * wlFiberRepeat;
          float wlFiberH = texture2D(wlFiberMap, wlFiberUv).g;
          float wlClump = texture2D(wlFiberMap, mat2(.8, .6, -.6, .8) * wlFiberUv * .23).g;
          // Les brins débordent d'une couleur sur l'autre : le bord d'un motif est dentelé par la laine.
          vec2 wlPile = (vec2(wlFiberH, texture2D(wlFiberMap, wlFiberUv.yx + .37).g) - .48) * .085 / wlFiberRepeat;
        #endif
        #include <map_fragment>
        #ifdef USE_MAP
          // Les creux entre les touffes s'assombrissent (ombre interne de la laine).
          diffuseColor.rgb *= 1. + wlFiber.x * ((wlFiberH - .48) * 2.2 + (wlClump - .48) * 1.1);
          // Usure et salissure : laine tassée et un peu grisée par endroits (bruit très lent).
          vec2 wlW = vMapUv * 5.;
          vec2 wlI = floor(wlW), wlF = fract(wlW); wlF = wlF * wlF * (3. - 2. * wlF);
          #define WLH(q) fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453)
          float wlWear = mix(mix(WLH(wlI), WLH(wlI + vec2(1, 0)), wlF.x), mix(WLH(wlI + vec2(0, 1)), WLH(wlI + vec2(1, 1)), wlF.x), wlF.y);
          #undef WLH
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.3, .5, .2))) * .92, wlFiber.x * .5 * smoothstep(.45, .95, wlWear));
        #endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifdef USE_MAP
        {
          float wlFade = 1. - smoothstep(.3, 1., length(fwidth(wlFiberUv)) * 60.);
          vec2 dh = (vec2(dFdx(wlFiberH), dFdy(wlFiberH)) * wlFade * .02 + vec2(dFdx(wlClump), dFdy(wlClump)) * .03 * (1. - smoothstep(.3, 1., length(fwidth(wlFiberUv)) * 14.))) * wlFiber.y;
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          if (abs(det) > 1e-8) normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
        }
        #endif`);
    previous?.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(/#include <map_fragment>/, THREE.ShaderChunk.map_fragment)
      .replace(/(texture2D|wlSample)\(\s*map,\s*vMapUv\s*\)/, '$1( map, vMapUv + wlPile )');
  };
  material.customProgramCacheKey = () => `${previousKey}|wl-fiber`;
  return material;
}

// Laine : le velours renvoie la lumière rasante (sheen) ; jamais de reflet spéculaire franc (les poils
// piègent la lumière : specularIntensity presque nul, sinon le tapis brille comme du cuir mouillé).
// Le reflet de velours reste discret (la laine teinte absorbe) : sinon le tapis paraît délavé.
function woolMaterial(set, sheenColor) {
  return new THREE.MeshPhysicalMaterial({ ...set, roughness: 1, specularIntensity: .12, sheen: .45, sheenRoughness: .8, sheenColor });
}

// Galette de textile : dessus bosselé de faux plis (un tapis n'est jamais parfaitement à plat),
// bord arrondi qui retombe jusqu'au sol (pas d'arête vive), UV planes du dessus pour que les
// motifs ne soient pas déformés sur le bord. Les plis ne font que soulever le dessus : rien ne
// passe sous le parquet.
function textileSlab(shape, thickness, segments = 72, { seed = 0, rumple = 0 } = {}) {
  // Du bord vers le centre : la normale du tour (LatheGeometry) est alors tournée vers l'extérieur.
  // Anneaux intermédiaires sur le dessus : sommets pour les plis.
  const rings = Array.from({ length: 20 }, (_, i) => [.95 - i * .95 / 19, thickness]);
  const profile = [[.997, 0], [1, thickness * .3], [.9995, thickness * .6], [.996, thickness * .88], [.988, thickness], ...rings]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const geometry = new THREE.LatheGeometry(profile, segments);
  const p = geometry.attributes.position, uv = geometry.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), z = p.getZ(i);
    if (shape === 'rect') {
      // Disque → rectangle aux coins à peine arrondis (superellipse).
      const a = Math.atan2(z, x), r = Math.hypot(x, z), c = Math.cos(a), s = Math.sin(a);
      const k = Math.pow(Math.pow(Math.abs(c), 400) + Math.pow(Math.abs(s), 400), -1 / 400);
      x = c * r * k; z = s * r * k;
    }
    let y = p.getY(i);
    if (rumple && y > thickness * .5) {
      // Ondulations lâches + un pli plus franc en diagonale ; le bord (r → 1) reste posé.
      const edge = Math.min(1, (1 - Math.max(Math.abs(x), Math.abs(z), shape === 'rect' ? 0 : Math.hypot(x, z))) / .12);
      const wave = .5 + .25 * Math.sin(x * 4.1 + z * 2.3 + seed) + .25 * Math.sin(z * 5.7 - x * 1.9 + seed * 2.1);
      const crease = Math.exp(-Math.pow((x * .8 - z * .6 + .35 + Math.sin(seed) * .2) / .16, 2));
      y += rumple * (wave * wave * .6 + crease) * Math.max(0, edge);
    }
    p.setXYZ(i, x, y, z);
    uv.setXY(i, x * .5 + .5, .5 - z * .5);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function createRug(textures, width, depth) {
  const root = new THREE.Group(); root.name = 'rug';
  const wool = woolMaterial(textures.pbr('wool'), 0x7a5a48);
  const braid = woolMaterial(textures.pbr('braid'), 0x8a7a66);
  const linen = woolMaterial(textures.pbr('wool', {
    colors: [[.54, .44, .31], [.74, .66, .53], [.22, .28, .23]], seed: 39
  }), 0x8a7a66);
  // Fibres : une touffe de laine fait 4 à 6 mm (répétition de la carte tous les ~6 cm) ; la tresse
  // et le lin, plus serrés, ont des brins plus fins.
  addFiberDetail(wool, [width / .14, depth / .14], { strength: .4, relief: .65 });
  addFiberDetail(braid, [width / .12, depth / .12], { strength: .3, relief: .6 });
  addFiberDetail(linen, [width / .1, depth * .52 / .1], { strength: .26, relief: .45 });
  const woven = new THREE.Group(); woven.name = 'woven';
  const pile = new THREE.Mesh(textileSlab('rect', .018, 72, { seed: 1.3, rumple: .012 }), wool);
  pile.scale.set(width / 2, 1, depth / 2);
  woven.add(pile);
  const oval = new THREE.Mesh(textileSlab('disc', .022, 96, { seed: 4.1, rumple: .008 }), braid);
  oval.scale.set(width / 2, 1, depth / 2); oval.name = 'oval';
  const runner = new THREE.Group();
  runner.name = 'runner';
  const strip = new THREE.Mesh(textileSlab('rect', .014, 72, { seed: 2.7, rumple: .01 }), linen);
  strip.scale.set(width / 2, 1, depth * .26);
  runner.add(strip);
  // Franges : mèches de laine écrue nouées par paires, posées au sol avec une légère dispersion.
  const fringe = new THREE.MeshPhysicalMaterial({ color: 0xb9a888, roughness: 1, sheen: .4, sheenRoughness: .7, sheenColor: 0x9a8a6c, side: THREE.DoubleSide });
  // Une mèche : nœud serré contre le tapis, puis cinq fils souples qui s'écartent et retombent.
  // Longueur unitaire en x (mise à l'échelle par instance), épaisseurs en mètres.
  const strandGeometry = mergeParts([new THREE.SphereGeometry(.0052, 6, 4).scale(8, .8, 1).translate(.06, .005, 0),
    ...[-2, -1, 0, 1, 2].map(k => {
      const points = [0, .25, .5, .75, 1].map(x => new THREE.Vector3(x * (1 - .06 * Math.abs(k) - .05 * (k & 1)),
        .0055 * (1 - x) + .0012 + .0008 * (k & 1), k * (.0008 + .0021 * x) + .0022 * Math.sin(x * 4.4 + k * 1.9) * x));
      const thread = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 6, 1, 3), p = thread.attributes.position;
      // Rayon appliqué en travers seulement : l'axe x n'est pas à la même échelle.
      const n = thread.attributes.normal;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) - n.getX(i), p.getY(i) - n.getY(i) * .9989, p.getZ(i) - n.getZ(i) * .9987);
      return thread;
    })]);
  const fringes = (parent, halfLength, span, count) => {
    const strands = new THREE.InstancedMesh(strandGeometry, fringe, count * 2);
    const t = new THREE.Object3D();
    for (let i = 0; i < count * 2; i++) {
      const side = i % 2 ? 1 : -1, k = Math.floor(i / 2);
      const z = (k / (count - 1) - .5) * span + Math.sin(k * 7.3) * .004;
      t.position.set(side * (halfLength - .008), .002, z);
      t.rotation.set(0, (side > 0 ? 0 : Math.PI) + Math.sin(k * 21.7 + side) * .16, 0);
      t.scale.set(.085 + .03 * Math.abs(Math.sin(k * 3.1 + side * 2)), 1, .85 + .5 * Math.abs(Math.sin(k * 5.3)));
      t.updateMatrix(); strands.setMatrixAt(i, t.matrix);
    }
    parent.add(strands);
  };
  fringes(woven, width / 2, depth * .985, Math.round(depth / .017));
  fringes(runner, width / 2, depth * .5, Math.round(depth * .52 / .017));
  root.add(woven, oval, runner);
  root.traverse(m => { if (m.isMesh) m.receiveShadow = true; });
  root.position.y = .002;
  // Paramètres du modèle de tapis (rugModel) : largeur, longueur, teinte, relief de la laine.
  // Valeurs neutres (1, 1, #ffffff, 1) : rendu identique à la base.
  const textiles = [wool, braid, linen];
  const normalScales = textiles.map(m => m.normalScale.clone());
  let applied = '';
  root.setParams = ({ width: w = 1, length = 1, tint = '#ffffff', pile: relief = 1 } = {}) => {
    const key = `${w}|${length}|${tint}|${relief}`;
    if (key === applied) return;
    applied = key;
    root.scale.set(w, Math.max(.05, relief), length);
    textiles.forEach((m, i) => {
      tintMaterial(m, tint);
      if (m.normalMap) m.normalScale.copy(normalScales[i]).multiplyScalar(relief);
    });
    tintMaterial(fringe, tint);
  };
  return root;
}

// Profil de tissu plissé et resserré sous le lien d'un sachet.
export function pouchGeometry() {
  const outline = [[.02,0],[.55,.005],[.8,.04],[.96,.14],[1,.25],[.98,.42],[.94,.56],[.84,.66],[.74,.72],[.5,.79],[.36,.83],[.42,.88],[.58,.96],[.62,.99]];
  const geo = new THREE.LatheGeometry(outline.map(([x,y]) => new THREE.Vector2(x,y)), 64);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const angle = Math.atan2(p.getX(i), p.getZ(i)), y = p.getY(i);
    // Plis rayonnants depuis le lien : plus marqués près du col, irréguliers.
    const gather = Math.max(0, y - .3) / .7;
    // Plis irréguliers : fréquence et profondeur varient autour du col (pas de cannelures régulières),
    // la collerette au-dessus du lien s'évase en volants.
    const warp = angle + .35 * Math.sin(angle * 3 + 1.1) + .2 * Math.sin(angle * 5 + y * 3);
    const depth = .6 + .4 * Math.sin(angle * 2 + 2.3);
    const folds = .08 * Math.cos(warp * 7 + y * 2.5) * depth + .04 * Math.cos(warp * 13 + 1.3) + .02 * Math.cos(warp * 23 + y * 9);
    const ruffle = y > .84 ? (y - .84) * 2.2 * Math.sin(angle * 9 + Math.sin(angle * 4) * 1.5) : 0;
    const pleat = 1 + folds * (.12 + gather) + ruffle;
    const sag = 1 + .05 * Math.sin(angle * 2 + .7) * (1 - gather) + .03 * Math.sin(angle * 3 + 2) * (1 - gather);
    p.setXYZ(i, p.getX(i) * pleat * sag, y + (y > .84 ? .03 * Math.sin(angle * 6 + 1) : 0), p.getZ(i) * pleat * sag);
  }
  geo.computeVertexNormals();
  return geo;
}

// Bande de ruban le long d'une suite de points : chaque point donne sa position et la direction de la
// largeur. Le ruban est légèrement creusé en travers (un satin raide n'est jamais plat) et ses lisières
// ondulent à peine. Les deux faces sont visibles (matériau double face).
function stripGeometry(samples, width) {
  const positions = [], uvs = [], indices = [], across = 6;
  const tangent = new THREE.Vector3(), normal = new THREE.Vector3();
  samples.forEach(({ p, w, scale = 1 }, i) => {
    tangent.subVectors(samples[Math.min(samples.length - 1, i + 1)].p, samples[Math.max(0, i - 1)].p).normalize();
    normal.crossVectors(tangent, w).normalize();
    const pinch = 1 - scale; // resserré au nœud : le ruban s'y fronce
    for (let k = 0; k <= across; k++) {
      const t = k / across * 2 - 1, half = width * scale * t / 2;
      const lift = width * (.1 * (t * t - .4) * (.4 + scale) + .09 * pinch * Math.cos(t * 7.5) + .012 * Math.sin(i * .9 + k * 2.1));
      positions.push(p.x + w.x * half + normal.x * lift, p.y + w.y * half + normal.y * lift, p.z + w.z * half + normal.z * lift);
      uvs.push(k / across, i / (samples.length - 1));
    }
    if (i < samples.length - 1) for (let k = 0; k < across; k++) { const a = i * (across + 1) + k, b = a + across + 1; indices.push(a, a + 1, b, a + 1, b + 1, b); }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

// Boîte emballée : motif du papier à l'échelle réelle (feuille de 42 cm par répétition, quelle que soit
// la taille du paquet) et, aux deux bouts, les rabats en trapèze d'un emballage plié à la main.
const SHEET = .42;
function parcelGeometry(w, h, d) {
  const body = new RoundedBoxGeometry(w, h, d, 3, Math.min(.007, h * .04));
  const p = body.attributes.position, uv = body.attributes.uv, points = p.count / 6;
  for (let i = 0; i < p.count; i++) {
    const face = Math.floor(i / points); // ordre de BoxGeometry : ±x, ±y, ±z
    uv.setXY(i, (face < 2 ? p.getZ(i) : p.getX(i)) / SHEET, (face === 2 || face === 3 ? p.getZ(i) : p.getY(i)) / SHEET);
  }
  body.deleteAttribute('uv1');
  const parts = [body];
  // Rabat du dessus (dessous), puis rabat du bas qui le recouvre ; la pointe bâille de 2 à 3 mm.
  for (const side of [-1, 1]) for (const [from, reach, z0] of [[1, .58, .0002], [-1, .66, .0009]]) {
    const rise = h * reach, top = Math.max(.02, d / 2 - Math.min(rise, d * .42)), half = d / 2 - .004;
    const shape = new THREE.Shape([[-half, 0], [half, 0], [top, rise], [-top, rise]].map(([x, y]) => new THREE.Vector2(x, y)));
    const flap = new THREE.ExtrudeGeometry(shape, { depth: .0007, bevelEnabled: false });
    flap.rotateX(Math.atan2(.0016, rise)); // la pointe s'écarte de la boîte
    if (from > 0) flap.rotateZ(Math.PI);
    flap.translate(0, -from * -h / 2 - from * .004, z0);
    flap.rotateY(side * Math.PI / 2); flap.translate(side * w / 2, 0, 0);
    const q = flap.attributes.position, t = flap.attributes.uv;
    for (let i = 0; i < q.count; i++) t.setXY(i, q.getZ(i) / SHEET + .17, -from * q.getY(i) / SHEET + .31);
    parts.push(flap);
  }
  return mergeParts(parts);
}

// Nœud de ruban : boucles gonflées pincées au centre, deux pans retombant à plat, nœud central.
// Coordonnées locales : centre du nœud à l'origine, dessus du paquet en y = 0.
export function bowGeometry(size, ribbonWidth, { loops = 4, seed = 0 } = {}) {
  const parts = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let l = 0; l < loops; l++) {
    const big = l < 2, yaw = (l % 2 ? Math.PI : 0) + (big ? 0 : Math.PI / 2 + .35) + Math.sin(seed * 3.1 + l) * .12;
    const length = size * (big ? 1 : .72), height = size * (big ? .62 : .5);
    const dir = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const across = new THREE.Vector3().crossVectors(dir, up).normalize();
    const samples = [];
    for (let i = 0; i <= 40; i++) {
      const phi = i / 40 * Math.PI * 2;
      const out = length * (1 - Math.cos(phi)) / 2;
      const rise = height * (.5 * Math.sin(phi) + .55 * (1 - Math.cos(phi)) / 2) + ribbonWidth * .25;
      const p = dir.clone().multiplyScalar(out).addScaledVector(up, rise);
      // Pincé au nœud, déployé au bout de la boucle ; léger vrillage du ruban.
      const scale = .45 + .55 * Math.sin(phi / 2);
      const w = across.clone().applyAxisAngle(dir, .25 * Math.sin(phi) * (l % 2 ? -1 : 1));
      samples.push({ p, w, scale });
    }
    parts.push(stripGeometry(samples, ribbonWidth));
  }
  // Pans : couchés sur le dessus, extrémité coupée en biais (largeur qui s'amenuise).
  for (const side of [-1, 1]) {
    const yaw = .75 + (side > 0 ? 0 : Math.PI) + Math.sin(seed + side) * .2;
    const dir = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    const across = new THREE.Vector3().crossVectors(dir, up).normalize();
    const samples = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const p = dir.clone().multiplyScalar(size * 1.15 * t).addScaledVector(up, ribbonWidth * .3 * (1 - t) + .002 + .006 * Math.sin(t * Math.PI));
      samples.push({ p, w: across.clone().applyAxisAngle(dir, .2 * Math.sin(t * 5 + side)), scale: t > .88 ? 1 - (t - .88) * 3 : 1 });
    }
    parts.push(stripGeometry(samples, ribbonWidth));
  }
  const knot = new RoundedBoxGeometry(ribbonWidth * 1.25, ribbonWidth * .8, ribbonWidth * 1.1, 2, ribbonWidth * .3);
  knot.translate(0, ribbonWidth * .4, 0);
  parts.push(knot);
  return parts;
}

function mergeParts(parts) {
  // Fusion simple de géométries indexées (positions, normales, UV).
  const positions = [], normals = [], uvs = [], indices = [];
  let offset = 0;
  for (const g of parts) {
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
      uvs.push(uv.getX(i), uv.getY(i));
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) indices.push(g.index.getX(i) + offset);
    else for (let i = 0; i < p.count; i++) indices.push(i + offset);
    offset += p.count;
    g.dispose();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

// Papiers cadeaux et rubans assortis : papier légèrement glacé (vernis fin), dorures métalliques,
// rubans de satin (sans anisotropie : le reflet étalé blanchissait tout le ruban).
const PAPERS = [
  { color: [.42, .035, .04], accent: [.86, .66, .32], pattern: 'stars', foil: true, seed: 41, ribbon: 'gold' },
  { color: [.05, .25, .14], accent: [.9, .86, .76], pattern: 'stripes', seed: 42, ribbon: 'red' },
  { color: [.6, .46, .3], accent: [.52, .07, .06], pattern: 'dots', seed: 43, ribbon: 'cream' },
  { color: [.07, .12, .32], accent: [.82, .84, .9], pattern: 'flakes', foil: true, seed: 44, ribbon: 'silver' }
];
// Satin : reflet étiré en travers du fil, plus lisse que le papier ; jamais de blanc franc.
const RIBBONS = {
  gold: { color: 0xb07a2a, metalness: .42, roughness: .42, sheenColor: 0x8a6428 },
  red: { color: 0x8a0f14, metalness: 0, roughness: .4, sheenColor: 0x7a2420 },
  cream: { color: 0xd3c09a, metalness: 0, roughness: .44, sheenColor: 0x80745c },
  silver: { color: 0x9aa0a8, metalness: .5, roughness: .38, sheenColor: 0x6c7078 }
};

export function createGifts(textures, layout) {
  const gifts = new THREE.Group();
  const makePaper = options => {
    // Un paquet mesure moins d'un mètre : 512 px donnent déjà un texel par millimètre.
    const set = textures.pbr('paper', { ...options, size: Math.min(512, textures.size || 512) });
    return new THREE.MeshPhysicalMaterial({ name: 'gift-paper', ...set, metalnessMap: set.roughnessMap, roughness: 1, metalness: 1,
      clearcoat: .12, clearcoatRoughness: .5, specularIntensity: .7, envMapIntensity: 1.5 });
  };
  const papers = PAPERS.map(({ ribbon, ...options }) => makePaper(options));
  // Jeux de papiers par motif (giftModel.paperStyle), créés à la demande ; 'auto' = motifs d'origine.
  const paperSets = new Map([['auto', papers]]);
  const paperSetFor = style => {
    if (!paperSets.has(style)) paperSets.set(style, PAPERS.map(({ ribbon, ...options }) => makePaper({ ...options, pattern: style })));
    return paperSets.get(style);
  };
  // Satin tissé serré : fils visibles de tout près, sinon un léger grain du reflet.
  const satin = textures.pbr('fabric', { seed: 71, size: 256 }, [1, 14]);
  const ribbons = Object.fromEntries(Object.entries(RIBBONS).map(([id, r]) => [id, new THREE.MeshPhysicalMaterial({ name: 'gift-ribbon',
    color: r.color, metalness: r.metalness, roughness: r.roughness, sheen: .4, sheenColor: r.sheenColor, sheenRoughness: .4,
    normalMap: satin.normalMap, roughnessMap: satin.roughnessMap, side: THREE.DoubleSide
  })]));
  // Velours : reflet en bordure (sheen étroit) caractéristique du poil couché, cœur des plis plus sombre.
  // Le feutre est mat : un reflet de bordure étroit et clair le faisait paraître plastique ; reflet
  // plus large et plus sombre, poils visibles (fibres).
  const felt = addFiberDetail(new THREE.MeshPhysicalMaterial({ ...textures.pbr('fabric', { tone: [.42, .07, .08], seed: 47 }, [4, 4]),
    roughness: 1, sheen: .8, sheenRoughness: .62, sheenColor: 0x9a4a46, side: THREE.DoubleSide }), [4, 4], { strength: .2, relief: .4 });
  const cord = new THREE.MeshPhysicalMaterial({ color: 0xd8c39a, roughness: .8, sheen: .6, sheenColor: 0xfff0d0 });
  const pouch = pouchGeometry();
  const hat = new THREE.CylinderGeometry(1, 1, 1, 64, 1);
  const sleeve = new THREE.CylinderGeometry(1, 1, 1, 64, 1, true);
  const tieRing = new THREE.TorusGeometry(1, .06, 8, 48);
  const boxes = [];
  const addBox = ([x, z, w, h, d, rotation, paper, host = -1], i) => {
    const style = PAPERS[paper % PAPERS.length], ribbon = ribbons[style.ribbon];
    const paperMaterial = papers[paper % papers.length];
    const box = new THREE.Group(); box.name = `gift-${i + 1}`;
    const parcel = new THREE.Group(); parcel.name = 'parcel'; box.add(parcel);
    // Paquet : arêtes arrondies d'un papier plié (quelques millimètres), jamais vives.
    const body = new THREE.Mesh(parcelGeometry(w, h, d), paperMaterial);
    body.position.y = h / 2;
    parcel.add(body);
    const rw = Math.min(.05, Math.min(w, d) * .11), thick = .004;
    const band = (bw, bd) => {
      const m = new THREE.Mesh(new RoundedBoxGeometry(bw, h + thick * 2, bd, 2, Math.min(.01, h * .04)), ribbon);
      m.position.y = h / 2; parcel.add(m);
    };
    band(rw, d + thick * 2); band(w + thick * 2, rw);
    const bowSize = Math.min(w, d) * .36;
    // Nœud principal : version simple (4 boucles) et version bouffante (6 boucles) ; setModel choisit.
    const bowGeo = { plain: mergeParts(bowGeometry(bowSize, rw, { seed: i })), puffy: mergeParts(bowGeometry(bowSize * 1.12, rw, { seed: i, loops: 6 })) };
    const bow = new THREE.Mesh(bowGeo.plain, ribbon);
    bow.position.y = h + thick; bow.rotation.y = .4 + i * .9;
    parcel.add(bow);
    // Boîte à chapeau : corps, couvercle débordant d'un autre papier, ruban et nœud.
    const hatbox = new THREE.Group(); hatbox.name = 'hatbox';
    const cylinder = new THREE.Mesh(hat, papers[(paper + 1) % papers.length]);
    cylinder.scale.set(w * .5, h * .9, d * .5); cylinder.position.y = h * .45; hatbox.add(cylinder);
    const lid = new THREE.Mesh(hat, paperMaterial);
    lid.scale.set(w * .52, h * .16, d * .52); lid.position.y = h * .9; hatbox.add(lid);
    const lidBand = new THREE.Mesh(sleeve, ribbon);
    lidBand.scale.set(w * .523, h * .1, d * .523); lidBand.position.y = h * .9; hatbox.add(lidBand);
    const hatBow = new THREE.Mesh(bowGeo.plain, ribbon);
    hatBow.position.y = h * .98 + thick; hatBow.rotation.y = 1.1 + i; hatBow.scale.setScalar(.8); hatbox.add(hatBow);
    box.userData.paperMeshes = { body, lid, cylinder, index: paper };
    box.userData.bowMeshes = [bow, hatBow];
    box.userData.bowGeo = bowGeo;
    box.userData.host = host;
    // Sachet de feutre froncé, fermé par une cordelette nouée.
    const bag = new THREE.Group(); bag.name = 'pouch';
    const sack = new THREE.Mesh(pouch, felt); sack.scale.set(w * .46, h * 1.5, d * .46); bag.add(sack);
    const tie = new THREE.Mesh(tieRing, cord); tie.rotation.x = Math.PI / 2;
    tie.scale.set(w * .17, d * .17, w * .17); tie.position.y = h * 1.24; bag.add(tie);
    const tieBow = new THREE.Mesh(bow.geometry, cord);
    tieBow.position.set(0, h * 1.24, d * .17); tieBow.rotation.set(Math.PI / 2, 0, 0); tieBow.scale.setScalar(.35);
    bag.add(tieBow);
    box.add(hatbox, bag);
    box.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    // Ombres de contact propres à chaque variante (selectVariant masque les autres enfants).
    parcel.add(contactShadow(w, d, { opacity: .82 }));
    hatbox.add(contactShadow(w, d, { opacity: .8, kind: 'round' }));
    bag.add(contactShadow(w * .9, d * .9, { opacity: .78, kind: 'round' }));
    // Variation discrète : aucun paquet n'est posé parfaitement d'équerre.
    box.position.set(x, 0, z); box.rotation.y = rotation + Math.sin(i * 12.7) * .04;
    box.userData.size = [w, h, d];
    gifts.add(box); boxes.push(box);
  };
  layout.forEach(addBox);

  // Paquets supplémentaires (giftModel.count au-delà de la disposition) : posés en éventail
  // vers l'extérieur de la pile, un peu plus petits ; construits à la demande.
  // Placement déterministe (générateur à graine fixe, même disposition à chaque affichage) : couronne
  // autour de la disposition d'origine, tailles et rotations variées, et parfois un petit paquet posé
  // sur un grand paquet au sol. Test de distance entre centres en XZ pour éviter les interpénétrations.
  const centroid = layout.reduce(([cx, cz], [x, z]) => [cx + x / layout.length, cz + z / layout.length], [0, 0]);
  let seedState = 0x9e3779b9;
  const rand = () => {
    seedState = (seedState + 0x6d2b79f5) | 0;
    let t = Math.imul(seedState ^ (seedState >>> 15), 1 | seedState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // Emprise de chaque paquet (indice = indice dans boxes) ; host = indice du paquet porteur, -1 au sol.
  const placed = layout.map(([x, z, w, h, d]) => ({ x, z, w, d, r: Math.hypot(w, d) / 2, top: h, host: -1 }));
  const baseReach = Math.max(0, ...placed.map(p => Math.hypot(p.x - centroid[0], p.z - centroid[1]) + p.r));
  const extras = [];
  const placeExtra = () => {
    const n = extras.length, k = .6 + rand() * .3;
    const [, , bw, bh, bd] = layout[Math.floor(rand() * layout.length)];
    const w = bw * k, d = bd * k * (.85 + .3 * rand()), h = bh * (k + .08), r = Math.hypot(w, d) / 2;
    const rotation = rand() * Math.PI * 2, paper = Math.floor(rand() * PAPERS.length);
    // Empilement : un petit paquet sur un grand paquet au sol, un seul par porteur, tout entier dans son emprise.
    if (rand() < .3) {
      const hosts = placed.map((p, i) => i).filter(i => placed[i].host < 0 && !placed[i].carrying && placed[i].w > w * 1.4 && placed[i].d > d * 1.4);
      if (hosts.length) {
        const hi = hosts[Math.floor(rand() * hosts.length)], host = placed[hi];
        const x = host.x + (rand() - .5) * (host.w - w) * .6, z = host.z + (rand() - .5) * (host.d - d) * .6;
        host.carrying = true;
        placed.push({ x, z, w, d, r, top: h, host: hi });
        return [x, z, w, h, d, rotation, paper, hi];
      }
    }
    // Couronne : rayon croissant par anneau de huit paquets, angle tiré au sort, rejet si trop proche.
    const ring = Math.floor(n / 8);
    let x = 0, z = 0;
    for (let t = 0; t < 16; t++) {
      const angle = rand() * Math.PI * 2, R = baseReach + .12 + ring * .3 + rand() * .25 + t * .04;
      x = centroid[0] + Math.cos(angle) * R; z = centroid[1] + Math.sin(angle) * R;
      if (placed.every(p => p.host >= 0 || Math.hypot(p.x - x, p.z - z) >= (p.r + r) * .95)) break;
    }
    placed.push({ x, z, w, d, r, top: h, host: -1 });
    return [x, z, w, h, d, rotation, paper, -1];
  };
  const extraEntry = j => {
    while (extras.length <= j) extras.push(placeExtra());
    return extras[j];
  };
  // Neige poudrée (giftModel.snowDusted) : fine couche posée sur le dessus de chaque variante.
  const snowMaterial = new THREE.MeshStandardMaterial({ color: 0xf2f6fb, roughness: .92 });
  const snowCap = new THREE.CylinderGeometry(1, 1, 1, 32, 1);
  const addSnow = box => {
    if (box.userData.snow) return;
    const [w, h, d] = box.userData.size;
    const caps = [];
    const cap = (variant, sx, sz, y, round) => {
      const m = round ? new THREE.Mesh(snowCap, snowMaterial) : new THREE.Mesh(new RoundedBoxGeometry(sx, .014, sz, 2, .006), snowMaterial);
      if (round) m.scale.set(sx / 2, .014, sz / 2);
      m.position.y = y + .007; m.castShadow = false; m.receiveShadow = true;
      box.children.find(child => child.name === variant).add(m); caps.push(m);
    };
    cap('parcel', w * .94, d * .94, h + .003, false);
    cap('hatbox', w * 1.0, d * 1.0, h * .98, true);
    cap('pouch', w * .5, d * .5, h * 1.3, true);
    box.userData.snow = caps;
  };
  let applied = '';
  // Modèle d'emballage : id (personnalisé ou intégré) et paramètres du modèle choisi
  // (decorParams ; neutres : compte 0 = disposition d'origine, taille 1, teintes blanches, sans neige).
  gifts.setModel = (id, params = decorParams({ giftModel: id }, 'giftModel')) => {
    const base = decorBase('giftModel', id);
    const { count = 0, scale = 1, paperStyle = 'auto', paperTint = '#ffffff', ribbonTint = '#ffffff', bows = false, snowDusted = false } = params ?? {};
    const total = count > 0 ? count : layout.length;
    const key = `${base}|${total}|${scale}|${paperStyle}|${paperTint}|${ribbonTint}|${bows}|${snowDusted}`;
    if (key === applied) return;
    applied = key;
    while (boxes.length < total) addBox(extraEntry(boxes.length - layout.length), boxes.length);
    if (snowDusted) boxes.slice(0, total).forEach(addSnow);
    const set = paperSetFor(paperStyle);
    for (const m of [...set, felt]) tintMaterial(m, paperTint);
    for (const m of [...Object.values(ribbons), cord]) tintMaterial(m, ribbonTint);
    boxes.forEach((box, i) => {
      selectVariant(box, base);
      box.visible = i < total;
      box.scale.setScalar(scale);
      // Paquet posé sur un porteur : sa base est au sommet du porteur (même échelle).
      const host = box.userData.host;
      box.position.y = host >= 0 && boxes[host] ? boxes[host].userData.size[1] * scale : 0;
      const { paperMeshes, bowMeshes, bowGeo } = box.userData;
      paperMeshes.body.material = paperMeshes.lid.material = set[paperMeshes.index % set.length];
      paperMeshes.cylinder.material = set[(paperMeshes.index + 1) % set.length];
      for (const bowMesh of bowMeshes) bowMesh.geometry = bows ? bowGeo.puffy : bowGeo.plain;
      for (const capMesh of box.userData.snow ?? []) capMesh.visible = snowDusted;
    });
  };
  gifts.setModel('parcel');
  return gifts;
}
