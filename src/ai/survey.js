// Relevé guidé d'une photo : le code pose au modèle de petites questions, une à la fois, dans son format
// de repérage (0 à 1000), contrôle chaque réponse puis assemble un plan cohérent. Module pur.
import { verticalSpans } from './house-geometry.js';

const clamp = (value, min = 0, max = 1000) => Math.min(max, Math.max(min, value));
const num = value => Number.isFinite(Number(value)) && value !== null && value !== '' ? Number(value) : null;
const point = value => Array.isArray(value) && value.length >= 2 && num(value[0]) !== null && num(value[1]) !== null ? [clamp(num(value[0])), clamp(num(value[1]))] : null;
const box4 = value => Array.isArray(value) && value.length === 4 && value.every(v => num(v) !== null) ? value.map(v => clamp(num(v))) : null;
const word = (value, allowed, fallback) => allowed.find(item => String(value ?? '').toLowerCase().includes(item)) ?? fallback;
const avg = (...values) => Math.round(values.reduce((s, v) => s + v, 0) / values.length);

export function parseJson(text) {
  const clean = String(text ?? '').replace(/```(?:json)?/g, ' ');
  const start = clean.search(/[[{]/);
  if (start < 0) throw new Error('no JSON found');
  for (let end = clean.length; end > start; end--) {
    if (!']}'.includes(clean[end - 1])) continue;
    try { return JSON.parse(clean.slice(start, end)); } catch { /* on raccourcit */ }
  }
  // Réponse coupée : on garde les objets complets.
  const found = [...clean.matchAll(/\{[^{}]*\}/g)].flatMap(match => { try { return [JSON.parse(match[0])]; } catch { return []; } });
  if (found.length) return found;
  throw new Error('invalid JSON');
}
const rows = value => { const list = Array.isArray(value) ? value : value?.items ?? []; return list.filter(item => item && typeof item === 'object'); };

export const QUESTIONS = {
  scene: 'Describe the setting of this photo. All coordinates are image coordinates from 0 to 1000. Output one JSON object only: {"horizon_y":n,"sky":"day|dusk|twilight|night","snow":"none|low|medium|high","forest_behind":true|false,"water":null or {"side":"left|right|front","shore":[[x,y],[x,y],[x,y]]}}',
  bodies: 'The building is made of one or several bodies (volumes). For EACH body, from left to right, give the corners of its FRONT wall face: where the wall meets the floor or the ground, and where it meets the roof. Never put the bottom points at window height. Output a JSON array only: [{"name":"...","material":"wood|darkwood|black|white|plaster|stone|metal|concrete","color":"#rrggbb","front_left_bottom":[x,y],"left_eave":[x,y],"apex":[x,y] or null,"right_eave":[x,y],"front_right_bottom":[x,y]}]',
  windows: 'This is a close view of one part of a building. List every window, glazed bay and door visible on its walls, one entry per opening (never railings, posts or lamps). Give the four corners in this order: bottom-left, top-left, top-right, bottom-right (a gable window has a slanted top), and the number of glass panes across and down. Output a JSON array only: [{"label":"window|glass|door","polygon":[[x,y],[x,y],[x,y],[x,y]],"cols":n,"rows":n}]',
  outline: 'Trace the outline of the WHOLE building as one closed polygon, following its silhouette exactly: roof edges, chimneys, towers, balconies, terraces, stairs and posts. Exclude sky, trees, snow on the ground and water. Use as many points as needed (20 to 60). Output JSON only: {"polygon":[[x,y],...]}',
  faces: 'Split the building into its visible surfaces (each wall face, each roof plane, each balcony or terrace, each stair, each porch, round parts included), at most 30, plus the large things standing in front of it (fire pit, chairs, log pile). For each give a polygon following its edges, and how far it sticks out towards the viewer: 0 for the back parts, 1 for main walls, 2 for porches and balconies, 3 for terraces and stairs, 4 for objects in the foreground. Output a JSON array only: [{"label":"...","layer":n,"polygon":[[x,y],...]}]',
  roofs: 'Trace every roof plane, awning and roof edge board that is visible, each as its own closed polygon following its edges exactly (a thin sloping roof seen from the front is a narrow slanted band). Include snow lying on it. Output a JSON array only: [{"label":"...","polygon":[[x,y],...]}]',
  beams: 'This is a close view of one part of a building. Trace every visible wooden or metal structural piece that stands out from the walls: posts, pillars, horizontal and slanted beams, floor bands, roof braces. One straight segment each (never railing bars). Output a JSON array only: [{"line":[[x1,y1],[x2,y2]],"thickness":"thin|medium|thick"}]',
  decks: 'List every terrace, deck or balcony of the building. left and right are its two ends (x), floor_line is the y of its floor along the front edge, base is the y where its front edge or posts meet the ground (equal to floor_line for a balcony), stairs is [x_left,x_right] of its staircase or null. Output a JSON array only: [{"left":x,"right":x,"floor_line":y,"base":y,"stairs":[x1,x2] or null,"railing":"wood|metal|none"}]',
  trees: 'Locate every distinct tree standing near the building (not the far forest), at most 16. bbox_2d goes from the top of the tree to its foot. Output a JSON array only: [{"bbox_2d":[x1,y1,x2,y2],"label":"fir|pine|birch|bare","decorated":true|false}]',
  objects: 'Locate every outdoor object around the building: fire pit, chair, log pile, lantern, wreath, stool, stump, bench. One bounding box each. Output a JSON array only: [{"bbox_2d":[x1,y1,x2,y2],"label":"firepit|adirondack|chair|logpile|lantern|wreath|stool|stump|bench"}]',
  garlands: 'Trace every light garland or string of lights as a line of points following it, one entry per garland, 3 to 10 points each, at most 10 garlands. Output a JSON array only: [{"points":[[x,y],[x,y]],"color":"warm|multicolor|cold","greenery":true|false}]'
};

// ——— Lecture des réponses : chaque lecteur refuse ce qui est inutilisable, pour reposer la question. ———
export const READERS = {
  scene(value) {
    const horizon = num(value?.horizon_y);
    if (horizon === null) throw new Error('horizon_y is missing');
    const shore = (value.water?.shore ?? []).map(point).filter(Boolean);
    return { horizon: clamp(horizon, 150, 850), sky: word(value.sky, ['twilight', 'dusk', 'night', 'day', 'dawn'], 'twilight'), snow: word(value.snow, ['low', 'medium', 'high'], 'medium'),
      forest: value.forest_behind === true, water: value.water ? { side: word(value.water.side, ['left', 'right', 'front'], 'right'), surface: 'ice', shore } : undefined };
  },
  bodies(value) {
    const found = rows(value).map((raw, i) => {
      const lb = point(raw.front_left_bottom), rb = point(raw.front_right_bottom), le = point(raw.left_eave), re = point(raw.right_eave);
      return lb && rb && le && re ? { name: String(raw.name ?? `body ${i + 1}`).slice(0, 30), material: raw.material, color: raw.color, lb, rb, le, re, apex: point(raw.apex) } : null;
    }).filter(Boolean);
    if (!found.length) throw new Error('each body needs front_left_bottom, left_eave, right_eave and front_right_bottom');
    return found;
  },
  windows(value) {
    return rows(value).map(raw => {
      let corners = (raw.polygon ?? raw.corners ?? []).map(point).filter(Boolean);
      const box = box4(raw.bbox_2d) ?? (corners.length === 2 ? [...corners[0], ...corners[1]] : null);
      if (corners.length !== 4) corners = box ? [[box[0], box[3]], [box[0], box[1]], [box[2], box[1]], [box[2], box[3]]] : null;
      return corners && { type: word(raw.label ?? raw.type, ['door', 'glass', 'window'], 'window'), corners, cols: clamp(Math.round(num(raw.cols) ?? 1), 1, 8), rows: clamp(Math.round(num(raw.rows) ?? 1), 1, 6) };
    }).filter(Boolean);
  },
  outline(value) {
    const found = ((Array.isArray(value) ? value[0]?.polygon ?? value : value?.polygon) ?? []).map(point).filter(Boolean);
    if (found.length < 4) throw new Error('the outline needs at least 4 points');
    return found;
  },
  faces(value) {
    return rows(value).map(raw => ({ label: String(raw.label ?? 'face').slice(0, 30), layer: clamp(Math.round(num(raw.layer) ?? 1), 0, 4), polygon: (raw.polygon ?? []).map(point).filter(Boolean) })).filter(item => item.polygon.length >= 3).slice(0, 36);
  },
  roofs(value) {
    return rows(value).map(raw => ({ label: String(raw.label ?? 'roof').slice(0, 30), polygon: (raw.polygon ?? []).map(point).filter(Boolean) })).filter(item => item.polygon.length >= 3).slice(0, 14);
  },
  beams(value) {
    return rows(value).map(raw => { const line = (raw.line ?? []).map(point).filter(Boolean); return line.length === 2 && Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]) > 25 ? { line, size: { thin: .06, medium: .1, thick: .16 }[word(raw.thickness, ['thin', 'thick', 'medium'], 'medium')] } : null; }).filter(Boolean).slice(0, 24);
  },
  decks(value) {
    return rows(value).map(raw => {
      const [left, right, floor, base] = [raw.left, raw.right, raw.floor_line, raw.base].map(num);
      if (left === null || right === null || floor === null || right - left < 40) return null;
      const stairs = point(raw.stairs);
      return { left, right, floor_line: floor, base: Math.max(floor, base ?? floor), stairs: stairs && stairs[1] - stairs[0] > 15 ? stairs : undefined, railing: word(raw.railing, ['metal', 'none', 'wood'], 'wood') };
    }).filter(Boolean);
  },
  trees(value) {
    return rows(value).map(raw => { const box = box4(raw.bbox_2d); return box && box[3] - box[1] > 40 ? { box, kind: { fir: 'fir', pine: 'pine', birch: 'birch', bare: 'baretree' }[word(raw.label, ['birch', 'bare', 'pine', 'fir'], 'fir')], decorated: raw.decorated === true } : null; }).filter(Boolean).slice(0, 16);
  },
  objects(value) {
    return rows(value).map(raw => { const box = box4(raw.bbox_2d); return box && { box, kind: word(raw.label, ['firepit', 'adirondack', 'logpile', 'lantern', 'wreath', 'stool', 'stump', 'bench', 'chair'], null) }; }).filter(item => item?.kind).slice(0, 20);
  },
  garlands(value) {
    return rows(value).map(raw => ({ points: (raw.points ?? []).map(point).filter(Boolean), colors: word(raw.color, ['multicolor', 'cold', 'warm'], 'warm'), greenery: raw.greenery === true })).filter(item => {
      const first = item.points[0], last = item.points.at(-1), xs = item.points.map(p => p[0]);
      return item.points.length >= 2 && !(Math.hypot(first[0] - last[0], first[1] - last[1]) < 30 && Math.max(...xs) - Math.min(...xs) < 90);
    }).slice(0, 10);
  }
};

// ——— Cohérence : un bâtiment a des murs d'aplomb, un faîte au-dessus des égouts, un toit raisonnable. ———
export function coherentBody(raw) {
  const x0 = avg(raw.lb[0], raw.le[0]), x1 = avg(raw.rb[0], raw.re[0]);
  if (x1 - x0 < 25) return null;
  // Sol commun aux deux pieds s'ils sont presque à la même hauteur (vue de face).
  let [y0, y1] = [raw.lb[1], raw.rb[1]];
  if (Math.abs(y0 - y1) < 60) y0 = y1 = avg(y0, y1);
  const e0 = Math.min(raw.le[1], y0 - 60), e1 = Math.min(raw.re[1], y1 - 60);
  const apex = raw.apex && raw.apex[0] > x0 + 10 && raw.apex[0] < x1 - 10 && raw.apex[1] < Math.min(e0, e1) - 10 ? raw.apex : null;
  return { name: raw.name, outline: [[x0, y0], [x0, e0], ...(apex ? [apex] : []), [x1, e1], [x1, y1]] };
}

export function coherentVolumes(bodies) {
  const made = bodies.map(raw => { const shape = coherentBody(raw); return shape && { ...shape, material: raw.material, color: /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : undefined }; }).filter(Boolean);
  const span = v => [v.outline[0][0], v.outline.at(-1)[0]];
  const area = v => (span(v)[1] - span(v)[0]) * (v.outline[0][1] - Math.min(...v.outline.map(p => p[1])));
  // Un corps presque entièrement caché dans un plus grand n'ajoute que des toits qui se traversent.
  const kept = [];
  for (const v of [...made].sort((a, b) => area(b) - area(a))) {
    const [a0, a1] = span(v);
    if (!kept.some(other => { const [b0, b1] = span(other); return Math.min(a1, b1) - Math.max(a0, b0) > .8 * (a1 - a0); })) kept.push(v);
  }
  // Voisins qui se chevauchent : on les sépare au milieu.
  kept.sort((a, b) => span(a)[0] - span(b)[0]);
  for (let i = 0; i + 1 < kept.length; i++) {
    const left = kept[i], right = kept[i + 1], over = span(left)[1] - span(right)[0];
    if (over <= 0) continue;
    const cut = Math.round(span(right)[0] + over / 2);
    for (const p of left.outline) p[0] = Math.min(p[0], cut);
    for (const p of right.outline) p[0] = Math.max(p[0], cut);
  }
  return kept.map((v, i) => ({ ...v, depth: i === 0 && kept.length === 1 ? 8 : 6, overhang: .4 }));
}

const bounds = corners => [Math.min(...corners.map(p => p[0])), Math.min(...corners.map(p => p[1])), Math.max(...corners.map(p => p[0])), Math.max(...corners.map(p => p[1]))];
const overlap = (a, b) => {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return w > 0 && h > 0 ? w * h / Math.min((a[2] - a[0]) * (a[3] - a[1]), (b[2] - b[0]) * (b[3] - b[1])) : 0;
};

// Une vitre reste dans son mur (sous la pente), ne recouvre pas une autre et n'est pas un barreau.
export function coherentWindows(windows, volumes) {
  const kept = [];
  for (const raw of windows) {
    const [x0, y0, x1, y1] = bounds(raw.corners);
    if (x1 - x0 < 9 || y1 - y0 < 14) continue;
    const u = (x0 + x1) / 2, v = (y0 + y1) / 2;
    const owner = volumes.find(volume => verticalSpans(volume.outline, u).some(([a, b]) => v > a && v < b));
    if (!owner) continue;
    const corners = raw.corners.map(([x, y]) => {
      const nx = clamp(x, owner.outline[0][0] + 4, owner.outline.at(-1)[0] - 4);
      const spans = verticalSpans(owner.outline, nx);
      return spans.length ? [nx, clamp(y, spans[0][0] + 6, spans.at(-1)[1])] : [nx, y];
    });
    const box = bounds(corners);
    if (kept.some(other => overlap(bounds(other.points), box) > .4)) continue;
    kept.push({ type: raw.type, points: corners.map(p => p.map(Math.round)), panes: [raw.cols, raw.rows], on: owner.name });
  }
  return kept.slice(0, 40);
}

export function assemblePlan({ scene, bodies, windows, decks, trees, objects, garlands }) {
  const volumes = coherentVolumes(bodies);
  if (!volumes.length) throw new Error('Aucun corps de bâtiment exploitable sur cette photo.');
  const tall = trees.filter(tree => !tree.decorated);
  return {
    horizon: scene.horizon, camera_height: 1.8, sky: scene.sky, mountains: true, snow: scene.snow, forest: scene.forest, water: scene.water,
    volumes, windows: coherentWindows(windows, volumes), decks,
    // Le sapin décoré est un objet de fête, pas un arbre de la forêt.
    trees: tall.map(({ box, kind }) => ({ box, kind })), decorated: trees.filter(tree => tree.decorated).map(tree => tree.box),
    objects, garlands
  };
}

// Cadrage d'un corps de bâtiment, pour l'interroger de près.
export function cropOf(volume, margin = 30) {
  const [x0, y0, x1, y1] = bounds(volume.outline);
  return [clamp(x0 - margin), clamp(y0 - margin), clamp(x1 + margin), clamp(y1 + margin)];
}
export const fromCrop = (crop, [x, y]) => [Math.round(crop[0] + x / 1000 * (crop[2] - crop[0])), Math.round(crop[1] + y / 1000 * (crop[3] - crop[1]))];

// ask(texte, cadre) → réponse du modèle. Une réponse illisible est redemandée une fois avec la raison.
export async function runSurvey(ask, note = () => {}, { photo = false } = {}) {
  const read = async (key, crop, more = '') => {
    let why = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      try { return READERS[key](parseJson(await ask(QUESTIONS[key] + more + why, crop))); } catch (error) {
        if (error.name === 'AbortError') throw error;
        why = `\nYour previous answer was rejected: ${error.message}. Answer again, JSON only.`;
        note(`${key} : réponse refusée (${error.message})`);
      }
    }
    return key === 'scene' ? { horizon: 550, sky: 'twilight', snow: 'medium', forest: true } : [];
  };
  const scene = await read('scene'); note('cadre et ciel relevés');
  // Fidélité photo : détourage et faces seulement, quelle que soit la forme du bâtiment.
  if (photo) {
    const outline = await read('outline'); note(`contour : ${outline.length} points`);
    const faces = await read('faces'); note(`${faces.length} faces`);
    const trees = await read('trees'); note(`trees : ${trees.length}`);
    if (!outline.length && !faces.length) throw new Error('Aucun bâtiment détouré sur cette photo.');
    return { horizon: scene.horizon, camera_height: 1.8, sky: scene.sky, mountains: true, snow: scene.snow, forest: scene.forest, water: scene.water, shell: { outline, faces }, trees: trees.filter(tree => !tree.decorated).map(({ box, kind }) => ({ box, kind })) };
  }
  let bodies = await read('bodies');
  // Relecture du gros œuvre : un corps oublié ruine tout le reste.
  if (bodies.length) {
    const lines = bodies.map(b => [b.lb, b.le, ...(b.apex ? [b.apex] : []), b.re, b.rb, b.lb]);
    const again = await read('bodies', { box: [0, 0, 1000, 1000], lines }, '\nThe yellow numbered outlines are your previous answer. Check that EVERY part of the building is covered, especially the tallest gable and the glazed parts; add each missing body, fix misplaced corners, and answer with the full list.');
    if (again.length >= bodies.length) bodies = again;
  }
  note(`${bodies.length} corps de bâtiment`);
  const windows = [], beams = [];
  for (const volume of coherentVolumes(bodies)) {
    const crop = cropOf(volume), back = p => fromCrop(crop, p);
    let found = await read('windows', crop);
    // Relecture : le modèle voit son tracé dessiné sur le gros plan et le corrige.
    if (found.length) {
      const lines = found.map(item => [...item.corners, item.corners[0]].map(back));
      const again = await read('windows', { box: crop, lines }, '\nThe yellow numbered outlines are your previous answer. Move each misplaced corner onto the real frame, delete outlines that are not a window or door, add the missing ones, and answer with the full corrected list.');
      if (again.length) found = again;
    }
    windows.push(...found.map(item => ({ ...item, corners: item.corners.map(back) })));
    const pieces = await read('beams', crop);
    beams.push(...pieces.map(item => ({ ...item, line: item.line.map(back), on: volume.name })));
    note(`${volume.name} : ${found.length} vitre(s), ${pieces.length} poutre(s)`);
  }
  let roofs = await read('roofs');
  if (roofs.length) {
    const lines = roofs.map(item => [...item.polygon, item.polygon[0]]);
    const again = await read('roofs', { box: [0, 0, 1000, 1000], lines }, '\nThe yellow numbered outlines are your previous answer. Fix every point that is not on a real roof edge, add any missing roof, and answer with the full corrected list.');
    if (again.length) roofs = again;
  }
  note(`toits : ${roofs.length}`);
  const rest = {};
  for (const key of ['decks', 'trees', 'objects', 'garlands']) { rest[key] = await read(key); note(`${key} : ${rest[key].length}`); }
  rest.garlands = rest.garlands.map(item => ({ ...item, sag: 0 }));
  // La neige relevée reste basse : de gros tas cachaient les escaliers et le pied de la maison.
  return { ...assemblePlan({ scene: { ...scene, snow: 'low' }, bodies, windows, ...rest }), roofs: roofs.map(({ polygon }) => ({ polygon })), beams };
}
