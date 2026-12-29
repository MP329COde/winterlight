import { PhotoLight, photoSettings } from './photo-light.js';
import { BAKE_PRESETS, accumulate, bakeSize, jitterOffsets, loopBlend, rawFrameCount, resolve, shutterTimes } from './photo-bake.js';

// Précalcul d'une boucle par le moteur de l'application. Utilisé uniquement par
// tools/bake.mjs (build, CI) : l'application elle-même ne précalcule jamais.
// Laisse respirer la page entre deux sous-images (progression, messages CDP).
const yieldToBrowser = () => new Promise(resolve => setTimeout(resolve, 0));
const WARMUP_SECONDS = 2;

// Luminance moyenne (0–255, sRGB) d'une image, sur un échantillon de pixels : sert à détecter
// une image noire (scène non chargée, contexte WebGL perdu) avant de livrer la boucle.
export function meanLuma(pixels, step = 61) {
  let sum = 0, count = 0;
  for (let i = 0; i < pixels.length; i += 4 * step) {
    sum += .2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2];
    count++;
  }
  return count ? sum / count : 0;
}

function canvas2d(width, height) {
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(width, height)
    : Object.assign(document.createElement('canvas'), { width, height });
  return { canvas, context: canvas.getContext('2d', { willReadFrequently: true }) };
}

async function encode(canvas, type, quality) {
  if (canvas.convertToBlob) return canvas.convertToBlob({ type, quality });
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Encodage impossible.')), type, quality));
}

// PNG sans perte pour l'encodage vidéo ; sinon WebP quand le moteur sait l'encoder, JPEG à défaut.
async function encodeFrame(surface, pixels, quality, frameType) {
  surface.context.putImageData(new ImageData(pixels, surface.canvas.width, surface.canvas.height), 0, 0);
  if (frameType === 'image/png') return encode(surface.canvas, 'image/png');
  const webp = await encode(surface.canvas, 'image/webp', quality);
  if (webp.type === 'image/webp') return webp;
  return encode(surface.canvas, 'image/jpeg', quality);
}

async function decodePixels(surface, blob) {
  const bitmap = await createImageBitmap(blob);
  surface.context.clearRect(0, 0, surface.canvas.width, surface.canvas.height);
  surface.context.drawImage(bitmap, 0, 0);
  bitmap.close?.();
  return surface.context.getImageData(0, 0, surface.canvas.width, surface.canvas.height).data;
}

// Précalcule une boucle complète de la scène du moteur, caméra fixe.
// onFrame(index, blob) reçoit chaque image finale dans l'ordre de lecture ; la dernière
// image enchaîne sur la première sans doublon (raccord fondu, voir loopBlend).
export async function bakeLoop(engine, presetName, { width: wanted, height: wantedHeight,
  onProgress = () => {}, onFrame = () => {}, signal, frameType = 'image/png', keepBlobs = false } = {}) {
  if (!BAKE_PRESETS[presetName]) throw new RangeError(`Préréglage de précalcul inconnu : ${presetName}`);
  // La lumière « photo » est la moyenne des sous-images : il en faut assez pour que les rebonds soient lisses.
  const preset = { ...BAKE_PRESETS[presetName] };
  if (presetName !== 'draft') preset.samples = Math.max(preset.samples, 32);
  const { frames, overlap, total } = rawFrameCount(preset);
  const { width, height } = bakeSize(wanted, wantedHeight, preset.megapixels);
  const gl = engine.renderer.getContext();
  const surface = canvas2d(width, height);
  const pixels = new Uint8Array(width * height * 4);
  const linear = new Float32Array(width * height * 4);
  const output = new Uint8ClampedArray(width * height * 4);
  const jitters = jitterOffsets(preset.samples);
  const head = [];
  const blobs = keepBlobs ? new Array(frames) : null;
  let type = null;
  const check = () => { if (signal?.aborted) throw new DOMException('Précalcul annulé.', 'AbortError'); };

  const luma = new Array(frames).fill(null);
  // Textures, photos de référence et modèles glTF chargés avant toute image : une image figée
  // sans eux serait livrée telle quelle.
  await engine.textures?.ready();
  check();
  // La durée de la boucle rend le feu périodique (voir loopPeriod dans fire-shader.js).
  const bakeId = engine.beginBake(width, height, frames / preset.fps);
  let photo = null;
  try {
    engine.post.apply(engine.scene, engine.camera, photoSettings(engine.settings, engine.sceneKind));
    // Premier rendu : compile les shaders et déclenche les chargements paresseux éventuels,
    // puis on attend de nouveau qu'ils soient terminés.
    engine.renderFrame();
    await yieldToBrowser();
    await engine.textures?.ready();
    check();
    // Mise en régime : le feu, la fumée et la neige sont établis avant la première image.
    for (let t = 0; t < WARMUP_SECONDS; t += 1 / preset.fps) engine.advance(1 / preset.fps);
    let simulated = 0;
    photo = new PhotoLight(engine);
    for (let frame = 0; frame < total; frame++) {
      linear.fill(0);
      const times = shutterTimes(frame, preset.fps, preset.samples, preset.shutter);
      for (let s = 0; s < preset.samples; s++) {
        check();
        const target = times[s] + .5 / preset.fps;
        engine.advance(Math.max(1e-4, target - simulated));
        simulated = target;
        const [jx, jy] = jitters[s];
        // Mêmes tirages à chaque image : les ombres et les rebonds ne scintillent pas.
        photo.sample(s, width, height, jx, jy);
        engine.renderFrame();
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        accumulate(linear, pixels);
        photo.release();
        // Progression à chaque sous-image : sur un rendu logiciel lent, elle reste visible (et
        // le chien de garde de tools/bake.mjs sait que le rendu avance).
        onProgress((frame + (s + 1) / preset.samples) / total);
        if (s % 2 === 1) await yieldToBrowser();
      }
      resolve(linear, width, height, preset.samples, true, output);
      let index = frame, final = output;
      if (frame < overlap) {
        // Début de boucle : conservé sans perte, il sera fondu avec la suite de la boucle.
        surface.context.putImageData(new ImageData(output, width, height), 0, 0);
        head[frame] = await encode(surface.canvas, 'image/png');
        final = null;
      } else if (frame >= frames) {
        // Fondu enchaîné entre la suite de la boucle et son début, en lumière linéaire.
        index = frame - frames;
        const [tail, start] = loopBlend(index, frames, overlap);
        const startPixels = await decodePixels(surface, head[index]);
        linear.fill(0);
        accumulate(linear, output, tail.weight);
        accumulate(linear, startPixels, start.weight);
        final = resolve(linear, width, height, 1, false, output);
        head[index] = null;
      }
      if (final) {
        luma[index] = meanLuma(final);
        const blob = await encodeFrame(surface, final, preset.quality, frameType);
        type ||= blob.type;
        if (blobs) blobs[index] = blob;
        await onFrame(index, blob);
      }
    }
  } finally {
    photo?.dispose();
    engine.applyPost();
    engine.endBake(bakeId);
  }
  return { width, height, frames, fps: preset.fps, type, blobs, luma };
}
