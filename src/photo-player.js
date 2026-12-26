import * as THREE from 'three';

// Lecteur des boucles précalculées au build (vidéo H.264). Aucune scène n'est
// calculée pendant la diffusion : le décodage est matériel, chaque image décodée
// est affichée telle quelle (aucun fondu artificiel entre deux images) et le rendu
// est cadencé par la vidéo elle-même (requestVideoFrameCallback), pas par une
// horloge indépendante : pas de saccade due à une cadence d'affichage décalée.
//
// Bouclage : deux éléments <video> se relaient. Pendant la dernière image de l'un,
// l'autre (déjà décodé sur sa première image) démarre ; on bascule dès que sa
// première image est présentée. La boucle elle-même est raccordée au précalcul
// (fondu sur les premières images), il n'y a donc ni saut ni image en double.
const vertexShader = `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
// Le grain photographique est précalculé à zéro (un bruit nouveau à chaque image ne s'encode pas
// sans pompage) puis ajouté ici, à la définition de l'écran, avec la même formule que le post-traitement.
const fragmentShader = `
  uniform sampler2D map;
  uniform vec2 cover;
  uniform float grain, time;
  uniform bool isVideo;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    gl_FragColor = texture2D(map, (vUv - .5) * cover + .5);
    // La carte graphique convertit l'affiche en valeurs linéaires, mais pas une vidéo : sans cette
    // conversion, la boucle s'affichait deux fois plus claire que la scène.
    if (isVideo) gl_FragColor = sRGBTransferEOTF(gl_FragColor);
    #include <colorspace_fragment>
    float luma = dot(gl_FragColor.rgb, vec3(.2126, .7152, .0722));
    float n = hash(gl_FragCoord.xy + fract(time * 23.7) * 91.0) - .5;
    gl_FragColor.rgb = clamp(gl_FragColor.rgb + n * grain * .09 * (1.0 - luma * .6), 0.0, 1.0);
  }
`;

const canFrameCallback = typeof HTMLVideoElement !== 'undefined' && 'requestVideoFrameCallback' in HTMLVideoElement.prototype;

function waitFor(target, events, errorEvents = ['error'], timeout = 30000) {
  return new Promise((resolve, reject) => {
    const done = (fn, value) => { clearTimeout(timer); [...events, ...errorEvents].forEach(e => target.removeEventListener(e, handlers[e])); fn(value); };
    const handlers = {};
    events.forEach(e => { handlers[e] = () => done(resolve); });
    errorEvents.forEach(e => { handlers[e] = () => done(reject, target.error || new Error('Lecture de la boucle impossible.')); });
    Object.entries(handlers).forEach(([e, h]) => target.addEventListener(e, h));
    const timer = setTimeout(() => done(reject, new Error('Chargement de la boucle trop long.')), timeout);
  });
}

export class PhotoPlayer {
  // source : { manifest, video, poster } (photo-store.findShipped).
  // onFrame : appelé à chaque nouvelle image présentée, pour redessiner le canevas.
  constructor(source, { onFrame = () => {}, onProgress = () => {} } = {}) {
    this.manifest = source.manifest;
    this.source = source.source;
    this.onFrame = onFrame;
    this.onProgress = onProgress;
    this.sourceUrl = source.video;
    // Une image n'est montrée qu'après avoir été réellement présentée par le décodeur (sinon : l'affiche).
    this.presented = [false, false];
    this.playing = false;
    this.disposed = false;
    this.videos = [this.createVideo(null), this.createVideo(null)];
    this.textures = this.videos.map(video => {
      const texture = new THREE.VideoTexture(video);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter; texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = false;
      return texture;
    });
    this.active = 0;
    this.posterTexture = null;
    this.posterUrl = source.poster;
    this.material = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.textures[0] }, isVideo: { value: true }, cover: { value: new THREE.Vector2(1, 1) },
        grain: { value: Number(this.manifest.settings?.grain) || 0 }, time: { value: 0 } },
      vertexShader, fragmentShader, depthTest: false, depthWrite: false
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.mesh);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.lastFrameDuration = 1 / this.manifest.fps;
    this.swapping = false;
    // Statistiques de bouclage : relais réussis, et reprises de secours (à-coup possible).
    this.loops = 0; this.restarts = 0;
    if (canFrameCallback) this.videos.forEach((video, i) => this.watch(video, i));
    else this.videos[0].loop = true;
    // Filet de sécurité : si le relais n'a pas pu démarrer à temps, la vidéo repart d'elle-même.
    // Pendant un relais, la vidéo terminée garde simplement sa dernière image à l'écran.
    this.videos.forEach((video, i) => video.addEventListener('ended', () => {
      if (this.disposed || i !== this.active || !this.playing || this.swapping) return;
      this.restart(video);
    }));
  }

  restart(video) {
    this.restarts++;
    video.currentTime = 0;
    video.play().catch(() => {});
  }

  // Reprise au début de la boucle (image clé) : efface une erreur de décodage matériel qui se propage
  // d'image en image jusqu'à la prochaine image clé.
  resync() {
    this.resyncs = (this.resyncs || 0) + 1;
    this.swapping = false;
    clearTimeout(this.swapTimer);
    const other = this.videos[1 - this.active];
    other.pause(); other.currentTime = 0;
    const video = this.videos[this.active];
    video.currentTime = 0;
    if (this.playing) video.play().catch(() => {});
  }

  // Lecture depuis la mémoire (blob:) plutôt que par le protocole « asset » de l'application : écarte une
  // lecture partielle ou mal servie comme cause d'une image corrompue.
  async useBlob() {
    if (this.blobUrl || this.disposed) return;
    const first = this.videos[0], url = first.currentSrc || first.src;
    const blob = await (await fetch(url, { cache: 'no-cache' })).blob();
    if (this.disposed) return;
    this.blobUrl = URL.createObjectURL(new Blob([blob], { type: 'video/mp4' }));
    this.swapping = false;
    clearTimeout(this.swapTimer);
    for (const video of this.videos) { video.pause(); video.src = this.blobUrl; video.load(); }
    await Promise.all(this.videos.map(video => waitFor(video, ['loadeddata']).catch(() => {})));
    if (this.playing && !this.disposed) this.videos[this.active].play().catch(() => {});
  }

  createVideo(url) {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true; video.defaultMuted = true;
    video.playsInline = true; video.setAttribute('playsinline', '');
    video.preload = 'auto';
    video.disablePictureInPicture = true;
    if (url) video.src = url;
    return video;
  }

  // Suit les images présentées : redessin, et relais vers l'autre vidéo en fin de boucle.
  watch(video, index) {
    const step = (now, metadata) => {
      if (this.disposed) return;
      video.requestVideoFrameCallback(step);
      this.presented[index] = true;
      if (index !== this.active) {
        // Première image de la vidéo de relais : elle devient la vidéo affichée.
        if (this.swapping && !video.paused) this.completeSwap(index);
        return;
      }
      this.onFrame();
      // Quelques images avant la fin (des rappels peuvent sauter sous forte charge), le relais est
      // programmé pour présenter sa première image quand la dernière de la boucle s'achève.
      const duration = Number.isFinite(video.duration) ? video.duration : this.manifest.duration;
      const remaining = duration - metadata.mediaTime;
      if (!this.swapping && remaining <= this.lastFrameDuration * 4) this.beginSwap(Math.max(0, remaining - this.lastFrameDuration));
    };
    video.requestVideoFrameCallback(step);
  }

  beginSwap(delay) {
    const current = this.videos[this.active], next = this.videos[1 - this.active];
    if (next.readyState < 2) return;
    this.swapping = true;
    clearTimeout(this.swapTimer);
    this.swapTimer = setTimeout(() => {
      if (this.disposed || !this.swapping || !this.playing) return;
      next.play().catch(() => {
        this.swapping = false;
        if (current.ended && this.playing) this.restart(current);
      });
    }, delay * 1000);
  }

  completeSwap(index) {
    const previous = this.videos[this.active];
    this.active = index;
    this.loops++;
    this.swapping = false;
    this.material.uniforms.map.value = this.textures[index];
    this.onFrame();
    previous.pause();
    previous.currentTime = 0;
  }

  // Charge toute la vidéo en mémoire (avec progression) avant de la lire : une lecture commencée pendant
  // le téléchargement affichait des blocs verts (image non décodée) pendant 10 à 15 secondes.
  async loadIntoMemory() {
    // Boucle déjà téléchargée (adresse locale) : la relire doublerait la mémoire prise, sur télé surtout.
    if (this.sourceUrl.startsWith('blob:')) return;
    this.aborter = new AbortController();
    const response = await fetch(this.sourceUrl, { cache: 'force-cache', signal: this.aborter.signal });
    if (!response.ok) throw new Error(`Boucle introuvable (${response.status}).`);
    const total = Number(response.headers.get('content-length')) || this.manifest.bytes || 0;
    const chunks = [];
    let received = 0;
    if (response.body?.getReader) {
      const reader = response.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (this.disposed) { reader.cancel().catch(() => {}); return; }
        chunks.push(value); received += value.length;
        this.onProgress(total ? Math.min(.95, received / total) : 0, received, total);
      }
    } else chunks.push(new Uint8Array(await response.arrayBuffer()));
    if (this.disposed) return;
    this.blobUrl = URL.createObjectURL(new Blob(chunks, { type: 'video/mp4' }));
    this.onProgress(.97, received, total);
  }

  // Prête quand la vidéo est entièrement en mémoire ET qu'une image décodée a été présentée ; l'affiche
  // est montrée entre-temps. Sans affiche, la même condition s'applique.
  async ready() {
    const poster = !this.posterUrl ? Promise.resolve(false) : new THREE.TextureLoader().loadAsync(this.posterUrl).then(texture => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter; texture.generateMipmaps = false;
      if (this.disposed) { texture.dispose(); return false; }
      this.posterTexture = texture;
      this.onFrame();
      return true;
    }).catch(() => false);
    try { await this.loadIntoMemory(); }
    catch { this.blobUrl = null; }
    if (this.disposed) return this;
    const url = this.blobUrl || this.sourceUrl;
    for (const video of this.videos) { video.src = url; video.load(); }
    await waitFor(this.videos[0], ['canplaythrough', 'loadeddata']);
    // Une image réellement décodée doit avoir été présentée (requestVideoFrameCallback) avant d'être montrée.
    await this.firstFrame(this.videos[0], 0);
    await poster;
    this.onProgress(1);
    this.onFrame();
    // La vidéo de relais décode sa première image en arrière-plan ; tant qu'elle n'est pas prête,
    // une fin de boucle repart par le filet de sécurité (« ended »).
    this.relayReady = waitFor(this.videos[1], ['loadeddata']).catch(() => {});
    return this;
  }

  // Présente brièvement la vidéo (muette) pour forcer le décodage de la première image, puis revient au début.
  // La pause a lieu DANS le rappel de l'image présentée, avant que ready() ne rende la main : sinon elle pouvait
  // survenir après le démarrage de la lecture et figer la boucle.
  async firstFrame(video, index) {
    if (!canFrameCallback) return;
    await new Promise(resolve => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true; clearTimeout(timer);
        video.pause();
        try { video.currentTime = 0; } catch { /* vidéo pas encore positionnable */ }
        resolve();
      };
      const timer = setTimeout(finish, 4000);
      video.requestVideoFrameCallback(() => { this.presented[index] = true; finish(); });
      video.play().catch(finish);
    });
  }

  get time() { return this.videos[this.active].currentTime; }

  play() {
    this.playing = true;
    const video = this.videos[this.active];
    video.play().catch(() => {});
    if (!canFrameCallback) this.startFallbackLoop();
  }

  pause() {
    this.playing = false;
    this.videos.forEach(video => video.pause());
    this.swapping = false;
    clearTimeout(this.swapTimer);
    cancelAnimationFrame(this.fallbackFrame);
  }

  // Sans requestVideoFrameCallback : redessin à chaque image d'écran, la vidéo bouclant seule.
  startFallbackLoop() {
    cancelAnimationFrame(this.fallbackFrame);
    const loop = () => { if (!this.playing || this.disposed) return; this.onFrame(); this.fallbackFrame = requestAnimationFrame(loop); };
    this.fallbackFrame = requestAnimationFrame(loop);
  }

  render(renderer, width, height) {
    const video = this.videos[this.active];
    const decoded = video.readyState >= 3 && (this.presented[this.active] || !canFrameCallback);
    const map = decoded || !this.posterTexture ? this.textures[this.active] : this.posterTexture;
    this.material.uniforms.map.value = map;
    this.material.uniforms.isVideo.value = map !== this.posterTexture;
    this.material.uniforms.time.value = performance.now() / 1000;
    const imageAspect = this.manifest.width / this.manifest.height, screenAspect = width / height;
    this.material.uniforms.cover.value.set(Math.min(1, screenAspect / imageAspect), Math.min(1, imageAspect / screenAspect));
    const target = renderer.getRenderTarget();
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(target);
  }

  dispose() {
    this.disposed = true;
    this.aborter?.abort();
    this.pause();
    for (const video of this.videos) { video.removeAttribute('src'); video.load(); }
    if (this.blobUrl) URL.revokeObjectURL(this.blobUrl);
    this.textures.forEach(texture => texture.dispose());
    this.posterTexture?.dispose();
    this.material.dispose();
    this.mesh.geometry.dispose();
  }
}
