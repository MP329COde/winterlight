// Vignettes des modèles pour la bibliothèque : photographiées une à la fois, quand la carte est visible.
import { createPhotographer } from './element-picture.js';

const pictures = new Map(), waiting = new Map();
let photographer = null, busy = false, watcher = null, held = false;

// Gardées d'une ouverture à l'autre : les refaire à chaque fois faisait ramer l'éditeur au démarrage.
const STORE = 'winterlight-vignettes-1';
const keyOf = model => `/__vignette?${encodeURIComponent(JSON.stringify([model.id, model.type, model.params]))}`;
async function stored(model) {
  try { const hit = await (await caches.open(STORE)).match(keyOf(model)); return hit ? await hit.blob() : null; } catch { return null; }
}
async function keep(model, blob) {
  try { await (await caches.open(STORE)).put(keyOf(model), new Response(blob)); } catch { /* stockage refusé ou plein : on refera */ }
}
export async function forgetPictures() {
  pictures.clear();
  try { await caches.delete(STORE); } catch { /* rien à effacer */ }
}
// Pendant un geste dans la vue, aucune vignette n'est fabriquée.
addEventListener('pointerdown', event => { held = event.target?.tagName === 'CANVAS'; }, true);
for (const type of ['pointerup', 'pointercancel', 'blur']) addEventListener(type, () => { held = false; }, true);
const idle = () => new Promise(done => (globalThis.requestIdleCallback ?? (run => setTimeout(run, 16)))(done, { timeout: 500 }));

async function develop(ed) {
  if (busy) return;
  busy = true;
  while (waiting.size) {
    const [image, model] = waiting.entries().next().value;
    waiting.delete(image);
    if (!image.isConnected) continue;
    if (!ed.viewport?.engine) { setTimeout(() => { waiting.set(image, model); develop(ed); }, 400); break; }
    if (!pictures.has(model.id)) {
      try {
        let blob = await stored(model);
        if (!blob) {
          do await idle(); while (held);
          photographer ??= createPhotographer(ed.viewport.engine);
          blob = await photographer.shoot(model);
          keep(model, blob);
        }
        pictures.set(model.id, URL.createObjectURL(blob));
      } catch (error) { console.warn('Vignette impossible :', model.id, error); pictures.set(model.id, ''); }
    }
    watcher.unobserve(image);
    if (pictures.get(model.id)) image.src = pictures.get(model.id);
  }
  busy = false;
}

// model : { id (clé de cache), type, params }.
export function picture(ed, image, model) {
  if (pictures.get(model.id)) { image.src = pictures.get(model.id); return; }
  image.removeAttribute('src');
  watcher ??= new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) waiting.set(target, target.model); else waiting.delete(target);
    }
    develop(ed);
  });
  image.model = model;
  watcher.unobserve(image);
  watcher.observe(image);
}
