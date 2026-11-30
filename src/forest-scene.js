import * as THREE from 'three';
import { snowGroundHeight } from './snow.js';
import { createSky, skyMoods } from './sky.js';
import { enhanceMaterial, glintUniforms } from './materials.js';
import { createConiferForest } from './conifer.js';
import { fbm } from './textures.js';
import { createBoulderGeometry, createSnowCapGeometry, boulderSpots, MAX_BOULDERS } from './boulders.js';
import { decorParams, resolveDecorSettings } from './decor-models.js';

// Aurore : rideaux à rayons verticaux, bord inférieur net, émission HDR (vert de l'oxygène
// à 557,7 nm en bas, rouge-violet de l'azote en altitude).
const auroraVertex = `
  varying vec2 uv0;
  void main() {
    uv0 = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
  }
`;
const auroraFragment = `
  varying vec2 uv0;
  uniform float time;
  uniform float intensity;
  uniform int style;
  // Modèle d'aurore : vitesse d'ondulation, teintes du bas (primary) et du haut (secondary).
  uniform float auroraSpeed;
  uniform vec3 primary, secondary;
  #define T (time * auroraSpeed)
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  float noise(float x) { float i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(hash(i), hash(i+1.0), f); }
  float curtain(vec2 uv, float offset, float speed) {
    float x = uv.x * 3.0 + offset;
    float base = .22 + .14*sin(x*1.7 + T*speed) + .07*sin(x*4.3 - T*speed*1.6) + .04*noise(x*9.0 + T*.2);
    float y = uv.y - base;
    float edge = smoothstep(-.015, .02, y) * exp(-max(y, 0.0) * 3.2);
    float rays = .45 + .55*noise(uv.x*180.0 + offset*30.0 + T*.6) * noise(uv.x*47.0 - T*.3);
    return edge * rays;
  }
  void main() {
    vec2 uv = uv0;
    if (style == 2) uv = vec2(uv.x*1.4, uv.y + .06*sin(uv.x*27.0+T*.09));
    float a = curtain(uv, 0.0, .11) + .7*curtain(uv, 2.7, .08) + .45*curtain(uv, 5.1, .13);
    if (style == 1) {
      float arc = uv.y - .38 + .9*(uv.x-.5)*(uv.x-.5) - .014*sin(T*.12);
      a = .83*exp(-abs(arc)*15.0) * (.8+.2*noise(uv.x*66.0+T*.1));
    }
    float fade = smoothstep(0.0, .15, uv0.x) * (1.0 - smoothstep(.85, 1.0, uv0.x)) * (1.0 - smoothstep(.75, 1.0, uv0.y));
    vec3 green = vec3(.12, 1.0, .45);
    vec3 violet = vec3(.55, .12, .65);
    vec3 color = mix(green * primary, violet * secondary, smoothstep(.35, .8, uv0.y));
    if (style == 2) color = mix(vec3(.69,.12,.48) * primary,vec3(.22,.15,.65) * secondary,uv0.y);
    gl_FragColor = vec4(color * a * fade * .55 * intensity, 1.0);
  }
`;

const starVertex = `
  attribute float phase;
  attribute float magnitude;
  varying float brightness;
  uniform float time;
  void main() {
    brightness = magnitude * (.7 + .3*sin(time*(1.1 + fract(phase)*2.0) + phase));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
    gl_PointSize = 1.5 + magnitude * 1.8;
  }
`;
const starFragment = `
  varying float brightness;
  void main() {
    float d = length(gl_PointCoord - .5);
    float core = exp(-d*d*40.0);
    gl_FragColor = vec4(vec3(.85,.92,1.0) * brightness * 3.0 * core, core);
  }
`;

// Hauteur visuelle du sol (coordonnées monde) : relief de collision + ondulations + collines lointaines.
export function forestGroundHeight(x, z) {
  const far = Math.max(0, -z - 18) * .06;
  const ripples = (fbm(x * .18 + 50, -z * .18 + 50, [100, 100], 4, 3) - .5) * .25;
  return snowGroundHeight(x, z) + ripples * Math.min(1, Math.abs(z) * .1) + far * fbm(x*.05+10, -z*.05+10, [40, 40], 3, 9) * 6;
}

export function createForestScene(scene, { night = false, textures, quality = 'medium', seed = 0 } = {}) {
  const fog = new THREE.FogExp2(skyMoods.night.fog, .025);
  scene.fog = fog;
  const hemisphere = new THREE.HemisphereLight(0x8fa8c8, 0x1a2230, .35);
  scene.add(hemisphere);
  const moonlight = new THREE.DirectionalLight(0xb8cdf0, 1.6);
  moonlight.position.set(-7, 12, 4); moonlight.castShadow = true;
  moonlight.shadow.mapSize.set(1024, 1024);
  moonlight.shadow.camera.left = -16; moonlight.shadow.camera.right = 16;
  moonlight.shadow.camera.top = 16; moonlight.shadow.camera.bottom = -16;
  moonlight.shadow.camera.far = 40;
  moonlight.shadow.bias = -.0004; moonlight.shadow.normalBias = .03;
  moonlight.shadow.radius = 3;
  scene.add(moonlight);

  const sky = createSky(scene, textures.moon());
  sky.material.uniforms.moonDirection.value.set(-.32, .3, -1).normalize();

  // Sol de neige : relief doux, congères au pied des arbres et micro-relief texturé.
  const snowSet = textures.pbr('snow', {}, [30, 30]);
  const snowMaterial = enhanceMaterial(new THREE.MeshStandardMaterial({
    ...snowSet, color: 0xdfe8f2, roughness: .9, normalScale: new THREE.Vector2(1.2, 1.2)
  }), { glints: 1 });
  const groundGeometry = new THREE.PlaneGeometry(90, 90, 180, 180);
  const vertices = groundGeometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    vertices.setZ(i, forestGroundHeight(vertices.getX(i), -vertices.getY(i)));
  }
  groundGeometry.computeVertexNormals();
  const ground = new THREE.Mesh(groundGeometry, snowMaterial);
  ground.name = 'snow-ground';
  ground.rotation.x = -Math.PI/2; ground.receiveShadow = true;

  // Arbres : premier plan (collisions de neige) puis plusieurs rangées d'arrière-plan.
  const trees = [];
  for (let i = 0; i < 64; i++) {
    const side = i%2 ? 1 : -1;
    const x = side*((night ? 5 : 2.8)+(i%8)*.82+.55*Math.sin(i*3.1 + seed));
    const z = (night ? -6 : -2.5)-Math.floor(i/16)*4.5-(i%5)*.9;
    const scale = .65+Math.abs(Math.sin(i*2.17 + seed * .4))*.8;
    trees.push({ x, z, y: forestGroundHeight(x, z) - .05, scale, rotation: i*.7 + seed, seed: i + 1 + seed * 97 });
  }
  const backTrees = [];
  for (let i = 0; i < 180; i++) {
    const row = Math.floor(i / 45);
    const x = -38 + (i % 45) * 1.75 + Math.sin(i * 7.1 + seed) * .8;
    const z = -22 - row * 4.5 - Math.abs(Math.sin(i * 3.3)) * 3;
    if (Math.abs(x) < 3 && row === 0 && night) continue;
    backTrees.push({ x, z, y: forestGroundHeight(x, z) - .1, scale: 1.1 + Math.abs(Math.sin(i * 1.9)) * .9, rotation: i, seed: 100 + i });
  }
  const forest = createConiferForest({ textures, stands: [
    { trees, quality, foreground: true },
    { trees: backTrees, quality: quality === 'high' ? 'medium' : 'low' }
  ] });
  scene.add(...forest.meshes, ground);

  // Blocs de granit arrondis, à demi enfouis, coiffés d'une calotte de neige épaisse.
  const stoneSet = textures.pbr('stone', { tone: [.36, .35, .34], cells: 3, seed: 13 }, [1, 1]);
  const rockMaterial = enhanceMaterial(new THREE.MeshStandardMaterial({ ...stoneSet, roughness: .95 }), { snowCover: .3 });
  const rockGeometry = createBoulderGeometry({ detail: quality === 'low' ? 8 : 14 });
  // Calotte de neige : reconstruite seulement si l'épaisseur (paramètre snowCover) change.
  function buildCap(thickness) {
    const geometry = createSnowCapGeometry(rockGeometry, { thickness });
    // Même grain que le sol (texture de neige répétée 30 fois sur 90 m).
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * .006, uv.getY(i) * .006);
    return geometry;
  }
  const capGeometry = buildCap(.2);
  // Capacité pour la densité maximale ; seuls `count` blocs sont dessinés (9 par défaut).
  const rocks = new THREE.InstancedMesh(rockGeometry, rockMaterial, MAX_BOULDERS);
  const rockSnow = new THREE.InstancedMesh(capGeometry, snowMaterial, MAX_BOULDERS);
  rocks.name = 'rocks'; rockSnow.name = 'rocks-snow';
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
    rocks.setMatrixAt(i, t.matrix); rockSnow.setMatrixAt(i, t.matrix);
  }
  function layoutRocks(id, { density, scale, layout }) {
    const spots = boulderSpots({ density, layout });
    spots.forEach((spot, i) => placeRock(i, spot, id, scale));
    rocks.count = rockSnow.count = spots.length;
    rocks.instanceMatrix.needsUpdate = rockSnow.instanceMatrix.needsUpdate = true;
    rocks.computeBoundingSphere(); rockSnow.computeBoundingSphere();
  }
  layoutRocks('granite', { density: 1, scale: 1, layout: 'auto' });
  rocks.castShadow = rocks.receiveShadow = true;
  rockSnow.castShadow = rockSnow.receiveShadow = true;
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
      rockSnowUniform.value = .3 * params.snowCover;
      rockState.look = lookKey;
    }
    if (params.snowCover > 0 && rockState.cap !== params.snowCover) {
      const previous = rockSnow.geometry;
      rockSnow.geometry = buildCap(.2 * params.snowCover);
      previous.dispose();
      rockSnow.computeBoundingSphere();
      rockState.cap = params.snowCover;
    }
  }
  // Étoiles brillantes au premier plan du dôme ; le champ stellaire fin est dans le ciel.
  const count = 260;
  const positions = new Float32Array(count*3), phases = new Float32Array(count), magnitudes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const azimuth = ((i*73) % 360) * Math.PI/180 + i*.013;
    const elevation = .12 + Math.pow(((i*47) % 149)/149, .8) * 1.3;
    positions[i*3] = Math.cos(azimuth)*Math.cos(elevation)*60;
    positions[i*3+1] = Math.sin(elevation)*60;
    positions[i*3+2] = Math.sin(azimuth)*Math.cos(elevation)*60;
    phases[i] = i*1.73;
    magnitudes[i] = .25 + Math.pow(((i*31) % 97)/97, 4) * 1.4;
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeometry.setAttribute('phase', new THREE.BufferAttribute(phases, 1));
  starGeometry.setAttribute('magnitude', new THREE.BufferAttribute(magnitudes, 1));
  const starMaterial = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } }, vertexShader: starVertex, fragmentShader: starFragment,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false
  });
  const stars = new THREE.Points(starGeometry, starMaterial);
  stars.frustumCulled = false; stars.renderOrder = -9;
  scene.add(stars);

  const auroraMaterial = new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 }, intensity: { value: 1 }, style: { value: 0 }, auroraSpeed: { value: 1 },
      primary: { value: new THREE.Color(1, 1, 1) }, secondary: { value: new THREE.Color(1, 1, 1) }
    }, vertexShader: auroraVertex, fragmentShader: auroraFragment,
    // Dessinée avec le ciel, avant les objets opaques (le mélange additif reste actif) : les montagnes,
    // dessinées ensuite, la masquent. En transparence, elle passait devant la chaîne la plus lointaine,
    // teintait la roche en vert et n'en laissait dépasser que des éclats sombres sur la crête.
    transparent: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false
  });
  const aurora = new THREE.Mesh(new THREE.PlaneGeometry(110, 30, 1, 1), auroraMaterial);
  aurora.position.set(4, 16, -55); aurora.rotation.x = .25;
  aurora.renderOrder = -8; aurora.userData.noAO = true;
  scene.add(aurora);

  // Hauteur de l'aurore : le voile s'étire vers le haut, son bord inférieur reste en place.
  const auroraBase = { y: aurora.position.y, z: aurora.position.z, half: 15 };
  function applySettings(rawSettings) {
    const settings = resolveDecorSettings(rawSettings);
    setRocks(settings.rockModel, decorParams(settings, 'rockModel'));
    const auroraParams = decorParams(settings, 'auroraModel');
    aurora.scale.y = auroraParams.height;
    aurora.position.y = auroraBase.y + auroraBase.half * (auroraParams.height - 1) * Math.cos(aurora.rotation.x);
    aurora.position.z = auroraBase.z - auroraBase.half * (auroraParams.height - 1) * Math.sin(aurora.rotation.x);
    auroraMaterial.uniforms.auroraSpeed.value = auroraParams.speed;
    auroraMaterial.uniforms.primary.value.set(auroraParams.primary);
    auroraMaterial.uniforms.secondary.value.set(auroraParams.secondary);
    auroraMaterial.uniforms.style.value = { curtains: 0, arc: 1, ribbons: 2 }[settings.auroraModel];
    const mood = sky.setMood(settings.skyMood, settings.moonLight);
    sky.material.uniforms.starsOn.value = settings.stars ? { night: 1, blueHour: .08, dusk: 0 }[settings.skyMood] : 0;
    fog.color.setHex(mood.fog);
    auroraMaterial.uniforms.intensity.value = ({ night: .55, blueHour: .08, dusk: .015 }[settings.skyMood] ?? .55) * auroraParams.intensity;
    stars.visible = settings.stars && settings.skyMood === 'night';
    moonlight.color.setHex(mood.moonLight);
    moonlight.intensity = 1.6 * settings.moonLight * (settings.skyMood === 'night' ? 1 : .8);
    hemisphere.intensity = .12 + .3 * mood.ambient;
    glintUniforms.glintDirection.value.copy(moonlight.position).normalize();
    glintUniforms.glintStrength.value = settings.moonLight;
  }

  return {
    moonlight, aurora, auroraMaterial, stars, starMaterial, fog, sky, applySettings,
    snowObstacles: forest.snowObstacles, animateTrees: forest.animateTrees, setTreesVisible: forest.setTreesVisible,
    dispose: forest.dispose
  };
}
