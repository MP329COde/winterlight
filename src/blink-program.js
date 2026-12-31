// Programme de clignotement composé par l'utilisateur : une grille « voies × temps ». Module pur.
//   { channels: 2..8, steps: [[niveau 0..1 par voie], …], tempo: temps par seconde,
//     fade: fondu entre deux temps, order: répartition des ampoules sur les voies, block: taille d'un groupe }
export const PROGRAM_LIMITS = { channels: [1, 8], steps: [1, 64], tempo: [.2, 24], block: [1, 60] };
export const PROGRAM_ORDERS = ['cycle', 'block', 'mirror', 'random'];
export const PROGRAM_ORDER_LABELS = { cycle: 'Une voie par ampoule', block: 'Par groupes', mirror: 'Aller-retour', random: 'Au hasard' };

const clamp = (value, [min, max], fallback) => Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;

// Programme nettoyé, ou undefined s'il est inutilisable.
export function cleanProgram(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Array.isArray(value.steps) || !value.steps.length) return undefined;
  const channels = Math.round(clamp(value.channels, PROGRAM_LIMITS.channels, value.steps[0]?.length || 4));
  const steps = value.steps.slice(0, PROGRAM_LIMITS.steps[1]).map(step => Array.from({ length: channels },
    (_, c) => Math.round(clamp(Array.isArray(step) ? step[c] : 0, [0, 1], 0) * 100) / 100));
  return { channels, steps, tempo: clamp(value.tempo, PROGRAM_LIMITS.tempo, 4), fade: value.fade === true,
    order: PROGRAM_ORDERS.includes(value.order) ? value.order : 'cycle', block: Math.round(clamp(value.block, PROGRAM_LIMITS.block, 5)) };
}

const hash = n => { const v = Math.sin(n * 12.9898 + 4.1) * 43758.5453; return v - Math.floor(v); };

export function programChannel(program, index) {
  const { channels, order, block } = program;
  if (order === 'block') return Math.floor(index / block) % channels;
  if (order === 'mirror') { const span = Math.max(1, channels * 2 - 2), k = index % span; return k < channels ? k : span - k; }
  if (order === 'random') return Math.floor(hash(index) * channels) % channels;
  return index % channels;
}

// Éclat (0..1,4) de l'ampoule n° index à l'instant donné, sur la même échelle que les rythmes intégrés.
export function programLevel(program, time, index, speed = 1) {
  if (!program?.steps?.length) return 1;
  const at = Math.max(0, time * speed * program.tempo), i = Math.floor(at), channel = programChannel(program, index);
  let level = program.steps[i % program.steps.length][channel] ?? 0;
  if (program.fade) {
    const next = program.steps[(i + 1) % program.steps.length][channel] ?? 0, u = at - i;
    level += (next - level) * u * u * (3 - 2 * u);
  }
  return .06 + level * 1.34;
}

const grid = (channels, count, fn) => Array.from({ length: count }, (_, s) => Array.from({ length: channels }, (_, c) => fn(c, s)));
const make = (channels, count, tempo, fn, extra = {}) => ({ channels, steps: grid(channels, count, fn), tempo, fade: false, order: 'cycle', block: 5, ...extra });

// Points de départ, à retoucher ensuite case par case.
export const PROGRAM_PRESETS = [
  { id: 'chase', label: 'Chenillard', program: make(4, 4, 6, (c, s) => c === s ? 1 : 0) },
  { id: 'alternate', label: 'Une sur deux', program: make(2, 2, 1.6, (c, s) => c === s ? 1 : 0) },
  { id: 'wave', label: 'Vague douce', program: make(6, 6, 4, (c, s) => [1, .7, .3, .1, .3, .7][(c - s + 6) % 6], { fade: true }) },
  { id: 'fill', label: 'Remplissage', program: make(6, 8, 4, (c, s) => c < s ? 1 : 0) },
  { id: 'flash', label: 'Double éclat', program: make(2, 12, 8, (c, s) => (c === 0 ? [0, 2] : [6, 8]).includes(s) ? 1 : .08) },
  { id: 'groups', label: 'Paquets', program: make(3, 3, 2, (c, s) => c === s ? 1 : .1, { order: 'block', block: 8 }) },
  { id: 'breathing', label: 'Respiration croisée', program: make(2, 2, .6, (c, s) => c === s ? 1 : .12, { fade: true }) },
  { id: 'stars', label: 'Étincelles', program: make(8, 16, 7, (c, s) => (s * 5 + c * 11) % 13 < 3 ? 1 : .2, { order: 'random' }) }
];
export const defaultProgram = () => structuredClone(PROGRAM_PRESETS[0].program);
