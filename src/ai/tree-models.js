// Arbres modélisés quand aucun élément existant ne convient : pin à tronc nu, bouleau, arbre dépouillé.
// Recettes ordinaires (modifiables dans l'atelier 3D). Module pur, sans hasard : même graine, même arbre.
const round = value => Math.round(value * 1000) / 1000 || 0;
const noise = (i, k) => Math.abs((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1);
const BARK = { finish: 'wood', color: '#5a3f2e', roughness: .95 };
const BIRCH = { finish: 'plaster', color: '#d9d6cc', roughness: .9 };
const SNOW = { finish: 'plaster', color: '#e8eef5', roughness: .95 };

const tube = (points, radius, props) => ({ shape: 'tube', size: [1, 1, 1], position: [0, 0, 0], points: points.map(point => point.map(round)), radius: round(Math.max(.004, radius)), ...props });

function trunk(w, h, props, lean = .04) {
  return [0, 1, 2].map(i => tube([[w * lean * i * .4, h * i / 3, 0], [w * lean * (i + 1) * .4, h * (i + 1) / 3, 0]], w * (.052 - i * .014), props));
}

// Branches en étages ; chaque touffe est un éventail de pointes (aiguilles) coiffé de neige.
export function pine([w, h], seed = 1) {
  const parts = trunk(w, h, BARK);
  const tufts = 46;
  for (let i = 0; i < tufts; i++) {
    const u = i / (tufts - 1), y = h * (.46 + .52 * u) + (noise(i, seed) - .5) * h * .03, angle = i * 2.39996 + seed;
    // La couronne s'arrondit puis se resserre au sommet.
    const reach = w * .5 * (.4 + .6 * Math.sin(Math.PI * (.22 + .72 * u))) * (.65 + .7 * noise(i + seed, 1)) * (u > .93 ? .35 : 1);
    for (const [k, turn, part] of [[0, 0, 1], [1, .42, .72], [2, -.42, .72]]) {
      const a = angle + turn, length = reach * part, degrees = round(-a * 180 / Math.PI % 360);
      parts.push({ shape: 'cone', size: [w * .085, length, w * .14].map(round), position: [Math.cos(a) * length / 2, y - k * .03, Math.sin(a) * length / 2].map(round),
        rotation: [0, degrees, round(-90 - 8 + noise(i, k) * 18)], segments: 7, finish: 'fabric', color: k ? '#2b4632' : '#1f3727', roughness: 1 });
    }
    if (i % 2 === 0) parts.push({ shape: 'sphere', size: [reach * .55, w * .035, w * .12].map(round), position: [Math.cos(angle) * reach * .5, y + w * .05, Math.sin(angle) * reach * .5].map(round), rotation: [0, round(-angle * 180 / Math.PI % 360), 0], ...SNOW });
  }
  return parts.slice(0, 198);
}

function branches(w, h, props, seed, { count = 16, from = .35, snow = false } = {}) {
  const parts = [];
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1), y = h * (from + (.95 - from) * u), angle = i * 2.39996 + seed, reach = w * .46 * (1 - u * .55) * (.6 + .7 * noise(i, seed));
    const x = Math.cos(angle) * reach, z = Math.sin(angle) * reach;
    const mid = [x * .5, y + h * .045, z * .5], end = [x, y + h * .11, z];
    parts.push(tube([[w * .015, y, 0], mid, end], w * .011 * (1.2 - u), props));
    for (const side of [-1, 1]) parts.push(tube([mid, [mid[0] + Math.cos(angle + side) * reach * .4, mid[1] + h * .06, mid[2] + Math.sin(angle + side) * reach * .4]], w * .005 * (1.3 - u), props));
    if (snow) parts.push(tube([[w * .015, y + .02, 0], [mid[0], mid[1] + .02, mid[2]]], w * .006 * (1.2 - u), SNOW));
  }
  return parts;
}

export const birch = ([w, h], seed = 3) => [
  ...trunk(w, h * .97, BIRCH),
  // Marques sombres de l'écorce.
  ...Array.from({ length: 14 }, (_, i) => ({ shape: 'cylinder', size: [w * .085 * (1 - i / 22), .03 + noise(i, seed) * .05, w * .085 * (1 - i / 22)].map(round), position: [w * .016 * i / 14, h * (.05 + i * .047), 0].map(round), color: '#3a3833', finish: 'wood', roughness: 1 })),
  ...branches(w, h, BIRCH, seed, { count: 16, from: .42 })
];
export const bareTree = ([w, h], seed = 5) => [...trunk(w, h * .9, BARK, .08), ...branches(w, h, BARK, seed, { count: 20, from: .3, snow: true })];
