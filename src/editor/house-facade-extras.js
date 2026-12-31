// Vue en élévation des toits particuliers et des détails d'architecture (atelier Maison).
import { CURVES, CURVED_ROOFS, curveRadius } from '../house/roofs.js';
import { EXTRA_FEATURES } from '../house/feature-catalog.js';
import { faceWidth, roofRise } from '../house/plan.js';

function poly(ctx, view, points) {
  ctx.beginPath();
  points.forEach(([x, y], i) => ctx[i ? 'lineTo' : 'moveTo'](view.x(x), view.y(y)));
  ctx.closePath(); ctx.fill();
}
const rect = (ctx, view, x, y, w, h) => ctx.fillRect(view.x(x - w / 2), view.y(y + h), w * view.scale, h * view.scale);
const disc = (ctx, view, x, y, r, a = 0, b = Math.PI * 2) => { ctx.beginPath(); ctx.moveTo(view.x(x), view.y(y)); ctx.arc(view.x(x), view.y(y), r * view.scale, a, b); ctx.fill(); };

// Contour du toit au-dessus d'une façade, pour les formes que les rives ne suffisent pas à dessiner.
export function drawRoofShape(ctx, plan, block, face, view, colour) {
  const { type, overhang: o } = block.roof, half = faceWidth(block, face) / 2, h = block.height, rise = roofRise(block);
  const gable = block.roof.axis === 'x' ? face === 'left' || face === 'right' : face === 'front' || face === 'back';
  ctx.fillStyle = colour;
  if (CURVED_ROOFS.includes(type)) {
    const r = Math.min(half, curveRadius(block));
    const line = CURVES[type].map(([x, y]) => [x * r, h + .14 + y * rise]);
    poly(ctx, view, [...line, ...[...line].reverse().map(([x, y]) => [-x, y])]);
    rect(ctx, view, 0, h - .04, half * 2 + .14, .2);
    ctx.fillStyle = '#c9a24a'; disc(ctx, view, 0, h + .14 + rise * CURVES[type].at(-1)[1], .14);
  } else if (type === 'mansard') {
    poly(ctx, view, [[-half - o * .6, h - .05], [half + o * .6, h - .05], [half * .86, h + rise * .74], [gable ? 0 : half * .5, h + rise], [gable ? 0 : -half * .5, h + rise], [-half * .86, h + rise * .74]]);
  } else if (type === 'pagoda') {
    const side = [[half + o + .25, h + .2], [half * .86, h], [half * .28, h + rise * .42], [gable ? 0 : half * .18, h + rise]];
    poly(ctx, view, [...side, ...[...side].reverse().map(([x, y]) => [-x, y])]);
  } else if (type === 'crenel') {
    const count = Math.max(2, Math.round(half * 2 / .9)), step = half * 2 / count;
    rect(ctx, view, 0, h - .05, half * 2 + .2, .4);
    for (let i = 0; i < count; i++) rect(ctx, view, -half + (i + .5) * step, h + .3, step * .56, .45);
  }
}

export function drawExtra(ctx, view, plan, block, f) {
  const u = view.scale, w = f.width, h = f.height, x = f.x, y = f.y;
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = plan.trim; ctx.lineWidth = Math.max(1.5, .07 * u);
  const stone = '#cfc6b4', glow = '#f4b860';
  if (f.kind === 'tower') {
    ctx.fillStyle = '#c8bca4'; rect(ctx, view, x, 0, w, h);
    ctx.fillStyle = '#4a4c54'; poly(ctx, view, [[x - w * .66, h], [x + w * .66, h], [x, h + w * .95]]);
    ctx.fillStyle = glow;
    const levels = Math.max(1, Math.round(h / 2.6));
    for (let i = 0; i < levels; i++) rect(ctx, view, x, (i + .28) * h / levels, Math.min(.55, w * .35), Math.min(1.1, h / levels * .45));
  } else if (f.kind === 'columns') {
    ctx.fillStyle = stone;
    const count = Math.max(3, Math.round(w / 1.6) + 1);
    for (let i = 0; i < count; i++) rect(ctx, view, x - w / 2 + .3 + i * (w - .6) / (count - 1), 0, .3, h);
    rect(ctx, view, x, h, w + .1, .25);
    poly(ctx, view, [[x - w / 2, h + .25], [x + w / 2, h + .25], [x, h + .25 + w * .14]]);
  } else if (f.kind === 'steps') {
    ctx.fillStyle = stone;
    const count = Math.max(1, Math.round(h / .17));
    for (let i = 0; i < count; i++) rect(ctx, view, x, i * h / count, w + (count - 1 - i) * .24, h / count - .02);
  } else if (f.kind === 'clock' || f.kind === 'rose') {
    const r = w / 2, c = y + r;
    ctx.fillStyle = stone; disc(ctx, view, x, c, r * 1.1);
    if (f.kind === 'clock') {
      ctx.fillStyle = '#fff1cf'; disc(ctx, view, x, c, r * .9);
      ctx.strokeStyle = '#23272c'; ctx.beginPath(); ctx.moveTo(view.x(x - r * .42), view.y(c + r * .25)); ctx.lineTo(view.x(x), view.y(c)); ctx.lineTo(view.x(x + r * .6), view.y(c + r * .35)); ctx.stroke();
    } else ['#d9483b', '#2f6fd0', '#f0b23c', '#3a9a5e'].forEach((colour, i) => { ctx.fillStyle = colour; disc(ctx, view, x, c, r * .9, i * Math.PI / 2, (i + 1) * Math.PI / 2); });
  } else if (f.kind === 'awning') {
    const count = Math.max(3, Math.round(w / .3) | 1), stripe = w / count;
    for (let i = 0; i < count; i++) { ctx.fillStyle = i % 2 ? '#f4efe2' : f.color; rect(ctx, view, x - w / 2 + (i + .5) * stripe, y - h - .1, stripe, h + .1); }
  } else if (f.kind === 'sign') {
    ctx.fillStyle = f.color; rect(ctx, view, x, y, w, h);
    ctx.fillStyle = '#f5ecd6'; ctx.font = `600 ${Math.max(6, Math.min(h * u * .62, w * u / Math.max(4, f.text.length) * 1.5))}px system-ui`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(f.text, view.x(x), view.y(y + h / 2), w * u * .94);
  } else if (f.kind === 'lantern') {
    rect(ctx, view, x, y + h, .03, h * .3); ctx.fillStyle = glow; rect(ctx, view, x, y, w, h * .8);
  } else if (f.kind === 'flowerbox') {
    ctx.fillStyle = f.color; rect(ctx, view, x, y, w, h);
    ctx.fillStyle = '#2d6038';
    for (let i = 0; i < w * 6; i++) disc(ctx, view, x - w / 2 + (i + .5) / 6, y + h + .08, .11);
  } else if (f.kind === 'mill') {
    const r = w / 2;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4, turn = (px, py) => [x + px * Math.cos(a) - py * Math.sin(a), y + px * Math.sin(a) + py * Math.cos(a)];
      ctx.fillStyle = f.color; poly(ctx, view, [turn(0, r * .24), turn(r * .26, r * .24), turn(r * .26, r * .96), turn(0, r * .96)]);
      ctx.fillStyle = plan.trim; poly(ctx, view, [turn(-r * .022, 0), turn(r * .022, 0), turn(r * .022, r), turn(-r * .022, r)]);
    }
    ctx.fillStyle = '#23272c'; disc(ctx, view, x, y, r * .08);
  }
  ctx.restore();
}

// Détails posés sur le toit, vus de face : x0..x1 et base donnés par l'appelant.
export function drawRoofFeature(ctx, view, plan, f, { along, y0 }) {
  const w = f.width, h = f.height, gold = '#c9a24a';
  ctx.save();
  if (f.kind === 'belfry') {
    ctx.fillStyle = plan.trim; rect(ctx, view, along, y0, w, h * .4); rect(ctx, view, along, y0 + h - .1, w * 1.2, .12);
    for (const s of [-1, 1]) rect(ctx, view, along + s * w * .41, y0 + h * .4, w * .12, h * .6);
    ctx.fillStyle = gold; disc(ctx, view, along, y0 + h * .68, w * .26);
    ctx.fillStyle = '#4a4c54'; poly(ctx, view, [[along - w * .66, y0 + h], [along + w * .66, y0 + h], [along, y0 + h + w * 1.25]]);
    ctx.fillStyle = gold; rect(ctx, view, along, y0 + h + w * 1.2, w * .07, w * .5); rect(ctx, view, along, y0 + h + w * 1.5, w * .3, w * .06);
  } else if (f.kind === 'cross') {
    ctx.fillStyle = gold; rect(ctx, view, along, y0, w * .14, h); rect(ctx, view, along, y0 + h * .62, w * .75, w * .14);
  } else {
    ctx.fillStyle = '#23272c'; rect(ctx, view, along, y0, .04, h); ctx.fillStyle = gold; rect(ctx, view, along, y0 + h * .83, w, .04);
    disc(ctx, view, along, y0 + h, w * .18);
  }
  ctx.restore();
}

// Encombrement de tout le bâtiment au-dessus du sol, pour les vignettes et les cadrages.
export function planTop(plan) {
  return Math.max(...plan.blocks.map(b => b.height + Math.max(.6, roofRise(b)) + .6), ...plan.features.map(f => {
    const spec = EXTRA_FEATURES[f.kind];
    if (!spec) return 0;
    const block = plan.blocks.find(b => b.id === f.block) ?? plan.blocks[0];
    if (spec.place === 'roof') return block.height + roofRise(block) + f.height + (f.kind === 'belfry' ? f.width * 1.6 : 0);
    if (f.kind === 'tower') return f.height + f.width * 1.2;
    return f.kind === 'mill' ? f.y + f.width / 2 : 0;
  }));
}
