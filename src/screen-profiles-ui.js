// Interface des profils par écran (page « Bureau et écrans ») : un bloc « Personnaliser cet écran »
// par moniteur. La logique pure (validation, fusion, copie) est dans screen-profiles.js ; les profils
// sont enregistrés localement (localStorage « winterlight.screens.v1 ») et transmis aux fonds du bureau
// avec les réglages (embedScreens), sans passer par validateSettings.
import './screen-profiles.css';
import { number, t, translateTree } from './i18n.js';
import {
  LIMITS, LOOKS, QUALITIES, defaultProfile, isDefaultProfile, loadScreens, saveScreens, sanitiseProfile,
  setScreenProfile, resetScreenProfile, copyScreenProfile
} from './screen-profiles.js';

const LOOK_LABELS = { natural: 'Naturelle', cinematic: 'Cinéma', cozy: 'Chaleureuse', frost: 'Givrée', vintage: 'Pellicule ancienne' };
const QUALITY_LABELS = { economy: 'Économie', balanced: 'Équilibré', high: 'Élevé' };
const percent = value => number(value, { style: 'percent', maximumFractionDigits: 0 });
// Réglage numérique propre à l'écran : activé = valeur de l'écran, désactivé = réglage général.
const NUMERIC = [
  { key: 'exposure', label: 'Luminosité', format: value => `× ${value.toFixed(2)}`, general: s => s.exposure },
  { key: 'fps', label: 'Images par seconde max', format: value => t('{n} i/s', { n: value }), general: s => Math.min(s.fps, s.wallpaperFps) },
  { key: 'scale', label: 'Résolution', format: percent, general: s => s.scale * s.wallpaperScale },
  { key: 'particles', label: 'Particules', format: value => String(value), general: s => s.particles }
];
let counter = 0;

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name === 'class') node.className = value; else if (name === 'text') node.textContent = value; else node.setAttribute(name, value);
  }
  node.append(...children);
  return node;
}

/**
 * `ctx` : { storage, settings(): réglages courants, onChange(): à appeler après chaque modification (enregistre
 * et resynchronise), scenes: { get(), set(map) } (scène propre à chaque écran, déjà gérée par app.js),
 * rerender(): redessine la liste des écrans }.
 */
export function initScreenProfiles(ctx) {
  let screens = loadScreens(ctx.storage);
  const open = new Set();
  const mounted = new Map(); // identifiant d'écran → { refresh }
  // Annonce (lecteurs d'écran) des copies et réinitialisations ; ce nœud survit aux redessins de la liste.
  const status = el('p', { class: 'hint sp-status', role: 'status' });

  const profileOf = id => sanitiseProfile(screens[id]);
  function commit(next) {
    screens = next;
    saveScreens(ctx.storage, screens);
    for (const view of mounted.values()) view.refresh();
    ctx.onChange?.();
  }
  // Après un redessin de la liste, le focus revient au bouton qui vient d'être activé.
  const focusAction = (id, index) => document.querySelector(`.sp[data-screen="${CSS.escape(id)}"] .sp-actions`)?.children[index]?.focus();
  const announce = message => { status.textContent = message; };

  function block(monitor, others) {
    const id = monitor.id;
    const uid = `sp${++counter}`;
    const details = el('details', { class: 'sp', 'data-screen': id });
    if (open.has(id)) details.open = true;
    details.addEventListener('toggle', () => { if (details.open) open.add(id); else open.delete(id); });
    const summary = el('summary', { id: `${uid}-summary`, text: 'Personnaliser cet écran' });
    const owner = el('span', { id: `${uid}-owner`, class: 'sp-owner', text: monitor.name });
    const body = el('div', { class: 'sp-body', role: 'group', 'aria-labelledby': `${uid}-summary ${uid}-owner` });
    const intro = el('p', { class: 'hint', text: 'Ces réglages ne s’appliquent qu’à cet écran ; ce qui n’est pas modifié suit les réglages généraux.' });
    const controls = [];

    // Ambiance d'image et qualité.
    const select = (name, label, values, labels, key) => {
      const input = el('select', { id: `${uid}-${name}` });
      input.append(new Option('Comme le réglage général', ''), ...values.map(value => new Option(labels[value], value)));
      input.addEventListener('change', () => commit(setScreenProfile(screens, id, { [key]: input.value })));
      controls.push(() => { input.value = profileOf(id)[key]; });
      return el('label', { class: 'field sp-field', for: `${uid}-${name}` }, label, input);
    };
    body.append(intro,
      select('look', 'Ambiance d’image', LOOKS, LOOK_LABELS, 'look'),
      select('quality', 'Qualité graphique', QUALITIES, QUALITY_LABELS, 'quality'));

    // Réglages numériques : une case active la valeur propre à l'écran.
    for (const spec of NUMERIC) {
      const limit = LIMITS[spec.key];
      const check = el('input', { type: 'checkbox', id: `${uid}-${spec.key}-on` });
      const range = el('input', { type: 'range', id: `${uid}-${spec.key}`, min: limit.min, max: limit.max, step: limit.step });
      const out = el('output', { for: range.id });
      const label = el('label', { class: 'sp-check', for: check.id }, check, el('span', { text: spec.label }));
      const row = el('div', { class: 'sp-range' }, label, range, out);
      const draw = () => {
        const value = profileOf(id)[spec.key], on = value !== null;
        check.checked = on; range.disabled = !on;
        const shown = on ? value : Math.min(limit.max, Math.max(limit.min, spec.general(ctx.settings())));
        range.value = String(shown);
        range.setAttribute('aria-valuetext', spec.format(Number(range.value)));
        out.textContent = on ? spec.format(value) : t('Réglage général');
        range.style.setProperty('--p', `${((Number(range.value) - limit.min) / (limit.max - limit.min)) * 100}%`);
      };
      check.addEventListener('change', () => commit(setScreenProfile(screens, id, { [spec.key]: check.checked ? Number(range.value) : null })));
      range.addEventListener('input', () => {
        screens = setScreenProfile(screens, id, { [spec.key]: Number(range.value) });
        saveScreens(ctx.storage, screens);
        out.textContent = spec.format(profileOf(id)[spec.key]);
        details.classList.add('sp-custom');
        range.setAttribute('aria-valuetext', out.textContent);
        range.style.setProperty('--p', `${((Number(range.value) - limit.min) / (limit.max - limit.min)) * 100}%`);
        clearTimeout(range.timer);
        range.timer = setTimeout(() => ctx.onChange?.(), 120);
      });
      controls.push(draw);
      body.append(row);
    }

    // Pause propre à l'écran.
    const pause = el('input', { type: 'checkbox', role: 'switch', id: `${uid}-paused` });
    pause.addEventListener('change', () => commit(setScreenProfile(screens, id, { paused: pause.checked })));
    controls.push(() => { pause.checked = profileOf(id).paused; });
    body.append(el('label', { class: 'setting-row sp-switch', for: pause.id },
      el('span', {}, el('strong', { text: 'Mettre cet écran en pause' }), el('small', { text: 'Le fond de cet écran s’arrête ; les autres continuent.' })), pause));

    // Rotation des favoris : désactivée = l'écran garde la scène actuelle.
    const rotation = el('select', { id: `${uid}-rotation` });
    rotation.append(new Option('Comme le réglage général', 'inherit'), new Option('Désactivée sur cet écran (garde la scène actuelle)', 'off'));
    rotation.addEventListener('change', () => {
      const current = ctx.settings();
      commit(setScreenProfile(screens, id, rotation.value === 'off'
        ? { rotation: 'off', pinned: current.scene, pinnedPhoto: current.scene === 'photo' ? current.photoIndex : null }
        : { rotation: 'inherit', pinned: '', pinnedPhoto: null }));
    });
    controls.push(() => { rotation.value = profileOf(id).rotation; });
    body.append(el('label', { class: 'field sp-field', for: rotation.id }, 'Rotation des favoris', rotation));

    // Actions.
    const copy = el('button', { type: 'button', class: 'button secondary', text: 'Copier vers les autres écrans' });
    const reset = el('button', { type: 'button', class: 'button secondary', text: 'Réinitialiser cet écran' });
    copy.addEventListener('click', () => {
      const targets = others().filter(other => other !== id);
      if (!targets.length) { announce(t('Aucun autre écran à qui copier ce profil.')); return; }
      const scenes = { ...ctx.scenes.get() };
      for (const target of targets) { if (scenes[id]) scenes[target] = scenes[id]; else delete scenes[target]; }
      ctx.scenes.set(scenes);
      commit(copyScreenProfile(screens, id, targets));
      ctx.rerender?.(); focusAction(id, 0);
      announce(t('Profil copié vers {n} autre(s) écran(s).', { n: targets.length }));
    });
    reset.addEventListener('click', () => {
      const scenes = { ...ctx.scenes.get() };
      delete scenes[id];
      ctx.scenes.set(scenes);
      commit(resetScreenProfile(screens, id));
      ctx.rerender?.(); focusAction(id, 1);
      announce(t('Profil de l’écran réinitialisé.'));
    });
    body.append(el('div', { class: 'sp-actions' }, copy, reset));

    details.append(summary, owner, body);
    const refresh = () => {
      for (const draw of controls) draw();
      details.classList.toggle('sp-custom', !isDefaultProfile(screens[id]));
    };
    mounted.set(id, { refresh });
    refresh();
    translateTree(details);
    return details;
  }

  return {
    /** Profils courants (identifiant d'écran → profil), à joindre à la synchronisation (embedScreens). */
    screens: () => screens,
    /** Bloc « Personnaliser cet écran » d'un moniteur ; `others()` : identifiants des autres écrans. */
    block,
    /** À appeler avant de redessiner la liste des écrans (les blocs sont recréés). */
    beforeRender() { mounted.clear(); },
    /** Zone d'annonce (role=status), à placer à la fin de la liste des écrans. */
    status,
    /** Profil par défaut ? (tests) */
    defaultProfile
  };
}
