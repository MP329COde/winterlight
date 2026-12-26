// Page « Éclairage » : ambiances en un clic, réglage de chaque famille de sources, lune et ombres, lampes posées
// d'un clic dans l'aperçu. Les données et leur validation sont dans light-rig.js.
import './light-studio.css';
import { t, number } from './i18n.js';
import {
  GROUP_DEFAULTS, LAMP_DEFAULTS, LAMP_LIMIT, LAMP_LOOKS, LIGHT_GROUPS, LIGHT_MOTIONS, LIGHT_SCENES,
  applyLightScene, globalOf, groupOf, lampsOf, matchingScene, withGlobal, withGroup, withLamps
} from './light-rig.js';
import { surfaceAt } from './scene-view.js';

const escapeHtml = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GROUP_COLORS = { sky: '#8fa9c9', moon: '#d6e4ff', fire: '#ff8a3a', candles: '#ffc46b', lamps: '#ffd9a0', strings: '#f0b63e', windows: '#ffb45e' };
const percent = value => number(value, { style: 'percent', maximumFractionDigits: 0 });
const signed = value => `${value > 0 ? '+' : ''}${number(value, { maximumFractionDigits: 1 })}`;
const metres = value => `${number(value, { maximumFractionDigits: 1 })} m`;
const degrees = value => `${number(value, { maximumFractionDigits: 0 })}°`;

const GLOBALS = [
  ['moonTurn', 'Direction de la lune', -180, 180, 5, degrees],
  ['moonHeight', 'Hauteur de la lune', -1, 1, .05, signed],
  ['shadowSoft', 'Douceur des ombres', 0, 3, .1, percent],
  ['shadowDepth', 'Profondeur des ombres', 0, 1, .05, percent],
  ['halo', 'Halo autour des lumières', 0, 1, .05, percent]
];

const slider = (label, attributes, min, max, step) => `<label class="field">${escapeHtml(t(label))} <output></output><input type="range" ${attributes} min="${min}" max="${max}" step="${step}" /></label>`;
const choices = table => Object.entries(table).map(([value, label]) => `<option value="${value}">${escapeHtml(t(label))}</option>`).join('');

export function initLightStudio({ section, preview, canvas, getSettings, getEngine, patch, onPage }) {
  const $ = selector => section.querySelector(selector);
  const rig = () => getSettings().lightRig;
  let placing = null, chosen = 0, language = '';

  const scenesBox = $('[data-light-scenes-grid]'), groupsBox = $('[data-light-groups]'), globalsBox = $('[data-light-globals]');
  const lampsBox = $('[data-light-lamps]'), placeButton = $('[data-place-lamp]'), placeHint = $('[data-place-hint]');

  // Pendant qu'un curseur bouge : aperçu direct dans le moteur ; la valeur est enregistrée au relâchement.
  // Une boucle précalculée est affichée telle quelle : le premier geste l'enregistre pour passer en temps réel.
  function change(next, live) {
    const engine = getEngine();
    if (live && engine?.previewLightRig && (engine.photo?.state ?? 'off') === 'off') engine.previewLightRig(next);
    else patch({ lightRig: next });
  }

  function build() {
    language = document.documentElement.lang;
    scenesBox.innerHTML = LIGHT_SCENES.map(item => `<button type="button" class="light-scene" data-light-scene="${item.id}" aria-pressed="false">
      <span class="light-swatch" style="--a:${item.swatch[0]};--b:${item.swatch[1]};--c:${item.swatch[2]}" aria-hidden="true"></span>
      <strong>${escapeHtml(t(item.label))}</strong><small>${escapeHtml(t(item.hint))}</small></button>`).join('');
    groupsBox.innerHTML = Object.entries(LIGHT_GROUPS).map(([id, label]) => `<details class="light-group" data-light-group="${id}">
      <summary><i style="--lamp:${GROUP_COLORS[id]}" aria-hidden="true"></i><span>${escapeHtml(t(label))}</span><output data-summary></output></summary>
      <div class="light-group-body">
        ${slider('Puissance', 'data-key="power"', 0, 3, .05)}
        ${slider('Température', 'data-key="warmth"', -1, 1, .1)}
        <label class="field">${escapeHtml(t('Animation'))}<select data-key="motion">${choices(LIGHT_MOTIONS)}</select></label>
        <div class="field light-color"><label>${escapeHtml(t('Couleur'))}<input type="color" data-key="color" /></label>
          <button type="button" class="button secondary" data-clear-color>${escapeHtml(t('Couleur d’origine'))}</button></div>
      </div></details>`).join('');
    globalsBox.innerHTML = GLOBALS.map(([key, label, min, max, step]) => slider(label, `data-global="${key}"`, min, max, step)).join('');
  }

  const setRange = (input, value, format) => {
    if (document.activeElement !== input || Number(input.value) !== value) input.value = String(value);
    input.style.setProperty('--p', `${(input.value - input.min) / (input.max - input.min) * 100}%`);
    input.closest('.field').querySelector('output').textContent = format(value);
  };

  function syncGroups(value) {
    const census = getEngine()?.rig?.census?.() ?? null;
    for (const box of groupsBox.children) {
      const id = box.dataset.lightGroup, group = groupOf(value, id);
      box.hidden = !!census && !census[id];
      setRange(box.querySelector('[data-key=power]'), group.power, percent);
      setRange(box.querySelector('[data-key=warmth]'), group.warmth, signed);
      box.querySelector('[data-key=motion]').value = group.motion;
      box.querySelector('[data-key=color]').value = group.color || GROUP_COLORS[id];
      box.querySelector('[data-clear-color]').disabled = !group.color;
      box.querySelector('summary i').style.setProperty('--lamp', group.color || GROUP_COLORS[id]);
      box.classList.toggle('is-off', group.power === 0);
      box.querySelector('[data-summary]').textContent = group.power === 0 ? t('Éteint') : percent(group.power);
    }
  }

  function syncLamps(value) {
    const lamps = lampsOf(value, getSettings());
    chosen = Math.min(chosen, Math.max(0, lamps.length - 1));
    placeButton.disabled = lamps.length >= LAMP_LIMIT && placing === null;
    placeButton.textContent = placing !== null ? t('Annuler') : t('Poser une lampe');
    placeHint.textContent = placing !== null ? t('Cliquez dans l’aperçu à l’endroit voulu. Échap pour annuler.')
      : lamps.length >= LAMP_LIMIT ? t('Six lampes au plus par scène.') : t('Une lampe se pose d’un clic sur un mur, un meuble ou le sol.');
    // Reconstruit seulement si le nombre ou le choix change : un curseur en cours de glissement garde la main.
    const key = `${lamps.length}|${chosen}|${document.documentElement.lang}`;
    if (lampsBox.dataset.key !== key) {
      lampsBox.dataset.key = key;
      lampsBox.innerHTML = !lamps.length ? '' : `<div class="light-tabs" role="group" aria-label="${escapeHtml(t('Mes lampes'))}">${lamps.map((lamp, i) =>
        `<button type="button" data-lamp="${i}" aria-pressed="${i === chosen}"><i aria-hidden="true"></i>${escapeHtml(t('Lampe {n}', { n: i + 1 }))}</button>`).join('')}</div>
        <div class="light-lamp">
          <label class="field">${escapeHtml(t('Aspect'))}<select data-lamp-key="look">${choices(LAMP_LOOKS)}</select></label>
          <label class="field light-color">${escapeHtml(t('Couleur'))}<input type="color" data-lamp-key="color" /></label>
          ${slider('Puissance', 'data-lamp-key="power"', 0, 4, .05)}
          ${slider('Portée', 'data-lamp-key="reach"', 1, 20, .5)}
          ${slider('Hauteur', 'data-lamp-key="height"', 0, 6, .05)}
          <label class="field">${escapeHtml(t('Animation'))}<select data-lamp-key="motion">${choices(LIGHT_MOTIONS)}</select></label>
          <label class="setting-row"><span><strong>${escapeHtml(t('Ombres portées'))}</strong><small>${escapeHtml(t('Plus réaliste, mais demande plus de calcul.'))}</small></span><input type="checkbox" role="switch" data-lamp-key="shadow" /></label>
          <div class="light-actions"><button type="button" class="button secondary" data-move-lamp>${escapeHtml(t('Déplacer'))}</button><button type="button" class="button secondary" data-remove-lamp>${escapeHtml(t('Retirer'))}</button></div>
        </div>`;
    }
    lampsBox.querySelectorAll('[data-lamp] i').forEach((dot, i) => dot.style.setProperty('--lamp', lamps[i].color));
    const lamp = lamps[chosen];
    if (!lamp) return;
    for (const input of lampsBox.querySelectorAll('[data-lamp-key]')) {
      const key = input.dataset.lampKey;
      if (input.type === 'checkbox') input.checked = lamp[key];
      else if (input.type === 'range') setRange(input, lamp[key], key === 'power' ? percent : metres);
      else input.value = lamp[key];
    }
  }

  function sync(value = rig()) {
    if (language !== document.documentElement.lang) build();
    const current = matchingScene(value);
    for (const button of scenesBox.children) button.setAttribute('aria-pressed', String(button.dataset.lightScene === current));
    syncGroups(value);
    const hasMoon = !groupsBox.querySelector('[data-light-group=moon]').hidden;
    for (const [key, , , , , format] of GLOBALS) {
      const input = globalsBox.querySelector(`[data-global="${key}"]`);
      input.closest('.field').hidden = key.startsWith('moon') && !hasMoon;
      setRange(input, globalOf(value, key), format);
    }
    syncLamps(value);
  }

  // Valeur choisie dans un contrôle → nouvel éclairage, ou null si le contrôle n'est pas du studio.
  function edited(input) {
    const read = () => input.type === 'range' ? Number(input.value) : input.type === 'checkbox' ? input.checked : input.value;
    if (input.dataset.global) return withGlobal(rig(), { [input.dataset.global]: read() });
    if (input.dataset.key) return withGroup(rig(), input.closest('[data-light-group]').dataset.lightGroup, { [input.dataset.key]: read() });
    if (input.dataset.lampKey) return withLamps(rig(), getSettings(), lampsOf(rig(), getSettings()).map((lamp, i) => i === chosen ? { ...lamp, [input.dataset.lampKey]: read() } : lamp));
    return null;
  }
  section.addEventListener('input', event => {
    if (event.target.type !== 'range' && event.target.type !== 'color') return;
    const next = edited(event.target);
    if (next) { change(next, true); sync(next); }
  });
  section.addEventListener('change', event => { const next = edited(event.target); if (next) change(next, false); });

  section.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const { lightScene, lamp } = button.dataset, settings = getSettings();
    if (lightScene) change(applyLightScene(rig(), lightScene), false);
    else if ('clearColor' in button.dataset) change(withGroup(rig(), button.closest('[data-light-group]').dataset.lightGroup, { color: GROUP_DEFAULTS.color }), false);
    else if (lamp !== undefined) { chosen = Number(lamp); sync(); lampsBox.querySelector(`[data-lamp="${chosen}"]`)?.focus(); }
    else if ('placeLamp' in button.dataset) aim(placing === null ? -1 : null);
    else if ('moveLamp' in button.dataset) aim(chosen);
    else if ('removeLamp' in button.dataset) { change(withLamps(rig(), settings, lampsOf(rig(), settings).filter((_, i) => i !== chosen)), false); placeButton.focus(); }
  });

  // Mode pose : −1 pour une nouvelle lampe, sinon le numéro de la lampe à déplacer.
  function aim(target) {
    placing = target;
    preview.toggleAttribute('data-placing', target !== null);
    if (target !== null && !getSettings().pinPreview) patch({ pinPreview: true });
    sync();
    if (target !== null) preview.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  preview.addEventListener('click', event => {
    if (placing === null || event.target.closest('button, a, input, select')) return;
    // Avant le clic qui ouvre le réglage d'un objet (features-ui.js).
    event.stopImmediatePropagation();
    const box = canvas().getBoundingClientRect();
    const at = surfaceAt(getEngine(), (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
    if (!at) { placeHint.textContent = t('Rien à cet endroit : visez un mur, un meuble ou le sol.'); return; }
    const lamps = lampsOf(rig(), getSettings()), target = placing;
    const list = target < 0 ? [...lamps, { ...LAMP_DEFAULTS, at }] : lamps.map((lamp, i) => i === target ? { ...lamp, at } : lamp);
    chosen = target < 0 ? list.length - 1 : target;
    placing = null; preview.removeAttribute('data-placing');
    change(withLamps(rig(), getSettings(), list), false);
  }, true);
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && placing !== null) { event.preventDefault(); aim(null); } });
  addEventListener('hashchange', () => { if (placing !== null && !onPage()) aim(null); });

  build();
  return { sync: () => sync() };
}
