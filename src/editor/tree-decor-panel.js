// Onglet « Décoration » de l'atelier des sapins : dispositions prêtes, pose des suspensions une à une
// sur leurs branches. Les guirlandes sont réglées dans tree-garland-panel.js.
import { FINISHES, ORNAMENT_SHAPES, PAINTED_SHAPES, TOPPER_SHAPES, TREE_PRESETS, MAX_ORNAMENTS, cleanDesign, cleanOrnament, presetDesign, scatter, wrapAngle } from '../tree-design.js';
import { el } from './fields.js';
import { t } from '../i18n.js';
import { garlandSection } from './tree-garland-panel.js';
import { mixSection, paletteSection } from './tree-decor-mix.js';
import './tree-decor.css';

const SWATCHES = ['#b01822', '#d7a23c', '#0f5a34', '#14307a', '#cfd4dc', '#f2efe6', '#dba0ac', '#6a2a9a', '#e86a18', '#18a0a8', '#8a5a2c', '#1c1c22'];
const TAU = Math.PI * 2;

export const button = (label, run, { title, className = 'ed-mini', pressed, disabled = false } = {}) => {
  const node = el('button', { type: 'button', className, textContent: t(label), disabled });
  if (title) node.title = t(title);
  if (pressed !== undefined) node.setAttribute('aria-pressed', String(pressed));
  node.addEventListener('click', run);
  return node;
};
export const select = (label, table, value, change, name) => {
  const node = el('select', {}, ...Object.entries(table).map(([key, text]) => el('option', { value: key, textContent: t(text) })));
  node.value = value; if (name) node.dataset.deco = name;
  node.addEventListener('change', () => change(node.value));
  return el('label', { className: 'td-line' }, el('span', { textContent: t(label) }), node);
};
export const slider = (label, value, min, max, step, change, name) => {
  const node = el('input', { type: 'number', min, max, step, value, ariaLabel: t(label), title: t('Saisir une valeur précise ou utiliser les flèches du clavier') });
  if (name) node.dataset.deco = name;
  node.addEventListener('change', () => {
    const raw = Number(node.value);
    if (!Number.isFinite(raw)) { node.value = value; return; }
    const next = Math.max(min, Math.min(max, raw));
    node.value = String(next);
    change(next);
  });
  return el('label', { className: 'td-line' }, el('span', { textContent: t(label) }), node);
};
export const colorInput = (label, value, change, name) => {
  const node = el('input', { type: 'color', value });
  if (name) node.dataset.deco = name;
  node.addEventListener('change', () => change(node.value));
  return el('label', { className: 'td-line' }, el('span', { textContent: t(label) }), node);
};
export const section = (title, ...children) => el('section', { className: 'td-section' }, el('h3', { textContent: t(title) }), ...children);

// { getDesign, setDesign(design, key), getSkeleton, refreshMarkers } : le panneau ne garde que ses outils.
// « group » (page de décoration) : n'affiche qu'une famille d'outils à la fois.
export function createDecorPanel({ getDesign, setDesign, getSkeleton, onTool, group, note }) {
  const element = el('div', { className: 'td' });
  const tool = { mode: 'place', selected: -1, garland: -1, symmetry: 1, fill: 20, stroke: 0,
    mix: { shapes: ['ball', 'ribbed', 'drop'], colors: ['#b01822', '#d7a23c'], finish: 'lacquer', count: 60, from: .16, to: .85 },
    brush: { shape: 'ball', finish: 'lacquer', color: '#b01822', size: 1 } };

  const empty = () => ({ ornaments: [], garlands: [], topper: { shape: 'star', color: '#e8b84a' } });
  const design = () => getDesign() ?? empty();
  // Toute retouche passe par ici : copie, modification, nettoyage, puis enregistrement dans le modèle.
  function change(mutate, key = null) {
    const next = structuredClone(design());
    mutate(next);
    setDesign(cleanDesign(next), key);
  }
  const setTool = patch => { Object.assign(tool, patch); render(); onTool?.(); };

  // Branches numérotées par étage, du bas vers le haut, pour dire « sur quelle branche ».
  function branchName(item) {
    const skeleton = getSkeleton();
    if (!skeleton.length) return '';
    const tiers = [...new Set(skeleton.map(b => Math.round(b.t * 30)))].sort((a, b) => a - b);
    let best = skeleton[0], score = Infinity;
    for (const branch of skeleton) {
      const turn = Math.abs(wrapAngle(branch.angle - item.angle + Math.PI) - Math.PI);
      const value = Math.abs(branch.t - item.t) * 8 + turn;
      if (value < score) { score = value; best = branch; }
    }
    return t('Étage {tier}, orientation {angle}°', { tier: tiers.indexOf(Math.round(best.t * 30)) + 1, angle: Math.round(wrapAngle(best.angle) / TAU * 360) });
  }

  function place(anchor) {
    const count = tool.symmetry;
    if (design().ornaments.length + count > MAX_ORNAMENTS) return;
    change(next => {
      for (let i = 0; i < count; i++) next.ornaments.push(cleanOrnament({ ...tool.brush, t: anchor.t, reach: anchor.reach, angle: anchor.angle + i * TAU / count }));
    });
    render(); onTool?.();
  }
  function update(patch, key) {
    if (tool.selected < 0) { Object.assign(tool.brush, patch); render(); return; }
    Object.assign(tool.brush, Object.fromEntries(Object.entries(patch).filter(([k]) => k in tool.brush)));
    change(next => { Object.assign(next.ornaments[tool.selected], patch); }, key ?? `ornament:${tool.selected}:${Object.keys(patch)}`);
    render(); onTool?.();
  }
  function remove() {
    if (tool.selected < 0) return;
    const index = tool.selected;
    tool.selected = -1;
    change(next => { next.ornaments.splice(index, 1); });
    render(); onTool?.();
  }

  // Un clic sur le sapin : pose, sélectionne, déplace ou prolonge un tracé, selon l'outil.
  function tap({ anchor, ornament, stroke }) {
    if (stroke === 'start') tool.stroke++;
    if (tool.mode === 'paint') paint(anchor);
    else if (tool.mode === 'erase') erase(ornament ?? near(anchor));
    else if (tool.mode === 'draw' && anchor) {
      change(next => { next.garlands[tool.garland]?.points.push([anchor.t, anchor.angle, anchor.reach]); });
      render(); onTool?.();
    } else if (tool.mode === 'move' && anchor && tool.selected >= 0) {
      update({ t: anchor.t, angle: anchor.angle, reach: anchor.reach });
      setTool({ mode: 'select' });
    } else if (ornament !== null && ornament !== undefined) {
      const item = design().ornaments[ornament];
      if (item) { tool.brush = { shape: item.shape, finish: item.finish, color: item.color, size: item.size }; setTool({ selected: ornament, mode: 'select' }); }
    } else if (tool.mode === 'place' && anchor) place(anchor);
    else setTool({ selected: -1 });
  }

  // Peindre : une suspension par pas de souris, jamais empilée ; un trait entier s'annule d'un coup.
  function paint(anchor) {
    if (!anchor) return;
    const size = tool.brush.size;
    const taken = design().ornaments.some(o => Math.abs(o.t - anchor.t) < .018 * size &&
      Math.abs(wrapAngle(o.angle - anchor.angle + Math.PI) - Math.PI) < .1 * size);
    if (taken || design().ornaments.length + tool.symmetry > MAX_ORNAMENTS) return;
    change(next => {
      for (let i = 0; i < tool.symmetry; i++) next.ornaments.push(cleanOrnament({ ...tool.brush, t: anchor.t, reach: anchor.reach, angle: anchor.angle + i * TAU / tool.symmetry }));
    }, `trait:${tool.stroke}`);
    render();
  }
  // La gomme a un rayon : la suspension touchée, sinon la plus proche de la place visée.
  function near(anchor) {
    if (!anchor) return null;
    let best = null, score = 1;
    design().ornaments.forEach((o, i) => {
      const d = Math.hypot((o.t - anchor.t) / .05, (wrapAngle(o.angle - anchor.angle + Math.PI) - Math.PI) / .3);
      if (d < score) { score = d; best = i; }
    });
    return best;
  }
  function erase(index) {
    if (index === null || index === undefined || !design().ornaments[index]) return;
    tool.selected = -1;
    change(next => { next.ornaments.splice(index, 1); }, `trait:${tool.stroke}`);
    render(); onTool?.();
  }

  function presetsSection() {
    const current = JSON.stringify(getDesign()?.ornaments ?? null);
    return section('Dispositions prêtes',
      el('div', { className: 'td-presets' }, ...TREE_PRESETS.map(preset => {
        const node = el('button', { type: 'button', className: 'td-preset' },
          el('span', { className: 'td-dots', ariaHidden: 'true' }, ...preset.swatch.map(color => { const dot = el('i'); dot.style.background = color; return dot; })),
          el('span', { textContent: t(preset.label) }));
        node.dataset.preset = preset.id;
        node.setAttribute('aria-pressed', String(current === JSON.stringify(presetDesign(preset.id).ornaments)));
        node.addEventListener('click', () => { tool.selected = -1; tool.garland = -1; setDesign(presetDesign(preset.id), null); setTool({ mode: 'place' }); });
        return node;
      })),
      el('div', { className: 'td-actions' },
        button('Partir d’un sapin nu', () => { tool.selected = -1; setDesign(empty(), null); setTool({ mode: 'place' }); }),
        button('Habillage d’origine', () => { tool.selected = -1; setDesign(null, null); render(); }, { disabled: !getDesign() })),
      el('p', { className: 'te-help', textContent: t(getDesign() ? note ?? 'Cette décoration est enregistrée avec le modèle : les scènes qui l’utilisent la montrent.' : 'Ce modèle porte l’habillage d’origine. Choisissez une disposition pour la retoucher.') }));
  }

  function ornamentSection() {
    const item = tool.selected >= 0 ? design().ornaments[tool.selected] : null;
    const values = item ?? tool.brush;
    const shapes = el('div', { className: 'td-shapes', role: 'group', ariaLabel: t('Forme') }, ...Object.entries(ORNAMENT_SHAPES).map(([id, label]) => {
      const node = button(label, () => update({ shape: id, ...(PAINTED_SHAPES.has(id) || id === 'pinecone' ? { color: '#ffffff' } : {}) }), { pressed: values.shape === id });
      node.dataset.shape = id;
      return node;
    }));
    const swatches = el('div', { className: 'td-swatches' }, ...SWATCHES.map(color => {
      const node = el('button', { type: 'button', className: 'td-swatch', ariaLabel: color, title: color });
      node.style.background = color; node.dataset.color = color;
      node.setAttribute('aria-pressed', String(values.color === color));
      node.addEventListener('click', () => update({ color }));
      return node;
    }));
    const modes = el('div', { className: 'td-actions' },
      button('Poser', () => setTool({ mode: 'place', selected: -1 }), { pressed: tool.mode === 'place', title: 'Cliquez sur le sapin pour accrocher' }),
      button('Choisir', () => setTool({ mode: 'select' }), { pressed: tool.mode === 'select', title: 'Cliquez une suspension pour la retoucher' }),
      button('Déplacer', () => setTool({ mode: 'move' }), { pressed: tool.mode === 'move', disabled: tool.selected < 0, title: 'Cliquez la nouvelle place sur le sapin' }),
      button('Peindre', () => setTool({ mode: 'paint', selected: -1 }), { pressed: tool.mode === 'paint', title: 'Glissez sur le sapin pour accrocher à la suite (Alt : tourner)' }),
      button('Gomme', () => setTool({ mode: 'erase', selected: -1 }), { pressed: tool.mode === 'erase', title: 'Glissez sur les suspensions à retirer (Alt : tourner)' }));
    const own = item ? [
      el('p', { className: 'td-where', textContent: branchName(item) }),
      slider('Hauteur', item.t, .05, .97, .01, v => change(next => { next.ornaments[tool.selected].t = v; }, `t:${tool.selected}`), 't'),
      slider('Autour du tronc', item.angle, 0, TAU, .02, v => change(next => { next.ornaments[tool.selected].angle = v; }, `a:${tool.selected}`), 'angle'),
      slider('Sur la branche', item.reach, .3, 1.05, .01, v => change(next => { next.ornaments[tool.selected].reach = v; }, `r:${tool.selected}`), 'reach'),
      el('details', { className: 'td-more-actions' }, el('summary', { textContent: t('Actions sur la suspension') }),
        el('div', { className: 'td-actions' },
        button('Supprimer', remove),
        button('Dupliquer', () => { change(next => { next.ornaments.push({ ...next.ornaments[tool.selected], angle: next.ornaments[tool.selected].angle + .5 }); }); setTool({ selected: design().ornaments.length - 1 }); }),
        button('Même couleur partout', () => change(next => { const from = item.shape; for (const o of next.ornaments) if (o.shape === from) o.color = item.color; }), { title: 'Toutes les suspensions de la même forme' }),
        button('Même finition partout', () => change(next => { for (const o of next.ornaments) if (o.shape === item.shape) o.finish = item.finish; }), { title: 'Toutes les suspensions de la même forme' }),
        button('Même taille partout', () => change(next => { for (const o of next.ornaments) if (o.shape === item.shape) o.size = item.size; }), { title: 'Toutes les suspensions de la même forme' }),
        button('Retirer cette forme', () => { tool.selected = -1; change(next => { next.ornaments = next.ornaments.filter(o => o.shape !== item.shape); }); render(); onTool?.(); }, { title: 'Toutes les suspensions de la même forme' })))
    ] : [];
    return section(item ? 'Suspension choisie' : 'Boules et suspensions',
      modes, shapes,
      select('Finition', FINISHES, values.finish, finish => update({ finish }), 'finish'),
      swatches, colorInput('Couleur libre', values.color, color => update({ color }), 'color'),
      slider('Taille', values.size, .3, 3, .05, size => update({ size }), 'size'),
      ...own,
      item ? null : select('Poser en couronne', { 1: 'Une seule', 2: '2 face à face', 3: '3 autour', 4: '4 autour', 6: '6 autour', 8: '8 autour' }, String(tool.symmetry), v => setTool({ symmetry: Number(v) }), 'symmetry'),
      el('p', { className: 'td-count', textContent: t('{n} suspensions sur le sapin', { n: design().ornaments.length }) }),
      el('details', { className: 'td-more-actions' }, el('summary', { textContent: t('Actions de décoration') }),
        el('div', { className: 'td-actions' },
        button('Ajouter 20 au hasard', () => change(next => { next.ornaments.push(...scatter(tool.fill, () => ({ ...tool.brush }), { seed: next.ornaments.length + 3 })); })),
        button('Tout retirer', () => { tool.selected = -1; change(next => { next.ornaments = []; }); render(); }))));
  }

  function topperSection() {
    const top = design().topper;
    return section('Cimier',
      select('Forme', TOPPER_SHAPES, top.shape, shape => { change(next => { next.topper.shape = shape; }); render(); }, 'topper'),
      colorInput('Couleur', top.color, color => change(next => { next.topper.color = color; }), 'topper-color'));
  }

  function render() {
    if (tool.selected >= design().ornaments.length) tool.selected = -1;
    if (tool.garland >= design().garlands.length) { tool.garland = -1; if (tool.mode === 'draw') tool.mode = 'place'; }
    const scroller = element.parentElement?.closest('.te-inspector'), top = scroller?.scrollTop;
    const parts = {
      themes: () => [presetsSection(), paletteSection({ design, change, render })],
      balls: () => [ornamentSection(), mixSection({ design, change, render, mix: tool.mix })],
      garlands: () => [garlandSection({ design, change, tool, setTool, render })],
      topper: () => [topperSection()]
    };
    const shown = group?.();
    element.replaceChildren(...(shown ? parts[shown]() : [presetsSection(), ornamentSection(), garlandSection({ design, change, tool, setTool, render }), topperSection()]));
    if (scroller) scroller.scrollTop = top;
  }

  return {
    element, render, tap, remove,
    get tool() { return tool; },
    reset() { tool.selected = -1; tool.garland = -1; tool.mode = 'place'; }
  };
}
