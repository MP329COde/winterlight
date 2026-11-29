import * as THREE from 'three';

// Lecteur des images précalculées : aucun calcul de scène pendant la diffusion,
// seulement le décodage des images et un fondu entre deux images voisines.
const vertexShader = `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const fragmentShader = `
  uniform sampler2D current;
  uniform sampler2D next;
  uniform float mixAmount;
  uniform vec2 cover;
  varying vec2 vUv;
  void main() {
    // Recadrage « cover » ; les ImageBitmap arrivent avec l'origine en haut.
    vec2 uv = (vUv - .5) * cover + .5;
    uv.y = 1.0 - uv.y;
    gl_FragColor = mix(texture2D(current, uv), texture2D(next, uv), mixAmount);
    #include <colorspace_fragment>
  }
`;

const PREFETCH = 3;

export class PhotoPlayer {
  constructor(source) {
    this.manifest = source.manifest;
    this.source = source.source;
    this.loadFrame = source.frame;
    this.decoded = new Map();
    this.shown = [-1, -1];
    this.failed = null;
    const texture = () => {
      const t = new THREE.Texture();
      t.colorSpace = THREE.SRGBColorSpace;
      t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = false; t.flipY = false;
      return t;
    };
    this.textures = [texture(), texture()];
    this.material = new THREE.ShaderMaterial({
      uniforms: { current: { value: this.textures[0] }, next: { value: this.textures[1] },
        mixAmount: { value: 0 }, cover: { value: new THREE.Vector2(1, 1) } },
      vertexShader, fragmentShader, depthTest: false, depthWrite: false
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.mesh);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  // Charge les premières images avant d'annoncer que la diffusion peut commencer.
  async ready() {
    await Promise.all([this.decode(0), this.decode(1 % this.manifest.frames)]);
    if (this.failed) throw this.failed;
    return this;
  }

  decode(index) {
    if (!this.decoded.has(index)) {
      const promise = this.loadFrame(index).then(blob => createImageBitmap(blob)).then(bitmap => {
        if (this.disposed) { bitmap.close?.(); return null; }
        return bitmap;
      }).catch(error => { this.failed = error; this.decoded.delete(index); return null; });
      this.decoded.set(index, { promise, bitmap: null });
      promise.then(bitmap => { const entry = this.decoded.get(index); if (entry) entry.bitmap = bitmap; });
    }
    return this.decoded.get(index).promise;
  }

  // Libère les images qui ne sont plus à l'écran ni dans la fenêtre de préchargement.
  release(keep) {
    for (const [index, entry] of this.decoded) {
      if (keep.has(index)) continue;
      if (entry.bitmap && !this.shown.includes(index)) { entry.bitmap.close?.(); this.decoded.delete(index); }
    }
  }

  setFrame(slot, index) {
    if (this.shown[slot] === index) return true;
    const bitmap = this.decoded.get(index)?.bitmap;
    if (!bitmap) return false;
    const texture = this.textures[slot];
    if (texture.image && (texture.image.width !== bitmap.width || texture.image.height !== bitmap.height)) texture.dispose();
    texture.image = bitmap;
    texture.needsUpdate = true;
    this.shown[slot] = index;
    return true;
  }

  render(renderer, time, width, height) {
    const { frames, fps } = this.manifest;
    const position = ((time * fps) % frames + frames) % frames;
    const current = Math.floor(position), next = (current + 1) % frames;
    const keep = new Set([current, next]);
    for (let i = 0; i <= PREFETCH; i++) { keep.add((current + i) % frames); this.decode((current + i) % frames); }
    // Si une image n'est pas encore décodée, on garde la précédente au lieu d'afficher un vide.
    const hasCurrent = this.setFrame(0, current);
    const hasNext = this.setFrame(1, next);
    this.material.uniforms.mixAmount.value = hasCurrent && hasNext ? position - current : 0;
    const imageAspect = this.manifest.width / this.manifest.height, screenAspect = width / height;
    this.material.uniforms.cover.value.set(Math.min(1, screenAspect / imageAspect), Math.min(1, imageAspect / screenAspect));
    this.release(keep);
    const target = renderer.getRenderTarget();
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(target);
  }

  dispose() {
    this.disposed = true;
    for (const entry of this.decoded.values()) entry.bitmap?.close?.();
    this.decoded.clear();
    this.textures.forEach(texture => texture.dispose());
    this.material.dispose();
    this.mesh.geometry.dispose();
  }
}
