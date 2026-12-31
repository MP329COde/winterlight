import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { VolumetricPass } from './volumetric-light.js';

export const toneMappings = {
  agx: THREE.AgXToneMapping,
  aces: THREE.ACESFilmicToneMapping,
  neutral: THREE.NeutralToneMapping,
  filmic: THREE.CineonToneMapping
};

// Étalonnage appliqué après le mappage tonal, dans l'espace d'affichage :
// balance des blancs, contraste, saturation, teinte des ombres et des lumières, aberration chromatique, vignettage et grain.
// Fusionné avec la sortie (mappage tonal + encodage sRGB, comme OutputPass) : une seule passe
// plein écran au lieu de deux, sans écrire puis relire toute l'image HDR dans un tampon.
export const GradingShader = {
  uniforms: {
    tDiffuse: { value: null }, toneMappingExposure: { value: 1 }, time: { value: 0 }, resolution: { value: new THREE.Vector2(1, 1) },
    saturation: { value: 1 }, contrast: { value: 1 }, temperature: { value: 0 },
    vignette: { value: .25 }, grain: { value: .08 }, aberration: { value: 0 },
    vibrance: { value: 0 }, shadowTint: { value: 0 }, highlightTint: { value: 0 }
  },
  fragmentShader: `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float time, saturation, contrast, temperature, vignette, grain, aberration, vibrance, shadowTint, highlightTint;
    uniform vec2 resolution;
    #include <tonemapping_pars_fragment>
    #include <colorspace_pars_fragment>
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    // Couleur affichable d'un texel HDR : mêmes définitions que l'OutputShader de three.
    vec3 display(vec2 uv) {
      vec4 color = texture2D(tDiffuse, uv);
      #if defined( LINEAR_TONE_MAPPING )
        color.rgb = LinearToneMapping(color.rgb);
      #elif defined( REINHARD_TONE_MAPPING )
        color.rgb = ReinhardToneMapping(color.rgb);
      #elif defined( CINEON_TONE_MAPPING )
        color.rgb = CineonToneMapping(color.rgb);
      #elif defined( ACES_FILMIC_TONE_MAPPING )
        color.rgb = ACESFilmicToneMapping(color.rgb);
      #elif defined( AGX_TONE_MAPPING )
        color.rgb = AgXToneMapping(color.rgb);
      #elif defined( NEUTRAL_TONE_MAPPING )
        color.rgb = NeutralToneMapping(color.rgb);
      #elif defined( CUSTOM_TONE_MAPPING )
        color.rgb = CustomToneMapping(color.rgb);
      #endif
      #ifdef SRGB_TRANSFER
        color = sRGBTransferOETF(color);
      #endif
      return color.rgb;
    }
    void main() {
      vec2 centered = vUv - .5;
      float radius = dot(centered, centered);
      vec3 color = display(vUv);
      // Aberration : chaque canal est lu, mappé et encodé à sa propre position, comme avant la fusion.
      if (aberration > 0.0) {
        vec2 shift = centered * radius * aberration * .035;
        color.r = display(vUv - shift).r;
        color.b = display(vUv + shift).b;
      }
      color *= vec3(1.0 + temperature * .12, 1.0 + temperature * .015, 1.0 - temperature * .14);
      float luma = dot(color, vec3(.2126, .7152, .0722));
      color = mix(vec3(luma), color, saturation);
      color = (color - .5) * contrast + .5;
      // Vibrance : ravive les couleurs ternes et laisse les plus vives (rubans, flammes) sans les saturer.
      if (vibrance != 0.0) {
        float top = max(color.r, max(color.g, color.b)), low = min(color.r, min(color.g, color.b));
        color = mix(vec3(dot(color, vec3(.2126, .7152, .0722))), color, 1.0 + vibrance * (1.0 - smoothstep(0.0, .7, top - low)));
      }
      // Étalonnage par tons : ombres et hautes lumières chacune vers le chaud ou le froid, à luminance égale.
      if (shadowTint != 0.0 || highlightTint != 0.0) {
        float tone = clamp(dot(color, vec3(.2126, .7152, .0722)), 0.0, 1.0);
        float dark = (1.0 - smoothstep(0.0, .5, tone)) * smoothstep(0.0, .06, tone), bright = smoothstep(.4, .95, tone);
        vec3 warm = vec3(.085, .0, -.115); warm -= dot(warm, vec3(.2126, .7152, .0722));
        color += warm * (shadowTint * dark * .8 + highlightTint * bright);
      }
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

export class GradedOutputPass extends OutputPass {
  constructor() {
    super();
    // Le matériau d'OutputPass partage cet objet d'uniformes : on y ajoute ceux de l'étalonnage.
    Object.assign(this.uniforms, THREE.UniformsUtils.clone(GradingShader.uniforms));
    this.material.fragmentShader = GradingShader.fragmentShader;
    this.material.name = 'GradedOutputShader';
  }
}

const skipReflectionUpdate = () => {};
// Couleur de fond sauvegardée par les passes (réutilisée : aucune allocation par image).
const savedClear = new THREE.Color();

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

// Partage du rendu principal en deux temps : les surfaces opaques, que l'occlusion assombrit,
// puis les transparents et émissifs (feu, flammes, halos, flocons, vitres), dessinés après le
// mélange de l'AO pour qu'il ne les touche jamais. Le masquage passe par material.visible :
// object.visible masquerait aussi les enfants (la flamme d'une bougie opaque, par exemple).
// userData.noAO vaut pour tout le sous-arbre (il est souvent posé sur un groupe).
function isAoDeferredObject(object, inherited) {
  return inherited || object.isPoints || object.isLine || object.isLine2 || object.isSprite || !!object.userData.noAO;
}

function splitAoRendering(renderPass, aoPass) {
  const deferred = new Set(), opaque = new Set(), casters = new Set();
  const hidden = [], masked = [];
  const hide = (materials, shadowFrame) => {
    for (const material of materials) {
      if (!material.visible) continue;
      if (shadowFrame && casters.has(material)) {
        // Une carte d'ombre recalculée doit encore voir les transparents porteurs d'ombre :
        // on coupe seulement leurs écritures couleur et profondeur dans ce premier rendu.
        masked.push([material, material.colorWrite, material.depthWrite]);
        material.colorWrite = false; material.depthWrite = false;
      } else {
        material.visible = false; hidden.push(material);
      }
    }
  };
  const restore = () => {
    for (const material of hidden) material.visible = true;
    for (const [material, colorWrite, depthWrite] of masked) {
      material.colorWrite = colorWrite; material.depthWrite = depthWrite;
    }
    hidden.length = 0; masked.length = 0;
  };
  const collect = scene => {
    deferred.clear(); opaque.clear(); casters.clear();
    const visit = (object, inherited) => {
      if (!object.visible) return;
      const whole = isAoDeferredObject(object, inherited);
      const material = object.material;
      if (material) {
        for (const surface of Array.isArray(material) ? material : [material]) {
          if (!surface) continue;
          if (whole || surface.transparent) {
            deferred.add(surface);
            if (object.castShadow) casters.add(surface);
          } else opaque.add(surface);
        }
      }
      for (const child of object.children) visit(child, whole);
    };
    visit(scene, false);
    for (const surface of deferred) opaque.delete(surface);
  };
  const renderScene = renderPass.render;
  renderPass.render = function (renderer, ...args) {
    collect(this.scene);
    const shadows = renderer.shadowMap;
    try {
      const shadowFrame = shadows.enabled && (shadows.autoUpdate || shadows.needsUpdate);
      hide(deferred, shadowFrame);
      // Un miroir dessiné pendant cette passe retrouve les transparents le temps de son propre rendu
      // (la liste de dessin de la passe est déjà établie : elle n'en est pas changée).
      this.scene.userData.revealDeferred = run => {
        restore();
        try { run(); } finally { hide(deferred, shadowFrame); }
      };
      renderScene.call(this, renderer, ...args);
    } finally { delete this.scene.userData.revealDeferred; restore(); }
  };
  aoPass.renderDeferred = function (renderer, target) {
    if (!deferred.size) return;
    const shadows = renderer.shadowMap;
    const autoUpdate = shadows.autoUpdate, needsUpdate = shadows.needsUpdate;
    const background = this.scene.background;
    try {
      hide(opaque, false);
      // Ni fond, ni effacement, ni ombres recalculées : la profondeur des opaques reste en place.
      shadows.autoUpdate = false; shadows.needsUpdate = false;
      this.scene.background = null;
      this.scene.overrideMaterial = null;
      renderer.autoClear = false;
      renderer.setRenderTarget(target);
      renderer.render(this.scene, this.camera);
    } finally {
      restore();
      this.scene.background = background;
      shadows.autoUpdate = autoUpdate; shadows.needsUpdate = needsUpdate;
    }
  };
}

// Occlusion calculée → occlusion appliquée, à la même mi-définition :
//  - rebonds dans les creux (Jimenez, 2016) : un recoin de bois ou de brique ne vire pas au gris, la lumière qui
//    s'y perd ressort teintée par la matière. Teinte et clarté sont lues dans l'image elle-même ;
//  - une surface en pleine lumière garde sa clarté : l'occlusion ne vaut que pour la lumière ambiante ;
//  - elle s'efface au loin, où le brouillard remplit déjà les creux.
const AoResolveShader = {
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `
    #include <packing>
    varying vec2 vUv;
    uniform sampler2D tAo, tDepth, tScene;
    uniform float strength, near, far;
    void main() {
      float ao = pow(clamp(texture2D(tAo, vUv).r, 0.0, 1.0), max(strength, 1e-3));
      vec3 lit = max(texture2D(tScene, vUv).rgb, vec3(0.0));
      float peak = max(lit.r, max(lit.g, lit.b)), luma = dot(lit, vec3(.2126, .7152, .0722));
      vec3 albedo = lit / max(peak, 1e-4) * .55;
      vec3 bounced = max(vec3(ao), ((ao * (2.0404 * albedo - .3324) + (-4.7951 * albedo + .6417)) * ao + (2.7552 * albedo + .6903)) * ao);
      bounced = mix(bounced, vec3(1.0), .55 * smoothstep(.35, 2.2, luma));
      float distance = -perspectiveDepthToViewZ(texture2D(tDepth, vUv).r, near, far);
      gl_FragColor = vec4(mix(bounced, vec3(1.0), smoothstep(22.0, 60.0, distance)), 1.0);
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
      const surfaces = Array.isArray(material) ? material : material ? [material] : [];
      if (object.isPoints || object.isLine || object.isLine2 || object.isSprite || object.userData.noAO ||
          surfaces.some(surface => surface.transparent || surface.alphaTest > 0)) {
        object.visible = false; cache.push(object);
      }
    });
  };
  // Les transparents sont dessinés après le mélange (splitAoRendering) : l'occlusion multipliée
  // sur place n'assombrit que les surfaces opaques.
  // Occlusion calculée à mi-définition : G-buffer (un second rendu de toute la scène), GTAO et
  // débruitage coûtent quatre fois moins ; l'occlusion est un signal très basse fréquence, son
  // agrandissement bilinéaire ne se voit pas. Elle est ensuite appliquée sur place à l'image
  // (multiplication par mélange) au lieu de recopier toute l'image HDR dans un autre tampon.
  const setSize = pass.setSize;
  pass.setSize = function (width, height) {
    const w = Math.max(1, Math.round(width / 2)), h = Math.max(1, Math.round(height / 2));
    setSize.call(this, w, h); this.resolveTarget.setSize(w, h);
  };
  pass.strength = 1;
  pass.resolveTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  pass.resolveMaterial = new THREE.ShaderMaterial({ ...AoResolveShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    uniforms: { tAo: { value: null }, tDepth: { value: null }, tScene: { value: null }, strength: { value: 1 }, near: { value: .1 }, far: { value: 100 } } });
  pass.output = GTAOPass.OUTPUT.Off;
  pass.needsSwap = false;
  const render = pass.render;
  pass.render = function (renderer, writeBuffer, readBuffer, ...args) {
    const override = this.scene.overrideMaterial;
    const color = renderer.getClearColor(savedClear);
    const alpha = renderer.getClearAlpha(), autoClear = renderer.autoClear;
    const target = renderer.getRenderTarget();
    const reflections = [];
    try {
      suspendReflectionUpdates(this.scene, reflections);
      render.call(this, renderer, writeBuffer, readBuffer, ...args);
      this.blendMaterial.uniforms.intensity.value = this.blendIntensity;
      const resolve = this.resolveMaterial.uniforms;
      resolve.tAo.value = this.pdRenderTarget.texture; resolve.tDepth.value = this.depthTexture; resolve.tScene.value = readBuffer.texture;
      resolve.strength.value = this.strength; resolve.near.value = this.camera.near; resolve.far.value = this.camera.far;
      this._renderPass(renderer, this.resolveMaterial, this.resolveTarget);
      resolve.tScene.value = null;
      this.blendMaterial.uniforms.tDiffuse.value = this.resolveTarget.texture;
      this._renderPass(renderer, this.blendMaterial, this.renderToScreen ? null : readBuffer);
      this.renderDeferred?.(renderer, this.renderToScreen ? null : readBuffer);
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
    this.resolveMaterial.dispose(); this.resolveTarget.dispose();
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
    const color = renderer.getClearColor(savedClear);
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
    return [settings.bloom, settings.ao, settings.dof, settings.antialias, settings.volumetric > 0].join('|');
  }

  build(scene, camera, settings) {
    this.disposePasses();
    const samples = settings.antialias === 'msaa' && this.renderer.capabilities.isWebGL2 ? 4 : 0;
    // Dimensions entières dès la création (le composer clone cette cible avant tout setSize).
    const target = new THREE.WebGLRenderTarget(Math.max(1, Math.floor(this.width * this.pixelRatio)),
      Math.max(1, Math.floor(this.height * this.pixelRatio)), {
      type: THREE.HalfFloatType, samples
    });
    // Profondeur lisible : la lumière volumétrique s'arrête sur les objets (le composer en fait autant pour sa seconde cible).
    if (settings.volumetric > 0) target.depthTexture = new THREE.DepthTexture(target.width, target.height, THREE.UnsignedIntType);
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(this.width, this.height);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);
    if (settings.ao) {
      this.ao = new GTAOPass(scene, camera, this.width, this.height);
      patchAoVisibility(this.ao);
      splitAoRendering(this.renderPass, this.ao);
      this.ao.updateGtaoMaterial({ radius: .7, distanceExponent: 1.4, thickness: 1.2, scale: 1.6, samples: 16 });
      this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, rings: 2, samples: 12 });
      this.composer.addPass(this.ao);
    }
    if (settings.volumetric > 0) { this.volumetric = new VolumetricPass(scene, camera); this.composer.addPass(this.volumetric); }
    if (settings.dof) {
      this.bokeh = new AlphaDepthBokehPass(scene, camera, { focus: this.focus, aperture: .002, maxblur: .008 });
      this.composer.addPass(this.bokeh);
    }
    if (settings.bloom) {
      this.bloom = new UnrealBloomPass(new THREE.Vector2(this.width, this.height), settings.bloomStrength, .35, .95);
      // Un éclat spéculaire d'un seul pixel (verre, laque) vaut des milliers de fois le blanc : le flou
      // l'étalait en carré lumineux. Son énergie est plafonnée à l'entrée du halo.
      const highPass = this.bloom.materialHighPassFilter;
      highPass.fragmentShader = highPass.fragmentShader.replace('texture2D( tDiffuse, vUv );', 'min( texture2D( tDiffuse, vUv ), vec4( 12. ) );');
      this.composer.addPass(this.bloom);
    }
    this.grading = new GradedOutputPass();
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
    if (this.ao) this.ao.strength = settings.aoStrength ?? 1;
    if (this.volumetric) { this.volumetric.strength = settings.volumetric; this.volumetric.interior = !!settings.interior; this.volumetric.live = !!settings.live; this.volumetric.invalidate(); }
    if (this.bloom) this.bloom.strength = settings.bloomStrength;
    if (this.bokeh) this.bokeh.uniforms.aperture.value = (.0004 + settings.dofAperture * .004) * (settings.lens ?? 1);
    const u = this.grading.uniforms;
    u.saturation.value = settings.saturation;
    u.contrast.value = settings.contrast;
    u.temperature.value = settings.colorTemperature;
    u.vignette.value = settings.vignette;
    u.grain.value = settings.grain;
    u.aberration.value = settings.chromaticAberration;
    u.vibrance.value = settings.vibrance ?? 0;
    u.shadowTint.value = settings.gradeShadows ?? 0;
    u.highlightTint.value = settings.gradeHighlights ?? 0;
  }

  setScene(scene, camera) {
    this.scene = scene;
    this.renderPass.scene = scene; this.renderPass.camera = camera;
    if (this.ao) { this.ao.scene = scene; this.ao.camera = camera; }
    this.volumetric?.setScene(scene, camera);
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
    // Tailles entières, identiques au tampon du canevas (WebGL arrondit à l'entier inférieur) : des
    // cibles fractionnaires (1833,1 × 1145,6) laissaient sous WebKit/Metal des bandes jamais écrites,
    // lues ensuite comme de la mémoire non initialisée (blocs colorés en bas de l'image).
    const w = Math.max(1, Math.floor(width * pixelRatio)), h = Math.max(1, Math.floor(height * pixelRatio));
    this.composer.setPixelRatio(1);
    this.composer.setSize(w, h);
    this.grading.uniforms.resolution.value.set(w, h);
  }

  render(time) {
    this.grading.uniforms.time.value = time;
    if (this.volumetric) this.volumetric.time = time;
    this.composer.render();
  }

  get passCount() { return this.composer ? this.composer.passes.length : 0; }

  disposePasses() {
    if (!this.composer) return;
    this.composer.passes.forEach(pass => pass.dispose?.());
    this.composer.dispose();
    this.composer = null; this.ao = null; this.volumetric = null; this.bloom = null; this.bokeh = null; this.grading = null; this.renderPass = null;
  }

  dispose() { this.disposePasses(); }
}
