// Rubrique « Terrain » : modeler le sol et tracer des zones de travail.
import './terrain.css';
import { el } from './fields.js';
import { t } from '../i18n.js';
import { GROUND_LIMITS, SURFACES } from '../ground.js';
import { groundTexture } from '../ground-textures.js';
import { WORKSITE_LIMITS, ZONE_COLORS } from '../worksite.js';
import { setIcon, icon } from './icons.js';
import { useWater, WATER_TOOLS, waterBodies } from './terrain-water.js';
import { waterList, waterSettings } from './terrain-water-panel.js';
import { clearGround, commitStroke, createBrushCursor, createZoneLayer, groundElement, groundPoint, startBrush } from './terrain-tools.js';

// Pinceaux, en deux familles : ceux qui changent la forme du sol, ceux qui changent sa surface.
const BRUSHES = {
  raise: { label: 'Monter', color: '#59e08f', help: 'Fait monter le sol : bosses, collines, talus.' },
  lower: { label: 'Creuser', color: '#ffa14f', help: 'Creuse des trous, des fossés ou le lit d’une rivière.' },
  peak: { label: 'Pic', color: '#ff6f91', help: 'Dresse une cime pointue.' },
  flat: { label: 'Aplanir', color: '#ffe066', help: 'Met à plat, à la hauteur de l’endroit où vous commencez.' },
  smooth: { label: 'Lisser', color: '#c7a6ff', help: 'Adoucit les bords trop raides.' },
  terrace: { label: 'Paliers', color: '#6fd6e8', help: 'Change une pente en marches.' },
  rough: { label: 'Cahoteux', color: '#e8c07a', help: 'Sème des bosses irrégulières.' },
  erase: { label: 'Gomme', color: '#ff8f8f', help: 'Rend au sol sa forme et son aspect d’origine.' },
  drift: { label: 'Tas de neige', color: '#cfe6ff', help: 'Entasse la neige en congères.' },
  snow: { label: 'Neige', color: '#ffffff', swatch: '#eef3fb', help: 'Recouvre de neige, en l’épaississant un peu.' },
  grass: { label: 'Herbe', color: '#9be15d', swatch: '#4f7a2e', help: 'Retire la neige et laisse voir l’herbe.' },
  drygrass: { label: 'Herbe sèche', color: '#e6c766', swatch: '#9a8240', help: 'De l’herbe jaunie par le froid.' },
  moss: { label: 'Mousse', color: '#b4d46a', swatch: '#46601f', help: 'Un tapis vert et moucheté.' },
  leaves: { label: 'Feuilles', color: '#ffab5e', swatch: '#96592a', help: 'Des feuilles mortes rousses.' },
  soil: { label: 'Terre', color: '#e0a878', swatch: '#664d38', help: 'De la terre brune.' },
  mud: { label: 'Boue', color: '#c79a72', swatch: '#3f3024', help: 'Une terre sombre et détrempée.' },
  sand: { label: 'Sable', color: '#ffe1a0', swatch: '#c4ab71', help: 'Du sable clair.' },
  gravel: { label: 'Gravier', color: '#d9d2ca', swatch: '#868178', help: 'Du gravier, caillou par caillou.' },
  paving: { label: 'Pavés', color: '#f0c8b8', swatch: '#7c736f', help: 'De vrais pavés de pierre.' },
  rock: { label: 'Roche', color: '#d0bfae', swatch: '#73706b', help: 'Change la surface en roche.' },
  ice: { label: 'Glace', color: '#8fd8ff', swatch: '#a9cbe4', help: 'Une plaque gelée bleutée.' },
  bark: { label: 'Écorce', color: '#e8a184', swatch: '#6e3f2a', help: 'Un paillis de copeaux d’écorce.' }
};
const SHAPES = ['raise', 'lower', 'peak', 'flat', 'smooth', 'terrace', 'rough', 'drift', 'erase'];
const COVERS = ['snow', ...Object.keys(SURFACES)];
const FAMILIES = [['Forme du sol', SHAPES], ['Surface', COVERS]];
// Remplissage d'une zone : quelques gestes portent un autre nom que le pinceau.
const FILL_LABELS = { raise: 'Surélever', peak: 'Montagne', snow: 'Enneiger' };
const TABS = [['sculpt', 'Sculpter'], ['water', 'Eau'], ['zones', 'Zones']];
// Gestes de forme qu'on peut habiller en même temps (creuser dans la roche).
const PAINTABLE = new Set(['raise', 'lower', 'peak', 'flat', 'terrace', 'rough']);
const PAINTS = ['', 'rock', 'soil', 'gravel', 'sand', 'mud', 'grass', 'moss'];
const toolOf = id => BRUSHES[id] ?? WATER_TOOLS[id];
const RADIUS = [.5, 8, .5], FORCE = [.05, 1.5, .05];

const newId = (prefix, list) => { let n = list.length + 1; while (list.some(item => item.id === `${prefix}-${n}`)) n++; return `${prefix}-${n}`; };
const button = (text, run, props = {}) => el('button', { type: 'button', className: 'ed-button secondary', textContent: text, ...props, onclick: run });
const toggle = (text, pressed, run) => button(text, run, { ariaPressed: String(pressed) });
// Curseur avec sa valeur ; `run` suit le glissement, sans reconstruire le panneau.
const slider = (label, state, key, [min, max, step], run) => {
  const value = el('output', { textContent: String(state[key]) });
  const input = el('input', { type: 'range', min, max, step, ariaLabel: label });
  input.value = state[key];
  input.addEventListener('input', () => { state[key] = Number(input.value); value.textContent = input.value; run?.(); });
  const node = el('label', { className: 'tr-slider' }, el('span', { textContent: label }), input, value);
  node.sync = () => { input.value = state[key]; value.textContent = input.value; };
  return node;
};

// Vignettes des matières, dessinées une fois par le même code que le sol.
const thumbs = new Map();
function thumb(op) {
  if (!thumbs.has(op)) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 96;
    const image = new ImageData(new Uint8ClampedArray(groundTexture(op, 96).color), 96, 96);
    for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;
    canvas.getContext('2d').putImageData(image, 0, 0);
    thumbs.set(op, canvas.toDataURL());
  }
  return thumbs.get(op);
}

// Icône d'un outil de forme, vignette de la matière d'une surface.
function mark(op, size) {
  if (WATER_TOOLS[op]) return icon(op === 'drain' ? 'brusherase' : 'water', size);
  const { swatch } = BRUSHES[op];
  if (!swatch) return icon(`brush${op}`, size);
  const dot = el('span', { className: 'tr-swatch' });
  dot.style.background = SURFACES[op] ? `url(${thumb(op)}) center / cover` : swatch;
  return dot;
}

export function mountTerrain(ed, ui, say) {
  const state = { tab: 'sculpt', brush: null, radius: 2.5, force: .5, height: 1.5, slope: 1.5, zone: null, draft: null, doc: null, paint: '', fill: 100, ice: false, look: '', set: {}, water: null };
  let stopBrush = null, layer = null, cursor = null, viewportOwner = null, root = null, bar = null, pointer = null, color = '';

  const worksite = () => ed.doc.worksite ?? { zones: [], tasks: [] };
  const zone = () => worksite().zones.find(item => item.id === state.zone) ?? null;
  // Modifie le plan de travail (annulable comme le reste), puis redessine.
  const edit = change => {
    ed.mutate(doc => { const site = structuredClone(doc.worksite ?? { zones: [], tasks: [] }); change(site); doc.worksite = site; }, 'meta');
    refresh();
  };
  const refresh = () => { if (root?.isConnected) root.replaceChildren(...content()); drawBar(); drawZones(); drawCursor(); };

  function layers() {
    if (ed.viewport === viewportOwner) return;
    viewportOwner = ed.viewport; layer = createZoneLayer(ed); cursor = createBrushCursor(ed);
  }
  function drawCursor() {
    layers();
    if (state.brush && pointer) cursor.draw(pointer, state.radius, color); else cursor.clear();
  }
  function drawZones() {
    layers();
    const shapes = worksite().zones.map(item => ({ points: item.points, color: item.color, name: item.name, active: item.id === state.zone }));
    if (state.draft) shapes.push({ points: state.draft, color: '#ffffff', open: true });
    layer.draw(shapes);
  }

  // Un seul outil à la fois : pinceau ou tracé de zone.
  function stopTool() {
    stopBrush?.(); stopBrush = null; state.brush = null; pointer = null; cursor?.clear();
    if (state.draft) { state.draft = null; ed.viewport.clickTool = null; ed.viewport.canvas.style.cursor = ''; }
    bar?.remove(); bar = null;
    window.removeEventListener('keydown', onKey, true);
  }
  const onKey = event => {
    const typing = event.target.closest?.('input:not([type=range]), textarea, select');
    const way = event.key === '+' || event.key === '=' ? 1 : event.key === '-' ? -1 : 0;
    if (event.key === 'Escape') { stopTool(); refresh(); }
    else if (typing || event.ctrlKey || event.metaKey) return;
    else if (event.key === 'Enter' && state.draft) closeZone();
    else if (way && state.brush) {
      state.radius = Math.max(RADIUS[0], Math.min(RADIUS[1], state.radius + way * RADIUS[2]));
      bar?.radius.sync(); drawCursor();
    } else return;
    event.stopPropagation(); event.preventDefault();
  };

  // Barre posée sur la vue : ce que fait l'outil, comment s'en servir, et comment en sortir.
  function drawBar() {
    const tool = toolOf(state.brush), tracing = !!state.draft;
    if (!tool && !tracing) { bar?.remove(); bar = null; return; }
    const current = zone(), key = tracing ? `draft-${state.draft.length}` : `${state.brush}-${state.zone}`;
    if (bar?.isConnected && bar.dataset.key === key) return;
    bar?.remove();
    const done = button(t('Terminer'), () => { stopTool(); refresh(); }, { className: 'ed-button primary', title: t('Échap') });
    const keys = text => el('small', { className: 'tr-keys', textContent: text });
    if (tracing) {
      const count = state.draft.length;
      bar = el('div', { className: 'ed-hang trn-bar', role: 'toolbar', ariaLabel: t('Tracer une zone') },
        el('div', { className: 'trn-title' }, el('strong', { textContent: t('Tracer une zone') }),
          el('span', { textContent: count < 3 ? t('Cliquez au sol pour poser les coins ({count} sur 3 au moins).', { count }) : t('Cliquez sur le premier point pour fermer la zone.') })),
        button(t('Fermer la zone'), () => closeZone(), { className: 'ed-button primary', disabled: count < 3 }),
        button(t('Retirer le dernier point'), () => { state.draft.pop(); refresh(); }, { disabled: !count }),
        button(t('Annuler'), () => { stopTool(); refresh(); }),
        keys(t('Entrée : fermer · Échap : abandonner')));
    } else if (WATER_TOOLS[state.brush]) {
      const radius = slider(t('Taille'), state, 'radius', RADIUS, drawCursor);
      bar = el('div', { className: 'ed-hang trn-bar', role: 'toolbar', ariaLabel: t('Eau du terrain') },
        el('div', { className: 'trn-title' }, mark(state.brush, 22), el('strong', { textContent: t(tool.label) }), el('span', { textContent: t(tool.help) })),
        state.brush === 'drain' ? null : radius,
        button(t('Annuler le geste'), () => { ed.undo(); refresh(); }), done,
        keys([ed.pointer?.trackpad ? t('Deux doigts : tourner la vue') : t('Clic droit glissé : tourner la vue'), t('Échap : terminer')].join(' · ')));
      bar.radius = radius;
    } else {
      const radius = slider(t('Taille'), state, 'radius', RADIUS, drawCursor);
      bar = el('div', { className: 'ed-hang trn-bar', role: 'toolbar', ariaLabel: t('Pinceau du terrain') },
        el('div', { className: 'trn-title' }, mark(state.brush, 22), el('strong', { textContent: t(tool.label) }),
          el('span', { textContent: t('Glissez sur le sol ; restez appuyé pour insister.') })),
        radius, slider(t('Force'), state, 'force', FORCE), PAINTABLE.has(state.brush) ? paintPicker() : null,
        button(t('Annuler le geste'), () => { ed.undo(); refresh(); }), done,
        current ? el('div', { className: 'tr-limit' }, el('span', { textContent: t('Le pinceau reste dans « {name} ».', { name: current.name }) }),
          button(t('Peindre partout'), () => { state.zone = null; refresh(); })) : null,
        keys([ed.pointer?.trackpad ? t('Deux doigts : tourner la vue') : t('Clic droit glissé : tourner la vue'),
          ['raise', 'lower'].includes(state.brush) ? t('Maj : faire l’inverse') : null, t('+ et − : taille'), t('Échap : terminer')].filter(Boolean).join(' · ')));
      bar.radius = radius;
    }
    bar.dataset.key = key;
    ed.viewport.canvas.parentElement.append(bar);
  }

  function createGround() {
    ed.mutate(doc => {
      doc.elements.push({ id: newId('terrain', doc.elements), type: 'ground', name: t('Terrain'), locked: true, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], params: { strokes: [] } });
    }, 'element');
    const element = groundElement(ed.doc);
    if (element) ed.viewport.overlay.setElement(element);
    refresh();
  }

  function full() {
    if ((groundElement(ed.doc)?.params.strokes.length ?? 0) < GROUND_LIMITS.strokes) return false;
    say(t('Le terrain a atteint sa limite de gestes.'), 'error');
    return true;
  }
  const apply = stroke => {
    if (!full() && !commitStroke(ed, stroke)) say(t('Ce geste n’a pas pu être enregistré.'), 'error');
    refresh();
  };

  const picker = (label, values, key) => {
    const select = el('select', { ariaLabel: label }, ...values.map(([value, text]) => el('option', { value, textContent: t(text), selected: value === state[key] })));
    select.addEventListener('change', () => { state[key] = select.value; select.blur(); });
    return el('label', { className: 'tr-pick' }, el('span', { textContent: label }), select);
  };
  const paintPicker = () => picker(t('Habiller'), PAINTS.map(id => [id, id ? BRUSHES[id].label : 'Sans habillage']), 'paint');

  function pickBrush(op) {
    const again = state.brush === op;
    stopTool();
    if (!again && !ed.frozen()) {
      if (!groundElement(ed.doc)) createGround();
      // Les poignées d'un objet choisi prendraient le geste.
      ed.select(null);
      state.brush = op; color = toolOf(op).color;
      stopBrush = startBrush(ed, {
        // « Annuler » a pu retirer le terrain depuis le choix du pinceau.
        ensure: () => { if (!groundElement(ed.doc)) createGround(); },
        shape: event => {
          if (WATER_TOOLS[op]) return { op: 'water', r: state.radius, f: 0 };
          const current = zone(), inverted = event.shiftKey && (op === 'raise' || op === 'lower');
          const used = inverted ? (op === 'raise' ? 'lower' : 'raise') : op;
          color = BRUSHES[used].color;
          return { op: used, r: state.radius, f: state.force, ...(current ? { zone: current.points } : {}), ...(state.paint && PAINTABLE.has(used) ? { paint: state.paint } : {}) };
        },
        done: stroke => {
          color = toolOf(op).color;
          if (!WATER_TOOLS[op]) { apply(stroke); return; }
          if (!full()) state.water = useWater(ed, op, stroke.p[0], state, say);
          refresh();
        },
        hover: point => { pointer = point; drawCursor(); }
      });
      window.addEventListener('keydown', onKey, true);
    }
    refresh();
  }

  function snowEverywhere() {
    if (ed.frozen()) return;
    stopTool();
    if (!groundElement(ed.doc)) createGround();
    const half = 31;
    apply({ op: 'snow', r: 1, f: .5, fill: true, zone: [[-half, -half], [half, -half], [half, half], [-half, half]] });
  }

  function reset() {
    if (ed.frozen()) return;
    stopTool();
    clearGround(ed);
    say(t('Relief effacé. « Annuler » le fait revenir.'), 'success');
    refresh();
  }

  function fillZone(op) {
    const current = zone();
    if (!current || ed.frozen()) return;
    stopTool();
    if (!groundElement(ed.doc)) createGround();
    const deep = op === 'raise' || op === 'lower' || op === 'peak';
    apply({ op, r: state.slope, f: deep ? state.height : op === 'snow' ? 1 : .7, fill: true, zone: current.points, ...(op === 'flat' ? { h: 0 } : {}) });
  }

  function traceZone() {
    stopTool();
    if (ed.frozen()) return;
    if (worksite().zones.length >= WORKSITE_LIMITS.zones) { say(t('Nombre maximal de zones atteint.'), 'error'); return; }
    ed.select(null);
    state.tab = 'zones';
    state.draft = [];
    ed.viewport.canvas.style.cursor = 'crosshair';
    ed.viewport.clickTool = event => {
      const point = groundPoint(ed, event), first = state.draft[0];
      if (!point) return;
      if (state.draft.length >= 3 && Math.hypot(point[0] - first[0], point[1] - first[1]) < .6) closeZone();
      else if (state.draft.length < WORKSITE_LIMITS.points) state.draft.push(point);
      refresh();
    };
    window.addEventListener('keydown', onKey, true);
    refresh();
  }
  function closeZone() {
    const points = state.draft;
    if (!points || points.length < 3) { say(t('Une zone demande au moins trois points.'), 'error'); return; }
    stopTool();
    edit(site => {
      const id = newId('zone', site.zones);
      site.zones.push({ id, name: `${t('Zone')} ${site.zones.length + 1}`, color: ZONE_COLORS[site.zones.length % ZONE_COLORS.length], points });
      state.zone = id;
    });
    refresh();
  }

  function topView() {
    const { camera, orbit } = ed.viewport, points = zone()?.points;
    const x = points ? points.reduce((sum, p) => sum + p[0], 0) / points.length : 0, z = points ? points.reduce((sum, p) => sum + p[1], 0) / points.length : 0;
    orbit.target.set(x, 0, z);
    camera.position.set(x, points ? 18 : 30, z + .05);
    orbit.update();
  }

  const toolCard = op => {
    const node = toggle('', state.brush === op, () => pickBrush(op));
    node.classList.add('tr-brush');
    node.title = t(toolOf(op).help);
    node.append(mark(op, 24), el('span', { textContent: t(toolOf(op).label) }));
    return node;
  };

  function waterSection() {
    const bodies = waterBodies(ed), tool = WATER_TOOLS[state.brush];
    const selected = bodies.find(body => body.index === state.water) ?? null;
    const dig = toggle('', false, () => { state.tab = 'sculpt'; state.paint ||= 'rock'; pickBrush('lower'); });
    dig.classList.add('tr-brush');
    dig.append(icon('brushlower', 24), el('span', { textContent: t('Creuser') }));
    return [
      el('p', { className: 'tr-guide', role: 'status', textContent: tool ? `${t(tool.label)} : ${t(tool.help)}`
        : t('1. Creusez un trou. 2. Versez l’eau dedans. 3. Réglez-la ci-dessous. Ou posez un lac tout prêt.') }),
      el('div', { className: 'tr-grid', role: 'group', ariaLabel: t('Eau') }, dig, ...['pour', 'drain'].map(toolCard)),
      el('h3', { textContent: t('Lacs tout prêts') }),
      el('div', { className: 'tr-grid', role: 'group', ariaLabel: t('Lacs tout prêts') }, ...Object.keys(WATER_TOOLS).filter(id => WATER_TOOLS[id].lake).map(toolCard)),
      ...waterList(bodies, selected, body => { state.water = body?.index ?? null; refresh(); }),
      ...waterSettings(ed, state, selected, () => refresh()),
      el('h3', { textContent: t('Eau courante et neige qui tombe') }),
      el('div', { className: 'tr-actions' }, button(t('Rivière à la main'), () => { stopTool(); refresh(); ed.river.start(); }),
        button(t('Météo'), () => ed.showLibrary('weather')))
    ];
  }

  function sculptSection() {
    const tool = BRUSHES[state.brush], strokes = groundElement(ed.doc)?.params.strokes.length ?? 0;
    return [
      el('p', { className: 'tr-guide', role: 'status', textContent: tool
        ? `${t(tool.label)} : ${t(tool.help)} ${t('Glissez maintenant sur le sol.')}`
        : t('Choisissez un outil, puis glissez sur le sol dans la vue.') }),
      ...FAMILIES.flatMap(([title, ops]) => [el('h3', { textContent: t(title) }),
        el('div', { className: 'tr-grid', role: 'group', ariaLabel: t(title) }, ...ops.map(toolCard))]),
      el('h3', { textContent: t('Vue') }),
      el('div', { className: 'tr-actions' }, setIcon(button('', topView), 'eye', t('Vue de dessus')),
        button(t('Neige partout'), snowEverywhere),
        button(t('Effacer le relief'), reset, { disabled: !strokes }))
    ];
  }

  function zoneSection() {
    const site = worksite(), current = zone();
    const rows = site.zones.map(item => {
      const name = el('input', { type: 'text', value: item.name, maxLength: 60, ariaLabel: t('Nom de la zone') });
      name.addEventListener('change', () => edit(next => { next.zones.find(z => z.id === item.id).name = name.value; }));
      const dot = el('span', { className: 'tr-dot' }); dot.style.background = item.color;
      return el('li', { className: item.id === state.zone ? 'tr-row selected' : 'tr-row' }, dot, name,
        toggle(t('Choisir'), item.id === state.zone, () => { state.zone = state.zone === item.id ? null : item.id; refresh(); }),
        button('×', () => edit(next => { next.zones = next.zones.filter(z => z.id !== item.id); }), { title: t('Supprimer'), ariaLabel: t('Supprimer') }));
    });
    return [
      el('p', { className: 'tr-guide', textContent: state.draft
        ? t('Posez les coins dans la vue : les boutons sont en bas de l’image.')
        : t('Une zone délimite un endroit : remplissez-la d’un coup, ou gardez le pinceau à l’intérieur.') }),
      el('div', { className: 'tr-actions' }, button(t('Tracer une zone'), traceZone, { className: 'ed-button primary', disabled: !!state.draft }), button(t('Vue de dessus'), topView)),
      rows.length ? el('ul', { className: 'tr-list' }, ...rows) : null,
      current ? el('div', { className: 'tr-fill' },
        el('p', { className: 'ed-hint', textContent: t('Toute la zone « {name} » d’un coup (le pinceau reste dedans) :', { name: current.name }) }),
        slider(t('Hauteur (m)'), state, 'height', [.25, 8, .25]),
        slider(t('Talus (m)'), state, 'slope', [.25, 6, .25]),
        el('div', { className: 'tr-grid' }, ...[...SHAPES, ...COVERS].map(op => button(t(FILL_LABELS[op] ?? BRUSHES[op].label), () => fillZone(op))))) : null
    ];
  }

  function content() {
    const tabs = el('div', { className: 'tr-tabs', role: 'group', ariaLabel: t('Terrain') },
      ...TABS.map(([id, label]) => toggle(t(label), state.tab === id, () => { if (state.tab !== id) { stopTool(); state.tab = id; } refresh(); })));
    const section = state.tab === 'zones' ? zoneSection : state.tab === 'water' ? waterSection : sculptSection;
    return [tabs, ...section()].filter(Boolean);
  }

  function leave() {
    stopTool();
    layer?.clear();
    root = null;
  }

  return {
    // Depuis la rubrique « Tâches » : la zone de la tâche, vue de dessus.
    focusZone(id) { state.tab = 'zones'; state.zone = id; refresh(); topView(); },
    render() {
      // Autre scène : les outils et la zone choisie ne la suivent pas.
      if (state.doc !== ed.doc.id) { stopTool(); state.doc = ed.doc.id; state.zone = null; }
      root = el('div', { className: 'tr-panel' }, ...content());
      if (ed.viewport) queueMicrotask(() => { if (root) drawZones(); });
      return root;
    },
    leave
  };
}
