// Aperçu 3D de l'atelier Maison : la maison seule, sur la neige, de nuit, avec le constructeur de l'application.
import { followGestures } from './pointer.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildCustomHouse } from '../house/build.js';
import { roofRise } from '../house/plan.js';
import { planTop } from './house-facade-extras.js';
import { insideCamera } from '../house/scene.js';

export function createHousePreview(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x121d33); scene.fog = new THREE.FogExp2(0x121d33, .022);
  const camera = new THREE.PerspectiveCamera(38, 1, .1, 240);
  const controls = new OrbitControls(camera, canvas);
  followGestures(controls, camera, canvas);
  controls.enableDamping = true;
  // Dehors on tourne autour de la maison ; dedans on tourne sur soi-même, à hauteur d'yeux.
  const OUTSIDE = { minDistance: .2, maxDistance: 120, maxPolarAngle: Math.PI * .49, enableZoom: true, enablePan: true, rotateSpeed: 1 };
  const INSIDE = { minDistance: .02, maxDistance: .06, maxPolarAngle: Math.PI * .85, enableZoom: false, enablePan: false, rotateSpeed: -.35 };
  Object.assign(controls, OUTSIDE);
  let room = null;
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
    room = null; Object.assign(controls, OUTSIDE);
    camera.fov = 38; camera.near = .1; camera.updateProjectionMatrix();
    const box = new THREE.Box3();
    for (const b of plan?.blocks ?? []) box.expandByPoint(new THREE.Vector3(b.x - b.width / 2, 0, b.z - b.depth / 2)).expandByPoint(new THREE.Vector3(b.x + b.width / 2, b.height + roofRise(b) + .5, b.z + b.depth / 2));
    if (plan) box.max.y = Math.max(box.max.y, planTop(plan) - .4);
    const centre = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    // Recul qui fait tenir tout le bâtiment dans l'image, en hauteur comme en largeur.
    const half = Math.tan(camera.fov * Math.PI / 360) * Math.min(1, camera.aspect || 1);
    const distance = size.length() / 2 / Math.sin(Math.atan(half)) * .92 + .5;
    const turn = { front: .42, right: Math.PI / 2 + .42, back: Math.PI + .42, left: -Math.PI / 2 + .42 }[face];
    controls.target.set(centre.x, size.y * .48, centre.z);
    camera.position.set(centre.x + Math.sin(turn) * distance, size.y * .48 + distance * .16 + .6, centre.z + Math.cos(turn) * distance);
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

  canvas.addEventListener('wheel', event => {
    if (!room) return;
    event.preventDefault();
    const step = controls.target.clone().sub(camera.position).setY(0).normalize().multiplyScalar(-Math.sign(event.deltaY) * .25);
    const keep = (at, centre, half) => Math.max(centre - half + .3, Math.min(centre + half - .3, at));
    const next = camera.position.clone().add(step);
    next.x = keep(next.x, room.x, room.width / 2); next.z = keep(next.z, room.z, room.depth / 2);
    const move = next.sub(camera.position);
    camera.position.add(move); controls.target.add(move); controls.update();
  }, { passive: false });

  // Un clic sans glisser désigne un point de la maison (le rayon visé est transmis) : on pose et on choisit aussi dans la vue 3D.
  const ray = new THREE.Raycaster();
  let pressed = null, picked = () => {}, again = false;
  canvas.addEventListener('pointerdown', event => { pressed = event.button === 0 ? [event.clientX, event.clientY] : null; });
  canvas.addEventListener('pointerup', event => {
    if (again || !pressed || !built || Math.hypot(event.clientX - pressed[0], event.clientY - pressed[1]) > 5) return;
    // Le rayon de l'appui : la saisie a pu ouvrir le panneau et décaler la vue entre-temps.
    picked(first.ray, event);
  });

  // Saisie d'un élément : tant qu'on le tient, la vue ne tourne pas.
  let grab = () => null, held = null;
  const aim = event => {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), camera);
    return ray.ray;
  };
  // Double-clic : le rayon retenu est celui du premier appui, visé avant que le panneau de réglages
  // ne s'ouvre et ne décale la vue.
  let first = null;
  canvas.addEventListener('pointerdown', event => {
    // Second clic d'un double-clic : il ne choisit ni ne saisit rien, la vue ayant pu se décaler.
    again = !!first && event.timeStamp - first.time < 500 && Math.hypot(event.clientX - first.x, event.clientY - first.y) < 8;
    if (event.button === 0 && !again) {
      first = { time: event.timeStamp, x: event.clientX, y: event.clientY, ray: aim(event).clone() };
    }
    held = event.button === 0 && built && !again ? grab(aim(event)) : null;
    if (!held) return;
    controls.enabled = false;
    canvas.setPointerCapture(event.pointerId);
  }, { capture: true });
  canvas.addEventListener('pointermove', event => { held?.move(aim(event)); });
  const drop = () => { if (!held) return; const done = held; held = null; controls.enabled = true; done.end(); };
  canvas.addEventListener('pointerup', drop);
  canvas.addEventListener('pointercancel', drop);

  // Cadre autour de l'élément choisi, visible même derrière un mur.
  // Quatre barres plutôt qu'un trait : un trait d'un pixel se perd dans la vue.
  const bar = new THREE.BoxGeometry(1, 1, 1), ink = new THREE.MeshBasicMaterial({ color: 0xffd36a, depthTest: false, transparent: true, toneMapped: false });
  const frame3d = new THREE.Group();
  for (let i = 0; i < 4; i++) { const side = new THREE.Mesh(bar, ink); side.renderOrder = 10; frame3d.add(side); }
  frame3d.visible = false; scene.add(frame3d);
  const itemNode = id => built?.object.getObjectByName(`interieur:${id}`) ?? null;

  return {
    onGrab(callback) { grab = callback; },
    highlight(points) {
      frame3d.visible = !!points;
      points?.forEach((point, i) => {
        const from = new THREE.Vector3(...point), to = new THREE.Vector3(...points[(i + 1) % 4]), side = frame3d.children[i];
        side.position.copy(from).add(to).multiplyScalar(.5);
        side.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), to.clone().sub(from).normalize());
        side.scale.set(from.distanceTo(to) + .05, .05, .02);
      });
    },
    item: itemNode,
    onToggle(callback) { canvas.addEventListener('dblclick', () => { if (built && first) callback(first.ray); }); },
    // Meuble visé par le rayon.
    pickItem(aimed) {
      if (!built) return null;
      const caster = new THREE.Raycaster(aimed.origin.clone(), aimed.direction.clone());
      for (const hit of caster.intersectObject(built.object, true)) {
        for (let node = hit.object; node && node !== built.object; node = node.parent) if (node.name.startsWith('interieur:')) return { id: node.name.slice(10), holder: node };
      }
      return null;
    },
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
      room = current.blocks.find(item => item.id === blockId) ?? current.blocks[0];
      const shot = insideCamera(current, room.id, floor), eye = new THREE.Vector3(...shot.position);
      Object.assign(controls, INSIDE);
      controls.target.copy(eye).add(new THREE.Vector3(...shot.target).sub(eye).normalize().multiplyScalar(.05));
      camera.position.copy(eye);
      camera.fov = shot.fov; camera.near = .03; camera.updateProjectionMatrix(); controls.update();
    },
    // La vue affichée, telle qu'un fond la reprendra (null : cadrage automatique).
    shot() {
      if (!plan) return null;
      const round = v => v.toArray().map(n => Math.round(n * 100) / 100);
      const ahead = controls.target.clone().sub(camera.position).normalize();
      return { position: round(camera.position), target: round(room ? camera.position.clone().addScaledVector(ahead, 2.5) : controls.target), fov: camera.fov };
    },
    // Le bâtiment suivant sera cadré à son arrivée (la reconstruction est différée).
    reframe() { framed = false; },
    capture() { renderer.render(scene, camera); return canvas.toDataURL('image/jpeg', .85); },
    dispose() {
      cancelAnimationFrame(frame);
      built?.dispose(); controls.dispose();
      ground.geometry.dispose(); ground.material.dispose();
      bar.dispose(); ink.dispose();
      renderer.dispose(); renderer.forceContextLoss();
    }
  };
}
