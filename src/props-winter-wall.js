// Muret de pierres sèches : moellons en volume sur deux parements, dalles de couronnement, neige.
import * as THREE from 'three';
import { bump, disposeTree, instances, material, mesh } from './props-kit.js';
import { photoMaterial } from './pbr-assets.js';
import { createParticles, fxUpdater } from './motion-fx.js';
import { drift, freshSnow, stoneGeometry } from './outdoor-kit.js';

const TONES = ['#d9d4ca', '#bfb9ae', '#cfc6b6', '#a9a59d', '#e2dccf', '#b9b7a4', '#c8bba8'];

export function buildDryStoneWall(spec, context = {}) {
  const p = spec.params, group = new THREE.Group(), L = p.length, H = p.height, bend = p.curve * L * .2;
  const axis = x => bend * (1 - (2 * x / L) ** 2), turn = x => Math.atan2(bend * 8 * x / (L * L), 1), half = y => .18 - .045 * y / H;
  const put = (o, x, y, off, w, h, d, i) => {
    const a = turn(x); o.position.set(x + Math.sin(a) * off, y, axis(x) + Math.cos(a) * off);
    o.rotation.set((bump(i, 21) - .5) * .12, a + (bump(i, 22) - .5) * .16, (bump(i, 23) - .5) * .1); o.scale.set(w, h, d);
  };
  // Assises : hauteur propre à chaque rang, longueurs tirées au sort, joints décalés.
  const stones = [], capY = H - .075;
  for (let y = 0, row = 0; y < capY - .02; row++) {
    const h = Math.min(capY - y, .085 + .075 * bump(row, 3)), last = capY - y - h < .05 ? capY - y : h;
    for (const side of [-1, 1]) for (let x = -L / 2 - .1 * bump(row, 5 + side), k = 0; x < L / 2; k++) {
      const w = Math.min(.13 + .24 * bump(k + row * 31, 7 + side) ** 1.3, L / 2 + .04 - x); if (w < .05) break;
      stones.push([x + w / 2, y + last / 2, side * (half(y) - .075 + .022 * (bump(k, row + 9) - .5)), w * 1.06, last * 1.1, .17 + .05 * bump(k, row)]); x += w;
    }
    for (const end of [-1, 1]) stones.push([end * (L / 2 - .05), y + last / 2, 0, .17, last * 1.08, .2]);
    y += last;
  }
  const rock = photoMaterial(context, 'stone', { roughness: .95 });
  for (let kind = 0; kind < 5; kind++) {
    const own = stones.filter((_, i) => Math.floor(bump(i, 41) * 5) === kind);
    if (own.length) instances(group, stoneGeometry(kind + 1), rock, own.length, (i, o) => put(o, ...own[i], i + kind * 97), TONES.slice(kind % 3).concat(kind === 2 ? ['#8f9a76'] : []));
  }
  // Noyau sombre : rien ne se voit à travers les joints.
  const segments = Math.max(4, Math.ceil(L / .25));
  instances(group, new THREE.BoxGeometry(1, 1, 1), material('#1b1a18', { roughness: 1 }), segments, (i, o) => { const x = ((i + .5) / segments - .5) * (L - .16); o.position.set(x, capY / 2, axis(x)); o.rotation.y = turn(x); o.scale.set(L / segments * 1.15, capY, .19); });
  // Couronnement de dalles plates.
  const slabs = Math.max(2, Math.round(L / .34));
  instances(group, stoneGeometry(8, 'stone', .22), rock, slabs, (i, o) => put(o, ((i + .5) / slabs - .5) * L, H - .035, 0, L / slabs * 1.05, .085 + .02 * bump(i, 4), .38 + .05 * bump(i, 6), i + 500), TONES);

  if (p.snow) {
    const snow = freshSnow(context), nx = Math.ceil(L * 22), nz = 14, geometry = new THREE.PlaneGeometry(1, 1, nx, nz), at = geometry.attributes.position, uv = geometry.attributes.uv;
    for (let i = 0; i < at.count; i++) {
      const u = at.getX(i) * 2, v = at.getY(i) * 2, x = u * (L / 2 + .03), a = turn(x), wave = .5 + .3 * Math.sin(x * 5.3) + .2 * Math.sin(x * 12.7 + 1);
      const width = (.2 + .03 * Math.sin(x * 7 + v * 2)) * Math.sqrt(Math.max(.02, 1 - Math.abs(u) ** (L * 9))), edge = Math.sqrt(Math.max(0, 1 - Math.abs(v) ** 3.2)) * Math.sqrt(Math.max(0, 1 - Math.abs(u) ** (L * 12)));
      const off = -v * width, y = H - .005 + (.05 + .05 * wave) * edge - .02 * Math.abs(v) ** 8;
      at.setXYZ(i, x + Math.sin(a) * off, y, axis(x) + Math.cos(a) * off); uv.setXY(i, x * .4, off * .4);
    }
    geometry.computeVertexNormals(); snow.side = THREE.DoubleSide; mesh(group, geometry, snow);
    for (let i = 0, n = Math.ceil(L / .7); i < n; i++) for (const side of [-1, 1]) {
      const x = ((i + .5) / n - .5) * L; drift(group, snow, .55, .2 + .1 * bump(i, 3), .08 + .07 * bump(i, side + 5), x, axis(x) + side * .2, i * 2 + side + 3);
    }
    group.add(createParticles('glint', Array.from({ length: Math.ceil(L * 6) }, (_, i) => { const x = (bump(i, 1) - .5) * L; return [x, H + .09, axis(x) + (bump(i, 2) - .5) * .25]; }), { color: 0xdfeaff, boost: 1.8, size: .04 }));
  }
  const particles = fxUpdater(group);
  return { object: group, animate(time) { particles(time); }, dispose: () => disposeTree(group) };
}
