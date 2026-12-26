// Pièce vue par une vitre : le rayon de l'œil est suivi dans une boîte virtuelle (« interior mapping »).
// Murs, plancher, plafond et un meuble à mi-profondeur glissent les uns sur les autres quand on bouge,
// sans géométrie ni texture. Les points sont dans le repère de la baie (x à droite, y en haut, z vers nous).
import * as THREE from 'three';

const COMMON = `
varying vec3 vRoomPoint;
varying vec3 vRoomEye;
`;

const ROOM = `
uniform vec4 roomFrame; // x gauche, y bas, largeur, hauteur
uniform float roomDepth;
uniform float roomSeed;
float roomHash(float n) { return fract(sin(n * 91.345 + roomSeed * 17.13) * 43758.5453); }
float roomBox(vec2 p, vec2 c, vec2 h) { vec2 d = abs(p - c) - h; return 1.0 - smoothstep(0.0, 0.015, max(d.x, d.y)); }
float roomDisc(vec2 p, vec2 c, float r) { return 1.0 - smoothstep(r * 0.8, r, length(p - c)); }

// Meuble en silhouette sur le plan de mi-profondeur ; alpha 0 : on voit le fond.
vec4 roomProp(vec2 p, vec2 size) {
  float kind = floor(roomHash(3.0) * 4.0), x = p.x - size.x * (0.25 + 0.5 * roomHash(4.0));
  if (kind < 1.0) { // sapin
    float h = min(size.y * 0.8, 1.8), y = p.y / h;
    float tree = step(0.08, y) * step(y, 1.0) * step(abs(x), (1.0 - y) * h * 0.3 * (0.8 + 0.2 * fract(y * 5.0)));
    float bulbs = step(0.82, roomHash(floor(x * 14.0) + floor(p.y * 14.0) * 57.0)) * roomDisc(fract(vec2(x, p.y) * 14.0), vec2(0.5), 0.3);
    return vec4(mix(vec3(0.03, 0.09, 0.05), vec3(1.6, 0.9, 0.35), bulbs), tree);
  }
  if (kind < 2.0) { // canapé
    float sofa = max(roomBox(vec2(x, p.y), vec2(0.0, 0.3), vec2(0.75, 0.18)), max(roomBox(vec2(x, p.y), vec2(0.0, 0.55), vec2(0.65, 0.22)), roomBox(vec2(abs(x), p.y), vec2(0.72, 0.42), vec2(0.1, 0.28))));
    return vec4(vec3(0.2, 0.09, 0.06) * (0.8 + 0.4 * p.y), sofa);
  }
  if (kind < 3.0) { // lampadaire
    float shade = step(abs(x), 0.26 - (p.y - 1.35) * 0.35) * step(1.2, p.y) * step(p.y, 1.55);
    float foot = max(roomBox(vec2(x, p.y), vec2(0.0, 0.65), vec2(0.015, 0.65)), roomBox(vec2(x, p.y), vec2(0.0, 0.03), vec2(0.16, 0.03)));
    return vec4(mix(vec3(0.05, 0.03, 0.02), vec3(1.7, 1.2, 0.6), shade), max(shade, foot));
  }
  float table = max(roomBox(vec2(x, p.y), vec2(0.0, 0.74), vec2(0.6, 0.035)), roomBox(vec2(abs(x), p.y), vec2(0.5, 0.36), vec2(0.04, 0.36)));
  float candle = roomBox(vec2(x, p.y), vec2(0.12, 0.88), vec2(0.025, 0.1)), flame = roomDisc(vec2(x, p.y), vec2(0.12, 1.03), 0.05);
  return vec4(mix(vec3(0.09, 0.05, 0.03), vec3(2.0, 1.3, 0.5), max(flame, candle * 0.4)), max(table, max(candle, flame)));
}

vec3 roomColor(vec3 point, vec3 eye) {
  vec3 ray = normalize(point - eye);
  ray.z = min(ray.z, -0.02);
  vec2 lo = roomFrame.xy, size = roomFrame.zw;
  // Une pièce est au moins aussi haute qu'un étage, même derrière une petite fenêtre.
  vec2 half_ = max(size, vec2(2.4, 2.5)) * 0.5, centre = lo + size * 0.5;
  vec3 low = vec3(centre - half_, -roomDepth), high = vec3(centre + half_, 0.0);
  vec3 origin = vec3(point.xy, 0.0);
  vec3 to = vec3(ray.x > 0.0 ? high.x : low.x, ray.y > 0.0 ? high.y : low.y, low.z);
  vec3 t3 = (to - origin) / (ray + vec3(1e-5));
  float t = min(t3.z, min(t3.x > 0.0 ? t3.x : 1e5, t3.y > 0.0 ? t3.y : 1e5));
  vec3 hit = origin + ray * t;
  vec2 q = hit.xy - low.xy;
  float depth = clamp(-hit.z / roomDepth, 0.0, 1.0);
  vec3 wall = mix(vec3(0.42, 0.22, 0.09), vec3(0.28, 0.14, 0.1), roomHash(1.0));
  vec3 color;
  if (t == t3.z) { // mur du fond : bibliothèque, tableau, cheminée
    color = wall * (0.85 + 0.15 * roomHash(floor(q.x * 1.3)));
    float shelf = roomBox(q, vec2(half_.x * 0.45, 1.0), vec2(0.55, 0.85)) * step(0.5, roomHash(5.0) + 0.3);
    float book = floor(q.x * 11.0) + floor(q.y * 3.2) * 31.0;
    vec3 books = mix(vec3(0.35, 0.08, 0.06), vec3(0.1, 0.22, 0.28), roomHash(book)) * step(0.14, fract(q.y * 3.2)) * step(fract(q.y * 3.2), 0.4 + 0.5 * roomHash(book + 7.0));
    color = mix(color, books + vec3(0.05, 0.03, 0.02), shelf);
    float frame = roomBox(q, vec2(half_.x * 1.45, 1.55), vec2(0.36, 0.28));
    color = mix(color, mix(vec3(0.1, 0.05, 0.02), vec3(0.2, 0.3, 0.42), roomBox(q, vec2(half_.x * 1.45, 1.55), vec2(0.3, 0.22))), frame);
    float hearth = roomBox(q, vec2(half_.x * 1.35, 0.45), vec2(0.45, 0.45)) * step(roomHash(6.0), 0.55);
    color = mix(color, vec3(0.08, 0.05, 0.04) + vec3(2.2, 0.8, 0.2) * roomDisc(q, vec2(half_.x * 1.35, 0.22), 0.28), hearth);
  } else if (t == t3.x) {
    color = wall * 0.62;
  } else if (ray.y < 0.0) { // plancher et tapis
    float plank = floor(hit.x * 6.0);
    color = vec3(0.3, 0.16, 0.08) * (0.8 + 0.35 * roomHash(plank)) * (0.75 + 0.25 * step(0.05, fract(hit.x * 6.0)));
    color = mix(color, vec3(0.35, 0.07, 0.06), roomBox(vec2(hit.x, hit.z), vec2(centre.x, -roomDepth * 0.5), vec2(half_.x * 0.55, roomDepth * 0.25)));
  } else { // plafond : solives et lampe
    color = vec3(0.5, 0.32, 0.18) * (0.6 + 0.4 * step(0.18, fract(hit.z * 1.4)));
    color += vec3(2.0, 1.4, 0.7) * roomDisc(vec2(hit.x, hit.z), vec2(centre.x, -roomDepth * 0.45), 0.28);
  }
  // Lumière chaude tombant de la lampe, plus sombre dans les coins.
  float lamp = 1.0 / (1.0 + 0.22 * dot(hit - vec3(centre.x, high.y - 0.3, -roomDepth * 0.45), hit - vec3(centre.x, high.y - 0.3, -roomDepth * 0.45)));
  // Ambre franc, comme un intérieur éclairé vu du froid.
  color *= (0.34 + 2.6 * lamp) * (1.0 - 0.2 * depth) * vec3(1.3, 0.98, 0.62);
  float mid = (-roomDepth * 0.55) / ray.z;
  if (mid < t) {
    vec3 at = origin + ray * mid;
    vec4 prop = roomProp(at.xy - low.xy, half_ * 2.0);
    color = mix(color, prop.rgb, prop.a);
  }
  // Rideaux au bord de la baie.
  float u = (point.x - lo.x) / size.x;
  float curtain = step(roomHash(8.0), 0.6) * (1.0 - smoothstep(0.1, 0.16, min(u, 1.0 - u)));
  return mix(color, vec3(0.34, 0.14, 0.05) * (0.7 + 0.5 * sin(u * 120.0) * 0.5 + 0.3), curtain * 0.7);
}
`;

// Dehors, vu depuis la pièce : ciel, deux rideaux de sapins enneigés à des distances différentes, lac et neige.
const OUTDOOR = `
vec3 roomColor(vec3 point, vec3 eye) {
  vec3 ray = normalize(point - eye);
  ray.z = min(ray.z, -0.05);
  vec2 slope = ray.xy / -ray.z;
  float h = point.y - 1.6;
  vec3 color = mix(vec3(0.78, 0.84, 0.92), vec3(0.42, 0.55, 0.75), clamp(slope.y * 2.0 + h * 0.05, 0.0, 1.0));
  // Lisière lointaine de l'autre rive : une bande de forêt bleutée, continue.
  float far_x = point.x + slope.x * 90.0, far_y = point.y + slope.y * 90.0;
  float ridge = 4.2 + 1.6 * roomHash(floor(far_x * 0.9)) + 1.2 * sin(far_x * 0.11);
  float spike = ridge * (1.0 - 0.35 * abs(fract(far_x * 0.9) - 0.5) * 2.0);
  if (far_y > 0.0 && far_y < spike) color = mix(vec3(0.16, 0.23, 0.3), vec3(0.45, 0.54, 0.66), clamp(far_y / ridge, 0.0, 1.0) * 0.6);
  // Trois rideaux d'épicéas : silhouette dentelée par étages, neige posée sur le dessus des branches.
  for (int layer = 2; layer >= 0; layer--) {
    float far = layer == 2 ? 70.0 : layer == 1 ? 30.0 : 13.0;
    float x = point.x + slope.x * far + float(layer) * 7.3, y = point.y + slope.y * far;
    float spacing = layer == 2 ? 1.3 : layer == 1 ? 2.1 : 4.2;
    float tree = 0.0, snow = 0.0;
    for (int side = -1; side <= 1; side++) {
      float cell = floor(x / spacing) + float(side), seed = cell + float(layer) * 31.0;
      if (layer == 0 && roomHash(cell + 3.0) < 0.4) continue;
      float local = x - (cell + 0.2 + 0.6 * roomHash(seed + 9.0)) * spacing;
      float tall = (layer == 2 ? 3.2 : 4.8) * (0.55 + 0.75 * roomHash(seed)), t = y / tall;
      if (t < 0.0 || t > 1.0) continue;
      float storeys = 7.0 + floor(roomHash(seed + 4.0) * 5.0), tier = fract(t * storeys + roomHash(seed + 2.0));
      float jag = roomHash(floor(local * 23.0) + floor(y * 17.0) * 5.0 + seed);
      float half_ = tall * 0.19 * (1.0 - t) * (0.55 + 0.75 * (1.0 - tier)) * (0.8 + 0.4 * jag) + 0.02;
      if (abs(local) < half_ || (abs(local) < 0.07 && t < 0.2)) {
        tree = 1.0;
        snow = smoothstep(0.55, 0.95, tier) * step(0.35, jag) * 0.75 + step(0.82, jag) * 0.25;
      }
    }
    vec3 green = mix(vec3(0.04, 0.09, 0.09), vec3(0.72, 0.78, 0.86), snow);
    color = mix(color, mix(green, color, float(layer) * 0.3), tree);
  }
  if (slope.y < 0.0) { // sol : neige, puis lac gelé au loin
    float d = point.y / max(-slope.y, 0.001);
    if (d < 40.0) color = d > 9.0 ? vec3(0.55, 0.66, 0.78) : vec3(0.86, 0.9, 0.96) * (0.93 + 0.07 * sin(d * 3.0 + point.x * 2.0));
  }
  return color;
}
`;

export function roomMaterial({ left, bottom, width, height }, { glow = 1.3, variant = 0, depth = 3.6, view = 'room' } = {}) {
  const material = new THREE.MeshStandardMaterial({ color: 0x07080b, roughness: .06, metalness: .35, emissive: 0xffffff, emissiveIntensity: glow * .65 });
  material.onBeforeCompile = shader => {
    shader.uniforms.roomFrame = { value: new THREE.Vector4(left, bottom, width, height) };
    shader.uniforms.roomDepth = { value: depth };
    shader.uniforms.roomSeed = { value: variant + 1 };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${COMMON}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoomPoint = position;\nvRoomEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON}${view === 'outdoor' ? ROOM.slice(0, ROOM.indexOf('float roomBox')) + OUTDOOR : ROOM}`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= roomColor(vRoomPoint, vRoomEye);');
  };
  material.customProgramCacheKey = () => `winterlight-room|${view}`;
  return material;
}
