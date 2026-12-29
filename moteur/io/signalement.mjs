// Ce que le moteur doit dire de lui-même : les problèmes d'un calcul, du plus grave au moins grave, et quoi faire. Module pur.
// Un problème « grave » veut dire que la scène peut être fausse ; en mode rapide, il propose de relancer en approfondi.
const pour = v => `${Math.round(v * 100)} %`;

// Construits sous un autre nom (façades, arbres de la forêt, terrain) : leur absence de la liste ne veut rien dire.
const AILLEURS = new Set(['maison', 'mur', 'forêt', 'relief', 'montagne', 'colline', 'terrain', 'neige au sol', 'ciel', 'eau', 'herbe', 'chemin']);
// Éléments assez grands pour se voir, sans aucun objet à leur nom dans la scène écrite ; et ceux dont la silhouette est loin de la photo.
export function compterObjets(elements, scene, mesure) {
  const ids = scene.map(e => e.id), la = id => ids.some(i => i === id || i.startsWith(`${id}-`)), vus = elements.filter(e => !AILLEURS.has(e.type) && e.aire >= .05);
  return { total: vus.length, manquants: vus.filter(e => !la(e.id)).length, faibles: vus.filter(e => la(e.id) && mesure.elements[e.id]?.iou < .3).length };
}

// Les éléments vus sur la photo que la scène affichée ne contient pas, les plus grands d'abord, avec leur cadre (points de 0 à 1) pour les rechercher.
export function manquants(elements, ids) {
  const la = id => ids.some(i => i === id || i.startsWith(`${id}-`));
  return elements.filter(e => !AILLEURS.has(e.type) && e.aire >= .05 && e.boite && !la(e.id)).sort((a, b) => b.aire - a.aire).slice(0, 40).map(e => {
    const [x0, y0, x1, y1] = e.boite.map(v => Math.max(0, Math.min(1, v / 1000)));
    return { id: e.id, type: e.type, points: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] };
  });
}

// mode ; detoureur : nom ou null ; lieu : { lieu, confiance } ; camera : { fragile, champ, bas, haut } ; couverture : 0 à 1 ; absents : instruments manquants ;
// objets : { total, manquants, faibles } (éléments vus, pas construits, mal recouverts) ; scene : la scène a-t-elle été construite ?
export function signaler({ mode, detoureur, lieu, camera, couverture, absents = [], objets, scene, assistant = null }) {
  const l = [], dire = (gravite, sujet, message) => l.push({ gravite, sujet, message });
  if (!detoureur) dire('grave', 'inventaire', 'Aucun détoureur n’est installé : les objets de la photo ne peuvent pas être reconnus.');
  if (detoureur && !scene) dire('grave', 'scène', 'La scène 3D n’a pas pu être construite.');
  if (lieu && lieu.confiance < .25) dire('grave', 'lieu', `Dedans ou dehors ? La photo ne permet pas de trancher (confiance ${pour(lieu.confiance)}).`);
  if (camera?.fragile) dire(camera.haut - camera.bas > 6 ? 'grave' : 'mineur', 'caméra', `Le point de vue est incertain : champ entre ${Math.round(camera.bas)}° et ${Math.round(camera.haut)}°. Les distances peuvent être fausses.`);
  if (couverture !== null && couverture !== undefined && couverture < .9) dire(couverture < .75 ? 'grave' : 'mineur', 'inventaire', `${pour(1 - couverture)} de la photo n’est relié à aucun élément.`);
  if (objets?.total) {
    const m = objets.manquants / objets.total, f = objets.faibles / objets.total;
    if (m > .02) dire(m > .15 ? 'grave' : 'mineur', 'objets', `${objets.manquants} éléments vus sur ${objets.total} n’apparaissent pas dans la scène.`);
    if (f > .1) dire(f > .4 ? 'grave' : 'mineur', 'objets', `${objets.faibles} éléments sur ${objets.total} ont une forme ou une place à corriger.`);
  }
  if (assistant) dire('mineur', 'assistant', `${assistant} Le calcul seul a été utilisé.`);
  for (const a of absents) dire('mineur', 'instruments', `Instrument ignoré : ${a}.`);
  l.sort((a, b) => (a.gravite === 'mineur') - (b.gravite === 'mineur')); const graves = l.filter(p => p.gravite === 'grave').length;
  const conseil = mode === 'rapide' ? graves ? 'Le mode rapide a rencontré un gros problème : relancez en mode approfondi.' : 'Calcul rapide : les petits objets éloignés peuvent manquer. Le mode approfondi les cherche de près.' : graves ? 'Vérifiez la scène avant de l’utiliser, ou essayez une photo plus nette ou plus large.' : null;
  return { mode, graves, relancer_en_approfondi: mode === 'rapide' && graves > 0, conseil, problemes: l };
}
