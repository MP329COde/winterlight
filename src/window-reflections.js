// Reflets réels : les vitres renvoient la scène qui les entoure (sapins, lumières, neige), et la
// suivent. Une prise de vue par fenêtre (les vitres voisines la partagent, quatre au plus), mise à
// jour une face à la fois pour que le coût par image reste faible.
import * as THREE from 'three';
import { reflectionSky } from './window-glass.js';

const NEAR = 2.5, MAX = 4, SIZE = 256, INTERVAL = .12;
const scenes = new WeakMap();
const now = () => (globalThis.performance?.now?.() ?? Date.now()) / 1000;
let busy = false;

function createProbe(pane, camera, at) {
  const target = new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType });
  const cube = new THREE.CubeCamera(.08, 80, target);
  // Un peu devant la vitre, du côté d'où on la regarde.
  const normal = new THREE.Vector3(0, 0, 1).transformDirection(pane.matrixWorld);
  if (camera.getWorldPosition(new THREE.Vector3()).sub(at).dot(normal) < 0) normal.negate();
  cube.position.copy(at).addScaledVector(normal, .45);
  cube.updateMatrixWorld(true);
  return { target, cube, anchor: at.clone(), face: 0, ready: false };
}

function capture(renderer, scene, state, probe) {
  // Vitres retirées (élément reconstruit, fenêtre remplacée) : oubliées.
  for (const pane of state.panes.keys()) {
    let root = pane;
    while (root.parent) root = root.parent;
    if (root !== scene) state.panes.delete(pane);
  }
  const hidden = [...state.panes.keys()].filter(pane => pane.visible);
  const { background } = scene, shadows = renderer.shadowMap, autoUpdate = shadows.autoUpdate;
  const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel();
  busy = true;
  try {
    hidden.forEach(pane => { pane.visible = false; });
    // Sans ciel dans la scène, le ciel de nuit calculé sert de fond à la capture.
    if (!background?.isTexture) scene.background = reflectionSky();
    shadows.autoUpdate = false;
    if (!probe.ready) {
      probe.cube.update(renderer, scene);
      probe.ready = true;
      probe.target.texture.needsPMREMUpdate = true;
    } else {
      renderer.setRenderTarget(probe.target, probe.face);
      renderer.render(scene, probe.cube.children[probe.face]);
      probe.face = (probe.face + 1) % 6;
      // Tour complet : le reflet des vitres dépolies est recalculé.
      if (!probe.face) probe.target.texture.needsPMREMUpdate = true;
    }
  } finally {
    hidden.forEach(pane => { pane.visible = true; });
    scene.background = background;
    shadows.autoUpdate = autoUpdate;
    renderer.setRenderTarget(target, face, level);
    busy = false;
  }
}

function probeFor(state, pane, camera) {
  let probe = state.panes.get(pane);
  if (probe) return probe;
  pane.geometry.computeBoundingBox();
  const at = pane.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(pane.matrixWorld);
  let distance = Infinity;
  for (const other of state.probes) {
    const away = other.anchor.distanceTo(at);
    if (away < distance) { distance = away; probe = other; }
  }
  if (!probe || (distance > NEAR && state.probes.length < MAX)) state.probes.push(probe = createProbe(pane, camera, at));
  state.panes.set(pane, probe);
  return probe;
}

function update(renderer, scene, camera, pane) {
  if (busy || scene.overrideMaterial || !scene.isScene) return;
  let perScene = scenes.get(renderer);
  if (!perScene) scenes.set(renderer, perScene = new WeakMap());
  let state = perScene.get(scene);
  if (!state) perScene.set(scene, state = { panes: new Map(), probes: [], turn: 0, due: now() + .3 });
  const probe = probeFor(state, pane, camera);
  if (now() >= state.due) {
    // Les prises de vue neuves d'abord, puis chacune à son tour.
    const next = state.probes.find(item => !item.ready) ?? state.probes[state.turn++ % state.probes.length];
    state.due = now() + INTERVAL;
    capture(renderer, scene, state, next);
  }
  const material = pane.material;
  if (probe.ready && material.envMap !== probe.target.texture) {
    // Le verre d'une fenêtre est partagé par ses vitres : il garde la première prise de vue reçue.
    if (material.userData.probed) return;
    material.userData.probed = true;
    material.envMap = probe.target.texture;
    material.needsUpdate = true;
  }
}

export function liveReflections(pane) {
  pane.onBeforeRender = (renderer, scene, camera) => update(renderer, scene, camera, pane);
  return pane;
}
