// Socle commun des collections (charpente, portes, mobilier, cadeaux, table) : bois, métaux, étoffes,
// guirlandes et bougies prêts à l'emploi. Chaque fabrique renvoie { object, animate, dispose }.
import * as THREE from 'three';
import { bump, disposeTree, flameGeometry, glowMaterial, instances, material, mesh, srgb } from './props-kit.js';
import { beam, pine, pole, sagCurve } from './outdoor-kit.js';
import { dyedMaterial } from './pbr-assets.js';
import { createParticles, flickerLevel, fxUpdater, twinkle } from './motion-fx.js';

// Photo du veinage et couleur moyenne obtenue.
export const WOODS = {
  oak: ['timber', '#93703f'], walnut: ['veneer', '#6b452b'], aged: ['timber', '#6f6254'], honey: ['pine', '#b98549'],
  dark: ['veneer', '#3a2a20'], white: ['pine', '#d9d2c3'], red: ['veneer', '#8a2119'], green: ['veneer', '#335c3c']
};
export { WOOD_LABELS } from './element-collections.js';
export const BULB_SETS = { warm: ['#ffc27b'], cold: ['#cfe0ff'], gold: ['#ffb43c'], multicolor: ['#ff3a2a', '#2aff55', '#3a6cff', '#ffa31a'], candy: ['#ff3b30', '#ffffff'] };

// Corps de bougie : dessus creusé par la flamme au bord irrégulier, coulures de cire et mèche.
function waxBody(group, mat, x, y, z, r, h, seed) {
  const body = new THREE.LatheGeometry([[0, 0], [r * 1.03, 0], [r * 1.02, h * .5], [r, h - r * .25], [r * .96, h], [r * .8, h - r * .06], [r * .45, h - r * .3], [0, h - r * .36]].map(p => new THREE.Vector2(...p)), 32), p = body.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > h - r * .2) { const a = Math.atan2(p.getZ(i), p.getX(i)); p.setY(i, p.getY(i) + r * .09 * (Math.sin(a * 3 + seed) + .6 * Math.sin(a * 7 + seed * 2))); }
  body.computeVertexNormals(); mesh(group, body, mat, x, y, z);
  // Coulures : une larme allongée et sa goutte, là où le bord a cédé.
  for (let i = 0; i < 3; i++) {
    const a = seed * 2.3 + i * 2.2, length = Math.min(h * .7, r * (1.2 + ((i * 7 + seed * 3) % 5) * .45)), at = [x + Math.cos(a) * r, z + Math.sin(a) * r];
    mesh(group, new THREE.CapsuleGeometry(r * .11, length, 4, 8), mat, at[0], y + h - length / 2 - r * .12, at[1]);
    mesh(group, new THREE.SphereGeometry(r * .17, 10, 8).scale(1, 1.25, 1), mat, at[0], y + h - length - r * .14, at[1]);
  }
  const wick = mesh(group, new THREE.CylinderGeometry(.0012, .0014, .016, 6), new THREE.MeshStandardMaterial({ color: 0x17100c, roughness: 1 }), x, y + h - r * .36 + .007, z);
  wick.rotation.z = .18;
}

export function kit(context) {
  const group = new THREE.Group(), motions = [];
  let flames = 0;
  const api = {
    group, motions,
    // Bois : { mat, name } ; name règle le sens du fil dans beam et pole.
    wood(finish, options = {}) { const [name, hex] = WOODS[finish] ?? WOODS.oak; return { mat: dyedMaterial(context, name, hex, options), name }; },
    paint: (hex, options = {}) => ({ mat: dyedMaterial(context, 'enamel', hex, { normal: .5, ...options }), name: 'pine' }),
    box: (wood, w, h, d, x, y, z = 0, options = {}, parent = group) => beam(parent, wood.mat, w, h, d, x, y, z, { name: wood.name, ...options }),
    rod: (wood, from, to, r, options = {}, parent = group) => pole(parent, wood.mat, from, to, r, { name: wood.name, ...options }),
    // Pièce oblique équarrie entre deux points (jambe de force, arbalétrier).
    strut(wood, from, to, w, d, parent = group) {
      const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), axis = b.clone().sub(a);
      const part = beam(parent, wood.mat, w, axis.length(), d, 0, 0, 0, { name: wood.name });
      part.position.copy(a).addScaledVector(axis, .5); part.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
      return part;
    },
    // Pièce tournée : profil [[rayon, hauteur], …].
    lathe: (mat, profile, x = 0, y = 0, z = 0, parent = group, sides = 40) =>
      mesh(parent, new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(Math.max(r, 1e-4), h)), sides), mat, x, y, z),
    ball: (mat, r, x, y, z = 0, parent = group) => mesh(parent, new THREE.SphereGeometry(r, 28, 18), mat, x, y, z),
    iron: (hex = '#23211f') => material(hex, { metalness: .75, roughness: .5 }),
    brass: () => material('#c79a4a', { metalness: 1, roughness: .26 }),
    glass: (opacity = .2, hex = '#ffffff') => new THREE.MeshPhysicalMaterial({ color: srgb(hex), roughness: .05, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false }),
    glaze: hex => new THREE.MeshPhysicalMaterial({ color: srgb(hex), roughness: .3, clearcoat: .8, clearcoatRoughness: .15, side: THREE.DoubleSide }),
    // Branches et ampoules le long d'une courbe.
    garland(curve, { radius = .09, colors = 'warm', lights = true, berries = true, snow = 0, hang = .3 } = {}) {
      pine(group, curve, radius, { density: 7, hang, snow });
      const length = curve.getLength(), at = (count, lift) => (i, o) => {
        curve.getPointAt((i + .5) / count, o.position);
        const a = bump(i, 4) * 6.28; o.position.x += Math.cos(a) * radius * .5; o.position.y += Math.sin(a) * radius * .5; o.position.z += radius * lift;
      };
      if (berries) { const n = Math.round(length * 7); if (n) instances(group, new THREE.SphereGeometry(radius * .13, 12, 8), material('#a3131d', { roughness: .25 }), n, at(n, .75)); }
      if (lights) api.bulbs(curve, { colors, radius: radius * .1, lift: radius * .85, spacing: .13 });
    },
    bulbs(curve, { colors = 'warm', radius = .012, lift = 0, spacing = .12, drop = 0 } = {}) {
      const set = BULB_SETS[colors] ?? BULB_SETS.warm, count = Math.max(2, Math.min(400, Math.round(curve.getLength() / spacing)));
      set.forEach((hex, c) => {
        const n = Math.ceil((count - c) / set.length);
        if (n > 0) instances(group, new THREE.SphereGeometry(radius, 10, 8), glowMaterial(hex, 3.4), n, (i, o) => {
          curve.getPointAt((i * set.length + c + .5) / count, o.position); o.position.z += lift; o.position.y -= drop; o.scale.set(1, 1.35, 1);
        }).castShadow = false;
      });
      const halos = Array.from({ length: Math.ceil(count / 2) }, (_, i) => { const p = curve.getPointAt(Math.min(1, (i * 2 + .5) / count)); p.z += lift + .01; p.y -= drop; return p; });
      group.add(createParticles('halo', halos, { color: new THREE.Color(set[0]).getHex(), size: radius * 9, opacity: .22 }));
    },
    // Bougie : cire, mèche, flamme et halo (sans source de lumière : sans coût d'ombre).
    candle(x, y, z, r = .035, h = .14, hex = '#f3e8d2') {
      const wax = new THREE.MeshPhysicalMaterial({ color: srgb(hex), roughness: .5, sheen: .4, emissive: 0xff9a40, emissiveIntensity: .06 });
      waxBody(group, wax, x, y, z, r, h, flames);
      const flame = mesh(group, flameGeometry(Math.min(.013, r * .42), .055), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .62, .26).multiplyScalar(5), transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false }), x, y + h + .006, z);
      flame.castShadow = false;
      group.add(createParticles('halo', [[x, y + h + .035, z]], { color: 0xff9a40, boost: 1.3, size: .17, opacity: .35 }));
      const seed = flames++ * 1.9;
      motions.push((time, s) => { flame.scale.y = flickerLevel(time, seed); flame.rotation.z = .05 * Math.sin(time * 2.3 + seed) - (s?.wind ?? 0) * .05; });
    },
    sag: sagCurve,
    done(size = 1) {
      group.scale.setScalar(size);
      const lamps = twinkle(group), particles = fxUpdater(group);
      return { object: group, animate(time, settings) { lamps(time, settings); particles(time); for (const move of motions) move(time, settings); }, dispose: () => disposeTree(group) };
    }
  };
  return api;
}
