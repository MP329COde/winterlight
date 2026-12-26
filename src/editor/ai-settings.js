// Onglets « Contexte » et « Réglages » de l'assistant.
import { el, field } from './fields.js';
import { icon, setIcon } from './icons.js';

export const button = (text, title, onClick, className = 'ed-tool', name) => {
  const node = el('button', { type: 'button', className, textContent: text, title });
  if (name) { setIcon(node, name, text); node.setAttribute('aria-label', text || title); }
  node.addEventListener('click', onClick);
  return node;
};
const card = (title, ...children) => el('section', { className: 'ai-card' }, el('h3', { textContent: title }), ...children);
const hint = text => el('p', { className: 'ai-hint', textContent: text });
const row = (label, input, help) => el('label', { className: 'ed-field' }, el('span', { className: 'ed-field-label', textContent: label }), input, help ? el('small', { className: 'ai-hint', textContent: help }) : null);
const thousands = n => (n >= 1000 ? `${(Math.round(n / 100) / 10).toLocaleString('fr-FR')} k` : String(n));
const WINDOWS = [4096, 8192, 16384, 32768, 65536, 131072];
export const PARTS = [['system', 'Consignes'], ['tools', 'Outils'], ['chat', 'Discussion'], ['results', 'Résultats'], ['images', 'Images']];

const slider = (config, save, key, label, min, max, step, unit, help) => {
  const node = field(`ai-${key}`, { type: 'number', min, max, step, unit, integer: step >= 1 }, config[key], { label, onCommit: value => save({ [key]: value }) });
  if (help) node.append(hint(help));
  return node;
};
const toggle = (config, save, key, label, help) => {
  const node = field(`ai-${key}`, { type: 'bool' }, config[key], { label, onCommit: value => save({ [key]: value }) });
  return help ? el('div', { className: 'ai-toggle-row' }, node, hint(help)) : node;
};
const choice = (config, save, key, label, values) => field(`ai-${key}`, { type: 'enum', values }, config[key], { label, onCommit: value => save({ [key]: value }) });

export function renderContextTab(root, { config, usage, save, compact, preview }) {
  if (!config) { root.replaceChildren(hint('Chargement des réglages…')); return; }
  const window = usage?.window || config.contextTokens;
  const total = usage?.total ?? 0;
  const bar = el('div', { className: 'ai-gauge', role: 'img', ariaLabel: `Contexte : ${thousands(total)} sur ${thousands(window)} jetons` },
    ...PARTS.map(([key]) => { const part = el('span', { className: `ai-part ${key}` }); part.style.width = `${Math.min(100, (usage?.[key] ?? 0) / window * 100)}%`; return part; }));
  const threshold = el('i', { className: 'ai-threshold', title: 'Seuil de compression' });
  threshold.style.left = `${config.compactAt}%`;
  bar.append(threshold);
  const legend = el('ul', { className: 'ai-legend' }, ...PARTS.map(([key, label]) => el('li', {}, el('span', { className: `ai-dot ${key}` }), el('span', { textContent: label }), el('small', { textContent: thousands(usage?.[key] ?? 0) }))));
  const presets = el('div', { className: 'ai-presets', role: 'group', ariaLabel: 'Taille du contexte' }, ...WINDOWS.map(size => {
    const node = button(`${size / 1024} k`, `${size} jetons`, () => save({ contextTokens: size }), 'ai-chip');
    node.setAttribute('aria-pressed', String(config.contextTokens === size));
    return node;
  }));
  const exact = el('input', { type: 'number', min: 2048, step: 1024, value: config.contextTokens });
  exact.addEventListener('change', () => save({ contextTokens: exact.value }));
  const instructions = el('textarea', { rows: 4, value: config.instructions, placeholder: 'Ex. : ambiance chaleureuse, jamais plus de 3 sapins, palette rouge et or.' });
  instructions.addEventListener('change', () => save({ instructions: instructions.value }));

  root.replaceChildren(
    card('Occupation', el('p', { className: 'ai-figure' }, el('strong', { textContent: thousands(total) }), ` / ${thousands(window)} jetons estimés`),
      bar, legend, usage?.measured ? hint(`Dernier appel mesuré par le modèle : ${thousands(usage.measured)} jetons.`) : null,
      button('Compresser maintenant', 'Résumer le début de la conversation', compact, 'ed-button secondary', 'reset')),
    card('Taille de la fenêtre', presets, row('Valeur exacte (jetons)', exact, 'Modèles locaux : transmise à Ollama et LM Studio. Plus grande = plus de mémoire occupée.')),
    card('Compression automatique',
      slider(config, save, 'compactAt', 'Compresser à partir de', 30, 95, 5, '%'),
      slider(config, save, 'keepRecent', 'Messages récents gardés entiers', 2, 40, 1),
      slider(config, save, 'keepImages', 'Rendus gardés en mémoire', 0, 8, 1, '', 'La photo de référence reste toujours.'),
      slider(config, save, 'toolResultChars', 'Longueur des anciens résultats', 100, 8000, 100, 'car.'),
      slider(config, save, 'maxOutputTokens', 'Longueur maximale d’une réponse', 256, 32000, 256, 'jetons')),
    card('Ce que l’IA sait', toggle(config, save, 'sceneContext', 'Joindre la scène et la sélection', 'Chaque demande emporte l’état actuel de l’éditeur.'),
      row('Consignes permanentes', instructions, 'Ajoutées à chaque conversation.'),
      el('details', { className: 'ai-preview' }, el('summary', { textContent: 'Voir ce qui sera joint' }), el('pre', { textContent: config.sceneContext ? preview() : 'Rien : option désactivée.' }))));
}

export function renderSettingsTab(root, { config, models, save, modelAction, blenderText, pullState }) {
  if (!config) { root.replaceChildren(hint('Chargement des réglages…')); return; }
  const local = config.provider === 'ollama' || config.provider === 'lmstudio';
  const baseUrl = el('input', { type: 'url', placeholder: 'https://…/v1', value: config.baseUrl });
  baseUrl.addEventListener('change', () => save({ baseUrl: baseUrl.value }, true));
  const apiKey = el('input', { type: 'password', autocomplete: 'off', placeholder: config.hasKey ? 'clé enregistrée' : 'aucune clé' });
  apiKey.addEventListener('change', () => save({ apiKey: apiKey.value }, true));
  const blenderPath = el('input', { type: 'text', placeholder: 'détecté automatiquement', value: config.blenderPath });
  blenderPath.addEventListener('change', () => save({ blenderPath: blenderPath.value }));
  const pullName = el('input', { type: 'text', placeholder: 'nom du modèle à télécharger' });
  const command = 'claude mcp add winterlight -- node "$PWD/tools/mcp-server.mjs"';

  const list = el('ul', { className: 'ai-models' }, ...(local ? models : []).map(model => el('li', {},
    el('span', {}, el('strong', { textContent: model.label || model.id }),
      el('small', { textContent: [model.size ? `${(model.size / 1e9).toFixed(1)} Go` : '', model.maxContext ? `${Math.round(model.maxContext / 1024)} k` : '',
        model.vision ? 'vision' : '', model.loaded ? 'en mémoire' : ''].filter(Boolean).join(' · ') })),
    button(model.loaded ? 'Décharger' : 'Charger', model.loaded ? 'Libérer la mémoire' : 'Charger en mémoire', () => modelAction(model.loaded ? 'unload' : 'load', model.id)),
    config.provider === 'ollama' ? button('', 'Supprimer du disque', event => {
      // Deuxième clic pour confirmer (pas de boîte de dialogue bloquante).
      const target = event.currentTarget;
      if (target.dataset.armed) modelAction('delete', model.id);
      else { target.dataset.armed = '1'; target.classList.add('armed'); target.title = 'Cliquer encore pour supprimer'; }
    }, 'ed-tool', 'trash') : null)));


  root.replaceChildren(
    card('Comportement',
      choice(config, save, 'style', 'Style 3D', { realistic: 'Photoréaliste', free: 'Libre' }),
      choice(config, save, 'replyStyle', 'Style des réponses', { brief: 'Bref', normal: 'Expliqué', detailed: 'Détaillé' }),
      choice(config, save, 'confirm', 'Demander avant de modifier', { never: 'Jamais (annulable)', remove: 'Avant de supprimer', always: 'Avant chaque modification' }),
      toggle(config, save, 'verify', 'Vérifier le rendu après modification', 'L’IA regarde l’image et corrige (modèle avec vision).'),
      toggle(config, save, 'autoSave', 'Enregistrer à la fin de chaque demande'),
      slider(config, save, 'temperature', 'Température (créativité)', 0, 1.5, .1),
      slider(config, save, 'maxSteps', 'Étapes au plus par demande (0 : sans limite)', 0, 200, 1)),
    card('Connexion', row('Adresse de l’API', baseUrl, 'Changer d’adresse efface la clé enregistrée.'),
      row('Clé d’API', apiKey, 'Gardée sur cet ordinateur (~/.winterlight/ai.json), jamais renvoyée à la page.'),
      config.provider === 'lmstudio' ? button('Démarrer le serveur LM Studio', 'lms server start', () => modelAction('start'), 'ed-button secondary') : null),
    card('Modèles', list,
      local ? el('div', { className: 'ai-row' }, pullName, button('Télécharger', 'Télécharger ce modèle', () => modelAction('pull', pullName.value.trim()), 'ed-button secondary', 'download')) : null,
      pullState, hint('Seuls les modèles qui lisent les images sont proposés.')),
    card('Blender', hint(blenderText), row('Chemin de Blender', blenderPath),
      toggle(config, save, 'watchBlender', 'Voir Blender travailler', 'Blender s’ouvre et l’objet se monte pièce par pièce.'),
      toggle(config, save, 'allowPython', 'Autoriser les scripts Python', 'Avec confirmation, un script a tous vos droits.'),
      toggle(config, save, 'pythonAuto', 'Scripts sans confirmation', 'Travail sans vous : les scripts sont filtrés (ni fichiers, ni réseau, ni système). Ce filtre limite les risques sans les supprimer.')),
    card('Modèles en ligne', toggle(config, save, 'onlineAssets', 'Chercher et télécharger en ligne', 'Bibliothèque partagée, Poly Haven, Open Source 3D Assets et vos catalogues. Seuls les mots cherchés sont envoyés.')),
    card('Clients MCP (Claude, Cursor, LM Studio…)', hint('Depuis le dossier du projet :'), el('code', { className: 'ai-code', textContent: command }),
      button('Copier', 'Copier la commande', event => { navigator.clipboard.writeText(command); setIcon(event.currentTarget, 'copy', 'Copié'); }, 'ed-button secondary', 'copy')));
}
