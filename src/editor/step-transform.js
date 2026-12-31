// Ajustements sans glisser : les flèches du clavier et le panneau « Placement ».
// Les flèches suivent la fonction choisie (Déplacer, Tourner, Taille).
import * as THREE from 'three';
import { UP, turn } from './placing.js';
import { takesLetters } from './typing.js';

export function installSteps(viewport) {
  const { camera, callbacks } = viewport;
  let session = null, timer = 0;
  const redraw = () => { if (!viewport.engine.running) viewport.engine.renderStill?.(); };

  // Objets que l'on peut régler : rien si la sélection est verrouillée, fixe (sol, mur) ou est la caméra.
  function movable() {
    if (viewport.selection?.kind === 'camera' || !viewport.gizmo.object || viewport.cameraView || viewport.clickTool) return [];
    return callbacks.canTransform?.() === false ? [] : viewport.group.filter(item => item.object);
  }
  // Un objet sans parent (sapin de base en cours de conversion) est déjà dans le repère du monde.
  const place = (object, world) => object.position.copy(object.parent ? object.parent.worldToLocal(world.clone()) : world);

  // Une suite de petits changements ne fait qu'une étape d'annulation.
  function live(change) {
    if (!session) {
      const items = movable();
      if (!items.length) return false;
      for (const item of items) if (item.kind === 'base') viewport.overlay?.captureBase(item.object);
      callbacks.onTransformStart?.(viewport.group);
      session = { items, states: items.map(item => ({ position: item.object.position.clone(), quaternion: item.object.quaternion.clone(), scale: item.object.scale.clone() })) };
    }
    session.items.forEach((item, i) => {
      const object = item.object;
      change(object, session.states[i], item);
      // Un élément ne passe pas sous le sol ; une lumière reste libre.
      if (item.kind === 'element' && object.position.y < 0 && !object.getObjectByProperty('isLight', true)) object.position.y = 0;
      object.updateMatrixWorld(true);
    });
    callbacks.onTransform?.(viewport.selection, viewport.group);
    redraw();
    return true;
  }
  function flush() {
    clearTimeout(timer);
    if (!session) return;
    session = null;
    callbacks.onTransformEnd?.(viewport.group);
    redraw();
  }
  const edit = change => { flush(); if (live(change)) flush(); };

  // Ce que fait une flèche, selon la fonction choisie.
  function step(event) {
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1], PageUp: [0, 1], PageDown: [0, -1] };
    const [side, ahead] = arrows[event.key] ?? [];
    if (side === undefined) return null;
    const mod = event.ctrlKey || event.metaKey, pick = (normal, big, small) => event.shiftKey ? big : event.altKey ? small : normal;
    const raise = event.key.startsWith('Page') || (mod && ahead);
    if (raise || viewport.gizmo.mode === 'translate') {
      const length = (viewport.snapPrefs.move || viewport.snapStep()) * pick(1, 10, .2);
      if (raise) return object => { object.position.y += ahead * length; };
      // Suivant la vue, ramené aux axes de la scène pour rester prévisible.
      const forward = camera.getWorldDirection(new THREE.Vector3()).setY(0);
      if (Math.abs(forward.x) > Math.abs(forward.z)) forward.set(Math.sign(forward.x), 0, 0); else forward.set(0, 0, Math.sign(forward.z) || -1);
      const shift = new THREE.Vector3().crossVectors(forward, UP).multiplyScalar(side * length).addScaledVector(forward, ahead * length);
      return object => place(object, object.getWorldPosition(new THREE.Vector3()).add(shift));
    }
    if (viewport.gizmo.mode === 'rotate') {
      const angle = THREE.MathUtils.degToRad(pick(15, 45, 1)) * -(side || -ahead);
      return object => turn(object, angle);
    }
    const factor = (1 + pick(.05, .2, .01)) ** (side || ahead);
    return object => object.scale.multiplyScalar(factor);
  }

  // Renvoie true quand la touche est consommée.
  function key(event) {
    const focus = document.activeElement;
    const busy = takesLetters(focus) || focus?.closest?.('input, [role=slider], [role=separator], [role=menu], [role=tree], [role=listbox], [role=tablist]');
    const change = busy ? null : step(event);
    if (change && live(change)) {
      clearTimeout(timer);
      timer = setTimeout(flush, 500);
      return true;
    }
    if (!['Shift', 'Control', 'Meta', 'Alt'].includes(event.key)) flush();
    return false;
  }

  addEventListener('pointerdown', flush, { capture: true });
  addEventListener('blur', flush);

  return { key, edit, live, flush, get movable() { return movable().length > 0; } };
}
