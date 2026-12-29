import { t } from '../i18n.js';
// Onglet « Tracé » : on dessine (ou on fait proposer) les éléments sur la photo, le moteur construit la
// scène, et l'on compare. Seuls « Détecter » et « Toit » demandent un modèle à vision.
import './trace-panel.css';
import { api } from './api.js';
import { el } from './fields.js';
import { shrinkImage } from './ai-live.js';
import { treeModels } from './trace-trees.js';
import { createTraceCanvas } from './trace-canvas.js';
import { createSceneData } from '../scene-data.js';
import { KINDS, planFromShapes, shapesFromPlan } from '../ai/trace.js';
import { isInterior, mergeShapes, quad, shapesFromSam } from '../ai/sam-shapes.js';
import { cut } from '../ai/wand.js';
import { autoTrace } from '../ai/auto-trace.js';
import { compare as measureGap } from '../ai/compare.js';
import { detectSegments } from '../ai/segments.js';
import { solvePerspective } from '../ai/perspective.js';
import { placeTrees } from './photo-place.js';
import { decompose } from '../ai/decompose.js';

const SCENE = 'atelier-trace';
const MATERIALS = [['wood', 'Bois'], ['darkwood', 'Bois foncé'], ['black', 'Bardage noir'], ['white', 'Blanc'], ['plaster', 'Enduit'], ['stone', 'Pierre'], ['metal', 'Métal'], ['concrete', 'Béton']];
const VIEWS = [['trace', 'Tracer'], ['side', 'Côte à côte'], ['slider', 'Curseur'], ['blend', 'Superposé'], ['diff', 'Écarts']];

async function request(body) {
  const response = await fetch('/__editor/ai/trace', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Winterlight-Editor': '1' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Erreur ${response.status}`);
  return data;
}

export function mountTracePanel(ed, ui) {
  let photo = null, render = null, view = 'trace', busy = false, key = null;
  const settings = { sky: 'twilight', snow: 'low', forest: true };
  const status = el('p', { className: 'tr-status', role: 'status', textContent: 'Ouvre une photo, trace ses éléments, puis Construire.' });
  const say = (text, kind = '') => { status.textContent = text; status.dataset.kind = kind; };
  const store = () => { if (key) localStorage.setItem(key, JSON.stringify({ shapes: canvas.state.shapes, settings })); };
  let image = null;
  // Baguette : le contour trouvé dans le cadre prend la forme attendue par l'outil.
  function magic(kind, [[u0, v0], [u1, v1]]) {
    if (!image) image = pixels(true, 800);
    const found = cut(image, [u0, v0, u1, v1]);
    if (!found) { say('Rien de distinct dans ce cadre : encadre un peu plus large, ou trace à la main.', 'error'); return null; }
    const spec = KINDS[kind], [x0, y0, x1, y1] = found.box;
    say(`${spec.label} détouré sans IA (${found.polygon.length} points). Ajuste-le si besoin.`);
    if (spec.box) return { kind, points: [[x0, y0], [x1, y1]] };
    if (spec.max === 4) return { kind, cols: 2, rows: 2, points: quad(found) };
    if (spec.max === 2) return { kind, points: x1 - x0 < y1 - y0 ? [[(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1]] : [[x0, (y0 + y1) / 2], [x1, (y0 + y1) / 2]] };
    return { kind, points: found.polygon };
  }
  const canvas = createTraceCanvas({ onChange: store, onSelect: () => properties(), onWand: magic });

  const button = (text, run, title = '') => {
    const made = el('button', { type: 'button', className: 'ed-button secondary', textContent: text, title });
    made.addEventListener('click', run);
    return made;
  };
  const select = (label, options, value, apply) => {
    const field = el('select', {}, ...options.map(([v, text]) => el('option', { value: v, textContent: text })));
    field.value = value;
    field.addEventListener('change', () => apply(field.value));
    return el('label', { className: 'tr-field' }, el('span', { textContent: label }), field);
  };

  // --- Outils et propriétés -----------------------------------------------------------------------
  const tools = [['select', { label: 'Choisir et déplacer', color: '#fff', hint: 'Glisse une forme ou un point. Suppr efface. Molette : zoom. Glisser le fond : déplacer.' }], ...Object.entries(KINDS)].map(([name, spec]) => {
    const made = el('button', { type: 'button', className: 'tr-tool', title: spec.hint }, el('i', { style: `background:${spec.color}` }), el('span', { textContent: spec.label }), el('small', {}));
    made.dataset.tool = name;
    made.addEventListener('click', () => { canvas.setTool(name); tools.forEach(other => other.setAttribute('aria-pressed', String(other === made))); say(spec.hint); });
    made.setAttribute('aria-pressed', String(name === 'select'));
    return made;
  });
  const details = el('div', { className: 'tr-details' });
  function properties() {
    for (const tool of tools.slice(1)) tool.querySelector('small').textContent = canvas.state.shapes.filter(shape => shape.kind === tool.dataset.tool).length || '';
    const shape = canvas.state.shapes[canvas.state.selected];
    const set = (name, value) => { shape[name] = value; store(); };
    const fields = [];
    if (shape?.kind === 'volume') {
      const color = el('input', { type: 'color', value: shape.color ?? '#9a6b42' });
      color.addEventListener('input', () => set('color', color.value));
      fields.push(select('Matière', MATERIALS, shape.material ?? 'wood', v => set('material', v)), el('label', { className: 'tr-field' }, el('span', { textContent: 'Teinte' }), color));
    }
    if (shape?.kind === 'window' || shape?.kind === 'door') {
      const numbers = [1, 2, 3, 4, 5, 6].map(n => [n, n]);
      fields.push(select('Carreaux en largeur', numbers, shape.cols ?? 2, v => set('cols', Number(v))), select('Carreaux en hauteur', numbers, shape.rows ?? 2, v => set('rows', Number(v))));
    }
    if (shape?.kind === 'tree') fields.push(select('Essence', [['fir', 'Sapin'], ['pine', 'Pin'], ['birch', 'Bouleau'], ['baretree', 'Arbre nu']], shape.tree ?? 'fir', v => set('tree', v)), select('Illuminé', [['', 'Non'], ['1', 'Oui']], shape.decorated ? '1' : '', v => set('decorated', !!v)));
    if (shape?.kind === 'furniture') fields.push(select('Meuble', [['sofa', 'Canapé'], ['armchair', 'Fauteuil'], ['coffeetable', 'Table basse'], ['diningtable', 'Table et chaises'], ['chair', 'Chaise'], ['stove', 'Poêle'], ['cabinet', 'Vaisselier'], ['bookshelf', 'Bibliothèque'], ['chandelier', 'Lustre'], ['kitchen', 'Cuisine'], ['pendant', 'Suspension'], ['floorlamp', 'Lampadaire'], ['sidetable', 'Guéridon']], shape.item ?? 'sofa', v => set('item', v)));
    if (shape?.kind === 'object') fields.push(select('Objet', [['logpile', 'Bûcher'], ['firepit', 'Brasero'], ['adirondack', 'Fauteuil'], ['lantern', 'Lanterne'], ['wreath', 'Couronne'], ['bench', 'Banc'], ['stump', 'Souche']], shape.object ?? 'logpile', v => set('object', v)));
    if (shape?.kind === 'garland') fields.push(select('Lumière', [['warm', 'Chaude'], ['cold', 'Froide'], ['multicolor', 'Multicolore']], shape.colors ?? 'warm', v => set('colors', v)));
    details.replaceChildren(...(shape ? [el('strong', { textContent: KINDS[shape.kind].label }), ...fields, button('Supprimer', () => canvas.remove())] : [el('small', { textContent: 'Choisis une forme pour la régler.' })]));
  }

  // --- Comparaison --------------------------------------------------------------------------------
  const before = el('img', { alt: 'Photo' }), after = el('img', { alt: 'Scène reconstruite' });
  const range = el('input', { type: 'range', min: 0, max: 100, value: 50, ariaLabel: 'Comparaison' });
  const heat = el('canvas', { className: 'tr-heat', hidden: true });
  const verdict = el('p', { className: 'tr-score' });
  const stack = el('div', { className: 'tr-stack' }, before, after, heat);
  const compare = el('div', { className: 'tr-compare', hidden: true }, stack, range, verdict);
  // Pixels d'une image affichée, pour la mesure.
  const rgba = async source => {
    const image_ = new Image();
    image_.src = source; await image_.decode();
    const made = Object.assign(document.createElement('canvas'), { width: 640, height: Math.round(640 * image_.height / image_.width) });
    const context = made.getContext('2d', { willReadFrequently: true });
    context.drawImage(image_, 0, 0, made.width, made.height);
    return context.getImageData(0, 0, made.width, made.height);
  };
  async function judge() {
    const gap = measureGap(await rgba(before.src), await rgba(render));
    heat.width = gap.heat.width; heat.height = gap.heat.height;
    heat.getContext('2d').putImageData(new ImageData(gap.heat.data, gap.heat.width, gap.heat.height), 0, 0);
    const worst = [...gap.cells].sort((a, b) => b.color - a.color)[0];
    const where = `${worst.row < 2 ? 'en haut' : worst.row > 2 ? 'en bas' : 'au milieu'} ${worst.col < 3 ? 'à gauche' : worst.col > 4 ? 'à droite' : 'au centre'}`;
    verdict.textContent = `Ressemblance ${gap.score}/100 · lumière ×${gap.light.toFixed(2)} · ${Math.abs(gap.warmth) < 6 ? 'teintes proches' : gap.warmth > 0 ? 'rendu plus chaud' : 'rendu plus froid'} · plus grand écart ${where}.`;
    return gap;
  }
  const mix = () => {
    after.style.clipPath = view === 'slider' ? `inset(0 0 0 ${range.value}%)` : '';
    after.style.opacity = view === 'blend' ? range.value / 100 : '';
  };
  range.addEventListener('input', mix);
  const views = VIEWS.map(([name, text]) => {
    const made = button(text, () => show(name));
    made.dataset.view = name;
    return made;
  });
  function show(name) {
    if (name !== 'trace' && !render) { say('Construis d’abord la scène pour la comparer.', 'error'); return; }
    view = name;
    views.forEach(made => made.setAttribute('aria-pressed', String(made.dataset.view === name)));
    canvas.root.style.display = name === 'trace' ? '' : 'none';
    compare.hidden = name === 'trace';
    compare.dataset.view = name;
    range.hidden = name === 'side' || name === 'diff';
    heat.hidden = name !== 'diff';
    mix();
  }

  // --- Photo --------------------------------------------------------------------------------------
  async function load(file) {
    const url = URL.createObjectURL(file);
    try {
      photo = await shrinkImage(url, 1600, .92);
    } catch { say('Image illisible.', 'error'); return; } finally { URL.revokeObjectURL(url); }
    const source = `data:${photo.mime};base64,${photo.data}`;
    before.src = source; await before.decode();
    photo.width = before.naturalWidth; photo.height = before.naturalHeight;
    stack.style.aspectRatio = `${photo.width} / ${photo.height}`;
    canvas.setImage(source, photo.width, photo.height);
    key = `wl-trace:${file.name}:${file.size}`;
    render = null; image = null; after.removeAttribute('src'); show('trace');
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null');
    canvas.state.shapes = saved?.shapes ?? []; canvas.state.past = [];
    Object.assign(settings, saved?.settings);
    canvas.draw(); properties();
    if (saved?.shapes?.length) say('Tracé précédent de cette photo retrouvé.');
    else automatic();
  }
  const input = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true });
  input.addEventListener('change', () => input.files[0] && load(input.files[0]));

  function pixels(rgb, size_ = 1344) {
    const made = Object.assign(document.createElement('canvas'), { width: size_, height: Math.round(size_ * photo.height / photo.width) });
    const paint = made.getContext('2d', { willReadFrequently: true });
    paint.drawImage(before, 0, 0, made.width, made.height);
    const source = paint.getImageData(0, 0, made.width, made.height).data, size = made.width * made.height, data = new Uint8Array(size * (rgb ? 3 : 1));
    for (let i = 0; i < size; i++) {
      const r = source[i * 4], g = source[i * 4 + 1], b = source[i * 4 + 2];
      if (rgb) data.set([r, g, b], i * 3); else data[i] = (r * 3 + g * 6 + b) / 10 | 0;
    }
    return { width: made.width, height: made.height, data };
  }

  // Sans modèle : bords de perspective, et vitres chaudes proposées.
  function guides() {
    const gray = pixels(false), found = solvePerspective(detectSegments(gray), gray.width, gray.height);
    canvas.state.lines = found ? [[found.first, '#ffe000'], [found.second, '#00e5ff']].flatMap(([family, color]) => family.inliers.map(segment => ({ color, points: segment.map(([x, y]) => [x / gray.width * 1000, y / gray.height * 1000]) }))) : [];
    let added = 0;
    if (!canvas.state.shapes.some(shape => shape.kind === 'window' || shape.kind === 'door')) {
      const windows = decompose(pixels(true)).windows.map(([a, b, c, d]) => ({ kind: 'window', cols: 2, rows: 2, points: [[a, d], [a, b], [c, b], [c, d]] }));
      added = windows.length;
      if (added) canvas.setShapes([...canvas.state.shapes, ...windows]);
    }
    canvas.draw();
    say(`${found?.focal ? `Perspective lue : champ ${Math.round(found.fov)}°.` : 'Perspective illisible sur cette photo.'}${added ? ` ${added} zones chaudes proposées comme vitres : supprime les fausses (reflets, lampes).` : ''}`);
  }

  // Tracé entièrement calculé, sans modèle : il se lance dès l'ouverture d'une photo neuve.
  function automatic() {
    const made = autoTrace(pixels(true, 640));
    settings.place = made.place;
    place.querySelector('select').value = made.place;
    canvas.setShapes(made.shapes);
    say(made.shapes.length ? `Tracé automatique sans IA : ${made.shapes.length} éléments. Retouche les points si tu veux, puis Construire.${made.place === 'interior' ? ' Les meubles sont à poser à la main, ou avec l’IA.' : ''}` : 'Rien de reconnu automatiquement : trace à la main, ou utilise l’IA.');
  }

  async function work(label, run) {
    if (!photo) { say('Ouvre d’abord une photo.', 'error'); return; }
    if (busy) return;
    busy = true; root.classList.add('busy'); say(label);
    try { await run(); } catch (error) { say(error.message, 'error'); }
    busy = false; root.classList.remove('busy');
  }
  const reference = () => ({ mime: photo.mime, data: photo.data });

  const detect = () => work('Le modèle regarde la photo, question par question (quelques minutes)…', async () => {
    const { plan } = await request({ action: 'detect', reference: reference() });
    Object.assign(settings, { sky: plan.sky, snow: plan.snow, forest: plan.forest });
    canvas.setShapes(shapesFromPlan(plan));
    say(`${canvas.state.shapes.length} éléments proposés : corrige à la souris, puis Construire.`);
  });
  const roofs = () => work('Recherche des toits par le modèle…', async () => {
    const { plan } = await request({ action: 'roofs', reference: reference() });
    if (!plan.roofs.length) { say('Aucun toit trouvé : trace-le avec l’outil Toit.', 'error'); return; }
    canvas.setShapes([...canvas.state.shapes.filter(shape => shape.kind !== 'roof'), ...shapesFromPlan(plan)]);
    say(`${plan.roofs.length} toit(s) proposés : ajuste leurs points.`);
  });

  const sam = () => work('SAM 3 détoure toits, murs, vitres, escaliers et sapins (moins d’une minute)…', async () => {
    const { found } = await request({ action: 'sam', reference: reference() });
    settings.place = isInterior(found) ? 'interior' : 'exterior';
    place.querySelector('select').value = settings.place;
    canvas.setShapes(shapesFromSam(found));
    say(`${canvas.state.shapes.length} éléments détourés par SAM 3 : corrige à la souris, puis Construire.`);
  });
  // SAM 3 puis le modèle à vision : le plus complet des deux.
  const everything = () => work('Avec l’IA : détourage SAM 3…', async () => {
    let shapes = [];
    if (!samButton.hidden) {
      const { found } = await request({ action: 'sam', reference: reference() });
      settings.place = isInterior(found) ? 'interior' : 'exterior';
      place.querySelector('select').value = settings.place;
      shapes = shapesFromSam(found);
      canvas.setShapes(shapes);
    }
    const sam_ = shapes.length;
    say('Avec l’IA : le modèle à vision complète, question par question (quelques minutes)…');
    const { plan } = await request({ action: 'detect', reference: reference() });
    Object.assign(settings, { sky: plan.sky, snow: plan.snow, forest: plan.forest });
    shapes = mergeShapes(shapes, shapesFromPlan(plan));
    canvas.setShapes(shapes);
    say(`${shapes.length} éléments : ${sam_} détourés par SAM 3, ${shapes.length - sam_} ajoutés par le modèle. Corrige, puis Construire.`);
  });
  // Proposé seulement si l'outil est installé sur cette machine.
  const samButton = button('Détourer (SAM 3)', sam, 'Segmentation locale, outil facultatif installé à part');
  samButton.hidden = true;
  fetch('/__editor/ai/trace').then(response => response.json()).then(data => { samButton.hidden = !data.sam; }).catch(() => {});

  // La reconstruction se fait dans sa propre scène : la scène ouverte n'est pas touchée.
  async function openScene() {
    if (ed.dirty && ed.doc.id !== SCENE) throw new Error('La scène ouverte a des changements non enregistrés : enregistre-la d’abord.');
    const data = createSceneData({ id: SCENE, base: 'empty', label: 'Atelier de tracé' });
    try { await api.createScene(data); } catch { await api.saveScene(data); }
    if (ed.doc.id === SCENE) ed.saved = JSON.stringify(ed.doc); // brouillon de l’atelier : remplacé sans question
    await ed.refreshSceneList();
    await ed.loadScene(SCENE);
  }

  const build = () => work('Construction : murs, toits, vitres, arbres, neige et lac…', async () => {
    const plan = planFromShapes(canvas.state.shapes, settings);
    await openScene();
    // Bouleaux, pins et arbres nus : générés à part (ez-tree), sans IA.
    const species = [...(plan.trees ?? []).map(tree => tree.kind), ...(settings.place !== 'interior' && plan.forest ? ['pine', 'birch'] : [])];
    if (species.length) { say('Génération des arbres…'); plan.treeModels = await treeModels(species); say('Construction…'); }
    const done = await request({ action: 'build', reference: reference(), plan, aspect: photo.width / photo.height });
    if (!done.image) throw new Error('Scène construite, mais le rendu n’a pas pu être pris.');
    render = `data:${done.image.mime};base64,${done.image.data}`;
    // Exposition ajustée à la photo, une fois, quand l'écart de lumière est net.
    let exposure = ed.doc.settings?.exposure ?? 1;
    // Dehors, un ciel bleu sur la photo donne l'heure bleue : la nuit grise du moteur est trop terne.
    if (settings.place !== 'interior') {
      const { data, width, height } = pixels(true, 160);
      let red = 0, blue = 0, count = 0;
      for (let i = 0; i < width * Math.round(height * .12); i++) { red += data[i * 3]; blue += data[i * 3 + 2]; count++; }
      if ((blue - red) / count > 35) {
        const lit = await request({ action: 'light', reference: reference(), exposure, sky: 'blueHour', aspect: photo.width / photo.height });
        render = `data:${lit.image.mime};base64,${lit.image.data}`;
      }
    }
    let gap = await judge();
    for (let pass = 0; pass < 3 && (gap.light > 1.08 || gap.light < .92); pass++) {
      const next = Math.round(Math.min(1.8, Math.max(.5, exposure / gap.light ** 1.6)) * 100) / 100;
      if (next === exposure) break;
      exposure = next;
      say('Réglage de la lumière d’après la photo…');
      const lit = await request({ action: 'light', reference: reference(), exposure, aspect: photo.width / photo.height });
      render = `data:${lit.image.mime};base64,${lit.image.data}`;
      gap = await judge();
    }
    // Teinte de chaque matière rapprochée de la photo, en trois passes.
    const small = async source => {
      const picture = await new Promise((resolve, reject) => { const made = new Image(); made.onload = () => resolve(made); made.onerror = reject; made.src = source; });
      const width = 640, height = Math.round(640 * photo.height / photo.width), board = Object.assign(document.createElement('canvas'), { width, height });
      board.getContext('2d').drawImage(picture, 0, 0, width, height);
      const rgba = board.getContext('2d').getImageData(0, 0, width, height).data;
      let text = '';
      for (let i = 0; i < rgba.length; i += 4) text += String.fromCharCode(rgba[i], rgba[i + 1], rgba[i + 2]);
      return { width, height, data: btoa(text) };
    };
    const target = await small(before.src);
    let model = ed.doc.elements.find(item => item.type === 'model' && /\/(maison|piece-photo)-/.test(item.model));
    for (let pass = 0; model && pass < 3; pass++) {
      say(`Teintes d’après la photo, passe ${pass + 1} sur 3…`);
      const tinted = await request({ action: 'recolor', reference: reference(), photo: target, render: await small(render), element: model.id, aspect: photo.width / photo.height });
      render = `data:${tinted.image.mime};base64,${tinted.image.data}`;
    }
    after.src = render; await ed.save();
    ed.setTab('trace'); // la construction a montré la scène : on revient comparer
    show('slider');
    say(done.text.match(/(?:perspective lue|pièce reconstruite)[^;]*?(?=\.(?:\s|$)|;|$)/)?.[0] ?? 'Scène construite à plat : perspective illisible avec ce tracé.');
  });

  // Seulement les sapins du tracé, dans la scène déjà ouverte : ni mur ni nouvelle scène.
  function addTrees() {
    ed.setTab('scene');
    // La vue 3D doit avoir retrouvé sa place avant qu'on y vise.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const count = placeTrees(ed, canvas.state.shapes);
      if (!count) { ed.setTab('trace'); say('Trace d’abord au moins un sapin (outil Sapin).', 'error'); }
    }));
  }

  const wandButton = button('Baguette', () => {
    canvas.state.wand = !canvas.state.wand;
    wandButton.setAttribute('aria-pressed', String(canvas.state.wand));
    say(canvas.state.wand ? 'Baguette : choisis un outil (Toit, Vitre, Lac…), puis encadre l’élément en deux clics.' : 'Tracé point par point.');
  }, 'Encadre un élément : son contour est trouvé par la couleur, sans IA');
  wandButton.setAttribute('aria-pressed', 'false');
  const aiGroup = el('span', { className: 'tr-group ai' }, el('b', { textContent: 'Avec IA', title: 'Un modèle regarde la photo. Rien ne quitte la machine avec un modèle local.' }),
    button('Tout avec l’IA', everything, 'SAM 3 s’il est installé, puis le modèle à vision pour compléter'),
    button('Détecter (modèle)', detect, 'Le modèle à vision configuré propose tous les éléments'),
    button('Toit (modèle)', roofs, 'Le modèle à vision propose seulement les toits'), samButton);
  // Qui refuse l'IA la masque entièrement ; le choix est gardé.
  const box_ = el('input', { type: 'checkbox', checked: localStorage.getItem('wl-trace-noai') === '1' });
  const noAi = el('label', { className: 'tr-noai', title: 'Masque tout ce qui utilise une IA' }, box_, el('span', { textContent: 'Je n’utilise pas l’IA' }));
  // Dit à l'écran, en permanence, ce que coûte le choix de se passer d'IA.
  const notice = el('p', { className: 'tr-notice', textContent: 'Sans IA, le résultat est moins bon et moins approfondi : seuls les éléments que tu traces sont construits, et les couleurs, les matières et les formes fines sont moins fidèles.' });
  const applyNoAi = () => { notice.hidden = !box_.checked; aiGroup.hidden = box_.checked; localStorage.setItem('wl-trace-noai', box_.checked ? '1' : '0'); };
  box_.addEventListener('change', () => { applyNoAi(); say(box_.checked ? 'IA masquée : la baguette, le tracé, les repères et la construction n’utilisent aucun modèle.' : 'Boutons IA affichés : un modèle n’est appelé que si tu cliques dessus.'); });
  applyNoAi();
  // Toujours affiché : ce tracé photo sort en version expérimentale.
  const warning = el('p', { className: 'tr-experimental', textContent: t('Expérimental, non stable : résultats incomplets, avec d’importants défauts connus. Une nouvelle version en développement le remplacera dans la V1.') });
  const place = select('Lieu', [['exterior', 'Extérieur'], ['interior', 'Intérieur']], 'exterior', v => { settings.place = v; store(); });
  const root = el('section', { className: 'tr', hidden: true },
    el('div', { className: 'tr-bar' }, input, button('Photo…', () => input.click()),
      el('span', { className: 'tr-group' }, el('b', { textContent: 'Sans IA', title: 'Calculs sur la photo, dans le navigateur : aucun modèle.' }),
        button('Tracé auto', () => work('Lecture de la photo, sans IA…', async () => automatic()), 'Le logiciel trace seul, sans aucun modèle'), wandButton, button('Repères', () => work('Lecture de la photo…', async () => guides()), 'Lignes de fuite et vitres chaudes')),
      aiGroup,
      button('Construire', build, 'Bâtit la scène 3D à partir du tracé (calcul seul, sans IA)'),
      button('Sapins seuls → ma scène', addTrees, 'Pose les sapins tracés dans la scène ouverte ; cadre la vue comme la photo'),
      noAi,
      el('span', { className: 'tr-views' }, ...views)),
    el('div', { className: 'tr-notices' }, warning, notice),
    el('div', { className: 'tr-tools' }, ...tools),
    el('div', { className: 'tr-stage' }, canvas.root, compare),
    el('aside', { className: 'tr-side' }, details, place,
      select('Ciel', [['day', 'Jour'], ['dusk', 'Couchant'], ['twilight', 'Crépuscule'], ['night', 'Nuit']], settings.sky, v => { settings.sky = v; store(); }),
      select('Neige', [['none', 'Aucune'], ['low', 'Légère'], ['medium', 'Moyenne'], ['high', 'Épaisse']], settings.snow, v => { settings.snow = v; store(); }),
      select('Pièces des vitres', [['room', 'Dessinées'], ['photo', 'Photo (three-fenestra)']], settings.windowView ?? 'room', v => { settings.windowView = v; store(); }),
      select('Forêt au fond', [['1', 'Oui'], ['', 'Non']], '1', v => { settings.forest = !!v; store(); }),
      button('Annuler', () => canvas.undo()), button('Vue entière', () => canvas.fit())),
    status);
  ui.root.append(root);
  show('trace'); properties();

  root.addEventListener('dragover', event => event.preventDefault());
  root.addEventListener('drop', event => { event.preventDefault(); const file = event.dataTransfer?.files[0]; if (file) load(file); });
  window.addEventListener('keydown', event => {
    if (root.hidden || /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName)) return;
    if (event.key === 'Delete' || event.key === 'Backspace') canvas.remove();
    else if (event.key === 'Enter') canvas.finish();
    else if (event.key === 'Escape') canvas.cancel();
    else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') canvas.undo();
    else return;
    event.preventDefault(); event.stopImmediatePropagation();
  }, true);

  return {
    load,
    // Plein cadre sous la barre du haut : la vue 3D reste en place dessous, à sa taille.
    setActive(on) {
      root.hidden = !on;
      if (on) root.style.top = `${ui.root.querySelector('.ed-top').getBoundingClientRect().bottom}px`;
    }
  };
}
