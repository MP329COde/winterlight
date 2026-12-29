import * as THREE from 'three';

// Étincelles : petites particules incandescentes portées par la colonne d'air chaud.
// Chacune monte, ralentit, est ballottée par la turbulence et refroidit (jaune-blanc →
// orange → rouge sombre) avant de s'éteindre. Elles sont dessinées comme une caméra les
// voit pendant son temps de pose : une courte traînée orientée selon la vitesse à l'écran,
// avec un bord anticrénelé (jamais un carré d'un pixel).
const vertexShader = `
  attribute float heat;
  attribute vec3 velocity;
  uniform float viewportHeight;
  uniform float exposure;
  varying float vHeat;
  varying vec2 vDir;
  varying float vLength;
  varying float vRadius;
  varying float vSize;
  varying float vEnergy;
  vec2 toScreen(vec3 p) {
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    vec2 size = vec2(viewportHeight * projectionMatrix[1][1] / projectionMatrix[0][0], viewportHeight);
    return clip.xy / max(clip.w, 1e-4) * .5 * size;
  }
  void main() {
    vHeat = heat;
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * viewPosition;
    float depth = max(.1, -viewPosition.z);
    // Une étincelle mesure environ 4 mm ; jamais moins de 1,6 px, l'énergie est conservée.
    float diameter = .004 * projectionMatrix[1][1] * viewportHeight * .5 / depth;
    vEnergy = diameter < 1.6 ? diameter / 1.6 : 1.0;
    diameter = max(diameter, 1.6);
    vec2 delta = toScreen(position) - toScreen(position - velocity * exposure);
    float streak = min(length(delta), 60.0);
    vDir = streak > 1e-3 ? vec2(delta.x, -delta.y) / streak : vec2(0.0, 1.0);
    vLength = streak;
    vRadius = diameter * .5;
    vSize = diameter + streak + 2.0;
    gl_PointSize = heat > 0.0 ? vSize : 0.0;
  }
`;
const fragmentShader = `
  varying float vHeat;
  varying vec2 vDir;
  varying float vLength;
  varying float vRadius;
  varying float vSize;
  varying float vEnergy;
  void main() {
    if (vHeat <= 0.0) discard;
    vec2 q = (gl_PointCoord - .5) * vSize;
    // La traînée s'amincit vers l'arrière : la position la plus récente est la plus chaude.
    float along = clamp(dot(q, vDir), -.5 * vLength, .5 * vLength);
    float tail = vLength > 0.0 ? (along / vLength + .5) : 1.0;
    float d = length(q - along * vDir);
    float radius = vRadius * mix(.55, 1.0, tail);
    float coverage = 1.0 - smoothstep(radius - 1.0, radius + .5, d);
    if (coverage <= .002) discard;
    // Refroidissement du corps noir : jaune-blanc → orange → rouge sombre.
    vec3 hot = vec3(1.0, .78, .42), warm = vec3(1.0, .38, .07), cold = vec3(.55, .06, .01);
    vec3 color = vHeat > .5 ? mix(warm, hot, vHeat * 2.0 - 1.0) : mix(cold, warm, vHeat * 2.0);
    float energy = vEnergy * (vRadius * 2.0) / (vRadius * 2.0 + vLength * .6);
    gl_FragColor = vec4(color * (1.5 + 7.0 * vHeat * vHeat), coverage * energy * mix(.35, 1.0, tail) * min(1.0, vHeat * 3.0));
  }
`;

const budgets = { low: 20, medium: 64, high: 128 };

export class EmberSystem {
  constructor(quality) {
    this.quality = quality;
    this.capacity = budgets[quality];
    this.positions = new Float32Array(this.capacity*3);
    this.heat = new Float32Array(this.capacity);
    this.life = new Float32Array(this.capacity);
    this.maxLife = new Float32Array(this.capacity);
    this.velocity = new Float32Array(this.capacity*3);
    this.seeds = new Float32Array(this.capacity).map(() => Math.random() * 100);
    this.time = 0;
    this.spawnDebt = 0;
    this.nextPop = 1;
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position',new THREE.BufferAttribute(this.positions,3));
    this.geometry.setAttribute('heat',new THREE.BufferAttribute(this.heat,1));
    this.geometry.setAttribute('velocity',new THREE.BufferAttribute(this.velocity,3));
    this.material = new THREE.ShaderMaterial({
      // Pose photographique de 1/40 s : les étincelles laissent la traînée qu'on leur voit en photo.
      uniforms: { viewportHeight: { value: 1080 }, exposure: { value: 1 / 40 } },
      vertexShader, fragmentShader, transparent:true, depthWrite:false,
      blending:THREE.AdditiveBlending
    });
    this.points = new THREE.Points(this.geometry,this.material);
    this.points.name = 'fire-sparks';
    this.points.frustumCulled = false;
    this.points.onBeforeRender = renderer => {
      this.material.uniforms.viewportHeight.value = renderer.getDrawingBufferSize(this.size ??= new THREE.Vector2()).y;
    };
  }

  // pop : point d'où part un crépitement ({ x, z }) ; les étincelles en jaillissent vivement, en éventail.
  spawn(pop = null) {
    const i = this.life.findIndex(value => value <= 0);
    if (i === -1) return;
    this.positions[i*3] = (Math.random()-.5)*.9;
    this.positions[i*3+1] = .5 + Math.random()*.15;
    this.positions[i*3+2] = -2.85+(Math.random()-.5)*.24;
    this.velocity[i*3] = (Math.random()-.5)*.35;
    this.velocity[i*3+1] = .6+Math.random()*.9;
    this.velocity[i*3+2] = (Math.random()-.5)*.15;
    this.life[i] = this.maxLife[i] = .9+Math.random()*1.4;
    if (!pop) return;
    this.positions[i*3] = pop.x + (Math.random()-.5)*.05;
    this.positions[i*3+1] = .48;
    this.positions[i*3+2] = pop.z;
    this.velocity[i*3] = pop.lean + (Math.random()-.5)*1.1;
    this.velocity[i*3+1] = 1.1+Math.random()*1.5;
    this.velocity[i*3+2] = (Math.random()-.2)*.5;
    this.life[i] = this.maxLife[i] = .35+Math.random()*.8;
  }

  update(dt, strength, wind) {
    this.time += dt;
    // Émission régulière proportionnelle à l'intensité, avec quelques gerbes.
    if (strength > 0) {
      this.spawnDebt += dt * strength * (4 + 10 * Math.max(0, Math.sin(this.time * 1.3) * Math.sin(this.time * .71)) ** 4);
      while (this.spawnDebt >= 1) { this.spawn(); this.spawnDebt -= 1; }
      // Crépitements : à intervalles irréguliers, une gerbe jaillit d'un point du bois.
      this.nextPop -= dt * Math.min(1.5, strength);
      if (this.nextPop <= 0) {
        this.nextPop = .5 + Math.random() * 3;
        const pop = { x: (Math.random()-.5)*.7, z: -2.85+(Math.random()-.5)*.2, lean: (Math.random()-.5)*.6 };
        for (let n = Math.round(this.capacity * (.06 + Math.random() * .14)); n > 0; n--) this.spawn(pop);
      }
    }
    const drag = Math.exp(-dt * 1.1);
    for (let i=0;i<this.capacity;i++) {
      if (this.life[i] <= 0) { this.heat[i] = 0; continue; }
      this.life[i] = Math.max(0,this.life[i]-dt);
      const s = this.seeds[i], t = this.time;
      // Turbulence douce et décorrélée d'une étincelle à l'autre ; flottabilité qui faiblit en refroidissant.
      const ratio = this.life[i]/this.maxLife[i];
      this.velocity[i*3] = this.velocity[i*3]*drag + (Math.sin(t*3.1+s)*.9 + Math.sin(t*7.3+s*1.7)*.4 + wind*.6)*dt;
      this.velocity[i*3+1] = this.velocity[i*3+1]*drag + (.35*ratio - .05)*dt;
      this.velocity[i*3+2] = this.velocity[i*3+2]*drag + Math.sin(t*2.3+s*2.1)*.5*dt;
      this.positions[i*3] += this.velocity[i*3]*dt;
      this.positions[i*3+1] += this.velocity[i*3+1]*dt;
      this.positions[i*3+2] += this.velocity[i*3+2]*dt;
      this.heat[i] = ratio ** 1.4;
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.heat.needsUpdate = true;
    this.geometry.attributes.velocity.needsUpdate = true;
  }

  dispose() {
    this.points.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
