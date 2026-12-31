// Gestes du terrain dans la vue 3D : peindre au pinceau, tracer une zone, montrer le curseur et les zones au sol.
import * as THREE from 'three';
import { applyStroke, buildField, cloneField, heightAt, spacing, stamp } from '../ground.js';

const round = v => Math.round(v * 100) / 100;
// Bouton tenu sans bouger : le pinceau insiste au même endroit (délai avant, puis cadence, en ms).
const HOLD_DELAY = 350, HOLD_EVERY = 260, STROKE_POINTS = 600;
// Relief du terrain enregistré, rejoué une seule fois tant que les gestes ne changent pas.
let cache = { strokes: null, field: null };
const fieldOf = element => {
  if (cache.strokes !== element.params.strokes) cache = { strokes: element.params.strokes, field: buildField(element.params.strokes) };
  return cache.field;
};
export const groundElement = doc => doc.elements.find(item => item.type === 'ground');

// Le terrain de la vue (reconstruit avec la surcharge : toujours le redemander).
export function groundControl(ed) {
  const element = groundElement(ed.doc);
  let found = null;
  element && ed.viewport.overlay?.holder(element.id)?.traverse(node => { found ??= node.userData.ground; });
  return found;
}

// Point du sol sous le pointeur ; sans terrain, le plan à hauteur zéro.
export function groundPoint(ed, event) {
  const rect = ed.viewport.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1), ed.viewport.camera);
  const meshes = groundControl(ed)?.meshes;
  const hit = meshes && ray.intersectObjects(meshes, false)[0];
  const point = hit?.point ?? ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3());
  return point ? [round(point.x), round(point.z)] : null;
}

// Pinceau : glisser peint avec le bouton gauche, le bouton droit tourne la vue. `shape()` décrit le geste
// au départ, `done(stroke)` l'enregistre au relâchement, `hover(point)` suit le curseur (et le relief en
// cours). Renvoie la fonction qui rend la vue à la normale.
export function startBrush(ed, { ensure, shape, done, hover }) {
  const viewport = ed.viewport, canvas = viewport.canvas, orbit = viewport.orbit;
  const buttons = { ...orbit.mouseButtons }, touches = { ...orbit.touches };
  orbit.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
  orbit.touches = { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE };
  viewport.clickTool = () => {};
  canvas.style.cursor = 'crosshair';
  let stroke = null, field = null, frame = 0, hold = 0;
  const paint = () => { frame = 0; groundControl(ed)?.show(field); hover?.(stroke?.p.at(-1) ?? null); };
  const later = () => { frame ||= requestAnimationFrame(paint); };
  const rest = delay => {
    clearTimeout(hold);
    hold = setTimeout(() => {
      // Les bosses du « Cahoteux » s'empileraient en pics.
      if (!stroke || stroke.p.length >= STROKE_POINTS || stroke.op === 'rough') return;
      const last = stroke.p.at(-1);
      stroke.p.push(last); stamp(field, stroke, ...last); later();
      rest(HOLD_EVERY);
    }, delay);
  };
  const down = event => {
    if (event.button !== 0 || ed.frozen()) return;
    ensure?.();
    const point = groundPoint(ed, event), element = groundElement(ed.doc);
    if (!point || !element) return;
    canvas.setPointerCapture(event.pointerId);
    field = cloneField(fieldOf(element));
    stroke = { ...shape(event), p: [point] };
    if (stroke.op === 'flat') stroke.h = round(heightAt(field, ...point));
    stamp(field, stroke, ...point); later(); rest(HOLD_DELAY);
  };
  const move = event => {
    const point = groundPoint(ed, event);
    if (!stroke) { hover?.(point); return; }
    if (!point) return;
    // Points intermédiaires : un geste rapide ne laisse pas de trous.
    const step = spacing(stroke.r);
    let moved = false;
    for (let last = stroke.p.at(-1), d = Math.hypot(point[0] - last[0], point[1] - last[1]); d >= step && stroke.p.length < STROKE_POINTS; d -= step) {
      last = [round(last[0] + (point[0] - last[0]) * step / d), round(last[1] + (point[1] - last[1]) * step / d)];
      stroke.p.push(last); stamp(field, stroke, ...last); moved = true;
    }
    if (moved) { later(); rest(HOLD_DELAY); }
  };
  const up = () => {
    if (!stroke) return;
    const finished = stroke;
    stroke = null; clearTimeout(hold); cancelAnimationFrame(frame); frame = 0;
    done(finished);
  };
  const leave = () => { if (!stroke) hover?.(null); };
  const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, pointerleave: leave };
  for (const [type, run] of Object.entries(events)) canvas.addEventListener(type, run);
  return () => {
    up();
    for (const [type, run] of Object.entries(events)) canvas.removeEventListener(type, run);
    orbit.mouseButtons = buttons; orbit.touches = touches;
    viewport.clickTool = null; canvas.style.cursor = '';
  };
}

// Remet en place la vue après un changement du terrain et de ce qui a suivi.
function redraw(ed, id, moved) {
  const overlay = ed.viewport.overlay;
  // Le terrain en dernier : il s'applique sur les éléments déjà à leur place.
  overlay.batch(() => {
    for (const element of ed.doc.elements) if (moved.includes(element.id)) overlay.setElement(element);
    overlay.setElement(ed.doc.elements.find(element => element.id === id));
  });
  overlay.apply(ed.viewport.engine.settings);
  ed.viewport.engine.renderer.shadowMap.needsUpdate = true;
}

// Remplace les gestes du terrain : ce qui est posé dessus monte ou descend avec lui.
function setStrokes(ed, next) {
  const id = groundElement(ed.doc)?.id, moved = [];
  if (!id) return false;
  const ok = ed.mutate(doc => {
    const ground = doc.elements.find(item => item.id === id);
    const before = buildField(ground.params.strokes), strokes = next(ground.params.strokes);
    const kept = ground.params.strokes.length, appended = strokes.length >= kept && ground.params.strokes.every((stroke, i) => stroke === strokes[i]);
    const after = appended ? strokes.slice(kept).reduce(applyStroke, cloneField(before)) : buildField(strokes);
    ground.params.strokes = strokes;
    for (const element of doc.elements) {
      // Le mobilier d'une maison la suit déjà.
      if (element === ground || element.home) continue;
      const [x, y, z] = element.position, lift = heightAt(after, x, z) - heightAt(before, x, z);
      if (Math.abs(lift) < .005) continue;
      element.position = [x, round(y + lift), z];
      moved.push(element.id);
    }
  }, 'element');
  redraw(ed, id, moved);
  return ok;
}
export const commitStroke = (ed, stroke) => setStrokes(ed, strokes => [...strokes, stroke]);
export const commitStrokes = (ed, list) => setStrokes(ed, strokes => [...strokes, ...list]);
export const replaceStrokes = (ed, next) => setStrokes(ed, next);
export const clearGround = ed => setStrokes(ed, () => []);
// Relief tel qu'il serait après ces gestes, sans rien enregistrer.
export const trialField = (element, list) => list.reduce(applyStroke, cloneField(fieldOf(element)));

function label(text, color) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 512, height: 96 }), ctx = canvas.getContext('2d');
  ctx.font = '600 44px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const width = Math.min(500, ctx.measureText(text).width + 40);
  ctx.fillStyle = 'rgba(8, 22, 19, .85)'; ctx.beginPath(); ctx.roundRect(256 - width / 2, 12, width, 72, 36); ctx.fill();
  ctx.fillStyle = color; ctx.fillText(text, 256, 50, 480);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, sizeAttenuation: false, transparent: true }));
  sprite.scale.set(.2, .0375, 1); sprite.renderOrder = 12;
  return sprite;
}

// Groupe d'aides dessinées par-dessus la scène, avec la hauteur du sol à chaque point.
function helperLayer(ed, name) {
  const group = new THREE.Group(); group.name = name;
  const clear = () => {
    for (const child of [...group.children]) {
      child.material.map?.dispose(); child.material.dispose(); child.isSprite || child.geometry.dispose(); group.remove(child);
    }
  };
  const open = () => {
    clear();
    if (group.parent !== ed.viewport.helpers) ed.viewport.helpers.add(group);
    const control = groundControl(ed);
    return (x, z) => new THREE.Vector3(x, (control?.heightAt(x, z) ?? 0) + .06, z);
  };
  const add = (Type, points, material, order = 10) => {
    const object = new Type(new THREE.BufferGeometry().setFromPoints(points),
      new material.Type({ depthTest: false, transparent: true, ...material.options }));
    object.renderOrder = order; group.add(object);
  };
  const line = (points, color, opacity, Type = THREE.Line) => add(Type, points, { Type: THREE.LineBasicMaterial, options: { color, opacity } });
  return { group, clear, open, add, line };
}

// Curseur du pinceau : son bord, son cœur et un quadrillage posé sur le sol, qui rend le relief lisible.
export function createBrushCursor(ed) {
  const layer = helperLayer(ed, 'terrain-cursor');
  return {
    clear: layer.clear,
    draw([cx, cz], radius, color) {
      const at = layer.open();
      const circle = r => Array.from({ length: 49 }, (_, i) => at(cx + Math.cos(i / 48 * Math.PI * 2) * r, cz + Math.sin(i / 48 * Math.PI * 2) * r));
      // Une ligne ne fait qu'un pixel : le bord est triplé pour rester visible sur la neige.
      for (const scale of [.985, 1, 1.015]) layer.line(circle(radius * scale), color, 1);
      layer.line(circle(radius * .5), color, .65);
      // Lignes alignées sur le monde : elles restent en place quand le curseur glisse.
      const reach = radius * 1.6, step = Math.max(.35, radius / 3), grid = [];
      for (const along of [0, 1]) {
        const centre = along ? cz : cx;
        for (let v = Math.ceil((centre - reach) / step) * step; v <= centre + reach; v += step) {
          const half = Math.sqrt(Math.max(0, reach * reach - (v - centre) ** 2)), mid = along ? cx : cz;
          const count = Math.max(1, Math.ceil(half * 2 / .3));
          const point = k => { const w = mid - half + half * 2 * k / count; return along ? at(w, v) : at(v, w); };
          for (let k = 0, previous = point(0); k < count; k++) { const next = point(k + 1); grid.push(previous, next); previous = next; }
        }
      }
      if (grid.length) layer.line(grid, color, .45, THREE.LineSegments);
    }
  };
}

// Contours au ras du terrain, visibles à travers les reliefs. `shapes` : { points, color, name, active, open }.
export function createZoneLayer(ed) {
  const layer = helperLayer(ed, 'worksite-zones');
  return {
    clear: layer.clear,
    draw(shapes) {
      const at = layer.open();
      for (const { points, color, name, active, open } of shapes) {
        if (!points.length) continue;
        const path = [];
        points.forEach(([x, z], i) => {
          const next = points[i + 1] ?? (open ? null : points[0]);
          const steps = next ? Math.max(1, Math.ceil(Math.hypot(next[0] - x, next[1] - z) / .4)) : 1;
          for (let k = 0; k < steps; k++) path.push(next ? at(x + (next[0] - x) * k / steps, z + (next[1] - z) * k / steps) : at(x, z));
        });
        if (!open) path.push(path[0]);
        layer.line(path, color, active ? 1 : .6);
        layer.add(THREE.Points, points.map(p => at(...p)),
          { Type: THREE.PointsMaterial, options: { color, size: active || open ? 9 : 5, sizeAttenuation: false } }, 11);
        if (name) {
          const x = points.reduce((sum, p) => sum + p[0], 0) / points.length, z = points.reduce((sum, p) => sum + p[1], 0) / points.length;
          const sprite = label(name, color); sprite.position.copy(at(x, z)).y += .3; layer.group.add(sprite);
        }
      }
    }
  };
}
