// Compositions d'extérieur prêtes à peupler : forêt, chalet, village, marché. L'IA choisit le thème et la
// richesse, les places sont calculées ici : rien ne se chevauche, la caméra voit l'ensemble et les éléments
// déjà présents restent où ils sont. Tout est fait d'éléments ordinaires, repris à la main un par un.
// Module pur ; repère : y vers le haut, la caméra regarde vers -z, les façades sont tournées vers +z.
import { createRandom } from '../editor/scatter-random.js';

export const THEMES = ['forest', 'chalet', 'village', 'market'];
export const RICHNESS = ['low', 'medium', 'high'];
const AMOUNT = { low: .55, medium: 1, high: 1.45 };

// Rayon au sol d'un élément, pour ne rien superposer.
export function footprint(element) {
  const p = element.params ?? {}, scale = Math.max(...(element.scale ?? [1, 1, 1]).filter((v, i) => i !== 1));
  const radius = {
    conifer: () => (p.height ?? 3.6) * .24, tree: () => (p.height ?? 2.4) * .3, house: () => Math.hypot(p.width ?? 3, p.depth ?? 2.4) / 2,
    streetlamp: () => .35, snowman: () => (p.height ?? 1.5) * .3, marketstall: () => (p.width ?? 2) * .6, lightarch: () => .25,
    fence: () => .15, stringlights: () => 0, light: () => 0, tracks: () => 0, snowdrift: () => (p.width ?? 2.4) * .3,
    bench: () => (p.width ?? 1.5) / 2, logpile: () => (p.width ?? 1.1) / 2, sled: () => .5, reindeer: () => .6, lantern: () => .2,
    lightdecor: () => .5 * (p.size ?? 1), yarddecor: () => .4 * (p.size ?? 1), brazier: () => .5, mailbox: () => .25, candycane: () => .2,
    santasleigh: () => 1.3 * (p.size ?? 1), bandstand: () => (p.width ?? 3) * .6, woodbridge: () => (p.length ?? 3) / 2, bridge: () => (p.length ?? 4.5) / 2, wirefence: () => .15, gate: () => .2, icepond: () => Math.max(p.width ?? 5, p.depth ?? 3.5) / 2, river: () => (p.width ?? 3) / 2,
    cobblepath: () => 0, drystonewall: () => .3, carousel: () => 2.2 * (p.size ?? 1), icesculpture: () => .6 * (p.size ?? 1), frozenfountain: () => 1.15 * (p.size ?? 1), campfire: () => 1.9 * (p.size ?? 1)
  }[element.type];
  return (radius ? radius() : .5) * scale;
}

const round = value => Math.round(value * 100) / 100 || 0;

export function composeScene({ theme = 'forest', richness = 'medium', seed = 1, existing = [], trees = ['nordmann'] } = {}) {
  if (!THEMES.includes(theme)) throw new Error(`theme : ${THEMES.join(', ')} (reçu « ${theme} »).`);
  if (!RICHNESS.includes(richness)) richness = 'medium';
  const random = createRandom(`${theme}-${seed}`), amount = AMOUNT[richness];
  const between = (min, max) => min + (max - min) * random();
  const pick = list => list[Math.floor(random() * list.length) % list.length];
  const elements = [];
  // Ce qui occupe déjà le sol.
  const taken = existing.filter(item => !item.hidden).map(item => [item.position[0], item.position[2], footprint(item)]);
  const free = (x, z, radius) => taken.every(([tx, tz, other]) => Math.hypot(x - tx, z - tz) >= (radius + other) * .9);
  const counts = {};
  const add = (type, name, x, z, params = {}, more = {}) => {
    counts[name] = (counts[name] ?? 0) + 1;
    const element = { type, name: `${name} ${counts[name]}`, position: [round(x), more.y ?? 0, round(z)], rotation: [0, round(more.turn ?? 0), 0], params };
    elements.push(element);
    const radius = footprint(element);
    if (radius) taken.push([x, z, radius]);
    return element;
  };
  // Une place libre au hasard dans une zone ; rien si elle est pleine.
  const drop = (type, name, zone, params = {}, turn = 0) => {
    const radius = footprint({ type, params });
    for (let attempt = 0; attempt < 60; attempt++) {
      const x = between(zone[0], zone[1]), z = between(zone[2], zone[3]);
      if (free(x, z, radius)) return add(type, name, x, z, params, { turn });
    }
    return null;
  };
  const forest = (count, zone, heights, name = 'Sapin') => {
    for (let i = 0; i < count; i++) drop('conifer', name, zone, { model: pick(trees), height: round(between(...heights)) }, between(0, 360));
  };
  const lamp = (x, z, intensity = 9, color = '#ffb469') => elements.push({ type: 'light', name: `Lueur ${counts.Lueur = (counts.Lueur ?? 0) + 1}`, position: [x, 1.6, z], rotation: [0, 0, 0],
    params: { kind: 'point', color, intensity, distance: 7, motion: 'flicker' } });

  let camera = { position: [0, 2.3, 9], target: [0, 1.4, -2], fov: 48 };
  if (theme === 'forest') {
    // Clairière au milieu, lisière qui monte vers le fond : trois plans de profondeur.
    add('tracks', 'Traces', .6, 4.5, { kind: 'deer', length: 9, curve: -25, depth: .06 });
    drop('snowman', 'Bonhomme de neige', [1.2, 2.4, -.5, 1], { height: 1.3 }, -15);
    drop('reindeer', 'Renne', [-2.6, -1.4, -2.5, -1], { height: 1.4, finish: 'wood' }, 35);
    for (let i = 0; i < 3 * amount; i++) drop('snowdrift', 'Congère', [-6, 6, -6, 2], { width: round(between(1.6, 3.2)), height: round(between(.2, .5)), seed: i + seed });
    forest(Math.round(5 * amount), [-7.5, -3.4, -1, 3], [2.6, 4.2], 'Sapin de devant');
    forest(Math.round(5 * amount), [3.4, 7.5, -1, 3], [2.6, 4.2], 'Sapin de devant');
    forest(Math.round(12 * amount), [-10, 10, -9, -3.5], [2.8, 5]);
    forest(Math.round(16 * amount), [-15, 15, -18, -10], [4, 6.5], 'Sapin du fond');
    drop('lantern', 'Lanterne', [-1.8, -.8, 1.5, 3], { height: .5, glow: 1.6 });
    lamp(-1.2, 1.8, 7);
  } else if (theme === 'chalet') {
    add('house', 'Chalet', 0, -4, { architecture: 'chalet', width: 5.2, depth: 3.8, stories: 2, lit: true, snow: true });
    add('stringlights', 'Guirlande de façade', 0, -1.95, { length: 5.2, sag: .18, swags: 5, colors: 'warm', greenery: true }, { y: 2.75 });
    add('tree', 'Sapin de Noël', -3.9, -1.6, { model: pick(trees), height: 3, lights: true, ornaments: true, snow: true });
    drop('snowman', 'Bonhomme de neige', [2.6, 3.8, -.8, .6], { height: 1.35 }, -20);
    add('logpile', 'Tas de bûches', 3.5, -3.2, { width: 1.4, rows: 5, snow: true }, { turn: -90 });
    add('sled', 'Luge', -2.1, -.2, { length: 1.1, snow: true }, { turn: 40 });
    for (const [x, z] of [[-1.1, -.6], [1.1, -.6], [-1.2, 1.8], [1.2, 1.8]]) add('lantern', 'Lanterne', x, z, { height: .45, glow: 1.3 });
    add('tracks', 'Traces', .2, 4.6, { kind: 'boots', length: 6, curve: 4, depth: .06 });
    for (const x of [-4.6, 4.6]) add('fence', 'Clôture', x, 1.4, { length: 3.6, snow: true }, { turn: x < 0 ? 12 : -12 });
    drop('brazier', 'Braséro', [-3.4, -2.4, .2, 1], { size: .7, smoke: true });
    forest(Math.round(5 * amount), [-10, -5, -6, 1], [3, 5]);
    forest(Math.round(5 * amount), [5, 10, -6, 1], [3, 5]);
    forest(Math.round(14 * amount), [-14, 14, -16, -8], [4, 6.5], 'Sapin du fond');
    for (let i = 0; i < 3 * amount; i++) drop('snowdrift', 'Congère', [-7, 7, -3, 3], { width: round(between(1.4, 2.8)), height: round(between(.18, .4)), seed: i + seed });
    lamp(-1.6, -1.4, 11); lamp(1.6, -1.4, 11);
    camera = { position: [1.4, 2.4, 7.8], target: [0, 1.7, -3], fov: 48 };
  } else if (theme === 'village') {
    // Deux rangées de maisons tournées vers la rue, la chapelle ferme la perspective.
    add('house', 'Chapelle', 0, -13, { architecture: 'chapel', width: 3.4, depth: 3.6, stories: 2 });
    const styles = ['cottage', 'colombage', 'brick', 'stone', 'chalet', 'shop', 'cabin', 'manor'];
    const walls = ['#e8d3b0', '#c9b49a', '#d8c0b0', '#b9c4bd'];
    const rows = Math.max(2, Math.round(3 * Math.min(amount, 1.2)));
    for (let i = 0; i < rows; i++) {
      for (const side of [-1, 1]) {
        add('house', 'Maison', side * (4.3 + i * .35 + between(-.2, .2)), -1.6 - i * 3.6, { architecture: styles[(i * 2 + (side > 0 ? 1 : 0) + seed) % styles.length],
          width: round(between(2.7, 3.3)), depth: 2.4, stories: i ? 2 : 1 + (side > 0 ? 1 : 0), wallColor: pick(walls), lit: true }, { turn: -side * (52 - i * 8) });
      }
    }
    add('tree', 'Sapin de la place', -1.5, -7, { model: pick(trees), height: 4, lights: true, ornaments: true, snow: true, lightColor: 'gold' });
    for (const [x, z] of [[-2, .8], [2, -1.6], [-2.1, -4.4], [2.2, -7.4], [-2.4, -10], [2.4, -10.5]]) add('streetlamp', 'Réverbère', x, z, { height: 2.7, lit: true });
    add('lightarch', 'Arche lumineuse', 0, -2.6, { width: 3.6, height: 3, colors: 'warm' });
    add('stringlights', 'Guirlande de rue', 0, -5.6, { length: 7, sag: .6, swags: 3, colors: 'multicolor' }, { y: 3.1 });
    drop('marketstall', 'Étal', [1.2, 2.6, -5.2, -3.8], { width: 1.8, lights: true }, -40);
    drop('snowman', 'Bonhomme de neige', [-2.2, -1, -1.6, 0], { height: 1.2 }, 25);
    drop('bench', 'Banc', [1.2, 2.2, -8.4, -6.6], { width: 1.4 }, -90);
    drop('reindeer', 'Renne', [-1.4, -.2, -10.5, -9], { height: 1.3, finish: 'gold' }, 20);
    add('tracks', 'Traces', 0, 5, { kind: 'boots', length: 13, curve: 3, density: 3, depth: .05 });
    for (const x of [-4.4, 4.4]) add('fence', 'Clôture', x, 2.4, { length: 3.4, snow: true });
    forest(Math.round(5 * amount), [-12, -7.5, -10, 1], [3, 5]);
    forest(Math.round(5 * amount), [7.5, 12, -10, 1], [3, 5]);
    forest(Math.round(12 * amount), [-14, 14, -21, -16], [4.5, 7], 'Sapin du fond');
    lamp(-1.9, .8, 9); lamp(2, -1.6, 9); lamp(0, -7, 12);
    camera = { position: [.4, 3.2, 9], target: [0, 1.6, -5], fov: 52 };
  } else {
    for (const [i, [x, z]] of [[-3.2, -1], [3.2, -1], [-3.4, -5], [3.4, -5]].entries()) add('marketstall', 'Étal', x, z, { width: 2.2, lights: true, awning: ['#a5141f', '#1f5c3a', '#243c78', '#a5141f'][i] }, { turn: -Math.sign(x) * 55 });
    add('tree', 'Grand sapin', 0, -8, { model: pick(trees), height: 4.5, lights: true, ornaments: true, snow: true });
    add('lightarch', 'Arche lumineuse', 0, 1, { width: 3.8, height: 3.1, colors: 'warm' });
    for (const z of [-2.8, -6]) add('stringlights', 'Guirlande', 0, z, { length: 8, sag: .7, swags: 3, colors: 'warm' }, { y: 3 });
    for (const [x, z] of [[-1.9, -3], [1.9, -3], [-2.2, -7.5], [2.2, -7.5]]) add('streetlamp', 'Réverbère', x, z, { height: 2.6 });
    add('brazier', 'Braséro', 1.1, -4.2, { size: .7, smoke: true });
    drop('bench', 'Banc', [-2.2, -1.2, -4.8, -3.6], { width: 1.4 }, 90);
    drop('yarddecor', 'Pile de cadeaux', [-1.6, 1.6, -7, -6], { item: 'giftpile' });
    add('tracks', 'Traces', 0, 5, { kind: 'boots', length: 12, curve: 2, density: 4, depth: .05 });
    forest(Math.round(6 * amount), [-11, -6, -12, 0], [3, 5]);
    forest(Math.round(6 * amount), [6, 11, -12, 0], [3, 5]);
    forest(Math.round(12 * amount), [-13, 13, -18, -11], [4, 6.5], 'Sapin du fond');
    lamp(-2.8, -1, 9); lamp(2.8, -1, 9); lamp(0, -7, 12);
    camera = { position: [0, 2.8, 8], target: [0, 1.6, -4], fov: 52 };
  }
  const settings = { skyMood: theme === 'forest' ? 'night' : 'blueHour', snow: true, snowSpeed: .8,
    fog: true, fogDensity: theme === 'village' ? .022 : .028, exposure: theme === 'forest' ? 1.35 : 1.2, moonLight: theme === 'forest' ? 1.5 : 1.1, lights: true };
  return { theme, elements, camera, settings };
}
