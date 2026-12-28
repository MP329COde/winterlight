// Deux avis sur le champ de la caméra : les arêtes de la photo, et les réseaux (GeoCalib, Depth Anything). Quand les réseaux
// s'accordent entre eux et contredisent nettement les arêtes, le moteur ne tranche pas : il le demandera à l'utilisateur.
export const ACCORD = 1.12, ECART = 1.12;

// Rend le champ des réseaux à proposer, ou null s'il n'y a pas lieu de demander.
export function champAProposer(camera, indices = []) {
  const champs = indices.map(i => i.champ).filter(v => v > 0).sort((a, b) => a - b);
  if (champs.length < 2 || champs.at(-1) / champs[0] > ACCORD) return null;
  const milieu = champs.reduce((s, v) => s + v, 0) / champs.length;
  return Math.max(camera.champ / milieu, milieu / camera.champ) > ECART ? Math.round(milieu * 10) / 10 : null;
}
