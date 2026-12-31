// Gestes sur la sélection : copier, couper, coller, grouper, verrouiller, aligner, répartir, poser.
import * as THREE from 'three';
import { t } from '../i18n.js';
import { solidBounds } from '../resting.js';
import { alignMoves, distributeMoves, freeGroup, groupMembers, pasteCopies, readClipboard, writeClipboard } from './arrange.js';

export function arrangeActions(ed, say) {
  const selected = () => ed.selectedItems.filter(item => item.kind === 'element')
    .map(item => ed.doc.elements.find(element => element.id === item.id)).filter(Boolean);
  const asItems = ids => ids.map(id => ({ kind: 'element', id }));
  const reselect = ids => ed.select({ kind: 'element', id: ids.at(-1) }, asItems(ids.slice(0, -1)));
  const holder = id => ed.viewport.overlay.holder(id);

  // Boîte réelle d'un élément ; son point de pose quand il n'a pas de surface (lumière).
  const boxed = element => {
    const node = holder(element.id), box = node ? solidBounds(node) : new THREE.Box3().makeEmpty();
    if (box.isEmpty()) { box.min.fromArray(element.position); box.max.fromArray(element.position); }
    return { id: element.id, position: element.position, min: box.min.toArray(), max: box.max.toArray() };
  };
  const movable = () => selected().filter(element => !element.locked);

  function apply(moves) {
    const ids = Object.keys(moves);
    if (!ids.length) return false;
    const keep = selected().map(element => element.id);
    ed.mutate(doc => { for (const element of doc.elements) if (moves[element.id]) element.position = moves[element.id]; }, 'element');
    for (const id of ids) ed.viewport.overlay.setElement(ed.doc.elements.find(element => element.id === id));
    ed.viewport.engine.renderer.shadowMap.needsUpdate = true;
    reselect(keep);
    return true;
  }

  // Premier sol ou dessus de meuble sous l'objet (lui-même et la sélection mis de côté).
  function floorUnder(box, skip) {
    const centre = [(box.min[0] + box.max[0]) / 2, box.min[1] + Math.min(.3, (box.max[1] - box.min[1]) / 2), (box.min[2] + box.max[2]) / 2];
    const ray = new THREE.Raycaster(new THREE.Vector3(...centre), new THREE.Vector3(0, -1, 0), 0, 30);
    ray.camera = ed.viewport.camera; // les halos (sprites) en ont besoin
    const usable = object => {
      if (!object.isMesh || object.isInstancedMesh || (object.material?.transparent && object.material.opacity < .9)) return false;
      for (let o = object; o; o = o.parent) if (!o.visible || skip.has(o)) return false;
      return true;
    };
    return ray.intersectObjects(ed.viewport.engine.scene.children, true).find(hit => usable(hit.object))?.point.y ?? null;
  }

  const lifted = (element, box, y) => [element.position[0], Math.round((element.position[1] + y - box.min[1]) * 1000) / 1000, element.position[2]];

  return {
    selectedElements: selected,

    copy({ quiet = false } = {}) {
      // Un objet du décor se copie aussi : il devient une « copie du décor » au collage.
      const decor = ed.decorElement();
      // L'original reste à sa place : la copie se colle à côté.
      if (decor) { decor.position[0] += .4; decor.position[2] += .4; }
      const elements = [...selected(), ...(decor ? [decor] : [])];
      if (!elements.length) return false;
      try { writeClipboard(localStorage, elements); } catch { say(t('Copie impossible : le stockage du navigateur est plein.'), 'error'); return false; }
      if (!quiet) say(t('{count} élément(s) copié(s). Ctrl+V pour coller, ici ou dans une autre scène.', { count: elements.length }));
      return true;
    },
    cut() { if (this.copy({ quiet: true })) ed.deleteSelection({ confirmed: true }); },
    paste() {
      const copies = pasteCopies(ed.doc.elements, readClipboard(localStorage));
      if (!copies.length) { say(t('Rien à coller : copiez d’abord un élément (Ctrl+C).'), 'error'); return; }
      if (!ed.mutate(doc => { doc.elements.push(...copies); }, 'element')) return;
      const ids = copies.map(copy => copy.id);
      for (const id of ids) ed.viewport.overlay.setElement(ed.doc.elements.find(element => element.id === id));
      ed.viewport.overlay.apply(ed.viewport.engine.settings);
      reselect(ids);
      say(t('{count} élément(s) collé(s).', { count: ids.length }));
    },

    group() {
      const ids = new Set(selected().map(element => element.id));
      if (ids.size < 2) { say(t('Choisissez au moins deux éléments (Maj+clic) pour les grouper.'), 'error'); return; }
      const name = freeGroup(ed.doc.elements), keep = [...ids];
      ed.mutate(doc => { for (const element of doc.elements) if (ids.has(element.id)) element.group = name; }, 'meta');
      reselect(keep);
      say(t('Éléments groupés : un clic dans la vue les prend ensemble, la hiérarchie un par un.'));
    },
    ungroup() {
      const keep = selected().map(element => element.id);
      const ids = new Set(keep.flatMap(id => groupMembers(ed.doc.elements, id)));
      if (!ids.size) return;
      ed.mutate(doc => { for (const element of doc.elements) if (ids.has(element.id)) delete element.group; }, 'meta');
      reselect(keep);
      say(t('Groupe défait.'));
    },

    toggleLock() {
      const elements = selected();
      if (!elements.length) return;
      const lock = elements.some(element => !element.locked), ids = new Set(elements.map(element => element.id));
      ed.mutate(doc => { for (const element of doc.elements) if (ids.has(element.id)) { if (lock) element.locked = true; else delete element.locked; } }, 'meta');
      reselect([...ids]);
      say(lock ? t('Verrouillé : ni déplacé ni supprimé tant qu’il l’est.') : t('Déverrouillé.'));
    },

    alignSelection(axis, edge) { apply(alignMoves(movable().map(boxed), axis, edge)); },
    distributeSelection(axis) {
      const items = movable().map(boxed);
      if (items.length < 3) { say(t('Choisissez au moins trois éléments pour les répartir.'), 'error'); return; }
      apply(distributeMoves(items, axis));
    },

    dropToFloor() {
      const elements = movable(), skip = new Set(elements.map(element => holder(element.id)));
      const moves = {};
      for (const element of elements) {
        const box = boxed(element), y = floorUnder(box, skip);
        if (y !== null && Math.abs(y - box.min[1]) > .001) moves[element.id] = lifted(element, box, y);
      }
      if (!apply(moves)) say(t('Déjà posé (ou rien en dessous).'));
    },
    // Les autres éléments viennent sur le dessus du dernier choisi.
    putOnTop() {
      const support = selected().at(-1), others = movable().filter(element => element.id !== support?.id);
      if (!support || !others.length) return;
      const base = boxed(support), moves = {};
      for (const element of others) {
        const box = boxed(element), position = lifted(element, box, base.max[1]);
        if (others.length === 1) for (const i of [0, 2]) position[i] = Math.round((position[i] + (base.min[i] + base.max[i]) / 2 - (box.min[i] + box.max[i]) / 2) * 1000) / 1000;
        moves[element.id] = position;
      }
      apply(moves);
    }
  };
}
