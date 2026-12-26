// Modelage par relations : le modèle dit « la tête posée sur le corps, les yeux devant la tête » et le
// code calcule chaque position. Aucune coordonnée à deviner, même pour un petit modèle. Module pur.
import { materialProps } from './objects.js';

const fail = message => { throw Object.assign(new Error(message), { status: 400 }); };
const round = value => Math.round(value * 1000) / 1000 || 0;
export const SCULPT_SHAPES = ['box', 'rounded', 'cylinder', 'sphere', 'cone', 'ring', 'pyramid', 'revolve', 'wire'];
export const SIDES = ['top', 'bottom', 'left', 'right', 'front', 'back', 'inside'];
const AXIS = { top: [1, 1], bottom: [1, -1], left: [0, -1], right: [0, 1], front: [2, 1], back: [2, -1] };

function tilted(size, tilt) {
  if (!tilt) return size;
  const [a, b, c] = tilt.map(v => v * Math.PI / 180);
  const [ca, cb, cc, sa, sb, sc] = [Math.cos(a), Math.cos(b), Math.cos(c), Math.sin(a), Math.sin(b), Math.sin(c)];
  const matrix = [[cb * cc, -cb * sc, sb], [ca * sc + sa * sb * cc, ca * cc - sa * sb * sc, -sa * cb], [sa * sc - ca * sb * cc, sa * cc + ca * sb * sc, ca * cb]];
  return matrix.map(row => row.reduce((sum, v, k) => sum + Math.abs(v) * size[k], 0));
}

// volumes : [{ name, shape, size:[l,h,p], on?: nom, side?, offset?: [x,y,z], color?, material?, glow?, tilt?: [x,y,z],
//   mirror?: 'x'|'z'|'xz', repeat?: { count, around?: 'circle'|'line', radius?, step?: [x,y,z] }, profile?, points?, radius? }]
// height : hauteur finale voulue de l'objet entier.
export function sculpt(volumes, { color = '#8a5a33', material = 'bois', height = null } = {}) {
  const list = Array.isArray(volumes) ? volumes.slice(0, 60) : [];
  if (!list.length) fail('parts : [{name, shape, size:[largeur,hauteur,profondeur], on, side, color}].');
  const placed = new Map(), parts = [];
  let last = null;
  for (const [index, raw] of list.entries()) {
    const name = String(raw?.name ?? `p${index}`).toLowerCase();
    const shape = SCULPT_SHAPES.includes(raw?.shape) ? raw.shape : 'box';
    let size = [raw.size].flat().map(Number);
    if (size.length === 1) size = [size[0], size[0], size[0]];
    if (size.length !== 3 || !size.every(v => Number.isFinite(v) && v > 0)) {
      if (shape !== 'revolve' && shape !== 'wire') fail(`« ${name} » : size [largeur, hauteur, profondeur] en mètres.`);
      size = [.2, .2, .2];
    }
    size = size.map(v => Math.min(8, Math.max(.004, v)));
    const support = raw.on === undefined ? null : placed.get(String(raw.on).toLowerCase());
    if (raw.on !== undefined && !support) fail(`« ${name} » : « on » désigne « ${raw.on} », qui n’est pas encore décrit (pièces connues : ${[...placed.keys()].join(', ') || 'aucune'}).`);
    const side = SIDES.includes(raw.side) ? raw.side : 'top';
    let center = [0, size[1] / 2, 0];
    const anchor = support ?? (index ? last : null);
    if (anchor) {
      center = [...anchor.center];
      if (side !== 'inside') {
        const [axis, sign] = AXIS[side];
        // Léger recouvrement : les pièces tiennent ensemble à l'image.
        center[axis] += sign * (anchor.size[axis] + size[axis]) / 2 * .97;
      }
    }
    // Beaucoup de modèles donnent aussi le centre de la pièce : il fait foi.
    if (Array.isArray(raw.position) && raw.position.length === 3 && raw.position.map(Number).every(Number.isFinite)) center = raw.position.map(Number);
    else {
      const offset = Array.isArray(raw.offset) ? raw.offset.map(Number) : [0, 0, 0];
      center = center.map((v, k) => v + (Number(offset[k]) || 0));
    }
    const tilt = [raw.tilt, raw.rotation].find(value => Array.isArray(value) && value.length === 3)?.map(v => Number(v) || 0) ?? null;
    const props = { color: /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : color, ...materialProps(raw.material, material) };
    if (raw.glow) Object.assign(props, { emissive: props.color, emissiveIntensity: 2.4 });
    const at = ({ point, flip }) => {
      // Une pièce reflétée penche dans l'autre sens : bois de renne, bras écartés.
      const position = point.map(round), rotation = tilt ? { rotation: [flip[1] * tilt[0], flip[0] * flip[1] * tilt[1], flip[0] * tilt[2]].map(v => v || 0) } : {};
      const s = size.map(round);
      // Le tour et le profil sont décrits depuis leur base.
      const base = [position[0], round(point[1] - size[1] / 2), position[2]];
      if (shape === 'rounded') return { shape: 'box', size: s, position, bevel: round(Math.min(...s) * .4), ...props, ...rotation };
      if (shape === 'ring') return { shape: 'torus', size: s, position, ...props, ...rotation };
      if (shape === 'pyramid') return { shape: 'cone', size: s, position, segments: 4, ...props, ...rotation };
      if (shape === 'revolve') {
        // profil : [[rayon relatif 0..1, hauteur relative 0..1]]
        const profile = (Array.isArray(raw.profile) && raw.profile.length > 1 ? raw.profile : [[0, 0], [1, 0], [1, 1], [0, 1]])
          .map(([r, y]) => [round(Math.max(0, Number(r)) * size[0] / 2), round(Number(y) * size[1])]);
        return { shape: 'lathe', size: [1, 1, 1], position: base, profile, ...props, ...rotation };
      }
      if (shape === 'wire') {
        const points = (Array.isArray(raw.points) && raw.points.length > 1 ? raw.points : [[0, 0, 0], [0, size[1], 0]]).map(p => p.map(v => round(Number(v))));
        return { shape: 'tube', size: [1, 1, 1], position: base, points, radius: Math.max(.003, Number(raw.radius) || .012), ...props, ...rotation };
      }
      return { shape: shape === 'box' ? 'box' : shape, size: s, position, ...(shape === 'box' ? { bevel: round(Math.min(.012, Math.min(...s) / 4)) } : {}), ...props, ...rotation };
    };
    let spots = [center];
    const repeat = raw.repeat;
    if (repeat) {
      const count = Math.max(1, Math.min(24, Math.trunc(Number(repeat.count) || 1)));
      spots = Array.from({ length: count }, (_, i) => {
        if (repeat.around === 'line' || Array.isArray(repeat.step)) {
          const step = (repeat.step ?? [size[0] * 1.3, 0, 0]).map(Number);
          return center.map((v, k) => v + (step[k] || 0) * (i - (count - 1) / 2));
        }
        const angle = i / count * Math.PI * 2, radius = Number(repeat.radius) || (anchor ? Math.max(anchor.size[0], anchor.size[2]) / 2 : size[0] * 2);
        return [center[0] + Math.sin(angle) * radius, center[1], center[2] + Math.cos(angle) * radius];
      });
    }
    spots = spots.map(point => ({ point, flip: [1, 1] }));
    if (/x/.test(raw.mirror ?? '')) spots = spots.flatMap(s => [s, { point: [2 * (anchor?.center[0] ?? 0) - s.point[0], s.point[1], s.point[2]], flip: [-1, s.flip[1]] }]);
    if (/z/.test(raw.mirror ?? '')) spots = spots.flatMap(s => [s, { point: [s.point[0], s.point[1], 2 * (anchor?.center[2] ?? 0) - s.point[2]], flip: [s.flip[0], -1] }]);
    for (const spot of spots) parts.push(at(spot));
    // Encombrement réel d'une pièce inclinée : la suivante se pose au bon endroit.
    last = { center, size: tilted(size, tilt) };
    placed.set(name, last);
    if (parts.length > 180) fail('Objet trop détaillé : 180 pièces au plus.');
  }
  // Posé au sol et centré.
  const low = Math.min(...parts.map(part => part.shape === 'lathe' || part.shape === 'tube' ? part.position[1] : part.position[1] - part.size[1] / 2));
  for (const part of parts) part.position = [part.position[0], round(part.position[1] - low), part.position[2]];
  const base = part => part.shape === 'lathe' || part.shape === 'tube';
  const top = Math.max(...parts.map(part => base(part) ? part.position[1] + (part.profile ? Math.max(...part.profile.map(p => p[1])) : Math.max(...part.points.map(p => p[1]))) : part.position[1] + part.size[1] / 2));
  const factor = Number(height) > 0 && top > 0 ? Number(height) / top : 1;
  if (factor !== 1) for (const part of parts) {
    part.position = part.position.map(v => round(v * factor));
    if (!base(part)) part.size = part.size.map(v => round(v * factor));
    if (part.bevel) part.bevel = round(part.bevel * factor);
    if (part.profile) part.profile = part.profile.map(p => p.map(v => round(v * factor)));
    if (part.points) { part.points = part.points.map(p => p.map(v => round(v * factor))); part.radius = round(part.radius * factor); }
  }
  return parts;
}
