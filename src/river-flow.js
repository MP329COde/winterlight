// Le cours d'une rivière : tracé, largeur, rochers, chute et champ de courant. Calcul pur (sans DOM
// ni matériaux), lu par le maillage, les rochers et tout ce qui dérive (props-river.js).
// Repère du cours : s en mètres le long de l'axe (vers l'aval), t en mètres en travers.

export const WATER_LEVEL = .045;
const STEP = .12;

const unit = (i, k = 0) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Axe par défaut : un méandre qui traverse la vue, de gauche à droite.
function meander(length, curve, seed) {
  const n = 9;
  return Array.from({ length: n }, (_, i) => {
    const u = i / (n - 1);
    return [(u - .5) * length, curve * length * .11 * (Math.sin(u * 5.3 + seed) + .4 * Math.sin(u * 11 + seed * 2.1))];
  });
}

// Courbe de Catmull-Rom par les points, puis rééchantillonnage à pas constant.
function resample(points) {
  const dense = [];
  const at = i => points[clamp(i, 0, points.length - 1)];
  for (let i = 0; i + 1 < points.length; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < 24; k++) {
      const t = k / 24, t2 = t * t, t3 = t2 * t;
      dense.push([0, 1].map(a => .5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t3)));
    }
  }
  dense.push(points.at(-1));
  const along = [0];
  for (let i = 1; i < dense.length; i++) along.push(along[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const length = Math.max(along.at(-1), 1), count = Math.ceil(length / STEP) + 1;
  const samples = [];
  for (let i = 0, j = 0; i < count; i++) {
    const s = i / (count - 1) * length;
    while (j + 2 < dense.length && along[j + 1] < s) j++;
    const f = clamp((s - along[j]) / (along[j + 1] - along[j] || 1), 0, 1);
    samples.push({ s, x: dense[j][0] + (dense[j + 1][0] - dense[j][0]) * f, z: dense[j][1] + (dense[j + 1][1] - dense[j][1]) * f });
  }
  samples.forEach((p, i) => {
    const a = samples[Math.max(0, i - 2)], b = samples[Math.min(samples.length - 1, i + 2)], d = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    p.tx = (b.x - a.x) / d; p.tz = (b.z - a.z) / d;
  });
  return { samples, length };
}

// Le long du cours, l'eau ne remonte jamais vers l'aval : elle remplit les creux jusqu'au seuil suivant
// et descend les pentes. ground : hauteur du sol sous l'axe, à pas régulier.
export function waterProfile(ground) {
  const soft = ground.map((_, i) => {
    let sum = 0;
    for (let k = -2; k <= 2; k++) sum += ground[clamp(i + k, 0, ground.length - 1)];
    return Math.max(ground[i], sum / 5);
  });
  for (let i = soft.length - 2; i >= 0; i--) soft[i] = Math.max(soft[i], soft[i + 1]);
  return soft;
}

// relief : null (sol plat), ou { center, left, right } — hauteurs du sol relevées à pas régulier.
export function createRiver(params = {}, relief = null) {
  const p = { length: 14, width: 3, curve: .5, speed: .7, rocks: 10, rockSize: 1, drop: 0, dropAt: .45, seed: 7, points: [], ...params };
  const traced = p.points?.length > 1 ? p.points.map(([x, , z]) => [x, z]) : null;
  const { samples, length } = resample(traced ?? meander(p.length, p.curve, p.seed));
  const mean = p.width / 2;
  const half = s => mean * (1 + .2 * Math.sin(s * .9 + p.seed) * .6 + .2 * Math.sin(s * 2.1 + p.seed * 3.7) * .4);
  const drop = p.drop > .05 ? p.drop : 0;
  const lip = drop ? clamp(p.dropAt, .15, .85) * length : -1, run = .22 + drop * .28;
  // Hauteur de l'eau : amont surélevé, chute en parabole (plate à la lèvre, raide en bas).
  const along = (list, s) => {
    const f = clamp(s / length, 0, 1) * (list.length - 1), i = Math.min(list.length - 2, Math.floor(f));
    return list[i] + (list[i + 1] - list[i]) * (f - i);
  };
  const bed = relief && waterProfile(relief.center);
  const terrain = s => bed ? along(bed, s) : 0;
  // Pente prise par l'eau sur le relief (m par m) et sol au bord d'une berge (side : −1 ou +1).
  const slope = s => bed ? Math.max(0, (terrain(s - .25) - terrain(s + .25)) / .5) : 0;
  const shore = (s, side) => relief ? along(side < 0 ? relief.left : relief.right, s) : 0;
  const level = s => WATER_LEVEL + terrain(s) + (!drop ? 0 : s <= lip ? drop : s >= lip + run ? 0 : drop * (1 - ((s - lip) / run) ** 2));
  const fall = s => Math.max(drop ? smooth(lip - .06, lip + .12, s) * (1 - smooth(lip + run - .05, lip + run + .3, s)) : 0,
    smooth(.25, .8, slope(s)));

  const frame = s => {
    const f = clamp(s / length, 0, 1) * (samples.length - 1), i = Math.min(samples.length - 2, Math.floor(f)), k = f - i;
    const a = samples[i], b = samples[i + 1];
    const tx = a.tx + (b.tx - a.tx) * k, tz = a.tz + (b.tz - a.tz) * k, d = Math.hypot(tx, tz) || 1;
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, tx: tx / d, tz: tz / d };
  };
  // (s, t) → sol : t positif à droite du courant.
  const place = (s, t) => { const f = frame(s); return { x: f.x - f.tz * t, z: f.z + f.tx * t, tx: f.tx, tz: f.tz }; };

  // Rochers : semés sans se chevaucher ; deux sur trois émergent, les autres affleurent sous la lame d'eau.
  const rocks = [];
  const add = (s, t, r, submerged, seed) => rocks.push({ s, t, r, submerged, seed });
  const wanted = clamp(Math.round(p.rocks), 0, 60);
  for (let i = 0, tries = 0; i < wanted && tries < wanted * 12; tries++) {
    const s = (.05 + .9 * unit(tries, p.seed)) * length;
    const r = clamp(mean * (.09 + .2 * unit(tries, p.seed + 1) ** 2) * p.rockSize, .07, mean * .55);
    const t = (unit(tries, p.seed + 2) * 2 - 1) * Math.max(0, half(s) - r * 1.1);
    if (drop && s > lip - .5 && s < lip + run + .6) continue;
    if (rocks.some(o => Math.hypot(o.s - s, o.t - t) < (o.r + r) * 1.35)) continue;
    add(s, t, r, unit(tries, p.seed + 3) < .34, tries % 3); i++;
  }
  if (drop && wanted) {
    // La lèvre est tenue par la roche : un bloc de chaque côté, un troisième qui fend la nappe.
    for (const side of [-1, 1]) add(lip + .08, side * (half(lip) - .1), clamp(.22 + drop * .2, .2, .6), false, side > 0 ? 1 : 2);
    add(lip - .02, (unit(3, p.seed) - .5) * mean * .7, clamp(mean * .15, .12, .35), false, 0);
    add(lip + run + .45, (unit(4, p.seed) - .5) * mean, clamp(mean * .17, .14, .4), false, 1);
  }

  // Courant au point (s, t) : profil du lit, resserrements, contournement des rochers, écume.
  const flow = (s, t) => {
    const h = half(s), across = clamp(Math.abs(t) / h, 0, 1);
    const base = p.speed * clamp((mean / h) ** 1.2, .6, 1.6) * (1 - .68 * across ** 2.2);
    const steep = Math.min(1.5, slope(s));
    let u = base * (1 + steep * 1.6), v = 0, foam = Math.min(.75, steep * 1.1), hump = 0, stone = 0, depth = .06 + .75 * (1 - across ** 2);
    for (const rock of rocks) {
      const ds = s - rock.s, dt = t - rock.t, a = rock.r;
      if (Math.abs(ds) > a * 9 + 1 || Math.abs(dt) > a * 5 + 1) continue;
      const d2 = ds * ds + dt * dt, d = Math.sqrt(d2);
      if (rock.submerged) {
        const g = Math.exp(-d2 / (a * a * 1.2));
        u += base * .55 * g;
        hump += Math.min(.11, a * .28) * g * Math.min(1.3, p.speed + .25);
        stone = Math.max(stone, 1 - smooth(a * .7, a * 1.05, d));
        depth = Math.min(depth, .07 + .6 * smooth(0, a * 1.4, d));
        // Bouillon juste derrière la pierre noyée.
        foam += Math.exp(-(((ds - a * 1.5) / (a * .7)) ** 2) - (dt / (a * .9)) ** 2) * Math.min(1, p.speed) * .95;
      } else {
        const r2 = Math.max(d2, a * a), k = a * a / r2;
        // Écoulement autour d'un cylindre : l'eau ralentit devant, accélère sur les côtés.
        if (d2 > 0) { u -= base * k * (ds * ds - dt * dt) / d2; v -= base * k * (2 * ds * dt) / d2; }
        const collar = 1 - smooth(a * .95, a * 1.45, d);
        foam += collar * (ds < 0 ? .95 : .55) * Math.min(1, p.speed * 1.2);
        hump += collar * (ds < 0 ? .07 : -.02) * Math.min(1.5, p.speed);
        if (ds > 0) {
          const width = a * (.75 + ds / a * .16), wake = (1 - smooth(a, a * 7, ds)) * Math.exp(-((dt / width) ** 2));
          u *= 1 - .7 * wake;
          // Sillage en V : deux bords blancs, le creux plus calme entre eux.
          const arms = Math.exp(-(((Math.abs(dt) - width * .85) / (a * .3)) ** 2)) * (1 - smooth(a, a * 6, ds)) * smooth(0, a, ds);
          foam += (arms * .6 + wake * .3) * Math.min(1, p.speed);
        }
        depth = Math.min(depth, .12 + .5 * smooth(a, a * 2.2, d));
      }
    }
    if (drop) {
      const below = s - lip - run;
      if (below > -run * .4) foam += (1 - smooth(0, .8 + drop * 1.8, below)) * (below < 0 ? .6 : 1) * (1 - across * .35);
      if (s > lip - .4 && s <= lip + run) u += p.speed * smooth(lip - .4, lip + run, s) * 1.4 + .3;
      if (s > lip + run) depth = Math.max(depth, .9 * (1 - across ** 2) * (1 - smooth(0, 2.5, below)));
    }
    // Liseré blanc le long des berges dans les courants vifs.
    foam += smooth(.82, 1, across) * clamp(p.speed - .25, 0, 1) * .5;
    const water = level(s);
    return { u, v, foam: clamp(foam, 0, 1), y: water + hump, depth, stone, edge: h - Math.abs(t), fall: fall(s) };
  };

  // Ce qui dérive est écarté des rochers émergés.
  const around = (s, t) => {
    for (const rock of rocks) {
      if (rock.submerged) continue;
      const ds = s - rock.s, reach = rock.r * 1.3;
      if (Math.abs(ds) >= reach * 2) continue;
      const clear = Math.sqrt(Math.max(0, reach * reach - (ds * .55) ** 2)), dt = t - rock.t;
      if (Math.abs(dt) < clear) t = rock.t + (dt < 0 ? -clear : clear);
    }
    return clamp(t, -half(s) * .9, half(s) * .9);
  };

  return { params: p, length, half, level, slope, shore, flow, frame, place, around, rocks, drop, lip, run };
}

// Lignes du maillage le long du cours : plus serrées autour de la chute.
export function riverRows(river) {
  const rows = [];
  for (let s = 0; s < river.length;) {
    rows.push(s);
    s += river.drop && s > river.lip - .4 && s < river.lip + river.run + .6 ? .035 : STEP;
  }
  rows.push(river.length);
  return rows;
}
