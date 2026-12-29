// Une pièce reconstruite sans plafond laisse voir le ciel : un plafond posé au sommet des murs (module pur).
const round = value => Math.round(value * 100) / 100;

// Rend l'élément à ajouter, ou null s'il n'y a pas de pièce (moins de deux murs) ou déjà un plafond.
export function ceilingFor(elements) {
  if (elements.some(element => /^(plafond|voute)/.test(element.id))) return null;
  const walls = elements.filter(element => element.type === 'wall' && /^mur/.test(element.id) && element.params?.points?.length);
  if (walls.length < 2) return null;
  const world = element => element.params.points.map(point => point.map((value, axis) => value * (element.scale?.[axis] ?? 1) + element.position[axis]));
  const points = elements.filter(element => element.type === 'wall' && /^mur/.test(element.id)).flatMap(world);
  const span = axis => [Math.min(...points.map(p => p[axis])), Math.max(...points.map(p => p[axis]))];
  const [x0, x1] = span(0), [, top] = span(1), [z0, z1] = span(2);
  if (x1 - x0 < 1 || top < 1.5) return null;
  // Des murs seulement au fond : le plafond avance quand même vers la caméra.
  const front = Math.max(z1, z0 + 4);
  return { type: 'slab', id: 'plafond-ajoute', name: 'Plafond', position: [0, 0, 0],
    params: { points: [[x0, top, front], [x1, top, front], [x1, top, z0], [x0, top, z0]].map(p => p.map(round)), color: '#d8cfc2', thickness: .1 } };
}
