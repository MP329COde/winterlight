// Carte d'activité de l'assistant, posée dans la vue : action en cours, détail, avancement, fil des étapes
// et bilan. Purement visuelle : la souris passe au travers.
import { el } from './fields.js';
import { icon } from './icons.js';
import { describeCall } from '../ai/describe.js';
import { TOOL_LABELS } from './ai-chat.js';

const ICONS = { compose_scene: 'sparkles', scatter: 'sparkles', fix_scene: 'target', screenshot: 'eye', compare: 'eye', inspect_scene: 'eye', inspect_element: 'eye',
  preview_model: 'eye', check_scene: 'target', remove_elements: 'close', set_scene_settings: 'sliders', save_scene: 'undo', get_scene: 'eye', get_catalog: 'eye' };
const TRAIL = 10, LINGER = 9000;
const iconFor = name => ICONS[name] ?? 'sparkles';

export function createAiHud(container) {
  const orb = el('span', { className: 'ai-hud-orb' }), title = el('strong'), detail = el('small'), clock = el('time');
  const bar = el('span'), track = el('div', { className: 'ai-hud-bar' }, bar);
  const trail = el('ol', { className: 'ai-hud-trail' });
  const card = el('div', { className: 'ai-hud', hidden: true, role: 'status' },
    el('div', { className: 'ai-hud-head' }, orb, el('div', { className: 'ai-hud-text' }, title, detail), clock), track, trail);
  const frame = el('div', { className: 'ai-frame', hidden: true, ariaHidden: 'true' });
  container.append(frame, card);
  let start = 0, timer = null, leave = null, steps = 0, failed = 0, tasks = null;
  const chips = new Map();

  const elapsed = () => { const s = Math.round((Date.now() - start) / 1000); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}`; };
  const say = (heading, text, name) => {
    title.textContent = heading; detail.textContent = text;
    if (orb.dataset.icon !== name) { orb.dataset.icon = name; orb.replaceChildren(icon(name, 18)); }
  };
  const progress = () => {
    const share = tasks?.length ? tasks.filter(item => item.status === 'done').length / tasks.length : null;
    track.classList.toggle('open', share === null);
    bar.style.width = share === null ? '' : `${Math.max(4, share * 100)}%`;
  };
  function begin() {
    if (timer) return;
    clearTimeout(leave);
    start = Date.now(); steps = 0; failed = 0; tasks = null; chips.clear(); trail.replaceChildren();
    card.classList.remove('done'); card.hidden = false; frame.hidden = false;
    timer = setInterval(() => { clock.textContent = elapsed(); }, 500);
    clock.textContent = '0 s';
    progress();
  }
  function end(elements) {
    if (!timer) return;
    clearInterval(timer); timer = null;
    frame.hidden = true;
    card.classList.add('done');
    say('Terminé', `${steps} action${steps > 1 ? 's' : ''}${failed ? `, ${failed} à reprendre` : ''}${elements === undefined ? '' : ` · ${elements} éléments dans la scène`}`, 'sparkles');
    bar.style.width = '100%'; track.classList.remove('open');
    leave = setTimeout(() => { card.hidden = true; }, LINGER);
  }

  return {
    show(event, elements) {
      if (event.type === 'done') return end(elements);
      if (event.type === 'user') { begin(); return say('Lecture de la demande', event.text, 'chat'); }
      if (event.type === 'progress') {
        begin();
        return event.kind === 'thinking' ? say('Réflexion', (event.tail ?? '').replace(/\s+/g, ' ').slice(-90), 'sparkles')
          : say(TOOL_LABELS[event.name] ?? 'Préparation', 'Le modèle rédige l’action…', iconFor(event.name));
      }
      if (event.type === 'plan') { tasks = event.tasks; return progress(); }
      if (event.type === 'tool') {
        begin();
        const label = TOOL_LABELS[event.name] ?? event.name, text = describeCall(event.name, event.args);
        const chip = el('li', { className: 'running', title: `${label} ${text}` }, icon(iconFor(event.name), 13));
        chips.set(event.id, chip); trail.append(chip);
        while (trail.childElementCount > TRAIL) trail.firstChild.remove();
        steps++;
        return say(label, text || 'En cours…', iconFor(event.name));
      }
      if (event.type === 'tool_result') {
        const chip = chips.get(event.id);
        if (chip) chip.className = event.ok ? 'ok' : 'failed';
        if (!event.ok) { failed++; detail.textContent = event.text.slice(0, 120); }
      }
    },
    hide() { clearInterval(timer); timer = null; clearTimeout(leave); card.hidden = true; frame.hidden = true; }
  };
}
