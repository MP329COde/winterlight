// Fonds vidéo sans moteur 3D : pour les télés et les machines faibles, la boucle précalculée est lue
// par un simple élément <video>. Aucune scène, aucune texture, aucun shader n'est construit.
import { t } from './i18n.js';
import { pickVariant } from './photo-bake.js';
import { findShipped, shippedEntries } from './photo-store.js';

export async function hasVideoLoops() {
  return (await shippedEntries()).length > 0;
}

/** onFull() : l'utilisateur demande la 3D. onDownloads() : ouvre « Scènes à télécharger ». */
export function createVideoMode(container, { onFull, onDownloads = null } = {}) {
  const root = document.createElement('div');
  root.className = 'video-mode';
  const video = document.createElement('video');
  Object.assign(video, { muted: true, loop: true, autoplay: true, playsInline: true });
  video.setAttribute('playsinline', '');
  const note = Object.assign(document.createElement('p'), { className: 'video-mode-note', hidden: true });
  const actions = Object.assign(document.createElement('div'), { className: 'video-mode-actions' });
  const button = (label, handler) => {
    const node = Object.assign(document.createElement('button'), { type: 'button', className: 'button light', textContent: t(label) });
    node.addEventListener('click', handler);
    actions.append(node);
  };
  if (onDownloads) button('Télécharger les fonds', onDownloads);
  button('Passer en 3D', () => onFull());
  root.append(video, note, actions);
  container.prepend(root);
  let token = 0, shown = '', paused = false;

  return {
    async show(settings) {
      const wanted = `${settings.scene}:${settings.scene === 'photo' ? settings.photoIndex : ''}`;
      if (wanted === shown) return;
      shown = wanted;
      const current = ++token;
      note.hidden = true;
      // Même réglages ou, à défaut, la boucle la plus proche de la scène : mieux que de calculer la 3D.
      const exists = pickVariant(await shippedEntries(), settings);
      const source = exists ? await findShipped(settings).catch(() => null) : null;
      if (current !== token) return;
      if (!source) {
        video.removeAttribute('src'); video.removeAttribute('poster'); video.load();
        note.textContent = t('Pas encore de vidéo pour cette scène. Choisissez-en une autre, ou passez en 3D.');
        note.hidden = false;
        return;
      }
      if (source.poster) video.poster = source.poster;
      video.src = source.video;
      if (!paused) video.play().catch(() => {});
    },
    setPaused(value) {
      paused = value;
      if (value) video.pause(); else if (video.src) video.play().catch(() => {});
    },
    dispose() { token++; video.pause(); video.removeAttribute('src'); video.load(); root.remove(); }
  };
}
