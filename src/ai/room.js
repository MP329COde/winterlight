// Pièce complète en un appel : un objet par élément (sélectionnable et déplaçable), de vraies baies
// vitrées, le paysage derrière et un cadrage. Module pur.
// Repère : la pièce est centrée sur x=0, z=0 ; le mur du fond (baies) est à z = -profondeur/2,
// le côté caméra (+z) reste ouvert.

const clamp = (value, min, max, fallback) => (Number.isFinite(Number(value)) ? Math.min(max, Math.max(min, Number(value))) : fallback);
const round = value => Math.round(value * 1000) / 1000 || 0;
const color = (value, fallback) => (/^#[0-9a-f]{6}$/i.test(value ?? '') ? value.toLowerCase() : fallback);
const shade = (hex, factor) => `#${[1, 3, 5].map(i => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * factor))).toString(16).padStart(2, '0')).join('')}`;
const box = (size, position, props) => ({ shape: 'box', size: size.map(round), position: position.map(round), ...props });

// Cadrage : angle et hauteur lus sur la photo ; par défaut face aux baies.
function framing(args, width, depth, height) {
  const angle = clamp(args.view_angle, -35, 35, 0) * Math.PI / 180, eye = clamp(args.camera_height, 1.2, height - .4, height * .55);
  const distance = depth * .85, x = clamp(-Math.tan(angle) * distance * .55, -width * .4, width * .4);
  return { position: [round(x), round(eye), round(depth / 2 + 1.6)], target: [round(x + Math.tan(angle) * distance), round(height * .34), round(-depth / 2 * .35)], fov: clamp(args.fov, 45, 75, 62) };
}

export const VIEWS = ['lake', 'forest', 'mountains', 'none'];
// Sens de la montée, vu de la caméra : lacet à appliquer à un escalier qui monte vers +x.
export const STAIR_YAW = { right: 0, back: 90, left: 180, front: -90 };

export function planRoom(args = {}) {
  const width = clamp(args.width, 4, 24, 12), depth = clamp(args.depth, 4, 18, 10), height = clamp(args.height, 2.6, 10, 6);
  const view = VIEWS.includes(args.view) ? args.view : 'forest';
  const windows = Math.round(clamp(args.windows, 0, 10, 3));
  const wall = color(args.wall_color, '#d8cdbc'), floor = color(args.floor_color, '#8a6038'), wood = color(args.wood_color, '#7a5232');
  const thick = .2, back = -depth / 2;
  // Toit à deux pentes, faîtage d'avant en arrière, pignon vitré au fond. « eave » : haut des murs latéraux.
  const gable = args.roof === 'gable' && args.ceiling !== false;
  const eave = gable ? height * .66 : height, pitch = Math.atan2(height - eave, width / 2), slope = Math.hypot(width / 2, height - eave);
  const roofAt = x => eave + (height - eave) * (1 - Math.min(1, Math.abs(x) / (width / 2)));
  const degrees = angle => round(angle * 180 / Math.PI);
  const plaster = { color: wall, finish: 'plaster', roughness: .92 };
  // wall_material : enduit (lisse), bois, brique ou pierre.
  const texture = { wood: 'planks', brick: 'brick', stone: 'stone' }[args.wall_material];
  const skin = texture ? { color: color(args.wall_color, '#e8c9a0'), texture, roughness: .8 } : plaster;
  // Sur une texture photo, la couleur est une teinte : on l'éclaircit.
  const timber = { color: shade(wood, 1.7), texture: 'planks', roughness: .55, bevel: .006 };
  // Menuiseries et poutres en métal noir (baies contemporaines), ou en bois sur demande.
  const dark = { color: color(args.frame_color, '#1f1e1d'), metalness: .35, roughness: .5, bevel: .005 };
  const beam = { ...dark, color: color(args.beam_color, '#221d19') };
  // pieces : un modèle 3D chacune ; spots : ses emplacements (un élément par emplacement).
  const pieces = [];
  const add = (key, name, parts, spots, extra) => pieces.push({ key, name, parts, spots: spots.map(spot => spot.map(round)), ...extra });
  // Escalier : toujours construit montant vers +x, puis tourné vers le sens voulu (celui de la photo).
  const stairs = (top, x, z, toward) => {
    const steps = Math.max(6, Math.ceil(top / .19)), rise = top / steps, tread = .28;
    add('escalier', 'Escalier', Array.from({ length: steps }, (_, i) => box([tread + .04, .07, 1.05], [tread * i - tread * (steps - 1) / 2, rise * (i + 1) - .035, 0], timber))
      // Limons : sans eux, les marches semblent flotter.
      .concat([-.53, .53].map(side => box([steps * Math.hypot(tread, rise), .26, .06], [0, steps * rise / 2 - .1, side], { ...dark, rotation: [0, 0, Math.atan2(rise, tread) * 180 / Math.PI] }))),
      [[x(tread * steps), 0, z]], { yaw: STAIR_YAW[toward] });
  };

  // Parquet : des lames distinctes aux teintes voisines (pas de grande surface uniforme).
  const planks = Math.min(48, Math.max(8, Math.round(width / .24))), plank = width / planks;
  add('sol', 'Sol', ['concrete', 'mixed'].includes(args.floor_material) ? [box([width, .1, depth], [0, .05, 0], { color: '#8f877d', finish: 'concrete', roughness: .3 })] : Array.from({ length: planks }, (_, i) => box([plank - .004, .1, depth], [-width / 2 + plank * (i + .5), .05, 0],
    { color: shade(floor, 1.6 * [1, .9, 1.08, .95, 1.03][i % 5]), texture: 'planks', roughness: .45, bevel: .002 })), [[0, -.08, 0]],
    // Abri : la neige ne tombe pas dans la pièce.
    { shelter: [width + 1, height + .6, depth + 7] });
  if (args.floor_material === 'mixed') {
    const span = width * .24, count = Math.max(4, Math.round(span / .24)), board = span / count;
    add('parquet', 'Parquet', Array.from({ length: count }, (_, i) => box([board - .004, .012, depth], [-span / 2 + board * (i + .5), .006, 0],
      { color: shade(floor, 1.7 * [1, .9, 1.08, .95, 1.03][i % 5]), texture: 'planks', roughness: .42, bevel: .002 })), [[width / 2 - span / 2, .02, 0]]);
  }

  const sides = [[thick, eave, depth], [0, eave / 2, 0]];
  const panel = { ...skin, ...(args.wall_material === 'wood' ? { lambris: true } : {}) };
  const side = () => [box(...sides, panel)];
  add('mur-gauche', 'Mur gauche', side(-1), [[-width / 2 - thick / 2, 0, 0]]);
  add('mur-droit', 'Mur droit', side(1), [[width / 2 + thick / 2, 0, 0]]);

  if (windows) {
    const sill = .06, top = gable ? eave - .1 : height - Math.min(.45, height * .1), open = top - sill;
    const span = width - .8, pillar = gable ? .12 : .3, pane = (span - pillar * (windows - 1)) / windows, edge = (width - span) / 2;
    const centers = Array.from({ length: windows }, (_, i) => -span / 2 + pane / 2 + i * (pane + pillar));
    add('mur-fond', 'Mur du fond', [
      box([width, sill, thick], [0, sill / 2, 0], skin),
      box([width, eave - top, thick], [0, (eave + top) / 2, 0], gable ? dark : skin),
      box([edge, open, thick], [-width / 2 + edge / 2, sill + open / 2, 0], skin),
      box([edge, open, thick], [width / 2 - edge / 2, sill + open / 2, 0], skin),
      ...centers.slice(1).map(x => box([pillar, open, thick], [x - pane / 2 - pillar / 2, sill + open / 2, 0], gable ? dark : skin))
    ], [[0, 0, back - thick / 2]]);
    if (gable) {
      // Pignon : un vitrage triangulaire, des montants jusqu'à la pente et les deux rives.
      const rise = height - eave;
      add('pignon', 'Pignon vitré', [
        { shape: 'extrude', size: [width, .012, rise].map(round), position: [0, 0, 0], rotation: [90, 0, 0], outline: [[-width / 2, eave], [width / 2, eave], [0, height]].map(point => point.map(round)), color: '#cfe4f2', roughness: .04, metalness: 0, opacity: .1, finish: 'none' },
        ...[...centers.slice(1).map(x => x - pane / 2 - pillar / 2), 0].map(x => box([.07, roofAt(x) - eave, .1], [x, (roofAt(x) + eave) / 2, 0], dark)),
        box([width, .1, .12], [0, eave, 0], dark),
        ...[-1, 1].map(side => box([slope, .14, .14], [side * width / 4, (eave + height) / 2 - .05, 0], { ...dark, rotation: [0, 0, -side * degrees(pitch)] }))
      ], [[0, 0, back - thick / 2]]);
    }
    const frame = .08, cols = Math.max(1, Math.round(pane / 1.1)), rows = Math.max(1, Math.round(open / 1.6));
    add('baie', 'Baie vitrée', [
      box([pane, open, .012], [0, open / 2, 0], { color: '#cfe4f2', roughness: .04, metalness: 0, opacity: .1, finish: 'none' }),
      box([pane, frame, .1], [0, frame / 2, 0], dark), box([pane, frame, .1], [0, open - frame / 2, 0], dark),
      ...[-1, 1].map(side => box([frame, open, .1], [side * (pane - frame) / 2, open / 2, 0], dark)),
      ...Array.from({ length: cols - 1 }, (_, i) => box([.04, open, .06], [-pane / 2 + pane * (i + 1) / cols, open / 2, 0], dark)),
      ...Array.from({ length: rows - 1 }, (_, i) => box([pane, .04, .06], [0, open * (i + 1) / rows, 0], dark))
    ], centers.map(x => [x, sill, back - thick / 2]));
  } else add('mur-fond', 'Mur du fond', [box([width, height, thick], [0, height / 2, 0], skin)], [[0, 0, back - thick / 2]]);

  if (args.ceiling !== false) {
    // Spots encastrés en quinconce, posés sur la sous-face (plate ou en pente).
    const under = x => (gable ? roofAt(x) - height : 0);
    const spots = [-.3, -.1, .1, .3].filter(u => gable || Math.abs(u) !== .1).flatMap(u => [-.3, -.05, .2].map(v => ({ shape: 'cylinder', size: [.11, .02, .11], position: [round(width * u), round(under(width * u) - .02), round(depth * v)], ...(gable ? { rotation: [0, 0, -Math.sign(u) * degrees(pitch)] } : {}), color: '#fff1d6', emissive: '#ffd9a0', emissiveIntensity: 3, roughness: .3 })));
    const lid = texture ? panel : { ...plaster, color: shade(wall, 1.05) };
    const slabs = gable ? [-1, 1].map(side => box([slope, .12, depth], [side * width / 4, (eave - height) / 2 + .06, 0], { ...lid, rotation: [0, 0, -side * degrees(pitch)] })) : [box([width, .12, depth], [0, .06, 0], lid)];
    add('plafond', 'Plafond', [...slabs, ...spots], [[0, height, 0]]);
    const beams = Math.round(clamp(args.beams, 0, 12, 4));
    if (beams) add('poutre', 'Poutre', gable
      // Arbalétriers : deux poutres qui suivent les pentes.
      ? [-1, 1].map(side => box([slope, .2, .16], [side * width / 4, (eave - height) / 2 + .09, 0], { ...beam, rotation: [0, 0, -side * degrees(pitch)] }))
      : [box([width, .2, .16], [0, .1, 0], beam)],
      Array.from({ length: beams }, (_, i) => [0, height - .2, back + depth * (i + .5) / beams]));
    if (gable) add('faitiere', 'Poutre faîtière', [box([.2, .24, depth], [0, 0, 0], beam)], [[0, height - .14, 0]]);
  }

  if (args.mezzanine && height >= 4) {
    const level = height * (gable ? .48 : .52), run = width * .3;
    const side = args.mezzanine_side === 'left' ? -1 : 1, x = side * (width / 2 - run / 2);
    const under = Array.from({ length: 6 }, (_, i) => ({ shape: 'cylinder', size: [.1, .02, .1], position: [round(run * (i % 2 ? .22 : -.22)), -.05, round(depth * (-.38 + i * .15))], color: '#fff1d6', emissive: '#ffd9a0', emissiveIntensity: 3, roughness: .3 }));
    add('mezzanine', 'Mezzanine', [box([run, .16, depth], [0, .08, 0], timber), box([run - .08, .03, depth - .04], [0, -.015, 0], { ...timber, lambris: true }), ...under, box([.1, .24, depth], [-side * (run / 2 - .03), .08, 0], dark),
      box([.14, level, .14], [-side * (run / 2 - .08), -level / 2, depth / 2 - .3], dark), box([.14, level, .14], [-side * (run / 2 - .08), -level / 2, -depth / 2 + .5], dark)],
      [[x, level, 0]]);
    const bays = Math.max(2, Math.round(depth / 1.3)), bay = depth / bays;
    add('garde-corps', 'Garde-corps', [box([.08, .06, depth], [0, 1.02, 0], dark),
      ...Array.from({ length: bays + 1 }, (_, i) => box([.05, 1.02, .05], [0, .51, -depth / 2 + bay * i], dark)),
      ...Array.from({ length: bays }, (_, i) => box([.012, .9, bay - .08], [0, .5, -depth / 2 + bay * (i + .5)], { color: '#dcebf2', roughness: .03, opacity: .14, finish: 'none' }))],
      [[x - side * run / 2, level + .16, 0]]);
    // Il monte vers la mezzanine, sauf si la photo montre un autre sens.
    const toward = STAIR_YAW[args.stairs_direction] === undefined ? (side > 0 ? 'right' : 'left') : args.stairs_direction;
    stairs(level + .16, length => x - side * (run / 2 + length / 2), back + .7, toward);
  }

  if (args.stairs && !pieces.some(piece => piece.key === 'escalier')) {
    const toward = STAIR_YAW[args.stairs_direction] === undefined ? 'right' : args.stairs_direction;
    stairs(Math.min(height - .4, 2.8), () => (toward === 'left' ? -1 : 1) * width * .3, back + 1, toward);
  }

  if (args.kitchen) {
    const run = Math.min(3.6, depth * .5), x = width / 2 - .32, z = back + run / 2 + .15;
    const front = { color: shade(wood, 1.5), texture: 'planks', roughness: .5, bevel: .008 };
    const top = { color: '#e8e4dc', roughness: .18, finish: 'ceramic', bevel: .006 };
    const units = Math.max(3, Math.round(run / .6)), unit = run / units;
    const doors = (y, h, d) => Array.from({ length: units }, (_, i) => box([d, h, unit - .02], [0, y, -run / 2 + unit * (i + .5)], front));
    add('meubles-bas', 'Meubles bas', [...doors(.45, .82, .6), box([.66, .05, run], [-.02, .9, 0], top)], [[x, 0, z]]);
    add('meubles-hauts', 'Meubles hauts', doors(0, .75, .36), [[x + .12, 1.95, z]]);
    const steel = { color: '#b9bcc0', metalness: .85, roughness: .32, bevel: .01 }, black = { color: '#121315', roughness: .12, metalness: .3, bevel: .004 };
    add('refrigerateur', 'Réfrigérateur', [box([.7, 2.05, .8], [0, 1.02, 0], steel), box([.02, 1, .03], [-.37, 1.2, .28], black)], [[x, 0, back + .55]]);
    add('four', 'Colonne fours', [box([.66, 2.2, .7], [0, 1.1, 0], front), box([.02, .55, .58], [-.34, 1.55, 0], black), box([.02, .55, .58], [-.34, .92, 0], black)], [[x, 0, z + run / 2 + .4]]);
    add('credence', 'Crédence et hotte', [box([.03, .65, run], [.28, 1.25, 0], top), box([.45, .25, .9], [.08, 1.78, 0], steel)], [[x, 0, z]]);
    add('tabouret', 'Tabouret', [box([.36, .06, .36], [0, .68, 0], front), ...[-1, 1].flatMap(a => [-1, 1].map(b => box([.035, .66, .035], [a * .14, .33, b * .14], dark)))],
      [-1, 0, 1].map(i => [x - 2.45, 0, z + i * run * .2]));
    add('ilot', 'Îlot', [box([.8, .86, run * .65], [0, .43, 0], front), box([1, .06, run * .65 + .15], [0, .91, 0], top)], [[x - 1.7, 0, z]]);
  }

  if (args.stove) {
    const iron = { color: '#17181a', metalness: .7, roughness: .45 };
    add('poele', 'Poêle suspendu', [
      { shape: 'cylinder', size: [.7, .08, .7], position: [0, .04, 0], ...iron },
      { shape: 'cylinder', size: [.24, .5, .24], position: [0, .33, 0], ...iron },
      { shape: 'sphere', size: [1.05, .82, 1.05], position: [0, .95, 0], ...iron },
      { shape: 'sphere', size: [.7, .46, .14], position: [0, .95, .47], color: '#1a0d07', emissive: '#7a2406', emissiveIntensity: .7, roughness: .12 },
      ...[-1, 1].map(side => ({ shape: 'cylinder', size: [.07, .42, .07], position: [side * .04, .82, .54], rotation: [0, 0, side * 74], color: '#2b170c', emissive: '#c2410c', emissiveIntensity: .5, roughness: .9 })),
      ...[[-.15, .2, '#ff6a14'], [-.07, .29, '#ff9a2a'], [.02, .34, '#ffb347'], [.1, .25, '#ff8a1f'], [.17, .16, '#ff5a0f'], [-.01, .19, '#ffe08a']].map(([x, h, tint], i) => (
        { shape: 'cone', size: [.09, h, .05], position: [x, round(.82 + h / 2), round(.545 + i * .004)], color: tint, emissive: tint, emissiveIntensity: 2.6, roughness: .4 })),
      { shape: 'cone', size: [.8, .45, .8], position: [0, 1.52, 0], ...iron },
      { shape: 'cylinder', size: [.2, height - 1.7, .2].map(round), position: [0, round(1.7 + (height - 1.7) / 2), 0], ...iron }],
      [[width * .16, .1, -depth * .12]]);
  }

  const pendants = Math.round(clamp(args.pendants, 0, 6, 0));
  const loft = args.mezzanine && height >= 4 && args.mezzanine_side !== 'left' ? height * (gable ? .48 : .52) : null;
  const hang = loft ? Math.min(2.5, loft - .5) : height * .62, cord = (loft ?? eave) - hang - .14;
  if (pendants) add('suspension', 'Suspension', [
    { shape: 'cylinder', size: [.012, cord, .012].map(round), position: [0, round(cord / 2 + .14), 0], color: '#1a1a1c', metalness: .8, roughness: .4 },
    { shape: 'sphere', size: [.16, .16, .16], position: [0, 0, 0], color: '#ffd79a', emissive: '#ffb45c', emissiveIntensity: 2.6, roughness: .3 },
    // Abat-jour en rotin : des cerceaux laissant passer la lumière.
    ...[-.14, -.07, 0, .07, .14].map(y => ({ shape: 'torus', size: [round(.5 - Math.abs(y) * 1.4), .025, round(.5 - Math.abs(y) * 1.4)], position: [0, y, 0], color: '#b07c3f', finish: 'wood', roughness: .8 }))],
    Array.from({ length: pendants }, (_, i) => [width / 2 - (args.kitchen ? 2.02 : 2), hang, back + .8 + i * .75]));

  const trees = [];
  if (view !== 'none' && windows) {
    if (args.sky === 'day') add('ciel', 'Ciel clair', [box([48, 26, .1], [0, 0, 0], { color: '#c9d2dc', emissive: '#b9c4d2', emissiveIntensity: .85, roughness: 1, finish: 'none', castShadow: false })], [[-44, 9, back - 30], [4, 9, back - 30]]);
    if (view === 'lake') {
      add('lac', 'Lac gelé', [box([26, .02, 13], [0, 0, 0], { color: '#5d7f9e', finish: 'ice', roughness: .08 })], [[0, -.004, back - 8]]);
      add('ponton', 'Ponton', [...Array.from({ length: 16 }, (_, i) => box([1.4, .05, .26], [0, .3, -2.4 + i * .32], timber)),
        ...[-1, 1].flatMap(side => [-2.3, -.8, .8, 2.3].map(z => box([.12, .4, .12], [side * .64, .14, z], timber)))], [[width * .18, 0, back - 4.5]]);
    }
    // Sapins sur les rives et au loin, hauteurs variées.
    // Lisière lointaine dense : un horizon boisé plutôt que des volumes géométriques.
    for (let i = 0; i < 24; i++) trees.push({ position: [round(-19 + i * 1.65), 0, round(back - 19 - (i * 31 % 5))], height: round(3.6 + (i * 43 % 7) * .5) });
    const count = view === 'forest' ? 26 : 16;
    for (let i = 0; i < count; i++) {
      const spread = view === 'lake' ? (i % 2 ? 1 : -1) * (5 + (i * 37 % 11) * .9) : -16 + (i * 53 % 33);
      const far = view === 'forest' ? 3 + (i * 29 % 17) : 4 + (i * 29 % 15);
      trees.push({ position: [round(spread), 0, round(back - far)], height: round(2.4 + (i * 41 % 9) * .35) });
    }
  }

  return {
    width, depth, height, view, pieces, trees,
    mezzanine: args.mezzanine && height >= 4 ? { side: args.mezzanine_side === 'left' ? -1 : 1, level: height * (gable ? .48 : .52), run: width * .3 } : null,
    gable,
    kitchen: !!args.kitchen,
    camera: framing(args, width, depth, height),
    settings: { skyMood: ['night', 'blueHour', 'dusk'].includes(args.sky) ? args.sky : 'dusk', exposure: args.sky === 'day' ? 1.2 : 1.4, roomLight: 1.7, roomLightTint: .4 },
    lights: [-.28, .28].flatMap(u => [-.25, .2].map(v => ({ position: [round(width * u), round(Math.min(height * .72, eave - .2)), round(depth * v)] })))
  };
}

// Un objet = un élément : refuse les noms qui en réunissent plusieurs (« murs-plafond », « table et chaises »).
const KINDS = [/\bmurs?\b|\bwalls?\b|\bcloisons?\b/, /\bplafonds?\b|\bceiling\b|\btoit\b|\broof\b/, /\bsols?\b|\bfloor\b|\bparquet\b/, /\bmezzanine\b|\bloft\b/,
  /\bescaliers?\b|\bstairs?\b|\bstaircase\b/, /garde[- ]?corps|\brailing\b|\bbalustrade\b/, /\bbaies?\b|\bfenetres?\b|\bwindows?\b/, /\btables?\b/,
  /\bchaises?\b|\bchairs?\b|\btabourets?\b|\bstools?\b/, /\bcanapes?\b|\bsofas?\b|\bfauteuils?\b|\barmchairs?\b/, /\bcuisine\b|\bkitchen\b/, /\bpoele\b|\bstove\b|\bcheminee\b|\bfireplace\b/, /\bsapin\b|\btree\b/, /\blampes?\b|\bsuspensions?\b|\blustres?\b|\blamps?\b/];

export function mergedKinds(name) {
  const text = String(name ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/_/g, ' ');
  if (!/(\bet\b|\band\b|\bavec\b|\bwith\b|[-+&,/])/.test(text)) return false;
  return text.split(/\bet\b|\band\b|\bavec\b|\bwith\b|[-+&,/]/).filter(chunk => KINDS.some(kind => kind.test(chunk))).length > 1;
}

// Sièges : tournés vers la table proche (la face d'un modèle est vers +z). Renvoie le lacet ou null.
const SEAT = /canape|sofa|couch|fauteuil|armchair|chaise|chair/;
const TABLE = /table|bureau|desk/;
const plain = element => `${element.name ?? ''} ${element.model ?? ''}`.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export function seatYaw(element, elements, reach = 3.2) {
  if (element.type !== 'model' || !SEAT.test(plain(element))) return null;
  const distance = other => Math.hypot(other.position[0] - element.position[0], other.position[2] - element.position[2]);
  const table = elements.filter(other => other.id !== element.id && TABLE.test(plain(other)) && !SEAT.test(plain(other)) && distance(other) <= reach && distance(other) > .1)
    .sort((a, b) => distance(a) - distance(b))[0];
  if (!table) return null;
  const yaw = Math.atan2(table.position[0] - element.position[0], table.position[2] - element.position[2]) * 180 / Math.PI;
  const off = Math.abs(((element.rotation[1] - yaw + 540) % 360) - 180);
  return off > 50 ? Math.round(yaw) : null;
}
