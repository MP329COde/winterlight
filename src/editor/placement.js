// Section « Placement » en tête de l'inspecteur : hauteur, orientation, taille et actions, à place fixe.
import * as THREE from 'three';
import { el } from './fields.js';
import './transform.css';
import { t } from '../i18n.js';
import { turn, faceCamera } from './placing.js';

const yawOf = object => THREE.MathUtils.radToDeg(new THREE.Euler().setFromQuaternion(object.quaternion, 'YXZ').y);

export function placementSection(ed) {
  const viewport = ed.viewport, steps = viewport?.steps;
  const items = viewport?.group.filter(item => item.object) ?? [];
  // Verrouillé, sol ou mur : rien à placer.
  if (!steps || !items.length || !steps.movable) return null;
  const first = () => viewport.group.find(item => item.object)?.object;
  const lamp = items.every(item => item.object.getObjectByProperty('isLight', true) && !item.object.getObjectByProperty('isMesh', true));
  const keys = ed.studio?.prefs.keys ?? { translate: 'g', rotate: 'r', scale: 's' };

  const button = (label, run, title = label, key = null) => {
    const node = el('button', { type: 'button', className: 'ed-button secondary', title }, label, key ? el('kbd', { textContent: key.toUpperCase() }) : null);
    node.addEventListener('click', run);
    return node;
  };
  const row = (label, ...nodes) => el('div', { className: 'ed-placement-row' }, el('span', { textContent: label }), ...nodes);

  // Curseur et valeur exacte liés : l'objet suit en direct, une seule étape d'annulation par geste.
  function control(label, { min, max, step, read, write }) {
    const range = el('input', { type: 'range', min, max, step, ariaLabel: label });
    const number = el('input', { type: 'number', step, ariaLabel: label });
    const apply = value => {
      if (!Number.isFinite(value)) return;
      let base = null;
      steps.live((object, was) => write(object, was, base ??= was, value));
    };
    range.addEventListener('input', () => { apply(Number(range.value)); number.value = range.value; });
    range.addEventListener('change', () => steps.flush());
    number.addEventListener('change', () => { apply(Number(number.value)); steps.flush(); });
    // Entrée valide et rend le clavier à la vue : G, R, S agissent aussitôt après.
    number.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === 'Escape') number.blur(); });
    const show = () => {
      const object = first();
      if (!object) return;
      const value = +read(object).toFixed(2);
      if (document.activeElement !== range) { range.max = Math.max(max, Math.ceil(value)); range.min = Math.min(min, Math.floor(value)); range.value = value; }
      if (document.activeElement !== number) number.value = value;
    };
    return { node: row(label, range, number), show };
  }

  const height = control(t('Hauteur'), {
    min: 0, max: 4, step: .01, read: object => object.position.y,
    write: (object, was, base, value) => { object.position.y = was.position.y + value - base.position.y; }
  });
  const spin = control(t('Orientation'), {
    min: -180, max: 180, step: 1, read: yawOf,
    write: (object, was, base, value) => {
      const euler = new THREE.Euler().setFromQuaternion(base.quaternion, 'YXZ');
      turn(object, THREE.MathUtils.degToRad(value) - euler.y, was.quaternion);
    }
  });
  const controls = lamp ? [height] : [height, spin];
  // Même choix que les boutons sous la vue et les touches : la fonction des flèches.
  const tools = [['translate', t('Déplacer')], ['rotate', t('Tourner')], ['scale', t('Taille')]].filter(([mode]) => !lamp || mode === 'translate')
    .map(([mode, label]) => {
      const node = button(label, () => ed.setGizmo(mode), label, keys[mode]);
      node.dataset.mode = mode;
      return node;
    });
  ed.placementUpdate = () => {
    for (const item of controls) item.show();
    for (const node of tools) node.setAttribute('aria-pressed', String(node.dataset.mode === viewport.gizmo.mode));
  };
  ed.placementUpdate();

  const resize = factor => () => steps.edit(object => object.scale.multiplyScalar(factor));
  return el('section', { className: 'ed-placement', ariaLabel: t('Placement') },
    el('div', { className: 'ed-placement-buttons' }, ...tools),
    ...controls.map(item => item.node),
    lamp ? null : row(t('Taille'), button('−', resize(1 / 1.1), t('Plus petit')), button('+', resize(1.1), t('Plus grand'))),
    el('div', { className: 'ed-placement-buttons' },
      button(t('Poser'), () => ed.dropToFloor(), t('Poser sur ce qu’il y a dessous')),
      lamp ? null : button(t('Face à moi'), () => steps.edit(object => faceCamera(viewport, object)), t('Tourner l’objet vers la caméra')),
      button(t('Dupliquer'), () => ed.duplicate(), t('Dupliquer (Ctrl+D)'))));
}
