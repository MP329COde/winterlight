// Étape « Ouvertures » de l'atelier Maison : quoi poser, et habiller une façade ou tout le bâtiment d'un coup.
import { t } from '../i18n.js';
import { el } from './fields.js';
import { BAY_MODELS, FACADE_STYLES, FACES, FACE_LABELS, FEATURE_KINDS, FEATURE_LABELS, LIMITS, spreadWindows, styleFacade } from '../house/plan.js';
import { WINDOW_MODELS } from '../window-catalog.js';
import { setAllOpen } from './house-window-panel.js';
import { button, check, chips, disclosure, hint, section, select } from './house-controls.js';

const TOOLS = [['select', 'Sélection'], ['window', 'Fenêtre'], ['bay', 'Baie vitrée'], ['door', 'Porte'], ['garage', 'Garage'], ['garland', 'Guirlande'],
  ...FEATURE_KINDS.map(kind => [kind, FEATURE_LABELS[kind]])];
const COMMON_TOOLS = new Set(['select', 'window', 'door', 'garland']);

export function openingsTab(app) {
  const block = app.block(), face = app.face, level = block.height / block.floors;
  const spread = count => app.change(p => {
    p.openings = p.openings.filter(o => o.block !== block.id || o.face !== face);
    for (let floor = 0; floor < block.floors; floor++) {
      p.openings.push(...spreadWindows(block, face, floor, { ...(count ? { count } : {}), ...WINDOW_MODELS[app.model][1], height: Math.min(level - .4, WINDOW_MODELS[app.model][1].height), door: face === 'front' }));
    }
    app.selection = null;
  }, true);
  const style = name => app.change(p => {
    const targets = app.whole ? p.blocks.flatMap(b => FACES.map(side => [b, side])) : [[block, face]];
    for (const [b, side] of targets) {
      // Un garage posé à la main reste, et les ouvertures qu'il occupe ne sont pas reposées.
      const kept = p.openings.filter(o => o.block === b.id && o.face === side && o.kind === 'garage');
      p.openings = p.openings.filter(o => o.block !== b.id || o.face !== side || o.kind === 'garage');
      const made = styleFacade(b, side, name, { door: side === 'front' && b.id === p.blocks[0].id })
        .filter(o => !kept.some(k => Math.abs(o.x - k.x) < (o.width + k.width) / 2 && o.y < k.y + k.height));
      p.openings.push(...made);
    }
    app.selection = null;
  }, true);
  const copy = target => app.change(p => {
    p.openings = p.openings.filter(o => o.block !== block.id || o.face !== target);
    p.openings.push(...p.openings.filter(o => o.block === block.id && o.face === face && o.kind !== 'door').map(({ id, ...o }) => ({ ...o, face: target })));
  }, true);
  const clear = () => app.change(p => {
    for (const key of ['openings', 'garlands']) p[key] = p[key].filter(o => o.block !== block.id || o.face !== face);
  }, true);
  const anyOpen = app.plan.openings.some(o => o.kind === 'door' ? o.open
    : (o.kind === 'window' || o.kind === 'bay') && (o.open > 0 || (o.shutters && o.shutterOpen > .5)));
  const otherTools = disclosure(t('Autres outils'), chips(app.tool, TOOLS.filter(([key]) => !COMMON_TOOLS.has(key)), tool => app.setTool(tool), 'hb-tools'));
  otherTools.open = !COMMON_TOOLS.has(app.tool);
  return [
    section(t('Outil de façade'), chips(app.tool, TOOLS.filter(([key]) => COMMON_TOOLS.has(key)), tool => app.setTool(tool), 'hb-tools'),
      otherTools,
      hint(app.tool === 'select' ? t('Cliquez un élément pour le régler, glissez-le pour le déplacer.')
        : app.tool === 'garland' ? t('Cliquez les accroches sur la façade, puis Entrée.') : t('Cliquez la façade ou la maison en 3D. Maj : en poser plusieurs.'))),
    section(t('Fenêtres, portes et volets'),
      button(t(anyOpen ? 'Tout fermer' : 'Tout ouvrir'), () => app.change(p => setAllOpen(p, !anyOpen), true))),
    app.tool === 'window' ? section(t('Modèle de fenêtre'), chips(app.model, WINDOW_MODELS.map(([label], i) => [i, label]), i => { app.model = i; app.refresh(); })) : null,
    app.tool === 'bay' ? section(t('Modèle de baie'), chips(app.bay, Object.entries(BAY_MODELS).map(([key, model]) => [key, model.label]), key => { app.bay = key; app.refresh(); })) : null,
    section(t('Habiller d’un coup'),
      check(t('Toutes les façades'), app.whole, value => { app.whole = value; }),
      select(t('Style de façade'), '', [['', 'Choisir un style…'], ...Object.entries(FACADE_STYLES)], value => { if (value) style(value); }),
      hint(t('Sans la case cochée : seulement la façade affichée.'))),
    section(`${t('Façade')} ${t(FACE_LABELS[face]).toLowerCase()}`,
      select(t('Fenêtres par étage'), '', [['', 'Choisir…'], ['auto', 'Automatique'], ...[2, 3, 4, 5, 6].map(n => [String(n), String(n)])], value => { if (value) spread(value === 'auto' ? 0 : Number(value)); }),
      select(t('Recopier les ouvertures vers'), '', [['', 'Choisir une façade…'], ...Object.entries(FACE_LABELS).filter(([key]) => key !== face)], target => { if (target) copy(target); }),
      disclosure(t('Actions sur cette façade'), button(t('Vider la façade'), clear, 'hb-btn danger'))),
    app.plan.openings.length >= LIMITS.openings ? hint(t('Nombre maximal d’ouvertures atteint.')) : null
  ];
}
