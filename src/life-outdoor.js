import * as THREE from 'three';
import { createChimneySmoke } from './life-common.js';

// ── Cabane lointaine : fenêtres allumées et fumée de cheminée ───────────────────────────
// Quelqu'un habite la forêt : petite maison de rondins au bout de la clairière, deux fenêtres
// chaudes (émission HDR, le halo vient du bloom) et un panache de fumée bleuté qui dérive.
// Repère : pied de la façade en y = 0, façade vers +z.
function cabinMaterials() {
  return {
    wall: new THREE.MeshStandardMaterial({ color: 0x3b2a1d, roughness: .92 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x2a1e16, roughness: .9 }),
    snow: new THREE.MeshStandardMaterial({ color: 0xdfe8f2, roughness: .88 }),
    stone: new THREE.MeshStandardMaterial({ color: 0x4a4846, roughness: .95 }),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .42, .12).multiplyScalar(2.2) }),
    light: new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .6, .28), transparent: true, opacity: .5,
      depthWrite: false, blending: THREE.AdditiveBlending })
  };
}

export function createDistantCabin(time, { width = 4.2, depth = 3.6, height = 2.6, smoke = true } = {}) {
  const m = cabinMaterials();
  const group = new THREE.Group();
  group.name = 'life-distant-cabin';
  const box = (w, h, d, x, y, z, material, rx = 0, rz = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z); mesh.rotation.set(rx, 0, rz);
    mesh.castShadow = material !== m.glow; mesh.receiveShadow = true;
    group.add(mesh); return mesh;
  };
  box(width, height, depth, 0, height / 2 - .2, 0, m.wall);
  const slope = .62, half = width / 2 + .35, run = half / Math.cos(slope);
  for (const sx of [-1, 1]) {
    box(run, .14, depth + .7, sx * half / 2, height - .2 + half * Math.tan(slope) / 2, 0, m.roof, 0, -sx * slope);
    box(run + .05, .16, depth + .74, sx * half / 2, height - .2 + half * Math.tan(slope) / 2 + .13, 0, m.snow, 0, -sx * slope);
  }
  const gable = new THREE.Shape();
  gable.moveTo(-width / 2, 0); gable.lineTo(width / 2, 0); gable.lineTo(0, width / 2 * Math.tan(slope)); gable.closePath();
  for (const sz of [-1, 1]) {
    const g = new THREE.Mesh(new THREE.ShapeGeometry(gable), m.wall);
    g.position.set(0, height - .2, sz * depth / 2 + sz * .001); if (sz < 0) g.rotation.y = Math.PI;
    group.add(g);
  }
  // Fenêtres : vitre chaude, croisée sombre, rebord enneigé, halo doux sur la neige devant.
  for (const wx of [-width * .26, width * .26]) {
    box(.7, .8, .04, wx, 1.25, depth / 2 + .01, m.glow);
    box(.05, .8, .06, wx, 1.25, depth / 2 + .03, m.roof);
    box(.7, .05, .06, wx, 1.35, depth / 2 + .03, m.roof);
    box(.86, .07, .16, wx, .82, depth / 2 + .06, m.snow);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1.1, 24), m.light);
    pool.rotation.x = -Math.PI / 2; pool.scale.set(1, .6, 1); pool.position.set(wx, -.15, depth / 2 + 1.1);
    pool.userData.noAO = true; group.add(pool);
  }
  // Cheminée en pierre et sa fumée.
  const chimneyX = width * .22, chimneyTop = height - .2 + (width / 2 - chimneyX) * Math.tan(slope) + .9;
  box(.45, 1.6, .45, chimneyX, chimneyTop - .8, -.4, m.stone);
  box(.55, .1, .55, chimneyX, chimneyTop + .02, -.4, m.snow);
  if (smoke) {
    const plume = createChimneySmoke(time, { scale: .9 });
    plume.position.set(chimneyX, chimneyTop + .1, -.4);
    group.add(plume);
  }
  group.traverse(o => { o.raycast = () => {}; });
  return group;
}

// Descend sous le sol les sapins instanciés dont le pied tombe dans une emprise.
export function clearConifers(scene, { minX, maxX, minZ, maxZ }) {
  scene.traverse(object => {
    if (!object.isInstancedMesh || !object.name.startsWith('conifer:')) return;
    const a = object.instanceMatrix.array;
    let changed = false;
    for (let i = 0; i < object.count; i++) {
      const o = i * 16, x = a[o + 12], z = a[o + 14];
      if (x > minX && x < maxX && z > minZ && z < maxZ && a[o + 13] > -500) { a[o + 13] -= 1000; changed = true; }
    }
    if (changed) object.instanceMatrix.needsUpdate = true;
  });
}

// ── Neige accumulée sur un rebord de fenêtre (côté extérieur) ───────────────────────────
// Bourrelet arrondi, plus épais contre les montants (la neige s'y accumule), bords irréguliers.
// Repère : centré, posé en y = 0, le long de x, profondeur selon z.
export function createSillSnow(width, depth = .16, height = .07, seed = 1) {
  const geometry = new THREE.BoxGeometry(width, height, depth, 48, 4, 6);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / width + .5, y = p.getY(i) / height + .5, z = p.getZ(i) / depth + .5;
    const ends = Math.pow(Math.abs(x - .5) * 2, 6) * .9;
    const wave = .18 * Math.sin(x * 23 + seed) + .1 * Math.sin(x * 57 + seed * 3);
    const crown = 4 * z * (1 - z); // profil bombé, mince sur les arêtes
    const top = Math.max(.15, (.55 + ends + wave) * (.35 + .65 * crown));
    p.setY(i, (y * top) * height);
    p.setZ(i, (z - .5) * depth * (1 + .15 * y * Math.sin(x * 17 + seed)));
  }
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0xdde6f0, roughness: .85 }));
  mesh.name = 'sill-snow'; mesh.receiveShadow = true;
  return mesh;
}

// ── Paquets de neige qui glissent des branches ───────────────────────────────────────────
// De loin en loin, une branche chargée se déleste : un paquet tombe en se délitant en poudre
// qui reste un instant en suspension. Quelques émetteurs, chacun avec sa période : la scène vit
// sans que le phénomène devienne répétitif. Tout est calculé sur le GPU.
const dumpVertex = `
  uniform float time, viewportHeight;
  attribute vec4 emitter; // x, y, z, période
  attribute vec4 grain;   // graines
  attribute float ground;
  varying float vAlpha;
  #include <fog_pars_vertex>
  void main() {
    float period = emitter.w;
    float tt = time + fract(emitter.x * 7.13 + emitter.z * 3.71) * period;
    float t = tt - floor(tt / period) * period - grain.x * .35;
    // Le paquet se détache à t = 0 : chute amortie (la poudre freine vite), étalement croissant.
    float powder = grain.y; // 0 : morceau compact, 1 : poudre fine
    float drag = mix(.6, 3.2, powder);
    float fall = 9.81 / drag * (t - (1. - exp(-drag * t)) / drag);
    float a = grain.z * 6.2832;
    float spread = (.15 + .9 * powder) * (1. - exp(-1.5 * t));
    vec3 p = emitter.xyz + vec3(cos(a) * spread + .25 * t * powder, -fall, sin(a) * spread * .7);
    p.y = max(p.y, ground);
    float visible = step(0., t) * step(t, 3.5) * step(ground + .02, p.y);
    vAlpha = visible * (1. - smoothstep(1.2, 3.5, t)) * mix(.9, .35, powder);
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.);
    gl_Position = projectionMatrix * mvPosition;
    float size = mix(.06, .16, powder) * (1. + powder * t * .6);
    gl_PointSize = visible * size * projectionMatrix[1][1] * viewportHeight * .5 / -mvPosition.z;
    #include <fog_vertex>
  }`;
const dumpFragment = `
  uniform vec3 color;
  varying float vAlpha;
  #include <fog_pars_fragment>
  void main() {
    float r = length(gl_PointCoord - .5) * 2.;
    gl_FragColor = vec4(color, smoothstep(1., .2, r) * vAlpha);
    #include <fog_fragment>
  }`;

const viewport = new THREE.Vector4();
export function createBranchSnowfall(time, sources, { grains = 60 } = {}) {
  const count = sources.length * grains;
  const emitter = new Float32Array(count * 4), grain = new Float32Array(count * 4), ground = new Float32Array(count);
  let state = 4242;
  const rand = () => (state = (state * 16807) % 2147483647) / 2147483647;
  sources.forEach(({ x, y, z, period, groundY }, s) => {
    for (let k = 0; k < grains; k++) {
      const i = s * grains + k;
      emitter.set([x, y, z, period], i * 4);
      grain.set([rand(), k < grains * .25 ? rand() * .2 : .5 + rand() * .5, rand(), rand()], i * 4);
      ground[i] = groundY;
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geometry.setAttribute('emitter', new THREE.BufferAttribute(emitter, 4));
  geometry.setAttribute('grain', new THREE.BufferAttribute(grain, 4));
  geometry.setAttribute('ground', new THREE.BufferAttribute(ground, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    color: { value: new THREE.Color(.62, .68, .8) }, viewportHeight: { value: 720 }
  }]);
  uniforms.time = time;
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms, vertexShader: dumpVertex, fragmentShader: dumpFragment, transparent: true, depthWrite: false, fog: true
  }));
  points.name = 'branch-snowfall'; points.frustumCulled = false; points.userData.noAO = true;
  points.raycast = () => {};
  points.onBeforeRender = renderer => { renderer.getCurrentViewport(viewport); uniforms.viewportHeight.value = viewport.w || 720; };
  return points;
}
