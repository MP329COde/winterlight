// Détails d'architecture d'une maison sur mesure : tourelles, clochetons, horloges, colonnades, enseignes…
import * as THREE from 'three';
import { dyedMaterial, photoBox, photoMaterial, snowSlab } from '../pbr-assets.js';
import { glowMaterial, material, mesh, srgb } from '../props-kit.js';
import { signTexture } from '../outdoor-kit.js';
import { ROOF_FINISHES, faceWidth, topAt } from './plan.js';
import { roofHeightAt, roofMaterial, rod, slab, wallMaterial } from './build-kit.js';
import { faceGroup } from './build-walls.js';

const brass = () => material('#c9a24a', { metalness: .85, roughness: .3 });
const iron = () => material('#23272c', { metalness: .75, roughness: .45 });
// Lumière fixe (l'ampoule de glowMaterial scintille avec les guirlandes).
const light = (plan, hex, strength) => plan.lit ? new THREE.MeshStandardMaterial({ color: 0x0c0c0e, emissive: srgb(hex), emissiveIntensity: strength * plan.glow })
  : material('#1d2740', { roughness: .15, metalness: .4 });
const snowy = plan => plan.snow > .05;

// Uv d'une surface tournée ramenées à la taille de la photo.
function scaleUv(geometry, around, along, size = .8) {
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * around / size, uv.getY(i) * along / size);
  return geometry;
}

function cross(group, width, height, mat, x, y, z) {
  mesh(group, new THREE.BoxGeometry(width * .14, height, width * .14), mat, x, y + height / 2, z);
  mesh(group, new THREE.BoxGeometry(width * .75, width * .14, width * .14), mat, x, y + height * .68, z);
}

// Tourelle ronde engagée dans la façade, à toit conique.
function tower(context, plan, block, f, root, children, snow) {
  const group = faceGroup(root, block, f.face), r = f.width / 2, z = r * .3, h = f.height, peak = f.width * .95;
  const wall = wallMaterial(context, block.wall.finish, block.wall.color), roof = roofMaterial(context, block.roof.finish, block.roof.color);
  const stone = photoMaterial(context, 'ashlar'), trim = dyedMaterial(context, 'timber', plan.trim);
  mesh(group, scaleUv(new THREE.CylinderGeometry(r, r * 1.02, h, 28), r * 6.3, h), wall, f.x, h / 2, z);
  for (const [y, rr, t] of [[.12, 1.07, .24], [h - .08, 1.1, .16]]) mesh(group, new THREE.CylinderGeometry(r * rr, r * rr, t, 28), stone, f.x, y, z);
  mesh(group, scaleUv(new THREE.ConeGeometry(r * 1.3, peak, 28), r * 8, peak * 1.3), roof, f.x, h + peak / 2, z);
  if (snowy(plan)) mesh(group, new THREE.ConeGeometry(r * .7, peak * .54, 28), snow, f.x, h + peak * .75, z);
  mesh(group, new THREE.ConeGeometry(.04, .5, 8), brass(), f.x, h + peak + .2, z);
  // Une fenêtre en arc par niveau, sur la partie qui sort du mur.
  const levels = Math.max(1, Math.round(h / 2.6)), ww = Math.min(.55, r * .7), wh = Math.min(1.1, h / levels * .45);
  const pane = light(plan, '#ffc36b', .9);
  for (let i = 0; i < levels; i++) for (const a of r > .8 ? [-.55, .55] : [0]) {
    const window = new THREE.Group();
    window.position.set(f.x + Math.sin(a) * (r + .01), (i + .5) * h / levels, z + Math.cos(a) * (r + .01)); window.rotation.y = a; group.add(window);
    mesh(window, new THREE.BoxGeometry(ww, wh, .04), pane);
    mesh(window, new THREE.CylinderGeometry(ww / 2, ww / 2, .04, 16, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2), pane, 0, wh / 2, 0);
    mesh(window, new THREE.TorusGeometry(ww / 2 + .03, .035, 8, 16, Math.PI), trim, 0, wh / 2, .02);
    for (const s of [-1, 1]) mesh(window, new THREE.BoxGeometry(.06, wh, .08), trim, s * (ww / 2 + .02), 0, 0);
    mesh(window, new THREE.BoxGeometry(.03, wh, .05), trim, 0, 0, .02);
    mesh(window, new THREE.BoxGeometry(ww + .18, .08, .14), stone, 0, -wh / 2 - .03, .03);
  }
}

// Point du toit sous un détail « de toit », un peu enfoncé pour ne jamais flotter.
function onRoof(block, f, sink = .12) {
  const x = f.x * block.width / 2, z = f.z * block.depth / 2;
  return [x, roofHeightAt(block, x, z) - sink, z];
}

function belfry(context, plan, block, f, root, children, snow) {
  const [x, y, z] = onRoof(block, f, Math.min(.5, f.width * .35)), w = f.width, h = f.height;
  const trim = dyedMaterial(context, 'timber', plan.trim), wall = wallMaterial(context, block.wall.finish, block.wall.color);
  const roof = roofMaterial(context, block.roof.finish, block.roof.color);
  const base = h * .4, open = h * .6, peak = w * 1.25;
  mesh(root, new THREE.BoxGeometry(w, base, w), wall, x, y + base / 2, z);
  mesh(root, new THREE.BoxGeometry(w * 1.14, .09, w * 1.14), trim, x, y + base, z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(root, new THREE.BoxGeometry(w * .12, open, w * .12), trim, x + sx * w * .41, y + base + open / 2, z + sz * w * .41);
  const bell = new THREE.LatheGeometry([[0, .42], [.1, .4], [.17, .32], [.2, .12], [.26, .03], [.3, 0]].map(([r, v]) => new THREE.Vector2(r * w, v * w)), 20);
  mesh(root, bell, material('#c9a24a', { metalness: .85, roughness: .3, side: THREE.DoubleSide }), x, y + base + open - w * .55, z);
  mesh(root, new THREE.BoxGeometry(w * 1.2, .1, w * 1.2), trim, x, y + h, z);
  mesh(root, scaleUv(new THREE.ConeGeometry(w * .88, peak, 4, 1, false, Math.PI / 4), w * 4, peak), roof, x, y + h + peak / 2, z);
  if (snowy(plan)) mesh(root, new THREE.ConeGeometry(w * .46, peak * .52, 4, 1, false, Math.PI / 4), snow, x, y + h + peak * .77, z);
  cross(root, w * .4, w * .55, brass(), x, y + h + peak - .03, z);
}

function weathervane(context, plan, block, f, root) {
  const [x, y, z] = onRoof(block, f, .08), w = f.width, h = f.height, metal = iron(), gold = brass();
  mesh(root, new THREE.CylinderGeometry(.018, .025, h, 8), metal, x, y + h / 2, z);
  mesh(root, new THREE.SphereGeometry(w * .09, 16, 12), gold, x, y + h * .5, z);
  for (const turn of [0, Math.PI / 2]) mesh(root, new THREE.BoxGeometry(w * .8, .02, .02), metal, x, y + h * .66, z).rotation.y = turn;
  mesh(root, new THREE.BoxGeometry(w, .03, .03), gold, x, y + h * .84, z);
  mesh(root, new THREE.ConeGeometry(w * .08, w * .2, 4).rotateZ(-Math.PI / 2), gold, x + w * .56, y + h * .84, z);
  // Coq découpé.
  const bird = new THREE.Shape([[-.34, 0], [-.46, .34], [-.24, .24], [-.04, .16], [.14, .24], [.2, .42], [.28, .34], [.4, .32], [.3, .25], [.3, .1], [.14, -.04]]
    .map(([a, b]) => new THREE.Vector2(a * w, b * w)));
  mesh(root, new THREE.ExtrudeGeometry(bird, { depth: .02, bevelEnabled: false }), gold, x, y + h * .9, z - .01);
}

function roofCross(context, plan, block, f, root) {
  const [x, y, z] = onRoof(block, f, .08);
  mesh(root, new THREE.SphereGeometry(f.width * .14, 16, 12), brass(), x, y + f.width * .12, z);
  cross(root, f.width, f.height, brass(), x, y + f.width * .12, z);
}

// Cadran éclairé, douze repères et aiguilles sur dix heures dix.
function clock(context, plan, block, f, root) {
  const group = faceGroup(root, block, f.face), r = f.width / 2, y = f.y + r, dark = iron();
  mesh(group, new THREE.CylinderGeometry(r, r, .08, 40).rotateX(Math.PI / 2), light(plan, '#fff1cf', .75), f.x, y, .05);
  mesh(group, new THREE.TorusGeometry(r, r * .12, 10, 48), photoMaterial(context, 'ashlar'), f.x, y, .1);
  mesh(group, new THREE.TorusGeometry(r * .93, r * .025, 8, 48), brass(), f.x, y, .13);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, tick = mesh(group, new THREE.BoxGeometry(r * (i % 3 ? .03 : .06), r * .14, .02), dark, f.x + Math.sin(a) * r * .76, y + Math.cos(a) * r * .76, .1);
    tick.rotation.z = -a;
  }
  for (const [a, length, width] of [[-Math.PI / 3, .46, .08], [Math.PI / 3, .68, .05]]) {
    const hand = mesh(group, new THREE.BoxGeometry(r * width, r * length, .02), dark, f.x + Math.sin(a) * r * length / 2, y + Math.cos(a) * r * length / 2, .12);
    hand.rotation.z = -a;
  }
  mesh(group, new THREE.SphereGeometry(r * .07, 12, 10), brass(), f.x, y, .13);
}

// Rosace : quartiers de vitrail éclairés sous un remplage de pierre.
function rose(context, plan, block, f, root) {
  const group = faceGroup(root, block, f.face), r = f.width / 2, y = f.y + r, stone = photoMaterial(context, 'ashlar');
  const glass = ['#d9483b', '#2f6fd0', '#f0b23c', '#3a9a5e', '#8c4bc0', '#f0b23c'].map(hex => light(plan, hex, .9));
  for (let i = 0; i < 12; i++) mesh(group, new THREE.CircleGeometry(r, 6, i / 12 * Math.PI * 2, Math.PI / 6), glass[i % glass.length], f.x, y, .05);
  mesh(group, new THREE.CircleGeometry(r * .34, 24), light(plan, '#ffd98a', 1), f.x, y, .06);
  for (const [rr, t] of [[1, .11], [.36, .05]]) mesh(group, new THREE.TorusGeometry(r * rr, r * t, 10, 48), stone, f.x, y, .08);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    rod(group, [f.x + Math.cos(a) * r * .34, y + Math.sin(a) * r * .34, .08], [f.x + Math.cos(a) * r, y + Math.sin(a) * r, .08], r * .045, .05, stone);
    mesh(group, new THREE.TorusGeometry(r * .14, r * .028, 8, 20), stone, f.x + Math.cos(a + .26) * r * .74, y + Math.sin(a + .26) * r * .74, .08);
  }
}

function columns(context, plan, block, f, root, children, snow) {
  const group = faceGroup(root, block, f.face), stone = photoMaterial(context, 'ashlar');
  const h = f.height, w = f.width, out = f.depth, rise = w * .14, radius = Math.min(.24, h * .055);
  const count = Math.max(2, Math.round(w / 1.6) + 1) + (Math.round(w / 1.6) % 2 ? 0 : 1);
  for (let i = 0; i < count; i++) {
    const x = f.x - w / 2 + radius * 1.6 + i * (w - radius * 3.2) / (count - 1);
    mesh(group, scaleUv(new THREE.CylinderGeometry(radius * .82, radius, h - .24, 20), radius * 6, h), stone, x, h / 2, out);
    for (const y of [.06, h - .06]) mesh(group, photoBox('ashlar', radius * 2.6, .12, radius * 2.6), stone, x, y, out);
  }
  mesh(group, photoBox('ashlar', w + .1, .25, out + radius * 2), stone, f.x, h + .12, (out + radius) / 2);
  const top = h + .245, front = out + radius;
  slab(group, [[f.x - w / 2, top, front - .1], [f.x + w / 2, top, front - .1], [f.x, top + rise, front - .1]], .12, [stone, stone], 'ashlar');
  for (const s of [-1, 1]) {
    rod(group, [f.x + s * (w / 2 + .08), top, front - .02], [f.x, top + rise + .05, front - .02], .12, .09, stone);
    if (snowy(plan)) rod(group, [f.x + s * (w / 2 + .08), top + .09, front - .12], [f.x, top + rise + .14, front - .12], .3, .07 + plan.snow * .05, snow);
  }
}

function steps(context, plan, block, f, root, children, snow) {
  const group = faceGroup(root, block, f.face), stone = photoMaterial(context, 'ashlar');
  const count = Math.max(1, Math.round(f.height / .17)), rise = f.height / count;
  for (let i = 0; i < count; i++) {
    const depth = f.depth * (count - i) / count, width = f.width + (count - 1 - i) * .24;
    mesh(group, photoBox('ashlar', width, rise, depth), stone, f.x, (i + .5) * rise, depth / 2);
    if (snowy(plan)) for (const s of [-1, 1]) mesh(group, snowSlab(width * .16, depth * .8, .025, i + 3), snow, f.x + s * width * .4, (i + 1) * rise, depth * .5);
  }
}

// Store de toile rayé, à lambrequin festonné.
function awning(context, plan, block, f, root) {
  const group = faceGroup(root, block, f.face), count = Math.max(3, Math.round(f.width / .3) | 1), stripe = f.width / count;
  const cloth = [material(f.color, { roughness: .9, side: THREE.DoubleSide }), material('#f4efe2', { roughness: .9, side: THREE.DoubleSide })];
  const out = f.depth, drop = f.height, length = Math.hypot(out, drop), tilt = Math.atan2(drop, out);
  for (let i = 0; i < count; i++) {
    const x = f.x - f.width / 2 + (i + .5) * stripe, mat = cloth[i % 2];
    mesh(group, new THREE.BoxGeometry(stripe + .002, .025, length), mat, x, f.y - drop / 2, out / 2).rotation.x = tilt;
    mesh(group, new THREE.PlaneGeometry(stripe, .14), mat, x, f.y - drop - .07, out);
    mesh(group, new THREE.CircleGeometry(stripe / 2, 12, Math.PI, Math.PI), mat, x, f.y - drop - .14, out);
  }
  for (const s of [-1, 1]) rod(group, [f.x + s * f.width / 2, f.y - drop - .02, out], [f.x + s * f.width / 2, f.y - drop - .02, .03], .03, .03, iron());
}

function sign(context, plan, block, f, root) {
  const group = faceGroup(root, block, f.face), y = f.y + f.height / 2;
  mesh(group, new THREE.BoxGeometry(f.width + .12, f.height + .1, .08), dyedMaterial(context, 'timber', plan.trim), f.x, y, .1);
  const text = f.text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const map = signTexture(text || ' ', { ground: f.color, aspect: f.width / f.height });
  const face = new THREE.MeshStandardMaterial({ map, roughness: .6, ...(plan.lit ? { emissive: 0xffffff, emissiveMap: map, emissiveIntensity: .35 } : {}) });
  mesh(group, new THREE.PlaneGeometry(f.width, f.height), face, f.x, y, .145);
}

function lantern(context, plan, block, f, root) {
  const group = faceGroup(root, block, f.face), w = f.width, h = f.height, metal = iron(), z = w * .9;
  rod(group, [f.x, f.y + h * 1.15, .02], [f.x, f.y + h * 1.15, z], .03, .03, metal);
  mesh(group, new THREE.BoxGeometry(w * .62, h * .7, w * .62), light(plan, '#ffbc5e', 2.2), f.x, f.y + h * .4, z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) mesh(group, new THREE.BoxGeometry(.02, h * .72, .02), metal, f.x + sx * w * .32, f.y + h * .4, z + sz * w * .32);
  mesh(group, new THREE.BoxGeometry(w * .74, .03, w * .74), metal, f.x, f.y + h * .03, z);
  mesh(group, new THREE.ConeGeometry(w * .6, h * .28, 4, 1, false, Math.PI / 4), metal, f.x, f.y + h * .89, z);
}

function flowerbox(context, plan, block, f, root, children, snow) {
  const group = faceGroup(root, block, f.face), out = f.depth, wood = dyedMaterial(context, 'timber', f.color);
  mesh(group, photoBox('timber', f.width, f.height, out), wood, f.x, f.y + f.height / 2, out / 2 + .03);
  const greens = ['#1f4a2c', '#2d6038', '#3c7044'].map(hex => material(hex, { roughness: .9 })), berry = material('#c4222c', { roughness: .35 });
  const count = Math.max(5, Math.round(f.width * 11));
  for (let i = 0; i < count; i++) {
    const x = f.x - f.width / 2 + (i + .5) * f.width / count, size = .09 + .05 * Math.abs(Math.sin(i * 7.3));
    mesh(group, new THREE.IcosahedronGeometry(size, 0), greens[i % 3], x, f.y + f.height + size * .5, out / 2 + .03 + Math.sin(i * 4.1) * out * .2);
    if (i % 2) mesh(group, new THREE.SphereGeometry(.028, 8, 6), berry, x, f.y + f.height + size * 1.1, out * .9);
  }
  if (snowy(plan)) mesh(group, snowSlab(f.width * .9, out * .7, .03, 4), snow, f.x, f.y + f.height + .12, out / 2);
}

// Ailes de moulin : elles tournent, et restent hors de la fusion des murs (userData.moving).
function mill(context, plan, block, f, root, children) {
  const group = faceGroup(root, block, f.face), wood = dyedMaterial(context, 'timber', plan.trim), sail = material(f.color, { roughness: .85, side: THREE.DoubleSide });
  const r = f.width / 2, hub = .55;
  mesh(group, new THREE.CylinderGeometry(r * .07, r * .09, hub, 16).rotateX(Math.PI / 2), wood, f.x, f.y, hub / 2);
  const spin = new THREE.Group();
  spin.position.set(f.x, f.y, hub); spin.userData.moving = true; group.add(spin);
  mesh(spin, new THREE.SphereGeometry(r * .08, 16, 12), iron());
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    arm.rotation.z = i * Math.PI / 2 + Math.PI / 4; spin.add(arm);
    mesh(arm, new THREE.BoxGeometry(r * .045, r, r * .04), wood, 0, r / 2, 0);
    mesh(arm, new THREE.BoxGeometry(r * .24, r * .72, .02), sail, r * .14, r * .6, -.03);
    for (let k = 0; k <= 5; k++) mesh(arm, new THREE.BoxGeometry(r * .28, .03, .04), wood, r * .13, r * (.24 + k * .144), 0);
    mesh(arm, new THREE.BoxGeometry(.03, r * .74, .04), wood, r * .27, r * .6, 0);
  }
  children.push({ animate: time => { spin.rotation.z = time * .32; } });
}

export const EXTRA_BUILDERS = { tower, belfry, weathervane, cross: roofCross, clock, rose, columns, steps, awning, sign, lantern, flowerbox, mill };

// Corniches sous le toit et entre les étages, chaînage de pierre aux angles.
export function buildOrnaments(context, plan, block, root) {
  if (!plan.decor.cornice && !plan.decor.quoins) return;
  const stone = photoMaterial(context, 'ashlar', { tint: '#f1ead9' }), level = block.height / block.floors;
  for (const face of ['front', 'right', 'back', 'left']) {
    if (plan.interior.removed.includes(face)) continue;
    const group = faceGroup(root, block, face), half = faceWidth(block, face) / 2;
    const openings = plan.openings.filter(o => o.block === block.id && o.face === face);
    if (plan.decor.cornice) for (let floor = 1; floor <= block.floors; floor++) {
      const roofLine = floor === block.floors, y = roofLine ? block.height - .1 : floor * level;
      // Le bandeau s'interrompt devant ce qui traverse l'étage.
      let from = -half - .06;
      const busy = openings.filter(o => o.y < y + .06 && o.y + o.height > y - .06).map(o => [o.x - o.width / 2 - .05, o.x + o.width / 2 + .05]).sort((a, b) => a[0] - b[0]);
      for (const [a, b] of [...busy, [half + .06, half + .06]]) {
        if (a - from > .08) {
          mesh(group, photoBox('ashlar', a - from, .1, roofLine ? .14 : .08), stone, (from + a) / 2, y, roofLine ? .07 : .04);
          if (roofLine) mesh(group, photoBox('ashlar', a - from, .06, .08), stone, (from + a) / 2, y - .08, .04);
        }
        from = Math.max(from, b);
      }
    }
    if (plan.decor.quoins) for (let y = plan.base.height + .02, i = 0; y + .26 <= Math.min(block.height, topAt(block, face, half)); y += .29, i++) {
      for (const s of [-1, 1]) {
        const long = (i % 2 ? .28 : .46);
        mesh(group, photoBox('ashlar', long, .26, .06), stone, s * (half - long / 2 + .03), y + .13, .035);
      }
    }
  }
}
