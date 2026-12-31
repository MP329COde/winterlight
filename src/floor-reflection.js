import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

// Réflexion planaire des sols d'intérieur : la pièce est vue une seconde fois depuis l'autre côté du plancher, à
// petite définition, et cette image remplace l'environnement générique dans le reflet du sol. Le shader physique
// garde la main : à la verticale un parquet n'en renvoie que 4 %, davantage en rasant, et la carte de rugosité
// floute le reflet lame par lame. Un parquet ciré, donc, pas une flaque.
// Aucun reflet dans le reflet, aucune ombre recalculée ; caméra immobile, une image sur quatre suffit.
const SIZES = { low: 512, medium: 768, high: 1024 };
const HIDDEN = /^(falling-snow|air-dust)$/;

function reflective(material, uniforms) {
  const previous = material.onBeforeCompile, previousKey = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 frMatrix;\nvarying vec4 vFrAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFrAt = frMatrix * vec4(position, 1.);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D frImage; uniform float frAmount, frLevels; varying vec4 vFrAt;
        vec3 frTap(vec2 uv, float lod) { return min(textureLod(frImage, clamp(uv, .002, .998), lod).rgb, vec3(8.)); }`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        if (frAmount > 0. && vFrAt.w > 0.) {
          // Le relief du bois dévie le reflet, moins au loin.
          vec3 frBend = (vec4(normal - nonPerturbedNormal, 0.) * viewMatrix).xyz;
          vec2 frUv = vFrAt.xy / vFrAt.w + frBend.xz * vec2(1., 1.4) * .12 / (1. + .12 * vFrAt.w);
          float frRough = material.roughness, frLod = 1. + frRough * frLevels * .55, frStep = frRough * .05;
          // Vue de biais, une surface dépolie étire ses reflets à la verticale.
          vec3 frSum = frTap(frUv, frLod) * .3
            + (frTap(frUv + vec2(0., frStep), frLod) + frTap(frUv - vec2(0., frStep), frLod)) * .22
            + (frTap(frUv + vec2(0., 2.2 * frStep), frLod + .6) + frTap(frUv - vec2(0., 2.2 * frStep), frLod + .6)) * .13;
          radiance = mix(radiance, frSum, frAmount);
        }`);
  };
  material.customProgramCacheKey = function () { return `${previousKey.call(this)}|fr-floor`; };
  material.needsUpdate = true;
}

export class FloorReflection {
  constructor() {
    this.uniforms = { frImage: { value: null }, frMatrix: { value: new THREE.Matrix4() }, frAmount: { value: 0 }, frLevels: { value: 9 } };
    this.floor = null; this.mirror = null; this.amount = 0; this.size = 0; this.skipped = 0;
    this.seen = { view: new THREE.Matrix4(), projection: new THREE.Matrix4() };
  }

  /** Sol de la scène, relevé à sa construction (avant la compilation de ses programmes). */
  attach(scene) {
    this.detach();
    let floor = null;
    scene.traverse(object => { if (!floor && object.name === 'floor' && object.isMesh && object.geometry.type === 'PlaneGeometry' && object.material.isMeshStandardMaterial) floor = object; });
    if (!floor) return false;
    reflective(floor.material, this.uniforms);
    this.floor = floor;
    return true;
  }

  /** amount : 0 à 1 (0 : aucun rendu de plus) ; quality : définition du reflet. */
  set(amount, quality = 'medium') {
    this.amount = this.floor ? amount : 0;
    const size = this.amount > 0 ? SIZES[quality] ?? SIZES.medium : 0;
    if (size !== this.size) {
      this.release(); this.size = size;
      if (size) {
        this.mirror = new Reflector(this.floor.geometry, { textureWidth: size, textureHeight: Math.round(size * .5625), clipBias: .002, multisample: 0 });
        const texture = this.mirror.getRenderTarget().texture;
        texture.generateMipmaps = true; texture.minFilter = THREE.LinearMipmapLinearFilter;
        this.uniforms.frLevels.value = Math.log2(size);
        this.uniforms.frMatrix.value = this.mirror.material.uniforms.textureMatrix.value;
      }
    }
    this.uniforms.frAmount.value = 0; // jusqu'au premier reflet calculé
    this.skipped = 0;
  }

  render(renderer, scene, camera, always = false) {
    const { mirror, floor, seen } = this;
    if (!mirror || !floor.visible || !floor.parent) { this.uniforms.frAmount.value = 0; return; }
    camera.updateMatrixWorld();
    const still = seen.view.equals(camera.matrixWorld) && seen.projection.equals(camera.projectionMatrix) && this.uniforms.frAmount.value > 0;
    // Caméra immobile : seul le feu bouge dans un reflet flouté, un rafraîchissement sur quatre ne se voit pas.
    if (!always && still && (this.skipped = (this.skipped + 1) % 4)) return;
    seen.view.copy(camera.matrixWorld); seen.projection.copy(camera.projectionMatrix);
    floor.updateWorldMatrix(true, false);
    mirror.matrixWorld.copy(floor.matrixWorld);
    const hidden = [floor];
    for (const object of scene.children) if (object.visible && HIDDEN.test(object.name)) hidden.push(object);
    for (const object of hidden) object.visible = false;
    // L'image ne doit pas être lue pendant qu'elle est dessinée.
    this.uniforms.frImage.value = null; this.uniforms.frAmount.value = 0;
    try { mirror.onBeforeRender(renderer, scene, camera); }
    finally { for (const object of hidden) object.visible = true; }
    this.uniforms.frImage.value = mirror.getRenderTarget().texture;
    this.uniforms.frAmount.value = this.amount;
  }

  release() { this.mirror?.dispose(); this.mirror = null; this.size = 0; this.uniforms.frImage.value = null; this.uniforms.frAmount.value = 0; }
  detach() { this.release(); this.floor = null; }
}
