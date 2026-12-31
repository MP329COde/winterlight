// Guirlande point par point : on clique les coins dans la vue, le fil se dessine aussitôt ; chaque
// segment se règle ensuite à part (forme, couleurs, rythme). Voir src/garland-wire.js pour les tracés.
import { openBlinkEditor } from './blink-editor.js';
import { defaultProgram } from '../blink-program.js';
import * as THREE from 'three';
import { HELPER_LAYER } from '../scene-overlay.js';
import { ELEMENT_TYPES, uniqueId } from '../scene-data.js';
import { MAX_POINTS, insertSegment, removeSegment, segmentStyle, tautPoints } from '../garland-wire.js';
import { el } from './fields.js';
import { GARLAND_PRESETS, applyPreset } from '../garland-presets.js';
import { planGarland } from '../ai/garland.js';
import { icon } from './icons.js';
import { t } from '../i18n.js';

const PREVIEW = 'guirlande-apercu', SNAP = 16;
export const SHAPE_LABELS = { swag: 'Feston', straight: 'Tendue', arc: 'Arche', wave: 'Ondulée', zigzag: 'Zigzag', spiral: 'Enroulée', scallop: 'Petits festons', icicles: 'Stalactites', curtain: 'Rideau' };
const round = v => Math.round(v * 1000) / 1000 || 0;

// Surface réelle et visible : ni aide, ni halo, ni vitre, ni cache d'ombre.
function solid(object, skip) {
  const { material } = object;
  if (!object.isMesh || object.userData.noAO || material?.visible === false || material?.colorWrite === false || (material?.transparent && material.opacity < .5)) return false;
  for (let o = object; o; o = o.parent) if (!o.visible || o.userData.editorHelper || skip(o)) return false;
  return true;
}

// Appuis à ajouter entre deux points pour que le fil passe devant le relief qu'il traverserait (hotte, poutre).
// Seuls comptent les objets réellement traversés : un meuble qui masque simplement le fil ne le dévie pas.
export function reliefPoints(viewport, from, to, skip = () => false) {
  const length = from.distanceTo(to), STEPS = 48, ray = new THREE.Raycaster(), eye = viewport.camera.getWorldPosition(new THREE.Vector3());
  if (length < .1) return [];
  ray.camera = viewport.camera; // requis par les halos (sprites)
  const crossed = new Set(), axis = to.clone().sub(from).normalize();
  ray.near = .05; ray.far = length - .05;
  // Lignes décalées vers l'œil : une hotte ou une poutre laisse souvent un interstice contre le mur.
  const lines = [0, .12, .3].flatMap(gap => [[from, axis], [to, axis.clone().negate()]].map(([p, way]) => [p.clone().add(eye.clone().sub(p).setLength(gap)), way]));
  for (const [start, way] of lines) {
    ray.set(start, way);
    for (const { object } of ray.intersectObjects(viewport.engine.scene.children, true)) if (solid(object, skip)) crossed.add(object);
  }
  if (!crossed.size) return [];
  const targets = [...crossed], at = i => from.clone().lerp(to, i / STEPS), lifts = [];
  ray.near = 0;
  for (let i = 0; i <= STEPS; i++) {
    const p = at(i), distance = p.distanceTo(eye);
    ray.set(eye, p.clone().sub(eye).normalize()); ray.far = distance;
    const hit = ray.intersectObjects(targets, false)[0], lift = hit ? distance - hit.distance + .06 : 0;
    lifts.push(lift > 3 ? 0 : lift);
  }
  return tautPoints(lifts).map(([i, lift]) => { const p = at(i); return p.add(eye.clone().sub(p).setLength(lift)); });
}

// Point visé dans la scène, aimanté au coin le plus proche à l'écran, un peu décollé de la surface.
export function surfacePoint(viewport, x, y, skip = () => false) {
  const { camera, engine } = viewport, rect = viewport.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
  // Avant la première image, les objets n'ont pas encore leur place définitive.
  engine.scene.updateMatrixWorld(); camera.updateMatrixWorld();
  ray.setFromCamera(new THREE.Vector2((x - rect.left) / rect.width * 2 - 1, 1 - (y - rect.top) / rect.height * 2), camera);
  const hit = ray.intersectObjects(engine.scene.children, true).find(({ object, distance }) => distance < 80 && solid(object, skip));
  if (!hit) return null;
  const point = hit.point.clone(), matrix = hit.object.matrixWorld.clone();
  if (hit.object.isInstancedMesh) { const own = new THREE.Matrix4(); hit.object.getMatrixAt(hit.instanceId, own); matrix.multiply(own); }
  const normal = hit.face ? hit.face.normal.clone().transformDirection(matrix) : new THREE.Vector3();
  if (normal.dot(ray.ray.direction) > 0) normal.negate();
  let snapped = false;
  if (hit.face) {
    const at = hit.object.geometry.attributes.position, corner = new THREE.Vector3(), screen = new THREE.Vector3(); let best = SNAP;
    for (const index of [hit.face.a, hit.face.b, hit.face.c]) {
      corner.fromBufferAttribute(at, index).applyMatrix4(matrix); screen.copy(corner).project(camera);
      const d = Math.hypot((screen.x + 1) / 2 * rect.width - (x - rect.left), (1 - screen.y) / 2 * rect.height - (y - rect.top));
      if (d < best) { best = d; point.copy(corner); snapped = true; }
    }
  }
  return { point: point.addScaledVector(normal, .035), snapped };
}

export function createGarlandTool(ed, { say }) {
  let session = null;
  const markers = new THREE.Group(); markers.userData.editorHelper = true;
  const dot = (point, color, size = .045) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(size, 14, 10), new THREE.MeshBasicMaterial({ color, depthTest: false, toneMapped: false }));
    m.position.copy(point); m.layers.set(HELPER_LAYER); m.renderOrder = 50; m.raycast = () => {}; m.userData.editorHelper = true; markers.add(m); return m;
  };
  const clear = () => { for (const m of [...markers.children]) { m.geometry.dispose(); m.material.dispose(); m.removeFromParent(); } markers.removeFromParent(); };
  const mark = points => { clear(); ed.viewport.engine.scene.add(markers); points.forEach((p, i) => dot(p, i === points.length - 1 ? '#ffd36b' : '#7fd0ff')); };
  const elementOf = id => ed.doc.elements.find(item => item.id === id);
  const local = (holder, world) => { holder.updateWorldMatrix(true, false); return holder.worldToLocal(world.clone()).toArray().map(round); };

  // Préréglage retenu pour les prochaines poses (barre de dessin et pose automatique).
  let preset = '';
  const styled = params => preset ? applyPreset(params, preset) : params;
  const freshId = () => uniqueId('guirlande', ed.doc.elements.map(item => item.id));
  function spec(points) {
    const first = points[0];
    return { id: freshId(), type: 'stringlights', position: first.toArray().map(round), rotation: [0, 0, 0], scale: [1, 1, 1],
      params: styled({ ...ELEMENT_TYPES.stringlights.defaults, sag: .18, points: points.map(p => p.clone().sub(first).toArray().map(round)), segments: points.slice(1).map(() => ({})) }) };
  }
  function presetSelect() {
    const select = el('select', { ariaLabel: t('Préréglage de guirlande') }, el('option', { value: '', textContent: t('Guirlande simple') }),
      ...GARLAND_PRESETS.map(item => el('option', { value: item.id, textContent: t(item.label) })));
    select.value = preset; select.name = 'garland-preset';
    select.addEventListener('change', () => { preset = select.value; if (session) draw(); });
    return select;
  }
  function draw(hover = null) {
    const { overlay } = ed.viewport, points = hover ? [...session.points, hover] : session.points;
    if (points.length > 1) { overlay.setElement({ ...spec(points), id: PREVIEW }); session.shown = true; }
    else if (session.shown) { overlay.removeElement(PREVIEW); session.shown = false; }
    mark(points);
  }
  const skip = object => object.userData.elementId === PREVIEW;
  function banner() {
    const count = el('strong'), finish = el('button', { type: 'button', className: 'ed-button primary', textContent: t('Terminer') }), undo = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Retirer le dernier point') }),
      cancel = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Abandonner') });
    finish.addEventListener('click', () => tool.finish()); undo.addEventListener('click', () => tool.back()); cancel.addEventListener('click', () => tool.cancel());
    const follow = el('input', { type: 'checkbox', checked: true });
    follow.addEventListener('change', () => { session.follow = follow.checked; follow.blur(); });
    const node = el('div', { className: 'ed-garland-bar', role: 'status' }, count, el('span', { textContent: t('Cliquez les points d’accroche : le fil s’aimante aux coins.') }), presetSelect(), el('label', { className: 'ed-garland-follow', title: t('Ajoute des points sur les arêtes pour que le fil ne traverse pas le décor') }, follow, el('span', { textContent: t('Suivre les reliefs') })), undo, finish, cancel);
    return { node, sync: () => { const n = session.points.length; count.textContent = t('{count} point(s)', { count: n }); undo.disabled = !session.steps.length; finish.disabled = n < 2; } };
  }
  function onKey(event) {
    if (!session || document.querySelector('dialog[open]')) return;
    const action = { Enter: () => tool.finish(), Escape: () => tool.cancel(), Backspace: () => tool.back() }[event.key];
    if (!action) return;
    event.preventDefault(); event.stopImmediatePropagation(); action();
  }
  let frame = 0, last = null;
  function onMove(event) {
    last = [event.clientX, event.clientY];
    if (frame || event.buttons) return;
    frame = requestAnimationFrame(() => { frame = 0; if (!session) return; const at = surfacePoint(ed.viewport, ...last, skip); ed.viewport.canvas.style.cursor = at?.snapped ? 'cell' : 'crosshair'; draw(at?.point ?? null); });
  }

  // Poignées : les points d'une guirlande choisie se déplacent à la souris (un pas d'historique par geste).
  let handled = null, drag = null;
  const pointsOf = id => {
    const element = elementOf(id), holder = ed.viewport.overlay?.holder(id);
    if (element?.type !== 'stringlights' || element.params.points.length < 2 || !holder) return null;
    holder.updateWorldMatrix(true, false);
    return element.params.points.map(p => holder.localToWorld(new THREE.Vector3(...p)));
  };
  function showHandles() {
    clear();
    const points = handled && pointsOf(handled);
    if (!points) return;
    ed.viewport.engine.scene.add(markers);
    for (const p of points) dot(p, '#7fd0ff', .055);
  }
  function handleAt(event) {
    const points = handled && pointsOf(handled);
    if (!points) return -1;
    const rect = ed.viewport.canvas.getBoundingClientRect(), screen = new THREE.Vector3();
    let best = -1, near = 14;
    points.forEach((p, i) => {
      screen.copy(p).project(ed.viewport.camera);
      const d = Math.hypot((screen.x + 1) / 2 * rect.width - (event.clientX - rect.left), (1 - screen.y) / 2 * rect.height - (event.clientY - rect.top));
      if (screen.z < 1 && d < near) { near = d; best = i; }
    });
    return best;
  }
  // Pendant le geste : sur la surface visée, sinon dans le plan du point face à la caméra.
  function dragTarget(event) {
    const self = object => { for (let o = object; o; o = o.parent) if (o === drag.holder) return true; return false; };
    const hit = surfacePoint(ed.viewport, event.clientX, event.clientY, self);
    if (hit) return hit.point;
    const rect = ed.viewport.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2), ed.viewport.camera);
    return ray.ray.intersectPlane(drag.plane, new THREE.Vector3());
  }
  function onDrag(event) {
    if (!drag) return;
    const at = dragTarget(event);
    if (!at) return;
    drag.params.points[drag.index] = local(drag.holder, at);
    drag.moved = true;
    ed.viewport.overlay.setElement({ ...elementOf(drag.id), params: drag.params });
    drag.holder = ed.viewport.overlay.holder(drag.id);
    markers.children[drag.index]?.position.copy(at);
  }
  function endDrag() {
    removeEventListener('pointermove', onDrag); removeEventListener('pointerup', endDrag); removeEventListener('pointercancel', endDrag);
    if (!drag) return;
    const done = drag; drag = null; ed.viewport.orbit.enabled = true;
    if (done.moved) ed.updateElement(done.id, item => { item.params.points = done.params.points; }, 'element');
    showHandles();
  }
  // Posé au premier choix : à la création de l'outil, la vue 3D n'existe pas encore.
  let grabbing = false;
  const grab = () => { if (grabbing || !ed.viewport) return; grabbing = true; ed.viewport.canvas.parentElement.addEventListener('pointerdown', event => {
    if (session || event.button !== 0 || event.target !== ed.viewport.canvas) return;
    const index = handleAt(event);
    if (index < 0) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const holder = ed.viewport.overlay.holder(handled), at = pointsOf(handled)[index];
    drag = { id: handled, index, holder, moved: false, params: structuredClone(elementOf(handled).params),
      plane: new THREE.Plane().setFromNormalAndCoplanarPoint(ed.viewport.camera.getWorldDirection(new THREE.Vector3()), at) };
    ed.viewport.orbit.enabled = false;
    addEventListener('pointermove', onDrag); addEventListener('pointerup', endDrag); addEventListener('pointercancel', endDrag);
  }, { capture: true }); };

  const tool = {
    get active() { return !!session; },
    presetSelect,
    // Style choisi en image dans la bibliothèque, pour le dessin comme pour la pose automatique.
    get preset() { return preset; },
    set preset(id) { preset = id; if (session) draw(); },
    handles(id) { if (session || drag || !ed.viewport) return; grab(); handled = id; showHandles(); },
    // Pose automatique autour de l'objet choisi (ou au plafond) : une guirlande en un clic, réglable ensuite.
    place(style) {
      if (session) tool.cancel();
      const object = ed.viewport.selection?.object ?? null;
      let box = null;
      if (object) {
        object.updateWorldMatrix(true, true);
        const bounds = new THREE.Box3().setFromObject(object, true);
        if (!bounds.isEmpty()) box = { min: bounds.min.toArray(), max: bounds.max.toArray() };
      }
      if (!box && style !== 'ceiling') { say(t('Choisissez d’abord l’objet à décorer.'), 'error'); return; }
      // Sans objet choisi, le tour du plafond suit une pièce de taille courante.
      const [planned] = planGarland({ style, box, room: box ? null : { width: 8.4, depth: 6, height: 4.4 }, greenery: false });
      ed.addGarland({ id: freshId(), type: 'stringlights', position: planned.position, rotation: [0, 0, 0], scale: [1, 1, 1],
        params: styled({ ...ELEMENT_TYPES.stringlights.defaults, ...planned.params, segments: [] }) });
      say(t('Guirlande posée : ajustez ses points à la souris.'));
    },
    // extend : id d'une guirlande à prolonger ; sinon, nouvelle guirlande.
    start(extend = null) {
      if (session) tool.cancel();
      ed.fence?.cancel();
      ed.river?.cancel();
      const element = extend && elementOf(extend), holder = element && ed.viewport.overlay.holder(extend);
      const points = holder ? (holder.updateWorldMatrix(true, false), element.params.points.map(p => holder.localToWorld(new THREE.Vector3(...p)))) : [];
      if (!extend) ed.select(null);
      handled = null; clear();
      session = { extend: holder ? extend : null, from: points.length, points, steps: [], follow: true, shown: false, bar: null };
      session.bar = banner(); ed.viewport.canvas.parentElement.append(session.bar.node); session.bar.sync();
      ed.viewport.clickTool = event => { const at = surfacePoint(ed.viewport, event.clientX, event.clientY, skip); if (!at) { say(t('Visez une surface de la scène.'), 'error'); return; } if (session.points.length >= MAX_POINTS) { say(t('Cette guirlande a atteint son nombre maximal de points.'), 'error'); return; }
        if (session.points.at(-1)?.distanceTo(at.point) < .03) return;
        const previous = session.points.at(-1), bends = previous && session.follow ? reliefPoints(ed.viewport, previous, at.point, skip).slice(0, MAX_POINTS - 1 - session.points.length) : [];
        session.points.push(...bends, at.point); session.steps.push(bends.length + 1); session.bar.sync(); draw(); };
      ed.viewport.canvas.addEventListener('pointermove', onMove); addEventListener('keydown', onKey, { capture: true });
      ed.viewport.canvas.style.cursor = 'crosshair'; draw();
    },
    back() { if (session?.steps.length) { session.points.splice(-session.steps.pop()); session.bar.sync(); draw(); } },
    stop() {
      if (!session) return null;
      const done = session; session = null; cancelAnimationFrame(frame); frame = 0; clear();
      if (done.shown) ed.viewport.overlay.removeElement(PREVIEW);
      done.bar.node.remove(); ed.viewport.clickTool = null; ed.viewport.canvas.style.cursor = '';
      ed.viewport.canvas.removeEventListener('pointermove', onMove); removeEventListener('keydown', onKey, { capture: true });
      return done;
    },
    cancel() { if (tool.stop()) say(t('Guirlande annulée.')); },
    finish() {
      if (!session || session.points.length < 2) return;
      const done = tool.stop();
      if (done.extend) {
        const holder = ed.viewport.overlay.holder(done.extend), added = done.points.slice(done.from).map(p => local(holder, p));
        if (added.length) ed.updateElement(done.extend, item => { item.params.points.push(...added); while (item.params.segments.length < item.params.points.length - 1) item.params.segments.push({}); }, 'element');
        return;
      }
      ed.addGarland(spec(done.points));
      say(t('Guirlande posée : réglez chaque segment à droite.'));
    },
    // Montre le segment n° index : ses deux extrémités s'allument.
    highlight(id, index) {
      if (session || drag) return;
      showHandles(); const element = elementOf(id), holder = ed.viewport.overlay.holder(id);
      if (index === null || !element || !holder) return;
      holder.updateWorldMatrix(true, false); ed.viewport.engine.scene.add(markers);
      for (const p of element.params.points.slice(index, index + 2)) dot(holder.localToWorld(new THREE.Vector3(...p)), '#ffd36b', .06);
    }
  };
  return tool;
}

export const PLACEMENTS = { ceiling: 'Tour du plafond', top: 'Sur le dessus', frame: 'Encadrement', around: 'En spirale autour', slope: 'Le long d’une pente' };
export function placementControls(ed) {
  const style = el('select', { ariaLabel: t('Pose automatique') }, ...Object.entries(PLACEMENTS).map(([value, text]) => el('option', { value, textContent: t(text) })));
  style.name = 'garland-placement'; style.value = 'top';
  const run = el('button', { type: 'button', className: 'ed-button secondary ed-garland-auto', textContent: t('Poser automatiquement') });
  run.addEventListener('click', () => ed.garland.place(style.value));
  const line = (text, control) => el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: t(text) }), control);
  return el('div', { className: 'ed-garland-place' }, line('Pose automatique', style), run);
}

// Guirlandes prêtes à l'emploi : un clic change toute l'apparence, le tracé reste.
export function presetGrid(params, choose) {
  return el('div', { className: 'ed-presets', role: 'group', ariaLabel: t('Préréglages') }, ...GARLAND_PRESETS.map(preset => {
    const button = el('button', { type: 'button', className: 'ed-preset', ariaPressed: String(Object.entries(preset.params).every(([key, value]) => JSON.stringify(params[key]) === JSON.stringify(value))) },
      el('i', { ariaHidden: 'true' }), el('span', { textContent: t(preset.label) }));
    preset.swatch.forEach((color, i) => button.firstChild.style.setProperty(`--${'abc'[i]}`, color));
    button.dataset.preset = preset.id;
    button.addEventListener('click', () => choose(preset.id));
    return button;
  }));
}

// Bouton « programme de clignotement » : ouvre la grille et remet le programme validé à « apply ».
export function programButton(program, active, apply) {
  const node = el('button', { type: 'button', className: 'ed-button secondary', textContent: t(active && program ? 'Modifier mon programme' : 'Créer mon programme de clignotement') });
  node.dataset.program = 'edit';
  node.addEventListener('click', async () => {
    const next = await openBlinkEditor(program ?? defaultProgram());
    if (next) apply(next);
  });
  return node;
}

// Liste des segments dans l'inspecteur : une ligne par morceau, dépliable.
export function segmentRows(ed, element) {
  const { points, segments } = element.params, labels = ELEMENT_TYPES.stringlights.valueLabels, rules = ELEMENT_TYPES.stringlights.params;
  const commit = change => ed.updateElement(element.id, item => { const list = item.params.segments; while (list.length < item.params.points.length - 1) list.push({}); change(item, list); }, 'element');
  // Le segment réglé reste ouvert, même si son ouverture n’a pas encore été notée (événement « toggle » différé).
  const set = (i, key, value) => (ed.openSegments ??= new Set()).add(`${element.id}:${i}`) && commit((item, list) => { if (value === '') delete list[i][key]; else list[i][key] = value; });
  const line = (text, control) => el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: t(text) }), control);
  const pick = (i, key, table) => { const node = el('select', { ariaLabel: t('Segment {n}', { n: i + 1 }) }, el('option', { value: '', textContent: t('Comme la guirlande') }), ...table.map(([value, text]) => el('option', { value, textContent: t(text) })));
    node.dataset.segment = `${i}:${key}`; node.value = segments[i]?.[key] ?? ''; node.addEventListener('change', () => set(i, key, node.value)); return node; };
  const flag = (i, key) => { const node = el('input', { type: 'checkbox', checked: !!segmentStyle(element.params, i)[key] }); node.dataset.segment = `${i}:${key}`; node.addEventListener('change', () => commit((item, list) => { list[i][key] = node.checked; })); return node; };
  const slide = (i, key, min, max, step, value) => { const node = el('input', { type: 'number', min, max, step, value, ariaLabel: t('Segment {n} — {key}', { n: i + 1, key }) }); node.dataset.segment = `${i}:${key}`; node.addEventListener('change', () => { const next = Number(node.value); if (Number.isFinite(next)) set(i, key, Math.max(min, Math.min(max, next))); }); return node; };
  const small = (name, title, run, disabled = false) => { const node = el('button', { type: 'button', className: 'ed-mini', title: t(title), ariaLabel: t(title), disabled }); node.append(typeof name === 'string' && name.length > 2 ? icon(name, 14) : name); node.addEventListener('click', run); return node; };
  ed.openSegments ??= new Set();
  const rows = points.slice(1).map((_, i) => {
    const style = segmentStyle(element.params, i), key = `${element.id}:${i}`, color = el('input', { type: 'color', value: style.bulbColor });
    color.dataset.segment = `${i}:bulbColor`;
    color.addEventListener('change', () => commit((item, list) => { list[i].colors = 'custom'; list[i].bulbColor = color.value; }));
    const all = el('button', { type: 'button', className: 'ed-mini', textContent: t('Appliquer à toute la guirlande') });
    all.addEventListener('click', () => commit((item, list) => { const model = { ...list[i] }; for (let k = 0; k < list.length; k++) list[k] = { ...model }; }));
    const details = el('details', { className: 'ed-garland-segment', open: ed.openSegments.has(key) || (i === 0 && !ed.openSegments.size) },
      el('summary', {}, el('strong', { textContent: t('Segment {n}', { n: i + 1 }) }), el('small', { textContent: ` ${t(SHAPE_LABELS[style.shape])} · ${t(labels[style.blink])}` })),
      line('Forme', pick(i, 'shape', Object.entries(SHAPE_LABELS))), line('Forme des ampoules', pick(i, 'bulb', rules.bulb.values.map(v => [v, labels[v]]))),
      line('Feuillage', flag(i, 'greenery')), line('Essence du feuillage', pick(i, 'foliage', rules.foliage.values.map(v => [v, labels[v]]))),
      line('Épaisseur du feuillage', slide(i, 'fullness', .2, 3, .05, style.fullness)), line('Givre', slide(i, 'frost', 0, 1, .05, style.frost)),
      line('Ampoules', flag(i, 'lit')), line('Taille des ampoules', slide(i, 'bulbSize', .3, 3, .05, style.bulbSize)), line('Amplitude (m)', slide(i, 'size', 0, 1.5, .01, style.size)),
      line('Couleurs', pick(i, 'colors', rules.colors.values.map(v => [v, labels[v]]))), line('Couleur libre', color),
      line('Clignotement', pick(i, 'blink', rules.blink.values.map(v => [v, labels[v]]))),
      programButton(style.program, style.blink === 'program', program => commit((item, list) => { list[i].blink = 'program'; list[i].program = program; })), line('Vitesse', slide(i, 'speed', .2, 4, .1, style.speed)), line('Ampoules par mètre', slide(i, 'density', 2, 20, .5, style.density)),
      el('div', { className: 'ed-actions' }, all,
        small('+', 'Couper ce segment en deux', () => commit((item, list) => { const a = item.params.points[i], b = item.params.points[i + 1]; item.params.points.splice(i + 1, 0, a.map((v, k) => round((v + b[k]) / 2))); item.params.segments = insertSegment(list, i + 1).slice(0, item.params.points.length - 1); }), points.length >= MAX_POINTS),
        small('−', 'Retirer la fin de ce segment', () => commit((item, list) => { item.params.points.splice(i + 1, 1); item.params.segments = removeSegment(list, i + 1); }), points.length < 3)));
    details.addEventListener('toggle', () => { if (details.open) ed.openSegments.add(key); else ed.openSegments.delete(key); });
    details.addEventListener('pointerenter', () => ed.garland.highlight(element.id, i)); details.addEventListener('pointerleave', () => ed.garland.highlight(element.id, null));
    return details;
  });
  const extend = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Prolonger dans la vue') });
  extend.addEventListener('click', () => ed.garland.start(element.id));
  return [...rows, extend];
}
