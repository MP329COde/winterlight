// Bougie allumée : bord de cire fondu et irrégulier, creux autour de la mèche, coulures, lueur dans la
// cire sous la flamme ; flamme en dégradé (base bleue, cœur clair, pointe orange).
import * as THREE from 'three';
import { flameGeometry } from './props-kit.js';
import { subsurface } from './subsurface.js';

const noise = (angle, seed) => .55 * Math.sin(angle * 2 + seed) + .3 * Math.sin(angle * 5 + seed * 2.7) + .15 * Math.sin(angle * 9 + seed * 5.1);

export function candleBody(radius, height, seed = 1) {
  const melt = Math.min(radius * .5, height * .12), pool = height - melt * .55;
  const profile = [[0, 0], [1.02, 0], [1.01, height * .5], [1, height - melt], [1.01, height - melt * .3], [.97, height], [.86, height - melt * .05], [.68, pool + melt * .08], [0, pool]];
  const geometry = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r * radius, y)), 48);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    if (y <= height - melt || Math.hypot(x, z) < radius * .8) continue;
    position.setY(i, y + noise(Math.atan2(z, x), seed) * melt * .42);
  }
  geometry.computeVertexNormals();
  // Coulures : une goutte allongée qui part du bord, chacune de sa longueur.
  const drips = [0, 1, 2, 3].map(i => {
    const angle = seed * 1.9 + i * 1.7 + noise(i, seed), length = height * (.14 + .2 * Math.abs(noise(i * 3 + 1, seed)));
    const top = height - melt * .25 + noise(angle, seed) * melt * .42, thick = radius * .17;
    const drip = new THREE.LatheGeometry([[0, -length], [thick, -length + thick * .7], [thick * .85, -length + thick * 2], [thick * .45, -length * .5], [thick * .6, -thick], [0, 0]]
      .map(([r, y]) => new THREE.Vector2(r, y)), 10);
    drip.scale(1, 1, .7).rotateY(Math.PI / 2 - angle).translate(Math.cos(angle) * radius * 1.03, top, Math.sin(angle) * radius * 1.03);
    return drip;
  });
  return { geometry, drips, pool };
}

// La cire laisse passer la lumière : elle rougeoie sous la flamme et s'éteint vers le pied.
export function glowingWax(color, height, lit) {
  const wax = new THREE.MeshPhysicalMaterial({ color, roughness: .42, sheen: .4, sheenColor: 0xfff2dc, clearcoat: .25, clearcoatRoughness: .4 });
  wax.onBeforeCompile = shader => {
    shader.uniforms.waxHeight = { value: height };
    shader.uniforms.waxGlow = { value: lit ? 1 : 0 };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWax;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWax = position.y;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWax;\nuniform float waxHeight, waxGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat warm = clamp(vWax / waxHeight, 0.0, 1.0);\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, .5, .18) * (pow(warm, 6.0) * .5 + warm * warm * .08) * waxGlow;');
  };
  wax.customProgramCacheKey = () => 'candle-wax';
  return subsurface(wax, 'wax');
}

export function candleFlame(radius, height) {
  const geometry = flameGeometry(radius, height), position = geometry.attributes.position, colors = [], color = new THREE.Color();
  const stops = [[0, .12, .2, .75], [.16, .5, .32, .3], [.3, 1, .82, .45], [.55, 1, .66, .24], [1, .85, .22, .03]];
  for (let i = 0; i < position.count; i++) {
    const t = Math.min(1, Math.max(0, position.getY(i) / height)), next = stops.findIndex(stop => stop[0] >= t), b = stops[Math.max(1, next)], a = stops[Math.max(1, next) - 1];
    const k = (t - a[0]) / (b[0] - a[0]);
    color.setRGB(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k);
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.6, 2.6), vertexColors: true, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false });
  return new THREE.Mesh(geometry, material);
}
