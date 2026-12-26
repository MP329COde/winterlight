// Enregistrement de l'aperçu en vidéo, dans le navigateur : rien n'est envoyé.
const TYPES = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

export function recorderType(env = globalThis) {
  if (!env.MediaRecorder || !env.HTMLCanvasElement?.prototype.captureStream) return null;
  return TYPES.find(type => env.MediaRecorder.isTypeSupported(type)) ?? null;
}

/**
 * Enregistre `seconds` secondes du canevas. Résout avec { blob, extension } ; `signal` arrête plus tôt
 * et garde ce qui a été filmé.
 */
export function recordCanvas(canvas, seconds, { signal, fps = 30, onProgress = () => {} } = {}) {
  const type = recorderType();
  if (!type) return Promise.reject(new Error('Enregistrement vidéo indisponible.'));
  return new Promise((resolve, reject) => {
    const stream = canvas.captureStream(fps), parts = [], start = Date.now();
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 12_000_000 });
    const timer = setInterval(() => {
      const elapsed = (Date.now() - start) / 1000;
      onProgress(Math.min(1, elapsed / seconds));
      if (elapsed >= seconds) stop();
    }, 200);
    const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };
    const end = () => { clearInterval(timer); signal?.removeEventListener('abort', stop); stream.getTracks().forEach(track => track.stop()); };
    recorder.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
    recorder.onerror = event => { end(); reject(event.error ?? new Error('Enregistrement interrompu.')); };
    recorder.onstop = () => { end(); resolve({ blob: new Blob(parts, { type }), extension: type.startsWith('video/mp4') ? 'mp4' : 'webm' }); };
    signal?.addEventListener('abort', stop, { once: true });
    recorder.start(1000);
  });
}
