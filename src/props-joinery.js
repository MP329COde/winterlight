// Menuiserie des meubles : plateaux moulurés, façades à panneau, pieds tournés. Les pièces sont dessinées
// dans le kit des accessoires (props-build.js), face vers +Z.
import * as THREE from 'three';

// Plateau débordant sur une moulure à deux ressauts ; y : dessus du plateau.
export function moulded(k, wood, w, d, y, t = .032, z = 0) {
  k.box(wood, w, t, d, 0, y - t / 2, z, { bevel: t * .36 });
  k.box(wood, w - .035, .016, d - .03, 0, y - t - .008, z, { bevel: .006 });
  k.box(wood, w - .06, .012, d - .052, 0, y - t - .022, z);
}

// Panneau mouluré dans son cadre : montants, traverses, baguette et plate-bande au centre.
export function raised(k, wood, w, h, x, y, z, rail = .045) {
  for (const s of [-1, 1]) {
    k.box(wood, rail, h, .02, x + s * (w - rail) / 2, y, z);
    k.box(wood, w - 2 * rail, rail, .02, x, y + s * (h - rail) / 2, z);
    k.box(wood, .009, h - 2 * rail, .012, x + s * (w / 2 - rail - .004), y, z + .006, { bevel: .004 });
    k.box(wood, w - 2 * rail, .009, .012, x, y + s * (h / 2 - rail - .004), z + .006, { bevel: .004 });
  }
  k.box(wood, w - 2 * rail, h - 2 * rail, .008, x, y, z - .004);
  k.box(wood, Math.max(.03, w - 2 * rail - .06), Math.max(.03, h - 2 * rail - .06), .014, x, y, z + .001, { bevel: .007 });
}

// Bouton de laiton sur sa rosace.
export function knob(k, x, y, z, r = .015) {
  const brass = k.brass();
  k.lathe(brass, [[0, 0], [r * 1.5, 0], [r * 1.45, .003], [r * .45, .006], [r * .4, r * 1.1], [r, r * 1.5], [r * .9, r * 2.1], [0, r * 2.3]], x, y, z, k.group, 24).rotation.x = Math.PI / 2;
}

// Tiroir : façade en saillie au bord chanfreiné, filet creux et boutons (ou poignée tombante).
export function drawer(k, wood, w, h, x, y, z) {
  k.box(wood, w, h, .022, x, y, z, { bevel: .008 });
  k.box(wood, w - .05, Math.max(.02, h - .05), .01, x, y, z + .012, { bevel: .005 });
  for (const s of w > .5 ? [-1, 1] : [0]) knob(k, x + s * w * .28, y, z + .016);
  // Entrée de serrure.
  k.box({ mat: k.brass(), name: wood.name }, .012, .026, .004, x, y - (w > .5 ? 0 : h * .24), z + .019, { bevel: .002 });
}

// Pied tourné : sabot, fuseau, bague et dé carré sous la caisse ; h : hauteur totale.
export function turnedFoot(k, wood, x, z, h, r = .034) {
  k.lathe(wood.mat, [[0, 0], [.6, 0], [.78, .05], [.55, .12], [.92, .3], [1, .44], [.66, .62], [.48, .7], [.8, .74], [.82, .8], [.55, .84], [.72, .9], [.72, 1], [0, 1]].map(([a, b]) => [a * r, b * h]), x, 0, z, k.group, 24);
}

// Caisse de meuble sur quatre pieds : flancs à panneau, fond, ceinture et plateau mouluré. y0 : dessous, y1 : dessus.
export function carcase(k, wood, w, d, y0, y1, { top = true, foot = .034 } = {}) {
  const h = y1 - y0 - (top ? .06 : 0), mid = y0 + h / 2;
  k.box(wood, w - .03, h, d - .05, 0, mid, -.012);
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    k.box(wood, .05, h, .05, x * (w / 2 - .025), mid, z * (d / 2 - .025), { bevel: .008 });
    turnedFoot(k, wood, x * (w / 2 - .028), z * (d / 2 - .028), y0, foot);
  }
  for (const side of [-1, 1]) {
    const first = k.group.children.length;
    raised(k, wood, d - .1, h - .02, 0, mid, 0);
    const panel = new THREE.Group(); panel.add(...k.group.children.slice(first));
    panel.rotation.y = side * Math.PI / 2; panel.position.x = side * (w / 2 - .014); k.group.add(panel);
  }
  k.box(wood, w - .06, .03, .03, 0, y0 + .015, d / 2 - .02, { bevel: .009 });
  if (top) moulded(k, wood, w + .06, d + .05, y1);
}

// Couvercle bombé d'une malle : demi-ellipse extrudée sur la longueur, posée à la hauteur y.
export function domedLid(k, wood, w, depth, rise, y) {
  const shape = new THREE.Shape(); shape.absellipse(0, 0, depth / 2, rise, 0, Math.PI, false); shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: w - .012, bevelEnabled: true, bevelThickness: .006, bevelSize: .006, bevelSegments: 2, curveSegments: 40 });
  geometry.rotateY(Math.PI / 2).translate(-(w - .012) / 2, y, 0);
  const uv = geometry.attributes.uv, p = geometry.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 1.2, Math.atan2(p.getY(i) - y, p.getZ(i)) * depth / 2.4);
  const lid = new THREE.Mesh(geometry, wood.mat); lid.castShadow = lid.receiveShadow = true; k.group.add(lid);
}

// Pied de table tourné, sous un dé carré pris dans la ceinture.
export function turnedLeg(k, wood, x, z, h, r = .045) {
  const die = Math.min(.14, h * .24);
  k.box(wood, r * 2, die, r * 2, x, h - die / 2, z, { bevel: .007 });
  k.lathe(wood.mat, [[0, 0], [.5, 0], [.68, .04], [.55, .09], [.62, .2], [.98, .66], [1, .78], [.62, .86], [.95, .9], [.95, .94], [.62, .96], [.7, 1], [0, 1]].map(([a, b]) => [a * r, b * (h - die)]), x, 0, z, k.group, 28);
}

// Table : plateau de lames à bord mouluré, ceinture et pieds tournés.
export function diningTable(k, wood, w, d, h, t = .045, r = .045) {
  const boards = Math.max(3, Math.round(d / .16));
  for (let i = 0; i < boards; i++) k.box(wood, w, t, d / boards - .0015, 0, h - t / 2, (i - (boards - 1) / 2) * d / boards, { bevel: .004 });
  for (const s of [-1, 1]) {
    k.box(wood, w - .2, .085, .022, 0, h - t - .042, s * (d / 2 - .09));
    k.box(wood, .022, .085, d - .2, s * (w / 2 - .09), h - t - .042, 0);
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) turnedLeg(k, wood, x * (w / 2 - .09), z * (d / 2 - .09), h - t, r);
}

// Bille de bois debout : écorce crevassée et bois de bout à cernes excentrés, fendu.
export function stump(k, wood, dark, radius, h) {
  const around = angle => 1 + .045 * Math.sin(angle * 3 + 1) + .025 * Math.sin(angle * 7) + .012 * Math.sin(angle * 19);
  const side = new THREE.CylinderGeometry(radius, radius * 1.06, h, 96, 12, true), p = side.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i)), y = p.getY(i);
    const ridge = .014 * Math.abs(Math.sin(a * 23 + 2.5 * Math.sin(y * 17 + a * 5))) ;
    const s = around(a) + ridge / radius * (Math.abs(y) < h / 2 - .01 ? 1 : .2);
    p.setXYZ(i, p.getX(i) * s, y + h / 2, p.getZ(i) * s);
  }
  side.computeVertexNormals();
  const bark = wood.mat.clone(); bark.color.multiplyScalar(.45); bark.roughness = 1;
  const trunk = new THREE.Mesh(side, bark); trunk.castShadow = trunk.receiveShadow = true; k.group.add(trunk);
  const top = new THREE.CircleGeometry(radius, 96, 0, Math.PI * 2), q = top.attributes.position, color = new Float32Array(q.count * 3);
  for (let i = 1; i < q.count; i++) { const s = around(-Math.atan2(q.getY(i), q.getX(i))); q.setXY(i, q.getX(i) * s, q.getY(i) * s); }
  // Cernes en couleurs de sommets, sur une couronne finement découpée.
  const disc = new THREE.RingGeometry(.0001, 1, 96, 70), d = disc.attributes.position, tint = new Float32Array(d.count * 3);
  for (let i = 0; i < d.count; i++) {
    const rho = Math.hypot(d.getX(i), d.getY(i)), a = Math.atan2(d.getY(i), d.getX(i)), edge = radius * around(-a);
    const x = d.getX(i) * edge, y = d.getY(i) * edge, ring = Math.hypot(x - radius * .12, y + radius * .08);
    const line = Math.pow(.5 + .5 * Math.sin(ring * 330 + 1.6 * Math.sin(a * 3)), 3);
    const crack = Math.exp(-(((a - 2.1) / (.012 + .05 * rho)) ** 2)) * (rho > .25 ? 1 : 0);
    const value = (rho > .94 ? .35 : 1.15 - .3 * line - .12 * (1 - rho)) * (1 - .75 * crack);
    d.setXYZ(i, x, y, 0); tint.fill(value, i * 3, i * 3 + 3);
  }
  disc.setAttribute('color', new THREE.BufferAttribute(tint, 3)); disc.rotateX(-Math.PI / 2).translate(0, h, 0);
  const end = wood.mat.clone(); end.vertexColors = true; end.map = null; end.color.set('#a9825a'); end.roughness = .75;
  const cut = new THREE.Mesh(disc, end); cut.receiveShadow = true; k.group.add(cut); top.dispose();
}
