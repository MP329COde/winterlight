// Décors lumineux (élément « lightdecor ») : ampoules instanciées le long de fils. Origine au sol.
import * as THREE from 'three';
import { bump, disposeTree, flameGeometry, glowMaterial, instances, material, mesh, paintTexture, smooth, srgb } from './props-kit.js';
import { drift, freshSnow, pine } from './outdoor-kit.js';
import { createParticles, flickerLevel, fxUpdater, scatterPoints, twinkle } from './motion-fx.js';

export const LIGHT_PALETTES = {
  warm: ['#ffc27b'], cold: ['#cfe0ff'], gold: ['#ffb43c'], multicolor: ['#ff3a2a', '#2aff55', '#3a6cff', '#ffa31a', '#ff3ad0'],
  candy: ['#ff3b30', '#ffffff'], ice: ['#f4fbff', '#7fc4ff']
};

const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const ring = (r, cx, cy, n = 32) => Array.from({ length: n + 1 }, (_, i) => V(cx + Math.cos(i / n * Math.PI * 2) * r, cy + Math.sin(i / n * Math.PI * 2) * r));

function helpers(group, colors) {
  // Ampoules aux points donnés, réparties sur les couleurs de la palette (un matériau par couleur).
  const dots = (points, radius = .016, intensity = 3.2) => colors.forEach((hex, c) => {
    const own = points.filter((_, i) => i % colors.length === c);
    if (own.length) instances(group, new THREE.SphereGeometry(radius, 8, 6), glowMaterial(hex, intensity), own.length, (i, o) => o.position.copy(own[i])).castShadow = false;
  });
  const metal = material('#c8ccd2', { metalness: .85, roughness: .3 });
  // Fils lumineux : ampoules espacées le long de chaque polyligne, armature visible.
  const wires = (lines, spacing = .06, radius = .015, frame = true) => {
    const points = [];
    for (const line of lines) {
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1], b = line[i], length = a.distanceTo(b);
        for (let s = 0; s < Math.max(1, Math.round(length / spacing)); s++) points.push(a.clone().lerp(b, s / Math.max(1, Math.round(length / spacing))));
        if (frame) {
          const part = mesh(group, new THREE.CylinderGeometry(.004, .004, length, 4), metal);
          part.position.copy(a).lerp(b, .5); part.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); part.castShadow = false;
        }
      }
    }
    dots(points, radius);
  };
  return { dots, wires, metal };
}

export const LIGHT_ITEMS = {
  conetree: ['Sapin lumineux en spirale', ({ wires, dots }) => {
    wires([Array.from({ length: 400 }, (_, i) => { const t = i / 399, a = t * Math.PI * 18, r = .55 * (1 - t) + .02; return V(Math.cos(a) * r, .05 + t * 1.8, Math.sin(a) * r); })], .045, .014);
    dots([V(0, 1.92)], .06, 4);
  }],
  polytree: ['Sapin géométrique', ({ wires }) => {
    const lines = [];
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; lines.push([V(Math.cos(a) * .6, 0, Math.sin(a) * .6), V(0, 1.8)]); }
    for (const [y, r] of [[.1, .57], [.55, .42], [1, .27], [1.4, .13]]) lines.push(ring(r, 0, 0, 8).map(p => V(p.x, y, p.y)));
    wires(lines, .07);
  }],
  bush: ['Buisson illuminé', ({ group, dots }) => {
    // Buisson de sapin : cœur sombre, rameaux posés sur toute la surface en arceaux, neige au sommet.
    mesh(group, new THREE.SphereGeometry(.31, 32, 24), material('#0c1810', { roughness: 1 }), 0, .34).scale.set(1, .85, 1);
    for (let k = 0; k < 9; k++) {
      const a = k / 9 * Math.PI, arc = new THREE.CatmullRomCurve3(Array.from({ length: 13 }, (_, i) => { const t = (i / 12 - .5) * Math.PI * 1.25; return V(Math.sin(t) * Math.cos(a) * .35, .34 + Math.cos(t) * .3, Math.sin(t) * Math.sin(a) * .35); }));
      pine(group, arc, .13, { density: 9, snow: .22, seed: k + 1 });
    }
    dots(Array.from({ length: 220 }, (_, i) => { const y = 1 - 2 * (i + .5) / 220, r = Math.sqrt(1 - y * y), a = i * 2.39996; return V(Math.cos(a) * r * .46, .36 + Math.max(-.4, y) * .37, Math.sin(a) * r * .46); }), .013);
  }],
  curtain: ['Rideau lumineux', ({ wires }) => {
    const lines = [[V(-1.2, 2.2), V(1.2, 2.2)]];
    for (let i = 0; i <= 16; i++) lines.push([V(-1.2 + i * .15, 2.2), V(-1.2 + i * .15, .5 + .35 * bump(i, 3))]);
    wires(lines, .09, .012, false);
  }],
  iciclelights: ['Stalactites lumineuses', ({ wires }) => {
    const lines = [[V(-1.5, 2.2), V(1.5, 2.2)]];
    for (let i = 0; i <= 34; i++) lines.push([V(-1.5 + i * 3 / 34, 2.2), V(-1.5 + i * 3 / 34, 2.1 - .5 * bump(i, 7) ** 2)]);
    wires(lines, .05, .011, false);
  }],
  wiredeer: ['Renne lumineux', ({ wires }) => {
    const side = z => [[V(-.45, .65, z), V(.25, .7, z), V(.45, 1.1, z), V(.68, 1.05, z), V(.6, 1.18, z), V(.45, 1.22, z), V(.2, .9, z), V(-.4, .92, z), V(-.45, .65, z)],
      [V(-.45, .65, z), V(-.52, 0, z)], [V(-.25, .66, z), V(-.22, 0, z)], [V(.1, .68, z), V(.08, 0, z)], [V(.25, .7, z), V(.33, 0, z)],
      [V(.45, 1.22, z), V(.36, 1.5, z), V(.45, 1.66, z)], [V(.36, 1.5, z), V(.22, 1.58, z)]];
    wires([...side(.12), ...side(-.12), [V(-.4, .92, .12), V(-.4, .92, -.12)], [V(.2, .9, .12), V(.2, .9, -.12)]], .055, .012);
  }],
  snowflake: ['Flocon lumineux', ({ wires }) => {
    const lines = [];
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, at = (r, off = 0) => V(Math.cos(a + off) * r, .95 + Math.sin(a + off) * r);
      lines.push([at(0), at(.8)], [at(.4), at(.62, .28)], [at(.4), at(.62, -.28)], [at(.62), at(.76, .15)], [at(.62), at(.76, -.15)]);
    }
    wires(lines, .05);
  }],
  wireangel: ['Ange lumineux', ({ wires }) => {
    wires([[V(-.45, 0), V(0, 1.15), V(.45, 0), V(-.45, 0)], ring(.17, 0, 1.33), ring(.14, 0, 1.62, 20).map(p => V(p.x, 1.6 + (p.y - 1.62) * .25, p.x * 0 + (p.y - 1.62))),
      [V(-.1, 1), V(-.75, 1.5), V(-.7, .9), V(-.2, .65)], [V(.1, 1), V(.75, 1.5), V(.7, .9), V(.2, .65)], [V(-.12, .9, .05), V(.4, 1.15, .1), V(.62, 1.28, .1)]], .055);
  }],
  comet: ['Étoile filante', ({ wires }) => {
    const star = Array.from({ length: 11 }, (_, i) => { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .14 : .34; return V(.75 + Math.cos(a) * r, 1.6 + Math.sin(a) * r); });
    wires([star, ...[-.14, 0, .14].map((o, k) => Array.from({ length: 12 }, (_, i) => { const t = i / 11; return V(.5 - t * 1.6, 1.55 + o * (1 + t * 2) - t * t * (.5 + k * .1)); }))], .055);
  }],
  globes: ['Boules lumineuses', ({ group, colors, dots }) => {
    // Sphères de fil garnies de micro-ampoules : on voit à travers, comme les vraies.
    const wire = material('#9aa0a8', { metalness: .8, roughness: .35 }), points = [];
    [[0, .34, 0, .34], [.55, .22, .15, .22], [-.5, .18, .25, .18], [.22, .12, .45, .12]].forEach(([x, y, z, r]) => {
      for (let k = 0; k < 4; k++) mesh(group, new THREE.TorusGeometry(r, .003, 4, 40), wire, x, y, z).rotation.y = k * Math.PI / 4;
      group.add(createParticles('halo', [V(x, y, z)], { color: colors[0], size: r * 3.2, opacity: .12 }));
      const count = Math.round(r * r * 2600);
      for (let i = 0; i < count; i++) {
        const c = 1 - 2 * (i + .5) / count, s = Math.sqrt(1 - c * c), a = i * 2.39996;
        points.push(V(x + Math.cos(a) * s * r, y + c * r, z + Math.sin(a) * s * r));
      }
    });
    dots(points, .011, 4);
  }],
  paperlanterns: ['Lanternes en papier', ({ group, colors, wires }) => {
    wires([Array.from({ length: 9 }, (_, i) => V(-1.4 + i * .35, 2.05 - .22 * Math.sin(i / 8 * Math.PI)))], 9, .001);
    // Papier fibreux, 14 nervures horizontales (rayon modulé), émission chaude au centre bas, cerclages plus sombres.
    const fibre = paintTexture(128, 128, (u, v) => { const f = .9 + .1 * bump(Math.floor(u * 128), Math.floor(v * 128)); return [246 * f, 232 * f, 205 * f, 255]; });
    const cap = material('#2a1c14', { roughness: .6 }), fringe = material('#f0e6cc', { roughness: .9 });
    for (let i = 0; i < 6; i++) {
      const x = -1.15 + i * .46, y = 1.78 - .2 * Math.sin((x + 1.4) / 2.8 * Math.PI), tint = srgb(colors[i % colors.length]);
      const glow = paintTexture(128, 128, (u, v) => {
        const k = Math.min(1, Math.max(0, 1.1 - Math.hypot(u - .5, (v - .4) * 1.2) * 1.6)) * (.25 + .75 * Math.pow(Math.abs(Math.sin(v * Math.PI * 14)), .3));
        return [255 * k * (.55 + .45 * tint.r), 255 * k * (.4 + .4 * tint.g), 255 * k * (.15 + .35 * tint.b), 255];
      });
      const ball = new THREE.SphereGeometry(.14, 48, 24), p = ball.attributes.position;
      for (let v = 0; v < p.count; v++) {
        const phi = Math.acos(Math.max(-1, Math.min(1, p.getY(v) / .14))), k = 1 + .03 * Math.abs(Math.sin(phi * 7));
        p.setXYZ(v, p.getX(v) * k, p.getY(v) * k, p.getZ(v) * k);
      }
      ball.computeVertexNormals();
      const lamp = new THREE.MeshStandardMaterial({ map: fibre, emissiveMap: glow, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 1.1, roughness: .9, side: THREE.DoubleSide, userData: { bulb: true } });
      mesh(group, ball, lamp, x, y).scale.set(1, .85, 1);
      for (const dy of [-.12, .12]) mesh(group, new THREE.CylinderGeometry(.05, .05, .025, 16), cap, x, y + dy);
      mesh(group, new THREE.TorusGeometry(.05, .005, 8, 24).rotateX(Math.PI / 2), cap, x, y + .13);
      mesh(group, new THREE.SphereGeometry(.03, 12, 8), fringe, x, y - .16);
      instances(group, new THREE.ConeGeometry(.0035, .05, 4).translate(0, -.025, 0), fringe, 16, (j, o) => {
        const a = j / 16 * Math.PI * 2; o.position.set(x + Math.cos(a) * .018, y - .17, Math.sin(a) * .018);
      });
    }
  }],
  luminaries: ['Sacs lumineux', ({ group, colors }) => {
    // Sacs en kraft ouverts : section carrée, plis verticaux, bord ondulé ; sable et bougie au fond.
    const kraft = paintTexture(128, 128, (u, v) => { const f = .86 + .12 * bump(Math.floor(u * 128), Math.floor(v * 64)) + .04 * Math.sin(u * 90 + v * 7);
      return [196 * f, 158 * f, 108 * f, 255]; });
    const sand = material('#d9c49a', { roughness: 1 }), wax = material('#f4ead8', { roughness: .5 });
    for (let i = 0; i < 6; i++) {
      const x = -1.25 + i * .5, tint = srgb(colors[i % colors.length]);
      // Émission : très chaude près de la flamme (bas), sombre vers le haut ; étoile percée laissant passer la lumière.
      const glow = paintTexture(64, 128, (u, v) => {
        const heat = smooth(1, 0, v) ** 2, star = Math.hypot(u - .5, (v - .72) * .8) < .09 ? .7 : 0, k = Math.min(1, .08 + 1.1 * heat + star);
        return [255 * k * (.6 + .4 * tint.r), 255 * k * (.35 + .4 * tint.g), 255 * k * (.12 + .3 * tint.b), 255];
      });
      const body = new THREE.CylinderGeometry(.12, .1, .26, 4, 10, true).rotateY(Math.PI / 4), p = body.attributes.position;
      for (let v = 0; v < p.count; v++) {
        const a = Math.atan2(p.getZ(v), p.getX(v)), k = 1 + .025 * Math.abs(Math.sin(a * 12));
        p.setX(v, p.getX(v) * k); p.setZ(v, p.getZ(v) * k);
        if (p.getY(v) > .12) p.setY(v, p.getY(v) + .014 * Math.abs(Math.sin(a * 8)));
      }
      body.computeVertexNormals();
      mesh(group, body, new THREE.MeshStandardMaterial({ map: kraft, emissiveMap: glow, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 1.2, side: THREE.DoubleSide, roughness: .92 }), x, .13);
      mesh(group, new THREE.CylinderGeometry(.095, .095, .02, 16), sand, x, .01);
      mesh(group, new THREE.CylinderGeometry(.03, .03, .03, 12), wax, x, .035);
      mesh(group, flameGeometry(.022, .05), glowMaterial('#ffb04a', 4), x, .05);
    }
  }],
  stakes: ['Balises d’allée', ({ group, colors, metal }) => {
    // Lanternes de jardin : piquet en fer, verre cannelé translucide, chapeau à deux étages, ampoule intérieure.
    const glass = new THREE.CylinderGeometry(.065, .05, .14, 24, 1, true), g = glass.attributes.position;
    for (let v = 0; v < g.count; v++) {
      const a = Math.atan2(g.getZ(v), g.getX(v)), k = 1 + .04 * Math.abs(Math.sin(a * 12));
      g.setX(v, g.getX(v) * k); g.setZ(v, g.getZ(v) * k);
    }
    glass.computeVertexNormals();
    for (let i = 0; i < 6; i++) {
      const x = -1.25 + i * .5, color = colors[i % colors.length];
      mesh(group, new THREE.CylinderGeometry(.008, .011, .38, 8), metal, x, .19);
      mesh(group, new THREE.CylinderGeometry(.06, .07, .02, 16), metal, x, .25);
      mesh(group, glass, new THREE.MeshStandardMaterial({ color: srgb(color), transparent: true, opacity: .55, roughness: .15, emissive: srgb(color), emissiveIntensity: 1.2, side: THREE.DoubleSide, depthWrite: false, userData: { bulb: true } }), x, .33);
      mesh(group, new THREE.SphereGeometry(.03, 12, 10), glowMaterial('#ffb04a', 3), x, .33);
      mesh(group, new THREE.ConeGeometry(.095, .05, 16), metal, x, .425);
      mesh(group, new THREE.ConeGeometry(.04, .05, 12), metal, x, .475);
      mesh(group, new THREE.SphereGeometry(.012, 8, 6), metal, x, .5);
    }
  }],
  candles: ['Bougies géantes', ({ group, colors }) => {
    // Cire : profil tourné avec bourrelets de coulure et creux au sommet ; dégradé d'émission près de la flamme.
    const glow = paintTexture(8, 128, (u, v) => { const k = .03 + .5 * smooth(.6, 1, v); return [255 * k, 150 * k, 60 * k, 255]; });
    [[-.3, .9], [0, 1.25], [.3, .72]].forEach(([x, h], i) => {
      const r = .11, profile = [[0, 0], [r * .96, 0], [r, .012], [r * 1.03, h * .25], [r, h * .5], [r * 1.05, h * .7], [r * 1.02, h * .9], [r * .98, h - .01], [r * .8, h], [r * .5, h - .012], [0, h - .03]];
      const body = new THREE.LatheGeometry(profile.map(([px, py]) => new THREE.Vector2(px, py)), 32);
      mesh(group, body, new THREE.MeshStandardMaterial({ color: srgb(i === 1 ? '#a5141f' : '#f1e7d0'), roughness: .45, emissive: srgb('#ff8a2a'), emissiveIntensity: .7, emissiveMap: glow }), x, 0);
      mesh(group, new THREE.TorusGeometry(.1, .018, 8, 28).rotateX(Math.PI / 2), material('#d8b25a', { metalness: .9, roughness: .25 }), x, h * .18);
      mesh(group, new THREE.CylinderGeometry(.004, .004, .04, 6), material('#2a1c10', { roughness: .9 }), x, h + .02);
      instances(group, new THREE.SphereGeometry(.012, 8, 6).scale(1, 3, 1), material(i === 1 ? '#a5141f' : '#f1e7d0', { roughness: .45 }), 9, (j, o) => {
        const a = j / 9 * Math.PI * 2 + i; o.position.set(x + Math.cos(a) * r * .99, h - .05 - .06 * bump(j, i), Math.sin(a) * r * .99);
      });
      mesh(group, flameGeometry(.045, .07), glowMaterial(colors[i % colors.length], 4), x, h + .04);
    });
  }],
  fireflies: ['Nuée de lucioles', ({ dots }) => {
    dots(Array.from({ length: 90 }, (_, i) => V((bump(i, 1) - .5) * 2.6, .2 + bump(i, 2) * 1.8, (bump(i, 3) - .5) * 1.6)), .012, 4);
  }],
  moon: ['Croissant de lune', ({ wires }) => {
    const arc = (r, cx, from, to) => Array.from({ length: 33 }, (_, i) => { const a = from + (to - from) * i / 32; return V(cx + Math.cos(a) * r, 1 + Math.sin(a) * r); });
    wires([arc(.7, 0, Math.PI * .35, Math.PI * 1.65), arc(.57, .28, Math.PI * .42, Math.PI * 1.58)], .05);
  }],
  lightgifts: ['Paquets lumineux', ({ group, wires }) => {
    for (const [x, size] of [[-.55, .55], [.15, .4], [.65, .28]]) {
      const lines = [], h = size / 2;
      for (const z of [-h, h]) lines.push([V(x - h, 0, z), V(x + h, 0, z), V(x + h, size, z), V(x - h, size, z), V(x - h, 0, z)]);
      for (const dx of [-h, h]) for (const y of [0, size]) lines.push([V(x + dx, y, -h), V(x + dx, y, h)]);
      lines.push([V(x, 0, h), V(x, size, h), V(x, size, -h)], ring(size * .16, x - size * .16, size * 1.14, 12), ring(size * .16, x + size * .16, size * 1.14, 12));
      wires(lines, .06, .012);
    }
  }]
};

export function buildLightDecor(spec, context = {}) {
  const p = spec.params, group = new THREE.Group();
  const colors = LIGHT_PALETTES[p.colors] ?? LIGHT_PALETTES.warm;
  (LIGHT_ITEMS[p.item] ?? LIGHT_ITEMS.conetree)[1]({ group, colors, context, ...helpers(group, colors) });
  if (p.snow) { const snow = freshSnow(context); drift(group, snow, .62, .3, .05, -.2, 0, 4); drift(group, snow, .4, .25, .035, .45, .05, 9); }
  group.scale.setScalar(p.size);
  const motion = animateLights(p.item, group, colors);
  return { object: group, animate: motion, dispose: () => disposeTree(group) };
}

// Ampoules qui clignotent selon le réglage des guirlandes, flammes, lucioles et reflets.
function animateLights(item, group, colors) {
  // Ampoules isolées (bougies, balises, lanternes, sacs) : un halo chacune.
  const singles = group.children.filter(child => child.isMesh && !child.isInstancedMesh && child.material.userData.bulb);
  if (singles.length) group.add(createParticles('halo', singles.map(child => child.position.clone()),
    { color: colors[0], size: .42, opacity: .22 }));
  group.add(createParticles('glint', scatterPoints(14, rand => [(rand(1) - .5) * 1.1, .07, (rand(2) - .5) * .5], 17),
    { color: 0xdfeaff, boost: 1.6, size: .035 }));
  const flies = item === 'fireflies' ? group.children.filter(child => child.isInstancedMesh && child.material.userData.bulb) : [];
  const rest = flies.map(mesh => mesh.instanceMatrix.array.slice());
  const lamps = twinkle(group), particles = fxUpdater(group);
  return (time, settings) => {
    lamps(time, settings); particles(time);
    // Lucioles : chacune erre autour de sa place.
    flies.forEach((mesh, set) => {
      const at = mesh.instanceMatrix.array, from = rest[set];
      for (let i = 0; i < mesh.count; i++) {
        const k = i * 16, seed = i * 2.399 + set;
        at[k + 12] = from[k + 12] + .16 * Math.sin(time * (.4 + (i % 7) * .07) + seed);
        at[k + 13] = from[k + 13] + .11 * Math.sin(time * (.6 + (i % 5) * .09) + seed * 3);
        at[k + 14] = from[k + 14] + .16 * Math.cos(time * (.35 + (i % 6) * .08) + seed * 5);
      }
      mesh.instanceMatrix.needsUpdate = true;
    });
    singles.forEach((child, i) => {
      const level = flickerLevel(time, i * 2.3);
      if (item === 'candles' || item === 'luminaries') child.scale.y = (item === 'candles' ? 1.9 : 1.8) * level;
    });
  };
}
