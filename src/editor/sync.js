// Plusieurs éditeurs sur les mêmes fichiers : ce qu'un autre enregistre apparaît ici. Sans modification en
// cours, la scène se met à jour (annulable) ; sinon on prévient, pour ne pas écraser son travail sans le savoir.
import { t } from '../i18n.js';
import { validateSceneData } from '../scene-data.js';

const PERIOD = 4000;

export function watchScene(ed, { read, say }) {
  let warned = '', busy = false;
  const check = async () => {
    if (busy || document.hidden || !ed.doc || ed.saving || ed.lab || ed.history.pending || document.querySelector('dialog[open]')) return;
    busy = true;
    try {
      const id = ed.doc.id, saved = ed.saved, data = await read(id);
      if (!data || ed.doc.id !== id || ed.saved !== saved || ed.saving) return;
      const fresh = JSON.stringify(validateSceneData(data));
      if (fresh === JSON.stringify(validateSceneData(JSON.parse(saved)))) return;
      if (!ed.dirty) {
        ed.history.begin(JSON.stringify(ed.doc));
        ed.restore(fresh);
        ed.history.end(fresh);
        ed.saved = JSON.stringify(ed.doc);
        ed.refreshChrome();
        say(t('Scène mise à jour : elle vient d’être enregistrée dans un autre éditeur.'), 'success');
      } else if (warned !== fresh) {
        warned = fresh;
        say(t('Attention : cette scène vient d’être enregistrée ailleurs. Enregistrer ici remplacera cette version.'), 'error');
      }
    } catch { /* serveur arrêté ou fichier en cours d’écriture : au prochain tour */ } finally { busy = false; }
  };
  setInterval(check, PERIOD);
}
