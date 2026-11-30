import * as THREE from 'three';

// ── Reflet de la pièce dans les vitres, la nuit ──────────────────────────────────────────
// Dehors il fait noir : chaque vitre renvoie faiblement l'intérieur éclairé (lampes, feu,
// guirlandes), d'autant plus qu'on la regarde de biais (Fresnel de Schlick, deux faces de verre).
// L'intérieur est capturé dans une petite carte cubique (256 px, HDR) depuis le centre de la
// pièce, une face par image et seulement de temps en temps (au chargement, puis toutes les
// 12 s) : aucune passe supplémentaire en régime courant. La carte est lue avec une correction de
// parallaxe par la boîte de la pièce (box projection) : le reflet du mur d'en face, du sapin ou de
// la lampe tombe à la bonne place sur la vitre quel que soit le point de vue. Le reflet s'ajoute
// (mélange additif) au paysage vu à travers le verre.
const vertex = `
  varying vec3 vWorld, vNormal;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.);
    vWorld = world.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }`;
const fragment = `
  uniform samplerCube envMap;
  uniform vec3 boxMin, boxMax, probe;
  uniform float strength, ready;
  varying vec3 vWorld, vNormal;
  void main() {
    vec3 V = normalize(vWorld - cameraPosition);
    vec3 N = normalize(vNormal);
    if (dot(N, V) > 0.) N = -N;
    vec3 R = reflect(V, N);
    // Parallaxe : point de la boîte de la pièce touché par le rayon réfléchi.
    vec3 t1 = (boxMax - vWorld) / R, t2 = (boxMin - vWorld) / R;
    vec3 tf = max(t1, t2);
    float d = max(0., min(min(tf.x, tf.y), tf.z));
    vec3 dir = vWorld + R * d - probe;
    float cosT = clamp(dot(-V, N), 0., 1.);
    // Deux interfaces verre/air (≈ 4 % chacune) ; légère ondulation du verre étiré à l'ancienne.
    // Le facteur est plafonné : vue presque dans son plan (paroi latérale d'une verrière), une vitre
    // deviendrait un miroir plein, soit une bande uniforme qui masquerait tout le paysage.
    float F = .075 + .925 * pow(1. - cosT, 5.);
    vec3 env = textureCube(envMap, dir + .004 * d * sin(vWorld.yxy * vec3(3.1, 2.3, 4.7))).rgb;
    gl_FragColor = vec4(env * min(F * strength, .6) * ready, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function createGlassReflections(scene, { box, probe, strength = 3, size = 256, enabled = true, closure = [] }) {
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
    probe: { value: new THREE.Vector3(...probe) }, strength: { value: strength }, ready: { value: 0 }
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: vertex, fragmentShader: fragment,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide
  });
  const layers = [];
  let renderer = null, face = 6, nextRefresh = .6, refreshes = 0, frame = 0, active = enabled;
  const now = () => (globalThis.performance?.now?.() ?? Date.now()) / 1000;
  const start = now();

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
    if (++face === 6) uniforms.ready.value = 1;
  };
  const schedule = globalThis.requestAnimationFrame?.bind(globalThis);
  let pending = false;
  const pump = () => {
    pending = false;
    if (cubeCamera.parent !== scene) { target.dispose(); return; }
    if (face < 6) captureFace();
    if (face < 6) { pending = true; schedule(pump); }
  };

  return {
    material, uniforms,
    // Couche de reflet posée juste devant une vitre (enfant de la vitre : masquée avec elle).
    addPane(pane, width, height, offset = .004) {
      const layer = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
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
    update(r) {
      renderer = r;
      if (!active || !schedule || ++frame < 3) return;
      const t = now() - start;
      if (face === 6 && t > nextRefresh) {
        face = 0; refreshes++;
        // Textures chargées progressivement : captures rapprochées au début.
        nextRefresh = t + (refreshes < 4 ? 1.5 * refreshes : 12);
      }
      if (face < 6 && !pending) { pending = true; schedule(pump); }
    },
    dispose() { target.dispose(); material.dispose(); }
  };
}
