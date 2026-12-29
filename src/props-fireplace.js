// Cheminée sur mesure : la forme de la façade et celle du foyer se choisissent à part, puis la matière, les
// dimensions, le manteau, le conduit et le feu. Origine au sol, au milieu ; la façade regarde vers +z.
import * as THREE from 'three';
import { flickerLevel } from './motion-fx.js';

const srgb = hex => new THREE.Color().setStyle(hex, THREE.SRGBColorSpace);

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }';
const FRAGMENT = `
  uniform float time; uniform float seed; varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y); }
  void main() {
    vec2 p = vec2(vUv.x * 5. + seed, vUv.y * 3. - time * 2.2);
    float n = noise(p) * .65 + noise(p * 2.3 - vec2(0., time)) * .35;
    float side = 1. - smoothstep(.22, .5, abs(vUv.x - .5 + (noise(vec2(vUv.y * 3., time + seed)) - .5) * .12));
    float body = side * smoothstep(0., .08, vUv.y) * (1. - smoothstep(.05, .95, vUv.y + (.55 - n) * .9));
    if (body <= .003) discard;
    vec3 color = mix(vec3(.55, .05, 0.), vec3(1.6, .45, .04), smoothstep(0., .45, body));
    color = mix(color, vec3(2.4, 1.3, .35), smoothstep(.55, 1., body));
    gl_FragColor = vec4(color, body);
  }`;

// Contour de la façade : droite, cintrée ou en pignon.
function front(shape, w, h) {
  const path = new THREE.Shape();
  path.moveTo(-w / 2, 0); path.lineTo(w / 2, 0);
  if (shape === 'arched') { path.lineTo(w / 2, h * .82); path.quadraticCurveTo(0, h * 1.18, -w / 2, h * .82); }
  else if (shape === 'pointed') { path.lineTo(w / 2, h * .78); path.lineTo(0, h); path.lineTo(-w / 2, h * .78); }
  else { path.lineTo(w / 2, h); path.lineTo(-w / 2, h); }
  path.closePath();
  return path;
}

// Contour du foyer, strictement à l'intérieur de la façade.
function opening(shape, w, h, y) {
  const path = new THREE.Path();
  if (shape === 'round') { const r = Math.min(w, h) / 2; path.absarc(0, y + r, r, 0, Math.PI * 2, true); return path; }
  path.moveTo(-w / 2, y);
  if (shape === 'square') { path.lineTo(-w / 2, y + h); path.lineTo(w / 2, y + h); }
  else if (shape === 'gothic') { path.lineTo(-w / 2, y + h * .55); path.quadraticCurveTo(-w / 2, y + h * .9, 0, y + h); path.quadraticCurveTo(w / 2, y + h * .9, w / 2, y + h * .55); }
  else { path.lineTo(-w / 2, y + h * .62); path.bezierCurveTo(-w / 2, y + h * 1.12, w / 2, y + h * 1.12, w / 2, y + h * .62); }
  path.lineTo(w / 2, y); path.closePath();
  return path;
}

export function buildFireplace(spec, { textures }) {
  const p = spec.params, group = new THREE.Group();
  const W = p.width, H = p.height, D = p.depth, base = .09;
  const stuff = (name, color, roughness = .85) => new THREE.MeshStandardMaterial({
    ...(name && name !== 'none' ? textures.pbr(name, {}, [1.4, 1.4]) : {}), color: srgb(color), roughness });
  const wall = stuff(p.material, p.color), wood = stuff('planks', p.mantelColor, .6);
  const soot = new THREE.MeshStandardMaterial({ color: 0x0d0a09, roughness: 1 });
  const add = (geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
    return mesh;
  };
  const ow = W * p.openingWidth, oh = Math.min(H * p.openingHeight, H * .72);
  const facade = front(p.front, W, H);
  facade.holes.push(opening(p.opening, ow, oh, base + .03));
  add(new THREE.ExtrudeGeometry(facade, { depth: D, bevelEnabled: true, bevelSize: .012, bevelThickness: .012, bevelSegments: 2, curveSegments: 32 }), wall, 0, 0, -D / 2);
  // Fond noirci du foyer et pierre d'âtre qui avance devant.
  add(new THREE.PlaneGeometry(ow + .08, oh + .08), soot, 0, base + oh / 2 + .03, -D / 2 + .015);
  add(new THREE.BoxGeometry(W + .24, base, D + .42), stuff('stone', '#77716a'), 0, base / 2, .18);
  const top = p.front === 'straight' ? H : H * .82;
  if (p.mantel) add(new THREE.BoxGeometry(W + .2, .085, .26), wood, 0, Math.max(base + oh + .14, top * .86), D / 2 + .08);
  if (p.chimney > 0) add(new THREE.BoxGeometry(W * .56, p.chimney, D * .8), wall, 0, H * .8 + p.chimney / 2, -D * .08);

  const bark = stuff('bark', '#6b4a35', .95);
  const log = new THREE.CylinderGeometry(.052, .06, ow * .66, 12);
  [[0, .06, .02, .18], [0, .06, -.1, -.22], [0, .15, -.04, .05]].forEach(([x, y, z, turn]) => {
    const mesh = add(log, bark, x, base + y, z);
    mesh.rotation.set(0, turn, Math.PI / 2);
  });

  // Flammes : deux voiles animés par du bruit (langues qui montent), du rouge sombre au jaune.
  const time = { value: 0 };
  if (p.lit) {
    const tall = Math.min(oh * .8, .75) * p.flame;
    [[1, -.06, 0], [.7, .04, 7.3]].forEach(([size, z, seed]) => {
      const material = new THREE.ShaderMaterial({ uniforms: { time, seed: { value: seed } }, vertexShader: VERTEX, fragmentShader: FRAGMENT,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(ow * .78 * size, tall * size).translate(0, tall * size / 2, 0), material);
      mesh.position.set(0, base + .08, z); group.add(mesh);
    });
    const embers = new THREE.Mesh(new THREE.BoxGeometry(ow * .5, .03, .18), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, .3, .03) }));
    embers.position.set(0, base + .02, -.04); group.add(embers);
  }
  const light = new THREE.PointLight(0xff8c3a, 3.2 * p.flame, 6, 2);
  light.position.set(0, base + .35, D / 2 + .12); light.visible = p.lit; group.add(light);

  return {
    object: group,
    animate(now) {
      if (!p.lit) return;
      time.value = now % 600;
      light.intensity = 3.2 * p.flame * flickerLevel(now, 4);
    },
    dispose() {
      group.traverse(child => { child.geometry?.dispose(); child.material?.dispose(); if (child.isLight) child.shadow?.dispose(); });
    }
  };
}
