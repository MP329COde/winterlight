import { setWear } from './wear.js';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createDecoratedTree, treeDetail } from './christmas-tree.js';
import { createWindowView } from './window-view.js';
import { addCasements } from './base-casements.js';
import { addFiberDetail, contactShadow, createRug, createGifts } from './textile-decor.js';
import { decorBase, decorParams, selectVariant } from './decor-models.js';
import { createLifeClock, onSceneRender } from './life-common.js';
import { createGlassReflections } from './life-glass.js';
import { createSillSnow } from './life-outdoor.js';
import { createAirDust } from './air-dust.js';
import { subsurface } from './subsurface.js';

// Cadeaux : modélisés avec les autres textiles (papier, rubans, sachets).
export { createGifts };


// ── Papier peint damassé ─────────────────────────────────────────────────────────────────
// Lés de 53 cm imprimés d'un damas en quinconce (médaillon et rinceaux symétriques), encre
// à peine plus claire et satinée sur fond de rayure tissée ; joint visible entre deux lés et
// teinte propre à chaque lé (bains d'impression). Canvas en cache ; sous Node (tests), retour
// au papier peint procédural de textures.pbr.
const LE = .53, LE_HEIGHT = .64;
let damaskMaps = null;
function damaskTextures() {
  if (damaskMaps || typeof document === 'undefined') return damaskMaps;
  const W = 512, H = Math.round(512 * LE_HEIGHT / LE);
  const make = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
  const color = make(), bump = make(), rough = make();
  const cc = color.getContext('2d'), bc = bump.getContext('2d'), rc = rough.getContext('2d');
  // Rugosité propre : papier mat, encre du motif satinée ; c'est le reflet, plus que la teinte, qui le révèle.
  rc.fillStyle = '#dcdcdc'; rc.fillRect(0, 0, W, H);
  cc.fillStyle = '#a38f74'; cc.fillRect(0, 0, W, H);
  bc.fillStyle = '#606060'; bc.fillRect(0, 0, W, H);
  let state = 23;
  const rand = () => (state = (state * 16807) % 2147483647) / 2147483647;
  // Rayure tissée : fils verticaux fins, irréguliers, et trame horizontale plus discrète.
  for (let x = 0; x < W; x += 2) {
    const a = .03 + rand() * .05;
    cc.fillStyle = rand() > .5 ? `rgba(255,248,232,${a})` : `rgba(40,28,16,${a})`; cc.fillRect(x, 0, 1, H);
    bc.fillStyle = `rgba(255,255,255,${a * 1.5})`; bc.fillRect(x, 0, 1, H);
  }
  for (let y = 0; y < H; y += 3) { cc.fillStyle = `rgba(0,0,0,${.012 + rand() * .02})`; cc.fillRect(0, y, W, 1); }
  // Motif : une moitié de damas dessinée puis reflétée (symétrie verticale).
  const half = ctx => {
    ctx.beginPath();
    ctx.moveTo(0, -150); ctx.bezierCurveTo(30, -120, 70, -95, 62, -50); ctx.bezierCurveTo(58, -20, 100, -15, 110, 10);
    ctx.bezierCurveTo(118, 45, 80, 70, 55, 80); ctx.bezierCurveTo(30, 92, 22, 120, 0, 150); ctx.lineTo(0, 110);
    ctx.bezierCurveTo(18, 95, 40, 70, 35, 45); ctx.bezierCurveTo(30, 25, 60, 12, 55, -5); ctx.bezierCurveTo(48, -30, 20, -45, 22, -80);
    ctx.bezierCurveTo(22, -100, 10, -115, 0, -120); ctx.closePath(); ctx.fill();
    // Rinceaux et feuilles latérales.
    ctx.beginPath(); ctx.moveTo(110, 10); ctx.bezierCurveTo(150, -10, 170, -60, 140, -90); ctx.bezierCurveTo(160, -50, 140, -20, 118, -2); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(70, -110, 9, 24, -.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(85, 115, 8, 20, .7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill();
  };
  const motif = (ctx, x, y, style) => {
    for (const ox of [-W, 0, W]) for (const oy of [-H, 0, H]) for (const mirror of [1, -1]) {
      ctx.save(); ctx.translate(x + ox, y + oy); ctx.scale(mirror * .95, .95 * H / 320 * .55 / .6); ctx.fillStyle = style; half(ctx); ctx.restore();
    }
  };
  // Nervures gravées dans le motif : hachures du cylindre et tige des feuilles.
  const veins = (ctx, x, y, style) => {
    ctx.strokeStyle = style; ctx.lineWidth = 1.3;
    for (const ox of [-W, 0, W]) for (const oy of [-H, 0, H]) for (const mirror of [1, -1]) {
      ctx.save(); ctx.translate(x + ox, y + oy); ctx.scale(mirror * .95, .95 * H / 320 * .55 / .6); ctx.beginPath();
      ctx.moveTo(8, -132); ctx.bezierCurveTo(36, -108, 58, -88, 48, -48); ctx.bezierCurveTo(44, -22, 82, -10, 92, 12);
      ctx.bezierCurveTo(98, 40, 66, 60, 44, 72); ctx.bezierCurveTo(24, 84, 14, 112, 4, 132);
      for (let k = 0; k < 9; k++) { const t = k * 8; ctx.moveTo(60 + t * .5, 58 - t); ctx.quadraticCurveTo(76 + t * .35, 40 - t * .9, 74 + t * .3, 26 - t * .8); }
      ctx.moveTo(62, -90); ctx.lineTo(78, -128); ctx.moveTo(76, 98); ctx.lineTo(94, 132);
      ctx.stroke(); ctx.restore();
    }
  };
  for (const [x, y] of [[W / 2, H / 4], [0, H * 3 / 4]]) {
    motif(cc, x, y, 'rgba(206,188,152,.2)');
    motif(rc, x, y, 'rgba(120,120,120,.62)');
    // Gaufrage aux bords fondus (rouleau de papetier), pas découpés au couteau.
    bc.shadowColor = 'rgba(255,255,255,.5)'; bc.shadowBlur = 7;
    motif(bc, x, y, 'rgba(255,255,255,.3)');
    bc.shadowBlur = 0; bc.shadowColor = 'transparent';
  }
  for (const [x, y] of [[W / 2, H / 4], [0, H * 3 / 4]]) { veins(cc, x, y, 'rgba(96,74,48,.2)'); veins(bc, x, y, 'rgba(0,0,0,.16)'); veins(rc, x, y, 'rgba(230,230,230,.5)'); }
  // Grain du papier.
  for (let i = 0; i < 9000; i++) { cc.fillStyle = `rgba(${rand() > .5 ? '255,250,240' : '30,20,10'},${rand() * .05})`; cc.fillRect(rand() * W, rand() * H, 1, 1); }
  // Joint de lés : fine ombre d'un côté, lisière plus claire de l'autre, léger relief.
  cc.fillStyle = 'rgba(30,18,8,.35)'; cc.fillRect(0, 0, 1, H);
  cc.fillStyle = 'rgba(255,245,225,.18)'; cc.fillRect(1, 0, 2, H);
  bc.fillStyle = '#303030'; bc.fillRect(0, 0, 1, H);
  const map = new THREE.CanvasTexture(color), bumpMap = new THREE.CanvasTexture(bump), roughnessMap = new THREE.CanvasTexture(rough);
  map.colorSpace = THREE.SRGBColorSpace;
  for (const t of [map, bumpMap, roughnessMap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
  return damaskMaps = { map, bumpMap, roughnessMap };
}

function damaskMaterial(fallbackSet, width, height) {
  const maps = damaskTextures();
  if (!maps) return new THREE.MeshStandardMaterial({ ...fallbackSet });
  const repeat = [width / LE, height / LE_HEIGHT];
  const map = maps.map.clone(), bumpMap = maps.bumpMap.clone(), roughnessMap = maps.roughnessMap.clone();
  for (const t of [map, bumpMap, roughnessMap]) { t.repeat.set(...repeat); t.needsUpdate = true; }
  // Détail de surface de textures.pbr (variation macro, micro-relief) conservé.
  const { onBeforeCompile: previous, customProgramCacheKey } = fallbackSet;
  const material = new THREE.MeshStandardMaterial({ map, bumpMap, roughnessMap, bumpScale: 1.1, roughness: .92 });
  const previousKey = customProgramCacheKey ? customProgramCacheKey.call(material) : '';
  material.onBeforeCompile = (shader, renderer) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      #ifdef USE_MAP
      {
        // Teinte propre à chaque lé (bain d'impression), à peine perceptible.
        float le = floor(vMapUv.x);
        float h = fract(sin(le * 91.7 + 3.1) * 43758.5453);
        diffuseColor.rgb *= 1. + (h - .5) * .07 * vec3(1., .97, .92);
      }
      #endif`);
    previous?.call(material, shader, renderer);
  };
  material.customProgramCacheKey = () => `${previousKey}|wl-damask`;
  return material;
}

// ── Habillage de fenêtre ─────────────────────────────────────────────────────────────────
// Chambranle mouluré, embrasure profonde (tablette) et rideaux de laine tombant au sol en plis
// irréguliers, sur une tringle de laiton.
function curtainGeometry(width, height, seed) {
  const columns = 150, geometry = new THREE.PlaneGeometry(width, height, columns, 44);
  const p = geometry.attributes.position, uv = geometry.attributes.uv, HEM = .09;
  const noise = (x, k) => Math.sin(x * 2.3 + seed * 1.7 + k) * .5 + Math.sin(x * 5.1 - seed + k * 2.3) * .3 + Math.sin(x * 9.7 + k) * .2;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / width + .5, y = p.getY(i), down = .5 - y / height; // 0 en haut, 1 en bas
    // Têtes pincées régulières sous les anneaux ; plus bas, certains plis se referment, d'autres s'ouvrent.
    const free = Math.min(1, down * 3.2), wander = noise(u * 7, 1) * .075 * free + noise(u * 5 + down * 1.6, 4) * .035 * free;
    const phase = (u + wander) * Math.PI * 2 * 6, depth = .024 + .018 * free + .012 * free * noise(u * 6, 7);
    // Pli en oméga : le tissu revient sur lui-même au lieu d'onduler comme une tôle.
    const swing = depth * .5 * Math.sin(phase * 2);
    const slack = .005 * free * Math.sin(y * 3.1 + u * 17 + seed) + .004 * free * Math.sin(y * 6.3 - u * 29);
    let z = depth * Math.sin(phase) + .2 * depth * free * Math.sin(phase * .5 + seed) + slack, bottom = 0;
    // Ourlet lourd : tissu doublé (surépaisseur nette à la couture), qui tire les plis droits et casse au sol.
    const up = height * (1 - down);
    if (up < HEM) z += .0035 * Math.sign(Math.cos(phase) || 1) * Math.min(1, (HEM - up) / .006);
    if (up < .05) { const fall = 1 - up / .05; z += .018 * fall * fall; bottom = .006 * fall * (1 + Math.sin(phase + 1)); }
    p.setXYZ(i, (u - .5) * width * (.92 + .1 * down * down) + swing + .012 * free * noise(u * 3, 9) * down, y + bottom, z);
    uv.setX(i, u);
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Rideaux vivants : l'air tiède de la pièce qui monte le long de la vitre froide (et un filet
// d'air sous la fenêtre) fait respirer à peine le bas du tissu — 1 à 2 cm, très lentement.
function curtainSway(material, time) {
  const previous = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey?.call(material) ?? '';
  material.onBeforeCompile = (shader, renderer) => {
    previous?.call(material, shader, renderer);
    shader.uniforms.swayTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float swayTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec4 wp = modelMatrix * vec4(position, 1.);
          float hang = clamp((wp.y - 4.) / -3.6, 0., 1.); // 0 à la tringle, 1 au sol
          float gust = .6 + .4 * sin(swayTime * .13 + wp.x * .7);
          float sway = sin(swayTime * .55 + wp.x * 2.1 + position.y * .8) * .7 + sin(swayTime * 1.13 - position.x * 5.) * .3;
          transformed.z += hang * hang * gust * sway * .016;
          transformed.x += hang * hang * gust * sin(swayTime * .41 + wp.x) * .006;
        }`);
  };
  material.customProgramCacheKey = () => `${previousKey}|wl-curtain-sway`;
}

function dressWindow(scene, textures, { x, w, top, bottom, wallZ, frame, lifeTime }) {
  const group = new THREE.Group(); group.name = 'window-dressing';
  const add = (geometry, material, px, py, pz) => {
    const m = new THREE.Mesh(geometry, material); m.position.set(px, py, pz);
    m.castShadow = m.receiveShadow = true; group.add(m); return m;
  };
  const casing = .12, t = .03, z = wallZ + t / 2, left = x - w / 2, right = x + w / 2;
  add(new THREE.BoxGeometry(casing, top - bottom + casing, t), frame, left - casing / 2, (top + bottom) / 2 + casing / 2, z);
  add(new THREE.BoxGeometry(casing, top - bottom + casing, t), frame, right + casing / 2, (top + bottom) / 2 + casing / 2, z);
  add(new THREE.BoxGeometry(w + casing * 2, casing, t), frame, x, top + casing / 2, z);
  add(new THREE.BoxGeometry(w + casing * 2 + .08, .04, t + .025), frame, x, top + casing + .02, z + .012);
  add(new THREE.BoxGeometry(w + casing * 2, .1, t), frame, x, bottom - .06 - .05, z);
  // Tringle et embouts.
  const brass = new THREE.MeshStandardMaterial({ color: 0xa8854a, metalness: .85, roughness: .3 });
  const rodY = top + .38, rodZ = wallZ + .2, rodLength = w + 1.4;
  const rod = add(new THREE.CylinderGeometry(.014, .014, rodLength, 12), brass, x, rodY, rodZ);
  rod.name = 'curtain-rod';
  rod.rotation.z = Math.PI / 2;
  for (const side of [-1, 1]) {
    add(new THREE.SphereGeometry(.032, 16, 10), brass, x + side * rodLength / 2, rodY, rodZ);
    add(new THREE.CylinderGeometry(.01, .01, .2, 8), brass, x + side * (rodLength / 2 - .12), rodY, rodZ - .1).rotation.x = Math.PI / 2;
  }
  // Rideaux : velours bordeaux doublé, retombée jusqu'au sol, encadrant la fenêtre. Le poil couché change
  // de clarté selon l'angle (sheen) et sa carte de relief suit la largeur réelle du tissu froncé (1,6 m).
  const fabric = new THREE.MeshPhysicalMaterial({ ...textures.pbr('velour', { seed: 63 }, [1.6, 5]),
    color: 0xb02c28, roughness: 1, specularIntensity: .25, sheen: 1, sheenRoughness: .42, sheenColor: 0x8c2f2a, side: THREE.DoubleSide });
  addFiberDetail(fabric, [20, 26], { strength: .08, relief: .12 });
  if (lifeTime) curtainSway(fabric, lifeTime);
  subsurface(fabric, 'cloth');
  const height = rodY - .03, cw = .78;
  for (const side of [-1, 1]) {
    const cx = side < 0 ? left - .3 : right + .3;
    const curtain = add(curtainGeometry(cw, height, side * 2.3), fabric, cx, height / 2 + .015, rodZ);
    // Anneaux sur la tringle.
    for (let k = 0; k < 7; k++) add(new THREE.TorusGeometry(.022, .004, 6, 16), brass, cx - cw / 2 + .04 + k * (cw - .08) / 6, rodY - .012, rodZ);
    curtain.name = 'curtain';
  }
  // Ombre douce des rideaux sur le mur (ils en sont décollés de 20 cm).
  for (const side of [-1, 1]) {
    const cx = side < 0 ? left - .3 : right + .3;
    const shade = contactShadow(cw * 1.1, height, { opacity: .3, spread: 1.3 });
    shade.rotation.x = Math.PI / 2; shade.position.set(cx + .05, height / 2, wallZ + .004); group.add(shade);
  }
  scene.add(group);
}

// Côté (m) d'une tuile de texture de revêtement, pour des briques, lames et carreaux à l'échelle réelle.
export const SURFACE_TILE = {
  herringbone: 1.2, wideplanks: 2.4, checker: 1.6, terracotta: 1, slate: 2, flagstone: 2.4, marble: 1.6, concrete: 3, carpet: 1, cementtile: .8,
  brickwall: .9, whitebrick: .9, logwall: 1.5, stonewall: 1.6, shiplap: 1.2, beadboard: 1, stripes: 1.4, toile: 1.2,
  limewash: 2.4, velvet: 1.2, tadelakt: 2.4, concretewall: 2.4,
  damask: 1.6, woodpanel: 1.6, roughcast: 2.4, faience: 1.2, burntwood: 1.2, embossed: 1.2,
  paintedboards: 1.8, mosaic: .8, pebble: 1.2, boucle: 1.2,
  versailles: 2, basketweave: 1.6, hexagon: 1, terrazzo: 1.4, cork: 1.2, zellige: 1.3, shingles: 1.4, corduroy: .5, tartan: 1.2, snowflakes: 1.6, firwallpaper: 1.6
};
// Joints et motifs personnalisés : l'option n'est transmise au générateur que si elle diffère du
// blanc (neutre), pour que les textures par défaut gardent leur clé de cache.
const MORTAR_STYLES = new Set(['brickwall', 'whitebrick', 'stonewall', 'faience']);
// Couleur d'encre (motif) passée à chaque générateur qui la lit : nom du paramètre côté générateur.
const ACCENT_OPTION = { damask: 'ink', toile: 'ink', stripes: 'stripe', snowflakes: 'ink', firwallpaper: 'ink' };
const hexRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
export function surfaceOptions(id, params = {}) {
  const options = {};
  const mortar = params.mortarTint && params.mortarTint !== '#ffffff' ? params.mortarTint : null;
  const accent = params.accentTint && params.accentTint !== '#ffffff' ? params.accentTint : null;
  if (mortar && MORTAR_STYLES.has(id)) options.mortar = hexRgb(mortar);
  if (accent && ACCENT_OPTION[id]) options[ACCENT_OPTION[id]] = hexRgb(accent);
  return options;
}
export function buildRoom(scene, textures, { width = 24, depth = 16, height = 7, wallZ = -5, window: windowSpec, quality = 'medium', wallpaper = false, dressing = false, lifeTime = null, reflections = null } = {}) {
  const floorSet = textures.pbr('planks', { tone: [.4, .25, .14], planks: 8 }, [width/2.4, depth/1.6]);
  // Parquet vitrifié satiné : la carte de rugosité module ce plafond (fil du bois plus mat que le vernis).
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), new THREE.MeshStandardMaterial({ ...floorSet, roughness: .68, envMapIntensity: 1 }));
  floor.rotation.x = -Math.PI/2; floor.position.z = wallZ + depth/2; floor.receiveShadow = true; floor.name = 'floor'; scene.add(floor);
  // Papier peint (tuiles de 3 m) ou enduit chaulé.
  const plasterSet = wallpaper ? textures.pbr('wallpaper', {}, [width / 3, height / 3]) : textures.pbr('plaster', { tone: [.62, .58, .5] }, [width / 1.9, height / 1.9]);
  const plaster = wallpaper ? damaskMaterial(plasterSet, width, height) : new THREE.MeshStandardMaterial({ ...plasterSet });
  for (const sx of [-width/2, width/2]) {
    const side = new THREE.Mesh(new THREE.PlaneGeometry(depth, height), plaster);
    side.position.set(sx, height/2, wallZ + depth/2);
    side.rotation.y = sx < 0 ? Math.PI/2 : -Math.PI/2;
    side.name = sx < 0 ? 'wall-left' : 'wall-right';
    side.receiveShadow = true; scene.add(side);
  }
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(width, height, 1, 1), plaster);
  wall.position.set(0, height/2, wallZ); wall.receiveShadow = true; wall.name = 'wall-back'; scene.add(wall);
  // Lambris à panneaux : plates-bandes moulurées (texture « panel ») d'environ 0,95 m, encadrées
  // de vrais montants et traverses en saillie (volume, ombres), sous une cimaise.
  const panels = Math.max(1, Math.round(width / .95)), panelWidth = width / panels;
  const STILE = .13, RAIL = .11, WAINSCOT = 1.25;
  const panelTone = { tone: [.5, .34, .2], seed: 5 };
  const panelMaterial = new THREE.MeshStandardMaterial({ ...textures.pbr('panel', panelTone, [panels, 1]), roughness: .7 });
  const wainscot = new THREE.Mesh(new THREE.BoxGeometry(width, WAINSCOT, .05), panelMaterial);
  wainscot.position.set(0, WAINSCOT / 2, wallZ + .025); wainscot.receiveShadow = true; wainscot.name = 'wainscot'; scene.add(wainscot);
  const frameMaterial = new THREE.MeshStandardMaterial({ ...textures.pbr('panel', panelTone), roughness: .66 });
  // UV des pièces du cadre recalées sur la zone correspondante de la texture (montant, traverse).
  const framePiece = (w, h, u0, u1, v0, v1) => {
    const geometry = new THREE.BoxGeometry(w, h, .016);
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    return geometry;
  };
  const frameZ = wallZ + .05 + .008;
  const stiles = new THREE.InstancedMesh(framePiece(panelWidth * STILE * 2, WAINSCOT, 1 - STILE, 1 + STILE, 0, 1), frameMaterial, panels + 1);
  const rails = new THREE.InstancedMesh(framePiece(panelWidth * (1 - STILE * 2), WAINSCOT * RAIL, STILE, 1 - STILE, 0, RAIL), frameMaterial, panels * 2);
  const at = new THREE.Matrix4();
  for (let i = 0; i <= panels; i++) stiles.setMatrixAt(i, at.makeTranslation(-width / 2 + i * panelWidth, WAINSCOT / 2, frameZ));
  for (let i = 0; i < panels; i++) for (const k of [0, 1]) {
    const yRail = k ? WAINSCOT * (1 - RAIL / 2) : WAINSCOT * RAIL / 2;
    rails.setMatrixAt(i * 2 + k, at.makeTranslation(-width / 2 + (i + .5) * panelWidth, yRail, frameZ));
  }
  stiles.name = 'wainscot-stiles'; rails.name = 'wainscot-rails';
  for (const m of [stiles, rails]) { m.castShadow = m.receiveShadow = true; scene.add(m); }
  // Cimaise : une seule longueur de bois, fil dans le sens de la pièce (jamais la texture des panneaux).
  const railMaterial = new THREE.MeshStandardMaterial({ ...textures.pbr('planks', { tone: [.52, .36, .22], planks: 1, seed: 21 }, [width / 2.4, .3]), roughness: .95 });
  const rail = new THREE.Mesh(new THREE.BoxGeometry(width, .06, .09), railMaterial);
  rail.position.set(0, 1.27, wallZ + .045); rail.castShadow = rail.receiveShadow = true; rail.name = 'chair-rail'; scene.add(rail);
  // Ombre portée sous la cimaise (lumière venant d'en haut), plaquée sur le lambris.
  const railShade = contactShadow(width, .16, { kind: 'edge', opacity: .5 });
  railShade.rotation.x = Math.PI / 2; railShade.position.set(0, WAINSCOT - .08, wallZ + .067); scene.add(railShade);
  // Plinthe peinte (laque satinée, blanc cassé un peu patiné), qui reçoit l'ombre des meubles.
  // Plinthe au choix (baseboardModel) : 'simple' reproduit la plinthe d'origine, 'moulded' ajoute une
  // moulure en tête, 'tall' est plus haute. Recréée à la demande par room.setBaseboard.
  const BASEBOARD_HEIGHT = { simple: .16, moulded: .16, tall: .26 };
  let baseboard = null, baseboardKey = '';
  const setBaseboard = (model = 'simple', params = {}) => {
    const key = `${model}|${params.height ?? 1}|${params.tint ?? ''}|${params.gloss ?? 1}`;
    if (key === baseboardKey) return false;
    baseboardKey = key;
    if (baseboard) { scene.remove(baseboard); baseboard.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); baseboard = null; }
    if (model === 'none' || !BASEBOARD_HEIGHT[model]) return true;
    const h = BASEBOARD_HEIGHT[model] * (params.height ?? 1);
    const material = new THREE.MeshStandardMaterial({ color: 0xcfc6b4, roughness: Math.min(1, .55 * Math.max(.25, 1.5 - .5 * (params.gloss ?? 1))) });
    if (params.tint && params.tint !== '#ffffff') material.color.multiply(new THREE.Color(params.tint));
    baseboard = new THREE.Group(); baseboard.name = 'baseboard';
    const body = new THREE.Mesh(new THREE.BoxGeometry(width, h, .07), material);
    body.position.set(0, h / 2, wallZ + .085); body.receiveShadow = true; baseboard.add(body);
    // Les murs latéraux reçoivent la même plinthe, qui rejoint celle du fond dans l'angle (plus de bout coupé).
    for (const side of [-1, 1]) {
      const run = new THREE.Mesh(new THREE.BoxGeometry(.07, h, depth - .05), material);
      run.position.set(side * (width / 2 - .035), h / 2, wallZ + .05 + (depth - .05) / 2); run.receiveShadow = true; baseboard.add(run);
    }
    if (model === 'moulded') {
      // Moulure en saillie sous la tablette : petit bandeau qui accroche la lumière.
      const cap = new THREE.Mesh(new THREE.BoxGeometry(width, .035, .11), material);
      cap.position.set(0, h + .0175, wallZ + .09); cap.castShadow = cap.receiveShadow = true; baseboard.add(cap);
      for (const side of [-1, 1]) {
        const sideCap = new THREE.Mesh(new THREE.BoxGeometry(.11, .035, depth - .05), material);
        sideCap.position.set(side * (width / 2 - .055), h + .0175, wallZ + .05 + (depth - .05) / 2); sideCap.castShadow = sideCap.receiveShadow = true; baseboard.add(sideCap);
      }
    }
    scene.add(baseboard);
    return true;
  };
  setBaseboard('simple');
  // Occlusion des angles rentrants (pied des murs) : sans GTAO, le parquet et les murs se
  // rejoignent sans ombre et la pièce paraît une maquette. Dégradés plaqués au sol le long des
  // murs et sur le bas des murs latéraux.
  const corner = (w, d, x, z, rotationY, opacity = .65) => {
    const m = contactShadow(w, d, { kind: 'edge', opacity });
    m.position.set(x, .002, z); m.rotation.y = rotationY; scene.add(m);
    return m;
  };
  corner(width, .55, 0, wallZ + .12 + .55 / 2, 0);
  for (const side of [-1, 1]) corner(depth, .55, side * (width / 2 - .55 / 2), wallZ + depth / 2, -side * Math.PI / 2);
  for (const side of [-1, 1]) {
    const wallShade = contactShadow(depth, .8, { kind: 'edge', opacity: .45 });
    // Plaqué contre le mur latéral, plus sombre au ras du sol.
    wallShade.rotation.set(-Math.PI / 2, side * Math.PI / 2, 0, 'YXZ');
    wallShade.position.set(side * (width / 2 - .004), .4, wallZ + depth / 2);
    scene.add(wallShade);
  }
  let view = null;
  if (windowSpec) {
    const { x, y, w, h } = windowSpec;
    // Mur percé : quatre panneaux autour de l'ouverture.
    wall.visible = false;
    const piece = (name, pw, ph, px, py) => {
      if (pw <= 0 || ph <= 0) return;
      const geometry = new THREE.PlaneGeometry(pw, ph);
      const uv = geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (px - pw/2 + uv.getX(i)*pw + width/2) / width, (py - ph/2 + uv.getY(i)*ph) / height);
      const m = new THREE.Mesh(geometry, plaster);
      m.position.set(px, py, wallZ); m.receiveShadow = true; m.castShadow = true; m.name = name; scene.add(m);
    };
    const left = x - w/2, right = x + w/2, bottom = y - h/2, top = y + h/2;
    piece('wall-back-left', left + width/2, height, (-width/2 + left)/2, height/2);
    piece('wall-back-right', width/2 - right, height, (right + width/2)/2, height/2);
    piece('wall-below-window', w, bottom, x, bottom/2);
    piece('wall-above-window', w, height - top, x, (top + height)/2);
    // Embrasure (épaisseur du mur).
    const reveal = new THREE.MeshStandardMaterial({ color: 0xd8cfbf, roughness: .8 });
    const jamb = (name, jw, jh, jd, jx, jy) => { const m = new THREE.Mesh(new THREE.BoxGeometry(jw, jh, jd), reveal); m.position.set(jx, jy, wallZ - jd/2); m.receiveShadow = m.castShadow = true; m.name = name; scene.add(m); };
    jamb('window-reveal-left', .04, h, .3, left - .02, y); jamb('window-reveal-right', .04, h, .3, right + .02, y);
    jamb('window-reveal-top', w + .08, .04, .3, x, top + .02); jamb('window-reveal-bottom', w + .08, .04, .3, x, bottom - .02);
    view = createWindowView(scene, textures, { wallZ: wallZ - .3, x, quality, time: lifeTime });
    const frame = new THREE.MeshStandardMaterial({ color: 0xeae4d8, roughness: .45 });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .02, metalness: 0, transparent: true, opacity: .05, envMapIntensity: .3, depthWrite: false }));
    glass.position.set(x, y, wallZ - .15); glass.userData.noAO = true; glass.name = 'window-glass'; scene.add(glass);
    reflections?.addPane(glass, w, h);
    // Neige tassée contre le bas de la vitre, côté extérieur, plus haute dans les angles.
    const drift = createSillSnow(w - .02, .13, .2, x);
    drift.position.set(x, bottom - .02, wallZ - .235); scene.add(drift);
    const bar = (name, bw, bh, px, py, pz = wallZ - .12) => { const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, .08), frame); m.position.set(px, py, pz); m.castShadow = true; m.name = name; scene.add(m); };
    bar('window-frame-top', w, .09, x, top - .045); bar('window-frame-bottom', w, .12, x, bottom + .06);
    bar('window-frame-left', .09, h, left + .045, y); bar('window-frame-right', .09, h, right - .045, y);
    bar('window-mullion', .05, h, x, y); bar('window-transom', w, .05, x, y + h * .12);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + .35, .06, .2), frame);
    // Tablette en retrait du rideau (qui tombe à 20 cm du mur) : elle le traversait.
    sill.position.set(x, bottom - .03, wallZ + .02); sill.castShadow = sill.receiveShadow = true; sill.name = 'window-sill'; scene.add(sill);
    // Clic : les deux vantaux s'ouvrent vers la pièce.
    const part = name => scene.getObjectByName(name);
    addCasements(scene, { parts: [glass, part('window-mullion'), part('window-transom')], leaves: [{ from: left + .09, to: x, hinge: 'left' }, { from: x, to: right - .09, hinge: 'right' }],
      bottom: bottom + .12, top: top - .09, z: wallZ - .12, transom: y + h * .12, frame, glass: glass.material, reflections });
    if (dressing) dressWindow(scene, textures, { x, w, top, bottom, wallZ, frame, lifeTime });
  }
  // Revêtements choisis (floorModel / wallModel) : les textures sont échangées sur les matériaux
  // existants (les ombrages ajoutés ensuite par les scènes, comme roomShading, restent en place).
  const original = material => ({ map: material.map, normalMap: material.normalMap, roughnessMap: material.roughnessMap,
    bumpMap: material.bumpMap, color: material.color.clone(), roughness: material.roughness, normalScale: material.normalScale.clone() });
  const surfaces = { floor: { material: floor.material, base: original(floor.material), id: 'classic', key: '', size: [width, depth], tile: 2.4 },
    wall: { material: plaster, base: original(plaster), id: 'classic', key: '', size: [width, height], tile: 2.2 } };
  const applySurface = (surface, id, params = {}) => {
    const tint = params.tint || '#ffffff', scale = params.scale || 1, gloss = params.gloss ?? 1;
    const key = `${id}|${tint}|${scale}|${gloss}|${params.wear ?? 0}|${params.mortarTint ?? ''}|${params.accentTint ?? ''}`;
    if (key === surface.key) return false;
    surface.key = key; surface.id = id;
    const m = surface.material, base = surface.base;
    if (id === 'classic' || !id) {
      Object.assign(m, { map: base.map, normalMap: base.normalMap, roughnessMap: base.roughnessMap, bumpMap: base.bumpMap, roughness: base.roughness });
      m.color.copy(base.color); m.normalScale.copy(base.normalScale);
    } else {
      const tile = (SURFACE_TILE[id] ?? surface.tile) * scale;
      const set = textures.pbr(id, surfaceOptions(id, params), [surface.size[0] / tile, surface.size[1] / tile]);
      Object.assign(m, { map: set.map, normalMap: set.normalMap, roughnessMap: set.roughnessMap, bumpMap: null, roughness: 1 });
      m.color.set(0xffffff); m.normalScale.setScalar(1);
    }
    if (tint !== '#ffffff') m.color.multiply(new THREE.Color(tint));
    m.roughness = Math.min(1, m.roughness * Math.max(.25, 1.5 - .5 * gloss));
    setWear(m, params.wear);
    m.needsUpdate = true;
    return true;
  };
  const setSurfaces = ({ floor: floorId, wall: wallId, floorParams, wallParams } = {}) => {
    const changed = applySurface(surfaces.floor, floorId, floorParams) | applySurface(surfaces.wall, wallId, wallParams);
    if (changed) setSurfaces.onChange?.(surfaces.floor.id, surfaces.wall.id);
    return !!changed;
  };
  return { floor, wall, plaster, view, setSurfaces, setBaseboard, surfaces };
}

// Lampadaire : pied en laiton, abat-jour en tissu éclairé de l'intérieur. La lumière de la
// pièce vient de la lampe ponctuelle placée dans l'abat-jour (voir createChristmasTreeScene).
function createFloorLamp() {
  const lamp = new THREE.Group(); lamp.name = 'floor-lamp';
  const brass = new THREE.MeshStandardMaterial({ color: 0xb08a4e, metalness: .85, roughness: .32 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(.17, .2, .035, 40), brass);
  base.position.y = .018; base.name = 'floor-lamp-base';
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.014, .016, 1.5, 16), brass);
  pole.position.y = .78; pole.name = 'floor-lamp-pole';
  // Abat-jour en lin : diffusant, lumineux de l'intérieur (émission chaude), ouvert en haut et en bas.
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(.2, .28, .34, 48, 1, true), new THREE.MeshStandardMaterial({
    color: 0xeadcc2, emissive: 0xffb466, emissiveIntensity: 1.6, roughness: .95, side: THREE.DoubleSide
  }));
  shade.position.y = 1.56; shade.userData.noAO = true; shade.name = 'floor-lamp-shade';
  // Galons cousus en haut et en bas de l'abat-jour : ils cachent l'armature et finissent le tissu.
  const trim = new THREE.MeshStandardMaterial({ color: 0xd2bd94, roughness: .95, emissive: 0xc08a4c, emissiveIntensity: .3, side: THREE.DoubleSide });
  for (const [r, y] of [[.2022, 1.7245], [.2795, 1.3955]]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r - .0014, r + .0014, .012, 48, 1, true), trim);
    band.position.y = y; band.name = 'floor-lamp-trim'; band.userData.noAO = true; lamp.add(band);
  }
  lamp.add(base, pole, shade);
  lamp.traverse(mesh => { if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = mesh !== shade && mesh.name !== 'floor-lamp-trim'; });
  lamp.add(contactShadow(.4, .4, { kind: 'round', opacity: .7 }));
  return lamp;
}

// Réglage « Lumière de la pièce » (roomLight, roomLightTint) : voir fireplace-scene.js.
const ROOM_WARM = new THREE.Color(0xffb36b), ROOM_COOL = new THREE.Color(0xbcd4ff);
function applyRoomLight(lamps, s) {
  const level = s.roomLight ?? 1, tint = s.roomLightTint ?? 0;
  const goal = tint >= 0 ? ROOM_WARM : ROOM_COOL, mix = Math.abs(tint) * .6;
  for (const lamp of lamps) {
    lamp.color.copy(lamp.base).lerp(goal, mix);
    if (lamp.light) lamp.light.intensity = lamp.intensity * level; else lamp.color.multiplyScalar(level);
  }
}

// Tableau : paysage d'hiver peint (ciel crépusculaire, montagnes, sapins), cadre doré.
function paintingTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 768; canvas.height = 544;
  const ctx = canvas.getContext('2d');
  const sky = ctx.createLinearGradient(0, 0, 0, 340);
  sky.addColorStop(0, '#2f3d57'); sky.addColorStop(.6, '#8d7c86'); sky.addColorStop(1, '#d9a978');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, 768, 544);
  let state = 17;
  const rand = () => ((state = (state * 9301 + 49297) % 233280) / 233280);
  const ridge = (base, amplitude, color, roughness) => {
    ctx.beginPath(); ctx.moveTo(0, 544);
    for (let x = 0; x <= 768; x += 8) ctx.lineTo(x, base - amplitude * (Math.sin(x * .011 + base) * .6 + Math.sin(x * .031) * .3 + rand() * roughness));
    ctx.lineTo(768, 544); ctx.closePath(); ctx.fillStyle = color; ctx.fill();
  };
  ridge(300, 90, '#6f7891', .3); ridge(350, 55, '#4c566d', .25);
  // Champ de neige et sapins en silhouettes.
  const snow = ctx.createLinearGradient(0, 360, 0, 544);
  snow.addColorStop(0, '#c9cdd6'); snow.addColorStop(1, '#8d93a6');
  ctx.fillStyle = snow; ctx.fillRect(0, 380, 768, 164);
  for (let i = 0; i < 26; i++) {
    const x = rand() * 768, y = 380 + rand() * 60, h = 50 + rand() * 90, w = h * .38;
    ctx.fillStyle = `rgba(${28 + rand() * 12}, ${42 + rand() * 12}, ${38 + rand() * 10}, .95)`;
    ctx.beginPath(); ctx.moveTo(x, y - h);
    for (let k = 1; k <= 5; k++) { const t = k / 5; ctx.lineTo(x + w * t * .5, y - h + h * t); ctx.lineTo(x + w * t * .3, y - h + h * t); }
    for (let k = 5; k >= 1; k--) { const t = k / 5; ctx.lineTo(x - w * t * .3, y - h + h * t); ctx.lineTo(x - w * t * .5, y - h + h * t); }
    ctx.closePath(); ctx.fill();
  }
  // Touches de pinceau : grain de toile et coups de brosse légers.
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = `rgba(${rand() > .5 ? '255,245,230' : '20,18,24'}, ${.03 + rand() * .04})`;
    ctx.fillRect(rand() * 768, rand() * 544, 6 + rand() * 18, 1.5 + rand() * 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function createPainting(width = 1.15, height = .82) {
  const painting = new THREE.Group(); painting.name = 'wall-painting';
  const canvasMaterial = new THREE.MeshStandardMaterial({ map: paintingTexture(), roughness: .72 });
  const canvas = new THREE.Mesh(new THREE.PlaneGeometry(width, height), canvasMaterial);
  canvas.position.z = .022; canvas.name = 'painting-canvas';
  // Cadre doré en relief : baguette bombée (arêtes arrondies), filet intérieur plus saillant et
  // marie-louise en retrait ; la toile est en fond de feuillure.
  const gilt = new THREE.MeshStandardMaterial({ color: 0x9c7a3c, metalness: .8, roughness: .38 });
  const darkGilt = new THREE.MeshStandardMaterial({ color: 0x6e5428, metalness: .75, roughness: .5 });
  const linen = new THREE.MeshStandardMaterial({ color: 0xd9cdb4, roughness: .95 });
  const ring = (inner, band, depth, z, material, radius) => {
    const W = width + inner * 2, H = height + inner * 2;
    for (const [w, h, x, y] of [[W + band * 2, band, 0, (H + band) / 2], [W + band * 2, band, 0, -(H + band) / 2],
      [band, H, (W + band) / 2, 0], [band, H, -(W + band) / 2, 0]]) {
      const bar = new THREE.Mesh(new RoundedBoxGeometry(w, h, depth, 2, Math.min(radius, band / 2.2, depth / 2.2)), material);
      bar.position.set(x, y, z); painting.add(bar);
    }
  };
  ring(0, .05, .022, .014, linen, .004);          // marie-louise
  ring(.05, .018, .05, .03, darkGilt, .008);      // filet intérieur
  ring(.068, .07, .065, .0325, gilt, .022);       // baguette
  painting.add(canvas);
  painting.traverse(mesh => { if (mesh.isMesh) mesh.castShadow = mesh.receiveShadow = true; });
  // Verre de protection : presque invisible, il ne se lit que par un reflet doux.
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(width + .1, height + .1), new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: .06, metalness: 0, transparent: true, opacity: .1, envMapIntensity: 1.4, clearcoat: 1, clearcoatRoughness: .05, depthWrite: false
  }));
  glass.position.z = .05; glass.userData.noAO = true; glass.renderOrder = 2; glass.name = 'painting-glass'; painting.add(glass);
  // Ombre du cadre sur le mur (décollé de quelques millimètres en bas, accroché en haut).
  const shade = contactShadow(width + .3, height + .3, { opacity: .5, spread: 1.25 });
  shade.rotation.x = Math.PI / 2; shade.position.set(0, -.03, .002); painting.add(shade);
  return painting;
}

export function createChristmasTreeScene(scene, initialQuality, { textures, settings } = {}) {
  scene.background = new THREE.Color(0x0c0a08);
  const hemisphere = new THREE.HemisphereLight(0xffe2c0, 0x2a1a10, .25);
  hemisphere.name = 'ambient-light';
  scene.add(hemisphere);
  // Lumière principale : lampe chaude hors champ, ombres douces.
  const keyLight = new THREE.SpotLight(0xffd2a0, 60, 20, .8, .9, 2);
  keyLight.name = 'key-light';
  keyLight.position.set(-4, 6.5, 6);
  keyLight.target.position.set(0, 1.5, 0);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.bias = -.0005; keyLight.shadow.normalBias = .02;
  scene.add(keyLight, keyLight.target);
  // Clair de lune entrant par la fenêtre.
  const moon = new THREE.DirectionalLight(0x9db4dc, .5);
  moon.name = 'moonlight';
  moon.position.set(-8, 8, -12);
  scene.add(moon);
  // Lampadaire près du mur : flaque de lumière chaude sur le papier peint, contre-jour doux.
  const floorLamp = createFloorLamp();
  floorLamp.position.set(4.3, 0, -4.35); scene.add(floorLamp);
  const lamp = new THREE.PointLight(0xffb070, 9, 12, 2);
  lamp.name = 'floor-lamp-light';
  lamp.position.set(4.3, 1.58, -4.3);
  // Ombres : la lampe ne traverse plus le sapin, les cadeaux ni les meubles (2 lumières à ombre dans cette scène).
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(512, 512); lamp.shadow.bias = -.0015; lamp.shadow.normalBias = .02; lamp.shadow.radius = 4;
  lamp.shadow.camera.near = .1;
  scene.add(lamp);
  // Lampes d'ambiance de la pièce (pas la lueur des guirlandes) : intensité et couleur d'origine.
  const roomLamps = [hemisphere, keyLight, moon, lamp].map(light => ({ light, intensity: light.intensity, color: light.color, base: light.color.clone() }));
  const lampShade = floorLamp.getObjectByName('floor-lamp-shade').material;
  roomLamps.push({ light: null, color: lampShade.emissive, base: lampShade.emissive.clone() });

  // Vie : horloge (temps du moteur quand il anime le sapin, sinon temps réel) et reflets de la
  // pièce dans la vitre (carte cubique capturée de loin en loin, voir life-glass.js).
  const clock = createLifeClock();
  const reflections = createGlassReflections(scene, { box: { min: [-12, 0, -5.4], max: [12, 7, 11] }, probe: [0, 1.8, 2.5],
    enabled: initialQuality !== 'low', closure: [
      { size: [24, 7], position: [0, 3.5, 11], rotation: [0, Math.PI, 0], color: 0x9c8466 },
      { size: [24, 16], position: [0, 7, 3], rotation: [Math.PI / 2, 0, 0], color: 0xb0a490 },
      { lamp: [-8.7, 3.45, 10.9] }] });
  const room = buildRoom(scene, textures, { window: { x: -3.6, y: 3.3, w: 2.2, h: 2.6 }, quality: initialQuality, wallpaper: true, dressing: true,
    lifeTime: clock.time, reflections });
  onSceneRender(scene, room.floor, renderer => { clock.tick(); reflections.update(renderer, clock.time.value); });
  if (initialQuality !== 'low') scene.add(createAirDust(clock.time, [-5, .15, -4.2], [5, 3.8, 4]));
  const painting = createPainting();
  painting.position.set(2.75, 3.05, -5); scene.add(painting);
  const rug = createRug(textures, 4.6, 3.2);
  scene.add(rug);

  const decorated = createDecoratedTree({
    textures, quality: treeDetail(settings, initialQuality), height: 3.6, modelName: settings?.treeModel,
    palette: settings?.ornamentPalette, lightColor: settings?.lightColor
  });
  decorated.root.position.y = .025;
  scene.add(decorated.root);
  // Pied du sapin : ombre de contact du cache-pot et pénombre large sous la ramure basse.
  const treeShade = new THREE.Group(); treeShade.name = 'tree-contact';
  const potShadow = contactShadow(.75, .75, { kind: 'round', opacity: .85 });
  const canopyShadow = contactShadow(1.9, 1.9, { kind: 'round', opacity: .45 });
  treeShade.add(potShadow, canopyShadow); treeShade.position.y = .034;
  scene.add(treeShade);
  // Lueur de la guirlande sur le mur : l'une des deux lampes de lueur du sapin passe derrière
  // la ramure, côté mur (les ampoules du dos du sapin éclairent le papier peint).
  const glows = [];
  decorated.lights.traverse(object => { if (object.isPointLight) glows.push(object); });
  const rearGlow = glows[1];
  if (rearGlow) { rearGlow.position.set(.2, 3.6 * .5, -3.6 * .3); rearGlow.distance = 9; }

  const gifts = createGifts(textures, [
    [-1.15, 1.05, .5, .34, .5, -.3, 0], [-.35, 1.35, .38, .46, .38, .2, 1],
    [.55, 1.15, .62, .3, .45, .4, 2], [1.3, .55, .34, .28, .34, -.5, 3], [-1.5, .2, .3, .22, .3, .9, 1]
  ]);
  // Paquets posés sur le tapis : ils enfoncent à peine la laine (sinon leur base et leur ombre de
  // contact disparaissent dans l'épaisseur du tapis).
  gifts.position.y = .02; gifts.name = 'gifts';
  scene.add(gifts);

  return {
    keyLight, gifts, decorated, view: room.view,
    applyDecor(s) {
      applyRoomLight(roomLamps, s);
      // Réglage « lamps » : le lampadaire s'éteint (lumière et luminaire) ; les guirlandes suivent « lights ».
      floorLamp.visible = lamp.visible = s.lamps !== false;
      gifts.setModel(s.giftModel, decorParams(s, 'giftModel'));
      selectVariant(rug, decorBase('rugModel', s.rugModel));
      rug.setParams(decorParams(s, 'rugModel'));
      room.setSurfaces({ floor: decorBase('floorModel', s.floorModel), wall: decorBase('wallModel', s.wallModel), floorParams: decorParams(s, 'floorModel'), wallParams: decorParams(s, 'wallModel') });
      room.setBaseboard(decorBase('baseboardModel', s.baseboardModel), decorParams(s, 'baseboardModel'));
    },
    dispose() { room.view?.dispose(); reflections.dispose(); },
    get branchCount() { return decorated.branchCount; },
    get branchMatrixBytes() { return decorated.branchMatrixBytes; },
    animate(time, mode, strength) {
      clock.sync(time);
      decorated.animate(time, mode, strength);
      // Le mur est à près de 4 m : la lueur arrière doit porter plus loin que celle du devant.
      // (animate ne recalcule l'intensité que si la guirlande est visible : pas d'emballement.)
      if (rearGlow && decorated.root.visible && decorated.lights.visible) rearGlow.intensity *= 4;
    }
  };
}
