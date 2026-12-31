// Plan de travail d'une scène : les zones tracées au sol et la liste de tâches avec leurs étapes.
// Gardé dans le fichier de la scène, sans effet sur le rendu. Module pur.

export const WORKSITE_LIMITS = { zones: 24, points: 64, tasks: 60, steps: 30 };
export const ZONE_COLORS = ['#9bd3c0', '#e8b45a', '#d98ab8', '#7fb0f0', '#c4d66a', '#f0806a'];

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const finite = v => typeof v === 'number' && Number.isFinite(v);
const text = (v, fallback) => (typeof v === 'string' && v.trim() ? v.trim() : fallback).slice(0, 120);
const ID = /^[a-z0-9-]{1,40}$/;

// Renvoie le plan de travail nettoyé, ou null s'il est vide.
export function cleanWorksite(input) {
  if (!isObject(input)) return null;
  const ids = new Set();
  const unique = item => isObject(item) && ID.test(item.id) && !ids.has(item.id) && !!ids.add(item.id);
  const zones = (Array.isArray(input.zones) ? input.zones : []).filter(unique).map((zone, i) => ({
    id: zone.id, name: text(zone.name, `Zone ${i + 1}`), color: /^#[0-9a-f]{6}$/i.test(zone.color) ? zone.color.toLowerCase() : ZONE_COLORS[i % ZONE_COLORS.length],
    points: (Array.isArray(zone.points) ? zone.points : []).filter(p => Array.isArray(p) && p.length === 2 && p.every(v => finite(v) && Math.abs(v) <= 80))
      .slice(0, WORKSITE_LIMITS.points).map(p => [...p])
  })).filter(zone => zone.points.length >= 3).slice(0, WORKSITE_LIMITS.zones);
  const known = new Set(zones.map(zone => zone.id));
  const tasks = (Array.isArray(input.tasks) ? input.tasks : []).filter(unique).slice(0, WORKSITE_LIMITS.tasks).map(task => ({
    id: task.id, title: text(task.title, 'Tâche'), done: task.done === true,
    ...(known.has(task.zone) ? { zone: task.zone } : {}),
    steps: (Array.isArray(task.steps) ? task.steps : []).filter(isObject).slice(0, WORKSITE_LIMITS.steps)
      .map(step => ({ title: text(step.title, 'Étape'), done: step.done === true }))
  }));
  return zones.length || tasks.length ? { zones, tasks } : null;
}

// Avancement : les étapes comptent quand la tâche en a, sinon la tâche elle-même.
export function progress(worksite) {
  const units = (worksite?.tasks ?? []).flatMap(task => task.steps.length ? task.steps.map(step => task.done || step.done) : [task.done]);
  return { done: units.filter(Boolean).length, total: units.length };
}
