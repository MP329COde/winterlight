import * as THREE from 'three';

const vertexShader = `
  varying vec2 uv0;
  void main() {
    uv0 = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = `
  varying vec2 uv0;
  uniform sampler2D previous;
  uniform vec2 texel;
  uniform float dt;
  uniform float time;
  uniform float seed;
  uniform float strength;
  uniform float wind;

  float hash(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float noise(vec2 p) {
    vec2 i=floor(p), f=fract(p);
    f=f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
  }
  void main() {
    // Source de chaleur sur toute la longueur des bûches (et non un foyer ponctuel au centre).
    float across = abs(uv0.x-.5);
    float sourceShape = (1.0 - smoothstep(.28, .44, across)) * exp(-uv0.y*22.0);
    if (seed > .5) {
      float initialHeat = (1.0 - smoothstep(.26 + .08*uv0.y, .44 + .08*uv0.y, across)) * exp(-uv0.y*3.0);
      gl_FragColor = vec4(.5,.53,initialHeat*.8,initialHeat*.08);
      return;
    }
    vec4 initial = texture2D(previous, uv0);
    vec2 velocity = (initial.rg-.5)*2.0;
    vec2 origin = clamp(uv0-velocity*dt*.28,texel*.5,vec2(1.0)-texel*.5);
    vec4 field = texture2D(previous,origin);
    velocity = (field.rg-.5)*2.0;
    float heat = field.b * exp(-dt*1.1);
    float soot = field.a * exp(-dt*.55);
    float turbulence = noise(uv0*7.0+vec2(time*.23,-time*.38))-.5;
    velocity.x += (turbulence*.7 + wind*.3)*dt;
    velocity.y += (heat*.8-.08)*dt;
    velocity *= exp(-dt*1.35);
    float source = sourceShape * (.8+.4*noise(vec2(uv0.x*13.0,time*1.2))) * strength;
    heat = clamp(heat + source*dt*3.5, 0.0, 1.0);
    soot = clamp(soot + heat*dt*.13, 0.0, 1.0);
    gl_FragColor = vec4(clamp(velocity*.5+.5,0.0,1.0),heat,soot);
  }
`;

const resolutions = { low: 48, medium: 96, high: 160 };

export class FireSimulation {
  constructor(renderer, quality) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.Camera();
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        previous: { value: null }, texel: { value: new THREE.Vector2() },
        dt: { value: 0 }, time: { value: 0 }, seed: { value: 1 }, strength: { value: 1 }, wind: { value: 0 }
      },
      vertexShader, fragmentShader, depthTest: false, depthWrite: false
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.targets = [];
    try { this.setQuality(quality); }
    catch (error) { this.dispose(); throw error; }
  }

  setQuality(quality) {
    const size = resolutions[quality];
    if (this.targets[0]?.width === size) return;
    this.material.uniforms.previous.value = null;
    this.targets.forEach(target => target.dispose());
    // Demi-flottants si le GPU sait y rendre : en 8 bits, la décroissance de chaleur d'une image
    // (≈ 2 % à 60 i/s) est inférieure au pas de quantification et laisse des résidus figés.
    const extensions = this.renderer.extensions;
    const half = !!this.renderer.capabilities?.isWebGL2 &&
      !!(extensions?.has('EXT_color_buffer_float') || extensions?.has('EXT_color_buffer_half_float'));
    this.bytesPerChannel = half ? 2 : 1;
    this.targets = [0, 1].map(() => new THREE.WebGLRenderTarget(size, size, {
      type: half ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false, stencilBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter
    }));
    this.index = 0;
    this.material.uniforms.texel.value.set(1/size, 1/size);
    this.material.uniforms.seed.value = 1;
    this.draw(this.targets[this.index]);
    this.material.uniforms.seed.value = 0;
  }

  draw(target) {
    const previousTarget = this.renderer.getRenderTarget();
    try {
      this.renderer.setRenderTarget(target);
      this.renderer.render(this.scene, this.camera);
    } finally { this.renderer.setRenderTarget(previousTarget); }
  }

  // Pas fixe de 1/60 s quelle que soit la fréquence d'affichage (30, 60, 144 Hz…) : l'advection
  // semi-lagrangienne diffuse un peu à chaque pas, un pas par image rendrait le feu plus flou
  // et deux fois plus coûteux à 144 i/s. Au plus 4 pas par image après un ralentissement.
  // Le précalcul (fixed = false) garde son propre pas, déjà fin et régulier.
  // Rendu allégé (lite) : pas de 1/30 s et deux pas au plus par image. Sur une machine lente, quatre passes
  // par image aggravaient le retard (plus l'image tarde, plus il faut de pas pour rattraper).
  step(dt, time, strength, wind = 0, fixed = true, lite = false) {
    const STEP = fixed ? (lite ? 1 / 30 : 1 / 60) : Math.min(Math.max(dt, 1e-4), .1);
    this.pending = fixed ? Math.min((this.pending ?? STEP) + Math.max(0, dt), STEP * (lite ? 2 : 4)) : STEP;
    const uniforms = this.material.uniforms;
    uniforms.strength.value = strength;
    uniforms.wind.value = wind;
    uniforms.dt.value = STEP;
    while (this.pending >= STEP - 1e-6) {
      this.pending -= STEP;
      uniforms.previous.value = this.texture;
      uniforms.time.value = time - this.pending;
      this.index = 1 - this.index;
      this.draw(this.targets[this.index]);
    }
  }

  get texture() { return this.targets[this.index].texture; }

  dispose() {
    this.targets.forEach(target => target.dispose());
    this.quad.geometry.dispose();
    this.material.dispose();
  }
}
