import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';

export const toneMappings = {
  agx: THREE.AgXToneMapping,
  aces: THREE.ACESFilmicToneMapping,
  neutral: THREE.NeutralToneMapping,
  filmic: THREE.CineonToneMapping
};

// Étalonnage appliqué après le mappage tonal, dans l'espace d'affichage :
// balance des blancs, contraste, saturation, aberration chromatique, vignettage et grain.
export const GradingShader = {
  uniforms: {
    tDiffuse: { value: null }, time: { value: 0 }, resolution: { value: new THREE.Vector2(1, 1) },
    saturation: { value: 1 }, contrast: { value: 1 }, temperature: { value: 0 },
    vignette: { value: .25 }, grain: { value: .08 }, aberration: { value: 0 }
  },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float time, saturation, contrast, temperature, vignette, grain, aberration;
    uniform vec2 resolution;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 centered = vUv - .5;
      float radius = dot(centered, centered);
      vec2 shift = centered * radius * aberration * .035;
      vec3 color = vec3(
        texture2D(tDiffuse, vUv - shift).r,
        texture2D(tDiffuse, vUv).g,
        texture2D(tDiffuse, vUv + shift).b);
      color *= vec3(1.0 + temperature * .12, 1.0 + temperature * .015, 1.0 - temperature * .14);
      float luma = dot(color, vec3(.2126, .7152, .0722));
      color = mix(vec3(luma), color, saturation);
      color = (color - .5) * contrast + .5;
      float aspect = resolution.x / max(resolution.y, 1.0);
      float v = smoothstep(.95, .2, length(centered * vec2(aspect, 1.0) * .82));
      color *= mix(1.0, v, vignette);
      float n = hash(vUv * resolution + fract(time * 23.7) * 91.0) - .5;
      color += n * grain * .09 * (1.0 - luma * .6);
      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    }`
};

function patchAoVisibility(pass) {
  // Les cartes de feuillage, flammes, vitres et particules ne doivent pas occulter :
  // sans test alpha dans le rendu des normales, elles produiraient des rectangles sombres.
  pass._overrideVisibility = function () {
    const cache = this._visibilityCache;
    this.scene.traverse(object => {
      if (!object.visible) return;
      const material = object.material;
      if (object.isPoints || object.isLine || object.isSprite || object.userData.noAO ||
          (material && !Array.isArray(material) && (material.transparent || material.alphaTest > 0))) {
        object.visible = false; cache.push(object);
      }
    });
  };
}

export class PostPipeline {
  constructor(renderer) {
    this.renderer = renderer;
    this.structure = '';
    this.width = 1; this.height = 1; this.pixelRatio = 1;
    this.focus = 10;
  }

  structureKey(settings) {
    return [settings.bloom, settings.ao, settings.dof, settings.antialias].join('|');
  }

  build(scene, camera, settings) {
    this.disposePasses();
    const samples = settings.antialias === 'msaa' && this.renderer.capabilities.isWebGL2 ? 4 : 0;
    const target = new THREE.WebGLRenderTarget(this.width * this.pixelRatio, this.height * this.pixelRatio, {
      type: THREE.HalfFloatType, samples
    });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(this.width, this.height);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);
    if (settings.ao) {
      this.ao = new GTAOPass(scene, camera, this.width, this.height);
      patchAoVisibility(this.ao);
      this.ao.output = GTAOPass.OUTPUT.Default;
      this.ao.updateGtaoMaterial({ radius: .45, distanceExponent: 1.5, thickness: 1.2, scale: 1, samples: 12 });
      this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, rings: 2, samples: 12 });
      this.composer.addPass(this.ao);
    }
    if (settings.dof) {
      this.bokeh = new BokehPass(scene, camera, { focus: this.focus, aperture: .002, maxblur: .008 });
      this.composer.addPass(this.bokeh);
    }
    if (settings.bloom) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(this.width, this.height), settings.bloomStrength, .35, .95);
      this.composer.addPass(this.bloom);
    }
    this.composer.addPass(new OutputPass());
    this.grading = new ShaderPass(GradingShader);
    this.composer.addPass(this.grading);
    if (settings.antialias === 'fxaa') this.composer.addPass(new FXAAPass());
    else if (settings.antialias === 'smaa') this.composer.addPass(new SMAAPass());
    this.setSize(this.width, this.height, this.pixelRatio);
    this.structure = this.structureKey(settings);
    this.scene = scene;
  }

  apply(scene, camera, settings) {
    if (!this.composer || this.structure !== this.structureKey(settings)) this.build(scene, camera, settings);
    else if (this.scene !== scene) this.setScene(scene, camera);
    this.renderer.toneMapping = toneMappings[settings.toneMapping];
    this.renderer.toneMappingExposure = settings.exposure;
    if (this.bloom) this.bloom.strength = settings.bloomStrength;
    if (this.bokeh) this.bokeh.uniforms.aperture.value = .0004 + settings.dofAperture * .004;
    const u = this.grading.uniforms;
    u.saturation.value = settings.saturation;
    u.contrast.value = settings.contrast;
    u.temperature.value = settings.colorTemperature;
    u.vignette.value = settings.vignette;
    u.grain.value = settings.grain;
    u.aberration.value = settings.chromaticAberration;
  }

  setScene(scene, camera) {
    this.scene = scene;
    this.renderPass.scene = scene; this.renderPass.camera = camera;
    if (this.ao) { this.ao.scene = scene; this.ao.camera = camera; }
    if (this.bokeh) { this.bokeh.scene = scene; this.bokeh.camera = camera; }
  }

  setFocus(distance) {
    this.focus = distance;
    if (this.bokeh) this.bokeh.uniforms.focus.value = distance;
  }

  setSize(width, height, pixelRatio) {
    this.width = width; this.height = height; this.pixelRatio = pixelRatio;
    if (!this.composer) return;
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.grading.uniforms.resolution.value.set(width * pixelRatio, height * pixelRatio);
  }

  render(time) {
    this.grading.uniforms.time.value = time;
    this.composer.render();
  }

  get passCount() { return this.composer ? this.composer.passes.length : 0; }

  disposePasses() {
    if (!this.composer) return;
    this.composer.passes.forEach(pass => pass.dispose?.());
    this.composer.dispose();
    this.composer.renderTarget1.dispose();
    this.composer.renderTarget2.dispose();
    this.composer = null; this.ao = null; this.bloom = null; this.bokeh = null; this.grading = null; this.renderPass = null;
  }

  dispose() { this.disposePasses(); }
}
