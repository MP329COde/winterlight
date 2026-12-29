// Canapé du chalet : coussins bombés et affaissés, passepoils posés sur les arêtes déformées,
// accoudoirs roulés d'une seule pièce et plaid drapé qui suit les volumes. Entièrement déterministe.
import * as THREE from 'three';
import { softBox, faceUv, piping, wrinkle } from './props-upholstery.js';

const bell = x => Math.max(0, 1 - x ** 4);

// Position d'un point de la boîte brute (arêtes comprises) après arrondi et déformation :
// même calcul que softBox, pour que le passepoil colle exactement au tissu.
function surfacePoint(size, r, shape, raw) {
  const half = size.map(s => s / 2), v = new THREE.Vector3(...raw);
  const n = raw.map((c, k) => c / half[k]);
  const core = new THREE.Vector3(...raw.map((c, k) => Math.max(r - half[k], Math.min(half[k] - r, c))));
  v.sub(core).setLength(r).add(core);
  shape(v, ...n);
  return v;
}

// Coussin : maillage souple et passepoils le long des faces demandées ('top', 'bottom', 'front').
function padded(size, r, shape, material, welt, welts = [], tile = 1) {
  const m = new THREE.Mesh(faceUv(softBox(...size, r, shape), tile), material);
  m.castShadow = m.receiveShadow = true;
  const [hw, hh, hd] = size.map(s => s / 2);
  for (const face of welts) {
    const corners = face === 'front' ? [[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd]]
      : [[-hw, face === 'top' ? hh : -hh, -hd], [hw, face === 'top' ? hh : -hh, -hd], [hw, face === 'top' ? hh : -hh, hd], [-hw, face === 'top' ? hh : -hh, hd]];
    const points = [];
    corners.forEach((from, i) => {
      const to = corners[(i + 1) % 4];
      for (let k = 0; k < 20; k++) points.push(surfacePoint(size, r, shape, from.map((c, j) => c + (to[j] - c) * k / 20)).toArray());
    });
    const cord = piping(m, welt, points, .0085);
    cord.receiveShadow = true;
  }
  return m;
}

// Assise : dessus gonflé puis creusé là où l'on s'assoit, joues bombées, plis aux angles.
const SEAT = { size: [.86, .17, .8], r: .065 };
function seatShape(seed, sit) {
  return (v, u, t, w) => {
    const top = Math.max(0, t), dome = bell(u) * bell(w);
    const sag = Math.exp(-((u - sit) ** 2 / .22 + (w - .15) ** 2 / .3)) * bell(u) * bell(w);
    // Plis en éventail partant des deux angles avant.
    const cx = Math.sign(u) * .97, d = Math.hypot(u - cx, w - .97), angle = Math.atan2(w - .97, u - cx);
    const fold = Math.sin(angle * 11 + seed) * Math.exp(-(((d - .28) / .17) ** 2)) * .0055;
    v.y += top * (.055 * dome - .034 * sag + (fold + wrinkle(v.x, v.z, seed, .018)) * bell(u) * bell(w));
    v.z += Math.max(0, w) ** 3 * bell(u) * bell(t) * .024;
    v.x += Math.sign(u) * Math.abs(u) ** 3 * bell(w) * bell(t) * .006;
  };
}

// Dossier : le rembourrage descend (bas plus plein), le sommet se tasse au milieu.
function backShape(seed, lean) {
  return (v, u, t, w) => {
    const front = Math.max(0, w), dome = bell(u) * bell(t);
    const crease = Math.sin(u * 9 + t * 4 + seed) * Math.exp(-(((t + .72) / .2) ** 2)) * .006;
    v.z += front * (dome * (.058 - .022 * t) + (crease + wrinkle(v.x, v.y, seed, .024)) * dome);
    v.y -= Math.max(0, t) * Math.exp(-((u - lean) ** 2) / .25) * bell(u) * .028;
    v.x += Math.sign(u) * Math.abs(u) ** 3 * bell(t) * .008;
  };
}

// Coussin écossais : ventre bombé, côtés rentrés (angles en oreilles) et coup de poing en haut.
function pillowShape(v, u, t, w) {
  const fill = (1 - u * u) * (1 - t * t);
  v.z *= .5 + 1.15 * Math.sqrt(Math.max(0, fill));
  v.x *= 1 - .07 * (1 - t * t) * u * u;
  v.y *= 1 - .07 * (1 - u * u) * t * t;
  v.y -= Math.max(0, t) ** 2 * Math.exp(-u * u / .12) * .026;
  v.z += wrinkle(v.x, v.y, 17, .025) * fill;
}

// Surface lisse tendue entre des anneaux de même nombre de points.
function loft(rings, material) {
  const n = rings[0].length, position = [], uv = [], index = [];
  let along = 0;
  rings.forEach((ring, i) => {
    if (i) along += ring[0].distanceTo(rings[i - 1][0]);
    let around = 0;
    for (let j = 0; j <= n; j++) {
      const q = ring[j % n];
      if (j) around += q.distanceTo(ring[(j - 1) % n]);
      position.push(q.x, q.y, q.z); uv.push(around, along);
    }
  });
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) {
    const a = i * (n + 1) + j, b = a + n + 1;
    index.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index); g.computeVertexNormals();
  // Couture de l'anneau : mêmes normales des deux côtés.
  const nor = g.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < rings.length; i++) {
    const a = i * (n + 1), b = a + n;
    v.set(nor.getX(a) + nor.getX(b), nor.getY(a) + nor.getY(b), nor.getZ(a) + nor.getZ(b)).normalize();
    nor.setXYZ(a, v.x, v.y, v.z); nor.setXYZ(b, v.x, v.y, v.z);
  }
  const m = new THREE.Mesh(g, material);
  m.castShadow = m.receiveShadow = true;
  return m;
}

// Bout plat d'un accoudoir : le profil n'est pas convexe, il est donc triangulé par découpe.
function flatCap(ring, material, facing) {
  const flat = ring.map(p => new THREE.Vector2(p.x, p.y));
  const index = THREE.ShapeUtils.triangulateShape(flat, []).flatMap(([a, b, c]) => {
    const area = (flat[b].x - flat[a].x) * (flat[c].y - flat[a].y) - (flat[b].y - flat[a].y) * (flat[c].x - flat[a].x);
    return area * facing > 0 ? [a, b, c] : [a, c, b];
  });
  const g = new THREE.BufferGeometry().setFromPoints(ring);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(ring.flatMap(p => [p.x, p.y]), 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(ring.flatMap(() => [0, 0, facing]), 3));
  g.setIndex(index);
  const m = new THREE.Mesh(g, material);
  m.castShadow = m.receiveShadow = true;
  return m;
}

// Accoudoir roulé d'une seule pièce (joue et boudin), bouts arrondis. side : -1 à gauche, 1 à droite.
function armrest(side, material, welt) {
  const profile = [[-.11, .12], [-.112, .4], [-.104, .66], [-.108, .72], [-.116, .79], [-.088, .865], [-.03, .907], [.045, .91],
    [.11, .875], [.14, .805], [.128, .725], [.108, .68], [.115, .5], [.118, .12], [.09, .105], [-.085, .105]];
  const curve = new THREE.CatmullRomCurve3(profile.map(([x, y]) => new THREE.Vector3(x, y, 0)), true, 'centripetal');
  const outline = curve.getSpacedPoints(96).slice(0, 96);
  if (side < 0) outline.forEach(p => { p.x = -p.x; });
  // Anneau dans le sens direct vu de l'avant : faces tournées vers l'extérieur.
  if (THREE.ShapeUtils.isClockWise(outline)) outline.reverse();
  // Normales sortantes dans le plan du profil.
  const normals = outline.map((p, j) => {
    const a = outline[(j + 95) % 96], b = outline[(j + 1) % 96];
    return new THREE.Vector2(b.y - a.y, a.x - b.x).normalize();
  });
  const centre = outline.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(96);
  const ringAt = (z, inset, scale = 1) => outline.map((p, j) => {
    const x = p.x - normals[j].x * inset, y = p.y - normals[j].y * inset;
    const top = Math.max(0, Math.min(1, (y - .7) / .15));
    // Dessus tassé à l'endroit où les bras se posent, léger froissement.
    const dent = top * .016 * Math.exp(-(((z - .12) / .24) ** 2)) - wrinkle(z + side, y + x, 61, .012) * top;
    return new THREE.Vector3(centre.x + (x - centre.x) * scale, centre.y + (y - centre.y) * scale - dent * scale, z);
  });
  const back = -.47, front = .49, round = .032, rings = [];
  for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; rings.push(ringAt(back + round * (1 - Math.cos(a)), round * (1 - Math.sin(a)))); }
  for (let i = 1; i < 32; i++) rings.push(ringAt(back + round + (front - back - 2 * round) * i / 32, 0));
  for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; rings.push(ringAt(front - round * (1 - Math.sin(a)), round * (1 - Math.cos(a)))); }
  const arm = loft(rings, material);
  arm.add(flatCap(rings[0], material, -1), flatCap(rings.at(-1), material, 1));
  // Passepoil du nez de l'accoudoir et de sa face arrière.
  for (const z of [front - round * .29, back + round * .29]) piping(arm, welt, ringAt(z, round * .29).map(p => p.toArray()), .0085);
  arm.position.x = side * .99;
  return arm;
}

// Dessus de l'assise droite (repère du canapé) : sert d'appui au plaid.
const SEAT_AT = [.44, .45, .07];
const RIGHT_SEAT = seatShape(4, -.12);
function seatTop(x, z) {
  const [w, h, d] = SEAT.size;
  const px = Math.max(-w / 2, Math.min(w / 2, x - SEAT_AT[0])), pz = Math.max(-d / 2, Math.min(d / 2, z - SEAT_AT[2]));
  return SEAT_AT[1] + surfacePoint(SEAT.size, SEAT.r, RIGHT_SEAT, [px, h / 2, pz]).y;
}

// Plaid jeté en travers : posé sur l'assise en suivant son creux, passé par-dessus le bord avant,
// puis tombant en plis verticaux. Il reste toujours à l'extérieur des coussins et du socle.
function throwBlanket(material) {
  const width = .64, columns = 48, rows = 90;
  const z0 = -.03, edge = .42, R = .095, length = (edge - z0) + R * Math.PI / 2 + .36;
  const position = new THREE.Vector3(.45, .6, .02), yaw = -.12;
  const at = (a, s) => { // a : -0.5…0.5 en travers, s : longueur déroulée depuis le dossier
    const flat = edge - z0, arc = R * Math.PI / 2;
    const hang = Math.max(0, s - flat - arc), fall = Math.min(1, hang / .3);
    let x = SEAT_AT[0] - .015 + a * width * (1 + .1 * fall) - .09 * s + .012 * Math.sin(s * 9 + a * 4);
    const bend = Math.min(1, Math.max(0, (s - flat) / arc)) * Math.PI / 2;
    const z = z0 + Math.min(s, flat) + R * Math.sin(bend) + (hang > 0 ? .006 : 0);
    // Plis : toujours vers l'extérieur, plus profonds vers l'ourlet.
    const pleat = (.5 + .5 * Math.sin(a * 21 + 1.3 + s * 2)) ** 2 * .075 + (.5 + .5 * Math.sin(a * 43 + s * 5)) * .014;
    let y = seatTop(x, Math.min(z, edge)) + .02 - R * (1 - Math.cos(bend)) - hang;
    // Sur le dessus : rides en travers et bourrelet près du dossier.
    const up = 1 - bend / (Math.PI / 2);
    y += up * (.014 * (.5 + .5 * Math.sin(s * 31 + a * 7)) ** 3 + .006 * (.5 + .5 * Math.sin(a * 17 - s * 13)) + .03 * Math.exp(-((s / .05) ** 2)));
    if (hang > 0) x += .014 * Math.sin(a * 21 + 2.8) * fall;
    return new THREE.Vector3(x, y, z + pleat * fall);
  };
  const local = p => p.sub(position).applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
  const hem = a => length - .035 * (a + .5) + .012 * Math.sin(a * 13);
  const geometry = new THREE.PlaneGeometry(width, length, columns, rows);
  const p = geometry.attributes.position;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
    const a = i / columns - .5, q = local(at(a, j / rows * hem(a)));
    p.setXYZ(j * (columns + 1) + i, q.x, q.y, q.z);
  }
  geometry.computeVertexNormals();
  const blanket = new THREE.Mesh(geometry, material);
  blanket.name = 'sofa-throw';
  blanket.position.copy(position); blanket.rotation.y = yaw;
  blanket.castShadow = blanket.receiveShadow = true;
  // Franges à l'ourlet : brins de laine noués, couleurs du tartan.
  const strand = new THREE.CylinderGeometry(.0022, .0012, 1, 5).translate(0, -.5, 0);
  const count = 150, fringe = new THREE.InstancedMesh(strand, new THREE.MeshStandardMaterial({ roughness: 1 }), count);
  const o = new THREE.Object3D(), color = new THREE.Color(), tones = [0x6e2a20, 0x5a2119, 0x38301f, 0x9a7a55];
  const hash = n => { const v = Math.sin(n * 91.7) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < count; i++) {
    const a = (i + .5 + (hash(i) - .5) * .8) / count - .5;
    o.position.copy(local(at(a, hem(a) - .004)));
    o.rotation.set(-.04 - .16 * hash(i + 1), 0, (hash(i + 2) - .5) * .4 + .12 * Math.sin(i * .9));
    o.scale.set(1, .045 + .025 * hash(i + 3), 1); o.updateMatrix();
    fringe.setMatrixAt(i, o.matrix);
    fringe.setColorAt(i, color.setHex(tones[Math.floor(i / 4) % 4]));
  }
  fringe.name = 'sofa-throw-fringe'; fringe.castShadow = fringe.receiveShadow = true;
  blanket.add(fringe);
  return blanket;
}

export function buildCabinSofa(sofa, { fabric, plaid }) {
  const welt = new THREE.MeshPhysicalMaterial({ color: 0x3a1710, roughness: .9, sheen: .6, sheenColor: 0x8a5a48 });
  const place = (mesh, x, y, z) => { mesh.position.set(x, y, z); sofa.add(mesh); return mesh; };
  const soft = amount => (v, u, t, w) => {
    v.z += Math.max(0, w) * bell(u) * bell(t) * amount;
    v.z += Math.max(0, w) * bell(u) * bell(t) * wrinkle(v.x, v.y, 29, amount);
  };
  place(padded([1.96, .27, .93], .045, soft(.016), fabric, welt, ['front']), 0, .235, 0);
  place(padded([2.04, .66, .22], .1, (v, u, t) => { v.y -= Math.max(0, t) * bell(u) * (.012 + wrinkle(v.x, 0, 31, .016)); }, fabric, welt, ['front']), 0, .64, -.43);
  for (const x of [-1, 1]) sofa.add(armrest(x, fabric, welt));
  for (const [x, shape] of [[-.44, seatShape(1, .1)], [.44, RIGHT_SEAT]]) {
    place(padded(SEAT.size, SEAT.r, shape, fabric, welt, ['top', 'bottom']), x, SEAT_AT[1], SEAT_AT[2]);
    const back = place(padded([.83, .47, .19], .085, backShape(x < 0 ? 2 : 6, x < 0 ? .15 : -.2), fabric, welt, ['front']), x, .775, -.255);
    back.rotation.set(-.18, 0, x < 0 ? .008 : -.012);
  }
  const pillow = place(padded([.43, .41, .13], .05, pillowShape, plaid, welt, ['front'], .45), -.6, .725, -.04);
  pillow.name = 'sofa-pillow';
  pillow.rotation.set(-.33, .3, .07);
  sofa.add(throwBlanket(plaid));
}
