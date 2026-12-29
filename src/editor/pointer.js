// Gestes sur la vue 3D : au trackpad, deux doigts tournent (Maj : déplacer) et le pincement zoome ;
// à la souris, la molette zoome. Le réglage « Pointeur » force l'un ou l'autre.
import * as THREE from 'three';
import { loadPrefs } from './prefs.js';

export const POINTERS = { auto: 'Détection automatique', trackpad: 'Trackpad', mouse: 'Souris' };

// Une molette de souris donne des crans (wheelDeltaY multiple de 120, sans composante horizontale) ;
// un trackpad donne des pixels, souvent dans les deux sens (wheelDeltaY = -3 × deltaY dans Chrome et Safari).
export function isTrackpadWheel(event) {
  if (event.deltaMode !== 0) return false;
  if (event.deltaX !== 0) return true;
  const notch = event.wheelDeltaY;
  if (!notch) return Math.abs(event.deltaY) < 40;
  return notch === -3 * event.deltaY && Math.abs(notch) % 120 !== 0;
}

export function wheelAction(event, trackpad) {
  if (event.ctrlKey || event.metaKey) return 'zoom';
  if (!trackpad) return event.shiftKey ? 'pan' : 'zoom';
  return event.shiftKey ? 'pan' : 'rotate';
}

export function installPointer({ viewport, canvas, mode, onKind }) {
  let trackpad = false, last = 0;
  const offset = new THREE.Vector3(), sphere = new THREE.Spherical(), side = new THREE.Vector3(), up = new THREE.Vector3();
  // Capture sur le parent : avant les contrôles d'orbite posés sur le canevas.
  (canvas.parentElement ?? canvas).addEventListener('wheel', event => {
    const { orbit, camera } = viewport;
    if (event.target !== canvas) return;
    event.preventDefault();
    // Un même geste garde sa nature : l'élan du trackpad finit par des valeurs qui trompent.
    if (event.timeStamp - last > 200) {
      const seen = mode() === 'auto' ? isTrackpadWheel(event) : mode() === 'trackpad';
      if (seen !== trackpad) { trackpad = seen; onKind?.(trackpad); }
    }
    last = event.timeStamp;
    if (!orbit.enabled) return;
    // Souris sans modificateur : le zoom des contrôles d'orbite convient, on le laisse faire.
    const action = wheelAction(event, trackpad);
    if (action === 'zoom' && !trackpad && !event.ctrlKey && !event.metaKey) return;
    event.stopPropagation();
    const unit = event.deltaMode === 1 ? 16 : 1, dx = event.deltaX * unit, dy = event.deltaY * unit;
    offset.copy(camera.position).sub(orbit.target);
    if (action === 'zoom') {
      offset.setLength(THREE.MathUtils.clamp(offset.length() * Math.exp(dy * .01), orbit.minDistance, Math.min(orbit.maxDistance, 200)));
      camera.position.copy(orbit.target).add(offset);
    } else if (action === 'rotate') {
      sphere.setFromVector3(offset);
      sphere.theta += dx * .005;
      sphere.phi = THREE.MathUtils.clamp(sphere.phi + dy * .005, .05, orbit.maxPolarAngle);
      camera.position.copy(orbit.target).add(offset.setFromSpherical(sphere));
    } else {
      // Souris avec Maj : le navigateur met le défilement dans deltaX ou deltaY selon le système.
      const scale = offset.length() * .0016;
      side.setFromMatrixColumn(camera.matrix, 0).multiplyScalar(dx * scale);
      up.setFromMatrixColumn(camera.matrix, 1).multiplyScalar(-dy * scale);
      side.add(up);
      orbit.target.add(side); camera.position.add(side);
    }
    orbit.update();
    orbit.dispatchEvent({ type: 'change' });
  }, { capture: true, passive: false });
  return { get trackpad() { return mode() === 'auto' ? trackpad : mode() === 'trackpad'; } };
}

// Mêmes gestes dans les vues 3D des ateliers que dans la scène.
export function followGestures(orbit, camera, canvas) {
  installPointer({ viewport: { orbit, camera }, canvas, mode: () => loadPrefs(localStorage).pointer });
}
