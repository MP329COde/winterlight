// Démarrage prudent : avant de construire la scène 3D, on regarde l'appareil et la visite précédente.
// Sur un téléviseur ou une machine faible, ou si la scène n'avait pas fini de se charger la dernière
// fois (plantage, gel), rien de lourd n'est calculé tant que l'utilisateur n'a pas choisi.
import { t } from './i18n.js';
import { deviceTier } from './device-tier.js';
import { createBootGuard } from './boot-guard.js';
import { tvDevice } from './settings.js';

const CHOICE = 'winterlight.startup.v1';
export const STARTUP_CHOICES = ['video', 'light', 'full'];

/** Signaux du matériel, sans rien construire de lourd ; rien n'est transmis. */
export function readSignals(env = globalThis) {
  const signals = {
    tv: tvDevice(env), software: false, gpu: '', maxTextureSize: 16384,
    cores: env.navigator?.hardwareConcurrency || 4, memory: env.navigator?.deviceMemory || null
  };
  try {
    const gl = env.document?.createElement('canvas').getContext('webgl2') || env.document?.createElement('canvas').getContext('webgl');
    if (!gl) return { ...signals, software: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    signals.gpu = String((ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || '');
    signals.maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 16384;
    signals.software = /swiftshader|llvmpipe|software/i.test(signals.gpu);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { signals.software = true; }
  return signals;
}

/**
 * Faut-il demander avant de charger ? `choice` : réponse mémorisée ; `failures` : démarrages non terminés.
 * Après un plantage, une réponse « vidéo » reste valable (elle ne calcule rien), les autres sont redemandées.
 */
export function startupDecision({ tier, failures = 0, choice = null }) {
  if (failures > 0) return choice === 'video' ? { ask: false, choice, crashed: true } : { ask: true, choice: null, crashed: true };
  if (STARTUP_CHOICES.includes(choice)) return { ask: false, choice, crashed: false };
  return { ask: tier === 'weak', choice: null, crashed: false };
}

export function createStartup(storage, env = globalThis) {
  const guard = createBootGuard(storage);
  const read = () => { try { return storage?.getItem(CHOICE) ?? null; } catch { return null; } };
  const params = new URLSearchParams(env.location?.search ?? '');
  // Navigateur piloté (tests, précalcul) : pas de panneau, sauf demande explicite par ?demarrage=1.
  const automated = !!env.navigator?.webdriver && !params.has('demarrage');
  const native = !!env.__TAURI_INTERNALS__;
  const tier = automated ? 'capable' : params.has('demarrage') ? 'weak' : deviceTier(readSignals(env));
  // L'application de bureau n'est jamais une télé : seul un plantage précédent y déclenche le panneau.
  const decision = automated ? { ask: false, choice: null, crashed: false }
    : startupDecision({ tier: native && tier === 'weak' ? 'modest' : tier, failures: guard.failures(), choice: params.has('demarrage') ? null : read() });
  return {
    ...decision, tier,
    remember(choice) { try { storage?.setItem(CHOICE, choice); } catch { /* stockage indisponible */ } },
    /** À appeler juste avant de construire la scène : la visite est « en cours » jusqu'à succeed(). */
    begin() {
      if (automated) return;
      guard.succeed(); guard.begin();
      // Quitter ou recharger la page normalement n'est pas un plantage.
      env.addEventListener?.('pagehide', () => guard.succeed(), { once: true });
    },
    succeed() { guard.succeed(); }
  };
}

/** Panneau posé sur l'aperçu. Résout avec 'video', 'light' ou 'full'. */
export function askStartup(container, { crashed = false, videos = true } = {}) {
  return new Promise(resolve => {
    const panel = document.createElement('div');
    panel.className = 'startup-panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-labelledby', 'startup-title');
    const title = Object.assign(document.createElement('h2'), { id: 'startup-title', textContent: t(crashed ? 'La dernière ouverture ne s’est pas terminée' : 'Comment afficher les fonds sur cet appareil ?') });
    const intro = Object.assign(document.createElement('p'), { textContent: t('Cet appareil risque de peiner à calculer la 3D. Choisissez avant de charger ; les réglages restent modifiables.') });
    panel.append(title, intro);
    const add = (choice, label, detail) => {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'startup-choice'; button.dataset.startup = choice;
      button.append(Object.assign(document.createElement('strong'), { textContent: t(label) }), Object.assign(document.createElement('small'), { textContent: t(detail) }));
      button.addEventListener('click', () => { panel.remove(); resolve(choice); });
      panel.append(button);
      return button;
    };
    const first = videos ? add('video', 'Fonds vidéo (conseillé)', 'Déjà calculés : légers, et téléchargeables pour le hors connexion.') : null;
    const light = add('light', '3D allégée', 'Sans ombres ni effets, 30 images par seconde.');
    add('full', '3D complète', 'Pour un ordinateur récent. Peut bloquer une télé.');
    container.append(panel);
    (first ?? light).focus();
  });
}
