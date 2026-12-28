// Luminaires (élément « fixture ») : suspensions, appliques, lampadaires et lampes à poser. Chacun porte une
// vraie source réglable (couleur, puissance, animation). Origine : au sol ou sur le meuble ; suspensions et
// appliques ont la leur au point d'accroche.
import * as THREE from 'three';
import { bump, fabric, instances, material, mesh, srgb } from './props-kit.js';
import { V } from './outdoor-kit.js';
import { kit } from './props-build.js';
import { createParticles } from './motion-fx.js';
import { motionLevel, rainbowHex } from './light-rig.js';
import { FIXTURES_MORE } from './props-fixtures-more.js';

const MAKE = {
  // Cloche d'atelier émaillée, ampoule à filament visible par-dessous.
  industrial(k, c) {
    c.cord(0, -.62); k.lathe(c.metal, [[0, .1], [.035, .1], [.045, .04], [.045, 0], [.03, 0]], 0, -.72, 0);
    k.lathe(c.shade, [[.045, 0], [.09, -.02], [.17, -.09], [.235, -.2], [.25, -.24], [.243, -.24], [.228, -.2], [.16, -.095], [.08, -.03], [.04, -.012]], 0, -.7, 0, k.group, 64);
    c.bulb(0, -.86, 0, .042); c.light(0, -.98, 0, 1.2);
  },
  // Trois globes de verre soufflé à des hauteurs différentes.
  globes(k, c) {
    k.lathe(c.metal, [[0, 0], [.16, 0], [.16, -.022], [0, -.03]], 0, 0, 0);
    [[-.13, -.55, .05, .1], [.12, -.8, .06, .12], [.02, -.36, -.12, .085]].forEach(([x, y, z, r]) => {
      c.cord(x, y + r, z); k.lathe(c.metal, [[0, .05], [.02, .05], [.026, 0], [0, 0]], x, y + r - .012, z);
      mesh(k.group, new THREE.SphereGeometry(r, 40, 28), c.glass, x, y, z).castShadow = false; c.bulb(x, y + .02, z, .022);
    });
    c.light(0, -.62, 0, 1.1);
  },
  // Roue de charrette garnie d'ampoules bougies.
  wagon(k, c) {
    mesh(k.group, new THREE.TorusGeometry(.52, .035, 14, 72).rotateX(Math.PI / 2), c.wood.mat, 0, -.75, 0);
    k.lathe(c.wood.mat, [[0, -.05], [.075, -.05], [.09, 0], [.075, .05], [0, .05]], 0, -.75, 0);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, x = Math.cos(a), z = Math.sin(a); k.rod(c.wood, [x * .07, -.75, z * .07], [x * .5, -.75, z * .5], .018);
      k.lathe(c.metal, [[0, 0], [.04, .004], [.036, .014], [.014, .016], [.014, .07], [0, .07]], x * .52, -.72, z * .52);
      c.flameBulb(x * .52, -.65, z * .52);
      if (i % 2) k.rod(c.rope, [x * .5, -.72, z * .5], [0, -.12, 0], .005);
    }
    c.cord(0, -.12); c.light(0, -.6, 0, 1.6);
  },
  // Étoile de Moravie : pointes de verre serties de laiton.
  moravian(k, c) {
    c.cord(0, -.45); const heart = V(0, -.75), solid = new THREE.IcosahedronGeometry(.13, 0), at = solid.attributes.position;
    const a = V(0, 0), b = V(0, 0), d = V(0, 0), pts = [], edges = new Map();
    for (let i = 0; i < at.count; i += 3) {
      a.fromBufferAttribute(at, i); b.fromBufferAttribute(at, i + 1); d.fromBufferAttribute(at, i + 2);
      const tip = a.clone().add(b).add(d).normalize().multiplyScalar(i % 2 ? .3 : .34);
      for (const [p, q] of [[a, b], [b, d], [d, a]]) pts.push(...p.toArray(), ...q.toArray(), ...tip.toArray());
      for (const p of [a, b, d]) edges.set(`${i}${p.toArray()}`, [p.clone().add(heart).toArray(), tip.clone().add(heart).toArray()]);
    }
    const cone = new THREE.BufferGeometry(); cone.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); cone.computeVertexNormals();
    mesh(k.group, cone, c.lit(.55, .82), 0, -.75, 0).castShadow = false;
    for (const [from, to] of edges.values()) k.rod({ mat: c.metal, name: 'timber' }, from, to, .0035);
    c.light(0, -.75, 0, 1);
  },
  // Lanterne de fer à quatre vitres, suspendue.
  hanginglantern(k, c) { c.cord(0, -.35); lantern(k, c, 0, -.92, 0, 1.25); c.light(0, -.7, 0, 1); },
  // Applique de chalet à deux bougies.
  sconce(k, c) {
    k.box(c.wood, .16, .42, .035, 0, 0, .018); k.lathe(c.metal, [[0, .02], [.035, .018], [.02, .03], [0, .034]], 0, .02, .034).rotation.x = Math.PI / 2;
    for (const s of [-1, 1]) {
      const arm = new THREE.CatmullRomCurve3([V(0, .0, .05), V(s * .06, -.07, .1), V(s * .13, -.06, .13), V(s * .15, .03, .13)]);
      mesh(k.group, new THREE.TubeGeometry(arm, 28, .008, 10), c.metal); k.lathe(c.metal, [[0, 0], [.042, .006], [.045, .014], [.016, .012], [0, .012]], s * .15, .03, .13);
      k.candle(s * .15, .04, .13, .016, .11);
    }
    c.light(0, .18, .3, .45);
  },
  // Applique murale d'extérieur : lanterne sur potence.
  walllantern(k, c) {
    k.box({ mat: c.metal, name: 'timber' }, .1, .34, .02, 0, 0, .01);
    const arm = new THREE.CatmullRomCurve3([V(0, .06, .02), V(0, .2, .1), V(0, .23, .2), V(0, .17, .26)]);
    mesh(k.group, new THREE.TubeGeometry(arm, 30, .01, 10), c.metal); lantern(k, c, 0, -.27, .26, 1); c.light(0, -.17, .26, .45);
  },
  // Lampe de banquier, abat-jour de verre coloré.
  banker(k, c) {
    k.lathe(c.metal, [[0, 0], [.11, 0], [.112, .012], [.08, .022], [.018, .035], [.012, .06], [.012, .3], [.02, .31], [0, .33]]);
    const shade = new THREE.CylinderGeometry(.075, .075, .28, 40, 1, true, 0, Math.PI).rotateZ(Math.PI / 2);
    mesh(k.group, shade, c.tinted, 0, .33, .035); for (const s of [-1, 1]) mesh(k.group, new THREE.CircleGeometry(.075, 28, 0, Math.PI).rotateY(s * Math.PI / 2), c.tinted, s * .14, .33, .035);
    k.rod({ mat: c.metal, name: 'timber' }, [0, .31, 0], [0, .405, .035], .006); k.lathe(c.metal, [[0, 0], [.012, 0], [.009, .02], [0, .024]], 0, .405, .035);
    c.bulb(0, .35, .035, .024); c.light(0, .29, .05, .18);
  }
};
// Cage à quatre vitres : base, montants, chapeau et bougie.
function lantern(k, c, x, y, z, s) {
  const iron = { mat: c.metal, name: 'timber' }, w = .075 * s, h = .23 * s;
  k.box(iron, w * 2.4, .018 * s, w * 2.4, x, y + .009 * s, z);
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(iron, .012 * s, h, .012 * s, x + a * w, y + h / 2, z + b * w);
  for (let i = 0; i < 4; i++) { const pane = mesh(k.group, new THREE.PlaneGeometry(w * 1.9, h * .95), c.glass, x + Math.sin(i * 1.571) * w, y + h / 2, z + Math.cos(i * 1.571) * w); pane.rotation.y = i * 1.571; pane.castShadow = false; }
  const roof = k.lathe(c.metal, [[w * 1.75, 0], [w * 1.7, .012 * s], [w * .7, .075 * s], [w * .5, .08 * s], [w * .45, .11 * s], [0, .125 * s]], x, y + h, z, k.group, 4); roof.rotation.y = Math.PI / 4;
  mesh(k.group, new THREE.TorusGeometry(.028 * s, .004 * s, 8, 28), c.metal, x, y + h + .15 * s, z);
  k.candle(x, y + .018 * s, z, .026 * s, .1 * s);
}

const METALS = { brass: ['#c79a4a', .26], copper: ['#b8704a', .28], silver: ['#cfd3d8', .2], iron: ['#2a2725', .5] };
export function buildFixture(spec, context) {
  const p = spec.params, k = kit(context), bulbs = [], lights = [], halos = [];
  const [hex, roughness] = METALS[p.metal] ?? METALS.brass, metal = material(hex, { metalness: p.metal === 'iron' ? .75 : 1, roughness, side: THREE.DoubleSide });
  const glow = srgb(p.light), seed = bump(spec.id?.length ?? 1, 3) * 9;
  // Verre ou papier lumineux : la lumière prend la teinte de la matière.
  const through = srgb(p.shade).lerp(new THREE.Color(1, 1, 1), .25).multiply(glow);
  const lit = (strength, opacity = 1) => { const m = new THREE.MeshPhysicalMaterial({ color: srgb(p.shade), roughness: .45, emissive: through, emissiveIntensity: strength, side: THREE.DoubleSide, transparent: opacity < 1, opacity }); bulbs.push([m, strength]); return m; };
  const api = {
    wood: k.wood(p.wood), metal, rope: { mat: material('#6d5a40', { roughness: 1 }), name: 'timber' }, glass: k.glass(.16), lit,
    shade: new THREE.MeshPhysicalMaterial({ color: srgb(p.shade), roughness: .32, clearcoat: .7, side: THREE.DoubleSide }),
    // Étoffe ou verre teinté traversé par la lumière.
    get linen() { const m = fabric(p.shade, 'weave', [8, 4], { side: THREE.DoubleSide }); m.emissive = srgb(p.shade).multiply(glow); m.emissiveIntensity = .75; bulbs.push([m, .75]); return m; },
    get tinted() { const m = new THREE.MeshPhysicalMaterial({ color: srgb(p.shade), roughness: .12, clearcoat: 1, side: THREE.DoubleSide, emissive: srgb(p.shade), emissiveIntensity: .5 }); bulbs.push([m, .5]); return m; },
    cord: (x, y, z = 0) => k.rod(api.rope, [x, 0, z], [x, y, z], .005),
    bulb(x, y, z, r) {
      const m = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: glow, emissiveIntensity: 5 }); bulbs.push([m, 5]);
      k.lathe(m, [[0, -r * 1.25], [r * .7, -r], [r, -r * .25], [r * .85, r * .45], [r * .4, r * 1.2], [r * .38, r * 1.6], [0, r * 1.6]], x, y, z, k.group, 28).castShadow = false; api.halo(x, y, z, r * 9);
    },
    flameBulb(x, y, z) { const m = new THREE.MeshStandardMaterial({ color: 0x111111, emissive: glow, emissiveIntensity: 5 }); bulbs.push([m, 5]); k.lathe(m, [[0, 0], [.012, .012], [.013, .028], [.005, .055], [0, .066]], x, y, z, k.group, 18).castShadow = false; api.halo(x, y + .03, z, .16); },
    halo(x, y, z, size) { const h = createParticles('halo', [[x, y, z]], { color: glow.getHex(), size, opacity: .3 }); halos.push(h); k.group.add(h); },
    light(x, y, z, share = 1) { const l = new THREE.PointLight(glow, 0, 7 * p.size, 2); l.position.set(x, y, z); lights.push([l, 4.2 * share]); k.group.add(l); }
  };
  ({ ...MAKE, ...FIXTURES_MORE })[p.item](k, api, { lantern, instances });
  const built = k.done(p.size), rainbow = p.motion === 'rainbow', now = new THREE.Color();
  const shine = time => {
    const level = p.lit ? p.power * motionLevel(p.motion, time, seed) : 0;
    if (rainbow) now.setStyle(rainbowHex(time, seed), THREE.SRGBColorSpace);
    for (const [m, base] of bulbs) { m.emissiveIntensity = base * level; if (rainbow) m.emissive.copy(now); }
    for (const [l, base] of lights) { l.intensity = base * level * p.size * p.size; if (rainbow) l.color.copy(now); }
    for (const h of halos) { h.material.uniforms.opacity.value = .3 * level; if (rainbow) h.material.uniforms.color.value.copy(now); }
  };
  shine(0);
  return { object: built.object, animate(time, settings) { built.animate(time, settings); shine(time); }, dispose: built.dispose };
}
