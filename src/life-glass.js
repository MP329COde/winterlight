import * as THREE from 'three';
import { prefilterCube } from './sky.js';
import { fireFlicker } from './fire-shader.js';

// ── Reflet de la pièce dans les vitres, la nuit ──────────────────────────────────────────
// Dehors il fait noir : chaque vitre renvoie faiblement l'intérieur éclairé (lampes, feu,
// guirlandes), d'autant plus qu'on la regarde de biais (Fresnel de Schlick, deux faces de verre).
// L'intérieur est capturé dans une petite carte cubique (256 px, HDR) depuis le centre de la
// pièce, une face par image et seulement de temps en temps (au chargement, puis toutes les
// 12 s) : aucune passe supplémentaire en régime courant. La carte est lue avec une correction de
// parallaxe par la boîte de la pièce (box projection) : le reflet du mur d'en face, du sapin ou de
// la lampe tombe à la bonne place sur la vitre quel que soit le point de vue. Le reflet s'ajoute
// (mélange additif) au paysage vu à travers le verre.
// Double vitrage : la seconde lame n'est jamais tout à fait parallèle, le reflet est dédoublé.
// Bas de vitre froid : buée qui floute le reflet, perles d'eau et quelques gouttes qui coulent.
// La même capture, préfiltrée, sert de reflet aux objets brillants (boules, laitons, verres).
const vertex = `
  varying vec3 vWorld, vNormal;
  varying vec2 vPane;
  void main() {
    vPane = uv;
    vec4 world = modelMatrix * vec4(position, 1.);
    vWorld = world.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;
const fragment = `
  uniform samplerCube envMap;
  uniform vec3 boxMin, boxMax, probe;
  uniform float strength, ready, time, flicker, mist;
  varying vec3 vWorld, vNormal;
  varying vec2 vPane; // mètres depuis le coin bas de la vitre
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  // Pente (xy) et présence (z) des perles d'eau d'une grille ; celles de la colonne glissent si run > 0.
  vec3 beads(vec2 p, float scale, float run) {
    vec2 q = p * scale; float column = floor(q.x);
    if (run > 0.) {
      // Une goutte retient sa course, puis file d'un coup.
      float t = time * (.03 + .05 * hash(vec2(column, 3.))) + hash(vec2(column, 7.)) * 9.;
      q.x += .16 * sin(p.y * 9. + column * 5.);
      q.y = q.y * .22 + t + .3 * sin(t * 6.28) / 6.28;
    }
    vec2 cell = floor(q), f = fract(q) - .5;
    f -= (vec2(hash(cell + 2.), hash(cell + 5.)) - .5) * .62;
    if (run > 0.) f.y *= 3.2;
    float r = .1 + .22 * hash(cell + 9.), d = length(f) / r;
    float on = step(run > 0. ? .8 : .62, hash(cell + 13.));
    return vec3(f / r, 1.) * on * step(d, 1.) * smoothstep(1., .8, d);
  }
  vec3 room(vec3 from, vec3 R, float lod) {
    // Parallaxe : point de la boîte de la pièce touché par le rayon réfléchi.
    vec3 t1 = (boxMax - from) / R, t2 = (boxMin - from) / R, tf = max(t1, t2);
    float d = max(0., min(min(tf.x, tf.y), tf.z));
    // Légère ondulation du verre étiré à l'ancienne.
    vec3 light = textureLod(envMap, from + R * d - probe + .004 * d * sin(from.yxy * vec3(3.1, 2.3, 4.7)), lod).rgb;
    // Ce qui est éclairé par les flammes vacille avec elles entre deux captures.
    float warm = smoothstep(.25, .8, (light.r - light.b) / max(light.r, .001));
    return light * (1. + .16 * flicker * warm);
  }
  void main() {
    vec3 V = normalize(vWorld - cameraPosition);
    vec3 N = normalize(vNormal);
    if (dot(N, V) > 0.) N = -N;
    vec3 R = reflect(V, N);
    float cosT = clamp(dot(-V, N), 0., 1.);
    // Deux interfaces verre/air (≈ 4 % chacune).
    // Le facteur est plafonné : vue presque dans son plan (paroi latérale d'une verrière), une vitre
    // deviendrait un miroir plein, soit une bande uniforme qui masquerait tout le paysage.
    float F = .075 + .925 * pow(1. - cosT, 5.);
    // Buée : bord irrégulier, plus haute par endroits ; elle diffuse le reflet.
    float fog = mist * (1. - smoothstep(.04, .5, vPane.y + (noise(vPane * 2.3) - .5) * .3 + (noise(vPane * 9.) - .5) * .06));
    vec3 env = room(vWorld, R, fog * 4.) * .62;
    env += room(vWorld, normalize(R + vec3(.009, .012, .009)), fog * 4. + .7) * .38;
    float gain = min(F * strength, .6);
    // La buée diffuse la lumière de toute la pièce, même vue de face.
    env = mix(env, textureLod(envMap, N, 6.).rgb, fog * .5);
    gain = mix(gain, .5, fog * .6);
    // Gouttes : petites lentilles, point brillant en haut et liseré clair en bas (image renversée).
    vec3 drop = beads(vPane, 60., 0.) * smoothstep(.1, .5, fog);
    vec3 run = beads(vPane, 17., 1.) * mist * smoothstep(1.6, .4, vPane.y);
    if (run.z > drop.z) drop = run;
    float near = drop.z * (1. - smoothstep(3., 12., length(vWorld - cameraPosition)));
    if (near > .01) {
      vec3 around = textureLod(envMap, N, 5.).rgb + textureLod(envMap, R, 6.).rgb;
      float spot = smoothstep(.45, .1, length(drop.xy - vec2(-.25, .4))), rim = smoothstep(.5, 1., length(drop.xy)) * step(drop.y, 0.);
      env = mix(env, around * (.12 + 1.6 * spot + .35 * rim), near);
      gain = mix(gain, .6, near);
    }
    gl_FragColor = vec4(env * gain * ready, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// Copie adoucie d'une carte cubique : une ampoule n'y couvre que quelques pixels très lumineux et
// paraîtrait carrée sur une boule polie. Noyau rond de seize points, pics de lumière plafonnés.
function createSoftener(size) {
  const target = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType });
  const material = new THREE.ShaderMaterial({
    uniforms: { envMap: { value: null }, radius: { value: 1.1 / size } }, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `
      uniform samplerCube envMap; uniform float radius; varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir), t = normalize(cross(d, abs(d.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.))), b = cross(d, t);
        vec3 sum = vec3(0.); float total = 0.;
        for (int i = 0; i < 16; i++) {
          float k = (float(i) + .5) / 16., a = float(i) * 2.39996, w = exp(-2.2 * k);
          sum += w * min(textureCube(envMap, d + (t * cos(a) + b * sin(a)) * sqrt(k) * radius).rgb, vec3(24.)); total += w;
        }
        gl_FragColor = vec4(sum / total, 1.);
      }`
  });
  const room = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), material), scene = new THREE.Scene().add(room);
  // Sources posées seulement dans l'environnement des objets (jamais dans les vitres) : une boîte à
  // lumière chaude, une froide, une haute et quelques points. Elles dessinent les éclats.
  const sources = [];
  const addSource = (geometry, color, power, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    mesh.position.set(x, y, z).normalize().multiplyScalar(.8); mesh.lookAt(0, 0, 0); scene.add(mesh); sources.push(mesh);
  };
  addSource(new THREE.PlaneGeometry(.13, .46), 0xffd0a0, 11, .7, .25, .65);
  addSource(new THREE.PlaneGeometry(.11, .46), 0xa8c4ff, 7, -.8, .25, .55);
  addSource(new THREE.PlaneGeometry(.42, .1), 0xffe2c0, 8, -.15, .75, .6);
  for (let i = 0; i < 24; i++) addSource(new THREE.SphereGeometry(.015, 8, 6), 0xffb45c, 14,
    Math.sin(i * 2.39996), .05 + (i % 6) * .11, Math.cos(i * 2.39996));
  const camera = new THREE.CubeCamera(.1, 5, target);
  return {
    apply(renderer, cube) {
      material.uniforms.envMap.value = cube;
      const previous = renderer.getRenderTarget(), autoClear = renderer.autoClear;
      renderer.autoClear = true;
      try { camera.update(renderer, scene); } finally { renderer.autoClear = autoClear; renderer.setRenderTarget(previous); }
      return target.texture;
    },
    dispose() { target.dispose(); material.dispose(); room.geometry.dispose(); for (const m of sources) { m.geometry.dispose(); m.material.dispose(); } }
  };
}

export function createGlassReflections(scene, { box, probe, strength = 3, size = 256, enabled = true, closure = [], mist = 1, objects = true }) {
  // Parois que la caméra ne voit jamais (mur derrière le spectateur, plafond absent) : la pièce
  // n'est modélisée que dans le champ. Elles n'existent que pendant la capture, pour que la vitre
  // renvoie un intérieur fermé et éclairé plutôt que le vide derrière la caméra.
  // Une entrée { lamp: [x, y, z] } est une lampe allumée derrière le spectateur (applique,
  // lampadaire) : c'est surtout elle que l'on voit briller dans une vitre la nuit.
  const lampMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .55, .24).multiplyScalar(5) });
  const hidden = closure.map(({ lamp, radius = .13, size: [w, h] = [], position, rotation = [0, 0, 0], color = 0x8a7660 }) => {
    if (lamp) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 10), lampMaterial);
      bulb.position.set(...lamp); bulb.visible = false; bulb.name = 'reflection-lamp'; bulb.raycast = () => {};
      scene.add(bulb);
      return bulb;
    }
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color, roughness: .9 }));
    wall.position.set(...position); wall.rotation.set(...rotation); wall.visible = false;
    wall.name = 'reflection-closure'; wall.raycast = () => {};
    scene.add(wall);
    return wall;
  });
  const target = new THREE.WebGLCubeRenderTarget(size, {
    type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter
  });
  const cubeCamera = new THREE.CubeCamera(.05, 60, target);
  cubeCamera.position.set(...probe);
  cubeCamera.name = 'glass-reflection-probe';
  scene.add(cubeCamera);
  const uniforms = {
    envMap: { value: target.texture }, boxMin: { value: new THREE.Vector3(...box.min) }, boxMax: { value: new THREE.Vector3(...box.max) },
    probe: { value: new THREE.Vector3(...probe) }, strength: { value: strength }, ready: { value: 0 },
    time: { value: 0 }, flicker: { value: 0 }, mist: { value: mist }
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: vertex, fragmentShader: fragment,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
  // Une vitre ne renvoie la pièce que de son côté : vue de derrière, la couche plaquait les lampes sur les carreaux.
  const paneMaterial = new THREE.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader: fragment,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide });
  const layers = [];
  let renderer = null, face = 6, nextRefresh = .6, refreshes = 0, frame = 0, active = enabled;
  const now = () => (globalThis.performance?.now?.() ?? Date.now()) / 1000;
  const start = now();

  // Objets brillants : ils renvoient la vraie pièce (feu, fenêtre, guirlandes) au lieu de
  // l'environnement générique. Les surfaces mates gardent l'éclairage d'ambiance d'origine.
  let prefiltered = null, softener = null;
  const shiny = surface => surface.isMeshStandardMaterial && surface.roughness <= .65 &&
    (surface.metalness >= .2 || surface.clearcoat >= .3 || surface.transmission > 0);
  const shareWithObjects = () => {
    prefiltered = prefilterCube(renderer, (softener ??= createSoftener(size)).apply(renderer, target.texture), prefiltered);
    scene.traverse(object => {
      for (const surface of [object.material].flat()) {
        if (surface && !surface.envMap && shiny(surface)) surface.envMap = prefiltered.texture;
      }
    });
  };

  // Capture d'une face, hors du rendu principal (entre deux images) : les passes de
  // post-traitement ont alors tout restauré (matériaux, visibilités, cibles).
  const captureFace = () => {
    if (!renderer || cubeCamera.parent !== scene) return;
    if (cubeCamera.coordinateSystem !== renderer.coordinateSystem) {
      cubeCamera.coordinateSystem = renderer.coordinateSystem;
      cubeCamera.updateCoordinateSystem();
    }
    cubeCamera.updateMatrixWorld(true);
    const shadows = renderer.shadowMap, autoUpdate = shadows.autoUpdate, needsUpdate = shadows.needsUpdate;
    const previousTarget = renderer.getRenderTarget(), previousFace = renderer.getActiveCubeFace();
    const previousLevel = renderer.getActiveMipmapLevel(), autoClear = renderer.autoClear;
    const visible = layers.map(layer => layer.visible);
    // Ciel masqué pendant la capture : la nuit, ce que la vitre renvoie, ce sont les lumières de la
    // pièce. Le dôme du ciel (gris-bleu clair au crépuscule), vu à travers les autres vitres puis
    // projeté sur la boîte de la pièce, s'étalait sinon en voile gris uniforme sur le paysage.
    const skies = scene.children.filter(object => object.name === 'sky' && object.visible);
    try {
      skies.forEach(sky => { sky.visible = false; });
      layers.forEach(layer => { layer.visible = false; });
      hidden.forEach(wall => { wall.visible = true; });
      shadows.autoUpdate = false; shadows.needsUpdate = false;
      renderer.autoClear = true;
      renderer.setRenderTarget(target, face);
      renderer.render(scene, cubeCamera.children[face]);
    } finally {
      skies.forEach(sky => { sky.visible = true; });
      layers.forEach((layer, i) => { layer.visible = visible[i]; });
      hidden.forEach(wall => { wall.visible = false; });
      shadows.autoUpdate = autoUpdate; shadows.needsUpdate = needsUpdate;
      renderer.autoClear = autoClear;
      renderer.setRenderTarget(previousTarget, previousFace, previousLevel);
    }
    if (++face === 6) { uniforms.ready.value = 1; if (objects) shareWithObjects(); }
  };
  const schedule = globalThis.requestAnimationFrame?.bind(globalThis);
  let pending = false;
  const pump = () => {
    pending = false;
    if (cubeCamera.parent !== scene) { target.dispose(); prefiltered?.dispose(); softener?.dispose(); return; }
    if (face < 6) captureFace();
    if (face < 6) { pending = true; schedule(pump); }
  };

  return {
    material, uniforms,
    // Couche de reflet posée juste devant une vitre (enfant de la vitre : masquée avec elle).
    addPane(pane, width, height, offset = .004) {
      const layer = new THREE.Mesh(new THREE.PlaneGeometry(width, height), paneMaterial);
      const uv = layer.geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width, uv.getY(i) * height);
      layer.position.z = offset; layer.name = 'glass-reflection';
      layer.userData.noAO = true; layer.renderOrder = 3; layer.raycast = () => {};
      layer.castShadow = layer.receiveShadow = false;
      layer.visible = active;
      pane.add(layer); layers.push(layer);
      return layer;
    },
    addMesh(mesh) { mesh.material = material; mesh.userData.noAO = true; layers.push(mesh); mesh.visible = active; return mesh; },
    setEnabled(value) { active = value; layers.forEach(layer => { layer.visible = value; }); },
    // Appelé avant chaque rendu de la scène (scene.onBeforeRender) : mémorise le moteur de
    // rendu et déclenche une nouvelle capture de temps en temps.
    update(r, seconds = now() - start, loop) {
      renderer = r;
      uniforms.time.value = seconds; uniforms.flicker.value = fireFlicker(seconds, loop);
      if (!active || !schedule || ++frame < 3) return;
      const t = now() - start;
      if (face === 6 && t > nextRefresh) {
        face = 0; refreshes++;
        // Textures chargées progressivement : captures rapprochées au début.
        nextRefresh = t + (refreshes < 4 ? 1.5 * refreshes : 12);
      }
      if (face < 6 && !pending) { pending = true; schedule(pump); }
    },
    dispose() { target.dispose(); prefiltered?.dispose(); softener?.dispose(); material.dispose(); paneMaterial.dispose(); }
  };
}
