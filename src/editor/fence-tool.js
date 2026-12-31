// Tracé point par point (clôture, rivière) : on clique sur le sol, l'élément se monte aussitôt ; une fois
// posé, ses points se déplacent à la souris. Le relief est suivi par la clôture elle-même (src/props-fences.js).
import * as THREE from 'three';
import { HELPER_LAYER } from '../scene-overlay.js';
import { ELEMENT_TYPES, uniqueId } from '../scene-data.js';
import { surfacePoint } from './garland-tool.js';
import { el } from './fields.js';
import { t } from '../i18n.js';

const MAX_POINTS = 64;
const round = v => Math.round(v * 1000) / 1000 || 0;

// select : réglage proposé pendant le tracé ; closable : le tracé peut se refermer en enclos.
const PATHS = {
  wirefence: { preview: 'cloture-apercu', prefix: 'cloture', step: .2, closable: true, select: 'style', first: 'strands',
    extra: { opening: 0 }, selectLabel: 'Style de clôture', hint: 'Cliquez les coins de la clôture sur le sol.',
    full: 'Cette clôture a atteint son nombre maximal de points.', cancelled: 'Clôture annulée.', done: 'Clôture posée : déplacez ses points à la souris.' },
  river: { preview: 'riviere-apercu', prefix: 'riviere', step: .5, closable: false, extra: {},
    hint: 'Cliquez le cours de la rivière sur le sol, de l’amont vers l’aval.',
    full: 'Cette rivière a atteint son nombre maximal de points.', cancelled: 'Rivière annulée.', done: 'Rivière posée : déplacez ses points à la souris.' }
};

export function createPathTool(ed, { say }, type = 'wirefence') {
  const kind = PATHS[type], PREVIEW = kind.preview;
  let session = null, handled = null, drag = null, grabbing = false, frame = 0, last = null, style = kind.first;
  const markers = new THREE.Group(); markers.userData.editorHelper = true;
  const dot = (point, color) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(.07, 14, 10), new THREE.MeshBasicMaterial({ color, depthTest: false, toneMapped: false }));
    m.position.copy(point); m.layers.set(HELPER_LAYER); m.renderOrder = 50; m.raycast = () => {}; m.userData.editorHelper = true; markers.add(m);
  };
  const clear = () => { for (const m of [...markers.children]) { m.geometry.dispose(); m.material.dispose(); m.removeFromParent(); } markers.removeFromParent(); };
  const elementOf = id => ed.doc.elements.find(item => item.id === id);
  const skip = object => object.userData.elementId === PREVIEW;

  // L'élément part du premier point ; les autres lui sont relatifs, à plat (le relief est suivi à la pose).
  function spec(points) {
    const first = points[0];
    return { id: uniqueId(kind.prefix, ed.doc.elements.map(item => item.id)), type, position: first.toArray().map(round),
      rotation: [0, 0, 0], scale: [1, 1, 1], params: { ...ELEMENT_TYPES[type].defaults, ...kind.extra,
        ...(kind.select ? { [kind.select]: style } : {}),
        points: points.map(p => [round(p.x - first.x), 0, round(p.z - first.z)]) } };
  }
  function draw(hover = null) {
    const { overlay } = ed.viewport, points = hover ? [...session.points, hover] : session.points;
    if (points.length > 1) { overlay.setElement({ ...spec(points), id: PREVIEW }); session.shown = true; }
    else if (session.shown) { overlay.removeElement(PREVIEW); session.shown = false; }
    clear(); ed.viewport.engine.scene.add(markers);
    points.forEach((p, i) => dot(p, i === points.length - 1 ? '#ffd36b' : '#7fd0ff'));
  }

  function banner() {
    const button = (text, run, kind = 'secondary') => {
      const node = el('button', { type: 'button', className: `ed-button ${kind}`, textContent: t(text) });
      node.addEventListener('click', run); return node;
    };
    const count = el('strong');
    let select = null;
    if (kind.select) {
      const styles = ELEMENT_TYPES[type];
      select = el('select', { ariaLabel: t(kind.selectLabel) }, ...styles.params[kind.select].values.map(value => el('option', { value, textContent: t(styles.valueLabels[value]) })));
      select.value = style;
      select.addEventListener('change', () => { style = select.value; select.blur(); draw(); });
    }
    const undo = button('Retirer le dernier point', () => tool.back()), close = button('Fermer l’enclos', () => tool.close()),
      finish = button('Terminer', () => tool.finish(), 'primary');
    const node = el('div', { className: 'ed-garland-bar', role: 'status' }, count, el('span', { textContent: t(kind.hint) }),
      ...[select, undo, kind.closable ? close : null, finish].filter(Boolean), button('Abandonner', () => tool.cancel()));
    return { node, sync: () => { const n = session.points.length; count.textContent = t('{count} point(s)', { count: n }); undo.disabled = !n; close.disabled = n < 3; finish.disabled = n < 2; } };
  }
  function onClick(event) {
    const at = surfacePoint(ed.viewport, event.clientX, event.clientY, skip);
    if (!at) { say(t('Visez une surface de la scène.'), 'error'); return; }
    // Une case est gardée pour refermer l'enclos.
    if (session.points.length >= MAX_POINTS - 1) { say(t(kind.full), 'error'); return; }
    if (session.points.at(-1)?.distanceTo(at.point) < kind.step) return;
    session.points.push(at.point); session.bar.sync(); draw();
  }
  function onKey(event) {
    if (!session || document.querySelector('dialog[open]')) return;
    const action = { Enter: () => tool.finish(), Escape: () => tool.cancel(), Backspace: () => tool.back() }[event.key];
    if (!action) return;
    event.preventDefault(); event.stopImmediatePropagation(); action();
  }
  function onMove(event) {
    last = [event.clientX, event.clientY];
    if (frame || event.buttons) return;
    frame = requestAnimationFrame(() => { frame = 0; if (!session) return; draw(surfacePoint(ed.viewport, ...last, skip)?.point ?? null); });
  }

  // Poignées d'une clôture tracée : chaque point se déplace (un pas d'historique par geste).
  const pointsOf = id => {
    const element = elementOf(id), holder = ed.viewport.overlay?.holder(id);
    if (element?.type !== type || element.locked || element.params.points.length < 2 || !holder) return null;
    holder.updateWorldMatrix(true, false);
    return element.params.points.map(p => holder.localToWorld(new THREE.Vector3(...p)));
  };
  function showHandles() {
    clear();
    const points = handled && pointsOf(handled);
    if (!points) return;
    ed.viewport.engine.scene.add(markers);
    for (const p of points) dot(p, '#7fd0ff');
  }
  const pointer = event => {
    const rect = ed.viewport.canvas.getBoundingClientRect();
    return new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
  };
  function handleAt(event) {
    const points = handled && pointsOf(handled);
    if (!points) return -1;
    const rect = ed.viewport.canvas.getBoundingClientRect(), at = pointer(event), screen = new THREE.Vector3();
    let best = -1, near = 14;
    points.forEach((p, i) => {
      screen.copy(p).project(ed.viewport.camera);
      const d = Math.hypot((screen.x - at.x) / 2 * rect.width, (screen.y - at.y) / 2 * rect.height);
      if (screen.z < 1 && d < near) { near = d; best = i; }
    });
    return best;
  }
  function onDrag(event) {
    if (!drag) return;
    const self = object => { for (let o = object; o; o = o.parent) if (o === drag.holder) return true; return false; };
    let at = surfacePoint(ed.viewport, event.clientX, event.clientY, self)?.point;
    if (!at) {
      const ray = new THREE.Raycaster(); ray.setFromCamera(pointer(event), ed.viewport.camera);
      at = ray.ray.intersectPlane(drag.plane, new THREE.Vector3());
    }
    if (!at) return;
    drag.holder.updateWorldMatrix(true, false);
    const local = drag.holder.worldToLocal(at.clone());
    for (const index of drag.indices) {
      drag.params.points[index] = [round(local.x), 0, round(local.z)];
      markers.children[index]?.position.copy(at);
    }
    drag.moved = true;
    ed.viewport.overlay.setElement({ ...elementOf(drag.id), params: drag.params });
    drag.holder = ed.viewport.overlay.holder(drag.id);
  }
  function endDrag() {
    removeEventListener('pointermove', onDrag); removeEventListener('pointerup', endDrag); removeEventListener('pointercancel', endDrag);
    if (!drag) return;
    const done = drag; drag = null; ed.viewport.orbit.enabled = true;
    if (done.moved) ed.updateElement(done.id, item => { item.params.points = done.params.points; }, 'element');
    showHandles();
  }
  const grab = () => {
    if (grabbing || !ed.viewport) return;
    grabbing = true;
    // Sur la fenêtre, en capture : avant les poignées de l'objet entier, qui sinon partiraient aussi.
    window.addEventListener('pointerdown', event => {
      if (session || ed.viewport.clickTool || event.button !== 0 || event.target !== ed.viewport.canvas) return;
      const index = handleAt(event);
      if (index < 0) return;
      event.preventDefault(); event.stopImmediatePropagation();
      const params = structuredClone(elementOf(handled).params), at = pointsOf(handled)[index];
      // Enclos fermé : le premier et le dernier point bougent ensemble.
      const indices = params.points.map((p, i) => [p, i]).filter(([p]) => p.join() === params.points[index].join()).map(([, i]) => i);
      drag = { id: handled, indices, holder: ed.viewport.overlay.holder(handled), moved: false, params,
        plane: new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), at) };
      ed.viewport.orbit.enabled = false;
      addEventListener('pointermove', onDrag); addEventListener('pointerup', endDrag); addEventListener('pointercancel', endDrag);
    }, { capture: true });
  };

  const tool = {
    get active() { return !!session; },
    handles(id) {
      if (session || drag || !ed.viewport) return;
      grab();
      const had = markers.children.length > 0;
      handled = id;
      // Les poignées des guirlandes vivent dans leur propre groupe : rien à effacer si aucune n'était montrée.
      if (had || pointsOf(id)) showHandles();
    },
    // style : type de fils proposé au départ.
    start(chosen = null) {
      tool.cancel(); ed.garland.cancel();
      for (const other of [ed.fence, ed.river]) if (other !== tool) other?.cancel();
      if (chosen) style = chosen;
      ed.select(null); handled = null; clear();
      session = { points: [], shown: false, bar: null };
      session.bar = banner(); ed.viewport.canvas.parentElement.append(session.bar.node); session.bar.sync();
      ed.viewport.clickTool = onClick;
      ed.viewport.canvas.addEventListener('pointermove', onMove); addEventListener('keydown', onKey, { capture: true });
      ed.viewport.canvas.style.cursor = 'crosshair';
    },
    back() { if (session?.points.length) { session.points.pop(); session.bar.sync(); draw(); } },
    close() { if (kind.closable && session?.points.length > 2) { session.points.push(session.points[0].clone()); tool.finish(); } },
    stop() {
      if (!session) return null;
      const done = session; session = null; cancelAnimationFrame(frame); frame = 0; clear();
      if (done.shown) ed.viewport.overlay.removeElement(PREVIEW);
      done.bar.node.remove(); ed.viewport.clickTool = null; ed.viewport.canvas.style.cursor = '';
      ed.viewport.canvas.removeEventListener('pointermove', onMove); removeEventListener('keydown', onKey, { capture: true });
      return done;
    },
    cancel() { if (tool.stop()) say(t(kind.cancelled)); },
    finish() {
      if (!session || session.points.length < 2) return;
      const done = tool.stop();
      ed.addGarland(spec(done.points));
      say(t(kind.done));
    }
  };
  return tool;
}
