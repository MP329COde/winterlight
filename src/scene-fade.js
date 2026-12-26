// Transition en fondu entre deux scènes (option « sceneFade ») : la dernière image de l'ancienne scène
// reste par-dessus le canevas, puis s'efface quand la nouvelle est prête.
const DURATION = 1400;
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export const sceneChanged = (before, after) => !!before && !!after &&
  (before.scene !== after.scene || (after.scene === 'photo' && before.photoIndex !== after.photoIndex));

/** Applique `apply()` sous un fondu enchaîné. Sans image disponible, applique simplement. */
export function fadeApply(engine, canvas, apply, { visible = () => !document.hidden } = {}) {
  let cover = null;
  if (engine && canvas.parentElement && canvas.width && visible() && !reduced()) {
    try {
      // Le tampon WebGL n'est lisible qu'aussitôt après le rendu, dans la même tâche.
      engine.render();
      cover = document.createElement('canvas');
      cover.width = canvas.width; cover.height = canvas.height;
      cover.getContext('2d').drawImage(canvas, 0, 0);
      cover.className = 'scene-fade'; cover.setAttribute('aria-hidden', 'true');
      cover.style.cssText = `position:absolute;left:${canvas.offsetLeft}px;top:${canvas.offsetTop}px;` +
        `width:${canvas.clientWidth}px;height:${canvas.clientHeight}px;pointer-events:none;z-index:1;transition:opacity ${DURATION}ms ease`;
      canvas.parentElement.querySelectorAll('.scene-fade').forEach(old => old.remove());
      canvas.after(cover);
    } catch { cover?.remove(); cover = null; }
  }
  try { apply(); }
  catch (error) { cover?.remove(); throw error; }
  if (!cover) return;
  const started = Date.now();
  const reveal = () => {
    const waiting = engine.warming || engine.photo?.state === 'loading';
    if (waiting && Date.now() - started < 5000) { setTimeout(reveal, 120); return; }
    setTimeout(() => { cover.style.opacity = '0'; setTimeout(() => cover.remove(), DURATION + 50); }, 150);
  };
  setTimeout(reveal, 120);
}
