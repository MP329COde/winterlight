import * as THREE from 'three';
import { BOUGH_CELLS } from './forest-tree-texture.js';

// Arbre de forêt : chaque branche est un vrai rameau courbe (nappe d'aiguilles aux bords retombants),
// chargé d'un coussin de neige en volume qui le fait ployer. Aucune symétrie : verticilles inégaux, trouées,
// branches cassées ou trop longues, cime de travers. Géométrie unitaire (hauteur 1, pied à l'origine).
const LEVELS = {
  low: { boughs: 95, rows: 2, clumps: 2, rings: 1, sides: 5, sprigs: 0, trunk: 5, curtain: false },
  medium: { boughs: 180, rows: 3, clumps: 2, rings: 2, sides: 6, sprigs: 1, trunk: 6, curtain: false },
  high: { boughs: 340, rows: 4, clumps: 4, rings: 2, sides: 8, sprigs: 2, trunk: 9, curtain: true }
};
// droop : retombée ; lift : redressement en haut ; wide : largeur du rameau ; bare : fût nu supplémentaire.
const HABIT = {
  spruce: { droop: .3, wide: .4, bare: 0, whorl: 6 }, fir: { droop: .14, wide: .44, bare: 0, whorl: 6 },
  cedar: { droop: .4, wide: .42, bare: 0, whorl: 6 }, pine: { droop: 0, wide: .5, bare: .1, whorl: 4 }
};

function generator(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296);
}
const clamp = THREE.MathUtils.clamp, smooth = THREE.MathUtils.smoothstep;

// Accumule sommets et triangles d'un groupe de matière ; les normales sont calculées à la fin.
class Part {
  constructor() { this.position = []; this.uv = []; this.color = []; this.bulge = []; this.index = []; }
  get count() { return this.position.length / 3; }
  vertex(x, y, z, u, v, shade, bx = 0, by = 0, bz = 0) {
    this.position.push(x, y, z); this.uv.push(u, v); this.color.push(shade, shade, shade); this.bulge.push(bx, by, bz);
  }
  // Nappe de (rows + 1) × (cols + 1) sommets déjà ajoutés à partir de `start`.
  sheet(start, rows, cols) {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const a = start + r * (cols + 1) + c, b = a + 1, d = a + cols + 1;
      this.index.push(a, b, d, b, d + 1, d);
    }
  }
}

// Liste des branches : hauteur, azimut, longueur, retombée, charge de neige (0 à 1), profondeur dans la couronne.
export function forestBoughs(model, crown, count) {
  const random = generator(model.seed * 6151 + 41), habit = HABIT[model.species] ?? HABIT.spruce;
  const base = Math.min(.45, crown.base + habit.bare * random()), boughs = [];
  const whorls = Math.max(9, Math.round(count / (habit.whorl + 2.6)));
  // Trouées : secteurs où les branches ont cassé ou n'ont jamais poussé (voisin trop proche, ombre).
  const gaps = Array.from({ length: 1 + Math.floor(random() * 3) }, () => ({
    at: base + random() * .6, tall: .04 + random() * .1, angle: random() * 6.283, wide: .5 + random() * .8 }));
  // Côté dominé : la couronne est plus étroite d'un côté sur toute sa hauteur.
  const poor = random() * 6.283, poorness = .12 + random() * .28, twist = (random() - .5) * 3;
  const ragged = .16 + model.irregularity * .7, laden = model.frosted ? 1 : .55 + random() * .4;
  for (let w = 0; w < whorls; w++) {
    const f = Math.pow((w + (random() - .5) * .7 + .5) / whorls, .88), level = base + (1 - base) * clamp(f, 0, 1) * .965;
    // Plus la couronne est large, plus il faut de branches pour la garnir.
    const inWhorl = Math.round(habit.whorl * (1.35 - .75 * f)) + Math.floor(random() * 3), start = random() * 6.283;
    // Verticilles inégaux : une année faste, une année maigre.
    const vigour = .84 + random() * .3;
    for (let j = 0; j < inWhorl + 5; j++) {
      const inner = j >= inWhorl;
      const angle = start + j / inWhorl * 6.283 + (random() - .5) * .7, t = clamp(level + (random() - .5) * .03, base, .975);
      const side = 1 - poorness * smooth(Math.cos(angle - poor - twist * t), .1, 1);
      let length = Math.max(crown.at(Math.max(t, crown.base)), .012) * vigour * side * (1 + (random() - .5) * 2 * ragged);
      if (random() < .05) length *= 1.28;
      for (const gap of gaps) {
        const near = Math.abs(Math.atan2(Math.sin(angle - gap.angle), Math.cos(angle - gap.angle))) < gap.wide;
        if (near && Math.abs(t - gap.at) < gap.tall) length *= .3;
      }
      if (inner) length *= .4 + random() * .3;
      const load = inner ? 0 : laden * clamp(.4 + .45 * t + (random() - .5) * 1.1, 0, 1);
      boughs.push({ t, angle, length, load, inner,
        // Une longue branche n'est pas plus large en proportion : elle s'effile.
        wide: habit.wide * (.75 + random() * .4) / (1 + length * 2.2),
        // Les branches du haut montent, celles du bas s'abaissent ; la neige accentue la courbure.
        lift: .5 * smooth(t, .55, 1) + .12 * random() + (habit.bare ? .2 : 0),
        droop: habit.droop * (1.15 - .6 * t) * (.7 + random() * .6) + model.droop * .2 + load * .2,
        turn: (random() - .5) * .5, seed: random() * 1000 });
    }
  }
  // Cime : pousses serrées et redressées, sans elles le fût finissait en antenne au-dessus de la couronne.
  for (let i = 0; i < 26; i++) {
    const f = i / 25, t = .83 + .145 * f;
    boughs.push({ t, angle: i * 2.39996 + random() * .5, length: (.012 + (1 - t) * .3) * (.8 + random() * .45), inner: false,
      load: i % 3 ? 0 : laden * (.3 + random() * .4), wide: .5 + random() * .2, lift: .25 + .45 * f + .15 * random(),
      droop: habit.droop * .35, turn: (random() - .5) * .4, seed: random() * 1000 });
  }
  return { boughs, base };
}

// Nappe d'aiguilles d'une branche : deux pans qui retombent de part et d'autre de l'axe.
function leafBough(part, bough, cell, level) {
  const { t, angle, length: L, inner } = bough, ca = Math.cos(angle), sa = Math.sin(angle);
  const half = L * bough.wide * (inner ? 1.25 : 1), rows = inner ? 2 : level.rows, start = part.count;
  const point = at(bough), flip = bough.seed % 1 < .5 ? -1 : 1;
  for (let r = 0; r <= rows; r++) {
    const s = r / rows, [out, y, slide] = point(s);
    // Ombre propre : la ramure est noire près du tronc et sous les étages, plus claire en bout de branche.
    const shade = (inner ? .2 : .3 + .7 * Math.pow(s, 1.1)) * (.72 + .28 * smooth(t, .05, .7));
    for (let c = -1; c <= 1; c++) {
      const x = slide + c * half, fall = Math.abs(c) * half * (.42 + .25 * Math.sin(s * 5 + bough.seed + c));
      part.vertex(ca * out - sa * x, y - fall, sa * out + ca * x,
        (cell[0] + .5 + c * flip * .32) / 2, (cell[1] + .01 + s * .97) / 2, shade * (c ? .92 : 1), ca * .55 - sa * c * .3, .5, sa * .55 + ca * c * .3);
    }
  }
  part.sheet(start, rows, 2);
  if (!level.curtain || inner || L < .03) return;
  // Ramilles pendantes sous l'axe : elles donnent son épaisseur à la branche vue de profil.
  const below = part.count;
  for (let r = 0; r <= rows; r++) {
    const s = r / rows, [out, y, slide] = point(s);
    for (let c = 0; c <= 1; c++) {
      const x = slide + c * half * .2 * flip;
      part.vertex(ca * out - sa * x, y - c * half * .85, sa * out + ca * x, (cell[0] + .5 + c * .3) / 2, (cell[1] + .01 + s * .97) / 2,
        (.2 + .4 * s) * (c ? .75 : 1), ca * .6, .1, sa * .6);
    }
  }
  part.sheet(below, rows, 1);
}

// Courbe d'une branche : écart au tronc, hauteur et dérive latérale pour une abscisse s (0 tronc, 1 pointe).
function at({ t, length: L, lift, droop, turn }) {
  return s => [L * s * (1 - .12 * droop * s), t + L * (lift * s - droop * Math.pow(s, 1.7)), L * turn * s * s * .6];
}

// Ramilles en travers, relevées ou pendantes : elles cassent le plan de la nappe, qui se lisait comme du carton.
function sprigs(part, bough, cell, level) {
  const { t, angle, length: L, inner } = bough, point = at(bough);
  if (inner || L < .04) return;
  for (let i = 0; i < level.sprigs; i++) {
    const s = .38 + .3 * i + .12 * ((bough.seed * (i + 3)) % 1), [out, y, slide] = point(s), side = (i + Math.floor(bough.seed)) % 2 ? 1 : -1;
    const turn = angle + side * (.75 + .3 * ((bough.seed * 7) % 1)), reach = L * (.34 - .08 * i), half = reach * .28;
    const ca = Math.cos(angle), sa = Math.sin(angle), x = ca * out - sa * slide, z = sa * out + ca * slide;
    const dx = Math.cos(turn), dz = Math.sin(turn), rise = reach * (((bough.seed * 13 + i) % 1) - .62), start = part.count;
    const shade = (.35 + .5 * s) * (.72 + .28 * smooth(t, .05, .7));
    for (let r = 0; r <= 1; r++) for (let c = -1; c <= 1; c += 2) {
      part.vertex(x + dx * reach * r - dz * c * half, y + rise * r - Math.abs(c) * half * .35, z + dz * reach * r + dx * c * half,
        (cell[0] + .5 + c * .34) / 2, (cell[1] + .05 + r * .9) / 2, shade, dx * .5, .5, dz * .5);
    }
    part.sheet(start, 1, 1);
  }
}

// Coussins de neige : plusieurs paquets ronds et inégaux posés le long du rameau, épais au milieu, des
// aiguilles restant visibles entre eux (un ruban continu se lisait comme un trait de peinture).
// uv.x : distance au cœur du paquet (0) vers son bord (1), effrité par la matière « forest-snow ».
function snowClump(part, level, random, centre, along, across, thick, surface, shade) {
  const { rings, sides } = level, start = part.count, phase = random() * 50;
  const add = (r, a) => {
    const edge = r / rings, wave = 1 + .24 * Math.sin(a * 2 + phase) + .16 * Math.sin(a * 3 + phase * 2.1);
    const du = Math.cos(a) * along * edge * wave, dv = Math.sin(a) * across * edge * wave;
    const [x, y, z, ca, sa] = surface(centre[0] + du, centre[1] + dv);
    const height = thick * Math.pow(Math.max(0, 1 - edge * edge), .65) * (.82 + .3 * Math.sin(a * 4 + phase * 3) * edge);
    part.vertex(x, y + height + .0012 - thick * .18 * edge, z, edge, 0, shade,
      (ca * Math.cos(a) - sa * Math.sin(a)) * edge * .55, .45, (sa * Math.cos(a) + ca * Math.sin(a)) * edge * .55);
  };
  add(0, 0);
  for (let r = 1; r <= rings; r++) for (let k = 0; k < sides; k++) add(r, k / sides * 6.28318);
  const id = (r, k) => r ? start + 1 + (r - 1) * sides + k % sides : start;
  for (let r = 0; r < rings; r++) for (let k = 0; k < sides; k++) {
    if (r) part.index.push(id(r, k), id(r + 1, k), id(r, k + 1), id(r, k + 1), id(r + 1, k), id(r + 1, k + 1));
    else part.index.push(start, id(1, k + 1), id(1, k));
  }
}

// Paquet seul, rayon 1 et pointe vers +x : dépôts posés sur les rameaux d'un sapin décoré.
export function createSnowClumpGeometry(quality = 'high') {
  const part = new Part(), level = quality === 'low' ? { rings: 1, sides: 6 } : { rings: 2, sides: 9 };
  snowClump(part, level, generator(311), [0, 0], 1, 1, .62, (u, v) => [u, 0, v, 1, 0], 1);
  return assemble([part]);
}

function snowBough(part, bough, level, random) {
  const { angle, length: L, load } = bough, ca = Math.cos(angle), sa = Math.sin(angle), point = at(bough);
  const half = L * bough.wide;
  // Repère du rameau : u en longueurs de branche (abscisse), v écart latéral ; la neige épouse la retombée des pans.
  const surface = (u, v) => {
    const [out, y, slide] = point(clamp(u / L, .04, 1.04)), x = slide + v;
    return [ca * out - sa * x, y - Math.abs(v) * .36, sa * out + ca * x, ca, sa];
  };
  const count = Math.max(1, Math.round(level.clumps * (.35 + .65 * load)));
  for (let i = 0; i < count; i++) {
    // Du milieu vers la pointe ; le cœur de l'arbre reste nu (abrité par les branches du dessus).
    const s = .24 + (i + .15 + random() * .7) / count * .72, swell = Math.sin(Math.PI * clamp(s * .9, .1, .9));
    const along = L * (.27 / count + .04) * (.7 + random() * .7) * (.7 + .5 * load);
    const across = half * (.28 + .34 * load) * (.6 + random() * .7) * (1.15 - .55 * s);
    const thick = Math.min(.021, across * .75 + .003) * (.6 + .8 * load) * swell;
    snowClump(part, level, random, [s * L, (random() - .5) * half * .55], along, Math.max(across, .004), thick, surface, .8 + .2 * smooth(s, .2, .7));
  }
}

function trunkPart(part, base, level, random) {
  const sides = level.trunk, levels = [0, .008, .02, .045, .12, .3, .6, .97], buttress = random() * 6.283, start = part.count;
  levels.forEach((y, r) => {
    const radius = .0165 * Math.pow(1 - y, .85) + .0012 + .012 * Math.max(0, 1 - y / .045) ** 2;
    for (let c = 0; c <= sides; c++) {
      const a = c / sides * 6.28318, foot = 1 + .2 * Math.max(0, 1 - y / .045) * Math.cos(a * 5 + buttress);
      // Sens de parcours inverse : les faces regardent vers l'extérieur.
      part.vertex(Math.cos(a) * radius * foot, y, -Math.sin(a) * radius * foot, c / sides * 2, y * 14, y > base + .04 ? .2 : .85);
    }
  });
  part.sheet(start, levels.length - 1, sides);
}

// Chicots gris sous la couronne : branches basses mortes, privées de lumière.
function deadBranches(part, base, count, random) {
  for (let i = 0; i < count; i++) {
    const y = base * (.35 + .75 * random()) + .02, a = random() * 6.283, reach = .03 + random() * .075, fall = reach * (.15 + random() * .7);
    const ca = Math.cos(a), sa = Math.sin(a), w = .0017, start = part.count;
    part.vertex(-sa * w, y, ca * w, 0, 0, .55); part.vertex(sa * w, y, -ca * w, .2, 0, .55);
    part.vertex(ca * reach, y - fall, sa * reach, .1, 1, .8); part.vertex(0, y + w * 1.6, 0, .1, 0, .8);
    part.index.push(start, start + 1, start + 2, start + 1, start + 3, start + 2, start + 3, start, start + 2);
  }
}

// Assemble les trois groupes (0 aiguilles, 1 bois, 2 neige) en une géométrie indexée.
function assemble(parts) {
  const total = parts.reduce((n, part) => n + part.count, 0), geometry = new THREE.BufferGeometry();
  const position = new Float32Array(total * 3), uv = new Float32Array(total * 2), color = new Float32Array(total * 3);
  const bulge = new Float32Array(total * 3), index = [];
  let offset = 0;
  parts.forEach((part, material) => {
    position.set(part.position, offset * 3); uv.set(part.uv, offset * 2); color.set(part.color, offset * 3); bulge.set(part.bulge, offset * 3);
    geometry.addGroup(index.length, part.index.length, material);
    for (const i of part.index) index.push(i + offset);
    offset += part.count;
  });
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  // Normales gonflées vers l'extérieur de la couronne : la lumière tourne autour de l'arbre comme
  // autour d'un volume, au lieu de s'accrocher à chaque nappe comme à un carton.
  const normal = geometry.attributes.normal, n = new THREE.Vector3();
  for (let i = 0; i < total; i++) {
    n.set(normal.getX(i) * .75 + bulge[i * 3], normal.getY(i) * .75 + bulge[i * 3 + 1], normal.getZ(i) * .75 + bulge[i * 3 + 2]).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geometry;
}

function build(model, quality, crown) {
  const level = LEVELS[quality] ?? LEVELS.high, random = generator(model.seed * 2741 + 77);
  const leaves = new Part(), wood = new Part(), snow = new Part(), cell = BOUGH_CELLS[model.species] ?? BOUGH_CELLS.spruce;
  const { boughs, base } = forestBoughs(model, crown, level.boughs);
  for (const bough of boughs) {
    leafBough(leaves, bough, cell, level);
    sprigs(leaves, bough, cell, level);
    // Des branches délestées restent nues : une charge partout égale faisait des étages tous identiques.
    if (bough.load > .12 && random() > .12) snowBough(snow, bough, level, random);
  }
  // Flèche : pousse terminale dressée, quelques aiguilles et un grumeau de neige qui la penche.
  for (let i = 0; i < 3; i++) leafBough(leaves, { t: .94 + i * .004, angle: i * 2.1, length: .011, wide: 1.1, inner: false, lift: 4.6, droop: 0, turn: 0, seed: i }, cell, { ...level, curtain: false });
  trunkPart(wood, base, level, random);
  deadBranches(wood, base, [2, 5, 8, 3, 10, 6][model.seed % 6], random);
  const geometry = assemble([leaves, wood, snow]);
  // Port de l'arbre : tronc courbé à la base (neige, pente) et cime déjetée, nuls au pied.
  const p = geometry.attributes.position, a = random() * 6.283, bow = (random() - .5) * .07, tip = .01 + random() * .035, b = random() * 6.283;
  for (let i = 0; i < p.count; i++) {
    const y = Math.max(0, p.getY(i)), curve = bow * Math.sin(y * Math.PI), lean = tip * y ** 3;
    p.setXYZ(i, p.getX(i) + Math.cos(a) * curve + Math.cos(b) * lean, p.getY(i), p.getZ(i) + Math.sin(a) * curve + Math.sin(b) * lean);
  }
  geometry.computeBoundingSphere();
  return geometry;
}

// Géométries mises en cache par modèle complet et qualité ; chaque appel reçoit une copie à libérer.
const cache = new Map();
export function createForestTreeGeometry(model, quality, crown) {
  const key = JSON.stringify([model, quality]);
  if (!cache.has(key)) {
    if (cache.size > 100) { const [oldest, geometry] = cache.entries().next().value; geometry.dispose(); cache.delete(oldest); }
    cache.set(key, build(model, quality, crown));
  }
  return cache.get(key).clone();
}
