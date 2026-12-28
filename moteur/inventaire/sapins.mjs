// La détection appelle « sapin décoré » tout sapin vu à Noël. Un arbre sans un point allumé et de teinte froide partout
// (neige, aiguilles dans l'ombre) n'a aucune décoration : c'est un conifère, qui ne doit pas recevoir de guirlandes.
import { compter } from '../sortie/ampoules.mjs';

export function relireSapins(inventaire, photo) {
  if (!inventaire || !photo) return inventaire;
  const nu = e => {
    const m = e.type === 'sapin décoré' && inventaire.masques[e.id]; if (!m || m.w !== photo.width) return false;
    let aire = 0, chaud = 0;
    for (let k = 0; k < m.plages.length; k += 2) for (let i = m.plages[k]; i < m.plages[k] + m.plages[k + 1]; i++) { aire++; if (photo.data[3 * i] > photo.data[3 * i + 2] + 12) chaud++; }
    return aire > 0 && chaud < .1 * aire && compter(photo, m).points < 5;
  };
  const froids = new Set(inventaire.elements.filter(nu).map(e => e.id));
  return froids.size ? { ...inventaire, elements: inventaire.elements.map(e => froids.has(e.id) ? { ...e, type: 'conifère' } : e) } : inventaire;
}
