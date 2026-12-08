#!/usr/bin/env node
// Tableau de bord du précalcul en arrière-plan : à ouvrir, fermer et rouvrir à volonté.
// Il ne fait que LIRE bake-detached.log et bake-detached.status : le fermer (q, Échap ou Ctrl+C)
// n'interrompt jamais le précalcul.
//
//   npm run bake:watch                 tableau de bord rafraîchi chaque seconde
//   npm run bake:watch -- --once       une seule image, sans rafraîchissement (pour un script)
//   npm run bake:watch -- --log fichier.log
//
// Aucune dépendance : séquences ANSI (Windows Terminal, PowerShell récent, macOS, Linux).
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const once = args.includes('--once') || !process.stdout.isTTY;
const at = args.indexOf('--log');
const logFile = at >= 0 ? resolve(args[at + 1]) : join(root, 'bake-detached.log');
const statusFile = logFile.replace(/\.log$/, '.status');

const paint = (code, text) => process.stdout.isTTY ? `\x1b[${code}m${text}\x1b[0m` : text;
const dim = text => paint(2, text), bold = text => paint(1, text), green = text => paint(32, text),
  red = text => paint(31, text), yellow = text => paint(33, text), cyan = text => paint(36, text);

function catalog() {
  try { return JSON.parse(readFileSync(join(root, 'content', 'bake-catalog.json'), 'utf8')).variants.map(variant => variant.id); }
  catch { return []; }
}

function bar(fraction, width = 24) {
  const done = Math.max(0, Math.min(width, Math.round(fraction * width)));
  return '█'.repeat(done) + dim('░'.repeat(width - done));
}

function duration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const s = Math.round(seconds), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : m ? `${m} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`;
}

// Lit le journal et en tire l'état de chaque variante.
export function parseLog(text, ids = []) {
  const variants = new Map(ids.map(id => [id, { id, state: 'attente', percent: 0, phase: '', seconds: null, size: '', error: '', retries: 0 }]));
  const get = id => { if (!variants.has(id)) variants.set(id, { id, state: 'attente', percent: 0, phase: '', seconds: null, size: '', error: '', retries: 0 }); return variants.get(id); };
  const events = [];
  let current = null, final = '';
  for (const raw of text.split(/\r|\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const stamp = /^\[(\d{4}-\d\d-\d\dT[\d:.]+Z)\]\s*(.*)$/.exec(line);
    if (stamp) { final = stamp[2]; events.push(line); continue; }
    const match = /^([a-z0-9][a-z0-9-]*) : (.*)$/.exec(line);
    if (!match) { if (/^\s*- [a-z0-9-]+ : /.test(raw)) { const m = /^- ([a-z0-9-]+) : (.*)$/.exec(line); if (m) Object.assign(get(m[1]), { state: 'échec', error: m[2] }); } continue; }
    const [, id, rest] = match, variant = get(id);
    // Le précalcul est séquentiel : une nouvelle variante qui démarre clôt la précédente restée « en cours ».
    if (current && current !== id && variants.get(current)?.state === 'en cours' && !/^(à jour|déjà)/.test(rest)) Object.assign(variants.get(current), { state: 'échec', error: variants.get(current).error || 'interrompue (voir le journal)' });
    const percent = /^(\d+) %$/.exec(rest);
    const done = /^(\d+) images (\d+×\d+) en (\d+) s → ([\d.,]+ \S+)/.exec(rest);
    if (percent) { variant.state = 'en cours'; variant.percent = Number(percent[1]); current = id; }
    else if (done) { Object.assign(variant, { state: 'terminé', percent: 100, seconds: Number(done[3]), size: `${done[2]} · ${done[4]}`, phase: '' }); if (current === id) current = null; }
    else if (/^déjà à jour/.test(rest)) { Object.assign(variant, { state: 'à jour', percent: 100 }); }
    else if (/^nouvel essai/.test(rest)) { variant.retries++; variant.state = 'en cours'; variant.percent = 0; current = id; variant.phase = rest; }
    else if (/^échec/.test(rest)) { Object.assign(variant, { state: 'échec', error: rest.replace(/^échec — ?/, '') }); if (current === id) current = null; }
    else if (/avertissement/.test(rest)) { /* informatif */ }
    else if (/^(chargement|construction|attente|encodage|vérification|rendu|préparation)/.test(rest)) { if (variant.state !== 'échec') variant.state = 'en cours'; variant.phase = rest; current = id; }
    else if (variant.state === 'attente' || variant.state === 'en cours') { variant.phase = rest; }
  }
  return { variants: [...variants.values()], events, final, current };
}

function render() {
  const lines = [];
  const status = existsSync(statusFile) ? readFileSync(statusFile, 'utf8').trim() : 'inconnu';
  const text = existsSync(logFile) ? readFileSync(logFile, 'utf8') : '';
  const { variants, events, final, current } = parseLog(text, catalog());
  const total = variants.length;
  const count = state => variants.filter(variant => variant.state === state).length;
  const ok = count('terminé') + count('à jour'), failed = count('échec'), running = count('en cours');
  const waiting = total - ok - failed - running;
  const times = variants.filter(variant => variant.seconds).map(variant => variant.seconds);
  const average = times.length ? times.reduce((a, b) => a + b, 0) / times.length : null;
  const active = variants.find(variant => variant.id === current) ?? variants.find(variant => variant.state === 'en cours');
  const remainingSeconds = average == null ? null : (waiting + (active ? 1 - active.percent / 100 : 0)) * (average + 12);
  const fraction = total ? (ok + failed + (active ? active.percent / 100 : 0)) / total : 0;
  const mtime = existsSync(logFile) ? statSync(logFile).mtimeMs : 0;
  const idle = mtime ? (Date.now() - mtime) / 1000 : null;

  const badge = status.startsWith('en cours') ? cyan('● en cours') : status.startsWith('terminé') ? green('✔ terminé') : status.startsWith('échec') ? red('✘ échec') : yellow('? ' + status);
  lines.push(bold('Winterlight — précalcul des boucles') + '   ' + badge);
  lines.push(dim('Fermer cette fenêtre (q) n’arrête pas le précalcul.'));
  lines.push('');
  lines.push(`Total  ${bar(fraction, 32)} ${String(Math.round(fraction * 100)).padStart(3)} %   ${green(ok + ' prêtes')}  ${running ? cyan(running + ' en cours  ') : ''}${failed ? red(failed + ' en échec  ') : ''}${dim(waiting + ' en attente')}`);
  lines.push(`Durée moyenne par boucle : ${average ? duration(average) : '—'}    Temps restant estimé : ${status.startsWith('en cours') ? duration(remainingSeconds) : '—'}`);
  if (status.startsWith('en cours') && idle != null && idle > 180) lines.push(yellow(`⚠ Journal inchangé depuis ${duration(idle)} : le précalcul est peut-être bloqué (voir « Si ça bloque » dans docs/distribution.md).`));
  lines.push('');
  const width = Math.max(...variants.map(variant => variant.id.length), 8);
  for (const variant of variants) {
    const icon = { 'terminé': green('✔'), 'à jour': green('✔'), 'échec': red('✘'), 'en cours': cyan('▶'), 'attente': dim('·') }[variant.state];
    const detail = variant.state === 'en cours' ? `${bar(variant.percent / 100, 16)} ${String(variant.percent).padStart(3)} % ${dim(variant.phase)}`
      : variant.state === 'terminé' ? dim(`${duration(variant.seconds)} · ${variant.size}`)
      : variant.state === 'à jour' ? dim('déjà à jour')
      : variant.state === 'échec' ? red(variant.error.slice(0, 70) || 'échec')
      : '';
    lines.push(` ${icon} ${variant.id.padEnd(width)} ${detail}${variant.retries ? yellow(` (${variant.retries} nouvel essai)`) : ''}`);
  }
  const failures = variants.filter(variant => variant.state === 'échec');
  if (failures.length) {
    lines.push('', red(bold('En échec :')));
    for (const variant of failures) lines.push(`  ${variant.id} — ${variant.error || 'voir le journal'}`);
    lines.push(dim('  Relancer seulement celles-ci : npm run bake:detached -- --variants ' + failures.map(variant => variant.id).join(',')));
  }
  if (final) lines.push('', dim('Dernier événement : ' + final));
  else if (events.length) lines.push('', dim('Dernier événement : ' + events.at(-1)));
  if (!text) lines.push('', yellow(`Aucun journal trouvé (${logFile}). Lancez d’abord : npm run bake:detached`));
  lines.push('', dim(once ? '' : 'q ou Ctrl+C : fermer  ·  journal : ' + logFile));
  return lines.join('\n');
}

if (once) {
  console.log(render());
} else {
  const out = process.stdout;
  out.write('\x1b[?1049h\x1b[?25l'); // écran alternatif, curseur masqué
  const restore = () => { out.write('\x1b[?25h\x1b[?1049l'); };
  const quit = () => { clearInterval(timer); restore(); process.exit(0); };
  const draw = () => out.write('\x1b[H\x1b[2J' + render() + '\n');
  const timer = setInterval(draw, 1000);
  draw();
  process.on('SIGINT', quit); process.on('SIGTERM', quit);
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8');
    process.stdin.on('data', key => { if (key === 'q' || key === 'Q' || key === '\u0003' || key === '\u001b') quit(); });
  }
}
