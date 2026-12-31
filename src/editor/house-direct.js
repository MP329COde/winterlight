// Saisir directement dans la vue 3D de l'atelier : une ouverture ou un détail sur sa façade, un meuble
// sur son plancher. Les calculs de façade sont purs (testés sans écran).
import { faceWidth, fitOpening, round, topAt } from '../house/plan.js';
import { EXTRA_FEATURES, ROOF_MOUNTED, extraSpan } from '../house/feature-catalog.js';

// Point d'une façade dans le repère de la maison ; out : écart devant le mur.
export function facePoint(block, face, x, y, out = .2) {
  const w = block.width / 2 + out, d = block.depth / 2 + out;
  const [px, pz] = { front: [x, d], back: [-x, -d], right: [w, -x], left: [-w, x] }[face];
  return [block.x + px, y, block.z + pz];
}
export const alongFace = (block, face, px, pz) => ({ front: px - block.x, back: block.x - px, right: block.z - pz, left: pz - block.z })[face];

// Rectangle [x0, x1, y0, y1] d'une ouverture ou d'un détail posé sur une façade.
export function boxOf(plan, selection) {
  const item = selection && plan[selection.type]?.find(entry => entry.id === selection.id);
  if (!item || selection.type === 'garlands' || ROOF_MOUNTED.includes(item.kind) || item.kind === 'dormer') return null;
  const block = plan.blocks.find(b => b.id === item.block) ?? plan.blocks[0];
  if (selection.type === 'openings') { const o = fitOpening(item, block); return { block, face: o.face, item, x0: o.x - o.width / 2, x1: o.x + o.width / 2, y0: o.y, y1: o.y + o.height }; }
  if (EXTRA_FEATURES[item.kind]) { const [y0, y1] = extraSpan(item); return { block, face: item.face, item, x0: item.x - item.width / 2, x1: item.x + item.width / 2, y0, y1 }; }
  const y0 = item.kind === 'bow' ? item.y : item.kind === 'terrace' ? 0 : item.y - .1;
  const height = item.kind === 'bow' ? item.height : item.kind === 'terrace' ? item.height + .9 : .9;
  return { block, face: item.face, item, x0: item.x - item.width / 2, x1: item.x + item.width / 2, y0, y1: y0 + height };
}

export function corners(plan, selection) {
  const box = boxOf(plan, selection);
  return box ? [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]].map(([x, y]) => facePoint(box.block, box.face, x, y)) : null;
}

// Hauteur maximale d'une ouverture : sous une gouttière, l'avancée du toit cacherait ce qui monte plus haut.
export function ceilingAt(block, face) {
  const side = face === 'left' || face === 'right', { type, axis, overhang, pitch } = block.roof;
  const eaves = type !== 'flat' && (axis === 'x') !== side;
  return block.height - (eaves ? Math.max(0, Math.min(.24, overhang) * Math.tan(pitch * Math.PI / 180) - .06) : 0) - .06;
}

// Ouverture ou détail sous un point d'une façade (les ouvertures passent devant).
export function itemAt(plan, at) {
  for (const type of ['openings', 'features']) for (const item of [...plan[type]].reverse()) {
    if (item.block !== at.block || item.face !== at.face) continue;
    const box = boxOf(plan, { type, id: item.id });
    if (box && at.x >= box.x0 && at.x <= box.x1 && at.y >= box.y0 && at.y <= box.y1) return { type, id: item.id };
  }
  return null;
}

// Geste de glissement : ce que désigne le rayon au départ, puis son suivi. null : la vue tourne.
export function createDirect(app, preview, facadePoint) {
  return ray => {
    if (app.tool !== 'select') return null;
    if (app.look !== null) return grabFurniture(app, preview, ray);
    const at = facadePoint(app.plan, ray.origin, ray.direction);
    const found = at && itemAt(app.plan, at);
    if (!found) return null;
    const { block, face, item } = boxOf(app.plan, found), origin = structuredClone(item);
    // Plan de la façade : on continue à suivre le geste même hors du mur.
    const hit = next => {
      const [px, , pz] = facePoint(block, face, 0, 0, 0);
      const axis = face === 'front' || face === 'back' ? 'z' : 'x', plane = axis === 'z' ? pz : px;
      const t = (plane - next.origin[axis]) / next.direction[axis];
      return t > 0 ? { x: alongFace(block, face, next.origin.x + next.direction.x * t, next.origin.z + next.direction.z * t), y: next.origin.y + next.direction.y * t } : null;
    };
    const start = hit(ray);
    if (!start) return null;
    app.blockId = block.id; app.face = face;
    app.select(found);
    let moved = false;
    return {
      move(next) {
        const now = hit(next);
        if (!now) return;
        const dx = now.x - start.x, dy = now.y - start.y;
        if (!moved && Math.hypot(dx, dy) < .08) return;
        moved = true;
        app.change(plan => {
          const target = plan[found.type].find(entry => entry.id === found.id), half = faceWidth(block, face) / 2;
          target.x = round(Math.max(-half + target.width / 2, Math.min(half - target.width / 2, Math.round((origin.x + dx) * 20) / 20)));
          if (target.kind === 'window' || target.kind === 'bay' || target.kind === 'bow') {
            // Un pignon monte plus haut que les murs : on y laisse glisser jusqu'au faîte.
            const apex = topAt(block, face, target.x), top = apex > block.height + .05 ? apex - .1 : ceilingAt(block, face);
            target.y = round(Math.max(0, Math.min(top - target.height, Math.round((origin.y + dy) * 20) / 20)));
          }
        }, false);
      },
      end() { if (moved) app.change(() => {}, true); }
    };
  };
}

function grabFurniture(app, preview, ray) {
  const picked = preview.pickItem(ray);
  const item = picked && app.plan.interior.items.find(entry => entry.id === picked.id);
  if (!item) return null;
  const block = app.plan.blocks.find(b => b.id === item.block) ?? app.plan.blocks[0], { holder } = picked, level = holder.position.y;
  const hit = next => {
    const t = (level - next.origin.y) / next.direction.y;
    return t > 0 ? [next.origin.x + next.direction.x * t, next.origin.z + next.direction.z * t] : null;
  };
  const start = hit(ray);
  if (!start) return null;
  const offset = [holder.position.x - start[0], holder.position.z - start[1]];
  app.item = item.id; app.floor = item.floor; app.blockId = block.id; app.tab = 'interior'; app.refresh();
  let moved = false;
  return {
    move(next) {
      const now = hit(next);
      const current = preview.item(item.id);
      if (!now || !current) return;
      moved = true;
      current.position.x = Math.max(block.x - block.width / 2 + .3, Math.min(block.x + block.width / 2 - .3, now[0] + offset[0]));
      current.position.z = Math.max(block.z - block.depth / 2 + .3, Math.min(block.z + block.depth / 2 - .3, now[1] + offset[1]));
    },
    end() {
      const current = preview.item(item.id);
      if (moved && current) app.change(plan => { const target = plan.interior.items.find(entry => entry.id === item.id); target.x = current.position.x - block.x; target.z = current.position.z - block.z; });
    }
  };
}
