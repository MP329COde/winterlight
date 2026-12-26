// Guirlande complète : UN fil continu qui suit les bords réels d'un objet (dessus, encadrement, spirale,
// pente), le tour du plafond, ou des points choisis. Module pur ; produit un élément « stringlights ».
import { BLINKS, MAX_POINTS } from '../garland-wire.js';

const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const round = value => Math.round(value * 1000) / 1000 || 0;
export const GARLAND_STYLES = ['ceiling', 'top', 'frame', 'around', 'slope', 'path'];
export const BULB_COLORS = { warm: null, multicolor: null, cold: null, candy: null, yellow: '#ffd21a', white: '#fff6e8', red: '#ff2a1e', green: '#2aff55', blue: '#3a7cff', pink: '#ff5ab4', orange: '#ff8a1a', purple: '#a45aff' };

function anchorsFor(style, box, points, room) {
  if (style === 'path') {
    const list = (Array.isArray(points) ? points : []).map(point => [point].flat().map(Number)).filter(point => point.length === 3 && point.every(Number.isFinite));
    if (list.length < 2) fail('points : au moins deux points [x,y,z].');
    return list;
  }
  if (style === 'ceiling') {
    if (!room && !box) fail('Aucune pièce connue : donne points [[x,y,z], …] pour le tracé.');
    const [left, right, back, front, high] = room
      ? [-room.width / 2 + .12, room.width / 2 - .12, -room.depth / 2 + .12, room.depth / 2 - .3, room.height - .18]
      : [box.min[0], box.max[0], box.min[2], box.max[2], box.max[1]];
    // Trois murs : le côté de la caméra reste ouvert.
    return [[left, high, front], [left, high, back], [right, high, back], [right, high, front]];
  }
  if (!box) fail('around : id de l’objet à décorer (ou style « path » avec points, ou « ceiling »).');
  const { min, max } = box, size = max.map((v, i) => v - min[i]), center = max.map((v, i) => (v + min[i]) / 2);
  const along = size[2] > size[0] * 1.6 ? 2 : 0, facing = along === 0 ? 2 : 0;
  const front = along === 0 ? max[2] + .06 : (center[0] > 0 ? min[0] - .06 : max[0] + .06);
  const at = (s, y) => { const point = [0, y, 0]; point[along] = s; point[facing] = front; return point; };
  const top = max[1] - .04;
  if (style === 'top') return [at(min[along], top), at(max[along], top)];
  if (style === 'frame') return [at(min[along], min[1] + .03), at(min[along], top), at(max[along], top), at(max[along], min[1] + .03)];
  if (style === 'slope') {
    // Monte vers le côté le plus proche du bord de la scène.
    const up = center[along] >= 0 ? 1 : -1;
    return [at(up > 0 ? min[along] : max[along], min[1] + .9), at(up > 0 ? max[along] : min[along], max[1] + .05)];
  }
  // Spirale autour d'un poteau, d'une colonne, d'un tronc.
  const radius = Math.max(size[0], size[2]) / 2 + .05, turns = Math.max(2, Math.min(10, Math.round(size[1] / .55))), steps = turns * 6;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = i / 6 * Math.PI * 2;
    return [center[0] + Math.sin(angle) * radius, min[1] + .05 + size[1] * .95 * i / steps, center[2] + Math.cos(angle) * radius];
  });
}

// box : { min, max } de l'objet à décorer ; room : { width, depth, height } pour le tour du plafond.
export function planGarland({ style = 'top', box = null, points = null, room = null, sag, density = 12, colors = 'warm', blink = 'scene', speed = 1, greenery, name = 'Guirlande' } = {}) {
  if (!GARLAND_STYLES.includes(style)) style = 'top';
  const anchors = anchorsFor(style, box, points, room).slice(0, MAX_POINTS);
  const origin = [0, 1, 2].map(k => round(anchors.reduce((sum, point) => sum + point[k], 0) / anchors.length));
  const custom = BULB_COLORS[colors] ?? (/^#[0-9a-f]{6}$/i.test(colors) ? colors.toLowerCase() : null);
  return [{ type: 'stringlights', name, position: origin, params: {
    points: anchors.map(point => point.map((v, k) => round(v - origin[k]))),
    sag: ['around', 'slope', 'frame'].includes(style) ? 0 : Number.isFinite(Number(sag)) ? Number(sag) : .18,
    density: Math.max(2, Math.min(20, Number(density) || 12)),
    colors: custom ? 'custom' : colors in BULB_COLORS ? colors : 'warm', ...(custom ? { bulbColor: custom } : {}),
    blink: BLINKS.includes(blink) ? blink : 'scene', speed: Math.max(.2, Math.min(4, Number(speed) || 1)),
    greenery: greenery === undefined ? style !== 'ceiling' && colors === 'warm' && blink === 'scene' : greenery === true
  } }];
}

// Bord du toit d'une maison, côté façade : avant-toit gauche, faîte, avant-toit droit (repère de la scène).
export function roofPoints(house, style) {
  const p = house.params, [sx, sy, sz] = house.scale ?? [1, 1, 1], yaw = (house.rotation?.[1] ?? 0) * Math.PI / 180;
  const half = p.width / 2, rise = p.width * style.rise, eaves = p.stories * 1.35 + .2;
  const slope = Math.atan2(rise, half), length = Math.hypot(half, rise) + style.over;
  const front = p.depth / 2 + style.over + .03;
  const end = [Math.cos(slope) * length, eaves + rise - Math.sin(slope) * length];
  return [[-end[0], end[1], front], [0, eaves + rise + .06, front], [end[0], end[1], front]].map(([x, y, z]) =>
    [round(house.position[0] + x * sx * Math.cos(yaw) + z * sz * Math.sin(yaw)), round(house.position[1] + y * sy), round(house.position[2] - x * sx * Math.sin(yaw) + z * sz * Math.cos(yaw))]);
}
