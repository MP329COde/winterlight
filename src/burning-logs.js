import * as THREE from 'three';

function barkRadius(y, angle, seed) {
  const taper = .15 - y*.023;
  const ridges = 1 + .07*Math.sin(angle*7 + seed) + .035*Math.sin(angle*13 - y*6 + seed);
  return taper*ridges;
}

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

// Bûche : écorce brun-noir carbonisée (plus noire au centre, là où les flammes lèchent),
// extrémités sciées en bois clair avec cernes et bord charbonneux. L'attribut emberHeat
// (0–1) dit où les craquelures luisent : dessous (sur les braises), face arrière (vers les
// flammes) et milieu de la bûche ; dessus et extrémités restent presque éteints.
// Repère de la bûche : axe y = longueur ; la bûche est couchée (rotation z de 90°), donc
// x local < 0 = dessous et z local < 0 = arrière (vers le fond du foyer).
// Teinte des sections sciées selon le modèle : bois de chêne (défaut), bouleau blanc, bois fendu
// (clair, fraîchement coupé), bois flotté (gris délavé, section à peine teintée).
const CUT = { wood: [.5, .34, .2], birch: [.93, .9, .84], split: [.92, .74, .48], driftwood: [.62, .6, .56] };
function logGeometry(seed, burning, style = 'wood') {
  const geometry = new THREE.CylinderGeometry(.13, .17, 1.7, 24, 16);
  const positions = geometry.attributes.position;
  const normals = geometry.attributes.normal;
  const colors = new Float32Array(positions.count*3);
  const heat = new Float32Array(positions.count);
  const color = new THREE.Color();
  for (let i=0; i<positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const angle = Math.atan2(x, z), radius = Math.hypot(x, z);
    const end = Math.abs(normals.getY(i)) > .5;
    if (radius > 0) {
      const target = barkRadius(y, angle, seed);
      positions.setXYZ(i, x/radius*target, y, z/radius*target);
    }
    const middle = Math.max(0, 1 - Math.abs(y) / .85);
    const variation = .5 + .5*Math.sin(angle*11 + y*9 + seed)*Math.sin(y*17 + seed);
    if (end) {
      // Bois scié : cernes concentriques, cœur plus foncé, bord carbonisé.
      const r = radius / .16, rings = .5 + .5 * Math.sin(r * 38 + seed);
      const charRim = burning ? Math.min(1, Math.max(0, (r - .7) / .3)) : 0;
      color.setRGB(...(CUT[style] ?? CUT.wood)).multiplyScalar(.72 + .2 * rings - .25 * Math.max(0, .25 - r) * 4);
      color.lerp(new THREE.Color(.05, .035, .03), charRim * .9);
      heat[i] = burning ? charRim * .35 : 0;
    } else if (style === 'birch') {
      // Bouleau : les marques sont dans la texture ; les sommets ne portent que le roussi du feu.
      color.setRGB(.92, .9, .86).multiplyScalar(.9 + variation * .15);
      color.lerp(new THREE.Color(.12, .085, .06), burning ? middle * .5 : 0);
      const birchUnder = Math.max(0, -x / (radius || 1)), birchBack = Math.max(0, -z / (radius || 1));
      heat[i] = burning ? Math.min(1, (.2 + .5 * birchUnder + .3 * birchBack) * middle) : 0;
    } else if (burning) {
      // Charbon de bois : brun très sombre à noir, gris de cendre sur les arêtes du dessus.
      const top = Math.max(0, x / (radius || 1)), under = Math.max(0, -x / (radius || 1)), back = Math.max(0, -z / (radius || 1));
      const char = Math.min(1, .55 + .45 * middle);
      color.setRGB(...(style === 'driftwood' ? [.4, .38, .35] : [.12, .085, .06])).lerp(new THREE.Color(.022, .018, .016), char);
      color.lerp(new THREE.Color(.16, .155, .15), top * middle * .25 * variation);
      // Pas de bruit par sommet (il dessinait des plaques) : la variation vient du shader.
      heat[i] = Math.min(1, (.25 + .75 * Math.pow(middle, .7)) * (.35 + .45 * under + .35 * back) * (.85 + .15 * Math.sin(y * 2.3 + seed * 3.1)));
    } else {
      // Bûche de réserve : écorce brune intacte.
      color.setRGB(.42, .3, .2).multiplyScalar(.75 + variation * .3);
      heat[i] = 0;
    }
    colors[i*3] = color.r; colors[i*3+1] = color.g; colors[i*3+2] = color.b;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('emberHeat', new THREE.BufferAttribute(heat, 1));
  geometry.computeVertexNormals();
  return geometry;
}

// Charbon de bois en écailles (« alligatoring ») : la surface carbonisée se fend en blocs
// rectangulaires séparés par des fissures où le bois incandescent reste visible.
// Motif cellulaire de Voronoï déroulé sur le cylindre (périodique autour de la bûche, sans
// couture), à deux échelles : grandes écailles aux fissures profondes, fines craquelures entre
// elles. La lueur vit au fond des fissures (rampe corps noir rouge sombre → orange → jaune),
// déborde un peu sur les bords des blocs, est masquée par l'orientation (dessous et face aux
// flammes ; attribut emberHeat + normale locale) et respire lentement, bloc par bloc.
// Le dessus froid se couvre de cendre gris clair sur les arêtes des écailles.
// Uniforms exposés dans material.userData.ember (emberTime piloté par updateEmberGlow du moteur).
const charChunk = `
  varying vec3 vCharPosition;
  varying vec3 vCharNormal;
  varying float vCharHeat;
  uniform float emberTime, emberGain, emberScales;
  float charHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 charHash2(vec2 p) { return vec2(charHash(p), charHash(p + 19.19)); }
  float charNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    vec2 o = i.xy + i.z * vec2(37.0, 17.0);
    float a = mix(mix(charHash(o), charHash(o + vec2(1, 0)), f.x), mix(charHash(o + vec2(0, 1)), charHash(o + vec2(1, 1)), f.x), f.y);
    o += vec2(37.0, 17.0);
    float b = mix(mix(charHash(o), charHash(o + vec2(1, 0)), f.x), mix(charHash(o + vec2(0, 1)), charHash(o + vec2(1, 1)), f.x), f.y);
    return mix(a, b, f.z);
  }
  // Voronoï périodique en x (période en cellules) : distance au bord de cellule (2 passes, 3×3)
  // identifiant de cellule et identifiant de la fissure la plus proche (paire de cellules).
  vec2 charCells(vec2 p, float period, out float id, out float crackId) {
    vec2 n = floor(p), f = fract(p), mg = vec2(0), mr = vec2(0);
    float md = 8.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(i, j), c = n + g; c.x = mod(c.x, period);
      vec2 r = g + charHash2(c) - f;
      float d = dot(r, r);
      if (d < md) { md = d; mr = r; mg = g; }
    }
    vec2 cell = n + mg; cell.x = mod(cell.x, period);
    id = charHash(cell + 71.3);
    float edge = 8.0;
    crackId = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = mg + vec2(i, j), c = n + g; c.x = mod(c.x, period);
      vec2 r = g + charHash2(c) - f;
      if (dot(mr - r, mr - r) > .0001) {
        float e = dot(.5 * (mr + r), normalize(r - mr));
        if (e < edge) { edge = e; crackId = charHash(cell + c + 5.7); }
      }
    }
    return vec2(edge, sqrt(md));
  }
  // Renvoie x = lueur (0–1), y = fissure (0–1, pour assombrir l'albédo), z = arête de cendre.
  vec3 charSurface() {
    vec3 p = vCharPosition, n = normalize(vCharNormal);
    bool cap = abs(n.y) > .6;
    // Coordonnées déroulées : (tour de bûche en cellules, longueur) ; plan xz sur les extrémités.
    float around = atan(p.x, p.z) / 6.2831853;
    vec3 w = vec3(charNoise(p * 9.0), charNoise(p * 9.0 + 31.7), charNoise(p * 23.0 + 7.3)) - .5;
    // Écailles un peu allongées dans le sens du fil (axe y), certaines nettement plus (gauchissement
    // plus fort en y qu'en x).
    vec2 big = cap ? p.xz * 15.0 : vec2(around * 14.0, p.y * 10.0);
    big += w.xy * vec2(.8, 1.5) + w.z * .3;
    float id, crackId;
    vec2 coarse = charCells(big, cap ? 1e4 : 14.0, id, crackId);
    float fineId, fineCrack;
    vec2 small = (cap ? p.xz * 38.0 : vec2(around * 36.0, p.y * 30.0)) + w.yx * .8;
    vec2 fine = charCells(small, cap ? 1e4 : 36.0, fineId, fineCrack);
    // Largeur de fissure variable le long du réseau (fentes qui s'ouvrent et se referment).
    float open = .35 + 1.0 * charNoise(p * 14.0 + 3.0);
    float deep = 1.0 - smoothstep(.0, .085 * open, coarse.x);
    // Cœur de la fente, plus chaud (jaune) que ses lèvres.
    float core = 1.0 - smoothstep(.0, .03 * open, coarse.x);
    // Intensité propre à chaque fissure (paire d'écailles) et fentes refermées, sombres sans lueur ;
    // sur le dessus, presque toutes sont éteintes.
    float topSide = smoothstep(-.1, .6, n.x);
    float lit = smoothstep(.18, .45, charNoise(p * 7.0 + 21.0)) * mix(.25, 1.0, crackId * crackId)
      * mix(1.0, smoothstep(.82, .97, crackId), topSide);
    float thin = (1.0 - smoothstep(.0, .035, fine.x)) * smoothstep(.3, .7, charNoise(p * 11.0 + 9.0));
    float crack = max(deep, thin * .35);
    // Bords des écailles chauffés par la fissure voisine (halo qui décroît dans le bloc).
    float rim = exp(-coarse.x * 10.0) * .3 * lit;
    // Orientation : dessous (x local < 0) et arrière (z local < 0) tournés vers les flammes.
    float facing = clamp(.25 + .55 * max(0.0, -n.x) + .45 * max(0.0, -n.z) - .35 * max(0.0, n.x), 0.0, 1.0);
    float mask = vCharHeat * facing * (cap ? .5 : 1.0);
    // Respiration lente : vague de chaleur advectée + déphasage propre à chaque écaille.
    float wave = charNoise(p * 2.2 + vec3(emberTime * .07, -emberTime * .11, emberTime * .05));
    float breath = .55 + .45 * sin(emberTime * (.35 + .4 * id) + id * 6.2831853);
    float pulse = mix(wave, breath, .35);
    // Quelques écailles du dessous rougeoient tout entières, faiblement.
    float block = step(.72, id) * .18 * smoothstep(.4, .8, mask);
    float glow = ((deep * .75 + core * .7) * lit * (.55 + .75 * pulse) + thin * .15 * pulse + rim * pulse + block * pulse) * mask;
    // Cendre : arêtes des écailles (juste à côté de la fissure) sur les faces froides, et voile
    // irrégulier sur le dessus.
    float lip = smoothstep(.03, .06, coarse.x) * (1.0 - smoothstep(.07, .13, coarse.x));
    float cool = 1.0 - smoothstep(.08, .35, mask);
    float top = smoothstep(.1, .7, n.x);
    float ash = clamp(lip * top * cool * smoothstep(.55, .85, charNoise(p * 6.0 + 5.0)) * .6
      + top * cool * .3 * smoothstep(.6, .85, charNoise(p * 4.0 + 1.3)) * (1.0 - crack), 0.0, 1.0);
    return vec3(clamp(glow, 0.0, 1.2), max(deep, thin * .25), ash);
  }
`;

function applyCharredEmbers(material, gain = .4) {
  const uniforms = { emberTime: { value: 0 }, emberGain: { value: gain }, emberScales: { value: 1 } };
  material.userData.ember = uniforms;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float emberHeat;
        varying vec3 vCharPosition;
        varying vec3 vCharNormal;
        varying float vCharHeat;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vCharPosition = transformed;
        vCharNormal = objectNormal;
        vCharHeat = emberHeat;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        ${charChunk}
        vec3 charState;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        charState = charSurface();
        // Fond des fissures plus noir (profondeur), cendre gris clair sur les arêtes.
        diffuseColor.rgb *= 1.0 - .75 * charState.y * emberScales;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.22, .215, .21), charState.z * .7 * emberScales);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          float heat = charState.x;
          // Rampe du corps noir : rouge sombre (≈ 900 K) → orange (≈ 1 200 K) → jaune (≈ 1 400 K).
          vec3 color = mix(vec3(.3, .018, .002), vec3(1.0, .28, .03), smoothstep(.05, .55, heat));
          color = mix(color, vec3(1.0, .58, .16), smoothstep(.6, 1.1, heat));
          float level = max(max(emissive.r, emissive.g), emissive.b) * emberGain;
          totalEmissiveRadiance = color * level * (.6 * heat + 1.6 * heat * heat);
        }`);
  };
  material.customProgramCacheKey = () => 'charred-embers';
  material.needsUpdate = true;
}

export function createBurningLogs(textures, { count = 3, burning = true, name = 'log' } = {}) {
  const root = new THREE.Group();
  // Relief de l'écorce (normales) conservé ; la teinte vient des couleurs de sommet.
  const barkSet = textures ? textures.pbr('bark', { tone: [.5, .5, .5], seed: 61 }, [1, 2]) : {};
  // Bûche qui brûle : charbon de bois en diffusion pure (Lambert). Sous la lumière toute proche du
  // feu, le reflet de Fresnel d'un matériau standard (≈ 4 %) la grisait comme de la cendre.
  const bark = burning
    ? new THREE.MeshLambertMaterial({ map: barkSet.map ?? null, normalMap: barkSet.normalMap ?? null, vertexColors: true, color: 0x9a9a9a })
    : new THREE.MeshStandardMaterial({ ...barkSet, vertexColors: true, roughness: 1 });
  // Les bûches qui brûlent portent elles-mêmes leurs craquelures incandescentes.
  if (burning) {
    bark.emissive.setHex(0xff5a10);
    bark.emissiveIntensity = 0;
    applyCharredEmbers(bark);
  }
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
    log.rotation.z = Math.PI/2 + (i-1)*.13;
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
  const oakSkin = { map: bark.map, normalMap: bark.normalMap, roughnessMap: bark.roughnessMap };
  let birchMap;
  // Bouleau : sa propre écorce, sans le relief à plaques du chêne ni les écailles du charbon.
  function dress(style) {
    const birch = style === 'birch';
    Object.assign(bark, birch ? { map: birchMap ??= birchTexture(), normalMap: null } : { map: oakSkin.map, normalMap: oakSkin.normalMap });
    if (!burning) bark.roughnessMap = birch ? null : oakSkin.roughnessMap;
    if (bark.userData.ember) bark.userData.ember.emberScales.value = birch ? .2 : 1;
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
      log.rotation.set(0, id === 'crossed' ? (i % 2 ? -.52 : .52) : 0, Math.PI/2 + tilt * (id === 'driftwood' ? 1.6 : 1));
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
