import * as THREE from 'three';

// Casse la répétition d'une photo de matière : sur une porte ou un plafond, le même nœud revenait tous les
// 50 cm, en grille. Deux copies décalées sont fondues par plaques irrégulières (décalage seul : le fil du
// bois garde son sens). Couleur, relief et rugosité suivent les mêmes plaques.
const HELPERS = /* glsl */`
  float wlPatchHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float wlPatch(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
    return mix(mix(wlPatchHash(i), wlPatchHash(i + vec2(1.0, 0.0)), u.x),
               mix(wlPatchHash(i + vec2(0.0, 1.0)), wlPatchHash(i + 1.0), u.x), u.y);
  }
  vec4 wlUnrepeat(sampler2D map, vec2 uv) {
    float k = wlPatch(uv * vec2(2.3, 0.9)) * 8.0, index = floor(k);
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    vec4 a = textureGrad(map, uv + sin(vec2(3.0, 7.0) * index), dx, dy);
    vec4 b = textureGrad(map, uv + sin(vec2(3.0, 7.0) * (index + 1.0)), dx, dy);
    return mix(a, b, smoothstep(0.25, 0.75, fract(k)));
  }`;

const CHUNKS = [['map_fragment', 'texture2D( map, vMapUv )'], ['roughnessmap_fragment', 'texture2D( roughnessMap, vRoughnessMapUv )'],
  ['normal_fragment_maps', 'texture2D( normalMap, vNormalMapUv )']];

export function unrepeatShader(fragment, chunks = THREE.ShaderChunk) {
  let out = fragment.replace('void main() {', `${HELPERS}\nvoid main() {`);
  for (const [name, call] of CHUNKS)
    out = out.replace(`#include <${name}>`, chunks[name].replaceAll(call, call.replace('texture2D( ', 'wlUnrepeat( ')));
  return out;
}

export function breakRepeat(material) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    shader.fragmentShader = unrepeatShader(shader.fragmentShader);
  };
  material.customProgramCacheKey = () => `${key?.() ?? ''}|unrepeat`;
  return material;
}
