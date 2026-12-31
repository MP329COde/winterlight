// Dessin d'une façade en élévation (atelier Maison) : vignettes et surface de travail partagent ce tracé.
import { outlinePoints } from '../props-window.js';
import { FRAME_MATERIALS, shapeHeight } from '../window-catalog.js';
import { drawExtra, drawRoofShape } from './house-facade-extras.js';
import { EXTRA_FEATURES, ROOF_MOUNTED } from '../house/feature-catalog.js';
import { WALL_FINISHES, ROOF_FINISHES, facadeTop, faceWidth, fitOpening, roofRise, topAt } from '../house/plan.js';

const FALLBACK = { render: '#d6cfc0', plaster: '#d8d2c4', brick: '#9a5a48', stone: '#8a847a', ashlar: '#8b877f', drystone: '#7f7a70', slate: '#4a4c54', tile: '#8a4a34', thatch: '#6e675a' };

export function swatch(table, key, color) {
  const finish = table[key];
  return finish.dyed || color.toLowerCase() !== '#ffffff' ? color : FALLBACK[finish.pbr] ?? '#999999';
}

// Repère de la façade (mètres, x centré, y vers le haut) → pixels.
export function facadeView(block, face, width, height, zoom = 1, pan = [0, 0]) {
  const span = faceWidth(block, face) + 2.4, tall = block.height + Math.max(.8, roofRise(block)) + 1.2;
  const scale = Math.min(width / span, height / tall) * zoom;
  const ox = width / 2 + pan[0], oy = height - .45 * scale + pan[1];
  return {
    scale,
    x: m => ox + m * scale, y: m => oy - m * scale,
    mx: px => (px - ox) / scale, my: py => (oy - py) / scale
  };
}

function path(ctx, view, points, close = true) {
  ctx.beginPath();
  points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](view.x(x), view.y(y)));
  if (close) ctx.closePath();
}

// Traits d'architecte : la pointe désigne les gonds ; la flèche, le sens du coulissement.
function drawOpeningMarks(ctx, x, y, w, h, o) {
  ctx.setLineDash([4, 3]); ctx.strokeStyle = o.open > 0 ? '#ffffff' : 'rgba(40,30,20,.75)';
  const line = (...points) => { ctx.beginPath(); points.forEach(([px, py], i) => ctx[i ? 'lineTo' : 'moveTo'](x + px * w, y + py * h)); ctx.stroke(); };
  const swing = (from, to, hingeLeft) => line([hingeLeft ? to : from, 0], [hingeLeft ? from : to, .5], [hingeLeft ? to : from, 1]);
  if (o.opening === 'casement' || o.opening === 'turntilt') swing(0, 1, o.hinge === 'left');
  if (o.opening === 'double' || o.opening === 'folding') { swing(0, .5, true); swing(.5, 1, false); }
  if (o.opening === 'turntilt' || o.opening === 'hopper') line([0, 0], [.5, 1], [1, 0]);
  if (o.opening === 'awning') line([0, 1], [.5, 0], [1, 1]);
  if (o.opening === 'pivot') { line([.5, 0], [.5, 1]); line([.3, .4], [.7, .6]); }
  if (o.opening === 'sliding') line([.75, .5], [.25, .5], [.34, .43], [.25, .5], [.34, .57]);
  if (o.opening === 'sash') line([.5, .9], [.5, .55], [.43, .64], [.5, .55], [.57, .64]);
  if (o.opening === 'louver') for (let i = 1; i < 6; i++) line([0, i / 6], [1, i / 6]);
  ctx.setLineDash([]);
}

export function drawOpening(ctx, view, o) {
  const x = view.x(o.x - o.width / 2), y = view.y(o.y + o.height), w = o.width * view.scale, h = o.height * view.scale;
  ctx.save();
  ctx.lineWidth = Math.max(1.5, .06 * view.scale);
  if (o.kind === 'door' || o.kind === 'garage') {
    ctx.fillStyle = o.color; ctx.strokeStyle = o.frame;
    ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(0,0,0,.4)';
    if (o.kind === 'garage') for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.moveTo(x, y + h * i / 6); ctx.lineTo(x + w, y + h * i / 6); ctx.stroke(); }
    else {
      ctx.strokeRect(x + w * .18, y + h * .1, w * .64, h * .32); ctx.strokeRect(x + w * .18, y + h * .55, w * .64, h * .32);
      if (o.wreath) { ctx.strokeStyle = '#2f6b3f'; ctx.lineWidth = w * .09; ctx.beginPath(); ctx.arc(x + w / 2, y + h * .26, w * .18, 0, 7); ctx.stroke(); }
    }
    ctx.restore(); return;
  }
  if (o.shutters) {
    ctx.fillStyle = o.shutterColor;
    ctx.fillRect(x - w * .42, y, w * .38, h); ctx.fillRect(x + w * 1.04, y, w * .38, h);
  }
  const shape = o.kind === 'bay' ? 'classic' : o.shape;
  const high = shapeHeight(shape, o.width, o.height), base = o.y;
  const points = outlinePoints(shape, o.width, high).map(([px, py]) => [o.x + px, base + py]);
  path(ctx, view, points);
  const glass = { frosted: '#cfdbe6', mirror: '#9fb4cc', tinted: o.tintColor, stained: '#b8583f' }[o.glassType];
  ctx.fillStyle = glass ?? (o.lit === false ? '#1d2740' : '#f4b860');
  ctx.strokeStyle = FRAME_MATERIALS[o.material]?.colour ?? o.frame;
  ctx.fill(); ctx.stroke();
  const grid = o.division === 'grid' || o.kind === 'bay', none = o.division === 'none' || o.division === 'border';
  const cols = o.kind === 'bay' ? o.cols : grid ? o.gridCols : none ? 1 : shape === 'georgian' ? 3 : 2;
  const rows = o.kind === 'bay' ? o.rows : grid ? o.gridRows : none ? 1 : shape === 'georgian' ? 3 : shape === 'french' ? 1 : 2;
  ctx.save(); path(ctx, view, points); ctx.clip();
  ctx.lineWidth = 1;
  for (let i = 1; i < cols; i++) { ctx.beginPath(); ctx.moveTo(x + w * i / cols, y); ctx.lineTo(x + w * i / cols, y + h); ctx.stroke(); }
  for (let i = 1; i < rows; i++) { ctx.beginPath(); ctx.moveTo(x, y + h * i / rows); ctx.lineTo(x + w, y + h * i / rows); ctx.stroke(); }
  if (o.opening && o.opening !== 'fixed') drawOpeningMarks(ctx, x, y, w, h, o);
  ctx.restore();
  if (o.sill) { ctx.fillStyle = o.frame; ctx.fillRect(x - w * .08, y + h, w * 1.16, Math.max(2, .06 * view.scale)); }
  if (o.decor && o.decor !== 'none') { ctx.fillStyle = '#2f6b3f'; ctx.beginPath(); ctx.arc(x + w / 2, y + h * .2, Math.max(3, w * .14), 0, 7); ctx.fill(); }
  ctx.restore();
}

const BULBS = { warm: ['#ffd98a'], cold: ['#dff0ff'], candy: ['#ff5a5a', '#ffffff'], multicolor: ['#ff5a5a', '#ffd23a', '#5ad17a', '#5aa8ff'] };

export function drawGarland(ctx, view, points, colors = 'warm', sag = .15) {
  const palette = BULBS[colors] ?? BULBS.warm;
  let count = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i], length = Math.hypot(bx - ax, by - ay);
    const at = t => [ax + (bx - ax) * t, ay + (by - ay) * t - sag * 4 * t * (1 - t)];
    ctx.strokeStyle = '#2f6b3f'; ctx.lineWidth = Math.max(2, .08 * view.scale);
    path(ctx, view, Array.from({ length: 13 }, (_, k) => at(k / 12)), false); ctx.stroke();
    const n = Math.max(2, Math.round(length * 5));
    for (let k = 0; k <= n; k++, count++) {
      const [x, y] = at(k / n);
      ctx.fillStyle = palette[count % palette.length];
      ctx.beginPath(); ctx.arc(view.x(x), view.y(y), Math.max(1.5, .035 * view.scale), 0, 7); ctx.fill();
    }
  }
}

// Contour d'une façade : sol, coins et profil du haut.
export function facadeOutline(block, face) {
  const half = faceWidth(block, face) / 2;
  const top = facadeTop(block, face).filter(([x]) => Math.abs(x) < half - .001);
  return [[-half, 0], [half, 0], [half, topAt(block, face, half)], ...top.reverse(), [-half, topAt(block, face, -half)]];
}

export function drawFacade(ctx, plan, block, face, view, { wallAlpha = 1 } = {}) {
  const half = faceWidth(block, face) / 2, outline = facadeOutline(block, face);
  const o = block.roof.overhang, rise = roofRise(block);
  // Toit vu de face : au-dessus d'un pignon, deux rives ; sinon un bandeau jusqu'au faîte.
  const gable = block.roof.axis === 'x' ? face === 'left' || face === 'right' : face === 'front' || face === 'back';
  ctx.save();
  ctx.fillStyle = swatch(ROOF_FINISHES, block.roof.finish, block.roof.color);
  drawRoofShape(ctx, plan, block, face, view, ctx.fillStyle);
  if (!gable && ['gable', 'hip', 'gambrel', 'stepped'].includes(block.roof.type)) {
    const inset = block.roof.type === 'hip' ? Math.min(half, (block.roof.axis === 'x' ? block.depth : block.width) / 2) : 0;
    path(ctx, view, [[-half - o, block.height - .08], [half + o, block.height - .08], [half + o - inset, block.height + rise], [-half - o + inset, block.height + rise]]);
    ctx.fill();
  }
  ctx.globalAlpha = wallAlpha;
  path(ctx, view, outline);
  ctx.fillStyle = swatch(WALL_FINISHES, block.wall.finish, block.wall.color);
  ctx.fill();
  if (['planks', 'logs', 'siding', 'brick', 'drystone', 'ashlar', 'stone'].includes(block.wall.finish)) {
    ctx.save(); ctx.clip();
    ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 1;
    const step = block.wall.finish === 'brick' ? .1 : .18;
    for (let y = step; y < block.height + rise; y += step) { ctx.beginPath(); ctx.moveTo(view.x(-half), view.y(y)); ctx.lineTo(view.x(half), view.y(y)); ctx.stroke(); }
    ctx.restore();
  }
  if (plan.base.height > 0) {
    ctx.fillStyle = swatch(WALL_FINISHES, plan.base.finish, plan.base.color);
    ctx.fillRect(view.x(-half), view.y(plan.base.height), half * 2 * view.scale, plan.base.height * view.scale);
  }
  ctx.globalAlpha = 1;
  // Rives.
  ctx.strokeStyle = swatch(ROOF_FINISHES, block.roof.finish, block.roof.color); ctx.lineWidth = Math.max(4, .14 * view.scale); ctx.lineCap = 'round';
  const top = facadeTop(block, face);
  const plain = !['crenel', 'spire', 'dome', 'onion', 'mansard', 'pagoda'].includes(block.roof.type), reach = block.roof.type === 'stepped' ? 0 : o;
  path(ctx, view, [[top[0][0] - reach, top[0][1]], ...top.slice(1, -1), [top.at(-1)[0] + reach, top.at(-1)[1]]], false);
  if (plain) ctx.stroke();
  if (plain && plan.snow > .05) { ctx.strokeStyle = '#eef4fc'; ctx.lineWidth = Math.max(2, .08 * view.scale * plan.snow * 2); ctx.translate(0, -Math.max(3, .1 * view.scale)); ctx.stroke(); }
  ctx.restore();

  for (const opening of plan.openings) if (opening.block === block.id && opening.face === face) drawOpening(ctx, view, fitOpening(opening, block));
  for (const f of plan.features) {
    if (f.block !== block.id || f.face !== face || ROOF_MOUNTED.includes(f.kind)) continue;
    if (EXTRA_FEATURES[f.kind]) { drawExtra(ctx, view, plan, block, f); continue; }
    ctx.save(); ctx.fillStyle = plan.trim; ctx.strokeStyle = plan.trim;
    if (f.kind === 'porch') {
      ctx.fillRect(view.x(f.x - f.width / 2), view.y(f.y + .08), f.width * view.scale, .14 * view.scale);
      for (const s of [-1, 1]) ctx.fillRect(view.x(f.x + s * (f.width / 2 - .1)) - .05 * view.scale, view.y(f.y), .1 * view.scale, f.y * view.scale);
    } else if (f.kind === 'bow') {
      const x = view.x(f.x - f.width / 2), y = view.y(f.y + f.height), w = f.width * view.scale, h = f.height * view.scale, cut = Math.min(f.depth * .8, f.width / 2 - .2) * view.scale;
      ctx.fillStyle = '#f4b860'; ctx.fillRect(x, y, w, h);
      ctx.lineWidth = Math.max(1.5, .05 * view.scale);
      ctx.strokeRect(x, y, w, h);
      ctx.beginPath(); for (const at of [cut, w - cut, w / 2]) { ctx.moveTo(x + at, y); ctx.lineTo(x + at, y + h); } ctx.stroke();
      ctx.fillStyle = plan.trim; ctx.fillRect(x - 3, y - .12 * view.scale, w + 6, .12 * view.scale);
    } else if (f.kind === 'terrace') {
      ctx.fillRect(view.x(f.x - f.width / 2), view.y(f.height), f.width * view.scale, f.height * view.scale);
      ctx.fillRect(view.x(f.x - f.width / 2), view.y(f.height + .9), f.width * view.scale, .06 * view.scale);
      for (let x = -f.width / 2; x <= f.width / 2 + .01; x += .5) ctx.fillRect(view.x(f.x + x) - 1, view.y(f.height + .9), 2, .9 * view.scale);
    } else if (f.kind === 'balcony') {
      ctx.fillRect(view.x(f.x - f.width / 2), view.y(f.y + .08), f.width * view.scale, .14 * view.scale);
      ctx.fillRect(view.x(f.x - f.width / 2), view.y(f.y + .72), f.width * view.scale, .08 * view.scale);
      for (let x = -f.width / 2; x <= f.width / 2 + .01; x += .2) ctx.fillRect(view.x(f.x + x) - 1, view.y(f.y + .7), 2, .65 * view.scale);
    } else {
      const y = block.height + rise * .22;
      ctx.globalAlpha = .95;
      ctx.fillStyle = swatch(WALL_FINISHES, block.wall.finish, block.wall.color);
      path(ctx, view, [[f.x - f.width / 2, y], [f.x + f.width / 2, y], [f.x + f.width / 2, y + f.height], [f.x, y + f.height + f.width * .38], [f.x - f.width / 2, y + f.height]]);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f4b860'; ctx.fillRect(view.x(f.x - f.width * .3), view.y(y + f.height * .9), f.width * .6 * view.scale, f.height * .75 * view.scale);
    }
    ctx.restore();
  }
  const edge = facadeTop(block, face);
  const colors = plan.decor.colors;
  if (plan.decor.eaves && !gable) drawGarland(ctx, view, [[-half - o, block.height - .1], [half + o, block.height - .1]], colors);
  if (plan.decor.gables && gable) drawGarland(ctx, view, edge.map(([x, y]) => [x, y - .15]), colors, .05);
  if (plan.decor.frames) for (const raw of plan.openings) if (raw.block === block.id && raw.face === face && (raw.kind === 'window' || raw.kind === 'bay')) {
    const w = fitOpening(raw, block), h = w.width / 2 + .09, t = w.y + w.height + .09;
    drawGarland(ctx, view, [[w.x - h, w.y], [w.x - h, t], [w.x + h, t], [w.x + h, w.y]], colors, 0);
  }
  for (const g of plan.garlands) if (g.block === block.id && g.face === face) drawGarland(ctx, view, g.points, g.colors, g.sag);
}
