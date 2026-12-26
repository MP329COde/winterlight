// Tracé automatique sans aucun modèle : couleurs, netteté et formes lues dans les pixels. Module pur.
// Il propose ; l'utilisateur déplace, supprime ou ajoute s'il le souhaite.
import { blobs, decompose } from './decompose.js';
import { detectSegments } from './segments.js';
import { cut } from './wand.js';

const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const hex = rgb => `#${rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y1]];
const quad = ([x0, y0, x1, y1]) => [[x0, y1], [x0, y0], [x1, y0], [x1, y1]];
const clamp = (v, low = 2, high = 998) => Math.round(Math.min(high, Math.max(low, v)));

// Classe de chaque pixel : neige, ciel (relié au bord haut et lisse), lumière chaude.
export function classify({ data, width, height }) {
  const size = width * height, lum = new Float32Array(size), snow = new Uint8Array(size), warm = new Uint8Array(size), smooth = new Uint8Array(size), sky = new Uint8Array(size);
  for (let i = 0; i < size; i++) lum[i] = data[i * 3] * .2126 + data[i * 3 + 1] * .7152 + data[i * 3 + 2] * .0722;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = y * width + x, r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2];
    snow[i] = lum[i] > 120 && b >= r - 5 && b - r < 70 ? 1 : 0;
    warm[i] = r > 150 && g > 90 && r - b > 55 && g - b > 20 ? 1 : 0;
    smooth[i] = Math.abs(lum[i] - lum[Math.min(size - 1, i + 2)]) + Math.abs(lum[i] - lum[Math.min(size - 1, i + 2 * width)]) < 14 ? 1 : 0;
  }
  const open = i => smooth[i] && lum[i] > 70 && !warm[i];
  const stack = [];
  for (let x = 0; x < width; x++) if (open(x)) { sky[x] = 1; stack.push(x); }
  while (stack.length) {
    const i = stack.pop(), x = i % width;
    for (const n of [x ? i - 1 : -1, x + 1 < width ? i + 1 : -1, i + width, i - width]) if (n >= 0 && n < size && !sky[n] && open(n) && n < size * .75) { sky[n] = 1; stack.push(n); }
  }
  return { lum, snow, warm, smooth, sky };
}

// Intérieur : presque pas de ciel relié en haut, et un haut d'image chaud (plafond).
function indoors(image, k) {
  const { data, width, height } = image, top = width * Math.round(height * .15);
  let sky = 0, wood = 0;
  for (let i = 0; i < top; i++) { sky += k.sky[i]; if (data[i * 3] > data[i * 3 + 2] + 25) wood++; }
  return sky / top < .25 && wood / top > .4;
}

// Vitres voisines réunies : le plus grand groupe est la maison.
function cluster(windows) {
  const groups = windows.map(w => ({ box: [...w], members: [w], area: (w[2] - w[0]) * (w[3] - w[1]) }));
  const near = (a, b) => a[0] - 90 < b[2] && b[0] - 90 < a[2] && a[1] - 90 < b[3] && b[1] - 90 < a[3];
  for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) {
    const a = groups[i], b = groups[j];
    if (!near(a.box, b.box)) continue;
    a.box = [Math.min(a.box[0], b.box[0]), Math.min(a.box[1], b.box[1]), Math.max(a.box[2], b.box[2]), Math.max(a.box[3], b.box[3])];
    a.members.push(...b.members); a.area += b.area;
    groups.splice(j, 1); j = i;
  }
  return groups.sort((a, b) => b.area - a.area)[0];
}

// Teinte médiane d'une zone, hors lumières et neige.
function tint(image, k, [x0, y0, x1, y1]) {
  const { data, width, height } = image, r = [], g = [], b = [];
  for (let y = Math.round(y0 / 1000 * height); y < y1 / 1000 * height; y += 3) for (let x = Math.round(x0 / 1000 * width); x < x1 / 1000 * width; x += 3) {
    const i = y * width + x;
    if (i >= width * height || k.warm[i] || k.snow[i] || k.sky[i]) continue;
    r.push(data[i * 3]); g.push(data[i * 3 + 1]); b.push(data[i * 3 + 2]);
  }
  return r.length > 8 ? [median(r), median(g), median(b)] : null;
}

// Toit lu sur les arêtes : la plus longue montante et la plus longue descendante au-dessus des vitres font
// un pignon ; à défaut, la plus longue presque droite fait un toit à une pente.
function roofFromEdges(image, [x0, x1], wy0, wy1) {
  const { data, width, height } = image, gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) gray[i] = (data[i * 3] * 3 + data[i * 3 + 1] * 6 + data[i * 3 + 2]) / 10 | 0;
  const edges = detectSegments({ data: gray, width, height }, { minLength: width * .03 }).map(([a, b]) => {
    const [p, q] = [a, b].map(([x, y]) => [x / width * 1000, y / height * 1000]).sort((m, n) => m[0] - n[0]);
    return { p, q, angle: Math.atan2((q[1] - p[1]) * height / 1000, (q[0] - p[0]) * width / 1000) * 180 / Math.PI, length: Math.hypot(q[0] - p[0], (q[1] - p[1]) * .5625), mid: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] };
  }).filter(e => e.mid[0] > x0 && e.mid[0] < x1 && e.mid[1] < wy0 + (wy1 - wy0) * .25 && e.mid[1] > wy0 - (wy1 - wy0) * .9);
  const longest = list => list.sort((a, b) => b.length - a.length)[0];
  const rise = longest(edges.filter(e => e.angle < -15 && e.angle > -60)), fall = longest(edges.filter(e => e.angle > 15 && e.angle < 60));
  const slope = e => (e.q[1] - e.p[1]) / (e.q[0] - e.p[0]), at = (e, x) => e.p[1] + slope(e) * (x - e.p[0]);
  if (rise && fall && rise.mid[0] < fall.mid[0]) {
    const apex = (fall.p[1] - rise.p[1] + slope(rise) * rise.p[0] - slope(fall) * fall.p[0]) / (slope(rise) - slope(fall));
    const eave = e => Math.min(wy1 - 40, e);
    if (apex > x0 && apex < x1) return [[x0, clamp(eave(at(rise, x0)))], [Math.round(apex), clamp(at(rise, apex))], [x1, clamp(eave(at(fall, x1)))]];
  }
  const flat = longest(edges.filter(e => Math.abs(e.angle) <= 20 && e.mid[1] < wy0));
  const one = flat ?? longest([rise, fall].filter(Boolean));
  if (!one || one.length < (x1 - x0) * .25) return null;
  return [[x0, clamp(Math.min(wy0 - 10, at(one, x0)))], [x1, clamp(Math.min(wy0 - 10, at(one, x1)))]];
}

// Extérieur : la maison part des vitres chaudes ; sa silhouette donne murs et toit ; le reste se lit autour.
function exterior(image, k) {
  const { windows, lights } = decompose(image);
  // Une tache basse et très large est un sol éclairé, pas une vitre.
  const lit = windows.filter(w => w[3] < 860 && w[1] > 80 && !(w[2] - w[0] > (w[3] - w[1]) * 2.2 && w[1] > 700));
  const home = lit.length ? cluster(lit) : null;
  if (!home) return [];
  const [wx0, wy0, wx1, wy1] = home.box, wide = wx1 - wx0, tall = wy1 - wy0;
  const x0 = clamp(wx0 - wide * .3 - 20), x1 = clamp(wx1 + wide * .3 + 20), top = clamp(wy0 - tall * .55 - 30), ground = clamp(wy1 + 15);
  // Silhouette détourée dans ce cadre ; à défaut (ou trop maigre), un pignon simple.
  const found = cut(image, [x0, top, x1, ground]);
  let roofline = null;
  if (found && (found.box[2] - found.box[0]) > (x1 - x0) * .6) {
    const inside = (x, y) => { let hit = false; const p = found.polygon; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit; return hit; };
    roofline = [];
    for (let n = 0; n <= 12; n++) {
      const x = Math.min(found.box[2] - 1, Math.max(found.box[0] + 1, found.box[0] + (found.box[2] - found.box[0]) * n / 12));
      let y = found.box[1];
      while (y < ground && !inside(x, y)) y += 4;
      // Jamais sous le haut des vitres de la colonne.
      const over = home.members.filter(w => x >= w[0] - 5 && x <= w[2] + 5).map(w => w[1] - 15);
      roofline.push([Math.round(x), Math.round(Math.min(y, ground - 60, ...over))]);
    }
    // Pointes isolées (sapins mêlés à la silhouette) rabotées par une médiane glissante.
    roofline = roofline.map((p, i) => [p[0], median(roofline.slice(Math.max(0, i - 1), i + 2).map(q => q[1]))]);
  }
  if (!roofline) { const eave = clamp(wy0 - 20); roofline = [[x0, eave + 40], [Math.round((x0 + x1) / 2), top], [x1, eave + 40]]; }
  roofline = roofFromEdges(image, [roofline[0][0], roofline.at(-1)[0]], wy0, wy1) ?? roofline;
  const left = roofline[0][0], right = roofline.at(-1)[0];
  const shapes = [];
  // Murs : un à trois corps selon la teinte, sombre ou bois.
  const parts = [0, 1, 2].map(n => { const a = left + (right - left) * n / 3, b = left + (right - left) * (n + 1) / 3, rgb = tint(image, k, [a, wy0, b, wy1]) ?? [110, 80, 58]; return { a, b, rgb, dark: rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722 < 40 && rgb[0] - rgb[2] < 22 }; });
  const runs = [];
  for (const part of parts) { const last = runs.at(-1); if (last && last.dark === part.dark) last.b = part.b; else runs.push({ ...part }); }
  for (const run of runs) {
    const above = roofline.filter(p => p[0] > run.a + 1 && p[0] < run.b - 1), height = x => { const i = Math.max(0, roofline.findIndex(p => p[0] >= x) - 1), a = roofline[i], b = roofline[i + 1] ?? a; return Math.round(a[1] + (b[1] - a[1]) * (b[0] === a[0] ? 0 : (x - a[0]) / (b[0] - a[0]))); };
    shapes.push({ kind: 'volume', material: run.dark ? 'black' : 'wood', color: hex(run.rgb), points: [[Math.round(run.a), ground], [Math.round(run.a), height(run.a)], ...above, [Math.round(run.b), height(run.b)], [Math.round(run.b), ground]] });
  }
  shapes.push({ kind: 'roof', points: [...roofline.map(([x, y]) => [x, clamp(y - 14)]), ...[...roofline].reverse().map(([x, y]) => [x, clamp(y + 16)])] });
  for (const [a, b, c, d] of merged(home.members, 16).slice(0, 14)) shapes.push({ kind: 'window', cols: clamp(Math.round((c - a) / 35), 1, 6), rows: clamp(Math.round((d - b) / 90), 1, 4), points: quad([a, b, c, d]) });
  // Terrasse sous les vitres.
  shapes.push({ kind: 'deck', points: box(clamp(left - 15), ground, clamp(right + 15), clamp(ground + 75)) });
  // Guirlandes : les ampoules alignées près de la maison, par bandes de hauteur.
  const near = lights.filter(([x, y]) => x > left - 40 && x < right + 40 && y > wy0 - 40 && y < ground + 80).sort((a, b) => a[1] - b[1]);
  const bands = [];
  for (const p of near) { const last = bands.at(-1); if (last && p[1] - last.at(-1)[1] < 14) last.push(p); else bands.push([p]); }
  for (const band of bands.filter(b => b.length >= 6).slice(0, 4)) {
    const sorted = band.sort((a, b) => a[0] - b[0]);
    if (sorted.at(-1)[0] - sorted[0][0] < 80) continue;
    const step = Math.max(1, Math.floor(sorted.length / 7));
    shapes.push({ kind: 'garland', colors: 'warm', points: sorted.filter((_, i) => i % step === 0 || i === sorted.length - 1) });
  }
  return [...shapes, ...trees(image, k, left, right, ground), ...lake(image, k, ground)];
}

// Sapins : de part et d'autre de la maison, les colonnes sombres qui montent haut.
function trees(image, k, left, right, ground) {
  const { width, height } = image, found = [];
  for (let x0 = 0; x0 < 1000; x0 += 65) {
    const x1 = x0 + 65;
    if (x1 > left - 10 && x0 < right + 10) continue;
    let top = null, bottom = null;
    for (let v = 20; v < 900; v += 10) {
      const y = Math.round(v / 1000 * height);
      let dark = 0, all = 0;
      for (let x = Math.round(x0 / 1000 * width); x < Math.min(width, x1 / 1000 * width); x += 2) { const i = y * width + x; all++; if (!k.sky[i] && !k.snow[i] && !k.warm[i] && k.lum[i] < 100) dark++; }
      if (dark > all * .3) { top ??= v; bottom = v; }
    }
    if (top !== null && top < 400 && bottom - top > 180) found.push({ kind: 'tree', tree: 'fir', points: box(clamp(x0 + 5), top, clamp(x1 - 5), clamp(Math.min(bottom, ground + 60))) });
  }
  return found.slice(0, 10);
}

// Lac : la glace est nettement plus sombre que la neige. Par colonne, on remonte depuis le bas tant
// qu'elle domine.
function lake(image, k, ground) {
  const { width, height } = image, low = [];
  for (let i = Math.floor(height * .6) * width; i < width * height; i += 7) low.push(k.lum[i]);
  const snow = low.sort((a, b) => a - b)[Math.floor(low.length * .8)];
  const wet = (x, v) => k.lum[Math.min(height - 1, Math.round(v / 1000 * height)) * width + x] < snow * .72;
  const edge = [];
  for (let n = 0; n <= 10; n++) {
    const x = Math.min(width - 1, Math.round(n / 10 * width));
    let top = null;
    for (let v = 940; v > ground + 40; v -= 20) {
      let hit = 0;
      for (let step = 0; step < 60; step += 6) if (wet(x, v + step - 10)) hit++;
      if (hit < 6) { if (top !== null) break; if (v < 880) break; } else top = v;
    }
    if (top !== null) edge.push([clamp(n * 100), clamp(top)]);
  }
  // Une flaque d'ombre étroite n'est pas un lac.
  if (edge.length < 4 || edge.at(-1)[0] - edge[0][0] < 500) return [];
  return [{ kind: 'water', points: [...edge, [edge.at(-1)[0], 998], [edge[0][0], 998]] }];
}

// Vitres voisines réunies en une seule grande baie (un pignon vitré est lu carreau par carreau).
function merged(boxes, gap) {
  const out = boxes.map(b => [...b]);
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < out.length; i++) for (let j = out.length - 1; j > i; j--) {
      const a = out[i], b = out[j];
      if (Math.min(a[2], b[2]) + gap < Math.max(a[0], b[0]) || Math.min(a[3], b[3]) + gap < Math.max(a[1], b[1])) continue;
      out[i] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]; out.splice(j, 1); changed = true;
    }
  }
  return out;
}

// Intérieur : sans modèle, on lit les grandes baies claires, les poutres sombres et le sapin ; les
// meubles restent à poser à la main.
function interior(image, k) {
  const { data, width, height } = image, size = width * height, bright = new Uint8Array(size), green = new Uint8Array(size);
  for (let i = 0; i < size; i++) {
    const r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2];
    bright[i] = k.lum[i] > 150 && b >= r - 12 ? 1 : 0;
    // Un sapin décoré : verts jaunis par ses lumières, et très grenu (jamais lisse comme un mur).
    green[i] = g >= r * .7 && g > b + 14 && k.lum[i] < 160 && !k.smooth[i] ? 1 : 0;
  }
  const to = ([x0, y0, x1, y1]) => [x0 / width, y0 / height, x1 / width, y1 / height].map(v => clamp(v * 1000));
  const panes = blobs(bright, width, height, size * .006).filter(({ area, box: [x0, y0, x1, y1] }) => y0 < height * .7 && area / ((x1 - x0) * (y1 - y0)) > .5).map(item => to(item.box));
  const shapes = merged(panes, 40).slice(0, 8)
    .map(([a, b, c, d]) => { return { kind: 'window', cols: clamp(Math.round((c - a) / 60), 1, 6), rows: clamp(Math.round((d - b) / 150), 1, 4), points: quad([a, b, c, d]) }; });
  // Bouche les trous entre rameaux et boules avant de chercher la masse.
  const thick = new Uint8Array(size);
  for (let y = 3; y < height - 3; y++) for (let x = 3; x < width - 3; x++) { const i = y * width + x; let n = 0; for (let dy = -3; dy <= 3; dy += 3) for (let dx = -3; dx <= 3; dx += 3) n += green[i + dy * width + dx]; thick[i] = n >= 3 ? 1 : 0; }
  const fir = blobs(thick, width, height, size * .008).filter(({ box: [x0, y0, x1, y1] }) => (y1 - y0) > (x1 - x0)).sort((a, b) => b.area - a.area).slice(0, 2);
  for (const item of fir) { const [a, b, c, d] = to(item.box); shapes.push({ kind: 'tree', tree: 'fir', decorated: true, points: box(a, b, c, d) }); }
  return shapes;
}

// image : { data RVB, width, height } (640 px de large suffisent). Renvoie { place, shapes }.
export function autoTrace(image) {
  const k = classify(image), place = indoors(image, k) ? 'interior' : 'exterior';
  return { place, shapes: place === 'interior' ? interior(image, k) : exterior(image, k) };
}
