// Assistant de première configuration : langue et thème, ambiance, qualité
// recommandée selon le matériel détecté, puis intégration au bureau.
import { t, translateTree, setLanguage, resolveLanguage, ensureLanguage, LANGUAGE_NAMES, language } from './i18n.js';
import { LANGUAGES, profiles } from './settings.js';
import { PRIORITIES, planMachine } from './machine-plan.js';

/** Estimation locale du matériel ; rien n'est transmis. */
export async function detectHardware() {
  const info = {
    cores: navigator.hardwareConcurrency || 4,
    memory: navigator.deviceMemory || null,
    pixels: Math.round(screen.width * screen.height * (window.devicePixelRatio || 1) ** 2 / 1e5) / 10,
    gpu: '', integrated: true, refresh: 60
  };
  try {
    const gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    info.gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER) || '';
    info.integrated = !/nvidia|geforce|rtx|gtx|radeon (rx|pro)|rx \d|arc a\d|apple m\d (pro|max|ultra)/i.test(info.gpu);
    if (/swiftshader|llvmpipe|software/i.test(info.gpu)) info.software = true;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { /* WebGL indisponible */ }
  // Fréquence d'affichage mesurée sur une demi-seconde. L'aperçu 3D se charge en même
  // temps et retarde des images : la moyenne sous-estimerait l'écran (20 Hz au lieu de
  // 120). Le quart le plus court des intervalles reflète la vraie cadence de l'écran.
  info.refresh = await new Promise(resolve => {
    const deltas = []; let last = 0; const start = performance.now();
    const done = () => {
      const sorted = deltas.filter(d => d > 2).sort((a, b) => a - b);
      const interval = sorted[Math.floor(sorted.length / 4)];
      const hz = interval ? Math.round(1000 / interval / 10) * 10 : 60;
      resolve(hz >= 30 && hz <= 500 ? hz : 60);
    };
    const step = now => {
      if (last) deltas.push(now - last);
      last = now;
      if (now - start < 500 || deltas.length < 8) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
    setTimeout(done, 1500);
  });
  return info;
}

// Ce que l'utilisateur veut privilégier (PRIORITIES, src/machine-plan.js) ; partagé avec Bureau et écrans.
export const priorityChoices = [
  ['quality', 'Le plus beau rendu', 'Tous les effets que la machine peut tenir'],
  ['balanced', 'Équilibre', 'Beau et fluide sans pousser la machine'],
  ['quiet', 'Silence', 'Charge réduite, ventilateurs au calme'],
  ['battery', 'Autonomie', 'Le moins d’énergie possible']
];

const scenes = [
  ['fireplace', 'Cheminée d’hiver', 'Feu, bougies et sapin'],
  ['forest', 'Forêt enchantée', 'Neige, lune et aurore'],
  ['tree', 'Sapin de Noël', 'Décorations, neige et cadeaux'],
  ['night', 'Nuit d’hiver', 'Montagnes, lune et nuages'],
  ['cabin', 'Chalet d’hiver', 'Feu et vue sur la forêt enneigée']
];
const qualities = [
  ['minimal', 'Minimal', 'Ordinateurs anciens'],
  ['economy', 'Économie', 'Portables et GPU intégrés'],
  ['balanced', 'Équilibré', 'La plupart des machines'],
  ['high', 'Élevé', 'GPU dédié'],
  ['ultra', 'Ultra', 'GPU puissant, écran 120 Hz']
];

function choices(items, selected, attribute, extra = () => '') {
  return `<div class="choice-grid" role="group">${items.map(([value, label, detail]) =>
    `<button type="button" class="choice" data-${attribute}="${value}" aria-pressed="${value === selected}"><strong>${t(label)}</strong><small>${t(detail)}</small>${extra(value)}</button>`).join('')}</div>`;
}
/** Phrase décrivant le plan : cadence et charge estimée du GPU. */
export function planSummary(plan, measuring = false) {
  if (!plan || measuring) return t('Analyse du matériel…');
  if (plan.load == null) return t('Mesure impossible : réglage estimé d’après le matériel.');
  return t('Estimation : {fps} i/s, processeur graphique occupé à environ {load} %.', { fps: plan.fps, load: Math.min(100, Math.round(plan.load * 100)) });
}

const toggle = (id, label, detail, checked, disabled = false) =>
  `<label class="setting-row"><span><strong>${t(label)}</strong><small>${t(detail)}</small></span><input id="${id}" type="checkbox" role="switch" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''} /></label>`;

export function startOnboarding({ settings, native, desktop, apply, measure = async () => null }) {
  document.querySelector('.onboarding')?.remove();
  const draft = {
    language: settings.language, theme: settings.theme, scene: ['fireplace', 'forest', 'tree', 'night', 'cabin'].includes(settings.scene) ? settings.scene : 'fireplace',
    // Niveau choisi à la main ; null : celui du plan calculé pour cette machine.
    level: settings.onboarded && settings.profile !== 'custom' ? settings.profile : null,
    priority: settings.priority, wallpaper: !!settings.wallpaperEnabled,
    autostart: !!desktop()?.autostart,
    // Première configuration : 10 min proposées ; ensuite, le choix existant (« Jamais » compris) est conservé.
    screensaverMinutes: settings.onboarded ? settings.screensaverMinutes : (native ? 10 : 0),
    batteryMode: settings.batteryMode, pauseOnHeat: settings.pauseOnHeat, pauseOnFullscreen: settings.pauseOnFullscreen
  };
  let hardware = null, bench = null, measuring = true;
  const plan = level => hardware ? planMachine(hardware, bench, draft.priority, level) : null;
  const steps = ['Bienvenue', 'Ambiance', 'Qualité', ...(native ? ['Bureau'] : []), 'Terminé'];
  let index = 0;
  const previousFocus = document.activeElement;
  const root = document.createElement('div');
  root.className = 'onboarding';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'onboarding-title');
  document.body.append(root);
  const refresh = () => { if (root.isConnected && steps[index] === 'Qualité') { read(); render(); } };
  detectHardware().then(async info => {
    hardware = info; refresh();
    bench = await measure().catch(() => null);
    measuring = false; refresh();
  });

  const views = {
    Bienvenue: () => `
      <p class="eyebrow">${t('BIENVENUE')}</p><h2 id="onboarding-title">${t('Un hiver sur votre bureau.')}</h2>
      <p class="intro">${t('Quelques réglages pour commencer. Tout reste modifiable ensuite.')}</p>
      <label class="field">${t('Langue')}<select id="ob-language"><option value="auto">${t('Automatique')}</option>${LANGUAGES.map(code => `<option value="${code}" ${draft.language === code ? 'selected' : ''}>${LANGUAGE_NAMES[code]}</option>`).join('')}</select></label>
      <label class="field">${t('Thème')}<select id="ob-theme">${[['midnight', 'Midnight Pine'], ['snowlight', 'Snowlight'], ['system', 'Système']].map(([v, l]) => `<option value="${v}" ${draft.theme === v ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></label>`,
    Ambiance: () => `
      <p class="eyebrow">${t('AMBIANCE')}</p><h2 id="onboarding-title">${t('Choisir une scène')}</h2>
      <p class="intro">${t('Elle sert d’aperçu, de fond animé et d’écran de veille.')}</p>
      ${choices(scenes, draft.scene, 'scene')}`,
    Qualité: () => {
      const advised = plan()?.level, chosen = plan(draft.level);
      return `
      <p class="eyebrow">${t('PERFORMANCES')}</p><h2 id="onboarding-title">${t('Qualité graphique')}</h2>
      <p class="intro">${t('Choisissez ce qui compte le plus. Winterlight mesure cet appareil et règle le reste.')}</p>
      ${choices(priorityChoices, draft.priority, 'priority')}
      ${choices(qualities, draft.level ?? advised ?? 'balanced', 'profile', value => `<span class="data">${profiles[value].fps} ${t('i/s')} · ${Math.round(profiles[value].scale * 100)} %</span>${value === advised ? `<span class="recommended">${t('Recommandé')}</span>` : ''}`)}
      <p class="hardware" aria-live="polite">${planSummary(chosen, measuring)}</p>
      <p class="hardware" data-i18n-skip>${hardware ? `${hardware.gpu || 'GPU ?'} · ${hardware.cores} ${t('cœurs')}${hardware.memory ? ` · ≥ ${hardware.memory} ${language() === 'fr' ? 'Gio' : 'GiB'}` : ''} · ${hardware.refresh} Hz` : ''}</p>`;
    },
    Bureau: () => {
      const state = desktop();
      const supported = state?.wallpaperSupported;
      return `
      <p class="eyebrow">${t('INTÉGRATION AU SYSTÈME')}</p><h2 id="onboarding-title">${t('Bureau et démarrage')}</h2>
      <p class="intro">${t(supported ? 'Winterlight peut animer le fond d’écran de tous vos écrans.' : state?.reason || 'Le fond animé n’est pas disponible sur ce système.')}</p>
      ${toggle('ob-wallpaper', 'Activer le fond animé', state?.monitors?.length > 1 ? `${state.monitors.length} écrans détectés` : 'Sous les icônes du bureau', draft.wallpaper && supported, !supported)}
      ${toggle('ob-autostart', 'Lancer à l’ouverture de session', 'Winterlight démarre dans la zone de notification.', draft.autostart)}
      ${toggle('ob-heat', 'Pause en cas de surchauffe', 'GPU au-delà de 85 °C ou alerte thermique du système.', draft.pauseOnHeat)}
      ${toggle('ob-fullscreen', 'Pause pendant un jeu ou une vidéo', 'Application en plein écran au premier plan.', draft.pauseOnFullscreen)}
      <label class="field">${t('Sur batterie')}<select id="ob-battery">${[['economy', 'Passer en mode économie'], ['pause', 'Mettre en pause'], ['ignore', 'Ne rien changer']].map(([v, l]) => `<option value="${v}" ${draft.batteryMode === v ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></label>
      <label class="field">${t('Écran de veille Winterlight')}<select id="ob-screensaver">${[[0, 'Jamais'], [1, '1 minute'], [3, '3 minutes'], [5, '5 minutes'], [10, '10 minutes'], [15, '15 minutes'], [30, '30 minutes'], [60, '1 heure']].map(([v, l]) => `<option value="${v}" ${draft.screensaverMinutes === v ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></label>`;
    },
    Terminé: () => `
      <p class="eyebrow">${t('C’EST PRÊT')}</p><h2 id="onboarding-title">${t('Bonnes fêtes d’hiver.')}</h2>
      ${native ? `<p class="intro">${t('Fermer la fenêtre garde Winterlight actif dans la zone de notification. Utilisez « Quitter Winterlight » pour l’arrêter.')}</p>` : ''}
      <p class="intro">${t('Relancez cet assistant à tout moment depuis Apparence.')}</p>`
  };

  function read() {
    const value = id => root.querySelector(`#${id}`);
    if (value('ob-language')) draft.language = value('ob-language').value;
    if (value('ob-theme')) draft.theme = value('ob-theme').value;
    if (value('ob-wallpaper')) {
      draft.wallpaper = value('ob-wallpaper').checked; draft.autostart = value('ob-autostart').checked;
      draft.pauseOnHeat = value('ob-heat').checked; draft.pauseOnFullscreen = value('ob-fullscreen').checked;
      draft.batteryMode = value('ob-battery').value; draft.screensaverMinutes = Number(value('ob-screensaver').value);
    }
  }

  function render() {
    const name = steps[index];
    root.innerHTML = `<div class="onboarding__dialog">
      <aside class="onboarding__aside"><div class="brand"><span>Winterlight</span></div>
        <ol class="onboarding__steps">${steps.map((step, i) => `<li ${i === index ? 'aria-current="step"' : ''} ${i < index ? 'data-done' : ''}>${t(step)}</li>`).join('')}</ol>
        <p>${t('Les réglages restent sur cet appareil.')}</p></aside>
      <div class="onboarding__main"><div class="onboarding__body">${views[name]()}</div>
        <div class="onboarding__actions"><button type="button" class="button secondary" data-action="skip">${t(index === steps.length - 1 ? 'Fermer' : 'Passer')}</button>
          <div>${index > 0 ? `<button type="button" class="button secondary" data-action="back">${t('Retour')}</button>` : ''}<button type="button" class="button primary" data-action="next">${t(index === steps.length - 1 ? 'Commencer' : 'Continuer')}</button></div></div></div></div>`;
    root.querySelectorAll('[data-scene]').forEach(button => button.addEventListener('click', () => { draft.scene = button.dataset.scene; render(); }));
    root.querySelectorAll('[data-profile]').forEach(button => button.addEventListener('click', () => { read(); draft.level = button.dataset.profile; render(); }));
    root.querySelectorAll('[data-priority]').forEach(button => button.addEventListener('click', () => {
      draft.priority = button.dataset.priority; draft.level = null;
      draft.batteryMode = PRIORITIES[draft.priority].batteryMode; draft.pauseOnHeat = true;
      render();
    }));
    root.querySelector('#ob-language')?.addEventListener('change', event => {
      draft.language = event.target.value;
      const wanted = resolveLanguage(draft.language);
      ensureLanguage(wanted).then(() => { setLanguage(wanted); render(); });
    });
    root.querySelector('[data-action="next"]').focus();
  }

  async function finish() {
    read();
    root.querySelector('[data-action="next"]')?.setAttribute('aria-busy', 'true');
    await apply({
      onboarded: true, language: draft.language, theme: draft.theme, scene: draft.scene,
      // Le plan est un point de départ : la cadence mesurée l'allège ensuite si la machine ne suit pas.
      ...(plan(draft.level)?.settings ?? { priority: draft.priority, profile: draft.level ?? 'balanced', ...profiles[draft.level ?? 'balanced'], automatic: true }),
      batteryMode: draft.batteryMode, pauseOnHeat: draft.pauseOnHeat, pauseOnFullscreen: draft.pauseOnFullscreen,
      screensaverMinutes: draft.screensaverMinutes, wallpaperEnabled: draft.wallpaper
    }, native ? { wallpaper: draft.wallpaper, autostart: draft.autostart } : {});
    close();
  }
  function close() {
    root.remove();
    document.removeEventListener('keydown', onKey);
    translateTree(document.body);
    previousFocus?.focus?.();
  }
  function onKey(event) {
    if (event.key === 'Escape') { apply({ onboarded: true }); close(); }
    if (event.key === 'Tab') {
      const focusable = [...root.querySelectorAll('button, select, input')].filter(el => !el.disabled);
      const first = focusable[0], last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  }
  root.addEventListener('click', event => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (!action) return;
    read();
    if (action === 'skip') { if (index === steps.length - 1) finish(); else { apply({ onboarded: true }); close(); } }
    else if (action === 'back') { index--; render(); }
    else if (index === steps.length - 1) finish();
    else { index++; render(); }
  });
  document.addEventListener('keydown', onKey);
  render();
}
