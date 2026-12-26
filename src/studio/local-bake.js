// Rendu d'une boucle sur la machine de la personne, à sa demande : même chaîne que tools/bake.mjs
// (bakeLoop), encodage H.264 par WebCodecs (l'application n'embarque pas ffmpeg), résultat dans l'atelier.
import { Engine } from '../engine.js';
import { bakeLoop } from '../photo-baker.js';
import { BAKE_PRESETS, bakeSize, createManifest, photographicSettings, sceneStamp, validManifest, visualKey, visualSettings } from '../photo-bake.js';
import { renderHash } from '../photo-store.js';
import { sceneData } from '../scene-registry.js';
import { loadSettings, validateSettings } from '../settings.js';
import { muxMp4 } from './mp4-mux.js';
import { nativeFs } from './native.js';

export const LOCAL_PRESETS = { draft: 'Rapide (4 s, 0,9 Mpx)', standard: 'Qualité (6 s, 2,1 Mpx)' };
const CODECS = ['avc1.640033', 'avc1.4d0033', 'avc1.42e033', 'avc1.640028'];

async function encoderConfig(width, height, fps) {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const codec of CODECS) {
    const config = { codec, width, height, framerate: fps, bitrate: Math.round(width * height * fps * .2),
      avc: { format: 'avc' }, latencyMode: 'quality' };
    if ((await VideoEncoder.isConfigSupported(config).catch(() => null))?.supported) return config;
  }
  return null;
}

/** Encode des images (Blob) dans l'ordre d'affichage en un MP4 H.264. */
export async function encodeMp4(blobs, { width, height, fps, config, signal, onProgress = () => {} }) {
  const samples = [];
  let description = null, failure = null;
  const encoder = new VideoEncoder({
    output(chunk, meta) {
      const found = meta?.decoderConfig?.description;
      if (found) description = new Uint8Array(found instanceof ArrayBuffer ? found : found.buffer.slice(found.byteOffset, found.byteOffset + found.byteLength));
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === 'key', order: Math.round(chunk.timestamp * fps / 1e6) });
    },
    error: error => { failure = error; }
  });
  try {
    encoder.configure(config);
    for (let i = 0; i < blobs.length; i++) {
      if (signal?.aborted) throw new DOMException('Rendu annulé.', 'AbortError');
      if (failure) throw failure;
      const bitmap = await createImageBitmap(blobs[i]);
      const frame = new VideoFrame(bitmap, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: i === 0 });
      frame.close(); bitmap.close();
      while (encoder.encodeQueueSize > 8) await new Promise(resolve => setTimeout(resolve, 4));
      onProgress((i + 1) / blobs.length);
    }
    await encoder.flush();
    if (failure) throw failure;
  } finally { if (encoder.state !== 'closed') encoder.close(); }
  return muxMp4({ width, height, fps, description, samples });
}

/** Rend la scène `id` et enregistre baked/<id>/ dans l'atelier. onProgress(0…1, étape). */
export async function renderLocally(id, { preset = 'draft', signal, onProgress = () => {} } = {}) {
  const spec = BAKE_PRESETS[preset];
  const settings = validateSettings({ ...loadSettings(localStorage), scene: id, renderMode: 'photographic', bakeQuality: preset });
  if (settings.scene !== id) throw new Error('Scène inconnue : enregistrez-la puis relancez l’application.');
  const ratio = globalThis.devicePixelRatio || 1;
  const size = bakeSize((screen.width || 1920) * ratio, (screen.height || 1080) * ratio, spec.megapixels);
  const config = await encoderConfig(size.width, size.height, spec.fps);
  if (!config) throw new Error('Ce système ne sait pas encoder la vidéo : proposez la création pour un rendu en ligne.');

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;left:-10000px;top:0;width:640px;height:360px;pointer-events:none';
  document.body.append(canvas);
  let engine = null, failure = null;
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort);
  try {
    engine = new Engine(canvas, photographicSettings({ ...settings, grain: 0, renderMode: 'realtime' }), message => { failure = message; abort(); });
    engine.setRunning(false);
    let baked;
    try {
      baked = await bakeLoop(engine, preset, { ...size, frameType: 'image/webp', keepBlobs: true, signal: controller.signal,
        onProgress: value => onProgress(value * .85, 'Rendu des images') });
    } catch (error) { throw failure ? new Error(String(failure)) : error; }
    if (failure) throw new Error(String(failure));
    if (baked.luma.every(value => value !== null && value < 2)) throw new Error('Le rendu est entièrement noir : rien n’a été enregistré.');
    const video = await encodeMp4(baked.blobs, { width: baked.width, height: baked.height, fps: baked.fps, config,
      signal: controller.signal, onProgress: value => onProgress(.85 + value * .15, 'Encodage de la vidéo') });
    const manifest = { ...createManifest({ key: visualKey(settings), variant: id, scene: id, preset, width: baked.width, height: baked.height,
      frames: baked.frames, settings: visualSettings(settings), codeHash: await renderHash(), bytes: video.length }),
      sceneHash: sceneStamp(sceneData(id)) };
    if (!validManifest(manifest)) throw new Error('Manifeste invalide.');
    // Le manifeste disparaît d'abord : une interruption ne laisse jamais un ancien manifeste sur une nouvelle vidéo.
    await nativeFs.remove(`baked/${id}/manifest.json`);
    await nativeFs.write(`baked/${id}/loop.mp4`, video);
    await nativeFs.write(`baked/${id}/poster.webp`, new Uint8Array(await baked.blobs[0].arrayBuffer()));
    await nativeFs.write(`baked/${id}/manifest.json`, new TextEncoder().encode(`${JSON.stringify(manifest, null, 1)}\n`));
    return { manifest, bytes: video.length };
  } finally {
    signal?.removeEventListener('abort', abort);
    engine?.dispose();
    canvas.remove();
  }
}
