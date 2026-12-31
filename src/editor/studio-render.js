// Rendu de l'aperçu : options appliquées à la vue 3D (modes de vue, pause, repos, statistiques,
// capture, angles de vue, aides). Le moteur n'est pas modifié : on agit sur son instance.
import * as THREE from 'three';
import { snapVsync } from '../frame-pacing.js';
import { compactDisplay } from '../settings.js';
import { paceStep, targetFps } from './render-options.js';

const IDLE_AFTER = 20_000; // ms sans interaction avant le repos
const IDLE_FPS = 12;

const OVERRIDES = {
  clay: () => new THREE.MeshStandardMaterial({ color: 0xbdb8ae, roughness: .9, metalness: 0, emissive: 0x2a2a2a }),
  wire: () => new THREE.MeshBasicMaterial({ color: 0x9bd3c0, wireframe: true }),
  normals: () => new THREE.MeshNormalMaterial()
};
// En vue technique, les nappes transparentes (brume, ombres de contact, flammes) et les particules
// deviendraient des plaques opaques : elles sont masquées le temps de l'image.
const isEffect = object => object.isPoints || object.isSprite || (object.isMesh && !Array.isArray(object.material) && object.material?.transparent);

// Change quand la fenêtre passe sur un autre écran (ou que le zoom change).
const screenKey = () => `${devicePixelRatio}|${screen.width}x${screen.height}|${screen.availLeft ?? 0},${screen.availTop ?? 0}`;
// Fréquence d'affichage : quart le plus court d'une trentaine d'intervalles rAF, insensible aux images retardées.
function measureRefresh(done) {
  const deltas = []; let last = 0;
  const step = now => {
    if (last && now - last > 2) deltas.push(now - last);
    last = now;
    if (deltas.length < 30) requestAnimationFrame(step);
    else done(1000 / snapVsync(deltas.sort((a, b) => a - b)[7]));
  };
  requestAnimationFrame(step);
}

export function createRenderController(getOptions, onStats, onDisplay) {
  let viewport = null, prefs = null, override = null, overrideMode = 'lit';
  let lastActivity = performance.now(), idle = false, still = 0, gridStep = .5;
  let frames = 0, cost = 0, since = performance.now();

  const engine = () => viewport?.engine;

  // Écran courant. Une machine occupée ne peut que sous-estimer la fréquence : on garde la meilleure mesure.
  let hz = 60, key = screenKey(), measured = false, probing = false, ticks = 0, pacing = paceStep(undefined, 60, 60);
  const display = () => ({ hz, dpr: devicePixelRatio || 1, cap: compactDisplay() ? 1.5 : 2 });
  function probe() {
    if (probing || document.hidden) return;
    probing = true;
    const from = screenKey();
    measureRefresh(value => {
      probing = false;
      if (from !== screenKey()) return;
      const next = Math.round(measured ? Math.max(hz, value) : value);
      measured = true;
      if (next === hz) return;
      hz = next; pacing = { divisor: 1, slow: 0, steady: 0 };
      pace(); onDisplay();
    });
  }
  function pace() {
    if (!engine()) return;
    const { fps } = getOptions();
    engine().adaptive.fps = idle ? Math.min(IDLE_FPS, targetFps(fps, hz))
      : fps === 'max' ? hz / pacing.divisor : targetFps(fps, hz);
  }

  // Image unique quand l'animation est en pause (regroupée par image d'écran).
  function redraw() {
    if (!viewport || engine().running || still) return;
    still = requestAnimationFrame(() => { still = 0; engine().renderStill(); });
  }

  function material() {
    const mode = getOptions().view;
    if (mode !== overrideMode) { override?.dispose(); override = OVERRIDES[mode]?.() ?? null; overrideMode = mode; }
    return override;
  }

  function wrapRender() {
    const target = engine(), original = target.render.bind(target);
    target.renderer.info.autoReset = false;
    target.render = () => {
      const start = performance.now(), flat = material(), pass = target.post.renderPass, hidden = [];
      if (pass) pass.overrideMaterial = flat;
      if (flat) target.scene.traverseVisible(object => { if (isEffect(object)) hidden.push(object); });
      for (const object of hidden) object.visible = false;
      target.renderer.info.reset();
      try { original(); }
      finally { for (const object of hidden) object.visible = true; }
      frames++; cost += performance.now() - start;
    };
  }

  function wake() {
    lastActivity = performance.now();
    if (!idle) return;
    idle = false;
    pace();
  }
  function sleep() {
    if (idle || !viewport || !getOptions().idleSaver) return;
    idle = true;
    pace();
  }

  const timer = setInterval(() => {
    if (!viewport) return;
    const now = performance.now();
    if (now - lastActivity > IDLE_AFTER) sleep();
    if (screenKey() !== key) {
      key = screenKey(); measured = false; pacing = { divisor: 1, slow: 0, steady: 0 };
      onDisplay(); probe();
    } else if (++ticks % 20 === 0) probe();
    // La machine suit-elle ? Seulement quand la vue est réellement animée et visible.
    if (frames && !idle && getOptions().fps === 'max' && engine().running && !document.hidden) {
      pacing = paceStep(pacing, frames / ((now - since) / 1000), hz);
    }
    pace();
    {
      const info = engine().renderer.info, canvas = engine().canvas;
      onStats({ hz, fps: frames / ((now - since) / 1000), ms: frames ? cost / frames : 0, calls: info.render.calls,
        triangles: info.render.triangles, textures: info.memory.textures, geometries: info.memory.geometries,
        width: canvas.width, height: canvas.height, idle, paused: getOptions().paused });
    }
    frames = 0; cost = 0; since = now;
  }, 500);

  for (const type of ['pointermove', 'pointerdown', 'wheel', 'keydown']) addEventListener(type, wake, { capture: true, passive: true });
  addEventListener('blur', sleep);
  addEventListener('focus', wake);
  addEventListener('focus', probe);
  probe();

  // Aides de la vue : grille, poignée, contours, caméra du précalcul, aimantation, champ de vision.
  function applyHelpers() {
    if (!viewport || !prefs) return;
    if (prefs.gridStep !== gridStep) {
      gridStep = prefs.gridStep;
      const previous = viewport.grid, grid = new THREE.GridHelper(30, Math.round(30 / gridStep), 0x4f6f66, 0x24342f);
      grid.material.transparent = true; grid.material.depthWrite = false;
      viewport.helpers.remove(previous); previous.dispose(); viewport.helpers.add(grid);
      viewport.grid = grid;
    }
    viewport.grid.visible = prefs.floorGrid;
    viewport.grid.material.opacity = prefs.gridOpacity;
    viewport.gizmo.setSize(prefs.gizmoSize);
    viewport.showBoxes = prefs.boxes;
    viewport.boxes.forEach(box => { box.visible = prefs.boxes; });
    viewport.cameraGizmo.visible = prefs.cameraHelper;
    viewport.setLook(prefs);
    viewport.orbit.enableDamping = prefs.damping && !getOptions().paused;
    viewport.snapPrefs = { move: prefs.snapMove, rotate: prefs.snapRotate, scale: prefs.snapScale };
    viewport.updateSnap();
    applyFov();
  }
  function applyFov() {
    if (!viewport || !prefs || viewport.cameraView || !engine().freeCamera) return;
    const scene = viewport.overlay?.data?.camera?.fov ?? 40, fov = prefs.fov || scene;
    if (viewport.camera.fov !== fov) { viewport.camera.fov = fov; viewport.camera.updateProjectionMatrix(); }
  }

  return {
    get display() { return display(); },
    resetPacing() { pacing = { divisor: 1, slow: 0, steady: 0 }; },
    attach(next) {
      viewport = next;
      wrapRender();
      viewport.orbit.addEventListener('change', redraw);
      viewport.gizmo.addEventListener('change', redraw);
      // Toute reconstruction ou sélection redessine l'image en pause et rétablit les aides.
      const select = viewport.select.bind(viewport);
      viewport.select = (...args) => { select(...args); redraw(); };
      const apply = viewport.apply.bind(viewport);
      viewport.apply = (...args) => { apply(...args); applyHelpers(); wake(); pace(); redraw(); };
      applyHelpers();
      pace();
      this.applyPaused();
    },
    setPrefs(next) { prefs = next; applyHelpers(); redraw(); },
    // Pause : plus aucune animation ; la vue n'est redessinée que lorsqu'elle change.
    applyPaused(sceneTab = true) {
      if (!viewport) return;
      const paused = getOptions().paused;
      viewport.orbit.enableDamping = !paused && (prefs?.damping ?? true);
      engine().setRunning(sceneTab && !paused);
      if (paused) redraw();
    },
    redraw,
    // Vues prédéfinies autour du point visé, à la même distance.
    look(direction) {
      if (!viewport || viewport.cameraView || !engine().freeCamera) return;
      const directions = { front: [0, .18, 1], left: [-1, .18, 0], right: [1, .18, 0], top: [0, 1, .02], corner: [.65, .42, .65] };
      const { camera, orbit } = viewport, distance = camera.position.distanceTo(orbit.target);
      camera.position.copy(orbit.target).add(new THREE.Vector3(...directions[direction]).normalize().multiplyScalar(distance));
      orbit.update(); redraw();
    },
    async screenshot(name) {
      // Image propre : les repères des lumières sont dans la scène, masqués le temps de la prise.
      const helpers = viewport?.showHelpers;
      viewport?.setHelpersVisible(false);
      let url;
      try { url = await engine()?.captureStill(.95); }
      finally { viewport?.setHelpersVisible(helpers); }
      if (!url) return false;
      const link = Object.assign(document.createElement('a'), { href: url, download: `${name}.jpg` });
      document.body.append(link); link.click(); link.remove();
      return true;
    },
    dispose() { clearInterval(timer); override?.dispose(); }
  };
}
