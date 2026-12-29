import * as THREE from 'three';
import { snowGroundHeight } from './snow.js';
import { createSky, skyMoods } from './sky.js';
import { createAurora } from './aurora.js';
import { createAlpineMaterial } from './alpine.js';
import { enhanceMaterial } from './materials.js';
import { createConiferForest } from './conifer.js';
import { fbm } from './textures.js';
import { createBoulderGeometry, createSnowCapGeometry, boulderSpots, MAX_BOULDERS } from './boulders.js';
import { decorParams, resolveDecorSettings } from './decor-models.js';
import { addSnowSurfaceDetail, createValleyMist } from './snow-ground.js';
import { createDistantCabin, createBranchSnowfall, clearConifers } from './life-outdoor.js';
import { createFox } from './life-pets.js';
import { onSceneRender } from './life-common.js';
import { hiddenKeys } from './base-trees.js';
import { createSnowTufts } from './forest-tufts.js';

// Étoiles brillantes du dôme : magnitudes en loi de puissance (beaucoup de faibles, quelques
// brillantes à petite aigrette de diffusion), couleur selon la température (bleutées à orangées),
// scintillement discret au zénith, plus fort près de l'horizon (turbulence d'une plus grande épaisseur d'air).
const starVertex = `
  attribute float phase;
  attribute float magnitude;
  attribute vec3 tint;
  varying float brightness;
  varying vec3 vTint;
  varying float vSize;
  uniform float time;
  void main() {
    vec3 dir = normalize(position);
    float low = 1.0 - smoothstep(.05, .6, dir.y);
    float scint = .06 + .4 * low;
    float flicker = sin(time*(2.3 + fract(phase)*4.0) + phase) * .6 + sin(time*(5.1 + fract(phase*3.7)*3.0) + phase*2.0) * .4;
    brightness = magnitude * (1.0 + scint * flicker) * (1.0 - .6 * low);
    vTint = tint;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
    vSize = 2.0 + magnitude * 2.6;
    gl_PointSize = vSize;
  }
`;
const starFragment = `
  varying float brightness;
  varying vec3 vTint;
  varying float vSize;
  void main() {
    vec2 q = (gl_PointCoord - .5) * vSize;
    float r2 = dot(q, q);
    // Cœur ponctuel (étalé sur ~1 px) et halo de diffusion très faible pour les plus brillantes.
    float core = exp(-r2 * 1.1);
    float halo = exp(-r2 * .18) * .06 * smoothstep(.8, 1.6, brightness);
    float light = brightness * (core + halo);
    gl_FragColor = vec4(vTint * light * 2.2, 1.0);
  }
`;

// Hauteur visuelle du sol (coordonnées monde) : relief de collision + ondulations + collines lointaines.
// S'y ajoutent (toujours positifs : la neige qui tombe se pose sur snowGroundHeight, en dessous)
// des congères de 0,2 à 0,6 m et une remontée douce du sol vers les lisières de la clairière.
export function forestGroundHeight(x, z) {
  const far = Math.max(0, -z - 18) * .06;
  const ripples = (fbm(x * .18 + 50, -z * .18 + 50, [100, 100], 4, 3) - .5) * .25;
  const near = Math.min(1, Math.abs(z) * .1);
  const drifts = Math.max(0, fbm(x * .08 + 31, -z * .11 + 7, [80, 80], 3, 17) - .38) * 1.6;
  const rise = smoothRamp(Math.abs(x), 2.5, 13) * .55;
  return snowGroundHeight(x, z) + ripples * near + (drifts + rise) * near + far * fbm(x*.05+10, -z*.05+10, [40, 40], 3, 9) * 6;
}
function smoothRamp(v, a, b) { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }

// Tirage fixe 0..1 propre à l'arbre i (k : grandeur tirée).
function scatter(i, k) { const v = Math.sin((i + 1) * 91.3458 + k * 47.853) * 47453.5453; return v - Math.floor(v); }

// Cuvettes au pied des arbres (« tree wells ») : la couronne abrite le pied du tronc, la neige
// y reste plus basse. Profondeur (m, positive) au point x, z pour une liste d'arbres.
function treeWellDepth(x, z, trees) {
  let depth = 0;
  for (const tree of trees) {
    const dx = x - tree.x, dz = z - tree.z, radius = .85 * tree.scale;
    if (Math.abs(dx) > radius || Math.abs(dz) > radius) continue;
    const t = 1 - Math.min(1, Math.hypot(dx, dz) / radius);
    // Discrète (7 cm au plus) : plus profonde, la cuvette donnait l'impression d'un sapin enfoncé dans un fossé.
    depth = Math.max(depth, .07 * tree.scale * t * t * (3 - 2 * t));
  }
  return depth;
}

// Perspective aérienne étagée : brume dense et claire au pied (lumière lunaire diffusée), plus
// mince en altitude, pour que les crêtes enneigées se détachent du ciel au lieu d'y être noyées.
export function aerialPerspective(material, { lift = .6, from = 1, to = 15 } = {}) {
  const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', `#ifdef USE_FOG
        #ifdef FOG_EXP2
          float fogFactor = 1.0 - exp(- fogDensity * fogDensity * vFogDepth * vFogDepth);
        #else
          float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
        #endif
        float hazeLift = smoothstep(${from.toFixed(2)}, ${to.toFixed(2)}, vWorldPos.y);
        fogFactor *= mix(1.0, ${lift.toFixed(3)}, hazeLift);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * mix(1.25, 1.0, hazeLift), fogFactor);
      #endif`);
  };
  material.customProgramCacheKey = () => `${previousKey.call(material)}|aerial${lift}`;
  return material;
}

// Lissage 3 × 3 des hauteurs d'une grille : supprime les pics d'un seul sommet, qui formaient
// sur la crête des triangles effilés et sombres (le bruit avait plus de détail que la grille).
function smoothHeights(attribute, columns, rows, passes) {
  const next = new Float32Array(attribute.count);
  for (let pass = 0; pass < passes; pass++) {
    for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) {
      let sum = 0, weight = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || rr >= rows || cc < 0 || cc >= columns) continue;
        const w = dr || dc ? 1 : 4;
        sum += attribute.getY(rr * columns + cc) * w; weight += w;
      }
      next[r * columns + c] = sum / weight;
    }
    for (let i = 0; i < attribute.count; i++) attribute.setY(i, next[i]);
  }
}

// roughness : découpage des crêtes (1 = inchangé) ; règle la décroissance des octaves en
// conservant l'amplitude totale.
// detail : finesse de la grille (1 = complète ; qualité basse : ≈ 0,55, soit trois fois moins de triangles).
// summits : grands sommets [position 0..1, demi-largeur, surélévation] qui rythment la ligne de crête.
export function mountainGeometry(width, depth, peak, seed, roughness = 1, detail = 1, summits = []) {
  const gain = Math.min(.85, .5 * roughness);
  const sum = g => 1 + g + g*g + g**3 + g**4;
  const norm = sum(.5) / sum(gain);
  const segmentsX = Math.round(220 * detail), segmentsZ = Math.round(90 * detail);
  const geometry = new THREE.PlaneGeometry(width, depth, segmentsX, segmentsZ);
  geometry.rotateX(-Math.PI/2);
  const p = geometry.attributes.position;
  const hills = p.clone(), spires = p.clone();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const u = x / width + .5, v = z / depth + .5;
    // Bruit « ridged » : arêtes vives, vallées érodées. Cinq octaves : la sixième
    // (≈ 160 périodes sur la largeur) était plus fine que la grille de 220 segments.
    let h = 0, amp = 1, freq = 1, weight = 1;
    for (let o = 0; o < 5; o++) {
      const n = 1 - Math.abs(fbm(u * 4 * freq + seed, v * 2 * freq + seed, [400, 400], 2, seed + o) * 2 - 1);
      const r = n * n * weight;
      weight = Math.min(1, r * 2);
      h += r * amp; amp *= gain; freq *= 2.1;
    }
    h *= norm;
    const mask = Math.sin(Math.PI * Math.min(1, Math.max(0, v))) * (1 - Math.pow(Math.abs(u - .5) * 2, 4));
    const crest = summits.reduce((sum, [at, half, lift]) => sum + lift * Math.exp(-(((u - at) / half) ** 2)), 1);
    p.setY(i, Math.max(0, h * peak * mask * crest - 1));
    const roll = .68 + .23*Math.cos(u*14 + seed) + .09*Math.sin(u*29 + v*3);
    // Collines : assez hautes pour dépasser la lisière de la forêt (à .72 elles restaient cachées).
    hills.setY(i, (.16*h + roll) * peak * mask * 1.25 * (.6 + .4 * crest));
    const fault = fbm(u*8 + seed, v*5, [20, 20], 3, seed);
    const outcrops = Math.max(0, 1 - 2.6*Math.abs(Math.sin(u*19 + v*2 + seed + fault*2)));
    spires.setY(i, (.69*h + outcrops*(.55+.28*h))*peak*mask*crest);
  }
  for (const attribute of [p, hills, spires]) smoothHeights(attribute, segmentsX + 1, segmentsZ + 1, 2);
  geometry.computeVertexNormals();
  geometry.morphAttributes.position = [hills, spires];
  geometry.morphAttributes.normal = [hills, spires].map(position => {
    const surface = new THREE.BufferGeometry();
    surface.setIndex(geometry.index); surface.setAttribute('position', position); surface.computeVertexNormals();
    return surface.attributes.normal;
  });
  return geometry;
}


export function createForestScene(scene, { night = false, textures, quality = 'medium', seed = 0, hiddenBase = [] } = {}) {
  const fog = new THREE.FogExp2(skyMoods.night.fog, .025);
  scene.fog = fog;
  const hemisphere = new THREE.HemisphereLight(0x8fa8c8, 0x1a2230, .35);
  hemisphere.name = 'ambient-light';
  scene.add(hemisphere);
  const moonlight = new THREE.DirectionalLight(0xb8cdf0, 1.6);
  moonlight.name = 'moonlight';
  // Lune basse, à gauche et en retrait : lumière rasante qui modèle la neige et allonge les ombres vers nous.
  moonlight.position.set(-12, 7.5, -3.5); moonlight.castShadow = true;
  moonlight.shadow.mapSize.set(1024, 1024);
  moonlight.shadow.camera.left = -16; moonlight.shadow.camera.right = 16;
  moonlight.shadow.camera.top = 16; moonlight.shadow.camera.bottom = -16;
  moonlight.shadow.camera.far = 40;
  moonlight.shadow.bias = -.0004; moonlight.shadow.normalBias = .03;
  moonlight.shadow.radius = 3;
  scene.add(moonlight);

  const sky = createSky(scene, textures.moon());
  sky.material.uniforms.moonDirection.value.set(-.3, .36, -1).normalize();

  // Sol de neige : relief doux, congères au pied des arbres et micro-relief texturé.
  // Micro-relief en espace monde (rides de vent, congères, grain) et traces au sol seulement ;
  // paillettes, voile rasant et diffusion : voir materials.js.
  const snowSet = textures.pbr('snow', {}, [30, 30]);
  const makeSnow = tracks => addSnowSurfaceDetail(enhanceMaterial(new THREE.MeshStandardMaterial({
    ...snowSet, color: 0xdfe8f2, roughness: .9, normalScale: new THREE.Vector2(1.2, 1.2)
  }), { glints: 2.4 }), { tracks });
  const snowMaterial = makeSnow(true);
  const capMaterial = makeSnow(false);

  // Arbres : premier plan (collisions de neige) puis plusieurs rangées d'arrière-plan.
  const trees = [];
  for (let i = 0; i < 64; i++) {
    const side = i%2 ? 1 : -1;
    // Bouquets : les rangs sont rompus par des décalages propres à chaque arbre, surtout vers l'extérieur.
    const spread = Math.min(1, (i % 8) / 3);
    const x = side*((night ? 5 : 2.8)+(i%8)*.82+.55*Math.sin(i*3.1 + seed) + spread * (scatter(i, 2) - .35) * 1.3);
    const z = (night ? -6 : -2.5)-Math.floor(i/16)*4.5-(i%5)*.9 - scatter(i, 3) * 1.6;
    // Peuplement inégal : beaucoup de sujets moyens, quelques grands qui dominent, des jeunes au pied des autres.
    const draw = scatter(i, 1), young = i % 7 === 3 || i % 11 === 6;
    const scale = young ? .3 + .3 * draw : .72 + .62 * draw ** 1.6 + (draw > .86 ? .35 : 0);
    trees.push({ x, z, y: forestGroundHeight(x, z) - .05 - .3 * scale, scale, rotation: i*.7 + seed, seed: i + 1 + seed * 97 });
  }
  const backTrees = [];
  for (let i = 0; i < 180; i++) {
    const row = Math.floor(i / 45);
    const x = -38 + (i % 45) * 1.75 + Math.sin(i * 7.1 + seed) * .8 + (scatter(i, 4) - .5) * 1.4;
    const z = -22 - row * 4.5 - Math.abs(Math.sin(i * 3.3)) * 3 - scatter(i, 5) * 1.5;
    if (Math.abs(x) < 3 && row === 0 && night) continue;
    const scale = .8 + scatter(i, 6) ** 1.3 * 1.25;
    // Qualité basse : un arbre sur deux au fond, un peu plus grand pour garder la densité de la lisière.
    if (quality === 'low' && i % 2) continue;
    const grown = quality === 'low' ? scale * 1.14 : scale;
    backTrees.push({ x, z, y: forestGroundHeight(x, z) - .1 - .3 * grown, scale: grown, rotation: i, seed: 100 + i });
  }

  // Sol : relief, cuvettes au pied des troncs (le pied de l'arbre est au fond de la sienne) et
  // couleur de sommet : neige plus sombre et bleutée sous les couronnes, qui fond le bord de la
  // clairière dans la lisière au lieu d'une ligne nette entre neige claire et troncs noirs.
  // Qualité basse : grille du sol à 120 × 120 (30 k triangles au lieu de 65 k), le relief est très doux.
  const groundSegments = quality === 'low' ? 120 : 180;
  const groundGeometry = new THREE.PlaneGeometry(90, 90, groundSegments, groundSegments);
  const vertices = groundGeometry.attributes.position;
  // Grille de 5 m : chaque sommet ne consulte que les arbres des cases voisines.
  const CELL = 5, buckets = new Map(), cellKey = (cx, cz) => cx * 1000 + cz;
  for (const tree of [...trees, ...backTrees]) {
    const key = cellKey(Math.floor(tree.x / CELL), Math.floor(tree.z / CELL));
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(tree);
  }
  const nearby = [];
  const shade = new Float32Array(vertices.count * 3);
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), z = -vertices.getY(i);
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    nearby.length = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const bucket = buckets.get(cellKey(cx + a, cz + b));
      if (bucket) nearby.push(...bucket);
    }
    const well = treeWellDepth(x, z, nearby);
    vertices.setZ(i, forestGroundHeight(x, z) - well);
    let canopy = 0;
    for (const tree of nearby) {
      const dx = x - tree.x, dz = z - tree.z, reach = 2.2 * tree.scale;
      if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
      canopy += Math.exp(-(dx * dx + dz * dz) / (reach * reach * .35));
    }
    const k = Math.min(1, canopy * .45) * .28 + Math.min(1, well * 6) * .08;
    shade[i * 3] = 1 - k * 1.15; shade[i * 3 + 1] = 1 - k * .95; shade[i * 3 + 2] = 1 - k * .6;
  }
  groundGeometry.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  groundGeometry.computeVertexNormals();
  snowMaterial.vertexColors = true;
  aerialPerspective(snowMaterial, { lift: .7, from: 2, to: 9 });
  const ground = new THREE.Mesh(groundGeometry, snowMaterial);
  ground.name = 'snow-ground';
  ground.rotation.x = -Math.PI/2; ground.receiveShadow = true;
  const forest = createConiferForest({ textures, hidden: hiddenKeys(hiddenBase), stands: [
    { trees, quality, foreground: true, lite: quality === 'low' },
    // Le fond reste en géométrie basse hors haute qualité ; seule la qualité basse réduit aussi les essences.
    { trees: backTrees, quality: quality === 'high' ? 'medium' : 'low', lite: quality === 'low' }
  ] });
  scene.add(...forest.meshes, ground);
  // Couloir de la piste laissé libre (elle va de (0,55 ; 7,5) à la porte de la cabane).
  const tufts = createSnowTufts({ groundHeight: forestGroundHeight, count: quality === 'low' ? 30 : 70,
    clear: (x, z) => Math.abs(x - .55 + (7.5 - z) * .073) < 1.1 });
  scene.add(tufts);

  // Vie : une cabane habitée au bout de la clairière (fenêtres chaudes, fumée) et, de loin en
  // loin, un paquet de neige qui glisse d'une branche. Temps : celui du ciel (avancé à chaque image).
  const lifeTime = sky.material.uniforms.time;
  const hut = createDistantCabin(lifeTime, { quality });
  const hutX = night ? -4.6 : -3.2, hutZ = -27;
  hut.position.set(hutX, forestGroundHeight(hutX, hutZ) - .05, hutZ);
  hut.rotation.y = .38; hut.scale.setScalar(.85);
  clearConifers(scene, { minX: hutX - 2.8, maxX: hutX + 2.8, minZ: hutZ - 2.6, maxZ: hutZ + 2.6 });
  // Percée dans la lisière entre la caméra (≈ 0, 8) et la cabane : on aperçoit ses fenêtres
  // et sa lanterne au bout de la clairière au lieu d'un mur de sapins.
  for (let z = -13; z > hutZ; z -= 1.5) {
    const x = hutX * (8 - z) / (8 - hutZ), half = .9 + (z - -13) / (hutZ - -13) * .9;
    clearConifers(scene, { minX: x - half, maxX: x + half, minZ: z - .9, maxZ: z + .9 });
  }
  scene.add(hut);
  const dumpSources = trees.filter(t => t.z < -5 && t.z > -15).sort((a, b) => Math.abs(a.x) - Math.abs(b.x)).slice(0, 5)
    .map((t, i) => {
      const height = t.scale * 3.6;
      const x = t.x - Math.sign(t.x) * height * .16, z = t.z + height * .08;
      return { x, y: t.y + height * (.42 + .1 * (i % 3)), z, period: [14, 19, 23, 29, 17][i], groundY: forestGroundHeight(x, z) };
    });
  const branchSnow = createBranchSnowfall(lifeTime, dumpSources);
  scene.add(branchSnow);

  // Blocs de granit arrondis, à demi enfouis, coiffés d'une calotte de neige épaisse.
  const stoneSet = textures.pbr('stone', { tone: [.36, .35, .34], cells: 3, seed: 13 }, [1, 1]);
  const rockMaterial = enhanceMaterial(new THREE.MeshStandardMaterial({ ...stoneSet, roughness: .95 }), { snowCover: .3 });
  // Trois silhouettes de bloc (graines différentes) : les rochers ne sont plus des copies.
  const ROCK_VARIANTS = [21, 5, 38];
  const rockGeometries = ROCK_VARIANTS.map(seed => createBoulderGeometry({ detail: quality === 'low' ? 8 : 14, seed }));
  // Calotte de neige : reconstruite seulement si l'épaisseur (paramètre snowCover) change.
  function buildCap(rockGeometry, thickness) {
    const geometry = createSnowCapGeometry(rockGeometry, { thickness });
    // Même grain que le sol (texture de neige répétée 30 fois sur 90 m).
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * .006, uv.getY(i) * .006);
    return geometry;
  }
  // Un lot instancié par variante (capacité pour la densité maximale ; seuls `count` blocs
  // sont dessinés), regroupés sous les objets nommés « rocks » et « rocks-snow ».
  const rocks = new THREE.Group(), rockSnow = new THREE.Group();
  rocks.name = 'rocks'; rockSnow.name = 'rocks-snow';
  const rockBatches = rockGeometries.map(geometry => new THREE.InstancedMesh(geometry, rockMaterial, MAX_BOULDERS));
  const capBatches = rockGeometries.map(geometry => new THREE.InstancedMesh(buildCap(geometry, .2), capMaterial, MAX_BOULDERS));
  rocks.add(...rockBatches); rockSnow.add(...capBatches);
  // Pierres moyennes à demi enfouies (20 à 35 cm) : elles peuplent la clairière entre les blocs.
  const stoneGeometry = createBoulderGeometry({ detail: quality === 'low' ? 4 : 7, seed: 63 });
  const stones = new THREE.InstancedMesh(stoneGeometry, rockMaterial, 16), o = new THREE.Object3D();
  // Les pierres aussi gardent leur coussin de neige (sans lui, elles se lisaient comme des galets
  // posés sur la neige plutôt qu'à demi enfouis dessous).
  const stoneCaps = new THREE.InstancedMesh(buildCap(stoneGeometry, .26), capMaterial, 16);
  for (let i = 0; i < stones.count; i++) {
    const r = k => { const v = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
    const x = (r(1) * 2 - 1) * 10, z = -1.5 - r(2) * 17, s = .2 + r(3) * .17;
    o.position.set(x, forestGroundHeight(x, z) - s * .3, z);
    o.rotation.set((r(4) - .5) * .6, r(5) * 6.3, (r(6) - .5) * .6);
    o.scale.set(s * (1 + r(7) * .5), s * (.7 + r(8) * .4), s);
    o.updateMatrix(); stones.setMatrixAt(i, o.matrix); stoneCaps.setMatrixAt(i, o.matrix);
    stones.setColorAt(i, new THREE.Color().setScalar(.8 + r(9) * .35));
  }
  stones.castShadow = stones.receiveShadow = true;
  stones.computeBoundingSphere();
  stoneCaps.castShadow = stoneCaps.receiveShadow = true;
  stoneCaps.computeBoundingSphere();
  rocks.add(stones); rockSnow.add(stoneCaps);
  for (const batch of rockBatches) for (let k = 0; k < MAX_BOULDERS; k++) batch.setColorAt(k, new THREE.Color(1, 1, 1));
  // Teinte propre à chaque bloc (lichen, oxydation, grain plus ou moins clair).
  const rockTone = new THREE.Color();
  const t = new THREE.Object3D();
  // Matrice du bloc i : disposition d'origine (granit), puis allure de la base choisie.
  function placeRock(i, [x, z, s], id, scale) {
    s *= scale;
    const groundY = forestGroundHeight(x, z);
    t.position.set(x, groundY - s * .1, z);
    t.rotation.set(.07 * Math.sin(i * 2.3), i * 1.3, .06 * Math.cos(i * 1.7));
    t.scale.set(s * (1.15 + .25 * Math.sin(i * 3.1)), s * (.9 + .2 * Math.cos(i * 2.2)), s * (1 + .2 * Math.sin(i * 1.4)));
    t.updateMatrix();
    if (id === 'slate' || id === 'moraine') {
      t.matrix.decompose(t.position, t.quaternion, t.scale);
      if (id === 'slate') {
        // Dalle : écrasée puis posée d'après sa hauteur finale (assise à -0,28 dans le bloc
        // unitaire) : enfoncée d'un tiers environ, elle ne se réduit plus à une lamelle noyée.
        t.scale.multiply(new THREE.Vector3(1.7,.6,.92)); t.rotation.z = .08*Math.sin(i+1);
        t.position.y = groundY + t.scale.y * .17;
      } else {
        t.scale.multiply(new THREE.Vector3(.84,1.3,1.14)); t.rotation.y += i*.45;
      }
      t.updateMatrix();
    }
    const variant = i % rockBatches.length, slot = Math.floor(i / rockBatches.length);
    rockBatches[variant].setMatrixAt(slot, t.matrix); capBatches[variant].setMatrixAt(slot, t.matrix);
    const shade = .82 + .3 * (.5 + .5 * Math.sin(i * 5.3 + 1.1));
    rockTone.setRGB(shade * (1 + .05 * Math.sin(i * 2.9)), shade, shade * (1 - .05 * Math.sin(i * 2.9)));
    rockBatches[variant].setColorAt(slot, rockTone);
  }
  function layoutRocks(id, { density, scale, layout }) {
    const spots = boulderSpots({ density, layout });
    spots.forEach((spot, i) => placeRock(i, spot, id, scale));
    rockBatches.forEach((batch, variant) => {
      const cap = capBatches[variant];
      batch.count = cap.count = Math.max(0, Math.ceil((spots.length - variant) / rockBatches.length));
      batch.instanceMatrix.needsUpdate = cap.instanceMatrix.needsUpdate = true;
      if (batch.instanceColor) batch.instanceColor.needsUpdate = true;
      batch.computeBoundingSphere(); cap.computeBoundingSphere();
    });
  }
  layoutRocks('granite', { density: 1, scale: 1, layout: 'auto' });
  for (const batch of [...rockBatches, ...capBatches]) batch.castShadow = batch.receiveShadow = true;
  scene.add(rocks, rockSnow);
  // Ne refait que ce qui change : matrices (base, densité, taille, répartition), matériau
  // (base, teinte, neige) et calotte (épaisseur de neige).
  const rockState = { layout: 'granite|1|1|auto', look: 'granite|#ffffff|1', cap: 1 };
  const rockSnowUniform = rockMaterial.userData.enhanced.snowCover;
  function setRocks(id, params) {
    const visible = id !== 'none';
    rocks.visible = visible;
    rockSnow.visible = visible && params.snowCover > 0;
    if (!visible) return;
    const layoutKey = `${id}|${params.density}|${params.scale}|${params.layout}`;
    if (rockState.layout !== layoutKey) { layoutRocks(id, params); rockState.layout = layoutKey; }
    const lookKey = `${id}|${params.tint}|${params.snowCover}`;
    if (rockState.look !== lookKey) {
      rockMaterial.color.setHex({ granite: 0xffffff, slate: 0x9aa7b3, moraine: 0xcfbfa2 }[id]).multiply(new THREE.Color(params.tint));
      rockMaterial.roughness = id === 'moraine' ? .69 : .95;
      rockSnowUniform.value = .18 * params.snowCover;
      rockState.look = lookKey;
    }
    if (params.snowCover > 0 && rockState.cap !== params.snowCover) {
      capBatches.forEach((cap, variant) => {
        const previous = cap.geometry;
        cap.geometry = buildCap(rockGeometries[variant], .2 * params.snowCover);
        previous.dispose();
        cap.computeBoundingSphere();
      });
      rockState.cap = params.snowCover;
    }
  }
  // Étoiles brillantes au premier plan du dôme ; le champ stellaire fin est dans le ciel.
  const count = 320;
  const positions = new Float32Array(count*3), phases = new Float32Array(count), magnitudes = new Float32Array(count), tints = new Float32Array(count*3);
  let starSeed = 917;
  const starRandom = () => ((starSeed = (starSeed * 16807) % 2147483647) - 1) / 2147483646;
  const temperature = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const azimuth = starRandom() * Math.PI * 2;
    // Répartition uniforme sur la sphère (au-dessus de l'horizon).
    const elevation = Math.asin(.03 + starRandom() * .97);
    positions[i*3] = Math.cos(azimuth)*Math.cos(elevation)*60;
    positions[i*3+1] = Math.sin(elevation)*60;
    positions[i*3+2] = Math.sin(azimuth)*Math.cos(elevation)*60;
    phases[i] = starRandom() * 100;
    // Loi de puissance : la plupart très faibles, une poignée de brillantes.
    magnitudes[i] = .12 + Math.pow(starRandom(), 7) * 2.2;
    const t = starRandom();
    temperature.setRGB(...(t < .2 ? [.72, .82, 1] : t < .75 ? [.95, .95, 1] : t < .92 ? [1, .9, .74] : [1, .76, .55]));
    tints.set([temperature.r, temperature.g, temperature.b], i*3);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeometry.setAttribute('phase', new THREE.BufferAttribute(phases, 1));
  starGeometry.setAttribute('magnitude', new THREE.BufferAttribute(magnitudes, 1));
  starGeometry.setAttribute('tint', new THREE.BufferAttribute(tints, 3));
  const starMaterial = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } }, vertexShader: starVertex, fragmentShader: starFragment,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false
  });
  const stars = new THREE.Points(starGeometry, starMaterial);
  stars.frustumCulled = false; stars.renderOrder = -9; stars.name = 'stars';
  scene.add(stars);

  const { mesh: aurora, material: auroraMaterial } = createAurora();
  scene.add(aurora);

  // Brume basse derrière la dernière rangée d'arbres : sépare la forêt de l'horizon.
  const valleyMist = createValleyMist({ fog, time: auroraMaterial.uniforms.time, moonDirection: sky.material.uniforms.moonDirection.value });
  scene.add(valleyMist.mist);
  // Second voile, plus ténu, entre le premier plan et la lisière : la profondeur se lit d'un rang à l'autre.
  const groveMist = createValleyMist({ fog, time: auroraMaterial.uniforms.time, moonDirection: sky.material.uniforms.moonDirection.value,
    width: 90, height: 9, z: -20.6 });
  groveMist.mist.name = 'grove-mist'; groveMist.strength.base = .3;
  scene.add(groveMist.mist);

  // Forêt seule : une chaîne lointaine à arêtes vives (la nuit d'hiver a ses propres massifs).
  // Roche sombre sur les flancs raides, neige des crêtes et replats éclairée par la lune, brume
  // étagée : un relief lisible au lieu de collines vertes indistinctes sous l'aurore.
  let farRange = null;
  if (!night) {
    const farRock = createAlpineMaterial({ fog, haze: 1.25, treeLine: 3.6 });
    farRange = new THREE.Mesh(mountainGeometry(210, 40, 15, 7, 1.4, quality === 'low' ? .55 : 1,
      [[.33, .08, .3], [.45, .04, .15], [.66, .09, .4], [.8, .04, .25]]), farRock);
    farRange.name = 'far-range';
    farRange.position.set(0, -1, -84);
    scene.add(farRange);
  }

  const auroraTint = new THREE.Color();
  let fox = null; // renard, créé à la demande (réglage wildlife)
  function applySettings(rawSettings) {
    const settings = resolveDecorSettings(rawSettings);
    setRocks(settings.rockModel, decorParams(settings, 'rockModel'));
    const auroraParams = decorParams(settings, 'auroraModel');
    auroraMaterial.uniforms.reach.value = auroraParams.height;
    auroraMaterial.uniforms.auroraSpeed.value = auroraParams.speed;
    auroraMaterial.uniforms.primary.value.set(auroraParams.primary);
    auroraMaterial.uniforms.secondary.value.set(auroraParams.secondary);
    auroraMaterial.uniforms.style.value = { curtains: 0, arc: 1, ribbons: 2 }[settings.auroraModel];
    const mood = sky.setMood(settings.skyMood, settings.moonLight);
    sky.material.uniforms.starsOn.value = settings.stars ? { night: 1, dawn: 0, day: 0, blueHour: .08, dusk: 0 }[settings.skyMood] : 0;
    fog.color.setHex(mood.fog);
    farRange?.material.userData.setMood(settings.skyMood, settings.moonLight);
    auroraMaterial.uniforms.intensity.value = ({ night: .55, dawn: 0, day: 0, blueHour: .08, dusk: .015 }[settings.skyMood] ?? .55) * auroraParams.intensity;
    stars.visible = settings.stars && settings.skyMood === 'night';
    moonlight.color.setHex(mood.moonLight);
    moonlight.intensity = 2.1 * settings.moonLight * (settings.skyMood === 'night' ? 1 : settings.skyMood === 'day' ? 1.35 : .8);
    hemisphere.intensity = .1 + .26 * mood.ambient;
    // L'aurore verdit à peine la lumière du ciel : on le devine sur les ombres de la neige.
    const glow = settings.aurora === false ? 0 : Math.min(1, auroraMaterial.uniforms.intensity.value);
    hemisphere.color.setHex(0x8fa8c8).lerp(auroraTint.setRGB(.24, .52, .42), .3 * glow);
    // Renard (réglage wildlife) : construit à la première activation, dans la neige de la clairière.
    if (settings.wildlife && !fox) {
      fox = createFox();
      fox.group.position.set(-1.2, forestGroundHeight(-1.2, -1.6), -1.6); fox.group.rotation.y = .9;
      scene.add(fox.group);
      onSceneRender(scene, fox.group, () => { if (fox.group.visible) fox.update(sky.material.uniforms.time.value); });
    }
    if (fox) fox.group.visible = settings.wildlife;
  }

  // Sol qui s'affaisse (début d'accumulation, fonte) : rochers et sapins, plantés dans le manteau de
  // référence, restaient suspendus. Ils se découvrent de la hauteur enfouie, puis descendent avec la neige.
  function followSnow(rise) {
    tufts.position.y = Math.max(0, rise * .5);
    rocks.position.y = rockSnow.position.y = Math.min(0, rise + .1);
    stones.position.y = stoneCaps.position.y = Math.min(0, rise + .04) - rocks.position.y;
    for (const mesh of forest.meshes) mesh.position.y = Math.min(0, rise + .2);
  }

  return {
    followSnow, moonlight, aurora, auroraMaterial, stars, starMaterial, fog, sky, applySettings, valleyMist,
    snowObstacles: forest.snowObstacles, animateTrees: forest.animateTrees,
    setFootprints(on) { if (snowMaterial.userData.snowSurface) snowMaterial.userData.snowSurface.tracks.value = on ? 1 : 0; },
    setTreesVisible(value) { forest.setTreesVisible(value); branchSnow.material.visible = value; }, hut,
    dispose: forest.dispose
  };
}
