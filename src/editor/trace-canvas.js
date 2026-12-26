// Atelier de tracé : la photo et ses formes en SVG. Clics pour tracer, points à tirer, molette pour zoomer.
import { KINDS } from '../ai/trace.js';

const NS = 'http://www.w3.org/2000/svg';
const node = (tag, attributes = {}) => {
  const made = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attributes)) made.setAttribute(key, value);
  return made;
};
const outline = (shape, spec) => {
  if (!spec.box || shape.points.length < 2) return shape.points;
  const [[ax, ay], [bx, by]] = shape.points;
  return [[ax, ay], [bx, ay], [bx, by], [ax, by]];
};

export function createTraceCanvas({ onChange, onSelect, onWand }) {
  const root = node('svg', { class: 'tr-svg', preserveAspectRatio: 'xMidYMid meet', tabindex: '0' });
  const image = node('image', { preserveAspectRatio: 'none' }), guides = node('g'), layer = node('g');
  root.append(image, guides, layer);
  const state = { shapes: [], tool: 'select', draft: null, selected: -1, width: 1000, height: 1000, view: [0, 0, 1000, 1000], lines: [], past: [], wand: false };
  let drag = null, pointer = null;

  const screen = ([x, y]) => [x * state.width / 1000, y * state.height / 1000];
  // Position de la souris en coordonnées image 0..1000.
  const at = event => {
    const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(root.getScreenCTM().inverse());
    return [Math.max(0, Math.min(1000, p.x / state.width * 1000)), Math.max(0, Math.min(1000, p.y / state.height * 1000))];
  };
  const unit = () => state.view[2] / (root.clientWidth || 800);
  const near = (a, b) => Math.hypot(...screen(a).map((v, i) => v - screen(b)[i])) < 10 * unit();
  const remember = () => { state.past.push(JSON.stringify(state.shapes)); if (state.past.length > 100) state.past.shift(); };

  function draw() {
    root.setAttribute('viewBox', state.view.join(' '));
    guides.replaceChildren(...state.lines.map(line => {
      const [a, b] = line.points.map(screen);
      return node('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: line.color, 'stroke-width': 1.5 * unit(), opacity: .8 });
    }));
    const all = state.draft ? [...state.shapes, { ...state.draft, open: true, points: pointer ? [...state.draft.points, pointer] : state.draft.points }] : state.shapes;
    layer.replaceChildren(...all.flatMap((shape, index) => {
      const spec = shape.wand ? { color: '#ffffff', box: true } : KINDS[shape.kind], chosen = index === state.selected, points = outline(shape, spec).map(screen);
      const closed = (spec.closed || spec.box) && !shape.open;
      const path = node(closed ? 'polygon' : 'polyline', { points: points.map(p => p.join(',')).join(' '), stroke: spec.color, 'stroke-width': (chosen ? 3.5 : 2) * unit(), fill: closed ? spec.color : 'none', 'fill-opacity': chosen ? .28 : .12, 'data-shape': index });
      const handles = chosen || shape.open ? shape.points.map((p, i) => {
        const [x, y] = screen(p);
        return node('circle', { cx: x, cy: y, r: 6 * unit(), fill: '#fff', stroke: spec.color, 'stroke-width': 2 * unit(), 'data-shape': index, 'data-point': i });
      }) : [];
      return [path, ...handles];
    }));
  }

  function finish() {
    const draft = state.draft;
    state.draft = null;
    if (draft && draft.points.length >= (KINDS[draft.kind].min ?? 2)) {
      remember(); state.shapes.push(draft); state.selected = state.shapes.length - 1; onChange(); onSelect();
    }
    draw();
  }

  function click(point) {
    // Baguette : deux clics encadrent l'élément, le contour vient de la couleur.
    if (state.wand) {
      state.draft ??= { kind: state.tool, points: [], wand: true };
      state.draft.points.push(point);
      if (state.draft.points.length === 2) {
        const found = onWand(state.tool, state.draft.points);
        state.draft = null;
        if (found) { remember(); state.shapes.push(found); state.selected = state.shapes.length - 1; onChange(); onSelect(); }
      }
      draw(); return;
    }
    const spec = KINDS[state.tool];
    state.draft ??= { kind: state.tool, points: [] };
    const points = state.draft.points;
    if (spec.closed && points.length >= spec.min && near(point, points[0])) { finish(); return; }
    // Double-clic : le second clic tombe sur le point précédent et termine la forme.
    if (points.length && near(point, points.at(-1))) { if (!spec.closed && !spec.box) finish(); return; }
    points.push(point);
    if (points.length === (spec.box ? 2 : spec.max)) finish();
    else draw();
  }

  root.addEventListener('pointerdown', event => {
    root.focus(); root.setPointerCapture(event.pointerId);
    const { shape, point } = event.target.dataset;
    if (event.button === 1 || event.button === 2) { drag = { pan: [event.clientX, event.clientY] }; return; }
    if (state.draft || state.tool !== 'select') { click(at(event)); return; }
    state.selected = shape === undefined ? -1 : Number(shape);
    if (shape !== undefined) { remember(); drag = { shape: state.selected, point: point === undefined ? null : Number(point), from: at(event), moved: false }; }
    else drag = { pan: [event.clientX, event.clientY] };
    onSelect(); draw();
  });
  root.addEventListener('pointermove', event => {
    if (drag?.pan) {
      const [x, y] = drag.pan, k = unit();
      state.view[0] -= (event.clientX - x) * k; state.view[1] -= (event.clientY - y) * k;
      drag.pan = [event.clientX, event.clientY]; draw(); return;
    }
    if (drag) {
      const now = at(event), shape = state.shapes[drag.shape], dx = now[0] - drag.from[0], dy = now[1] - drag.from[1];
      shape.points = shape.points.map((p, i) => drag.point === null || drag.point === i ? [p[0] + dx, p[1] + dy] : p);
      drag.from = now; drag.moved = true; draw(); return;
    }
    if (state.draft) { pointer = at(event); draw(); }
  });
  root.addEventListener('pointerup', () => {
    if (drag && !drag.pan) { if (drag.moved) onChange(); else state.past.pop(); }
    drag = null;
  });
  root.addEventListener('contextmenu', event => event.preventDefault());
  root.addEventListener('wheel', event => {
    event.preventDefault();
    const [u, v] = screen(at(event)), k = Math.max(.08, Math.min(1.2, state.view[2] / state.width * Math.exp(event.deltaY * .0015))) * state.width / state.view[2];
    state.view = [u - (u - state.view[0]) * k, v - (v - state.view[1]) * k, state.view[2] * k, state.view[3] * k];
    draw();
  }, { passive: false });

  const api = {
    root, state, draw,
    setImage(url, width, height) {
      Object.assign(state, { width, height, view: [0, 0, width, height], lines: [], draft: null, selected: -1 });
      image.setAttribute('href', url); image.setAttribute('width', width); image.setAttribute('height', height); draw();
    },
    setTool(tool) { state.tool = tool; state.draft = null; if (tool !== 'select') state.selected = -1; onSelect(); draw(); },
    setShapes(shapes) { remember(); state.shapes = shapes; state.selected = -1; onChange(); onSelect(); draw(); },
    fit() { state.view = [0, 0, state.width, state.height]; draw(); },
    remove() {
      if (state.draft) { state.draft.points.pop(); if (!state.draft.points.length) state.draft = null; }
      else if (state.selected >= 0) { remember(); state.shapes.splice(state.selected, 1); state.selected = -1; onChange(); onSelect(); }
      draw();
    },
    undo() {
      const last = state.past.pop();
      if (last) { state.shapes = JSON.parse(last); state.selected = -1; onChange(); onSelect(); draw(); }
    },
    finish,
    cancel() { state.draft = null; state.selected = -1; onSelect(); draw(); }
  };
  return api;
}
