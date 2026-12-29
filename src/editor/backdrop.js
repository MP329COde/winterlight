// Sol, murs, plafond : le décor du fond. Un clic simple ne le sélectionne pas, pour ne pas le déplacer
// ou le supprimer par accident ; la hiérarchie et Alt+clic y donnent toujours accès.
const NAMES = /^(floor|ceiling|wall-(left|right|back|back-left|back-right|below-window|above-window)|log-walls|log-chinking|snow-ground|studio-ground)$/;
// size : [x, y, z] de l'objet. Une grande plaque mince (un des côtés < 50 cm, les deux autres > 2,5 m)
// est un sol ou un mur, même sans nom connu (décors 3D).
// Un tapis est mince et large comme un sol, mais on doit pouvoir le prendre d'un clic.
const RUGS = /^(rug|woven|oval|runner)$/;
export function isBackdrop(target, size) {
  if (String(target).split('/').some(part => RUGS.test(part.split(':')[0]))) return false;
  if (NAMES.test(String(target).split('/')[0].split(':')[0])) return true;
  if (!size) return false;
  const [thin, middle] = [...size].sort((a, b) => a - b);
  return thin < .5 && middle > 2.5;
}
