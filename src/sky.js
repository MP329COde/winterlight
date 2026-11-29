import * as THREE from 'three';

// Ambiances de ciel en luminance linéaire (HDR) : zénith, horizon, lueur résiduelle, brouillard.
export const skyMoods = {
  night: { zenith: [.0025, .005, .014], horizon: [.018, .032, .06], glow: [.02, .03, .05], fog: 0x253245, moonLight: 0xb8cdf0, ambient: .35 },
  blueHour: { zenith: [.012, .03, .09], horizon: [.12, .18, .32], glow: [.18, .2, .32], fog: 0x34445e, moonLight: 0xa9c0ec, ambient: .8 },
  dusk: { zenith: [.012, .02, .07], horizon: [.42, .2, .11], glow: [.9, .36, .12], fog: 0x4a3a40, moonLight: 0xd8c0b0, ambient: .7 }
};

const vertexShader = `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }
`;

const fragmentShader = `
  varying vec3 vDirection;
  uniform vec3 zenith, horizon, glow, moonDirection;
  uniform float time, starsOn, moonBrightness, glowDirection;
  uniform sampler2D moonMap;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(hash(i), hash(i+vec3(1,0,0)), f.x), mix(hash(i+vec3(0,1,0)), hash(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i+vec3(0,0,1)), hash(i+vec3(1,0,1)), f.x), mix(hash(i+vec3(0,1,1)), hash(i+vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float s = 0.0, a = .5; for (int i = 0; i < 5; i++) { s += a*noise(p); p *= 2.03; a *= .5; } return s; }
  void main() {
    vec3 d = normalize(vDirection);
    float h = max(d.y, 0.0);
    vec3 color = mix(horizon, zenith, pow(h, .45));
    // Lueur crépusculaire du côté du soleil couché.
    float sunSide = pow(max(0.0, dot(normalize(vec3(d.x, 0.0, d.z) + 1e-4), vec3(glowDirection, 0.0, -1.0) / length(vec2(glowDirection, 1.0)))), 3.0);
    color += glow * sunSide * exp(-h * 6.0);
    // Étoiles : cellules aléatoires, magnitude et température variées, scintillement.
    if (starsOn > .001 && d.y > -.02) {
      vec3 cell = floor(d * 260.0);
      float r = hash(cell);
      if (r > .985) {
        vec3 center = (cell + .5 + (vec3(hash(cell+1.3), hash(cell+2.7), hash(cell+4.1)) - .5) * .6) / 260.0;
        float dist = length(d - normalize(center)) * 260.0;
        float magnitude = pow(hash(cell + 7.0), 6.0) * 3.0 + .15;
        float twinkle = .75 + .25 * sin(time * (1.5 + 3.0 * r) + r * 40.0);
        vec3 tint = mix(vec3(.75, .85, 1.0), vec3(1.0, .85, .7), hash(cell + 9.0));
        color += tint * magnitude * twinkle * exp(-dist * dist * 9.0) * smoothstep(-.02, .15, d.y) * starsOn;
      }
      // Voie lactée : bande diffuse et poussières sombres.
      vec3 galactic = normalize(vec3(.35, .5, -.8));
      float band = exp(-pow(dot(d, galactic) * 3.2, 2.0));
      float dust = fbm(d * 7.0);
      float clouds = fbm(d * 3.0 + 4.0);
      color += vec3(.032, .035, .045) * band * smoothstep(.35, .8, clouds) * (1.0 - smoothstep(.45, .7, dust) * .8) * smoothstep(0.0, .25, d.y) * starsOn;
    }
    // Lune texturée avec halo atmosphérique.
    float c = dot(d, moonDirection);
    float angle = acos(clamp(c, -1.0, 1.0));
    float size = .019;
    if (angle < size) {
      vec3 right = normalize(cross(vec3(0, 1, 0), moonDirection));
      vec3 up = cross(moonDirection, right);
      vec2 uv = vec2(dot(d - moonDirection, right), dot(d - moonDirection, up)) / size;
      float limb = sqrt(max(0.0, 1.0 - dot(uv, uv)));
      vec3 surface = texture2D(moonMap, uv * .5 + .5).rgb;
      float edge = 1.0 - smoothstep(.96, 1.0, length(uv));
      color = mix(color, surface * moonBrightness * (.55 + .45 * limb) * vec3(1.0, .98, .94), edge);
    }
    color += vec3(.6, .68, .8) * moonBrightness * .004 * exp(-angle * 30.0);
    color += vec3(.5, .6, .75) * moonBrightness * .0012 * exp(-angle * 4.0);
    gl_FragColor = vec4(color, 1.0);
  }
`;

export function createSky(scene, moonMap, { radius = 70 } = {}) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, glow: { value: new THREE.Color() },
      moonDirection: { value: new THREE.Vector3(-.3, .38, -1).normalize() },
      time: { value: 0 }, starsOn: { value: 1 }, moonBrightness: { value: 5 }, glowDirection: { value: .6 },
      moonMap: { value: moonMap }
    },
    vertexShader, fragmentShader, side: THREE.BackSide, depthWrite: false, fog: false
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  mesh.userData.noAO = true;
  scene.add(mesh);
  return {
    mesh, material,
    setMood(name, moonLight = 1) {
      const mood = skyMoods[name] || skyMoods.night;
      material.uniforms.zenith.value.setRGB(...mood.zenith);
      material.uniforms.horizon.value.setRGB(...mood.horizon);
      material.uniforms.glow.value.setRGB(...mood.glow);
      material.uniforms.moonBrightness.value = (name === 'night' ? 5 : 3) * Math.max(0, moonLight);
      return mood;
    }
  };
}

// Environnement lumineux (IBL) pré-filtré à partir d'une scène simplifiée.
// Un générateur PMREM est conservé par moteur pour ne pas recompiler ses shaders à chaque scène.
const generators = new WeakMap();
export function releasePmrem(renderer) {
  generators.get(renderer)?.dispose();
  generators.delete(renderer);
}
export function bakeEnvironment(renderer, build) {
  const scene = new THREE.Scene();
  build(scene);
  if (!generators.has(renderer)) generators.set(renderer, new THREE.PMREMGenerator(renderer));
  const target = generators.get(renderer).fromScene(scene, .035);
  scene.traverse(object => { object.geometry?.dispose(); object.material?.dispose(); });
  return target;
}

export function exteriorEnvironment(renderer, moodName) {
  const mood = skyMoods[moodName] || skyMoods.night;
  return bakeEnvironment(renderer, scene => {
    const top = new THREE.Color(...mood.zenith).multiplyScalar(4);
    const bottom = new THREE.Color(...mood.horizon).multiplyScalar(2.5);
    const material = new THREE.ShaderMaterial({
      uniforms: { top: { value: top }, bottom: { value: bottom }, ground: { value: new THREE.Color(.16, .19, .24).multiplyScalar(mood.ambient) } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying vec3 d; uniform vec3 top, bottom, ground; void main(){ vec3 c = d.y > 0.0 ? mix(bottom, top, pow(d.y,.5)) : mix(bottom, ground, min(1.0,-d.y*4.0)); gl_FragColor = vec4(c,1.0); }',
      side: THREE.BackSide
    });
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), material));
    const moon = new THREE.Mesh(new THREE.SphereGeometry(.6, 16, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(mood.moonLight).multiplyScalar(6) }));
    moon.position.set(-3, 3.8, -9);
    scene.add(moon);
  });
}

// Pièce chaleureuse : murs sombres, foyer orangé bas, fenêtre froide et lampes.
export function interiorEnvironment(renderer, { window: hasWindow = true } = {}) {
  return bakeEnvironment(renderer, scene => {
    const room = new THREE.Mesh(new THREE.BoxGeometry(14, 7, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(.05, .032, .022), side: THREE.BackSide }));
    room.position.y = 3.5; scene.add(room);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(.09, .05, .03) }));
    floor.rotation.x = -Math.PI/2; floor.position.y = .01; scene.add(floor);
    const panel = (w, h, color, x, y, z, ry = 0) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.rotation.y = ry; scene.add(m);
    };
    panel(2.4, 1.4, new THREE.Color(9, 3.2, .8), 0, 1, -6.8);
    panel(3, 1, new THREE.Color(1.6, 1.1, .7), 0, 6.8, 0);
    panel(2, 2, new THREE.Color(1.2, .8, .45), 6.8, 3, 1, -Math.PI/2);
    if (hasWindow) panel(3, 2.6, new THREE.Color(.25, .35, .55), -4, 3.6, -6.8);
  });
}
