// Fenêtres de l'atelier : rendu sur la machine, export et proposition à la bibliothèque, signalement.
// Autonomes (éléments <dialog> créés à la demande) pour servir dans l'application comme dans l'éditeur.
import './studio.css';
import { t } from '../i18n.js';
import { RULES, LICENSES, checkProposal } from '../../tools/library-rules.mjs';
import { ATTACHMENT_LIMIT, KINDS, REPORT_REASONS, collectFiles, creditKey, packageMeta, proposalIssue, readCredits, reportIssue } from './packaging.js';
import { invoke, nativeFs, openLibraryIssue } from './native.js';

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(child => child !== null && child !== undefined && child !== false));
  return node;
};

// Fenêtre modale : resolve à la fermeture. busy() empêche Échap de la fermer pendant une opération.
function open(title, build) {
  return new Promise(resolve => {
    let busy = false;
    const dialog = el('dialog', { className: 'wl-dialog' });
    const status = el('p', { role: 'status' });
    const actions = el('div', { className: 'wl-actions' });
    const close = el('button', { type: 'button', textContent: t('Fermer') });
    close.addEventListener('click', () => dialog.close());
    const say = (text, error = false) => { status.textContent = text; status.classList.toggle('wl-error', error); };
    dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    dialog.addEventListener('close', () => { dialog.remove(); resolve(); });
    actions.append(close);
    dialog.append(el('h2', { textContent: title }));
    document.body.append(dialog);
    const body = build({ say, actions, close, dialog, busy: value => { busy = value; } });
    dialog.append(...body, status, actions);
    dialog.showModal();
  });
}

export function openRenderDialog({ id, name, onDone }) {
  return open(t('Rendre « {name} » sur cette machine', { name }), ({ say, actions, close, busy }) => {
    const preset = el('select', {}, el('option', { value: 'draft', textContent: t('Rapide (4 s, 0,9 Mpx)') }), el('option', { value: 'standard', textContent: t('Qualité (6 s, 2,1 Mpx)') }));
    const bar = el('progress', { max: 1, value: 0, hidden: true });
    const start = el('button', { type: 'button', className: 'wl-primary', textContent: t('Lancer le rendu') });
    let controller = null;
    close.addEventListener('click', () => controller?.abort());
    start.addEventListener('click', async () => {
      controller = new AbortController();
      start.disabled = preset.disabled = true; bar.hidden = false; busy(true);
      close.textContent = t('Annuler');
      try {
        const { renderLocally } = await import('./local-bake.js');
        await renderLocally(id, { preset: preset.value, signal: controller.signal,
          onProgress: (value, stage) => { bar.value = value; say(`${t(stage)}… ${Math.round(value * 100)} %`); } });
        say(t('Boucle enregistrée. Elle sera utilisée au prochain démarrage de Winterlight.'));
        start.hidden = true;
        onDone?.();
      } catch (error) {
        say(error.name === 'AbortError' ? t('Rendu annulé.') : t(error.message), error.name !== 'AbortError');
        start.disabled = preset.disabled = false;
      } finally { busy(false); close.textContent = t('Fermer'); }
    });
    actions.append(start);
    return [el('p', { textContent: t('Le rendu tourne sur votre carte graphique et peut prendre plusieurs minutes. Gardez la fenêtre ouverte.') }),
      el('label', {}, t('Qualité'), preset), bar];
  });
}

/** mode « export » (fichier à partager soi-même) ou « propose » (ticket examiné avant publication). */
export function openShareDialog({ kind = 'scene', id, family, name, mode = 'propose' }) {
  const propose = mode === 'propose';
  return open(propose ? t('Proposer « {name} » à la bibliothèque', { name }) : t('Exporter « {name} »', { name }), ({ say, actions, busy }) => {
    const author = el('input', { type: 'text', maxLength: 60, value: localStorage.getItem('winterlight.author') ?? '' });
    const license = el('select', {}, ...Object.entries(LICENSES).map(([value, text]) => el('option', { value, textContent: `${value} — ${t(text)}` })));
    const notes = el('textarea', { rows: 3, maxLength: 2000, placeholder: t('Quelques mots sur la création (sans lien ni coordonnées).') });
    const checks = propose ? RULES.map(() => el('input', { type: 'checkbox' })) : [];
    const go = el('button', { type: 'button', className: 'wl-primary', textContent: propose ? t('Préparer la proposition') : t('Exporter'), disabled: propose });
    checks.forEach(box => box.addEventListener('change', () => { go.disabled = !checks.every(item => item.checked); }));
    go.addEventListener('click', async () => {
      go.disabled = true; busy(true); say(t('Préparation de l’archive…'));
      try {
        localStorage.setItem('winterlight.author', author.value.trim());
        const { files, data, loop } = await collectFiles(nativeFs, { kind, id, family });
        const credits = (await readCredits(nativeFs))[creditKey({ kind, id, family })] ?? null;
        const meta = packageMeta({ kind, id, family, data, author: author.value, license: license.value, notes: notes.value, credits });
        if (propose) {
          const verdict = checkProposal(meta, files.map(path => ({ path, bytes: 0 })));
          if (!verdict.ok) throw new Error(verdict.errors.join(' '));
        }
        let result = await invoke('studio_export', { meta, files });
        let trimmed = false;
        if (propose && loop && result.bytes > ATTACHMENT_LIMIT) {
          result = await invoke('studio_export', { meta, files: files.filter(path => !path.startsWith('baked/')) });
          trimmed = true;
        }
        if (propose && result.bytes > ATTACHMENT_LIMIT) throw new Error(t('Archive de plus de 25 Mo : allégez les modèles 3D avant de proposer.'));
        if (propose) {
          const issue = proposalIssue(meta);
          await openLibraryIssue(issue.title, issue.body);
          say(`${t('Dernière étape dans votre navigateur : glissez {file} dans le ticket, puis envoyez-le. La publication n’a lieu qu’après validation.', { file: result.path })}${trimmed ? ` ${t('La boucle, trop lourde, sera rendue en ligne.')}` : ''}`);
        } else say(t('Fichier créé : {file}', { file: result.path }));
        go.hidden = true;
      } catch (error) { say(String(error.message ?? error), true); go.disabled = false; }
      finally { busy(false); }
    });
    actions.append(go);
    return [
      el('p', { textContent: propose
        ? t('Votre création est examinée par une personne avant d’être publiée. Elle peut être refusée ou retirée à tout moment. Un compte GitHub est nécessaire.')
        : t('Crée un fichier .winterlight.tar.gz que vous pouvez envoyer à qui vous voulez, et qui s’importe depuis la Bibliothèque.') }),
      el('p', { textContent: `${t(KINDS[kind])} · ${name}` }),
      el('label', {}, t('Votre nom d’auteur (public)'), author),
      el('label', {}, t('Licence'), license),
      el('label', {}, t('Notes (facultatif)'), notes),
      ...checks.map((box, i) => el('label', { className: 'wl-check' }, box, el('span', { textContent: t(RULES[i]) })))
    ];
  });
}

export function openReportDialog(item) {
  return open(t('Signaler « {name} »', { name: item.name ?? item.id }), ({ say, actions }) => {
    const reason = el('select', {}, ...REPORT_REASONS.map(value => el('option', { value, textContent: t(value) })));
    const details = el('textarea', { rows: 4, maxLength: 2000 });
    const send = el('button', { type: 'button', className: 'wl-primary', textContent: t('Ouvrir le signalement') });
    send.addEventListener('click', async () => {
      const issue = reportIssue(item, reason.value, details.value);
      try {
        await openLibraryIssue(issue.title, issue.body);
        send.disabled = true;
        say(t('Le signalement est prêt dans votre navigateur : relisez-le et envoyez-le.'));
      } catch (error) { say(String(error), true); }
    });
    actions.append(send);
    return [el('p', { textContent: t('Le signalement est examiné par la personne qui gère la bibliothèque. N’y indiquez aucune donnée personnelle.') }),
      el('label', {}, t('Motif'), reason), el('label', {}, t('Précisions (facultatif)'), details)];
  });
}
