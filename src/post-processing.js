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
      float v = 1.0 - smoothstep(.2, .95, length(centered * vec2(aspect, 1.0) * .82));
      color *= mix(1.0, v, vignette);
      float n = hash(vUv * resolution + fract(time * 23.7) * 91.0) - .5;
      color += n * grain * .09 * (1.0 - luma * .6);
      // Tramage triangulaire de ±1 niveau sur 8 bits : supprime les bandes des dégradés
      // (ciel, halo du feu, vignettage) même sans grain.
      vec2 pixel = gl_FragCoord.xy + fract(time * 7.13) * 57.0;
      color += (hash(pixel) + hash(pixel + 17.31) - 1.0) / 255.0;
      gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
    }`
};

const skipReflectionUpdate = () => {};

function suspendReflectionUpdates(scene, cache) {
  scene.traverseVisible(object => {
    if (!object.isReflector) return;
    cache.push([object, object.onBeforeRender]);
    // Les buffers auxiliaires décrivent la surface, pas son reflet en couleur.
    object.onBeforeRender = skipReflectionUpdate;
  });
}

function restoreReflectionUpdates(cache) {
  for (const [object, callback] of cache) object.onBeforeRender = callback;
}

function patchAoVisibility(pass) {
  // Les cartes de feuillage, flammes, vitres et particules ne doivent pas occulter :
  // sans test alpha dans le rendu des normales, elles produiraient des rectangles sombres.
  pass._overrideVisibility = function () {
    const cache = this._visibilityCache;
    this.scene.traverse(object => {
      if (!object.visible) return;
      const material = object.material;
      const surfaces = Array.isArray(material) ? material : material ? [material] : [];
      if (object.isPoints || object.isLine || object.isLine2 || object.isSprite || object.userData.noAO ||
          surfaces.some(surface => surface.transparent || surface.alphaTest > 0)) {
        object.visible = false; cache.push(object);
      }
    });
  };
  const render = pass.render;
  pass.render = function (renderer, ...args) {
    const override = this.scene.overrideMaterial;
    const color = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha(), autoClear = renderer.autoClear;
    const target = renderer.getRenderTarget();
    const reflections = [];
    try {
      suspendReflectionUpdates(this.scene, reflections);
      return render.call(this, renderer, ...args);
    } finally {
      restoreReflectionUpdates(reflections);
      this._restoreVisibility();
      this.scene.overrideMaterial = override;
      renderer.setClearColor(color, alpha);
      renderer.autoClear = autoClear;
      renderer.setRenderTarget(target);
    }
  };
  // Three r180 omet ces deux matériaux dans GTAOPass.dispose().
  const dispose = pass.dispose;
  pass.dispose = function () {
    dispose.call(this);
    this.gtaoMaterial.dispose();
    this.blendMaterial.dispose();
  };
}

export class AlphaDepthBokehPass extends BokehPass {
  constructor(scene, camera, params) {
    super(scene, camera, params);
    this.depthMaterials = new Map();
  }

  clearDepthMaterials() {
    for (const material of this.depthMaterials.values()) material.dispose();
    this.depthMaterials.clear();
  }

  depthMaterial(source, used) {
    let depth = this.depthMaterials.get(source);
    if (!depth) {
      depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, blending: THREE.NoBlending });
      this.depthMaterials.set(source, depth);
    }
    used.add(source);
    // Le shader de profondeur Three conserve UV, instances, morphs et skinning.
    // Chaque groupe garde sa propre découpe alpha, sans override global.
    let changed = false;
    for (const key of ['map', 'alphaMap', 'side', 'alphaHash', 'displacementMap',
      'displacementScale', 'displacementBias', 'clippingPlanes', 'clipIntersection',
      'clipShadows', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'depthTest']) {
      if (depth[key] !== source[key]) changed = true;
      depth[key] = source[key];
    }
    // RGBADepthPacking n'applique pas l'opacité au test alpha.
    const alphaTest = source.alphaTest / Math.max(source.opacity, Number.EPSILON);
    if (depth.alphaTest !== alphaTest) changed = true;
    depth.alphaTest = alphaTest;
    depth.visible = source.visible && source.opacity > 0 && source.depthWrite &&
      (!source.transparent || source.alphaTest > 0) && !(source.transmission > 0);
    if (changed) depth.needsUpdate = true;
    return depth;
  }

  render(renderer, writeBuffer, readBuffer) {
    const scene = this.scene;
    const override = scene.overrideMaterial;
    const background = scene.background;
    const color = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha(), autoClear = renderer.autoClear;
    const target = renderer.getRenderTarget();
    const objects = [], reflections = [], used = new Set();
    try {
      suspendReflectionUpdates(scene, reflections);
      scene.overrideMaterial = null;
      scene.background = null;
      scene.traverseVisible(object => {
        if (!object.material && !object.userData.noAO) return;
        objects.push([object, object.material, object.visible]);
        if (!object.isMesh || object.userData.noAO) {
          object.visible = false;
          return;
        }
        object.material = Array.isArray(object.material)
          ? object.material.map(material => this.depthMaterial(material, used))
          : this.depthMaterial(object.material, used);
      });
      renderer.autoClear = false;
      renderer.setClearColor(0xffffff, 1);
      renderer.setRenderTarget(this._renderTargetDepth);
      renderer.clear();
      renderer.render(scene, this.camera);
    } finally {
      restoreReflectionUpdates(reflections);
      for (const [object, material, visible] of objects) {
        if (material !== undefined) object.material = material;
        object.visible = visible;
      }
      scene.overrideMaterial = override;
      scene.background = background;
      renderer.setClearColor(color, alpha);
      renderer.autoClear = autoClear;
      renderer.setRenderTarget(target);
      for (const [source, material] of this.depthMaterials) {
        if (!used.has(source)) {
          material.dispose();
          this.depthMaterials.delete(source);
        }
      }
    }
    this.uniforms.tColor.value = readBuffer.texture;
    this.uniforms.nearClip.value = this.camera.near;
    this.uniforms.farClip.value = this.camera.far;
    try {
      renderer.autoClear = false;
      renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
      if (!this.renderToScreen) renderer.clear();
      this._fsQuad.render(renderer);
    } finally {
      renderer.setClearColor(color, alpha);
      renderer.autoClear = autoClear;
      renderer.setRenderTarget(target);
    }
  }

  dispose() {
    this.clearDepthMaterials();
    super.dispose();
  }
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
      this.bokeh = new AlphaDepthBokehPass(scene, camera, { focus: this.focus, aperture: .002, maxblur: .008 });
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
    if (this.bokeh) {
      this.bokeh.clearDepthMaterials();
      this.bokeh.scene = scene; this.bokeh.camera = camera;
    }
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
    this.composer = null; this.ao = null; this.bloom = null; this.bokeh = null; this.grading = null; this.renderPass = null;
  }

  dispose() { this.disposePasses(); }
}
