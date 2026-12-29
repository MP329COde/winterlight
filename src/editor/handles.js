// Manipulation directe de l'objet choisi (ajouté ou du décor d'origine), sans changer d'outil : on le glisse pour le déplacer
// (Maj : monter et descendre), l'anneau au sol le tourne, la boule au-dessus l'agrandit. Échap annule.
import * as THREE from 'three';
import { t } from '../i18n.js';
import { solidBounds } from '../resting.js';
import './handles.css';

const UP = new THREE.Vector3(0, 1, 0);

export function installHandles(viewport) {
  const { canvas, camera } = viewport;
  const root = new THREE.Group();
  const flat = (geometry, color, opacity = .95) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false }));
    mesh.renderOrder = 10;
    return mesh;
  };
  const ring = flat(new THREE.TorusGeometry(1, .018, 8, 72), 0xf2c46d);
  const ringGrip = flat(new THREE.TorusGeometry(1, .09, 8, 48), 0, 0);
  ring.rotation.x = ringGrip.rotation.x = Math.PI / 2;
  const knob = flat(new THREE.SphereGeometry(1, 20, 14), 0xf2c46d);
  const stem = flat(new THREE.CylinderGeometry(.2, .2, 1, 6), 0xf2c46d, .7);
  root.add(ring, ringGrip, knob, stem);
  root.visible = false;
  viewport.helpers.add(root);

  let target = null, drag = null, drawn = 1;
  const box = new THREE.Box3(), size = new THREE.Vector3(), ray = new THREE.Raycaster();
  const redraw = () => { if (!viewport.engine.running) viewport.engine.renderStill?.(); };
  const aim = event => {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1), camera);
    return ray;
  };
  const onFloor = (event, y) => aim(event).ray.intersectPlane(new THREE.Plane(UP, -y), new THREE.Vector3());

  // Barre posée sur l'objet : tout ce qui sert à le placer est à côté de lui, pas à l'autre bout de l'écran.
  const bar = document.createElement('div');
  bar.className = 'ed-objbar';
  bar.hidden = true;
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', t('Placer l’objet'));
  const act = (glyph, label, run, extra = '') => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = extra;
    button.textContent = glyph;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', event => run(event));
    bar.append(button);
    return button;
  };
  act('⟲', t('Tourner vers la gauche (Maj : 5°)'), event => edit(object => turn(object, THREE.MathUtils.degToRad(event.shiftKey ? 5 : 15))));
  act('⟳', t('Tourner vers la droite (Maj : 5°)'), event => edit(object => turn(object, -THREE.MathUtils.degToRad(event.shiftKey ? 5 : 15))));
  act(t('Face à moi'), t('Tourner l’objet vers la caméra'), () => edit(face), 'text');
  act('−', t('Plus petit'), () => edit(object => object.scale.multiplyScalar(1 / 1.1)));
  act('+', t('Plus grand'), () => edit(object => object.scale.multiplyScalar(1.1)));
  act(t('Poser'), t('Poser sur ce qu’il y a dessous'), () => viewport.callbacks.onAction?.('drop'), 'text');
  act(t('Dupliquer'), t('Dupliquer (Ctrl+D)'), () => viewport.callbacks.onAction?.('duplicate'), 'text keep');
  act('✕', t('Supprimer (Suppr)'), () => viewport.callbacks.onAction?.('delete'), 'danger keep');
  canvas.parentElement.append(bar);

  const movable = () => viewport.group.filter(item => (item.kind === 'element' || item.kind === 'base') && item.object);
  // Un objet droit ne garde qu'un angle : sinon l'inspecteur montrait « 180 / -75 / 180 ».
  function turn(object, angle, from = object.quaternion.clone()) {
    const upright = new THREE.Euler().setFromQuaternion(from, 'YXZ');
    object.quaternion.copy(from);
    if (Math.abs(upright.x) < 1e-4 && Math.abs(upright.z) < 1e-4) {
      const yaw = upright.y + angle;
      object.rotation.set(0, Math.atan2(Math.sin(yaw), Math.cos(yaw)), 0, 'XYZ');
    } else object.rotateOnWorldAxis(UP, angle);
  }
  function face(object) {
    const at = object.parent.worldToLocal(camera.position.clone()).sub(object.position);
    turn(object, Math.atan2(at.x, at.z), new THREE.Quaternion());
  }
  // Un clic de la barre : une seule étape d'annulation, comme un geste dans la vue.
  function edit(change) {
    const items = movable();
    if (!items.length) return;
    for (const item of items) if (item.kind === 'base') viewport.overlay?.captureBase(item.object);
    viewport.callbacks.onTransformStart?.(viewport.group);
    for (const item of items) { change(item.object); item.object.updateMatrixWorld(true); }
    viewport.callbacks.onTransform?.(viewport.selection, viewport.group);
    viewport.callbacks.onTransformEnd?.(viewport.group);
    update(); redraw();
  }

  // Surfaces qui portent un objet : visibles, opaques, tournées vers le haut.
  function support(origin, direction, skip, far = 60) {
    const caster = new THREE.Raycaster(origin, direction, 0, far);
    caster.camera = camera;
    for (const hit of caster.intersectObjects(viewport.engine.scene.children, true)) {
      const object = hit.object, material = [object.material].flat()[0];
      if (!object.isMesh || object.isInstancedMesh || !material || (material.transparent && material.opacity < .9) || material.blending === THREE.AdditiveBlending) continue;
      let usable = true;
      for (let o = object; o; o = o.parent) if (!o.visible || skip.has(o) || o === viewport.helpers) { usable = false; break; }
      if (!usable) continue;
      const normal = hit.face?.normal.clone().transformDirection(object.matrixWorld);
      // Le premier objet touché décide : un mur masque le sol qui est derrière lui.
      return normal && normal.y > .6 && normal.dot(direction) < 0 ? hit.point : null;
    }
    return null;
  }
  function screen(point) {
    const rect = canvas.getBoundingClientRect(), at = point.clone().project(camera);
    return { x: rect.left + (at.x + 1) / 2 * rect.width, y: rect.top + (1 - at.y) / 2 * rect.height, behind: at.z > 1 };
  }
  // Un objet qui repose (ou s'enfonce) suit les surfaces ; un objet suspendu garde sa hauteur.
  function rest(items) {
    const bounds = solidBounds(items[0].object);
    if (bounds.isEmpty()) return null;
    const base = bounds.getCenter(new THREE.Vector3()).setY(bounds.min.y);
    const skip = new Set(items.map(item => item.object));
    const probe = base.clone().setY(bounds.min.y + Math.min(.3, (bounds.max.y - bounds.min.y) / 2));
    const under = support(probe, new THREE.Vector3(0, -1, 0), skip);
    return under && Math.abs(under.y - bounds.min.y) < .3 ? { base, skip } : null;
  }

  // En déplacement, l'objet se saisit directement : les flèches ne feraient qu'encombrer. R et S les rappellent.
  function arrows() {
    const plain = !!target && viewport.gizmo.mode === 'translate';
    viewport.gizmo.enabled = !plain;
    // Sans objet, la poignée reste cachée.
    viewport.gizmo.getHelper().visible = !!viewport.gizmo.object && !plain;
    if (plain) viewport.gizmo.axis = null;
  }

  function update() {
    arrows();
    root.visible = !!target?.parent && viewport.showHelpers;
    bar.hidden = !root.visible || !!drag?.moved || !!viewport.clickTool;
    if (!root.visible) return;
    box.setFromObject(target);
    if (box.isEmpty()) { root.visible = false; bar.hidden = true; return; }
    box.getSize(size);
    const center = box.getCenter(new THREE.Vector3());
    // Borné : autour d'un grand tapis, un anneau à sa taille couvrait toute la vue.
    const radius = THREE.MathUtils.clamp(Math.hypot(size.x, size.z) / 2 * 1.1, .45, 1.4);
    ring.position.set(center.x, box.min.y + .02, center.z);
    ringGrip.position.copy(ring.position);
    // L'anneau est redessiné à sa taille (une mise à l'échelle épaissirait le trait).
    if (Math.abs(radius - drawn) > .02) {
      drawn = radius;
      ring.geometry.dispose(); ringGrip.geometry.dispose();
      ring.geometry = new THREE.TorusGeometry(radius, .014, 8, 72);
      ringGrip.geometry = new THREE.TorusGeometry(radius, .09, 8, 48);
    }
    // Boule et tige de taille constante à l'écran.
    const unit = camera.position.distanceTo(center) * .012;
    knob.position.set(center.x, box.max.y + unit * 5, center.z);
    knob.scale.setScalar(unit);
    stem.position.set(center.x, box.max.y + unit * 2.5, center.z);
    stem.scale.set(unit, unit * 5, unit);
    if (bar.hidden) return;
    // Une lumière seule ne se tourne ni ne s'agrandit : sa barre ne garde que dupliquer et supprimer.
    bar.classList.toggle('lamp', !!target.getObjectByProperty('isLight', true) && !target.getObjectByProperty('isMesh', true));
    // Au-dessus de la boule ; sous l'objet quand il touche le haut de la vue ; toujours dans la vue.
    const host = canvas.parentElement.getBoundingClientRect();
    const top = screen(knob.position), bottom = screen(ring.position.clone().setY(box.min.y));
    if (top.behind) { bar.hidden = true; return; }
    const width = bar.offsetWidth, height = bar.offsetHeight;
    let y = top.y - host.top - height - 18;
    if (y < 64) y = bottom.y - host.top + 36;
    bar.style.left = `${Math.round(THREE.MathUtils.clamp(top.x - host.left - width / 2, 8, Math.max(8, host.width - width - 8)))}px`;
    bar.style.top = `${Math.round(THREE.MathUtils.clamp(y, 64, Math.max(64, host.height - height - 8)))}px`;
  }

  // Ce que le pointeur saisirait : la boule, l'anneau, ou l'élément choisi lui-même.
  function grab(event) {
    if (root.visible) {
      aim(event);
      knob.updateMatrixWorld(); ringGrip.updateMatrixWorld();
      if (ray.intersectObject(knob).length) return 'scale';
      // La poignée de déplacement l'emporte sur l'anneau.
      if (!viewport.gizmo.axis && ray.intersectObject(ringGrip).length) return 'rotate';
    }
    if (viewport.gizmo.axis) return null;
    const hit = viewport.hitAt(event);
    return hit && viewport.group.some(item => item.kind === hit.kind && (hit.kind === 'element' ? item.id === hit.id : item.name === hit.name)) ? 'move' : null;
  }

  function start(event) {
    if (event.button !== 0 || viewport.clickTool || !viewport.group.length || !viewport.gizmo.object) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const kind = grab(event);
    if (!kind || (kind !== 'move' && !target)) return;
    const items = viewport.group.filter(item => (item.kind === 'element' || item.kind === 'base') && item.object);
    if (!items.length) return;
    const first = items[0].object, world = first.getWorldPosition(new THREE.Vector3());
    const under = aim(event).intersectObjects(items.map(item => item.object), true)[0]?.point ?? world;
    drag = { kind, items, pointer: event.pointerId, x: event.clientX, y: event.clientY, moved: false, height: under.y,
      from: onFloor(event, kind === 'rotate' ? ring.position.y : under.y), center: ring.position.clone(),
      resting: kind === 'move' ? rest(items) : null, turn: 0, wheel: 0,
      states: items.map(item => ({ position: item.object.position.clone(), quaternion: item.object.quaternion.clone(), scale: item.object.scale.clone() })) };
    if (drag.resting) {
      const at = screen(drag.resting.base);
      drag.offset = { x: event.clientX - at.x, y: event.clientY - at.y };
    }
    // Avant les contrôles d'orbite posés sur le canevas : la vue ne tourne pas pendant le geste.
    event.stopPropagation();
    viewport.orbit.enabled = false;
    canvas.setPointerCapture(event.pointerId);
  }

  function move(event) {
    if (!drag) {
      if (event.target === canvas && !event.buttons && viewport.group.length) canvas.style.cursor = { scale: 'ns-resize', rotate: 'grab', move: 'move' }[grab(event)] ?? '';
      return;
    }
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      // État d'origine du décor conservé (annuler, rétablir la position d'origine).
      for (const item of drag.items) if (item.kind === 'base') viewport.overlay?.captureBase(item.object);
      viewport.callbacks.onTransformStart?.(viewport.group);
      bar.hidden = true;
    }
    // Déplacement posé : le point d'appui suit la surface visée (sol, table, rebord).
    let landed = null;
    if (drag.kind === 'move' && drag.resting && !event.shiftKey) {
      aim({ clientX: event.clientX - drag.offset.x, clientY: event.clientY - drag.offset.y });
      const hit = support(ray.ray.origin.clone(), ray.ray.direction.clone(), drag.resting.skip);
      if (!hit) return;
      const to = hit.clone();
      if (viewport.snapEnabled) {
        const step = viewport.snapPrefs.move || viewport.snapStep();
        to.x = Math.round(to.x / step) * step; to.z = Math.round(to.z / step) * step;
      }
      landed = to.sub(drag.resting.base);
    }
    drag.items.forEach((item, i) => {
      const object = item.object, was = drag.states[i];
      if (landed) {
        const at = object.parent.localToWorld(was.position.clone()).add(landed);
        object.position.copy(object.parent.worldToLocal(at));
      } else if (drag.kind === 'move') {
        if (event.shiftKey) {
          const metre = camera.position.distanceTo(object.position) * 2 * Math.tan(camera.fov * Math.PI / 360) / canvas.clientHeight;
          // Un objet du décor est placé dans le repère de son parent : on ne le borne pas au sol.
          object.position.set(was.position.x, item.kind === 'element' ? Math.max(0, was.position.y - dy * metre) : was.position.y - dy * metre, was.position.z);
        } else {
          const to = onFloor(event, drag.height);
          if (!to || !drag.from) return;
          const delta = to.sub(drag.from);
          const step = viewport.snapEnabled ? viewport.snapPrefs.move || viewport.snapStep() : .01;
          delta.set(Math.round(delta.x / step) * step, 0, Math.round(delta.z / step) * step);
          // Du repère du monde à celui du parent (une pièce d'un meuble, par exemple).
          const at = object.parent.localToWorld(was.position.clone()).add(delta);
          object.position.copy(object.parent.worldToLocal(at));
        }
      } else if (drag.kind === 'rotate') {
        const to = onFloor(event, drag.center.y);
        if (!to || !drag.from) return;
        const angleOf = point => Math.atan2(point.x - drag.center.x, point.z - drag.center.z);
        let angle = angleOf(to) - angleOf(drag.from);
        if (viewport.snapEnabled) { const step = THREE.MathUtils.degToRad(viewport.snapPrefs.rotate); angle = Math.round(angle / step) * step; }
        turn(object, angle, was.quaternion);
      } else {
        object.scale.copy(was.scale).multiplyScalar(THREE.MathUtils.clamp(Math.exp(-dy / 200), .1, 10));
      }
      if (drag.kind === 'move' && drag.turn) turn(object, drag.turn, was.quaternion);
      object.updateMatrixWorld(true);
    });
    viewport.callbacks.onTransform?.(viewport.selection, viewport.group);
    redraw();
  }

  function end(cancel = false) {
    if (!drag) return;
    const done = drag;
    drag = null;
    viewport.orbit.enabled = !viewport.cameraView;
    if (canvas.hasPointerCapture(done.pointer)) canvas.releasePointerCapture(done.pointer);
    if (!done.moved) return;
    if (cancel) {
      done.items.forEach((item, i) => { const was = done.states[i]; item.object.position.copy(was.position); item.object.quaternion.copy(was.quaternion); item.object.scale.copy(was.scale); });
      viewport.callbacks.onTransform?.(viewport.selection, viewport.group);
    }
    viewport.callbacks.onTransformEnd?.(viewport.group);
    redraw();
  }

  // Molette ou deux doigts pendant qu'on tient l'objet : il tourne, la vue ne bouge pas.
  addEventListener('wheel', event => {
    if (!drag) return;
    event.preventDefault(); event.stopImmediatePropagation();
    drag.wheel += event.deltaY || event.deltaX;
    const steps = Math.trunc(drag.wheel / 40);
    if (!steps) return;
    drag.wheel -= steps * 40;
    const angle = -THREE.MathUtils.degToRad(viewport.snapEnabled ? viewport.snapPrefs.rotate : 10) * Math.sign(steps);
    if (!drag.moved) {
      drag.moved = true; bar.hidden = true;
      for (const item of drag.items) if (item.kind === 'base') viewport.overlay?.captureBase(item.object);
      viewport.callbacks.onTransformStart?.(viewport.group);
    }
    drag.turn += angle;
    for (const item of drag.items) { turn(item.object, angle); item.object.updateMatrixWorld(true); }
    viewport.callbacks.onTransform?.(viewport.selection, viewport.group);
    redraw();
  }, { capture: true, passive: false });

  canvas.parentElement.addEventListener('pointerdown', event => { if (event.target === canvas) start(event); }, { capture: true });
  addEventListener('pointermove', move);
  addEventListener('pointerup', () => end());
  addEventListener('pointercancel', () => end(true));
  addEventListener('keydown', event => { if (event.key === 'Escape' && drag) { event.preventDefault(); event.stopImmediatePropagation(); end(true); } }, { capture: true });

  return { update, attach(object) { target = object; update(); } };
}
