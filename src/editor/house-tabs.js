// Onglets de gauche de l'atelier Maison : modèles, volumes, matières et décor.
import { el } from './fields.js';
import { t } from '../i18n.js';
import { HOUSE_TEMPLATES, TEMPLATE_CATEGORIES, templatePlan } from '../house/templates.js';
import { FEATURE_LABELS, GARLAND_COLOR_LABELS, LIMITS, ROOF_FINISHES, ROOF_LABELS, ROOF_TYPES, WALL_FINISHES, cleanPlan, freeId } from '../house/plan.js';
import { drawFacade, swatch } from './house-facade.js';
import { drawRoofFeature, planTop } from './house-facade-extras.js';
import { ROOF_MOUNTED } from '../house/feature-catalog.js';
import { roofHeightAt } from '../house/build-kit.js';
import { button, check, chips, colour, disclosure, hint, section, select, slider } from './house-controls.js';

export function thumbnail(plan) {
  const canvas = el('canvas', { width: 240, height: 180 }), ctx = canvas.getContext('2d');
  const main = plan.blocks[0];
  const side = plan.blocks.length === 1 && main.roof.axis === 'x' && !plan.openings.some(o => o.face === 'front');
  const face = side ? 'left' : 'front';
  // Cadré sur tout le bâtiment : ailes, tours et flèches comprises.
  const towers = plan.features.filter(f => f.kind === 'tower' || f.kind === 'mill');
  const left = side ? -main.depth / 2 : Math.min(...plan.blocks.map(b => b.x - b.width / 2), ...towers.map(f => f.x - f.width / 2));
  const right = side ? main.depth / 2 : Math.max(...plan.blocks.map(b => b.x + b.width / 2), ...towers.map(f => f.x + f.width / 2));
  const scale = Math.min(224 / (right - left + 1), 164 / (planTop(plan) + .2)), ox = 120 - (left + right) / 2 * scale, oy = 172;
  const view = { scale, x: m => ox + m * scale, y: m => oy - m * scale };
  ctx.fillStyle = '#16233d'; ctx.fillRect(0, 0, 240, 180);
  ctx.fillStyle = '#cfdaee'; ctx.fillRect(0, view.y(0), 240, 180);
  // Volumes de face à leur place, du fond vers l'avant.
  for (const block of side ? [main] : [...plan.blocks].sort((a, b) => a.z + a.depth / 2 - b.z - b.depth / 2)) {
    const shifted = side ? view : { ...view, x: m => view.x(m + block.x) };
    drawFacade(ctx, plan, block, face, shifted);
    for (const f of plan.features) if (!side && f.block === block.id && ROOF_MOUNTED.includes(f.kind) && f.kind !== 'chimney') {
      const x = f.x * block.width / 2;
      drawRoofFeature(ctx, shifted, plan, f, { along: x, y0: roofHeightAt(block, x, f.z * block.depth / 2) - .2 });
    }
  }
  return canvas;
}

const card = (label, plan, onClick, ...extra) => {
  const node = el('button', { type: 'button', className: 'hb-card', title: label }, thumbnail(plan), el('span', { textContent: label }), ...extra);
  node.addEventListener('click', onClick);
  return node;
};

export function modelsTab(app) {
  const mine = el('div', { className: 'hb-cards' });
  const fill = list => mine.replaceChildren(...(list.length ? list.map(item => el('div', { className: 'hb-mine' },
    card(item.label, item.plan, () => app.useModel(item.plan, item.label)),
    disclosure(t('Actions du modèle'), button(t('Supprimer ce modèle'), async () => {
      if (!(await app.confirm({ title: t('Supprimer ce modèle'), text: item.label, confirm: 'Supprimer' }))) return;
      await app.api.deleteHouseModel(item.id); app.saved = app.saved.filter(m => m.id !== item.id); fill(app.saved);
    }, 'hb-btn danger'))))
    : [hint(t('Aucun pour l’instant.'))]));
  fill(app.saved);
  const shown = HOUSE_TEMPLATES.filter(item => item.id !== 'vide' && item.category === app.category);
  return [
    chips(app.category, Object.entries(TEMPLATE_CATEGORIES), category => { app.category = category; app.refresh(); }),
    el('div', { className: 'hb-cards' }, ...shown.map(item => card(t(item.label), item.plan, () => app.useModel(templatePlan(item.id), t(item.label))))),
    el('div', { className: 'hb-buttons' },
      button(t('Partir de zéro'), () => app.useModel(templatePlan('vide'), t('Ma maison'))),
      button(t('Variante au hasard'), () => app.replace(randomVariant(app.plan)), 'hb-btn', t('Change matières et couleurs, garde les formes'))),
    section(t('Mes modèles'), mine, button(t('Enregistrer comme modèle'), () => app.saveModel()))
  ];
}

export function volumesTab(app) {
  const { plan } = app, block = app.block();
  const edit = change => (value, commit) => app.change(p => change(p.blocks.find(b => b.id === block.id), value), commit);
  const add = side => app.change(p => {
    const id = freeId('v', p.blocks);
    const width = Math.round(block.width * .6 * 10) / 10, depth = Math.round(block.depth * .8 * 10) / 10;
    const at = { left: [block.x - (block.width + width) / 2, block.z], right: [block.x + (block.width + width) / 2, block.z],
      front: [block.x, block.z + (block.depth + depth) / 2], back: [block.x, block.z - (block.depth + depth) / 2] }[side];
    p.blocks.push({ ...structuredClone(block), id, x: at[0], z: at[1], width, depth, floors: 1, height: Math.min(2, block.height) });
    app.blockId = id;
  }, true);
  return [
    section(t('Volumes'),
      chips(block.id, plan.blocks.map((b, i) => [b.id, `${t('Volume')} ${i + 1}`]), id => app.showBlock(id)),
      disclosure(t('Ajouter un volume'), el('div', { className: 'hb-buttons' },
        ...[['left', t('Aile à gauche')], ['right', t('Aile à droite')], ['front', t('Avancée devant')], ['back', t('Annexe derrière')]]
          .map(([side, label]) => Object.assign(button(label, () => add(side)), { disabled: plan.blocks.length >= LIMITS.blocks })))),
      plan.blocks.length > 1 ? disclosure(t('Actions sur ce volume'), button(t('Supprimer ce volume'), () => app.change(p => {
        p.blocks = p.blocks.filter(b => b.id !== block.id);
        for (const key of ['openings', 'garlands', 'features']) p[key] = p[key].filter(item => item.block !== block.id);
        app.blockId = p.blocks[0].id;
      }, true), 'hb-btn danger')) : null),
    section(t('Dimensions'),
      slider(t('Largeur'), block.width, { min: 1.5, max: LIMITS.width, step: .1, unit: 'm' }, edit((b, v) => { b.width = v; })),
      slider(t('Profondeur'), block.depth, { min: 1.5, max: LIMITS.depth, step: .1, unit: 'm' }, edit((b, v) => { b.depth = v; })),
      slider(t('Étages'), block.floors, { min: 1, max: LIMITS.floors, step: 1 }, edit((b, v) => { b.height = Math.round(b.height / b.floors * v * 100) / 100; b.floors = v; })),
      slider(t('Hauteur des murs'), block.height, { min: 1, max: LIMITS.height, step: .05, unit: 'm' }, edit((b, v) => { b.height = v; })),
      plan.blocks.length > 1 ? slider(t('Décalage gauche/droite'), block.x, { min: -40, max: 40, step: .05, unit: 'm' }, edit((b, v) => { b.x = v; })) : null,
      plan.blocks.length > 1 ? slider(t('Décalage avant/arrière'), block.z, { min: -40, max: 40, step: .05, unit: 'm' }, edit((b, v) => { b.z = v; })) : null),
    section(t('Forme du toit'),
      select(t('Type de toit'), block.roof.type, ROOF_TYPES.map(type => [type, ROOF_LABELS[type]]), type => edit(b => { b.roof.type = type; })(type, true)),
      block.roof.type === 'flat' ? null : select(t('Faîte'), block.roof.axis, [['x', 'Le long de la façade'], ['z', 'Pignon devant']], edit((b, v) => { b.roof.axis = v; })),
      block.roof.type === 'flat' ? null : slider(t('Pente'), block.roof.pitch, { min: 8, max: 68, step: 1, unit: '°' }, edit((b, v) => { b.roof.pitch = v; })),
      block.roof.type === 'flat' ? null : slider(t('Débord'), block.roof.overhang, { min: 0, max: 1.2, unit: 'm' }, edit((b, v) => { b.roof.overhang = v; })),
      hint(t('La couverture, son échelle et la neige retenue se règlent dans Personnaliser → Matières. La pente influe sur la neige accumulée.')))
  ];
}

export function materialsTab(app) {
  const { plan } = app, block = app.block();
  let all = app.allVolumes;
  const each = change => (value, commit) => app.change(p => { for (const b of p.blocks) if (app.allVolumes || b.id === block.id) change(b, value); }, commit);
  const finishes = (table, current, onPick) => chips(current, Object.entries(table).map(([key, f]) => [key, f.label, swatch(table, key, f.color)]), onPick);
  return [
    plan.blocks.length > 1 ? check(t('Appliquer à tous les volumes'), all, value => { app.allVolumes = value; }) : null,
    section(t('Murs'), finishes(WALL_FINISHES, block.wall.finish, key => each(b => { b.wall = { finish: key, color: WALL_FINISHES[key].color }; })(key, true)),
      colour(t('Couleur des murs'), block.wall.color, each((b, v) => { b.wall.color = v; }))),
    section(t('Couverture'), finishes(ROOF_FINISHES, block.roof.finish, key => each(b => { b.roof.finish = key; b.roof.color = ROOF_FINISHES[key].color; })(key, true)),
      slider(t('Échelle des tuiles et textures'), block.roof.textureScale, { min: .5, max: 2.5, step: .05 }, each((b, v) => { b.roof.textureScale = v; })),
      slider(t('Neige retenue'), block.roof.snowCatch, { min: 0, max: 1.5, step: .05 }, each((b, v) => { b.roof.snowCatch = v; })),
      colour(t('Teinte du toit'), block.roof.color, each((b, v) => { b.roof.color = v; }))),
    section(t('Boiseries'), colour(t('Poutres, rives et balcons'), plan.trim, (v, commit) => app.change(p => { p.trim = v; }, commit)),
      colour(t('Encadrements des fenêtres'), plan.openings.find(o => o.kind !== 'garage')?.frame ?? '#f2ead8', (v, commit) => app.change(p => { for (const o of p.openings) o.frame = v; }, commit))),
    section(t('Soubassement'),
      slider(t('Hauteur'), plan.base.height, { min: 0, max: 2, unit: 'm' }, (v, commit) => app.change(p => { p.base.height = v; }, commit)),
      select(t('Matière'), plan.base.finish, Object.entries(WALL_FINISHES).map(([key, f]) => [key, f.label]), v => app.change(p => { p.base.finish = v; p.base.color = WALL_FINISHES[v].color; }, true)),
      colour(t('Couleur'), plan.base.color, (v, commit) => app.change(p => { p.base.color = v; }, commit)))
  ];
}

export function decorTab(app) {
  const { plan } = app;
  const flag = (key, label) => check(label, plan.decor[key], value => app.change(p => { p.decor[key] = value; }, true));
  const number = (key, label, min, max) => slider(label, plan[key], { min, max }, (v, commit) => app.change(p => { p[key] = v; }, commit));
  return [
    section(t('Guirlandes'), flag('eaves', t('Au bord du toit')), flag('gables', t('Sur les pignons')), flag('frames', t('Autour des fenêtres')), flag('icicles', t('Stalactites')),
      select(t('Couleur des ampoules'), plan.decor.colors, Object.entries(GARLAND_COLOR_LABELS), v => app.change(p => { p.decor.colors = v; }, true)),
      hint(t('Pour une guirlande à votre idée : outil « Guirlande » au-dessus de la façade, cliquez les accroches, puis Entrée.'))),
    section(t('Architecture'), flag('cornice', t('Corniches et bandeaux')), flag('quoins', t('Chaînage de pierre aux angles'))),
    section(t('Neige et lumière'), number('snow', t('Neige'), 0, 1), number('glow', t('Lumière des fenêtres'), 0, 3),
      check(t('Fenêtres allumées'), plan.lit, value => app.change(p => { p.lit = value; }, true)), flag('drifts', t('Congères au pied des murs')), flag('smoke', t('Fumée de cheminée'))),
    section(t('Détails'), select(t('Ajouter un détail'), '', [['', 'Choisir un détail…'], ...Object.entries(FEATURE_LABELS)], kind => { if (kind) app.addFeature(kind); }))
  ];
}

export const randomVariant = plan => {
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const wall = pick(['render', 'siding', 'planks', 'logs', 'brick', 'stone', 'timbered', 'paint']), roof = pick(Object.keys(ROOF_FINISHES));
  const color = ['render', 'timbered'].includes(wall) ? pick(['#e8d3b0', '#efe3c8', '#d9b98c', '#c9d3d8']) : ['siding', 'paint'].includes(wall) ? pick(['#8e2a22', '#2f5d46', '#27435c', '#d9a93c']) : WALL_FINISHES[wall].color;
  const next = structuredClone(plan), trim = pick(['#6a4a34', '#f4f0e6', '#3a2a20']), door = pick(['#7d1f24', '#2f5d46', '#27435c', '#c9932e']);
  next.trim = trim;
  next.decor.colors = pick(['warm', 'warm', 'multicolor', 'cold', 'candy']);
  for (const b of next.blocks) { b.wall = { finish: wall, color }; b.roof.finish = roof; b.roof.color = ROOF_FINISHES[roof].color; }
  for (const o of next.openings) if (o.kind === 'door') o.color = door;
  return cleanPlan(next);
};
