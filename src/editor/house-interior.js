// Onglet « Intérieur » de l'atelier Maison : vitres, murs, sol et meubles, placés sur un plan vu de dessus.
import { el } from './fields.js';
import { t } from '../i18n.js';
import { ELEMENT_TYPES } from '../scene-data.js';
import { FLOOR_FINISHES, INDOOR_TYPES, MAX_ITEMS, PARTS, WALL_LININGS, furnish } from '../house/interior-plan.js';
import { button, check, colour, disclosure, hint, row, section, select, slider } from './house-controls.js';

// Catalogue : un choix par modèle de meuble, de jouet, de luminaire…
function catalogue() {
  return INDOOR_TYPES.filter(type => ELEMENT_TYPES[type]).map(type => {
    const spec = ELEMENT_TYPES[type], models = spec.params.item?.values;
    return [spec.label, models ? models.map(item => [`${type}:${item}`, spec.valueLabels?.[item] ?? item]) : [[type, spec.label]]];
  });
}
const nameOf = item => {
  const spec = ELEMENT_TYPES[item.type], model = item.params.item ?? spec?.defaults.item;
  return t((model && spec?.valueLabels?.[model]) || spec?.label || item.type);
};

const PART_LABELS = { front: 'Mur avant', back: 'Mur arrière', left: 'Mur gauche', right: 'Mur droit', roof: 'Toit', floors: 'Plafonds', partitions: 'Cloisons' };

// Plan de la pièce vu de dessus (façade avant en bas) : cliquer pour choisir, glisser pour déplacer.
function roomMap(app, block, floor) {
  const canvas = el('canvas', { width: 260, height: Math.round(Math.max(120, Math.min(260, 260 * block.depth / block.width))), className: 'hb-map' });
  const ctx = canvas.getContext('2d'), scale = Math.min((canvas.width - 16) / block.width, (canvas.height - 16) / block.depth);
  const X = x => canvas.width / 2 + x * scale, Y = z => canvas.height / 2 + z * scale;
  const here = () => app.plan.interior.items.filter(item => item.block === block.id && item.floor === floor);
  const draw = () => {
    ctx.fillStyle = '#16233d'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#6e5238'; ctx.fillRect(X(-block.width / 2), Y(-block.depth / 2), block.width * scale, block.depth * scale);
    ctx.font = '11px system-ui'; ctx.textAlign = 'center';
    for (const item of here()) {
      ctx.fillStyle = item.id === app.item ? '#ffd36a' : '#e9dcc0';
      ctx.beginPath(); ctx.arc(X(item.x), Y(item.z), 6, 0, Math.PI * 2); ctx.fill();
      // Le nom entier seulement pour le meuble choisi : sinon les étiquettes se chevauchent.
      const label = nameOf(item), text = item.id === app.item ? label : label.split(' ')[0];
      const half = ctx.measureText(text).width / 2 + 2;
      ctx.fillStyle = '#fff'; ctx.fillText(text, Math.max(half, Math.min(canvas.width - half, X(item.x))), Math.max(11, Y(item.z) - 9));
    }
  };
  let drag = null;
  const at = event => {
    const box = canvas.getBoundingClientRect();
    return [((event.clientX - box.left) * canvas.width / box.width - canvas.width / 2) / scale, ((event.clientY - box.top) * canvas.height / box.height - canvas.height / 2) / scale];
  };
  canvas.addEventListener('pointerdown', event => {
    const [x, z] = at(event);
    const found = here().reverse().find(item => Math.hypot(item.x - x, item.z - z) < 12 / scale);
    if (!found) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { id: found.id }; app.item = found.id; draw();
  });
  canvas.addEventListener('pointermove', event => {
    if (!drag) return;
    const [x, z] = at(event);
    drag.moved = [x, z];
    const item = here().find(entry => entry.id === drag.id);
    if (item) { Object.assign(item, { x, z }); draw(); }
  });
  canvas.addEventListener('pointerup', () => {
    if (!drag) return;
    const { id, moved } = drag;
    drag = null;
    if (moved) app.change(p => { const item = p.interior.items.find(entry => entry.id === id); if (item) [item.x, item.z] = moved; }, true);
    else app.refresh();
  });
  draw();
  return canvas;
}

export function interiorTab(app) {
  const { plan } = app, block = app.block(), inside = plan.interior;
  const floor = Math.min(app.floor ?? 0, block.floors - 1);
  const set = key => (value, commit) => app.change(p => { p.interior[key] = value; }, commit);
  const items = inside.items.filter(item => item.block === block.id && item.floor === floor);
  const current = items.find(item => item.id === app.item) ?? null;
  const edit = change => (value, commit) => app.change(p => { const item = p.interior.items.find(entry => entry.id === current.id); if (item) change(item, value); }, commit);

  const picker = el('select', {}, el('option', { value: '', textContent: t('Ajouter un meuble ou un objet…') }),
    ...catalogue().map(([group, options]) => el('optgroup', { label: t(group) }, ...options.map(([value, label]) => el('option', { value, textContent: t(label) })))));
  picker.addEventListener('change', () => {
    const [type, model] = picker.value.split(':');
    if (!type) return;
    if (inside.items.length >= MAX_ITEMS) return;
    let n = 1;
    while (inside.items.some(item => item.id === `i${n}`)) n++;
    app.item = `i${n}`;
    const values = { ...(model ? { item: model } : {}), ...(type === 'furniture' ? { size: 1 } : type === 'tree' ? { height: 1.4 } : {}) };
    app.change(p => { p.interior.items.push({ id: `i${n}`, type, block: block.id, floor, x: 0, z: 0, turn: 0, scale: 1, params: values }); }, true);
  });

  return [
    section(t('Vitres'),
      check(t('Voir à travers les fenêtres'), inside.open, set('open')),
      colour(t('Teinte du verre'), inside.glass, set('glass')),
      slider(t('Force de la teinte'), inside.tint, { min: 0, max: .85, step: .01 }, set('tint')),
      button(t('Voir depuis l’intérieur'), () => app.lookInside(floor), 'hb-btn')),
    disclosure(t('Éléments à masquer pour voir dedans'), section(t('Paroi'), el('div', { className: 'hb-chips', role: 'group' }, ...PARTS.map(part => {
      const node = button(t(PART_LABELS[part]), () => app.change(p => { const gone = p.interior.removed; p.interior.removed = gone.includes(part) ? gone.filter(x => x !== part) : [...gone, part]; }, true), 'hb-chip');
      node.setAttribute('aria-pressed', String(inside.removed.includes(part)));
      return node;
    })))),
    section(t('Pièces'),
      slider(t('Cloisons par étage'), inside.partitions, { min: 0, max: 3, step: 1 }, set('partitions')),
      select(t('Revêtement des murs'), inside.lining, Object.entries(WALL_LININGS), set('lining')),
      colour(t('Peinture des murs'), inside.wall, set('wall')),
      select(t('Sol'), inside.floor, Object.entries(FLOOR_FINISHES).map(([key, f]) => [key, f.label]), set('floor')),
      colour(t('Lumière'), inside.light, set('light'))),
    section(t('Meubles'),
      block.floors > 1 ? select(t('Étage'), String(floor), Array.from({ length: block.floors }, (_, i) => [String(i), i ? `${t('Étage')} ${i}` : t('Rez-de-chaussée')]), v => { app.floor = Number(v); app.item = null; app.refresh(); }) : null,
      roomMap(app, block, floor),
      row(t('Ajouter'), picker),
      current ? el('div', {},
        el('strong', { textContent: nameOf(current) }),
        slider(t('Orientation'), current.turn, { min: -180, max: 180, step: 5, unit: '°' }, edit((item, v) => { item.turn = v; })),
        slider(t('Taille'), current.scale, { min: .2, max: 3, step: .05 }, edit((item, v) => { item.scale = v; })),
        button(t('Retirer'), () => app.change(p => { p.interior.items = p.interior.items.filter(item => item.id !== current.id); }, true), 'hb-btn danger'))
        : hint(t('Cliquez un point du plan pour le régler, glissez-le pour le déplacer.')),
      disclosure(t('Actions sur les meubles'), el('div', { className: 'hb-buttons' },
        button(t('Ameublement de départ'), () => app.change(p => { p.interior.items = furnish(p.blocks); }, true)),
        button(t('Vider les pièces'), () => app.change(p => { p.interior.items = []; }, true)))))
  ];
}
