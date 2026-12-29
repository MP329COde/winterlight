// Ce qui distingue deux versions d'un document de scène, pour « Annulé : … » et « Rétabli : … ».
import { t } from '../i18n.js';
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
export function describeChange(before, after) {
  const old = new Map(before.elements.map(item => [item.id, item]));
  const now = new Map(after.elements.map(item => [item.id, item]));
  const lists = [
    [after.elements.filter(item => !old.has(item.id)), t('ajout de « {name} »'), t('ajout de {count} éléments')],
    [before.elements.filter(item => !now.has(item.id)), t('suppression de « {name} »'), t('suppression de {count} éléments')],
    [after.elements.filter(item => old.has(item.id) && !same(old.get(item.id), item)), t('modification de « {name} »'), t('modification de {count} éléments')]
  ];
  for (const [items, one, many] of lists) {
    if (items.length === 1) return one.replace('{name}', items[0].name || items[0].id);
    if (items.length) return many.replace('{count}', items.length);
  }
  if (!same(before.camera, after.camera)) return t('caméra');
  if (['remove', 'overrides', 'hiddenBase'].some(key => !same(before[key], after[key]))) return t('objets de la scène');
  return t('réglages de la scène');
}
