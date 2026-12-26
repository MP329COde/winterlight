import * as THREE from 'three';
import { skyMoods } from './sky.js';

// Montagnes lointaines : ombrage propre plutôt que le matériau standard. La lune est prise de côté
// (faces claires et faces dans l'ombre, comme sur une photo de nuit), la roche affleure sur les
// pentes raides en strates et couloirs, la neige tient sur les replats, et la brume bleutée noie
// le pied sans effacer les sommets.
const vertexShader = `
  #include <morphtarget_pars_vertex>
  varying vec3 vWorld;
  varying vec3 vNormalW;
  void main() {
    #include <beginnormal_vertex>
    #include <morphnormal_vertex>
    #include <begin_vertex>
    #include <morphtarget_vertex>
    vec4 world = modelMatrix * vec4(transformed, 1.0);
    vWorld = world.xyz;
    vNormalW = normalize(mat3(modelMatrix) * objectNormal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = `
  varying vec3 vWorld;
  varying vec3 vNormalW;
  uniform vec3 tint, snowColor, lightDirection, lightColor, ambientColor, hazeColor;
  uniform float snowFloor, snowBoost, haze;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
  }
  // Relief fin : arêtes (bruit replié) étirées dans le sens de la pente, comme des couloirs d'érosion.
  float crag(vec2 p) {
    float s = 0.0, a = .55;
    for (int i = 0; i < 4; i++) { s += a * (1.0 - abs(noise(p) * 2.0 - 1.0)); p = p * 2.13 + vec2(3.1, 7.7); a *= .52; }
    return s;
  }
  void main() {
    vec2 p = vec2(vWorld.x * .42 + vWorld.z * .12, vWorld.y * .2);
    float c = crag(p);
    float dx = crag(p + vec2(.06, 0.0)) - c, dy = crag(p + vec2(0.0, .06)) - c;
    vec3 n = normalize(vNormalW + vec3(-dx * 5.0, -dy * 2.4, 0.0));
    float grain = noise(vWorld.xy * 2.6) - .5;
    // Neige : replats et couloirs ; roche nue sur les faces raides et les arêtes balayées par le vent.
    float slope = n.y + (noise(vec2(vWorld.x * .9, vWorld.y * .35)) - .5) * .42 + (c - .62) * -.45 + grain * .12;
    float snow = smoothstep(.34 - snowBoost, .55 - snowBoost, slope) * smoothstep(snowFloor - 1.5, snowFloor + 1.5, vWorld.y + grain * 2.0);
    float strata = .8 + .4 * noise(vec2(vWorld.x * .08, vWorld.y * 1.7 + noise(vWorld.xz * .2) * 2.5));
    vec3 rock = vec3(.052, .057, .072) * strata * (.85 + .3 * c);
    vec3 albedo = mix(rock * tint, snowColor * (.93 + .07 * c), snow);
    float lit = max(0.0, dot(n, lightDirection));
    lit *= smoothstep(-.05, .3, dot(normalize(vNormalW), lightDirection) + .12);
    vec3 color = albedo * (ambientColor * (.55 + .45 * n.y) + lightColor * lit);
    // Perspective aérienne : dense au pied, légère sur les cimes.
    float height = smoothstep(1.0, 17.0, vWorld.y);
    float fog = haze * mix(.88, .24, height);
    color = mix(color, hazeColor, fog);
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createAlpineMaterial({ fog, haze = 1 } = {}) {
  const uniforms = {
    tint: { value: new THREE.Color(1, 1, 1) }, snowColor: { value: new THREE.Color(0xc4d2ea) },
    lightDirection: { value: new THREE.Vector3(-.82, .46, .34).normalize() },
    lightColor: { value: new THREE.Color() }, ambientColor: { value: new THREE.Color() },
    hazeColor: { value: new THREE.Color() }, haze: { value: haze },
    snowFloor: { value: -1e4 }, snowBoost: { value: 0 }
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, fog: false });
  // Mêmes prises que le matériau standard qu'il remplace (teinte et couleur de neige réglables).
  material.color = uniforms.tint.value;
  material.userData.enhanced = { snowColor: uniforms.snowColor };
  material.userData.snowLine = { snowFloor: uniforms.snowFloor, snowBoost: uniforms.snowBoost };
  material.userData.setMood = (name, moonLight = 1) => {
    const mood = skyMoods[name] || skyMoods.night;
    const power = { night: .5, dawn: 1.1, day: 1.9, blueHour: .65, dusk: .8 }[name] ?? .5;
    if (name === 'dusk' || name === 'dawn') uniforms.lightColor.value.setRGB(1, name === 'dawn' ? .62 : .5, name === 'dawn' ? .5 : .34);
    else uniforms.lightColor.value.setHex(mood.moonLight);
    uniforms.lightColor.value.multiplyScalar(power * (.4 + .6 * moonLight));
    uniforms.ambientColor.value.setRGB(...mood.zenith).multiplyScalar(5).addScalar(.02 + .05 * mood.ambient);
    uniforms.hazeColor.value.setHex(mood.fog).lerp(new THREE.Color().setRGB(...mood.horizon), .55);
  };
  material.userData.setMood('night');
  return material;
}
