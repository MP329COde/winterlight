import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createSky } from './sky.js';
import { enhanceMaterial, glintUniforms } from './materials.js';
import { createConiferForest } from './conifer.js';
import { fbm } from './textures.js';
import { addFiberDetail, contactShadow, createRug, tintColor, tintMaterial } from './textile-decor.js';
import { decorBase, decorParams, selectVariant } from './decor-models.js';
import { createHaze, moonlitHaze } from './window-view.js';
import { createSillSnow } from './life-outdoor.js';

const LOG = .34; // diamètre des rondins

// Bois de bout des rondins : cernes concentriques irréguliers, fentes de retrait rayonnantes,
// aubier plus clair et écorce sombre au pourtour. Canvas mis en cache (null sous Node).
let endGrain = null;
function endGrainTexture() {
  if (endGrain || typeof document === 'undefined') return endGrain;
  const size = 256, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d'), c = size / 2;
  let state = 7;
  const rand = () => (state = (state * 16807) % 2147483647) / 2147483647;
  ctx.fillStyle = '#3a2716'; ctx.fillRect(0, 0, size, size);
  const g = ctx.createRadialGradient(c * 1.04, c * .97, 0, c, c, c * .94);
  g.addColorStop(0, '#8a6440'); g.addColorStop(.75, '#b48a5e'); g.addColorStop(.93, '#c9a77c'); g.addColorStop(1, '#4a321e');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(c, c, c * .94, 0, Math.PI * 2); ctx.fill();
  for (let r = 3; r < c * .9; r += 2 + rand() * 4) {
    ctx.strokeStyle = `rgba(60,36,18,${.18 + rand() * .25})`; ctx.lineWidth = .6 + rand() * 1.2;
    ctx.beginPath();
    for (let a = 0; a <= 64; a++) {
      const t = a / 64 * Math.PI * 2, rr = r * (1 + .04 * Math.sin(t * 3 + r * .1));
      const x = c * 1.04 - r * .04 + Math.cos(t) * rr, y = c * .97 + r * .03 + Math.sin(t) * rr;
      a ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(25,14,6,.75)';
  for (let k = 0; k < 4; k++) {
    const a = rand() * Math.PI * 2, r0 = c * (.1 + rand() * .3);
    ctx.lineWidth = 1 + rand() * 1.5;
    ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    ctx.lineTo(c + Math.cos(a + .05) * c * .92, c + Math.sin(a + .05) * c * .92); ctx.stroke();
  }
  endGrain = new THREE.CanvasTexture(canvas);
  endGrain.colorSpace = THREE.SRGBColorSpace;
  return endGrain;
}

// UV des rondins instanciés : u (axe) multiplié par la longueur de l'instance (échelle du fil
// constante) et décalage pseudo-aléatoire propre à chaque rondin. Chaîné au détail de surface.
function logLengthUv(material) {
  const previous = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const previousKey = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey.call(material) : '';
  material.onBeforeCompile = (shader, renderer) => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_INSTANCING
      {
        float wlLen = length(instanceMatrix[0].xyz);
        vec2 wlOff = fract(sin(vec2(dot(instanceMatrix[3].xyz, vec3(12.9898, 78.233, 37.719)),
          dot(instanceMatrix[3].xyz, vec3(39.346, 11.135, 83.155)))) * 43758.5453);
        #ifdef USE_MAP
          vMapUv = vec2(vMapUv.x * wlLen, vMapUv.y) + wlOff;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv = vec2(vNormalMapUv.x * wlLen, vNormalMapUv.y) + wlOff;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv = vec2(vRoughnessMapUv.x * wlLen, vRoughnessMapUv.y) + wlOff;
        #endif
      }
      #endif`);
    previous?.call(material, shader, renderer);
  };
  material.customProgramCacheKey = () => `${previousKey}|wl-log-uv`;
}



// Givre et buée des carreaux : texture d'un vitrage entier (3 × 2 carreaux, petit-bois horizontal
// à 65 % de la hauteur), alpha faible au centre, givre en éventail dans les coins bas et le long
// de la traverse basse. null sous Node.
let frost = null;
function frostTexture() {
  if (frost || typeof document === 'undefined') return frost;
  const W = 1024, H = 768, canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fillRect(0, 0, W, H);
  let state = 5;
  const rand = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const split = 1 - .654; // traverse (y canvas depuis le haut)
  const cells = [];
  for (let c = 0; c < 3; c++) for (const [y0, y1] of [[0, split], [split, 1]]) cells.push([c / 3 * W, (c + 1) / 3 * W, y0 * H, y1 * H]);
  for (const [x0, x1, y0, y1] of cells) {
    // Buée : voile plus dense vers le bas du carreau.
    const g = ctx.createLinearGradient(0, y1, 0, y1 - (y1 - y0) * .35);
    g.addColorStop(0, 'rgba(220,230,245,.14)'); g.addColorStop(1, 'rgba(220,230,245,0)');
    ctx.fillStyle = g; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    // Givre : cristaux en éventail depuis les deux coins bas.
    for (const [cx, dir] of [[x0, 1], [x1, -1]]) {
      const r = (y1 - y0) * (.16 + rand() * .1);
      const rg = ctx.createRadialGradient(cx, y1, 0, cx, y1, r);
      rg.addColorStop(0, 'rgba(245,250,255,.5)'); rg.addColorStop(.6, 'rgba(240,247,255,.16)'); rg.addColorStop(1, 'rgba(240,247,255,0)');
      ctx.fillStyle = rg; ctx.fillRect(cx - r, y1 - r, r * 2, r);
      ctx.lineCap = 'round';
      for (let k = 0; k < 140; k++) {
        const a = -rand() * Math.PI / 2, len = r * (.2 + rand() * .8), sx = cx, sy = y1;
        const ex = sx + dir * Math.cos(a) * len, ey = sy + Math.sin(a) * len;
        ctx.strokeStyle = `rgba(250,252,255,${.08 + rand() * .2})`; ctx.lineWidth = .5 + rand();
        ctx.beginPath(); ctx.moveTo(sx + dir * rand() * 4, sy); ctx.lineTo(ex, ey);
        // Ramifications.
        for (let b = 0; b < 3; b++) {
          const t = rand(), bx = sx + (ex - sx) * t, by = sy + (ey - sy) * t, ba = a + (rand() - .5) * 1.4, bl = len * .25 * rand();
          ctx.moveTo(bx, by); ctx.lineTo(bx + dir * Math.cos(ba) * bl, by + Math.sin(ba) * bl);
        }
        ctx.stroke();
      }
    }
  }
  frost = new THREE.CanvasTexture(canvas);
  frost.colorSpace = THREE.SRGBColorSpace;
  return frost;
}

// Fresnel du verre : l'opacité (et donc le reflet de l'intérieur) monte en incidence rasante.
function glassFresnel(material) {
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      {
        // Givre : teinte propre, neutre et froide, à peine lumineuse ; il ne prend ni la lumière
        // chaude de la pièce ni le reflet spéculaire (sinon taches orangées et halo du bloom).
        float wlFrost = saturate((diffuseColor.a - .07) / .45);
        outgoingLight = mix(outgoingLight, vec3(.035, .042, .055), wlFrost);
        float wlF = pow(1. - saturate(abs(dot(normalize(normal), normalize(vViewPosition)))), 4.);
        diffuseColor.a = saturate(diffuseColor.a + wlF * .2 * (1. - wlFrost) + .02);
      }
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'wl-night-glass';
}

// Plancher du chalet : teinte et valeur propres à chaque rang de lames, joints creusés (la
// rugosité de la texture y est maximale), et usure dans le passage (de l'entrée vers le foyer
// et devant le canapé) : bois éclairci, désaturé et mat, vernis encore satiné sur les bords.
function cabinFloorShading(material) {
  const previous = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const previousKey = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey.call(material) : '';
  material.onBeforeCompile = (shader, renderer) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 wlFloorPos;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        wlFloorPos = (modelMatrix * vec4(transformed, 1.)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 wlFloorPos;
        float wlFHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float wlFNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(wlFHash(i), wlFHash(i + vec2(1, 0)), f.x), mix(wlFHash(i + vec2(0, 1)), wlFHash(i + vec2(1, 1)), f.x), f.y); }
        float wlWear() {
          vec2 p = wlFloorPos.xz;
          // Passage : bande sinueuse de l'avant de la pièce vers le foyer, et aire devant le canapé.
          float path = exp(-pow((p.x - .4 - .5 * sin(p.y * .5)) / 1.1, 2.)) * smoothstep(-2.2, .5, p.y);
          float sofa = exp(-pow(length((p - vec2(-3.1, 2.)) / vec2(1.4, .9)), 2.));
          float hearth = exp(-pow(length((p - vec2(0., -1.3)) / vec2(1.8, .6)), 2.));
          return saturate(max(max(path * .85, sofa), hearth * .8)) * (.6 + .4 * wlFNoise(p * 3.));
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        #ifdef USE_MAP
        {
          float row = floor(vMapUv.y * 8.), tile = floor(vMapUv.x * 2. + wlFHash(vec2(row, 3.)));
          float h = wlFHash(vec2(row, tile)), g = wlFHash(vec2(tile * 1.7, row + 9.));
          diffuseColor.rgb *= mix(vec3(.78, .8, .86), vec3(1.2, 1.08, .94), h) * (.9 + .2 * g);
          float wear = wlWear();
          vec3 worn = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.3, .55, .15))), .35) * 1.25;
          diffuseColor.rgb = mix(diffuseColor.rgb, worn, wear * .55);
        }
        #endif`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = saturate(mix(roughnessFactor * .82, 1., wlWear() * .6));`);
    previous?.call(material, shader, renderer);
  };
  material.customProgramCacheKey = () => `${previousKey}|wl-cabin-floor`;
  material.needsUpdate = true;
}

// Plaid drapé : nappe à plat sur l'assise (z < 0,3) puis retombant devant le coussin, avec des plis
// qui s'ouvrent vers le bas et un ourlet légèrement ondulé. Repère : dessus de l'assise en y = 0.
function drapeGeometry(width = .7, length = 1.05) {
  const geometry = new THREE.PlaneGeometry(width, length, 28, 42);
  const p = geometry.attributes.position, edge = .42, radius = .06;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), s = length / 2 - p.getY(i) - .1; // abscisse le long du plaid (depuis le dossier)
    let y, z;
    if (s < edge) { y = 0; z = s; }
    else if (s < edge + radius * Math.PI / 2) { const a = (s - edge) / radius; y = -radius * (1 - Math.cos(a)); z = edge + radius * Math.sin(a); }
    else { y = -radius - (s - edge - radius * Math.PI / 2); z = edge + radius + .02 * (s - edge); }
    const fall = Math.max(0, -y) / .5;
    const fold = .022 * Math.sin(x * 26 + 1.3) * fall + .012 * Math.sin(x * 47) * fall + .004 * Math.sin(x * 15 + s * 9);
    y += .004 * Math.sin(x * 11 + s * 7) * (1 - fall);
    p.setXYZ(i, x * (1 + .12 * fall), y, z + fold);
  }
  geometry.computeVertexNormals();
  return geometry;
}

// Chalet en rondins : le mur du fond garde deux grandes baies pour que la neige reste dehors.
export function createCabinEnvironment(scene, { floor, textures, quality = 'medium', reflections = null }) {
  // Rondins : le fil du bois court le long du rondin (UV permutées : u = axe), à l'échelle réelle
  // quelle que soit la longueur de l'instance (u multiplié par la longueur dans le shader), avec un
  // décalage propre à chaque rondin. Couleurs de sommets : les flancs haut et bas, tournés vers les
  // rondins voisins, sont dans la pénombre du joint ; la face vue reste claire (volume cylindrique).
  const logSet = textures.pbr('planks', { tone: [.55, .36, .21], planks: 1, seed: 12 }, [.45, 1]);
  const logMaterial = new THREE.MeshStandardMaterial({ ...logSet, roughness: .8, vertexColors: true });
  logLengthUv(logMaterial);
  const logGeometry = new THREE.CylinderGeometry(.5, .5, 1, 28, 1);
  logGeometry.rotateZ(Math.PI/2);
  {
    const uv = logGeometry.attributes.uv, n = logGeometry.attributes.normal, colors = [];
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getY(i), uv.getX(i));
      const ny = Math.abs(n.getY(i)), side = Math.abs(n.getX(i)) > .5;
      const shade = side ? 1 : .42 + .58 * (1 - Math.pow(ny, 3));
      colors.push(shade, shade * .97, shade * .94);
    }
    logGeometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  const logs = [];
  const addLog = (x0, x1, y, z, alongZ = false) => logs.push({ x0, x1, y, z, alongZ });
  // Angles à mi-bois : les rangs alternent, les bouts des rondins dépassent d'un mur ou de l'autre
  // (avec leur bois de bout cerné) au lieu de s'arrêter tous dans le même plan.
  let row = 0;
  for (let y = LOG/2; y < 7; y += LOG * .92, row++) {
    const inWindow = y > 1.65 && y < 5.7, odd = row % 2 ? .18 : 0;
    if (inWindow) { addLog(-7.6 - odd, -6.95, y, -4); addLog(-1.4, 1.4, y, -4); addLog(6.95, 7.6 + odd, y, -4); }
    else addLog(-7.7 - odd, 7.7 + odd, y, -4);
    addLog(-4.3 - (.18 - odd), 8.2, y, -7.5, true); addLog(-4.3 - (.18 - odd), 8.2, y, 7.5, true);
  }
  const endMaterial = new THREE.MeshStandardMaterial({ map: endGrainTexture(), color: 0xb08a62, roughness: .9 });
  const instanced = new THREE.InstancedMesh(logGeometry, [logMaterial, endMaterial, endMaterial], logs.length);
  const t = new THREE.Object3D();
  // Chaque rondin est un arbre différent : teinte (aubier plus clair, bois plus grisé par le
  // temps) et diamètre légèrement inégal.
  const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const logTint = new THREE.Color();
  logs.forEach(({ x0, x1, y, z, alongZ }, i) => {
    const length = x1 - x0, center = (x0 + x1) / 2;
    const wobble = 1 + .06 * Math.sin(i * 12.9) + .04 * (hash(i + 3) - .5);
    if (alongZ) { t.position.set(z, y, center); t.rotation.set(0, Math.PI/2, 0); }
    else { t.position.set(center, y, z); t.rotation.set(0, 0, 0); }
    t.scale.set(length, LOG * wobble, LOG * wobble);
    t.updateMatrix(); instanced.setMatrixAt(i, t.matrix);
    const tone = .7 + .5 * hash(i + 7), grey = hash(i + 11) * .3;
    logTint.setRGB(tone * (1 - grey * .2), tone * (1 - grey * .05), tone * (1 + grey * .25));
    instanced.setColorAt(i, logTint);
  });
  // Calfeutrage : bande de mortier clair (chaux et filasse) dans le joint entre deux rangs ; un
  // ruban plat par rondin, en retrait, que la rondeur des rondins ne laisse voir que sur 2 à 3 cm.
  const chinkSet = textures.pbr('plaster', { tone: [.66, .61, .53] }, [6, .2]);
  const chinkMaterial = new THREE.MeshStandardMaterial({ ...chinkSet, roughness: .95 });
  const chinkGeometry = new THREE.BoxGeometry(1, 1, 1);
  const chinkRows = logs.filter(({ y }) => y + LOG * .92 < 7);
  const chinks = new THREE.InstancedMesh(chinkGeometry, chinkMaterial, chinkRows.length);
  chinkRows.forEach(({ x0, x1, y, z, alongZ }, i) => {
    const length = x1 - x0 - .02, center = (x0 + x1) / 2, cy = y + LOG * .46;
    if (alongZ) { t.position.set(z, cy, center); t.rotation.set(0, Math.PI/2, 0); }
    else { t.position.set(center, cy, z); t.rotation.set(0, 0, 0); }
    t.scale.set(length, LOG * .42, LOG * .68);
    t.updateMatrix(); chinks.setMatrixAt(i, t.matrix);
  });
  chinks.receiveShadow = true;
  // Enfant des rondins (repère identique) : masqué avec eux dans les scènes de référence.
  instanced.add(chinks);
  instanced.castShadow = instanced.receiveShadow = true;
  instanced.name = 'log-walls'; chinks.name = 'log-chinking';
  scene.add(instanced);

  // Plafond et poutres.
  const ceilingSet = textures.pbr('planks', { tone: [.42, .28, .17], planks: 8, seed: 14 }, [15.4/2.4, 12.4/1.6]);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(15.4, 12.4), new THREE.MeshStandardMaterial({ ...ceilingSet, roughness: .9, side: THREE.DoubleSide }));
  ceiling.rotation.x = Math.PI/2; ceiling.position.set(0, 7, 2); ceiling.name = 'ceiling'; scene.add(ceiling);
  const beamMaterial = new THREE.MeshStandardMaterial({ ...textures.pbr('planks', { tone: [.3, .19, .11], planks: 1, seed: 15 }, [1, 4]), roughness: .8 });
  const beams = [];
  for (let x = -6; x <= 6; x += 3) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(.26, .32, 12), beamMaterial);
    beam.position.set(x, 6.8, 2); beam.castShadow = true; beam.name = `ceiling-beam-${beams.length + 1}`; scene.add(beam);
    beams.push(beam);
  }

  // Menuiseries et vitrage des baies : montants à arêtes adoucies (la lumière accroche les
  // chanfreins), petits-bois à profil étagé (nez étroit devant, feuillure plus large derrière).
  const trim = new THREE.MeshStandardMaterial({ ...textures.pbr('planks', { tone: [.34, .21, .12], planks: 1, seed: 16 }), roughness: .62 });
  // Verre de nuit : presque invisible de face, il devient miroir en incidence rasante (Fresnel)
  // et renvoie l'intérieur chaud ; givre et buée dans les coins bas de chaque carreau.
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, map: frostTexture(), roughness: .03, transparent: true,
    opacity: frostTexture() ? 1 : .1, envMapIntensity: 1.2, depthWrite: false, specularIntensity: 1 });
  glassFresnel(glass);
  const glazing = [];
  let windowSide = 'left', windowBar = 0;
  const bar = (w, h, d, x, y, z, radius = .018) => {
    const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, w / 2.2, h / 2.2, d / 2.2)), trim);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; scene.add(m);
    m.name = `window-${windowSide}-bar-${++windowBar}`;
    glazing.push(m);
    return m;
  };
  for (const cx of [-4.175, 4.175]) {
    const w = 5.55, h = 4.05, cy = 3.675;
    windowSide = cx < 0 ? 'left' : 'right'; windowBar = 0;
    bar(w, .14, .22, cx, 1.68, -3.9); bar(w, .14, .22, cx, 5.66, -3.9);
    bar(.14, h, .22, cx - w/2, cy, -3.9); bar(.14, h, .22, cx + w/2, cy, -3.9);
    // Chambranle intérieur en saillie autour de la baie.
    bar(w + .36, .1, .05, cx, 5.66 + .12, -3.78, .012);
    for (const sx of [-1, 1]) bar(.1, h + .3, .05, cx + sx * (w / 2 + .13), cy, -3.78, .012);
    for (const f of [-1/6, 1/6]) { bar(.08, h, .1, cx + f * w, cy, -3.94, .012); bar(.045, h, .06, cx + f * w, cy, -3.87, .01); }
    bar(w, .08, .1, cx, 4.3, -3.94, .012); bar(w, .045, .06, cx, 4.3, -3.87, .01);
    bar(w + .3, .07, .4, cx, 1.62, -3.75, .01);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glass);
    pane.position.set(cx, cy, -3.95); pane.userData.noAO = true; pane.renderOrder = 2; pane.name = `window-${windowSide}-glass`; scene.add(pane);
    glazing.push(pane);
    // Reflet réel de la pièce (carte cubique, voir life-glass.js), au-dessus du paysage.
    reflections?.addPane(pane, w, h);
    // Neige accumulée sur l'appui extérieur, plus haute contre les montants.
    const drift = createSillSnow(w - .1, .2, .2, cx);
    drift.position.set(cx, 1.69, -4.14); scene.add(drift);
    glazing.push(drift);
  }

  // Suspension : abat-jour en verre dépoli et ampoule HDR ; intensité réglable.
  // Le luminaire pend bas sous le plafond (cordon de 2,5 m) pour entrer dans le cadre de la caméra
  // du chalet ; l'intensité de base compense la lampe plus proche du sol (ambiance inchangée).
  const LAMP_POWER = 4.6;
  const interiorLight = new THREE.PointLight(0xffc28c, LAMP_POWER, 16, 2);
  interiorLight.castShadow = true;
  interiorLight.shadow.mapSize.set(512, 512); interiorLight.shadow.bias = -.003; interiorLight.shadow.radius = 5;
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, 1, 6), new THREE.MeshStandardMaterial({ color: 0x111111 }));
  cord.name = 'pendant-cord'; interiorLight.name = 'pendant-light';
  cord.position.set(-1, 0, 1);
  const bulbMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .75, .45).multiplyScalar(12) });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.08, 16, 12), bulbMaterial);
  bulb.userData.noAO = true;
  const shade = new THREE.Mesh(new THREE.SphereGeometry(.32, 32, 16, 0, Math.PI*2, 0, Math.PI*.55),
    new THREE.MeshPhysicalMaterial({ color: 0xf5e6cc, roughness: .45, transparent: true, opacity: .62, side: THREE.DoubleSide,
      emissive: 0xffb070, emissiveIntensity: .8, clearcoat: 1, clearcoatRoughness: .08 }));
  shade.userData.noAO = true;
  // Cloche en laiton : faisceau dirigé vers le sol (cône), la lumière omnidirectionnelle n'en est
  // que le rebond. Toujours présent (intensité nulle hors cloche) : pas de recompilation des shaders.
  const downLight = new THREE.SpotLight(0xffad62, 0, 14, .72, .55, 2);
  const lamp = new THREE.Group(); lamp.name = 'pendant-lamp';
  scene.add(lamp); lamp.add(cord);
  // Luminaire (ampoule, abat-jour, cloche, lanterne, lumières) accroché au bas du cordon :
  // lampModel.drop allonge le cordon et descend le luminaire, lampModel.scale l'agrandit.
  const FIXTURE_Y = 4.45, CORD_TOP = 6.95;
  const fixture = new THREE.Group();
  fixture.position.set(-1, FIXTURE_Y, 1); fixture.name = 'pendant-fixture'; lamp.add(fixture);
  const hang = (object, dy) => { object.position.set(0, dy, 0); fixture.add(object); };
  bulb.name = 'pendant-bulb'; shade.name = 'pendant-shade'; downLight.name = 'pendant-downlight';
  hang(interiorLight, -.25); hang(bulb, -.15); hang(shade, -.2); hang(downLight, -.12); hang(downLight.target, -5);
  // Lumière propre à chaque variante : verre dépoli diffus et ombres douces ; lanterne à verre clair,
  // plus blanche et aux ombres nettes ; cloche de laiton : flaque chaude au sol, pièce plus sombre.
  const LAMP_LIGHTS = {
    frosted: { color: 0xffc28c, point: 1, spot: 0, softness: 5, bulb: 1 },
    lantern: { color: 0xffd6a8, point: 1.15, spot: 0, softness: 1.5, bulb: 1.4 },
    brass: { color: 0xffa95c, point: .35, spot: 2.6, softness: 3, bulb: .8 },
    none: { color: 0xffc28c, point: 0, spot: 0, softness: 5, bulb: 1 }
  };
  const brass = new THREE.MeshStandardMaterial({ color: 0xad8248, roughness: .34, metalness: .78 });
  const bell = new THREE.Mesh(new THREE.ConeGeometry(.43, .44, 48, 1, true), brass);
  brass.side = THREE.DoubleSide;
  bell.name = 'pendant-bell'; hang(bell, -.02);
  const cage = new THREE.Group(); cage.name = 'pendant-cage';
  hang(cage, -.15);
  const post = new THREE.BoxGeometry(.02, .54, .02);
  for (const x of [-.18,.18]) for (const z of [-.18,.18]) {
    const bar = new THREE.Mesh(post, brass); bar.position.set(x, 0, z); cage.add(bar);
  }
  const plate = new THREE.BoxGeometry(.4, .035, .4);
  for (const y of [-.28,.28]) { const cap = new THREE.Mesh(plate, brass); cap.position.y = y; cage.add(cap); }

  // Canapé en laine bouillie : socle sur pieds tournés, coussins d'assise et de dossier séparés
  // et bombés (ils s'affaissent au centre), accoudoirs roulés, plaid écossais et coussin.
  const fabric = new THREE.MeshPhysicalMaterial({ ...textures.pbr('fabric', { tone: [.54, .24, .15], seed: 52 }, [3, 3]),
    roughness: .95, sheen: .85, sheenRoughness: .6, sheenColor: 0xa8705a });
  const plaid = new THREE.MeshPhysicalMaterial({ ...textures.pbr('fabric', { plaid: true, seed: 54 }, [1.4, 1.4]),
    roughness: .95, sheen: .7, sheenRoughness: .6, sheenColor: 0x9a7060, side: THREE.DoubleSide });
  const sofa = new THREE.Group();
  sofa.position.set(-4, 0, .9); sofa.rotation.y = .25;
  const plump = (geometry, amount) => {
    // Rembourrage : le dessus et l'avant gonflent au centre, les coutures restent tendues.
    const p = geometry.attributes.position;
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    for (let i = 0; i < p.count; i++) {
      const u = (p.getX(i) - min.x) / (max.x - min.x) * 2 - 1, v = (p.getZ(i) - min.z) / (max.z - min.z) * 2 - 1;
      const w = (p.getY(i) - min.y) / (max.y - min.y) * 2 - 1;
      const puff = (1 - u * u) * (1 - Math.min(1, v * v)) * Math.max(0, w);
      p.setY(i, p.getY(i) + puff * amount);
    }
    geometry.computeVertexNormals();
    return geometry;
  };
  const cushion = (w, h, d, x, y, z, { material = fabric, rx = 0, puff = 0, radius = .08 } = {}) => {
    const geometry = new RoundedBoxGeometry(w, h, d, 4, Math.min(radius, h / 2.2, w / 2.2));
    if (puff) plump(geometry, puff);
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; m.receiveShadow = true; sofa.add(m);
    return m;
  };
  const piping = new THREE.MeshPhysicalMaterial({ color: 0x3a1710, roughness: .9, sheen: .6, sheenColor: 0x8a5a48 });
  const pipeGeometry = new THREE.CylinderGeometry(.009, .009, 1, 8, 1).rotateZ(Math.PI / 2);
  const pipe = (mesh, w, h, d) => {
    for (const sy of [-1, 1]) {
      const p = new THREE.Mesh(pipeGeometry, piping);
      p.scale.x = w - .1; p.position.set(0, sy * (h / 2 - .012), d / 2 - .012);
      mesh.add(p);
    }
  };
  cushion(2.1, .26, .95, 0, .24, 0, { radius: .05 });
  cushion(2.1, .62, .24, -.0, .66, -.43, { radius: .07 });
  for (const x of [-1, 1]) {
    cushion(.24, .46, .95, x * .99, .53, 0, { radius: .1 });
    // Accoudoir roulé : boudin couché sur le bras.
    const roll = new THREE.Mesh(new THREE.CapsuleGeometry(.13, .72, 6, 16), fabric);
    roll.rotation.x = Math.PI / 2; roll.position.set(x * 1, .78, .02); roll.castShadow = roll.receiveShadow = true; sofa.add(roll);
  }
  for (const x of [-.44, .44]) {
    const seat = cushion(.86, .17, .8, x, .45, .07, { puff: .06, radius: .07 });
    const back = cushion(.84, .48, .18, x, .78, -.25, { rx: -.18, puff: .05, radius: .08 });
    // Liseré (passepoil) le long des coutures avant des coussins : il dessine leur volume.
    pipe(seat, .86, .17, .8); pipe(back, .84, .48, .18);
  }
  const pillow = cushion(.42, .4, .13, -.62, .73, -.07, { material: plaid, rx: -.35, puff: .04, radius: .06 });
  pillow.rotation.y = .3;
  // Plaid posé en travers : à plat sur l'assise, il retombe par-dessus le bord avant en plis lâches.
  const throwBlanket = new THREE.Mesh(drapeGeometry(), plaid);
  throwBlanket.position.set(.45, .6, .02); throwBlanket.rotation.y = -.12;
  throwBlanket.castShadow = throwBlanket.receiveShadow = true; sofa.add(throwBlanket);
  // Bois des assises : copie du matériau des poutres (seatModel.woodTint ne teinte pas le plafond).
  const seatWood = beamMaterial.clone();
  const footGeometry = new THREE.LatheGeometry([[0, 0], [.03, 0], [.04, .07], [.045, .1], [0, .1]].map(([r, y]) => new THREE.Vector2(r, y)), 12);
  const seats = new THREE.Group(); seats.name = 'seating';
  sofa.name = 'sofa'; seats.add(sofa);
  const chair = new THREE.Group(), bench = new THREE.Group();
  chair.name = 'armchair'; bench.name = 'bench'; seats.add(chair, bench); scene.add(seats);
  const velvet = new THREE.MeshPhysicalMaterial({ ...textures.pbr('fabric', { seed: 53 }), color: 0x42645b, roughness: .84, sheen: 1, sheenColor: 0xa3b1a3 });
  for (const x of [-.95, .95]) for (const z of [-.38, .38]) {
    const foot = new THREE.Mesh(footGeometry, seatWood); foot.position.set(x, 0, z); foot.castShadow = true; sofa.add(foot);
  }
  for (const group of [chair, bench]) {
    group.position.set(-4,.02,.9); group.rotation.y = .3;
    const isChair = group === chair, w = isChair ? 1 : 2;
    const part = (width,h,d,x,y,z,mat) => {
      const m = new THREE.Mesh(new RoundedBoxGeometry(width,h,d,2,Math.min(.07,h/3)), mat);
      m.position.set(x,y,z); m.castShadow = m.receiveShadow = true; group.add(m); return m;
    };
    for (const x of [-1,1]) for (const z of [-1,1]) part(.09,.43,.09,x*w*.42,.215,z*.29,seatWood);
    part(w,isChair ? .24 : .13,.78,0,.49,0,isChair ? velvet : seatWood);
    part(w, isChair ? .79 : .24,.13,0,.89,-.34,isChair ? velvet : seatWood).rotation.x = -.09;
    if (isChair) for (const x of [-.49,.49]) part(.14,.28,.7,x,.69,0,velvet);
    else for (const x of [-.82,.82]) part(.07,.53,.07,x,.69,-.38,seatWood);
  }
  // Coussins (seatModel.cushions) : jeu de coussins posés contre le dossier, construit à la demande
  // pour chaque assise ; sur le canapé, ils remplacent le coussin écossais d'origine.
  const CUSHION_SPOTS = { sofa: { span: 1.7, y: .73, z: -.07 }, armchair: { span: .66, y: .8, z: -.17 }, bench: { span: 1.5, y: .74, z: -.2 } };
  const cushionSets = {};
  const cushionSet = (group, n) => {
    const key = `${group.name}:${n}`;
    if (cushionSets[key]) return cushionSets[key];
    const { span, y, z } = CUSHION_SPOTS[group.name], size = Math.min(1, span / n / .46);
    const set = new THREE.Group(); set.name = 'cushions';
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(pillow.geometry, i % 2 ? (group === chair ? fabric : velvet) : plaid);
      m.position.set(((i + .5) / n - .5) * span, y - (1 - size) * .2, z);
      m.rotation.set(-.35, Math.sin(i * 2.3 + n) * .25, Math.sin(i * 4.1) * .08);
      m.scale.setScalar(size); m.castShadow = m.receiveShadow = true; set.add(m);
    }
    group.add(set);
    return cushionSets[key] = set;
  };
  // Plancher : rangs de lames nuancés, usure du passage ; un peu plus clair (chêne ciré).
  if (floor?.material?.isMeshStandardMaterial) {
    cabinFloorShading(floor.material);
    floor.material.color.multiplyScalar(1.18);
  }
  // Rebond de lumière : le feu et la suspension éclairent le plancher et le tapis, qui renvoient
  // une lumière chaude et diffuse vers les murs, le canapé et les rondins sous les baies. Une seule
  // lumière d'appoint basse, large, à faible décroissance et sans ombre (coût minime).
  const bounce = new THREE.PointLight(0xffa066, 0, 18, 1);
  bounce.name = 'cabin-bounce'; bounce.castShadow = false;
  bounce.position.set(-.8, .55, .6); scene.add(bounce);
  // Angles rentrants verticaux (fond de la pièce) : pénombre naturelle des coins.
  for (const side of [-1, 1]) {
    const shade = contactShadow(7, .6, { kind: 'edge', opacity: .5 });
    // Plaqué sur le mur de fond, sombre contre le mur latéral.
    shade.rotation.set(Math.PI / 2, 0, -side * Math.PI / 2, 'ZYX');
    shade.position.set(side * (7.33 - .3), 3.5, -3.8); scene.add(shade);
  }
  // Pied des murs de rondins : pénombre au sol le long des trois murs (angle rentrant).
  const footing = (w, x, z, ry) => { const m = contactShadow(w, .6, { kind: 'edge', opacity: .55 }); m.position.set(x, .004, z); m.rotation.y = ry; scene.add(m); };
  footing(15, 0, -3.83 + .3, 0);
  for (const side of [-1, 1]) footing(12, side * (7.33 - .3), 2, -side * Math.PI / 2);
  // Ombres de contact des assises (le profil Équilibré n'a pas d'occlusion ambiante).
  sofa.add(contactShadow(2.3, 1.05, { opacity: .8 }));
  chair.add(contactShadow(1.05, .85, { opacity: .75 }));
  bench.add(contactShadow(2.05, .8, { opacity: .65 }));
  // Laine bouillie et velours : fils visibles de près (UV des coussins : environ 1 m par unité).
  addFiberDetail(fabric, [7, 7], { strength: .22, relief: .5 });
  addFiberDetail(plaid, [14, 14], { strength: .2, relief: .45 });
  addFiberDetail(velvet, [26, 26], { strength: .14, relief: .3 });
  const rug = createRug(textures, 4.4, 3);
  rug.rotation.y = .08; rug.position.set(-.6, .012, 1.2); rug.receiveShadow = true; scene.add(rug);

  // Extérieur : ciel, sol enneigé scintillant et forêt.
  const sky = createSky(scene, textures.moon(), { radius: 60 });
  sky.material.uniforms.moonDirection.value.set(-.3, .25, -1).normalize();
  const outside = new THREE.DirectionalLight(0xb8cdf0, 1.2);
  outside.name = 'outdoor-moonlight';
  // Lumière lunaire alignée sur la lune visible dans le ciel (contre-jour, ombres vers le chalet).
  outside.target.position.set(0, 0, -12);
  // (même azimut que la lune, un peu plus haute : rasante, elle fuyait sous le bas des rondins).
  const moonAzimuth = sky.material.uniforms.moonDirection.value.clone().setY(.75).normalize();
  outside.position.copy(outside.target.position).addScaledVector(moonAzimuth, 30);
  outside.castShadow = true;
  outside.shadow.mapSize.set(1024, 1024);
  Object.assign(outside.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, far: 65 });
  outside.shadow.bias = -.0003; outside.shadow.normalBias = .025;
  scene.add(outside, outside.target);
  const snowMaterial = enhanceMaterial(new THREE.MeshStandardMaterial({ ...textures.pbr('snow', {}, [10, 10]), color: 0xdfe8f2, roughness: .9 }), { glints: 1 });
  const groundGeometry = new THREE.PlaneGeometry(70, 40, 120, 60);
  const gp = groundGeometry.attributes.position;
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), y = gp.getY(i);
    const distance = Math.max(0, y - 2);
    gp.setZ(i, (fbm(x * .08 + 7, y * .08 + 7, [60, 60], 4, 5) - .4) * .25 * Math.min(1, distance) + Math.pow(distance / 20, 2) * 4 * fbm(x * .04, y * .04, [30, 30], 3, 6));
  }
  groundGeometry.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeometry, snowMaterial);
  ground.rotation.x = -Math.PI/2; ground.position.set(0, -.05, -24); ground.receiveShadow = true; ground.name = 'outdoor-ground';
  scene.add(ground);
  const heightAt = (x, z) => {
    const y = -(z + 24); const distance = Math.max(0, y - 2);
    return -.05 + (fbm(x * .08 + 7, y * .08 + 7, [60, 60], 4, 5) - .4) * .25 * Math.min(1, distance) + Math.pow(distance / 20, 2) * 4 * fbm(x * .04, y * .04, [30, 30], 3, 6);
  };
  const trees = [];
  for (let i = 0; i < 112; i++) {
    const x = -16 + ((i * 37) % 97) / 97 * 32;
    const z = -7.5 - ((i * 13) % 61) / 61 * 22;
    trees.push({ x, z, y: heightAt(x, z) - .1, scale: .8 + (i % 5) * .15 + Math.max(0, -z - 15) * .03, rotation: i * .7, seed: 200 + i });
  }
  const forest = createConiferForest({ textures, stands: [{ trees, quality, foreground: true }], throughWindow: true });
  scene.add(...forest.meshes);
  scene.fog = new THREE.FogExp2(0x101a26, .018);
  // Brume au ras de la neige, de plus en plus dense avec la distance (perspective atmosphérique).
  const haze = createHaze(scene, { x: 0, width: 80, color: moonlitHaze(0x101a26), layers: [
    { z: -11, y: -.4, height: 3, opacity: .22 },
    { z: -17, y: -.3, height: 5, opacity: .3 },
    { z: -24, y: 0, height: 8, opacity: .4 },
    { z: -33, y: .6, height: 12, opacity: .5 }
  ] });

  return {
    interiorLight, sky, outside, architecture: { logs: instanced, ceiling, beams, glazing }, seats,
    setTreesVisible: forest.setTreesVisible,
    applySettings(settings) {
      // Modèles personnalisés : variante de leur base, paramètres du modèle choisi (decorParams).
      selectVariant(rug, decorBase('rugModel', settings.rugModel));
      rug.setParams(decorParams(settings, 'rugModel'));
      const seatModel = decorBase('seatModel', settings.seatModel), seat = decorParams(settings, 'seatModel');
      selectVariant(seats, seatModel);
      for (const group of [sofa, chair, bench]) group.scale.setScalar(seat.scale);
      tintMaterial(fabric, seat.fabricTint); tintMaterial(velvet, seat.fabricTint); tintMaterial(plaid, seat.fabricTint);
      tintMaterial(seatWood, seat.woodTint);
      const extra = seat.cushions > 0 && seatModel !== 'none' ? cushionSet(seats.getObjectByName(seatModel), seat.cushions) : null;
      for (const set of Object.values(cushionSets)) set.visible = set === extra;
      pillow.visible = !extra;
      const lampModel = decorBase('lampModel', settings.lampModel), lampParams = decorParams(settings, 'lampModel');
      // Réglage « lamps » : la suspension s'éteint (lumière et abat-jour). La lueur du feu (bounce) reste.
      lamp.visible = lampModel !== 'none' && settings.lamps !== false;
      shade.visible = lampModel === 'frosted';
      cage.visible = lampModel === 'lantern';
      bell.visible = lampModel === 'brass';
      const cordLength = (CORD_TOP - FIXTURE_Y) * lampParams.drop;
      cord.scale.y = cordLength; cord.position.y = CORD_TOP - cordLength / 2;
      fixture.position.y = CORD_TOP - cordLength;
      fixture.scale.setScalar(lampParams.scale);
      const look = LAMP_LIGHTS[lampModel] ?? LAMP_LIGHTS.frosted;
      interiorLight.color.copy(tintColor(new THREE.Color(look.color), lampParams.lightColor));
      downLight.color.copy(interiorLight.color);
      interiorLight.shadow.radius = look.softness;
      shade.material.emissive.copy(tintColor(new THREE.Color(0xffb070), lampParams.lightColor));
      const mood = sky.setMood(settings.skyMood, settings.moonLight);
      sky.material.uniforms.starsOn.value = settings.stars ? { night: 1, blueHour: .08, dusk: 0 }[settings.skyMood] : 0;
      scene.fog.color.setHex(mood.fog);
      haze.setColor(moonlitHaze(mood.fog));
      outside.color.setHex(mood.moonLight);
      outside.intensity = 1.2 * settings.moonLight;
      const power = lamp.visible ? LAMP_POWER * settings.cabinLight * lampParams.intensity : 0;
      interiorLight.intensity = power * look.point;
      // Rebond : part constante du feu (veilleuse de la pièce) et part de la suspension.
      bounce.intensity = .9 + .35 * power;
      bounce.color.copy(interiorLight.color).lerp(new THREE.Color(0xff9a50), .5);
      downLight.intensity = power * look.spot;
      bulbMaterial.color.copy(tintColor(new THREE.Color(1, .75, .45), lampParams.lightColor))
        .multiplyScalar(12 * look.bulb * Math.max(.02, settings.cabinLight * lampParams.intensity));
      shade.material.emissiveIntensity = .8 * settings.cabinLight * lampParams.intensity;
      glintUniforms.glintDirection.value.set(-.3, .5, -1).normalize();
      glintUniforms.glintStrength.value = settings.moonLight;
    },
    dispose: forest.dispose
  };
}
