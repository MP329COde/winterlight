// Surface de travail de l'atelier Maison : poser, glisser, redimensionner sur la façade ; coins et couleurs sur une photo.
import { t } from '../i18n.js';
import { FEATURE_KINDS, LIMITS, clamp, faceWidth, fitOpening, roofRise, round } from '../house/plan.js';
import { roofHeightAt } from '../house/build-kit.js';
import { drawFacade, facadeView } from './house-facade.js';
import { drawRoofFeature, planTop } from './house-facade-extras.js';
import { EXTRA_FEATURES, ROOF_MOUNTED, extraSpan } from '../house/feature-catalog.js';
import { colorAt } from './house-reference.js';

const SNAP = .08;
const CORNERS = ['bas gauche', 'bas droit', 'haut droit', 'haut gauche'];

// Position d'une cheminée vue depuis une façade : abscisse et base.
function chimneySpot(block, f, face) {
  const x = f.x * block.width / 2, z = f.z * block.depth / 2;
  const along = { front: x, back: -x, right: -z, left: z }[face];
  const base = roofHeightAt(block, x, z);
  return { x0: along - f.width / 2, x1: along + f.width / 2, y0: base, y1: base + f.height, along };
}

function featureBox(app, block, f) {
  if (f.block !== block.id) return null;
  if (ROOF_MOUNTED.includes(f.kind)) return chimneySpot(block, f, app.face);
  if (f.face !== app.face) return null;
  const x0 = f.x - f.width / 2, x1 = f.x + f.width / 2;
  if (EXTRA_FEATURES[f.kind]) { const [y0, y1] = extraSpan(f); return { x0, x1, y0, y1 }; }
  if (f.kind === 'porch') return { x0, x1, y0: f.y - .12, y1: f.y + .2 };
  if (f.kind === 'balcony') return { x0, x1, y0: f.y - .05, y1: f.y + .75 };
  if (f.kind === 'bow') return { x0, x1, y0: f.y, y1: f.y + f.height };
  if (f.kind === 'terrace') return { x0, x1, y0: 0, y1: f.height + .9 };
  const y = block.height + roofRise(block) * .22;
  return { x0, x1, y0: y, y1: y + f.height + f.width * .38 };
}

export function createStage(app, canvas) {
  const ctx = canvas.getContext('2d');
  let view = null, drag = null, guides = [], draft = null, hover = null;
  let photo = null; // { mode: 'corners' | 'pick', photo, points, target, fit }

  const boxOf = o => ({ x0: o.x - o.width / 2, x1: o.x + o.width / 2, y0: o.y, y1: o.y + o.height });
  const here = item => item.block === app.blockId && item.face === app.face;
  const openings = () => app.plan.openings.filter(here).map(o => fitOpening(o, app.block()));

  function size() {
    const ratio = Math.min(2, devicePixelRatio), w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return null;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    return [w, h];
  }

  function frame(box, colour = '#ffd36a', handle = true) {
    ctx.save();
    ctx.strokeStyle = colour; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
    ctx.strokeRect(view.x(box.x0) - 3, view.y(box.y1) - 3, (box.x1 - box.x0) * view.scale + 6, (box.y1 - box.y0) * view.scale + 6);
    if (handle) { ctx.setLineDash([]); ctx.fillStyle = colour; ctx.fillRect(view.x(box.x1) - 5, view.y(box.y0) - 5, 11, 11); }
    ctx.restore();
  }

  function drawPhoto(w, h) {
    const source = photo.photo.canvas, scale = Math.min((w - 24) / source.width, (h - 44) / source.height);
    photo.fit = { scale, x: (w - source.width * scale) / 2, y: 32 };
    ctx.drawImage(source, photo.fit.x, photo.fit.y, source.width * scale, source.height * scale);
    ctx.fillStyle = '#fff'; ctx.font = '14px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(photo.mode === 'corners' ? `${t('Cliquez le coin du mur')} : ${t(CORNERS[photo.points.length])} (${t('Échap pour sortir')})` : t('Cliquez la couleur à relever (Échap pour sortir)'), w / 2, 20);
    ctx.fillStyle = ctx.strokeStyle = '#ffd36a'; ctx.lineWidth = 2;
    ctx.beginPath();
    photo.points.forEach(([x, y], i) => {
      const px = photo.fit.x + x * scale, py = photo.fit.y + y * scale;
      ctx[i ? 'lineTo' : 'moveTo'](px, py);
      ctx.fillRect(px - 4, py - 4, 8, 8);
    });
    ctx.stroke();
  }

  function draw() {
    const dims = size();
    if (!dims) return;
    const [w, h] = dims;
    ctx.fillStyle = '#16233d'; ctx.fillRect(0, 0, w, h);
    if (photo) return drawPhoto(w, h);
    const block = app.block(), under = app.underlay(), half = faceWidth(block, app.face) / 2;
    // La vue ne bouge pas pendant un geste.
    // Une flèche ou une tour plus haute que le toit du volume doit tenir dans la vue.
    const tall = block.height + Math.max(.8, roofRise(block)) + 1.2;
    view = drag?.view ?? facadeView(block, app.face, w, h, Math.min(1, tall / (planTop({ blocks: [block], features: app.plan.features.filter(f => f.block === block.id) }) + .8)));
    ctx.fillStyle = '#cfdaee'; ctx.fillRect(0, view.y(0), w, h);
    ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.lineWidth = 1;
    for (let m = Math.floor(view.mx(0) * 2) / 2; m < view.mx(w); m += .5) { ctx.beginPath(); ctx.moveTo(view.x(m), 0); ctx.lineTo(view.x(m), view.y(0)); ctx.stroke(); }
    for (let m = .5; view.y(m) > 0; m += .5) { ctx.beginPath(); ctx.moveTo(0, view.y(m)); ctx.lineTo(w, view.y(m)); ctx.stroke(); }
    if (under) {
      const { canvas: image, bounds } = under;
      const x = view.x(-half + bounds.u0 * half * 2), y = view.y(bounds.v1 * block.height);
      ctx.drawImage(image, x, y, (bounds.u1 - bounds.u0) * half * 2 * view.scale, (bounds.v1 - bounds.v0) * block.height * view.scale);
    }
    ctx.save();
    if (under) ctx.globalAlpha = 1 - app.underlayAlpha * .75;
    drawFacade(ctx, app.plan, block, app.face, view);
    ctx.restore();

    for (const f of app.plan.features) if (ROOF_MOUNTED.includes(f.kind) && f.block === block.id) {
      const box = chimneySpot(block, f, app.face);
      if (f.kind !== 'chimney') { drawRoofFeature(ctx, view, app.plan, f, box); continue; }
      ctx.fillStyle = '#8a4a3a'; ctx.fillRect(view.x(box.x0), view.y(box.y1), f.width * view.scale, (box.y1 - box.y0) * view.scale);
      ctx.fillStyle = '#eef4fc'; ctx.fillRect(view.x(box.x0) - 2, view.y(box.y1) - 4, f.width * view.scale + 4, 5);
    }

    // Cotes et niveaux.
    ctx.fillStyle = '#fff'; ctx.font = '12px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(`${(half * 2).toFixed(2)} m`, view.x(0), view.y(0) + 15);
    ctx.textAlign = 'left';
    ctx.fillText(`${block.height.toFixed(2)} m`, view.x(half) + 14, view.y(block.height / 2));
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.setLineDash([3, 5]);
    for (let floor = 1; floor < block.floors; floor++) { const y = view.y(block.height * floor / block.floors); ctx.beginPath(); ctx.moveTo(view.x(-half), y); ctx.lineTo(view.x(half), y); ctx.stroke(); }
    ctx.setLineDash([]);

    ctx.strokeStyle = '#6ee7ff';
    for (const guide of guides) {
      ctx.beginPath();
      if (guide.x !== undefined) { ctx.moveTo(view.x(guide.x), 0); ctx.lineTo(view.x(guide.x), h); }
      else { ctx.moveTo(0, view.y(guide.y)); ctx.lineTo(w, view.y(guide.y)); }
      ctx.stroke();
    }

    const item = app.selected();
    if (item) {
      if (app.selection.type === 'openings' && here(item)) frame(boxOf(fitOpening(item, block)));
      if (app.selection.type === 'features') { const box = featureBox(app, block, item); if (box) frame(box, '#ffd36a', false); }
      if (app.selection.type === 'garlands' && here(item)) for (const [x, y] of item.points) { ctx.fillStyle = '#ffd36a'; ctx.fillRect(view.x(x) - 5, view.y(y) - 5, 10, 10); }
    }
    if (draft) {
      ctx.strokeStyle = '#ffd36a'; ctx.lineWidth = 2; ctx.beginPath();
      [...draft, ...(hover ? [hover] : [])].forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](view.x(x), view.y(y)));
      ctx.stroke();
    }
  }

  const point = event => {
    const box = canvas.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };

  function hit(mx, my) {
    const block = app.block(), pixel = 8 / view.scale, selected = app.selected();
    if (selected && app.selection.type === 'openings' && here(selected)) {
      const box = boxOf(fitOpening(selected, block));
      if (Math.abs(mx - box.x1) < pixel && Math.abs(my - box.y0) < pixel) return { type: 'openings', item: selected, resize: true };
    }
    for (const g of [...app.plan.garlands].reverse()) if (here(g)) {
      const index = g.points.findIndex(([x, y]) => Math.hypot(x - mx, y - my) < pixel);
      if (index >= 0) return { type: 'garlands', item: g, index };
      for (let i = 1; i < g.points.length; i++) {
        const [ax, ay] = g.points[i - 1], [bx, by] = g.points[i], length = (bx - ax) ** 2 + (by - ay) ** 2 || 1;
        const k = Math.max(0, Math.min(1, ((mx - ax) * (bx - ax) + (my - ay) * (by - ay)) / length));
        if (Math.hypot(ax + (bx - ax) * k - mx, ay + (by - ay) * k - my) < pixel + g.sag * 4 * k * (1 - k)) return { type: 'garlands', item: g };
      }
    }
    const inside = box => box && mx >= box.x0 && mx <= box.x1 && my >= box.y0 && my <= box.y1;
    for (const o of openings().reverse()) if (inside(boxOf(o))) return { type: 'openings', item: o };
    for (const f of [...app.plan.features].reverse()) if (inside(featureBox(app, block, f))) return { type: 'features', item: f };
    return null;
  }

  // Aimantation aux axes et aux bords des autres ouvertures, sinon à 5 cm.
  function snap(value, targets, free, axis) {
    if (free) return round(value);
    const found = targets.find(target => Math.abs(target - value) < SNAP);
    if (found !== undefined) { guides.push({ [axis]: found }); return found; }
    return round(Math.round(value * 20) / 20);
  }

  function place(tool, mx, my) {
    const block = app.block(), level = block.height / block.floors, floor = Math.max(0, Math.min(block.floors - 1, Math.floor(my / level)));
    if (FEATURE_KINDS.includes(tool)) return app.addFeature(tool, mx);
    const { label, ...model } = tool === 'window' ? app.windowModel() : tool === 'bay' ? app.bayModel() : {};
    const height = Math.min(model.height ?? { window: 1, door: 2.1, garage: 2 }[tool], tool === 'window' ? block.height : level - .15);
    const others = openings().filter(o => o.kind === tool);
    const level0 = others.find(o => my >= o.y - .4 && my <= o.y + o.height + .4);
    guides = [];
    const y = tool === 'door' || tool === 'garage' ? 0 : level0 ? level0.y : tool === 'bay' ? round(floor * level + Math.min(model.y, Math.max(0, level - height - .1))) : round(floor * level + Math.max(.3, (level - height) * .55));
    app.addOpening({ ...model, kind: tool, x: snap(mx, [0, ...openings().map(o => o.x)], false, 'x'), y, height, ...(tool === 'window' ? {} : { width: tool === 'bay' ? Math.min(model.width, faceWidth(block, app.face) - .2) : { door: 1, garage: 2.4 }[tool] }) });
    guides = [];
  }

  canvas.addEventListener('pointerdown', event => {
    const [px, py] = point(event);
    canvas.focus();
    if (photo) {
      const x = (px - photo.fit.x) / photo.fit.scale, y = (py - photo.fit.y) / photo.fit.scale;
      if (x < 0 || y < 0 || x > photo.photo.canvas.width || y > photo.photo.canvas.height) return;
      if (photo.mode === 'pick') { const { target, photo: source } = photo; photo = null; app.picked(target, colorAt(source.canvas, x, y)); return; }
      photo.points.push([x, y]);
      if (photo.points.length === 4) { const { points, photo: source } = photo; photo = null; app.cornersDone(source, points); }
      return draw();
    }
    const mx = view.mx(px), my = view.my(py);
    if (app.tool === 'garland') {
      draft ??= [];
      draft.push([round(mx), round(Math.max(0, my))]);
      return draw();
    }
    if (app.tool !== 'select') {
      place(app.tool, mx, Math.max(0, my));
      if (!event.shiftKey) app.setTool('select');
      return;
    }
    const found = hit(mx, my);
    app.select(found ? { type: found.type, id: found.item.id } : null);
    if (!found) return;
    canvas.setPointerCapture(event.pointerId);
    drag = { ...found, start: [mx, my], origin: structuredClone(found.item), view, moved: false };
  });

  canvas.addEventListener('pointermove', event => {
    if (photo || !view) return;
    const [px, py] = point(event), mx = view.mx(px), my = view.my(py);
    if (draft) { hover = [mx, my]; return draw(); }
    if (!drag) {
      const found = app.tool === 'select' ? hit(mx, my) : null;
      canvas.style.cursor = app.tool !== 'select' ? 'crosshair' : found?.resize ? 'nwse-resize' : found ? 'move' : 'default';
      return;
    }
    const dx = mx - drag.start[0], dy = my - drag.start[1];
    if (!drag.moved && Math.hypot(dx, dy) * view.scale < 4) return;
    drag.moved = true; guides = [];
    const { origin, type } = drag, free = event.altKey, block = app.block();
    app.change(plan => {
      const item = plan[type].find(entry => entry.id === origin.id);
      if (type === 'openings') {
        const others = openings().filter(o => o.id !== origin.id);
        if (drag.resize) {
          item.width = clamp(snap(origin.width + dx * 2, others.map(o => o.width), free, 'x'), .3, LIMITS.width, origin.width);
          const bottom = snap(origin.y + dy, others.map(o => o.y), free, 'y');
          if (item.kind === 'door' || item.kind === 'garage') item.height = clamp(origin.height - dy, .3, 4, origin.height);
          else { item.y = Math.max(0, bottom); item.height = clamp(round(origin.y + origin.height - item.y), .3, 12, origin.height); }
          guides = guides.filter(g => g.y !== undefined);
        } else {
          item.x = snap(origin.x + dx, [0, ...others.map(o => o.x)], free, 'x');
          if (item.kind === 'window' || item.kind === 'bay') item.y = Math.max(0, snap(origin.y + dy, others.map(o => o.y), free, 'y'));
          Object.assign(item, (({ x, y }) => ({ x, y }))(fitOpening(item, block)));
        }
      } else if (type === 'garlands') {
        item.points = origin.points.map(([x, y], i) => drag.index === undefined || drag.index === i ? [round(x + dx), round(Math.max(0, y + dy))] : [x, y]);
      } else if (ROOF_MOUNTED.includes(item.kind)) {
        const side = app.face === 'front' || app.face === 'back' ? 'x' : 'z';
        const sign = app.face === 'back' || app.face === 'right' ? -1 : 1;
        item[side] = clamp(origin[side] + sign * dx / ((side === 'x' ? block.width : block.depth) / 2), -.9, .9, 0);
      } else {
        item.x = snap(origin.x + dx, [0], free, 'x');
        if (!['dormer', 'terrace', 'tower', 'columns', 'steps'].includes(item.kind)) item.y = Math.max(item.kind === 'bow' || EXTRA_FEATURES[item.kind] ? 0 : .5, snap(origin.y + dy, [], free, 'y'));
      }
    }, false);
  });

  // pointerdown ne compte pas les clics (detail vaut 0) : le double-clic a son propre événement.
  canvas.addEventListener('dblclick', () => { if (draft) finishGarland(); });

  const release = () => {
    if (!drag) return;
    const moved = drag.moved;
    drag = null; guides = [];
    if (moved) app.change(() => {}, true); else draw();
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  function finishGarland() {
    const points = draft?.filter((p, i, all) => !i || Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > .05);
    draft = hover = null;
    if (points?.length > 1) app.addGarland(points);
    app.setTool('select');
  }

  const resize = new ResizeObserver(draw);
  resize.observe(canvas);

  return {
    draw,
    place,
    found: hit,
    finishGarland,
    cancel() {
      if (!photo && !draft) return false;
      photo = null; draft = hover = null; draw();
      return true;
    },
    corners(source) { photo = { mode: 'corners', photo: source, points: [] }; draw(); },
    pick(source, target) { photo = { mode: 'pick', photo: source, points: [], target }; draw(); },
    get drafting() { return !!draft; },
    dispose() { resize.disconnect(); }
  };
}
