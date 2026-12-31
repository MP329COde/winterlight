// Rubrique « Tâches » : la liste des choses à faire sur la scène, avec leurs étapes. Une tâche peut viser
// une zone tracée dans la rubrique « Terrain ».
import './terrain.css';
import { el } from './fields.js';
import { t } from '../i18n.js';
import { progress } from '../worksite.js';

const newId = (prefix, list) => { let n = list.length + 1; while (list.some(item => item.id === `${prefix}-${n}`)) n++; return `${prefix}-${n}`; };
const button = (text, run, props = {}) => el('button', { type: 'button', className: 'ed-button secondary', textContent: text, ...props, onclick: run });

export function mountTasks(ed) {
  let root = null;
  const worksite = () => ed.doc.worksite ?? { zones: [], tasks: [] };
  const refresh = () => { if (root?.isConnected) root.replaceChildren(...content()); };
  // Annulable comme le reste.
  const edit = change => {
    ed.mutate(doc => { const site = structuredClone(doc.worksite ?? { zones: [], tasks: [] }); change(site); doc.worksite = site; }, 'meta');
    refresh();
  };

  function taskCard(task, i, site) {
    const change = run => edit(next => run(next.tasks.find(item => item.id === task.id), next));
    const move = way => change((_, next) => { const [item] = next.tasks.splice(i, 1); next.tasks.splice(i + way, 0, item); });
    const done = el('input', { type: 'checkbox', checked: task.done, ariaLabel: t('Tâche terminée') });
    done.addEventListener('change', () => change(item => { item.done = done.checked; item.steps.forEach(step => { step.done = done.checked; }); }));
    const title = el('input', { type: 'text', value: task.title, maxLength: 120, ariaLabel: t('Tâche') });
    title.addEventListener('change', () => change(item => { item.title = title.value; }));
    const where = el('select', { ariaLabel: t('Zone de la tâche') }, el('option', { value: '', textContent: t('Sans zone') }),
      ...site.zones.map(item => el('option', { value: item.id, textContent: item.name, selected: item.id === task.zone })));
    where.addEventListener('change', () => change(item => { item.zone = where.value || undefined; }));
    const steps = task.steps.map((step, k) => {
      const box = el('input', { type: 'checkbox', checked: step.done, ariaLabel: t('Étape terminée') });
      box.addEventListener('change', () => change(item => { item.steps[k].done = box.checked; item.done = item.steps.every(s => s.done); }));
      const name = el('input', { type: 'text', value: step.title, maxLength: 120, ariaLabel: t('Étape') });
      name.addEventListener('change', () => change(item => { item.steps[k].title = name.value; }));
      return el('li', { className: step.done ? 'tr-row done' : 'tr-row' }, box, name,
        button('×', () => change(item => { item.steps.splice(k, 1); }), { title: t('Supprimer'), ariaLabel: t('Supprimer') }));
    });
    return el('li', { className: task.done ? 'tr-task done' : 'tr-task' },
      el('div', { className: 'tr-row' }, done, title),
      el('div', { className: 'tr-row' }, where,
        button(t('Travailler'), () => { ed.showLibrary('terrain'); ed.terrain.focusZone(task.zone); }, { disabled: !task.zone }),
        button('↑', () => move(-1), { disabled: i === 0, title: t('Monter dans la liste'), ariaLabel: t('Monter dans la liste') }),
        button('↓', () => move(1), { disabled: i === site.tasks.length - 1, title: t('Descendre dans la liste'), ariaLabel: t('Descendre dans la liste') }),
        button('×', () => edit(next => { next.tasks = next.tasks.filter(item => item.id !== task.id); }), { title: t('Supprimer'), ariaLabel: t('Supprimer') })),
      steps.length ? el('ul', { className: 'tr-list tr-steps' }, ...steps) : null,
      adder(t('Ajouter une étape…'), value => change(item => { item.steps.push({ title: value, done: false }); }), `step-${task.id}`));
  }

  function adder(placeholder, run, key) {
    const input = el('input', { type: 'text', placeholder, maxLength: 120, ariaLabel: placeholder });
    input.dataset.adder = key;
    const form = el('form', { className: 'tr-row' }, input, el('button', { type: 'submit', className: 'ed-button secondary', textContent: '+', ariaLabel: t('Ajouter') }));
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!input.value.trim()) return;
      run(input.value.trim());
      // Saisie en série : le curseur reste dans le même champ.
      root.querySelector(`[data-adder="${key}"]`)?.focus();
    });
    return form;
  }

  function content() {
    const site = worksite(), { done, total } = progress(site);
    return [
      el('p', { className: 'tr-guide', textContent: t('Notez ce qu’il reste à faire sur la scène, puis cochez au fur et à mesure.') }),
      total ? el('div', { className: 'tr-progress' }, el('progress', { max: total, value: done }), el('small', { textContent: `${done}/${total}` })) : null,
      el('ul', { className: 'tr-list' }, ...site.tasks.map((task, i) => taskCard(task, i, site))),
      adder(t('Ajouter une tâche…'), value => edit(next => {
        next.tasks.push({ id: newId('tache', next.tasks), title: value, done: false, steps: [] });
      }), 'task')
    ].filter(Boolean);
  }

  return {
    render() {
      root = el('div', { className: 'tr-panel' }, ...content());
      return root;
    }
  };
}
