// Ce qui s'ouvre d'un clic (vantaux, volets) : l'objet porte userData.openable, et l'ouverture
// glisse doucement vers sa nouvelle valeur.
const DURATION = .9;
const ease = t => t * t * (3 - 2 * t);
const now = () => (globalThis.performance?.now?.() ?? Date.now()) / 1000;

// pose(valeur) place les pièces ; « closed » et « opened » sont les deux positions du clic.
export function openable(object, { value = 0, closed = 0, opened = 1, pose, kind = 'window' }) {
  let current = value, from = value, to = value, start = 0, running = false, notify = null;
  const step = () => {
    const t = Math.min(1, (now() - start) / DURATION);
    current = from + (to - from) * ease(t);
    pose(current);
    notify?.();
    if (t < 1) requestAnimationFrame(step); else running = false;
  };
  const api = {
    kind, initial: value, opened, closed,
    get isOpen() { return Math.abs(to - closed) > .01; },
    get value() { return current; },
    get target() { return to; },
    set(next, { onFrame, instant = false } = {}) {
      from = current; to = next; start = now(); notify = onFrame ?? null;
      if (instant || !globalThis.requestAnimationFrame) { current = next; pose(next); notify?.(); return; }
      if (!running) { running = true; requestAnimationFrame(step); }
    },
    toggle(options) { api.set(api.isOpen ? closed : opened, options); }
  };
  object.userData.openable = api;
  return api;
}

// Premier objet ouvrable rencontré en remontant depuis la pièce touchée.
export function openableFrom(object) {
  for (let node = object; node; node = node.parent) if (node.userData.openable) return node.userData.openable;
  return null;
}

// « Fenêtres ouvertes » (réglage) : toutes les fenêtres s'ouvrent, puis retrouvent leur position.
export function setWindowsOpen(scene, open) {
  const seen = new Set();
  scene.traverse(node => {
    const api = node.userData.openable;
    if (!api || api.kind !== 'window' || seen.has(api)) return;
    seen.add(api);
    if (open) { api.forced = true; api.set(api.opened, { instant: true }); }
    else if (api.forced) { api.forced = false; api.set(api.initial, { instant: true }); }
  });
}

// Clic sur la scène : ce que désigne le rayon s'ouvre ou se ferme. Rend ce qui a bougé, sinon null.
export function toggleAt(raycaster, scene, options) {
  for (const hit of raycaster.intersectObject(scene, true)) {
    let shown = true;
    for (let node = hit.object; node; node = node.parent) if (!node.visible) shown = false;
    // Particules, halos et traits n'arrêtent pas le clic.
    if (!shown || !hit.object.isMesh) continue;
    const found = openableFrom(hit.object);
    if (found) { found.toggle(options); return found; }
    // Une surface pleine devant cache la fenêtre.
    if (!hit.object.material?.transparent) return null;
  }
  return null;
}
