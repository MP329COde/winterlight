// Lecture du journal de tools/bake.mjs (tel que relayé par POST /__editor/bake/:id) : étape en
// cours, pourcentage, fin et message d'échec. Sans DOM : testé sous Node.

const PERCENT = /(?:^|\s)(\d{1,3})\s*%\s*$/;
const DONE = /\[terminé : code (-?\d+|null)\]( \(annulé\))?( \(interrompu par (\w+)\))?/;

export function parseBakeLog(log) {
  const lines = String(log ?? '').split(/\r\n|\r|\n/).map(line => line.trim()).filter(Boolean);
  let percent = null, stage = null, done = null;
  for (const line of lines) {
    const end = DONE.exec(line);
    if (end) { done = { code: end[1] === 'null' ? 1 : Number(end[1]), cancelled: !!end[2] || !!end[4] }; continue; }
    const match = PERCENT.exec(line);
    if (match) { percent = Math.min(100, Number(match[1])); stage = null; continue; }
    // « tree : construction de la scène… » → « construction de la scène… »
    if (!/^Échec|^\s*-\s|indexée|^Aucune boucle/.test(line)) stage = line.replace(/^[a-z0-9][a-z0-9-]* : /, '');
  }
  if (percent !== null && stage === null) stage = 'rendu des images';
  let failure = null;
  if (done && done.code !== 0) {
    const start = lines.findIndex(line => /^Échec du précalcul/.test(line));
    const relevant = (start >= 0 ? lines.slice(start) : lines.slice(-5)).filter(line => !DONE.test(line));
    failure = done.cancelled ? 'Précalcul annulé.' : relevant.join('\n') || `Le précalcul a échoué (code ${done.code}).`;
  }
  return { percent, stage, done, failure, lines };
}

// Estimation du temps restant à partir de la vitesse observée depuis le premier pour-cent.
// Un recul du pourcentage (nouvel essai) repart de zéro.
export function createEstimator(now = () => Date.now()) {
  let origin = null, last = null;
  return {
    update(percent) {
      if (percent === null || percent === undefined) return null;
      const t = now();
      if (!origin || percent < last) origin = { t, percent };
      last = percent;
      const done = percent - origin.percent, elapsed = t - origin.t;
      if (done < 2 || elapsed < 3000 || percent >= 100) return null;
      return elapsed * (100 - percent) / done;
    },
    reset() { origin = null; last = null; }
  };
}

export function formatDuration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60), r = s % 60;
  if (m < 60) return r ? `${m} min ${String(r).padStart(2, '0')} s` : `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}
