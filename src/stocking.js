// Chaussette de cheminée tricotée : volume gonflé entre deux profils (talon et cou-de-pied), revers en
// fausse fourrure, motifs portés par les mailles. Sans DOM ; chaque chaussette dépend de son seul identifiant.
import * as THREE from 'three';
import { bump, mix, smooth, srgb } from './props-kit.js';

const TAU = Math.PI * 2;
export const COLUMNS = 72, ROWS = 132; // mailles : tour de jambe, longueur

export function seedOf(text = '') {
  let hash = 2166136261;
  for (const letter of String(text)) hash = Math.imul(hash ^ letter.codePointAt(0), 16777619);
  return (hash >>> 0) % 997 / 7;
}

// Bruit lisse à deux dimensions, périodique en x (tour de la chaussette).
export function ripple(x, y, period, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = smooth(0, 1, x - x0), fy = smooth(0, 1, y - y0);
  const at = (i, j) => bump(((i % period) + period) % period + seed, j * 1.7 + seed * .31);
  const low = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx, high = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
  return (low + (high - low) * fy) * 2 - 1;
}

// Profils (fractions de la hauteur) : arrière x, y ; avant x, y ; demi-épaisseur.
const PROFILE = [
  [-.185, 0, .175, -.012, .07], [-.182, -.2, .168, -.2, .08], [-.168, -.42, .155, -.4, .084], [-.17, -.6, .152, -.53, .088],
  [-.198, -.74, .172, -.63, .094], [-.188, -.87, .222, -.7, .1], [-.1, -.955, .285, -.742, .102], [.05, -.985, .352, -.765, .1],
  [.21, -.99, .425, -.79, .096], [.35, -.982, .485, -.818, .083], [.448, -.955, .512, -.874, .058], [.492, -.918, .494, -.916, .001]
];
export const TOP = -.075; // haut de la maille, sous l'anneau

// point(t, a, out) : surface de la chaussette ; t de l'ouverture (0) à la pointe (1), a l'angle (0 = avant, π = arrière).
export function stockingShape(h, seed) {
  const vary = n => bump(seed, n) * 2 - 1;
  const back = [], front = [], thick = [];
  for (const [bx, by, fx, fy, d] of PROFILE) {
    // Pied plus ou moins tombant, jambe qui penche : aucune n'est droite.
    const y = (by + fy) / 2, foot = smooth(.05, .5, (bx + fx) / 2), bend = .012 * vary(1) * Math.sin(-y * 5);
    const drop = foot * (.022 + .03 * vary(2)), width = 1 + .045 * vary(3);
    back.push(new THREE.Vector3(bx * width + bend, by * .93 + TOP - drop, 0)); front.push(new THREE.Vector3(fx * width + bend, fy * .93 + TOP - drop, 0));
    thick.push(new THREE.Vector3(d * (1 + .1 * vary(4)), 0, 0));
  }
  const curves = [back, front, thick].map(points => new THREE.CatmullRomCurve3(points, false, 'centripetal'));
  const b = new THREE.Vector3(), f = new THREE.Vector3(), d = new THREE.Vector3();
  return (t, a, out) => {
    curves[0].getPoint(t, b); curves[1].getPoint(t, f); curves[2].getPoint(t, d);
    const cos = Math.cos(a), sin = Math.sin(a), end = 1 - smooth(.86, .99, t), start = smooth(.02, .16, t);
    // Section un peu plus carrée qu'une ellipse : deux pans cousus, gonflés par ce qu'ils contiennent.
    const cx = Math.sign(cos) * Math.abs(cos) ** .86, turn = a / TAU;
    // Creux larges, puis plis d'affaissement en travers de la cheville, plus marqués sur le cou-de-pied.
    let push = .024 * ripple(turn * 5, t * 6, 5, seed) + .012 * ripple(turn * 11, t * 15, 11, seed + 9);
    const ankle = Math.exp(-(((t - .4 - .03 * vary(5)) / .13) ** 2)), slant = t * 62 + 2.2 * ripple(turn * 4, t * 5, 4, seed + 4) + seed;
    push += .0125 * ankle * (Math.sin(slant) ** 3) * (.35 + .65 * smooth(-.5, .7, cos));
    push += .011 * Math.sin(a * 5 + seed + 3 * ripple(turn * 3, t * 4, 3, seed + 2)) * (1 - smooth(.12, .4, t));
    push += .007 * (1 - ankle) * smooth(.3, .5, t) * Math.sin(t * 38 + 3 * ripple(turn * 3, t * 4, 3, seed + 7)) ** 3;
    push *= end * start;
    out.fold = push; // creux négatifs : ils s'assombrissent
    const grow = 1 + push / .17, z = sin * d.x * (sin > 0 ? 1.18 : .82) + push * sin * 1.3;
    out.set(((b.x + f.x) / 2 + (f.x - b.x) / 2 * cx * grow) * h, ((b.y + f.y) / 2 + (f.y - b.y) / 2 * cx * grow) * h, z * h);
    return out;
  };
}

// Ombre au creux des plis et sous le revers, portée par les sommets (la carte des ombres est trop large pour elle).
function shadeFolds(geometry, columns, rows, place) {
  const color = [], p = new THREE.Vector3();
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
    place(i % columns / columns, j / rows, p);
    const level = (.6 + .5 * smooth(-.022, .014, p.fold)) * (.5 + .5 * smooth(.11, .19, j / rows));
    color.push(level, level * (.97 + .03 * level), level * (.96 + .04 * level));
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return geometry;
}

// Grille fermée en u (tour) : normales soudées à la couture, sans trait visible.
export function tube(columns, rows, place, { flip = false } = {}) {
  const position = [], uv = [], index = [], p = new THREE.Vector3(), wide = columns + 1;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
    place(i % columns / columns, j / rows, p); position.push(p.x, p.y, p.z); uv.push(i / columns, 1 - j / rows);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const a = j * wide + i, b = a + 1, c = a + wide, d = c + 1;
    index.push(...(flip ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index); geometry.computeVertexNormals();
  const normal = geometry.attributes.normal, n = new THREE.Vector3();
  for (let j = 0; j <= rows; j++) {
    const a = j * wide, b = a + columns;
    n.set(normal.getX(a) + normal.getX(b), normal.getY(a) + normal.getY(b), normal.getZ(a) + normal.getZ(b)).normalize();
    normal.setXYZ(a, n.x, n.y, n.z); normal.setXYZ(b, n.x, n.y, n.z);
  }
  return geometry;
}

// Une maille de jersey : deux brins en V. x, y dans la maille (0…1, y vers le bas) → relief 0…1 du fil.
function stitch(x, y) {
  const side = Math.abs(x - .5), across = (side - .25) / .26, row = (y + side * 1.25) % 1;
  return Math.sqrt(Math.max(0, 1 - across * across)) * (.42 + .58 * Math.sin(row * Math.PI) ** .7);
}

let relief = null;
// Relief du tricot : 4 × 4 mailles répétées, partagées par toutes les chaussettes.
function reliefMap() {
  const size = 128, cell = size / 4;
  if (!relief) {
    const at = (x, y) => stitch(((x + size) % cell + .5) / cell, 1 - ((y + size) % cell + .5) / cell), n = new THREE.Vector3();
    relief = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      n.set((at(x - 1, y) - at(x + 1, y)) * 2.4, (at(x, y - 1) - at(x, y + 1)) * 2.4, 1).normalize();
      relief.set([(n.x + 1) * 127.5, (n.y + 1) * 127.5, (n.z + 1) * 127.5, 255], (y * size + x) * 4);
    }
  }
  return texture(relief, size, size, false);
}

function texture(data, width, height, color = true) {
  const map = new THREE.DataTexture(data, width, height);
  if (color) map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true; map.anisotropy = 8; map.needsUpdate = true;
  return map;
}

// Flocon nordique sur 17 mailles : bras droits, diagonales et chevrons.
function flake(x, y) {
  const a = Math.abs(x), b = Math.abs(y), far = Math.max(a, b), near = Math.min(a, b);
  if (far > 8) return false;
  return near === 0 && far !== 1 || a === b && far < 7 && far > 0 || near === 1 && (far === 7 || far === 4) || near === 2 && far === 6;
}

// Teinte tricotée de la maille (colonne, rang) : 0 = laine, 1 = motif, 2 = renfort du talon et de la pointe.
export function stitchTone(pattern, column, row, seed) {
  const fromBack = Math.min(column, COLUMNS - 1 - column) / COLUMNS, s = row / ROWS;
  // Talon en quartier : large au milieu, il se resserre vers le mollet et la semelle.
  if (s > .885 || fromBack < .205 - 1.45 * Math.abs(s - .5)) return 2;
  const half = COLUMNS / 2, face = (column % half) - half / 2;
  if (pattern === 'striped') return (row + Math.floor(bump(seed, 6) * 6)) % 16 < 6 ? 1 : 0;
  if (pattern === 'dotted') {
    const y = row % 13, shift = Math.floor(row / 13) % 2 * 6, x = (column + shift) % 12, dx = Math.abs(x - 5.5), dy = Math.abs(y - 5) * .8;
    return dx * dx + dy * dy < 4.6 ? 1 : 0;
  }
  if (pattern === 'flake') {
    if (flake(face, Math.round((row - 41) * .76))) return 1;
    if (row === 24 || row === 58 || row === 86 || row === 104) return column % 2;
    return 0;
  }
  return 0;
}

function knitMap(p, seed) {
  const cw = 16, ch = 10, width = COLUMNS * cw, height = ROWS * ch, data = new Uint8Array(width * height * 4);
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const wool = rgb(p.color), light = mix(rgb(p.cuffColor), [120, 96, 70], .1);
  const heel = p.pattern === 'striped' || p.pattern === 'flake' ? light : mix(wool, light, .16), tones = [wool, light, heel];
  const cell = Float32Array.from({ length: cw * ch }, (_, i) => stitch((i % cw + .5) / cw, (Math.floor(i / cw) + .5) / ch));
  // Chaque maille a sa nuance : fil chiné, tension inégale, usure large.
  const tone = new Uint8Array(COLUMNS * ROWS), shade = new Float32Array(COLUMNS * ROWS);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLUMNS; c++) {
    tone[r * COLUMNS + c] = stitchTone(p.pattern, c, r, seed);
    shade[r * COLUMNS + c] = 1 + .16 * (bump(c + seed, r) - .5) + .07 * (bump(r + seed, 3) - .5) + .1 * ripple(c / 9, r / 9, 8, seed);
  }
  // Tables : un million et demi de points, sans sinus ni puissance à chaque fois.
  const fibres = Float32Array.from({ length: 4093 }, (_, i) => .92 + .16 * bump(i, seed)), curve = Float32Array.from({ length: 1500 }, (_, i) => (i / 1000) ** .6);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const c = Math.floor(x / cw), sx = x % cw, side = Math.abs((sx + .5) / cw - .5);
    // La couleur suit le V de la maille : le bord d'un motif est en dents, comme un vrai jacquard.
    const r = Math.min(ROWS - 1, Math.floor(y / ch + side * 1.25)), i = r * COLUMNS + c, color = tones[tone[i]];
    const fibre = fibres[(x * 1031 + y * 2203 + (x * y) % 977) % 4093], k = (.34 + .7 * cell[(y % ch) * cw + sx]) * shade[i] * fibre;
    const at = ((height - 1 - y) * width + x) * 4;
    const level = curve[Math.min(1499, k * 1000 | 0)];
    for (let n = 0; n < 3; n++) data[at + n] = Math.min(255, color[n] * level);
    data[at + 3] = 255;
  }
  return texture(data, width, height);
}

// Avancée régulière le long du pied : des mailles de même hauteur partout.
function evenly(place) {
  const p = new THREE.Vector3(), q = new THREE.Vector3(), table = [0], steps = 160;
  for (let i = 1; i <= steps; i++) {
    let length = 0;
    for (let k = 0; k < 4; k++) length += place((i - 1) / steps, k * TAU / 4 + .4, p).distanceTo(place(i / steps, k * TAU / 4 + .4, q));
    table.push(table[i - 1] + length);
  }
  return s => {
    const goal = Math.min(1, Math.max(0, s)) * table[steps]; let i = 1;
    while (i < steps && table[i] < goal) i++;
    return (i - 1 + (goal - table[i - 1]) / (table[i] - table[i - 1])) / steps;
  };
}

// Revers : la fourrure monte à l'extérieur, passe l'ouverture et redescend dedans. w : 0 (bas dehors) … 1 (dedans).
function cuffShape(h, seed, skin) {
  const middle = new THREE.Vector3(), other = new THREE.Vector3(), away = new THREE.Vector3();
  return (u, w, out) => {
    const s = w < .6 ? .122 * (1 - w / .6) : w < .76 ? 0 : .09 * (w - .76) / .24, a = Math.PI + u * TAU;
    skin(s, a, out); skin(s, a + Math.PI, other); middle.lerpVectors(out, other, .5);
    away.subVectors(out, middle).setY(0).normalize();
    const lump = .6 * ripple(u * 13, w * 7, 13, seed + 21) + 1.1 * ripple(u * 5, w * 2, 5, seed + 26), lip = Math.min(1, Math.max(0, (w - .6) / .16));
    const outer = w < .6 ? .042 * Math.min(1, w / .05) ** .5 * (.74 + .34 * Math.sin(Math.min(1, w / .6) * Math.PI)) : THREE.MathUtils.lerp(.033, -.012, lip);
    out.addScaledVector(away, (outer + .007 * lump * (w < .7 ? 1 : .3)) * h);
    // Bord bas ondulé, haut arrondi, ouverture qui pend du côté opposé à la ganse.
    out.y += h * ((w < .12 ? .012 * ripple(u * 7, 1, 7, seed + 30) : 0) + (w > .5 ? .018 * Math.sin(Math.PI * Math.min(1, Math.max(0, (w - .5) / .36))) : 0)
      - .018 * smooth(-.2, .2, out.x / h) * smooth(0, .4, w));
    return out;
  };
}

let fleece = null;
// Duvet du revers : touffes courtes et mèches, en gris (la teinte vient du matériau) et en relief.
function fleeceMaps() {
  const size = 256;
  if (!fleece) {
    const height = new Float32Array(size * size), n = new THREE.Vector3(), at = (x, y) => height[((y + size) % size) * size + (x + size) % size];
    const wrap = (x, y, cells, seed) => { // bruit raccordable dans les deux sens
      const v = y / size, t = smooth(.75, 1, v);
      return ripple(x / size * cells, v * cells, cells, seed) * (1 - t) + ripple(x / size * cells, (v - 1) * cells, cells, seed) * t;
    };
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const bend = 5 * wrap(x, y, 8, 3);
      height[y * size + x] = .5 + .3 * wrap(x + bend, y - bend, 22, 5) + .3 * wrap(x - bend * 2, y + bend, 61, 8);
    }
    const color = new Uint8Array(size * size * 4), normal = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4, k = 255 * Math.min(1, .52 + .5 * at(x, y));
      n.set((at(x - 1, y) - at(x + 1, y)) * 2.6, (at(x, y - 1) - at(x, y + 1)) * 2.6, 1).normalize();
      color.set([k, k * .985, k * .96, 255], i); normal.set([(n.x + 1) * 127.5, (n.y + 1) * 127.5, (n.z + 1) * 127.5, 255], i);
    }
    fleece = { color, normal };
  }
  const maps = { map: texture(fleece.color, size, size), normalMap: texture(fleece.normal, size, size, false) };
  for (const map of Object.values(maps)) map.repeat.set(8, 3);
  return maps;
}

// Poils : fines lames effilées et courbées, réunies en une géométrie. each(i) → { at, normal, lay, length, width, color }.
function strands(count, sections, each) {
  const position = [], normal = [], color = [], index = [], p = new THREE.Vector3(), side = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const hair = each(i), start = position.length / 3;
    side.crossVectors(hair.lay, hair.normal).addScaledVector(hair.normal, bump(i, 71) - .5).normalize();
    for (let k = 0; k <= sections; k++) {
      const t = k / sections, half = hair.width * (1 - .85 * t) / 2, tone = .72 + .38 * t;
      // La mèche part dressée puis se couche.
      d.copy(hair.normal).multiplyScalar(t * (1 - .45 * t)).addScaledVector(hair.lay, t * t * 1.15 + .2 * t);
      p.copy(hair.at).addScaledVector(d, hair.length);
      for (const way of k === sections ? [0] : [-1, 1]) {
        position.push(p.x + side.x * half * way, p.y + side.y * half * way, p.z + side.z * half * way);
        normal.push(hair.normal.x, hair.normal.y, hair.normal.z); color.push(hair.color.r * tone, hair.color.g * tone, hair.color.b * tone);
      }
      if (k < sections - 1) index.push(start + 2 * k, start + 2 * k + 1, start + 2 * k + 2, start + 2 * k + 1, start + 2 * k + 3, start + 2 * k + 2);
      else if (k < sections) index.push(start + 2 * k, start + 2 * k + 1, start + 2 * k + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, values] of Object.entries({ position, normal, color })) geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, 3));
  return geometry.setIndex(index);
}

// Les poils s'éclairent comme la surface qui les porte, vus des deux côtés : la normale n'est pas retournée.
function hairMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, side: THREE.DoubleSide });
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal = normalize( vNormal );\nnonPerturbedNormal = normal;');
  };
  material.customProgramCacheKey = () => 'stocking-hair';
  return material;
}

// Poils posés sur une surface shape(u, w, out) ; pick(i) → [u, w, couleur].
function growOn(shape, count, sections, seed, { length, width, fall }, pick) {
  const at = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), normal = new THREE.Vector3(), lay = new THREE.Vector3();
  return strands(count, sections, i => {
    const [u, w, color] = pick(i), r = n => bump(i * .731 + seed, n) * 2 - 1;
    shape(u, w, at); shape(u + .004, w, a).sub(at); shape(u, w + .006, b).sub(at);
    normal.crossVectors(b, a).normalize();
    lay.set(r(1), r(2) - fall, r(3)).addScaledVector(normal, -.2).normalize();
    return { at, normal, lay, length: length * (.55 + .65 * Math.abs(r(4))), width: width * (.7 + .3 * r(5)), color };
  });
}

export function layStocking(group, p, seed) {
  const h = p.height, place = stockingShape(h, seed);
  // Chacune tourne et penche un peu autour de son anneau.
  const hung = new THREE.Group(), lean = new THREE.Group(); hung.position.x = -.18 * h; lean.position.x = .18 * h;
  hung.rotation.set(0, .3 * (bump(seed, 12) - .5), .07 * (bump(seed, 13) - .5));
  hung.add(lean); group.add(hung);
  const add = (geometry, material) => {
    const object = new THREE.Mesh(geometry, material); object.castShadow = object.receiveShadow = true; lean.add(object); return object;
  };
  const along = evenly(place), wool = knitMap(p, seed), normalMap = reliefMap();
  normalMap.repeat.set(COLUMNS / 4, ROWS / 4);
  // Lueur propre légère (chaussette à contre-jour du feu), teintée par la maille ; photo-look.js reconnaît ces valeurs.
  const knit = new THREE.MeshPhysicalMaterial({ map: wool, normalMap, normalScale: new THREE.Vector2(.9, .9), roughness: 1,
    emissive: 0xffffff, emissiveMap: wool, emissiveIntensity: .1, sheen: .35, sheenRoughness: .7, sheenColor: srgb(p.color).lerp(new THREE.Color(1, .9, .8), .3) });
  // Couture à l'arrière : u = 0 au talon.
  const leg = (u, v, out) => place(along(v), Math.PI + u * TAU, out);
  knit.vertexColors = true;
  add(shadeFolds(tube(COLUMNS, 78, leg), COLUMNS, 78, leg), knit);
  const cuff = cuffShape(h, seed, (v, a, out) => place(along(v), a, out)), maps = fleeceMaps(), tint = srgb(p.cuffColor).lerp(srgb('#b89a78'), .12);
  add(tube(COLUMNS, 20, cuff), new THREE.MeshPhysicalMaterial({ ...maps, color: tint, roughness: 1, emissive: tint, emissiveMap: maps.map,
    emissiveIntensity: .1, sheen: .5, sheenRoughness: .8, sheenColor: tint }));
  const hair = hairMaterial(), shade = new THREE.Color();
  add(growOn(cuff, 2900, 2, seed, { length: .024 * h, width: .0024 * h, fall: .5 }, i => {
    // Plus serrés aux bords, là où le contour se voit.
    const edge = bump(i, 41), w = edge < .25 ? .1 * bump(i, 42) : edge < .5 ? .52 + .2 * bump(i, 42) : .72 * bump(i, 42);
    return [bump(i + seed, 43), w, shade.copy(tint).multiplyScalar(.82 + .25 * bump(i, 44))];
  }), hair);
  // Peluche de la laine : quelques brins fins, visibles surtout en contour.
  const tones = [srgb(p.color), tint, p.pattern === 'striped' || p.pattern === 'flake' ? tint : srgb(p.color)];
  add(growOn(leg, 800, 1, seed + 5, { length: .013 * h, width: .0016 * h, fall: 0 }, i => {
    const u = bump(i + seed, 51), v = .13 + .85 * bump(i + seed, 52);
    return [u, v, shade.copy(tones[p.pattern === 'plain' ? 0 : stitchTone(p.pattern, Math.floor(u * COLUMNS), Math.floor(v * ROWS), seed)]).multiplyScalar(1.15)];
  }), hair);
  add(strapGeometry(h), new THREE.MeshStandardMaterial({ color: srgb(p.color).lerp(srgb('#2a1a12'), .3), roughness: .95, normalMap: twillMap() }));
}

// Ganse : ruban plié en deux qui passe dans l'anneau et s'enfonce dans l'ouverture, cousu contre la paroi arrière.
function strapGeometry(h) {
  const loop = new THREE.CatmullRomCurve3([[-.15, .012], [-.07, .016], [-.018, .013], [.008, .008], [.013, 0], [.007, -.009], [-.02, -.014], [-.07, -.012], [-.15, -.01]]
    .map(([y, z]) => new THREE.Vector3(0, y * h, z * h)));
  const tangent = new THREE.Vector3(), across = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const geometry = tube(4, 40, (u, v, out) => {
    const [x, side] = across[Math.round(u * 4) % 4];
    loop.getPointAt(v, out); loop.getTangentAt(v, tangent);
    const thick = .0028 * h * side;
    out.x += (-.172 + .0175 * x * (1 - .12 * Math.sin(v * 9))) * h; out.y += tangent.z * thick; out.z -= tangent.y * thick;
  }).toNonIndexed();
  geometry.computeVertexNormals();
  return geometry;
}

let twill = null;
function twillMap() {
  const size = 64;
  twill ??= Uint8Array.from({ length: size * size * 4 }, (_, i) => {
    const x = (i >> 2) % size, y = (i >> 2) / size | 0, slope = Math.cos((x + y * 2) / size * TAU * 8) * .5;
    return [127.5 + slope * 90, 127.5 + slope * 70, 215, 255][i & 3];
  });
  const map = texture(twill, size, size, false); map.repeat.set(4, 5);
  return map;
}
