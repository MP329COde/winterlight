// « Connecter mon IA » : l'assistant de l'éditeur (clé ou modèle local), ou son propre client MCP.
import { el } from './fields.js';
import { t } from '../i18n.js';

export const MCP_COMMAND = 'claude mcp add winterlight -- node "$PWD/tools/mcp-server.mjs"';

export function openConnectAi(ui, openSettings) {
  const button = (text, run, kind = 'secondary') => { const node = el('button', { type: 'button', className: `ed-button ${kind}`, textContent: t(text) }); node.addEventListener('click', () => run(node)); return node; };
  const dialog = el('dialog', { className: 'ed-dialog ed-connect', ariaLabel: t('Connecter mon IA') });
  const card = (title, help, ...children) => el('section', {}, el('h3', { textContent: t(title) }), el('p', { className: 'ed-hint', textContent: t(help) }), ...children);
  dialog.append(el('h2', { textContent: t('Connecter mon IA') }),
    card('Dans l’éditeur', 'Une clé d’API, ou un modèle sur cet ordinateur (Ollama, LM Studio). La demande se tape à droite de la vue.',
      button('Choisir le modèle…', () => { dialog.close(); openSettings(); }, 'primary')),
    card('Depuis mon logiciel (Claude, Cursor, LM Studio…)', 'Copiez la commande et lancez-la depuis le dossier du projet, puis gardez l’éditeur ouvert. Pour un petit modèle, ajoutez à la fin : --tools=decor,ambiance',
      el('code', { className: 'ai-code', textContent: MCP_COMMAND }),
      button('Copier la commande', node => { navigator.clipboard.writeText(MCP_COMMAND); node.textContent = t('Copié'); })),
    el('div', { className: 'ed-actions' }, button('Fermer', () => dialog.close())));
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('close', () => dialog.remove());
  ui.root.append(dialog);
  dialog.showModal();
}
