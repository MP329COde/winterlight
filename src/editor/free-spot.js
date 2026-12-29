// Place libre la plus proche d'un point visé, pour ne pas poser un nouvel élément dans un autre.
// boxes : emprises au sol déjà prises [{ minX, maxX, minZ, maxZ }] ; right : droite de la vue [x, z].
const MARGIN = .25, STEP = .5;
export function freeSpot([x, z], boxes, right = [1, 0]) {
  const taken = (px, pz) => boxes.some(b => px > b.minX - MARGIN && px < b.maxX + MARGIN && pz > b.minZ - MARGIN && pz < b.maxZ + MARGIN);
  if (!taken(x, z)) return [x, z];
  const [rx, rz] = right, length = Math.hypot(rx, rz) || 1, ux = rx / length, uz = rz / length;
  // À droite, à gauche, puis devant (vers la vue) et derrière, de plus en plus loin.
  const directions = [[ux, uz], [-ux, -uz], [-uz, ux], [uz, -ux]];
  for (let ring = 1; ring <= 6; ring++) for (const [dx, dz] of directions) {
    const px = x + dx * STEP * ring, pz = z + dz * STEP * ring;
    if (!taken(px, pz)) return [px, pz];
  }
  return [x, z];
}
