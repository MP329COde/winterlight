// Aperçu 3D de l'atelier Maison : la maison seule, sur la neige, de nuit, avec le constructeur de l'application.
import { followGestures } from './pointer.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildCustomHouse } from '../house/build.js';
import { roofRise } from '../house/plan.js';

export function createHousePreview(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x121d33); scene.fog = new THREE.FogExp2(0x121d33, .022);
  const camera = new THREE.PerspectiveCamera(38, 1, .1, 120);
  const controls = new OrbitControls(camera, canvas);
  followGestures(controls, camera, canvas);
  controls.enableDamping = true; controls.maxPolarAngle = Math.PI * .49; controls.minDistance = .2; controls.maxDistance = 40;
  scene.add(new THREE.HemisphereLight(0xc4d4f4, 0x4a4d57, 1.9));
  const moon = new THREE.DirectionalLight(0xc7d6ff, 1.8);
  moon.position.set(-7, 11, 8); moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: .5, far: 45 });
  moon.shadow.bias = -.0004; moon.shadow.normalBias = .02;
  scene.add(moon);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 72).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc8d4e8, roughness: .95 }));
  ground.receiveShadow = true; scene.add(ground);

  let built = null, framed = false, frame = 0, width = 0, height = 0, plan = null;
  const clock = new THREE.Clock();

  function view(face = 'front') {
    camera.fov = 38; camera.near = .1; camera.updateProjectionMatrix();
    const box = new THREE.Box3();
    for (const b of plan?.blocks ?? []) box.expandByPoint(new THREE.Vector3(b.x - b.width / 2, 0, b.z - b.depth / 2)).expandByPoint(new THREE.Vector3(b.x + b.width / 2, b.height + roofRise(b) + .5, b.z + b.depth / 2));
    const centre = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    const distance = Math.max(size.x, size.y * 1.5, size.z) * 1.65 + 2.5;
    const turn = { front: .42, right: Math.PI / 2 + .42, back: Math.PI + .42, left: -Math.PI / 2 + .42 }[face];
    controls.target.set(centre.x, size.y * .42, centre.z);
    camera.position.set(centre.x + Math.sin(turn) * distance, size.y * .75 + 1, centre.z + Math.cos(turn) * distance);
  }

  function loop() {
    frame = requestAnimationFrame(loop);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (w !== width || h !== height) {
      width = w; height = h;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    built?.animate(clock.getElapsedTime(), { wind: .1, lights: true, lightAnimation: 'twinkle' });
    controls.update();
    renderer.render(scene, camera);
  }
  loop();

  // Un clic sans glisser désigne un point de la maison (le rayon visé est transmis) : on pose et on choisit aussi dans la vue 3D.
  const ray = new THREE.Raycaster();
  let pressed = null, picked = () => {};
  canvas.addEventListener('pointerdown', event => { pressed = event.button === 0 ? [event.clientX, event.clientY] : null; });
  canvas.addEventListener('pointerup', event => {
    if (!pressed || !built || Math.hypot(event.clientX - pressed[0], event.clientY - pressed[1]) > 5) return;
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), camera);
    picked(ray.ray, event);
  });

  return {
    onPick(callback) { picked = callback; },
    show(next) {
      plan = next;
      if (built) { scene.remove(built.object); built.dispose(); }
      built = buildCustomHouse({ id: 'apercu', params: { plan: next } }, {});
      scene.add(built.object);
      if (!framed) { view(); framed = true; }
    },
    view,
    inside(current, blockId, floor = 0) {
      const b = current.blocks.find(item => item.id === blockId) ?? current.blocks[0], level = b.height / b.floors;
      controls.target.set(b.x, floor * level + level * .35, b.z - b.depth * .12);
      camera.position.set(b.x, floor * level + level * .75, b.z + b.depth / 2 - .3);
      camera.fov = 72; camera.near = .03; camera.updateProjectionMatrix();
    },
    reframe() { view(); },
    capture() { renderer.render(scene, camera); return canvas.toDataURL('image/jpeg', .85); },
    dispose() {
      cancelAnimationFrame(frame);
      built?.dispose(); controls.dispose();
      ground.geometry.dispose(); ground.material.dispose();
      renderer.dispose(); renderer.forceContextLoss();
    }
  };
}
