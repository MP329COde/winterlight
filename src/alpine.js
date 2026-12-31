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
  uniform float snowFloor, snowBoost, haze, treeLine;
  uniform float snowCover, snowEdge, glaciers, strataAmount, gullies, hazeScale, alpenglow;
  uniform vec3 rockColor, alpenglowColor;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
  }
  // Relief fin : arêtes repliées sur cinq octaves, tordues par un bruit large. Les arêtes descendent dans
  // la pente (motif étiré en hauteur) puis se ramifient : contreforts, couloirs, éboulis.
  float crag(vec2 p) {
    p += (vec2(noise(p * .55 + 3.7), noise(p * .55 + 11.3)) - .5) * .8;
    float s = 0.0, a = .5, w = 1.0;
    for (int i = 0; i < 5; i++) {
      float r = 1.0 - abs(noise(p) * 2.0 - 1.0); r *= r * w; w = clamp(r * 1.8, .25, 1.0);
      s += a * r; p = mat2(1.95, .5, -.5, 1.95) * p + vec2(3.1, 7.7); a *= .52;
    }
    return s;
  }
  void main() {
    vec3 macro = normalize(vNormalW);
    vec2 p = vec2(vWorld.x * .34 + vWorld.z * .2, vWorld.y * .24 - vWorld.z * .05);
    float c = crag(p), e = .03;
    float dx = (crag(p + vec2(e, 0.0)) - c) / e, dy = (crag(p + vec2(0.0, e)) - c) / e;
    // Arête : relief lu comme une vraie pente (les faces tournent autour de chaque contrefort).
    float carve = .35 + .65 * gullies;
    // Grain serré : petites cassures qui accrochent la lumière de près.
    vec2 q = p * 6.0; float f0 = noise(q), fx = noise(q + vec2(.2, 0.0)) - f0, fy = noise(q + vec2(0.0, .2)) - f0;
    vec3 n = normalize(macro + vec3(-dx * .34, -dy * .2, abs(dx) * .06) * carve + vec3(-fx, -fy, 0.0) * .55 * carve);
    float grain = noise(vWorld.xy * 3.1 + vWorld.z) * .6 + noise(vWorld.xy * 7.3) * .4 - .5;
    // Neige : elle tient sur les replats, remplit les couloirs (creux du relief) et quitte les faces raides
    // et les arêtes balayées ; la limite est mouchetée de rochers qui percent.
    float slope = macro.y * .55 + n.y * .45 + (.42 - c) * .5 + grain * .22 + (noise(vWorld.xz * .13 + 5.0) - .5) * .25;
    float line = smoothstep(snowFloor - 1.5, snowFloor + 1.5, vWorld.y + (grain * 3.0 + (noise(vWorld.xz * .6) - .5) * 2.0) * snowEdge - (snowEdge - 1.0) * (c - .42) * 2.0);
    float snow = smoothstep(.35 - snowBoost, .51 - snowBoost, slope) * line * snowCover;
    float dust = smoothstep(.18, .5, slope + grain * .3) * line * .3 * snowCover; // poudre dans les fissures de la roche
    float strata = .75 + .5 * noise(vec2(vWorld.x * .1 + vWorld.y * .2, vWorld.y * 2.3 + noise(vWorld.xz * .2) * 2.5));
    vec3 rock = vec3(.060, .064, .076) * max(0.1, 1.0 + (strata - 1.0) * strataAmount) * (.55 + .8 * c) * rockColor;
    vec3 albedo = mix(rock * tint, snowColor * (1.05 + .2 * c), max(snow, dust));
    // Glaciers : langues de glace dans les creux des versants, striées de crevasses.
    float tongue = smoothstep(.62 - glaciers * .3, .78 - glaciers * .3, noise(vec2(vWorld.x * .16 + noise(vWorld.xy * .3), vWorld.y * .07)) + (.42 - c) * .7)
      * smoothstep(.2, .45, macro.y) * step(.001, glaciers);
    float crevasse = smoothstep(.62, .8, noise(vec2(vWorld.x * 1.3, vWorld.y * 4.5 + noise(vWorld.xz * .7) * 3.0)));
    albedo = mix(albedo, snowColor * mix(vec3(.55, .82, 1.0), vec3(.16, .34, .5), crevasse), tongue);
    // Forêt lointaine au pied : cimes minuscules et serrées, seule échelle de grandeur du paysage.
    float stand = noise(vec2(vWorld.x * 1.1 + vWorld.z * .7, 3.0)) * 1.3 + noise(vec2(vWorld.x * 5.5 + vWorld.z * 2.0, 8.0)) * .9;
    float woods = (1.0 - smoothstep(treeLine - .6, treeLine + .5, vWorld.y - stand + noise(vWorld.xz * .3) * 1.5)) * smoothstep(.25, .55, macro.y + .15);
    float crowns = noise(vec2(vWorld.x * 6.0 + vWorld.z * 2.0, vWorld.y * 2.2));
    albedo = mix(albedo, mix(vec3(.016, .026, .03), snowColor * .42, smoothstep(.5, .85, crowns)), woods * .92);
    float lit = max(0.0, dot(n, lightDirection));
    lit *= smoothstep(-.1, .28, dot(macro, lightDirection) + .1);
    // Occultation : fonds de couloir plus sombres, où le ciel n'entre qu'à moitié.
    vec3 color = albedo * (ambientColor * (.55 + .45 * n.y) * (.55 + .65 * c) + lightColor * lit);
    // Embrasement : hauts versants teintés, plus fort sur les faces tournées vers la lumière.
    color += albedo * alpenglowColor * alpenglow * smoothstep(4.0, 16.0, vWorld.y) * (.2 + .8 * smoothstep(-.2, .6, dot(n, lightDirection)));
    // Perspective aérienne : dense au pied, légère sur les cimes.
    float height = smoothstep(1.0, 17.0, vWorld.y);
    float fog = clamp(haze * hazeScale * mix(.88, .24, height), 0.0, .97);
    color = mix(color, hazeColor, fog);
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createAlpineMaterial({ fog, haze = 1, treeLine = -1e4 } = {}) {
  const uniforms = {
    tint: { value: new THREE.Color(1, 1, 1) }, snowColor: { value: new THREE.Color(0xc4d2ea) },
    lightDirection: { value: new THREE.Vector3(-.82, .46, .34).normalize() },
    lightColor: { value: new THREE.Color() }, ambientColor: { value: new THREE.Color() },
    hazeColor: { value: new THREE.Color() }, haze: { value: haze },
    snowFloor: { value: -1e4 }, snowBoost: { value: 0 },
    // Limite haute de la forêt au pied des versants (m) ; très basse par défaut : versants nus.
    treeLine: { value: treeLine },
    snowCover: { value: 1 }, snowEdge: { value: 1 }, glaciers: { value: 0 }, strataAmount: { value: 1 }, gullies: { value: 1 },
    hazeScale: { value: 1 }, alpenglow: { value: 0 }, rockColor: { value: new THREE.Color(1, 1, 1) }, alpenglowColor: { value: new THREE.Color(0xff8f6b) }
  };
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, fog: false });
  // Mêmes prises que le matériau standard qu'il remplace (teinte et couleur de neige réglables).
  material.color = uniforms.tint.value;
  // Réglages du modèle « Montagnes » (voir applyMountainLook).
  material.userData.look = Object.fromEntries(['snowCover', 'snowEdge', 'glaciers', 'strataAmount', 'gullies', 'hazeScale', 'alpenglow', 'rockColor', 'alpenglowColor', 'treeLine'].map(key => [key, uniforms[key]]));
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
