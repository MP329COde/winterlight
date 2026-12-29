import * as THREE from 'three';
import { logGeometry } from './log-geometry.js';

// Écorce de bouleau : papier blanc crème, lenticelles (tirets sombres qui font le tour du tronc),
// quelques nœuds noirs en chevron. u = tour de la bûche, v = longueur (≈ 1,7 m).
function birchTexture() {
  const width = 256, height = 512, data = new Uint8Array(width * height * 4);
  let state = 61;
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647;
  const tone = Array.from({ length: height }, () => .9 + .1 * random());
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const k = (y * width + x) * 4, v = tone[y] * (.96 + .04 * random());
    data.set([238 * v, 232 * v, 218 * v, 255], k);
  }
  const stain = (cx, cy, rx, ry, color, strength) => {
    for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) {
      const d = (x / rx) ** 2 + (y / ry) ** 2;
      if (d > 1) continue;
      const k = ((((cy + y) % height + height) % height) * width + ((cx + x) % width + width) % width) * 4;
      const a = strength * Math.min(1, (1 - d) * 2.5);
      for (let c = 0; c < 3; c++) data[k + c] += (color[c] - data[k + c]) * a;
    }
  };
  const int = (min, max) => Math.round(min + (max - min) * random());
  for (let i = 0; i < 420; i++) stain(int(0, width), int(0, height), int(4, 16), int(1, 2), [70, 55, 44], .45 + .5 * random());
  for (let i = 0; i < 9; i++) {
    const x = int(0, width), y = int(0, height), size = int(9, 18);
    stain(x, y, size, int(5, 9), [30, 25, 21], .96);
    stain(x - size, y + 4, size, 2, [45, 36, 28], .8); stain(x + size, y + 4, size, 2, [45, 36, 28], .8);
  }
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true; texture.needsUpdate = true;
  return texture;
}

// Matière des bûches. Écorce : écailles de charbon (« alligatoring ») rectangulaires et
// irrégulières là où la chaleur a mordu, en relief ; rougeoiement par taches et par fentes
// isolées, jamais en réseau continu. Bouts : cernes irréguliers autour d'un cœur décentré,
// fentes, trait de scie, lèvre d'écorce, roussis par le feu. Uniforms exposés dans
// material.userData.ember (emberTime piloté par updateEmberGlow du moteur).
const charChunk = `
  varying vec3 vCharPosition, vCharNormal, vLogCap;
  varying float vCharHeat, vLogSeed;
  uniform float emberTime, emberGain, emberScales;
  uniform vec3 capBase;
  float charHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float charNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    vec2 o = i.xy + i.z * vec2(37.0, 17.0);
    float a = mix(mix(charHash(o), charHash(o + vec2(1, 0)), f.x), mix(charHash(o + vec2(0, 1)), charHash(o + vec2(1, 1)), f.x), f.y);
    o += vec2(37.0, 17.0);
    float b = mix(mix(charHash(o), charHash(o + vec2(1, 0)), f.x), mix(charHash(o + vec2(0, 1)), charHash(o + vec2(1, 1)), f.x), f.y);
    return mix(a, b, f.z);
  }
  float charGlow = 0.0, charHeight = 0.0, charSheen = 0.0, charRim = 0.3;
  // Cellules irrégulières, périodiques autour de la bûche : x = distance au bord, y = identifiant.
  vec2 charCells(vec2 q, float period) {
    vec2 n = floor(q), f = fract(q);
    float d1 = 8.0, d2 = 8.0, id = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(i, j), c = n + g; c.x = mod(c.x, period);
      vec2 v = g + vec2(charHash(c), charHash(c + 19.19)) - f;
      float d = length(v);
      if (d < d1) { d2 = d1; d1 = d; id = charHash(c + 71.3); } else if (d < d2) d2 = d;
    }
    return vec2((d2 - d1) * .5, id);
  }
  void barkSurface(inout vec3 albedo) {
    vec3 p = vCharPosition + vLogSeed * 3.71, n = normalize(vCharNormal);
    float around = atan(vCharPosition.x, vCharPosition.z) / 6.2831853;
    // Zone carbonisée, au contour déchiqueté.
    float zone = 0.0;
    #ifdef LOG_BURNING
      zone = smoothstep(.4, .54, charNoise(p * 4.5) * .75 + charNoise(p * 17.0) * .25 + vCharHeat * .3) * emberScales;
    #endif
    // Écailles « peau de crocodile » : grands polygones irréguliers, recoupés de gerçures plus fines.
    vec2 warp = vec2(charNoise(p * 9.0), charNoise(p * 9.0 + 31.7)) - .5;
    vec2 q = vec2(around * 17.0, p.y * 12.0) + warp * 1.7 + (charNoise(p * 31.0) - .5) * .35;
    vec2 scaleCell = charCells(q, 17.0);
    float d = scaleCell.x, id = scaleCell.y;
    vec2 smallCell = charCells(vec2(around * 41.0, p.y * 33.0) + warp * 3.0, 41.0);
    float open = charNoise(p * 17.0 + 3.0);
    float crack = (1.0 - smoothstep(0.0, .05 + .16 * open * open, d)) * smoothstep(.2, .5, open + .25 * zone - .1) * zone;
    float fine = (1.0 - smoothstep(0.0, .09, smallCell.x)) * zone * smoothstep(.35, .65, charNoise(p * 7.0 + 2.0));
    float grain = charNoise(p * vec3(55.0, 24.0, 55.0));
    float fibre = charNoise(p * vec3(70.0, 9.0, 70.0));
    // Écorce fibreuse : arêtes longitudinales et cassures en travers.
    float ridge = 1.0 - abs(charNoise(p * vec3(30.0, 4.5, 30.0) + warp.x * 1.5) * 2.0 - 1.0);
    float snap = 1.0 - smoothstep(0.0, .06, abs(charNoise(p * vec3(8.0, 21.0, 8.0) + 9.0) - .5));
    snap *= smoothstep(.45, .7, charNoise(p * 11.0 + 4.0));
    // Chaque écaille est bombée et un peu de travers : elle prend la lumière à sa façon.
    float dome = smoothstep(0.0, .13, d) * (.0055 + .004 * id) + (id - .5) * .011 * (charNoise(p * 19.0 + 8.0) - .5);
    // Grain cassant du charbon, à l'échelle de quelques millimètres.
    float chip = charNoise(p * vec3(120.0, 60.0, 120.0));
    charHeight = zone * (dome - .004 - .001 * fine) + (1.0 - .6 * zone) * (.007 * ridge * ridge - .004 * snap)
      + grain * .0028 + fibre * .0025 + chip * .0013;
    albedo *= (.45 + .7 * fibre + .5 * ridge * ridge) * (1.0 - .6 * snap);
    // Charbon : presque noir et neutre, l'écorce intacte reste brune.
    float luma = dot(albedo, vec3(.2126, .7152, .0722));
    albedo = mix(albedo, vec3(luma * (.3 + .4 * id)), zone * .8) * (.55 + .9 * chip) * (.7 + .6 * grain);
    // Plaques d'écorce encore brune, noircies par endroits.
    float brown = smoothstep(.25, .75, charNoise(p * vec3(14.0, 5.0, 14.0) + 2.0));
    albedo *= .55 + .8 * brown;
    albedo *= (1.0 - .85 * crack) * (1.0 - .3 * fine);
    // Cendre : voile continu, mince et nuancé, posé sur le dessus des écailles (jamais en points).
    float veil = smoothstep(.3, .8, charNoise(p * 5.0 + 5.0) * .7 + charNoise(p * 16.0) * .3);
    float ash = veil * smoothstep(-.15, .9, n.x) * zone * (1.0 - .8 * crack) * (.6 + .4 * smoothstep(0.0, .3, d));
    albedo = mix(albedo, vec3(.1, .088, .078) * (.7 + .4 * grain + .3 * chip), ash * .55);
    // Satiné du charbon : reflets francs sur les écailles, éteints sous la cendre et dans les fentes.
    charSheen = (.2 + .8 * zone * smoothstep(.2, .7, id + grain * .4)) * (.35 + 1.3 * chip * chip) * (1.0 - .8 * ash) * (1.0 - crack)
      * (.5 + fibre) * (1.0 - .6 * fine);
    charRim = (.35 + .65 * ridge) * (1.0 - .6 * crack) * (.6 + .8 * grain);
    #ifdef LOG_BURNING
      float facing = clamp(.35 + .65 * max(0.0, -n.x) + .5 * max(0.0, -n.z) - .3 * max(0.0, n.x), 0.0, 1.0);
      float mask = smoothstep(.12, .7, vCharHeat) * facing;
      float wave = charNoise(p * 4.0 + vec3(emberTime * .09, -emberTime * .13, emberTime * .06));
      // Fentes allumées par endroits seulement.
      float lit = smoothstep(.52, .76, charNoise(p * 6.5 + 21.0));
      // Plaques de braise : taches informes, grenues, dans le bois consumé.
      float blot = charNoise(p * vec3(9.0, 6.0, 9.0) + 41.0) * .7 + charNoise(p * 24.0) * .3;
      float ember = smoothstep(.56, .76, blot) * (.35 + .65 * smoothstep(.25, .7, charNoise(p * 48.0 + wave)));
      // Les fentes ne rougeoient que par tronçons, au fond des plaques de braise : pas de réseau.
      charGlow = (crack * lit * (.2 + .9 * smoothstep(.45, .7, blot)) * .8 + ember * (1.0 - .6 * ash) * .9) * mask * (.45 + .9 * wave);
      // Dessous léché par les braises : le fond des grandes gerçures couve, par tronçons.
      charGlow += crack * smoothstep(.15, .8, -n.x) * smoothstep(.4, .65, blot) * (.3 + .4 * wave) * mask;
    #endif
  }
  void capSurface(inout vec3 albedo, vec3 wood) {
    vec2 c = vLogCap.xy;
    float r = length(c);
    vec2 pith = c - (vec2(charHash(vec2(vLogSeed, 1.0)), charHash(vec2(vLogSeed, 2.0))) - .5) * .3;
    float rr = length(pith) + (charNoise(vec3(c * 3.0, vLogSeed)) - .5) * .08 + (charNoise(vec3(c * 11.0, vLogSeed)) - .5) * .015;
    // Cernes : bois d'été en traits sombres, largeur irrégulière ; fondus quand ils deviennent trop fins.
    float phase = rr * 10.0 + charNoise(vec3(rr * 7.0, vLogSeed, 0.0)) * 1.4;
    float f = fract(phase), aa = clamp(fwidth(phase) * 1.5, .04, .5);
    float line = smoothstep(.5 - aa, .8, f) * (1.0 - smoothstep(.92 - aa * .4, 1.0, f));
    line = mix(line, .25, smoothstep(.3, .7, fwidth(phase)));
    float grain = charNoise(vec3(c * 38.0, vLogSeed));
    albedo = wood * (1.0 - .42 * line) * (.78 + .44 * grain);
    albedo *= mix(.55, 1.0, smoothstep(.2, .55, rr));
    // Gerçures rayonnantes et traces de scie.
    float a = atan(pith.y, pith.x);
    float ray = smoothstep(.73, .86, charNoise(vec3(a * 9.0, rr * 2.5, vLogSeed))) * smoothstep(.05, .3, rr);
    albedo *= 1.0 - .65 * ray;
    albedo *= .92 + .16 * charNoise(vec3((c.x + c.y * .35) * 26.0, c.y * 3.0, 4.0));
    // Lèvre d'écorce : liber clair puis écorce sombre au bord crénelé.
    float lip = r + (charNoise(vec3(c * 14.0, vLogSeed + 4.0)) - .5) * .09;
    albedo = mix(albedo, albedo * 1.35, smoothstep(.78, .82, lip) * (1.0 - smoothstep(.83, .86, lip)));
    albedo = mix(albedo, vec3(.075, .047, .03) * (.5 + grain), smoothstep(.85, .89, lip));
    charHeight = -.002 * line - .006 * ray + .002 * grain;
    #ifdef LOG_BURNING
      float soot = smoothstep(.45, 1.05, r + (charNoise(vec3(c * 3.5, vLogSeed + 9.0)) - .5) * .9);
      albedo = mix(albedo, vec3(.018, .014, .012), soot * .94 * smoothstep(.05, .5, vCharHeat + .15));
      charGlow = smoothstep(.55, .8, charNoise(vec3(c * 8.0, emberTime * .1 + vLogSeed))) * soot * vCharHeat * .9;
    #endif
    #ifdef LOG_BURNING
      albedo *= .3 * diffuse / max(capBase, vec3(.001));
    #else
      albedo *= .72 * diffuse / max(capBase, vec3(.001));
    #endif
  }
`;

function applyLogSurface(material, burning, gain = .4) {
  const uniforms = { emberTime: { value: 0 }, emberGain: { value: gain }, emberScales: { value: 1 }, capBase: { value: material.color.clone() } };
  material.userData.ember = uniforms;
  if (burning) material.defines = { ...material.defines, LOG_BURNING: '' };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float emberHeat, logSeed;
        attribute vec3 logCap;
        varying vec3 vCharPosition, vCharNormal, vLogCap;
        varying float vCharHeat, vLogSeed;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vCharPosition = transformed;
        vCharNormal = objectNormal;
        vCharHeat = emberHeat; vLogCap = logCap; vLogSeed = logSeed;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        ${charChunk}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (vLogCap.z > .5) capSurface(diffuseColor.rgb, vColor.rgb); else barkSurface(diffuseColor.rgb);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // Relief des écailles et des cernes, par dérivées d'écran.
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dFdx(charHeight) * r1 + dFdy(charHeight) * r2));
        }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #ifdef LOG_BURNING
        {
          // Lumière propre au foyer, que la lampe unique des flammes ne peut pas donner : renvoi chaud
          // des braises sous la bûche, contre-jour des flammes en liseré et reflets satinés du charbon.
          // Tout s'éteint avec le feu (niveau tiré de l'émission).
          float fireLevel = max(max(emissive.r, emissive.g), emissive.b);
          vec3 upDir = normalize(mat3(viewMatrix) * vec3(0.0, 1.0, 0.0));
          vec3 bedDir = normalize(mat3(viewMatrix) * vec3(0.0, -.92, .4));
          vec3 flameDir = normalize(mat3(viewMatrix) * vec3(0.0, .8, -.6));
          float facing = clamp(dot(normal, geometryViewDir), 0.0, 1.0);
          float below = pow(clamp(dot(normal, bedDir) * .75 + .25, 0.0, 1.0), 2.5);
          reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, .36, .09) * below * fireLevel * 1.15;
          // Charbon dans la pénombre : un reste de lumière de la pièce, pour lire la matière de face.
          reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(1.0, .55, .28) * facing * fireLevel * .1;
          float edge = pow(1.0 - facing, 2.2);
          float rim = edge * (smoothstep(0.0, .8, dot(normal, upDir)) + .5 * smoothstep(.1, .9, -dot(normal, upDir)));
          reflectedLight.directSpecular += vec3(1.0, .4, .09) * rim * charRim * fireLevel * .2;
          float glintBed = pow(max(dot(normal, normalize(bedDir + geometryViewDir)), 0.0), 18.0);
          float glintFlame = pow(max(dot(normal, normalize(flameDir + geometryViewDir)), 0.0), 14.0);
          reflectedLight.directSpecular += (vec3(1.0, .33, .07) * glintBed * .016 + vec3(1.0, .62, .32) * glintFlame * .04)
            * charSheen * fireLevel;
        }
        #endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        #ifdef LOG_BURNING
        {
          // Rouge sombre → orange ; plafonné sous le jaune pour ne jamais virer au blanc.
          float heat = min(charGlow, 1.0);
          vec3 color = mix(vec3(.35, .02, .002), vec3(1.0, .23, .015), smoothstep(.1, .9, heat));
          float level = max(max(emissive.r, emissive.g), emissive.b) * emberGain;
          totalEmissiveRadiance = color * level * (.5 * heat + 1.1 * heat * heat);
        }
        #endif`);
  };
  material.customProgramCacheKey = () => `log-surface:${burning ? 1 : 0}`;
  material.needsUpdate = true;
}

// Désaxement de chaque bûche : un bout se présente vers la pièce et montre ses cernes.
const YAW = [.34, -.42, .22, -.2];
export function createBurningLogs(textures, { count = 3, burning = true, name = 'log' } = {}) {
  const root = new THREE.Group();
  // Bûche qui brûle : charbon de bois en diffusion pure (Lambert). Sous la lumière toute proche du
  // feu, le reflet de Fresnel d'un matériau standard (≈ 4 %) la grisait comme de la cendre. Sans
  // texture plaquée : son réseau répété trahissait l'image ; le relief vient de la géométrie et du
  // shader.
  const bark = burning
    ? new THREE.MeshLambertMaterial({ vertexColors: true, color: 0x4a4a4a })
    : new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x877a70, roughness: .95 });
  // Les bûches qui brûlent portent elles-mêmes leurs braises.
  if (burning) {
    bark.emissive.setHex(0xff5a10);
    bark.emissiveIntensity = 0;
  }
  applyLogSurface(bark, burning);
  // Bûches construites à la demande (le nombre peut changer avec les paramètres du modèle).
  // geomStyle : géométrie courante (modèle de bûche : bouleau, bois fendu, bois flotté ou bois de chêne).
  let geomStyle = 'wood';
  const addLog = i => {
    const log = new THREE.Group();
    log.name = `${name}-${i + 1}`;
    const barkMesh = new THREE.Mesh(logGeometry(i*1.7, burning, geomStyle), bark);
    barkMesh.castShadow = true; barkMesh.receiveShadow = true;
    if (burning) barkMesh.onBeforeRender = scaleEmission;
    log.add(barkMesh);
    log.rotation.set(0, YAW[i % 4], Math.PI/2 + (i-1)*.13);
    log.position.set((i-1)*.17, .42+i*.12, -2.2+i*.13);
    root.add(log);
  };
  for (let i=0; i<count; i++) addLog(i);
  // Lueur des braises (logModel.embers) : le moteur réécrit emissiveIntensity à chaque image ;
  // on applique le facteur juste avant le rendu, sans le cumuler d'un rendu à l'autre.
  let emberFactor = 1, written = NaN, base = 0;
  function scaleEmission() {
    if (bark.emissiveIntensity !== written) base = bark.emissiveIntensity;
    written = bark.emissiveIntensity = base * emberFactor;
  }
  const baseColor = bark.color.clone();
  let birchMap;
  // Bouleau : sa propre écorce, sans les écailles du charbon ; les autres bois sont sans texture.
  function dress(style) {
    const birch = style === 'birch';
    bark.map = birch ? birchMap ??= birchTexture() : null;
    bark.userData.ember.emberScales.value = birch ? .2 : 1;
    bark.needsUpdate = true;
  }
  const tint = new THREE.Color();
  let model, key;
  // Disposition : celle d'origine pour le nombre par défaut ; sinon pyramide de rangées
  // (rangée du bas la plus large), centrée au-dessus des chenets.
  function layout(n, i) {
    if (n === count) return { x: (i-1)*.17, row: i, z: -2.2+i*.13, tilt: (i-1)*.13 };
    const wide = Math.min(4, Math.ceil((Math.sqrt(8*n+1)-1)/2)), cap = r => Math.max(Math.min(2, wide), wide - r); let row = 0, j = i;
    while (j >= cap(row)) { j -= cap(row); row++; }
    const inRow = Math.min(cap(row), n - (i - j));
    return { x: ((j * 7 + row * 3) % 5 - 2) * .05, row, z: -2.2 + (j - (inRow - 1) / 2) * .27, tilt: ((i * 5) % 3 - 1) * .13 };
  }
  // `params` : paramètres du modèle logModel (count, length, thickness, barkTint) ; neutres = inchangé.
  function setModel(id, params = {}) {
    const n = Math.max(1, Math.round(params.count || count));
    const length = params.length ?? 1, thickness = params.thickness ?? 1;
    emberFactor = (params.embers ?? 1) * (id === 'yulelog' ? 1.6 : 1);
    const next = [id, n, length, thickness, params.barkTint ?? '#ffffff'].join('|');
    if (key === next) return;
    // yulelog : une seule grosse bûche, au centre du foyer (les autres restent cachées).
    const yule = id === 'yulelog', shown = yule ? 1 : n;
    while (root.children.length < shown) addLog(root.children.length);
    bark.color.copy(baseColor).multiply(tint.set(params.barkTint ?? '#ffffff'));
    root.visible = id !== 'none';
    const kindling = id === 'kindling';
    // Écorce et section propres au modèle : la géométrie est reconstruite quand le modèle change.
    const style = ['birch', 'split', 'driftwood'].includes(id) ? id : 'wood';
    if (style !== geomStyle) {
      geomStyle = style;
      dress(style);
      root.children.forEach((log, i) => { const mesh = log.children[0]; mesh.geometry.dispose(); mesh.geometry = logGeometry(i*1.7, burning, style); });
    }
    const fat = yule ? 1.7 : 1;
    root.children.forEach((log, i) => {
      log.visible = i < shown;
      if (i >= shown) return;
      const { x, row, z, tilt } = yule ? { x: 0, row: 0, z: -2.2, tilt: 0 } : layout(n, i);
      log.rotation.set(0, id === 'crossed' ? (i % 2 ? -.52 : .52) : yule ? .2 : YAW[i % 4], Math.PI/2 + tilt * (id === 'driftwood' ? 1.6 : 1));
      // Repère local : y = longueur, x/z = diamètre (la bûche est couchée). Bois fendu : quartiers plus plats.
      log.scale.set(thickness * fat, length * (yule ? .68 : 1), thickness * fat * (id === 'split' ? .82 : 1));
      if (kindling) log.scale.multiply(new THREE.Vector3(.5, .75, .48));
      const [y0, step, radius] = kindling ? [.34, .075, .075] : [.42, .12, .15];
      log.position.set(x, y0 - radius*(1 - thickness * fat) + row*step*(n === count ? 1 : 2)*thickness, z);
    });
    model = id; key = next;
  }
  // `glow` : matériau dont l'émission suit l'intensité du feu (piloté par le moteur).
  return { root, glow: burning ? bark : null, setModel, get model() { return model; } };
}
