// Jardin d'hiver, fin : jeux, outils et objets animés par le vent.
import * as THREE from 'three';
import { bump, fabric, instances, material, mesh } from './props-kit.js';
import { bow, drift, sagCurve, signTexture, snowCap, V, wreathCurve } from './outdoor-kit.js';

export const GARDEN_LAST = {
  swing(k, c) {
    for (const s of [-1, 1]) for (const z of [-.45, .45]) k.rod(c.wood, [s * .95, 0, z], [s * .85, 1.95, 0], .045);
    k.rod(c.wood, [-1.05, 1.95, 0], [1.05, 1.95, 0], .05);
    const seat = new THREE.Group(); seat.position.y = 1.92; k.group.add(seat);
    for (let i = 0; i < 4; i++) { k.box(c.wood, 1.2, .025, .1, 0, -1.42, -.16 + i * .11, {}, seat); k.box(c.wood, 1.2, .09, .022, 0, -1.3 + i * .12, -.22 - i * .02, {}, seat); }
    for (const s of [-1, 1]) for (const z of [-.18, .18]) k.rod({ mat: c.iron, name: 'timber' }, [s * .56, -1.42, z], [s * .56, 0, 0], .007, {}, seat);
    const plaid = mesh(seat, new THREE.BoxGeometry(.42, .02, .42), fabric(c.hex, 'knit', [5, 5]), -.3, -1.395, 0); plaid.rotation.y = .06;
    k.motions.push((time, s) => { seat.rotation.x = .05 * Math.sin(time * 1.9) + (s?.wind ?? 0) * .04 * Math.sin(time * 1.9 + .6); });
    k.garland(sagCurve(V(-.95, 2, .06), V(.95, 2, .06), .1), { radius: .08, colors: c.bulbs, snow: c.snowy });
  },
  cocoacart(k, c) {
    k.box(c.paint, 1.3, .6, .6, 0, .72, 0); k.box(c.wood, 1.42, .05, .72, 0, 1.045, 0);
    for (const x of [-.4, .4]) for (const z of [-.34, .34]) {
      mesh(k.group, new THREE.TorusGeometry(.27, .025, 10, 40), c.wood.mat, x, .3, z);
      for (let i = 0; i < 4; i++) { const a = i * .785, u = Math.cos(a) * .26, v = Math.sin(a) * .26; k.rod(c.wood, [x - u, .3 - v, z], [x + u, .3 + v, z], .011); }
    }
    for (const x of [-.62, .62]) for (const z of [-.28, .28]) k.rod(c.wood, [x, 1.05, z], [x, 2, z], .02);
    for (let i = 0; i < 10; i++) k.box({ mat: i % 2 ? c.cream : c.satin, name: 'timber' }, .151, .02, .92, (i - 4.5) * .15, 2.02, 0);
    if (c.snow) snowCap(k.group, c.snow, 1.46, .88, .09, 0, 2.03, 0, 3);
    k.lathe(c.metal, [[0, 1.07], [.15, 1.07], [.16, 1.12], [.15, 1.4], [.09, 1.47], [.02, 1.49], [0, 1.52]], -.38); k.rod({ mat: c.metal, name: 'timber' }, [-.38, 1.14, .14], [-.38, 1.13, .21], .012);
    for (let i = 0; i < 5; i++) k.lathe(c.glaze, [[0, 1.07], [.035, 1.07], [.042, 1.16], [.037, 1.16], [.032, 1.08], [0, 1.08]], .02 + (i % 3) * .13, 0, i > 2 ? .02 : .17);
    mesh(k.group, new THREE.PlaneGeometry(.95, .28), new THREE.MeshStandardMaterial({ map: signTexture('CHOCOLAT CHAUD', { aspect: 3.4 }), roughness: .7 }), 0, .74, .303);
    k.bulbs(sagCurve(V(-.7, 1.98, .47), V(.7, 1.98, .47), .1), { colors: c.bulbs, radius: .014, spacing: .12 });
  },
  gnome(k, c) {
    const felt = fabric(c.hex, 'knit', [5, 5]), beard = material('#f1ede4', { roughness: 1 });
    k.lathe(fabric('#5c6167', 'knit', [5, 5]), [[0, 0], [.2, 0], [.23, .06], [.21, .25], [.14, .42], [0, .44]]);
    k.lathe(felt, [[.215, .35], [.2, .39], [.15, .5], [.1, .68], [.05, .86], [.012, 1], [0, 1.01]]);
    // Barbe d'un seul tenant, bombée et peignée en mèches, qui s'affine vers la pointe ; moustache par-dessus.
    const wool = new THREE.PlaneGeometry(2, 1, 96, 36), at = wool.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const u = at.getX(i), v = .5 - at.getY(i), half = 1.02 * Math.pow(1 - v, .55) + .03, lock = u * 15 + Math.sin(v * 5 + u * 4) * .9;
      const comb = Math.abs(Math.sin(lock)) * .011 + Math.sin(lock * 2.7 + v * 9) * .003, a = u * half;
      const r = .2 + (1 - u * u) * (.05 + .035 * Math.sin(Math.min(1, v * 1.25) * Math.PI)) + comb * (1 - u * u * .6);
      at.setXYZ(i, Math.sin(a) * r, .42 - v * (.35 + .02 * Math.sin(lock * 1.3) * v), Math.cos(a) * r);
    }
    wool.computeVertexNormals(); beard.side = THREE.DoubleSide; mesh(k.group, wool, beard).name = 'gnome-beard';
    for (const s of [-1, 1]) { const lip = mesh(k.group, new THREE.SphereGeometry(1, 24, 14), beard, s * .055, .355, .258); lip.scale.set(.065, .026, .026); lip.rotation.z = s * -.38; }
    k.ball(material('#dda482', { roughness: .6 }), .045, 0, .392, .262); k.ball(c.cream, .045, 0, 1.02);
    for (const s of [-1, 1]) { k.ball(felt, .05, s * .21, .2, .1); mesh(k.group, new THREE.SphereGeometry(.07, 20, 14), material('#33251b'), s * .09, .035, .19).scale.set(1, .6, 1.4); }
  },
  pinwheel(k, c) {
    k.rod(c.wood, [0, 0, 0], [0, 1.25, 0], .016); const wheel = new THREE.Group(); wheel.position.set(0, 1.25, .04); k.group.add(wheel);
    for (let i = 0; i < 8; i++) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, .3, .02, 0, .2, .17, .07, 0, 0, 0, .2, .17, .07, .04, .06, .05], 3)); g.computeVertexNormals();
      const m = (i % 2 ? c.cream : c.satin).clone(); m.side = THREE.DoubleSide; mesh(wheel, g, m).rotation.z = i * .785;
    }
    k.ball(c.metal, .026, 0, 0, .05, wheel); bow(k.group, c.accent, .08, 0, .95, .02);
    // L'angle suit une vitesse constante, le vent ajoute une avance bornée : aucune saute.
    k.motions.push((time, s) => { wheel.rotation.z = -time * 1.3 - (s?.wind ?? 0) * 2.2; });
  },
  windchime(k, c) {
    const iron = { mat: c.iron, name: 'timber' }; k.rod(iron, [0, 0, 0], [0, 1.5, 0], .014); mesh(k.group, new THREE.TorusGeometry(.14, .012, 10, 28, Math.PI), c.iron, .14, 1.5, 0);
    const hang = new THREE.Group(); hang.position.set(.28, 1.5, 0); k.group.add(hang); k.rod(iron, [0, 0, 0], [0, -.14, 0], .003, {}, hang); mesh(hang, new THREE.CylinderGeometry(.09, .09, .016, 36), c.wood.mat, 0, -.14, 0);
    const tubes = Array.from({ length: 6 }, (_, i) => { const a = i * 1.047, g = new THREE.Group(); g.position.set(Math.cos(a) * .07, -.145, Math.sin(a) * .07); hang.add(g); const l = .3 + i * .045; mesh(g, new THREE.CylinderGeometry(.01, .01, l, 16), c.metal, 0, -.05 - l / 2, 0); k.rod(iron, [0, 0, 0], [0, -.05, 0], .0015, {}, g); return g; });
    const star = mesh(hang, new THREE.OctahedronGeometry(.045), c.satin, 0, -.72, 0); star.scale.z = .3; k.rod(iron, [0, -.14, 0], [0, -.68, 0], .0015, {}, hang);
    k.motions.push((time, s) => { const w = .25 + Math.abs(s?.wind ?? 0); hang.rotation.z = .05 * w * Math.sin(time * 1.7); tubes.forEach((g, i) => { g.rotation.z = .11 * w * Math.sin(time * (2.3 + i * .17) + i); g.rotation.x = .08 * w * Math.sin(time * (1.9 + i * .13) + i * 2); }); });
  },
  pump(k, c) {
    const iron = { mat: c.iron, name: 'timber' }; k.lathe(c.iron, [[0, 0], [.14, 0], [.14, .03], [.07, .06], [.06, .75], [.085, .78], [.085, .95], [.05, 1], [.015, 1.12], [0, 1.13]]);
    mesh(k.group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, .8, .05), V(0, .82, .2), V(0, .78, .29), V(0, .7, .31)]), 28, .032, 14), c.iron);
    k.rod(iron, [0, .97, -.05], [0, 1.08, -.18], .012); mesh(k.group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 1.08, -.05), V(0, 1.1, -.2), V(0, .85, -.38), V(0, .55, -.42)]), 28, .013, 10), c.iron);
    k.lathe(c.wood.mat, [[0, .02], [.17, .02], [.21, .27], [.19, .27], [.16, .06], [0, .06]], 0, 0, .33); mesh(k.group, new THREE.CylinderGeometry(.186, .186, .01, 40), c.ice, 0, .235, .33);
    for (let i = 0; i < 3; i++) mesh(k.group, new THREE.ConeGeometry(.01, .1 + i * .05, 8), c.ice, (i - 1) * .018, .65 - i * .025, .31).rotation.x = Math.PI;
    if (c.snow) { drift(k.group, c.snow, .45, .4, .1, -.05, -.1, 3); drift(k.group, c.snow, .06, .06, .05, 0, 0, 2).position.y = 1.1; } bow(k.group, c.satin, .13, 0, .9, .09);
  },
  wagonwheel(k, c) {
    const g = new THREE.Group(); g.position.set(0, .56, 0); g.rotation.x = -.16; k.group.add(g);
    mesh(g, new THREE.TorusGeometry(.5, .045, 14, 72), c.wood.mat); mesh(g, new THREE.TorusGeometry(.545, .012, 8, 72), c.iron); mesh(g, new THREE.CylinderGeometry(.09, .09, .16, 32).rotateX(Math.PI / 2), c.wood.mat);
    for (let i = 0; i < 12; i++) { const a = i * .5236; k.rod(c.wood, [Math.cos(a) * .07, Math.sin(a) * .07, 0], [Math.cos(a) * .48, Math.sin(a) * .48, 0], .02, {}, g); }
    k.garland(wreathCurve(.4, 0, .58, .09), { radius: .08, colors: c.bulbs, snow: c.snowy }); bow(k.group, c.satin, .2, 0, .98, .1);
    if (c.snow) drift(k.group, c.snow, .7, .3, .13, 0, .02, 6);
  },
  telescope(k, c) {
    for (let i = 0; i < 3; i++) { const a = i * 2.094 + .5; k.rod(c.wood, [Math.cos(a) * .4, 0, Math.sin(a) * .4], [0, 1.05, 0], .02); } k.lathe(c.metal, [[0, 1], [.05, 1], [.05, 1.1], [0, 1.12]]);
    const g = new THREE.Group(); g.position.y = 1.16; g.rotation.set(-.6, .5, 0); k.group.add(g);
    for (const [r, z, l, m] of [[.062, .22, .5, c.metal], [.05, -.16, .3, c.wood.mat], [.036, -.38, .2, c.metal], [.07, .47, .05, c.metal]]) mesh(g, new THREE.CylinderGeometry(r, r, l, 36).rotateX(Math.PI / 2), m, 0, 0, z);
    mesh(g, new THREE.CylinderGeometry(.056, .056, .004, 32).rotateX(Math.PI / 2), material('#16283d', { roughness: .08, metalness: .3 }), 0, 0, .497);
  },
  skirack(k, c) {
    for (const x of [-.7, .7]) { k.box(c.wood, .07, 1.05, .07, x, .525, 0); k.box(c.wood, .07, .06, .6, x, .03, 0); } for (const z of [-.06, .06]) k.box(c.wood, 1.5, .07, .03, 0, .95, z);
    [c.hex, '#e8e2d2', '#2f5d7c', '#c9932e'].forEach((hex, i) => { for (const s of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3([V(0, .02, 0), V(0, .9, 0), V(0, 1.6, 0), V(0, 1.74, .03), V(0, 1.82, .1)]), ski = new THREE.TubeGeometry(curve, 50, .04, 10); ski.scale(1, 1, 1);
      const m = mesh(k.group, ski, material(hex, { roughness: .35 }), (i - 1.5) * .34 + s * .05, 0, s * .012); m.scale.z = .3; mesh(k.group, new THREE.BoxGeometry(.06, .16, .03), c.iron, (i - 1.5) * .34 + s * .05, .72, .02);
    } });
    if (c.snow) drift(k.group, c.snow, .95, .4, .13, 0, 0, 4);
  },
  fireworks(k, c) {
    // Three compact launch tubes and staggered, repeating bursts above the display.
    const tube = material(c.hex, { metalness: .55, roughness: .28 }), rim = material('#25262a', { metalness: .8, roughness: .3 });
    k.box(c.wood, 1.25, .12, .58, 0, .06, 0, { bevel: .025 });
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * .38, a = i * .12 - .12;
      const body = mesh(k.group, new THREE.CylinderGeometry(.13, .15, .55, 24), tube, x, .38, 0); body.rotation.z = a;
      const mouth = mesh(k.group, new THREE.TorusGeometry(.125, .018, 8, 24), rim, x, .65, 0); mouth.rotation.x = Math.PI / 2; mouth.rotation.z = a;
      k.box(c.wood, .28, .04, .3, x, .14, 0, { bevel: .012 });
    }
    const bursts = [
      { center: [-.72, 2.8, 0], color: c.hex, seed: 1 },
      { center: [0, 3.45, -.1], color: c.accent.color ?? '#d7aa4b', seed: 7 },
      { center: [.72, 2.95, .02], color: '#f5e8ce', seed: 13 }
    ].map(({ center: [x, y, z], color, seed }) => {
      const root = new THREE.Group(); root.position.set(x, y, z); k.group.add(root);
      const glow = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .9, blending: THREE.AdditiveBlending, depthWrite: false });
      const particles = [];
      for (let i = 0; i < 24; i++) {
        const a = i / 24 * Math.PI * 2 + seed * .11, lift = .72 + .28 * ((i * 7 + seed) % 9) / 8;
        const end = new THREE.Vector3(Math.cos(a) * lift, Math.sin(a) * lift, Math.sin(a * 2 + seed) * .15);
        const ray = mesh(root, new THREE.CylinderGeometry(.008, .015, 1, 6), glow);
        ray.position.copy(end).multiplyScalar(.5); ray.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().normalize()); ray.scale.y = end.length();
        const spark = mesh(root, new THREE.SphereGeometry(.027, 8, 6), glow); spark.position.copy(end);
        particles.push([ray, spark]);
      }
      return { root, glow, particles };
    });
    const trails = [0, 1, 2].map(i => {
      const glow = new THREE.MeshBasicMaterial({ color: [c.hex, '#d7aa4b', '#f5e8ce'][i], transparent: true, opacity: .85, blending: THREE.AdditiveBlending, depthWrite: false });
      return mesh(k.group, new THREE.CylinderGeometry(.012, .025, 1, 7), glow, (i - 1) * .38, 1.2, 0);
    });
    k.motions.push(time => {
      bursts.forEach(({ root, glow, particles }, i) => {
        const phase = ((time * .62 + i / 3) % 1 + 1) % 1;
        const active = phase > .32 && phase < .88, spread = Math.max(.02, (phase - .32) / .56);
        root.visible = active; root.scale.setScalar(spread); glow.opacity = Math.max(0, 1 - spread * .72);
        particles.forEach(([ray, spark]) => { ray.visible = phase < .72; spark.visible = phase > .52; });
      });
      trails.forEach((trail, i) => {
        const phase = ((time * .62 + i / 3) % 1 + 1) % 1;
        trail.visible = phase < .34; trail.scale.y = Math.max(.01, phase / .34 * 2.4); trail.position.y = .7 + trail.scale.y * .5;
      });
    });
  }
};
