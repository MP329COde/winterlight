// Adaptations de l'éditeur complet lorsqu'il tourne dans l'application : rendu sur la machine au lieu de
// l'outil de précalcul, partage par fichier ou par proposition, pas d'assistant (serveur de développement).
import { t } from '../i18n.js';
import { isBaseId } from '../scene-data.js';
import { setStatus } from '../editor/shell.js';
import { openExportDialog, openRenderDialog } from './dialogs.js';
import { markChanged } from './editor-api.js';

export function adaptEditor(ed, ui) {
  const current = () => ({ id: ed.doc.id, name: ed.doc.label.fr || ed.sceneName(ed.doc.id) });
  // Toujours enregistrer : un fond livré ouvert sans modification n'a pas encore de fichier dans l'atelier.
  const saved = async () => {
    if (!isBaseId(ed.doc.id)) return ed.save();
    setStatus(ui, t('Créez d’abord un « Nouveau fond » : les scènes de base ne se rendent ni ne se partagent.'), 'error');
    return false;
  };
  ed.bake = async () => { if (ed.doc && await saved()) await openRenderDialog({ ...current(), onDone: markChanged }); };
  ed.exportJson = async () => { if (ed.doc && await saved()) await openExportDialog(current()); };

  const label = (button, text, title) => {
    const node = [...button.childNodes].reverse().find(child => child.textContent.trim());
    if (node) node.textContent = text; else button.textContent = text;
    button.title = title;
    button.setAttribute('aria-label', text);
    delete button.dataset.level;
  };
  label(ui.bake, t('Rendre'), t('Rendre la boucle vidéo de cette scène sur cette machine'));
  label(ui.exportJson, t('Exporter'), t('Créer un fichier partageable de cette scène'));
  // Une scène de l'atelier, pas un fichier du dépôt : message simple après enregistrement.
  const save = ed.save.bind(ed);
  ed.save = async () => {
    const ok = await save();
    if (ok) setStatus(ui, t('Enregistré dans vos créations.'), 'success');
    return ok;
  };
}
