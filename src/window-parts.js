// Pièces de menuiserie : matières, profils découpés au contour et barres.
import * as THREE from 'three';
import { bump, material, mesh, paintShared, srgb } from './props-kit.js';
import { FRAME_MATERIALS } from './window-catalog.js';
import { inset } from './window-geometry.js';
import { reflectionSky } from './window-glass.js';

// Fil du bois : veines serrées, ondulées.
const grain = () => paintShared('fil-du-bois', 128, 256, () => (u, v) => {
  const wave = u * 26 + Math.sin(v * 9 + u * 7) * .9 + Math.sin(v * 23) * .25;
  const k = 205 + 50 * Math.abs(Math.sin(wave)) - 30 * bump(Math.floor(u * 128), Math.floor(v * 60));
  return [k, k, k, 255];
});

export function frameMaterial(key, colour) {
  const look = FRAME_MATERIALS[key] ?? FRAME_MATERIALS.paint;
  const out = material(look.colour ?? colour, { roughness: look.roughness, metalness: look.metalness });
  // Un métal ne montre que ce qu'il reflète : sans le ciel, laiton et aluminium seraient noirs.
  if (look.metalness > .5) { out.envMap = reflectionSky(); out.envMapIntensity = 2.2; out.emissive.copy(out.color).multiplyScalar(.07); }
  if (look.grain) { out.map = grain(); out.map.wrapS = out.map.wrapT = THREE.RepeatWrapping; out.map.repeat.set(3, 1.5); }
  return out;
}

const path = (points, Kind = THREE.Shape) => new Kind(points.map(([x, y]) => new THREE.Vector2(x, y)));

export const flat = points => new THREE.ShapeGeometry(path(points));

// Profil fermé entre deux contours, épais de « depth » et centré en z.
export function ring(outer, hole, depth, bevel = .006) {
  const shape = path(outer);
  shape.holes.push(path(hole, THREE.Path));
  return new THREE.ExtrudeGeometry(shape, { depth: Math.max(.004, depth - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel,
    bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1 }).translate(0, 0, -depth / 2 + bevel);
}

export function bar(parent, from, to, thickness, depth, mat, z = 0) {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const item = mesh(parent, new THREE.BoxGeometry(length, thickness, depth), mat, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, z);
  item.rotation.z = Math.atan2(to[1] - from[1], to[0] - from[0]);
  return item;
}

// Blocs posés le long d'un contour (pierres, briques) : chaque côté est découpé en longueurs égales.
function blocks(parent, points, step, width, depth, colour, z) {
  const mats = [0, -.045, .04].map(light => { const mat = material(colour, { roughness: .92 }); mat.color.offsetHSL(0, 0, light); return mat; });
  const lengths = points.map((p, i) => { const q = points[(i + 1) % points.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); });
  const total = lengths.reduce((a, b) => a + b, 0), count = Math.max(3, Math.round(total / step));
  const at = distance => {
    let rest = ((distance % total) + total) % total;
    for (let i = 0; i < points.length; i++) {
      if (rest <= lengths[i]) {
        const p = points[i], q = points[(i + 1) % points.length], t = rest / (lengths[i] || 1);
        return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      }
      rest -= lengths[i];
    }
    return points[0];
  };
  for (let i = 0; i < count; i++) {
    const a = at(total * i / count + .006), b = at(total * (i + 1) / count - .006);
    bar(parent, a, b, width, depth + bump(i, 3) * .012, mats[Math.floor(bump(i, 9) * 3)], z);
  }
}

// Encadrement rapporté autour du dormant ; « outline » : bord extérieur de celui-ci.
export function addSurround(parent, kind, outline, depth, frame) {
  if (kind === 'moulding') {
    mesh(parent, ring(inset(outline, -.045), outline, depth * .6, .012), frame, 0, 0, depth * .25);
    mesh(parent, ring(inset(outline, -.075), inset(outline, -.045), depth * .35, .008), frame, 0, 0, depth * .2);
  } else if (kind === 'wood') {
    mesh(parent, ring(inset(outline, -.11), outline, depth * .7, .012), frameMaterial('walnut'), 0, 0, depth * .2);
  } else if (kind === 'stone') blocks(parent, inset(outline, -.075), .24, .15, depth, '#b9b2a3', depth * .15);
  else if (kind === 'brick') blocks(parent, inset(outline, -.065), .085, .13, depth * .8, '#9c4a36', depth * .12);
}

export function addHandle(parent, [x, y, kind], z, metal) {
  const side = z < 0 ? -1 : 1;
  if (kind === 'pull') { mesh(parent, new THREE.BoxGeometry(.018, .14, .022), metal, x, y, z + side * .012); return; }
  mesh(parent, new THREE.BoxGeometry(.03, .07, .01), metal, x, y, z + side * .006);
  mesh(parent, new THREE.CylinderGeometry(.008, .008, .035, 10).rotateX(Math.PI / 2), metal, x, y, z + side * .025);
  // Poignée vers le bas fermée, à l'horizontale pour ouvrir, vers le haut en bascule.
  const lever = mesh(parent, new THREE.BoxGeometry(.022, .11, .018), metal, x, y - (kind === 'turn' ? .045 : -.045), z + side * .045);
  lever.castShadow = false;
}

// Gonds d'un battant, sur son axe.
export function addHinges(parent, x, y0, y1, z, metal) {
  for (const y of [y0 + Math.min(.14, (y1 - y0) * .18), y1 - Math.min(.14, (y1 - y0) * .18)]) {
    mesh(parent, new THREE.CylinderGeometry(.012, .012, .085, 10), metal, x, y, z);
  }
}

export function addShutters(group, p) {
  const colour = p.shutterColor, paint = material(colour, { roughness: .6 }), dark = material(colour, { roughness: .8 });
  dark.color.multiplyScalar(.7);
  const iron = material('#22262b', { metalness: .8, roughness: .45 });
  const width = p.width / 2 + p.frameWidth * .5, height = p.height, front = p.frameDepth / 2;
  const hinges = [-1, 1].map(side => {
    const hinge = new THREE.Group(), x = -side * width / 2;
    hinge.userData.moving = true;
    group.add(hinge);
    const board = (w, h, d, mat, bx, y, z = 0) => mesh(hinge, new THREE.BoxGeometry(w, h, d), mat, bx, y, z);
    if (p.shutterStyle === 'boards') {
      const count = Math.max(3, Math.round(width / .11));
      for (let i = 0; i < count; i++) board(width / count - .006, height, .03, i % 2 ? paint : dark, x - width / 2 + (i + .5) * width / count, height / 2);
      // Barres et écharpe sur la face visible volet fermé.
      for (const y of [height * .18, height * .82]) board(width - .03, .07, .022, paint, x, y, .024);
      const brace = board(Math.hypot(width - .06, height * .58), .06, .018, paint, x, height / 2, .022);
      brace.rotation.z = side * Math.atan2(height * .64 - .07, width - .06);
    } else {
      for (const dx of [-1, 1]) board(.055, height, .045, paint, x + dx * (width / 2 - .028), height / 2);
      for (const y of [.035, height / 2, height - .035]) board(width, .07, .045, paint, x, y);
      if (p.shutterStyle === 'solid') {
        board(width - .08, height - .1, .02, dark, x, height / 2);
        for (const y of [height * .27, height * .73]) board(width - .18, height * .34, .03, paint, x, y);
      } else {
        const slats = Math.max(4, Math.floor(height / .075));
        for (let i = 0; i < slats; i++) board(width - .1, .055, .014, dark, x, (i + .5) * height / slats).rotation.x = .55;
      }
    }
    // Pentures.
    for (const y of [height * .18, height * .82]) board(width * .55, .025, .006, iron, -side * width * .275, y, -.026);
    return { hinge, side };
  });
  const pose = open => hinges.forEach(({ hinge, side }) => {
    hinge.position.set(side * (p.width / 2 + p.frameWidth * .5), 0, .03 + (front - .01) * (1 - open));
    hinge.rotation.y = side * Math.PI * open;
  });
  pose(p.shutterOpen);
  return pose;
}

// Panneau lumineux ou nocturne derrière la vitre, quand aucune pièce n'est construite.
export function backdropMaterial(map, intensity) {
  return new THREE.MeshStandardMaterial({ color: srgb('#000000'), roughness: 1, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: intensity });
}
