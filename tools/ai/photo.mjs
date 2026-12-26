// Reproduction fidèle : chaque objet désigné sur la photo devient un élément séparé, à sa place, à sa
// taille et à sa couleur ; puis le rendu est mesuré et chaque objet recalé sur son cadre.
import { alignment, locate, makeView, normalizeBox } from '../../src/ai/photo-layout.js';
import { buildObject, kindMatch, kindOf } from '../../src/ai/objects.js';
import { planRoom, STAIR_YAW } from '../../src/ai/room.js';
import { plain } from '../../src/ai/commands.js';

// Dimensions d'une image PNG, JPEG ou WebP (en-tête seulement).
export function imageSize(image) {
  const bytes = Buffer.from(image?.data ?? '', 'base64');
  if (bytes.length > 24 && bytes.readUInt32BE(0) === 0x89504e47) return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    for (let i = 2; i + 9 < bytes.length;) {
      const marker = bytes[i + 1], length = bytes.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xc3) return [bytes.readUInt16BE(i + 7), bytes.readUInt16BE(i + 5)];
      i += 2 + length;
    }
  }
  if (bytes.length > 30 && bytes.toString('ascii', 8, 16) === 'WEBPVP8X') return [1 + bytes.readUIntLE(24, 3), 1 + bytes.readUIntLE(27, 3)];
  return [1600, 900];
}

// Objets qui existent déjà comme éléments animés : [motif, support par défaut, description].
const NATIVE = [
  [/sapin|christmas ?tree/i, 'floor', ({ height }) => ({ type: 'tree', params: { height: within(height, .4, 8), lights: true, ornaments: true } })],
  [/cadeau|gift|present/i, 'floor', ({ width, height }) => ({ type: 'gift', params: { width: within(width, .05, 2), height: within(height, .05, 2), depth: within(width * .85, .05, 2) } })],
  [/bougie|candle/i, 'floor', ({ width, height }) => ({ type: 'candle', params: { height: within(height, .04, .8), radius: within(width / 2, .01, .2) } })],
  [/guirlande|garland|string ?lights/i, 'wall', ({ width }) => ({ type: 'stringlights', params: { length: within(width, .5, 12), swags: within(Math.round(width / 1.1), 1, 12), greenery: true, density: 14 }, atTop: true })],
  [/couronne|wreath/i, 'wall', ({ width }) => ({ type: 'wreath', params: { diameter: within(width, .2, 2) } })],
  [/chaussette|stocking/i, 'wall', ({ height }) => ({ type: 'stocking', params: { height: within(height, .15, 1.2) } })],
  [/casse.?noisette|nutcracker/i, 'floor', ({ height }) => ({ type: 'nutcracker', params: { height: within(height, .2, 2) } })],
  [/lanterne|lantern/i, 'floor', ({ height }) => ({ type: 'lantern', params: { height: within(height, .15, 1.2) } })],
  [/bonhomme|snowman/i, 'floor', ({ height }) => ({ type: 'snowman', params: { height: within(height, .4, 2.5) } })],
  [/fen[êe]tre|window/i, 'wall', ({ width, height }) => ({ type: 'window', params: { width: within(width, .3, 3), height: within(height, .3, 3.5) } })]
];
const within = (value, min, max) => Math.round(Math.max(min, Math.min(max, value)) * 100) / 100;
const WALL = /cadre|tableau|poster|painting|miroir|mirror|[ée]tag[èe]re murale|horloge|clock/i;
const CEILING = /suspension|lustre|plafonnier|pendant|chandelier/i;
const FACES = { camera: 0, left: -90, right: 90, back: 180 };
// Profondeur vraisemblable d'après la largeur vue.
const DEPTHS = { sofa: .4, armchair: .95, coffeetable: .55, diningtable: .4, table: .6, chair: 1, stool: 1, shelf: .3, cabinet: .4, rug: .65, cushion: .33, fireplace: .3, frame: .05, mirror: .05 };

export async function placeFromPhoto(args, ctx, { operate, readDoc, saveObject, sample, inspect, findAsset }) {
  if (!ctx.state.reference) throw new Error('Aucune photo de référence jointe : place_from_photo sert à reproduire une photo.');
  const list = Array.isArray(args.items) ? args.items.slice(0, 40) : [];
  if (!list.length) throw new Error('« items » : [{name, box:[gauche,haut,droite,bas] de 0 à 1000}].');
  let doc = await readDoc();
  if (!doc.camera) throw new Error('La scène n’a pas encore de caméra : appelle build_room (ou set_camera) d’abord.');
  const [w, h] = imageSize(ctx.state.reference), view = makeView(doc.camera, w / h);
  const room = ctx.state.room ?? null;
  const items = [], problems = [];
  for (const raw of list) {
    try {
      if (!String(raw?.name ?? '').trim()) throw new Error('name manquant.');
      items.push({ ...raw, name: String(raw.name).trim().slice(0, 60), box: normalizeBox(raw.box, [w, h]) });
    } catch (error) { problems.push(`${raw?.name ?? '?'} : ${error.message}`); }
  }
  if (!items.length) throw new Error(problems.join(' | '));
  // Les supports d'abord : ce qui est « sur » un autre objet se pose à sa hauteur.
  items.sort((a, b) => Number(!!supportName(a)) - Number(!!supportName(b)));
  const colors = await sample(items.map(item => item.box)).catch(() => []);
  // Un objet déjà placé d'après la photo est remplacé, pas doublé.
  const names = new Set(items.map(item => item.name));
  const old = doc.elements.filter(element => names.has(element.name) && ctx.state.targets?.[element.id]).map(element => element.id);
  if (old.length) { await operate('remove_elements', { ids: old }); doc = await readDoc(); }

  const elements = [], placed = [], tops = new Map();
  for (const [index, item] of items.entries()) {
    ctx.signal?.throwIfAborted();
    // Élément animé ou meuble : le mot le plus à gauche du nom tranche (« bougie de table » est une bougie).
    const kind = kindMatch(item.name);
    const native = NATIVE.find(([pattern]) => { const at = item.name.search(pattern); return at >= 0 && (!kind || at <= kind.at); });
    const support = supportName(item), stairs = /escalier|stairs?\b/i.test(item.name);
    const on = support ? 'floor' : ['floor', 'wall', 'ceiling'].includes(item.on) ? item.on : CEILING.test(item.name) ? 'ceiling' : WALL.test(item.name) ? 'wall' : native?.[1] ?? 'floor';
    const base = support ? tops.get(plain(support)) ?? .75 : 0;
    const spot = locate(view, item.box, { on, base, room });
    const yaw = FACES[item.face] ?? spot.yaw;
    const common = { name: item.name, position: spot.position, rotation: [0, yaw, 0] };
    try {
      if (native) {
        const { atTop, ...spec } = native[2](spot);
        if (atTop) common.position = [spot.position[0], spot.position[1] + spot.height, spot.position[2]];
        elements.push({ ...spec, ...common });
      } else if (stairs) {
        const toward = STAIR_YAW[item.direction] === undefined ? 'right' : item.direction;
        const piece = planRoom({ stairs: true, stairs_direction: toward, height: Math.max(2.6, spot.height + .4), width: room?.width, depth: room?.depth }).pieces.find(part => part.key === 'escalier');
        elements.push({ type: 'model', model: await saveObject(`escalier-${index}`, item.name, piece.parts), ...common, rotation: [0, piece.yaw, 0] });
      } else if (kindOf(item.name)) {
        const kind = kindOf(item.name);
        const depth = Math.max(.03, spot.width * (DEPTHS[kind] ?? .6));
        const object = buildObject({ kind, size: [spot.width, kind === 'rug' ? .02 : spot.height, kind === 'rug' ? spot.width * .65 : depth], color: item.color ?? colors[index], material: item.material });
        elements.push({ type: 'model', model: await saveObject(`${kind}-${index}`, item.name, object.parts), ...common, scale: object.scale });
      } else {
        const asset = await findAsset(item, spot.height).catch(() => null);
        if (!asset) { problems.push(`${item.name} : aucun modèle ; crée-le avec create_object (genre proche) ou build_model, à la position [${spot.position}], ${spot.width} × ${spot.height} m.`); continue; }
        elements.push({ type: 'model', model: asset, ...common });
      }
      tops.set(plain(item.name), spot.position[1] + spot.height);
      placed.push({ item, on, base });
    } catch (error) { ctx.signal?.throwIfAborted(); problems.push(`${item.name} : ${error.message}`); }
  }
  if (!elements.length) throw new Error(problems.join(' | '));
  const before = new Set(doc.elements.map(element => element.id));
  await operate('add_elements', { elements });
  doc = await readDoc();
  const fresh = doc.elements.filter(element => !before.has(element.id));
  ctx.state.targets ??= {};
  fresh.forEach(element => {
    const found = placed.find(entry => entry.item.name === element.name);
    if (found) ctx.state.targets[element.id] = { box: found.item.box, on: found.on, base: found.base };
  });

  // Seconde passe : le rendu est mesuré et chaque objet recalé sur son cadre.
  const errors = await realign(view, fresh.map(element => element.id), ctx, { operate, readDoc, inspect, room });
  const report = errors.length ? ` Écart avec la photo après recalage : ${errors.map(([id, error]) => `${id} ${Math.round(error * 100)} %`).join(', ')}.` : '';
  return { text: `${fresh.length} objet(s) placés d’après la photo, un élément chacun : ${fresh.map(element => element.id).join(', ')}.${report}${problems.length ? `\nÀ reprendre : ${problems.join(' | ')}` : ''}\nVérifie les détails avec inspect_element (photo et rendu côte à côte), objet par objet.` };
}

const supportName = item => typeof item.on === 'string' && !['floor', 'wall', 'ceiling'].includes(item.on) ? item.on : null;

export async function realign(view, ids, ctx, { operate, readDoc, inspect, room }) {
  const seen = await inspect().catch(() => null);
  if (!seen) return [];
  const doc = await readDoc(), updates = [], errors = [];
  for (const id of ids) {
    const element = doc.elements.find(item => item.id === id), target = ctx.state.targets?.[id], box = seen.items.find(item => item.id === id)?.box;
    // Guirlandes et objets muraux fins : la boîte projetée ne dit rien de fiable sur la profondeur.
    if (!element || !target || !box || element.type === 'stringlights') continue;
    const fix = alignment(view, target.box, box, { on: target.on, base: target.base, room });
    if (!fix || fix.error < .03) continue;
    const change = { id, position: element.position.map((v, i) => Math.round((v + fix.move[i]) * 1000) / 1000) };
    change.position[1] = Math.max(0, change.position[1]);
    if (element.type === 'model' && Math.abs(fix.ratio - 1) > .1) change.scale = element.scale.map(v => Math.round(v * fix.ratio * 1000) / 1000);
    updates.push(change);
    if (fix.error > .08) errors.push([id, fix.error]);
  }
  for (let i = 0; i < updates.length; i += 8) await operate('update_elements', { updates: updates.slice(i, i + 8) });
  return errors;
}
