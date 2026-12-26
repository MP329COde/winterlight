// Portes (élément « door ») : intérieures et extérieures, entrouvrables, vitrées ou pleines. Origine au seuil.
import * as THREE from 'three';
import { material, mesh, srgb } from './props-kit.js';
import { bow, freshSnow, pine, satin, snowCap, V, wreathCurve } from './outdoor-kit.js';
import { paintView } from './props-window.js';
import { kit } from './props-build.js';
import { worldUv } from './pbr-assets.js';

export { DOORS } from './element-collections.js';

// Plan (ou demi-disque cintré) normalisé en uv 0..1 pour la texture d'intérieur.
const unitUv = (geometry, w, h) => { const p = geometry.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) + w / 2) / w; uv[i * 2 + 1] = p.getY(i) / h; } geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return geometry; };

export function buildDoor(spec, context) {
  const p = spec.params, k = kit(context), W = p.width, H = p.height, T = .05;
  const leafWood = p.painted ? k.paint(p.color) : k.wood(p.wood), frame = p.painted ? k.paint(p.frameColor) : k.wood(p.wood);
  const metal = k.brass(), iron = k.iron(), dark = material('#0d0f14', { roughness: 1 });
  // Pièce éclairée : la même vue que derrière les fenêtres, choisie d'après l'identifiant.
  const room = p.lit ? paintView('warm', 256, 512, .5, [...String(spec.id ?? '')].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 5) : null;
  const glass = p.lit ? new THREE.MeshStandardMaterial({ color: 0x0a0c10, roughness: .08, metalness: .4, emissive: 0xffffff, emissiveMap: room, emissiveIntensity: .8 }) : new THREE.MeshPhysicalMaterial({ color: srgb('#8fa3b5'), roughness: .06, metalness: .1, transparent: true, opacity: .34, clearcoat: 1 });
  const pair = p.item === 'double' || p.item === 'french', barn = p.item === 'barn', arched = p.item === 'arched', spring = H - W / 2;

  // Encadrement : montants, linteau (ou cintre) et seuil de pierre.
  if (!barn) {
    const side = arched ? spring : H;
    for (const s of [-1, 1]) k.box(frame, .1, side + (arched ? 0 : .1), .13, s * (W / 2 + .05), (side + (arched ? 0 : .1)) / 2, 0);
    if (arched) { const curve = new THREE.CatmullRomCurve3(Array.from({ length: 17 }, (_, i) => V(-Math.cos(i / 16 * Math.PI) * (W / 2 + .05), spring + Math.sin(i / 16 * Math.PI) * (W / 2 + .05), 0)));
      mesh(k.group, new THREE.TubeGeometry(curve, 48, .062, 8), frame.mat); }
    else { k.box(frame, W + .2, .1, .13, 0, H + .05, 0); k.box(frame, W + .28, .035, .17, 0, H + .118, .01); }
  } else { mesh(k.group, new THREE.BoxGeometry(W * 2.05, .045, .014), iron, W * .5, H + .1, .06); for (let i = 0; i < 5; i++) mesh(k.group, new THREE.CylinderGeometry(.014, .014, .02, 12).rotateX(Math.PI / 2), iron, W * (-.45 + i * .475), H + .1, .07); }
  mesh(k.group, new THREE.BoxGeometry(W + .24, .04, .26), material('#8b877f', { roughness: .95 }), 0, .02, .04);
  // Fond : pièce chaude ou nuit, vu quand la porte s'entrouvre.
  // Fond cintré : demi-disque au-dessus des pieds-droits quand la porte est en arc.
  const backShape = new THREE.Shape(); backShape.moveTo(-W / 2, 0); backShape.lineTo(W / 2, 0); backShape.lineTo(W / 2, spring);
  if (arched) backShape.absarc(0, spring, W / 2, 0, Math.PI, false); else backShape.lineTo(W / 2, H); if (!arched) { backShape.lineTo(-W / 2, H); }
  const backGeometry = unitUv(new THREE.ShapeGeometry(backShape, 24), W, arched ? spring + W / 2 : H);
  const back = mesh(k.group, backGeometry, p.lit ? material('#0a0c10', { emissive: 0xffffff, emissiveMap: room, emissiveIntensity: .7 }) : dark, 0, 0, -.075); back.castShadow = false;

  // Un battant : charnière en x = 0, s'étend vers +X (side = 1) ou −X (side = −1).
  const leaf = (hinge, side, w, y0, h, kind, handle = true) => {
    const g = new THREE.Group(); g.position.set(hinge, y0, 0); k.group.add(g);
    const cx = side * w / 2, box = (bw, bh, bd, x, y, z = 0, wood = leafWood) => k.box(wood, bw, bh, bd, cx + x, y, z, { bevel: Math.min(.008, bw / 4, bh / 4, bd / 4) }, g);
    const planks = (n = Math.max(3, Math.round(w / .16))) => { for (let i = 0; i < n; i++) { const x = -w / 2 + (i + .5) / n * w;
      if (!arched) { box(w / n - .003, h, T * .8, x, h / 2); continue; }
      // Planche découpée suivant l’arc : le bord haut suit le cercle de rayon w/2 centré sur la ligne de retombée.
      const sw = w / n - .003, base = spring - y0, shape = new THREE.Shape(); shape.moveTo(-sw / 2, 0); shape.lineTo(sw / 2, 0);
      for (let t = 0; t <= 8; t++) { const xr = sw / 2 - t / 8 * sw, xa = x + xr; shape.lineTo(xr, Math.max(.1, base + Math.sqrt(Math.max(0, (w / 2) ** 2 - xa * xa)) - .012)); }
      shape.closePath();
      const geometry = worldUv(new THREE.ExtrudeGeometry(shape, { depth: T * .8, bevelEnabled: false }).translate(0, 0, -T * .4), leafWood.name);
      mesh(g, geometry, leafWood.mat, cx + x, 0, 0); } };
    const border = (st = Math.min(.12, w * .17)) => { for (const s of [-1, 1]) box(st, h, T, s * (w / 2 - st / 2), h / 2); box(w - st * 2, st, T, 0, h - st / 2); box(w - st * 2, st * 1.5, T, 0, st * .75); return st; };
    const pane = (x, y, pw, ph) => { const m = mesh(g, new THREE.BoxGeometry(pw, ph, .01), glass, cx + x, y, 0); m.castShadow = false; };
    const raised = (cols, rows, y1, y2, st) => { const cw = (w - st * 2) / cols, rh = (y2 - y1) / rows;
      box(w - st * 2, y2 - y1, T * .45, 0, (y1 + y2) / 2);
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) box(cw - .07, rh - .07, T * .85, -w / 2 + st + (c + .5) * cw, y1 + (r + .5) * rh);
      for (let c = 1; c < cols; c++) box(.05, y2 - y1, T, -w / 2 + st + c * cw, (y1 + y2) / 2); for (let r = 1; r < rows; r++) box(w - st * 2, .05, T, 0, y1 + r * rh); };
    const grid = (cols, rows, y1, y2, st) => { pane(0, (y1 + y2) / 2, w - st * 2, y2 - y1); for (let c = 1; c < cols; c++) box(.022, y2 - y1, T * .7, -w / 2 + st + c * (w - st * 2) / cols, (y1 + y2) / 2); for (let r = 1; r < rows; r++) box(w - st * 2, .022, T * .7, 0, y1 + r * (y2 - y1) / rows); };
    if (kind === 'plank' || kind === 'zbrace' || kind === 'cross') {
      planks(); const lines = arched ? [.22, spring * .8] : [.2, h - .2]; for (const y of lines) box(w * .94, .11, .03, 0, y, T * .5);
      if (kind === 'zbrace') k.strut(leafWood, [cx - w * .42, lines[0] + .05, T * .5], [cx + w * .42, lines[1] - .05, T * .5], .1, .028, g);
      if (kind === 'cross') for (const s of [-1, 1]) k.strut(leafWood, [cx - s * w * .42, lines[0] + .05, T * .5 + s * .001], [cx + s * w * .42, lines[1] - .05, T * .5 + s * .001], .09, .026, g);
      if (!barn) for (const y of lines) { mesh(g, new THREE.BoxGeometry(w * .62, .035, .008), iron, side * w * .32, y, T * .5 + .02); mesh(g, new THREE.CircleGeometry(.035, 20), iron, side * w * .63, y, T * .5 + .025); }
    } else { const st = border();
      if (kind === 'panel4') raised(2, 2, st * 1.5, h - st, st); else if (kind === 'panel6') raised(2, 3, st * 1.5, h - st, st); else if (kind === 'shaker') raised(1, 1, st * 1.5, h - st, st);
      else if (kind === 'halfglass') { raised(2, 1, st * 1.5, h * .46, st); box(w - st * 2, st, T, 0, h * .46 + st / 2); grid(2, 2, h * .46 + st, h - st, st); }
      else if (kind === 'glazed') grid(w > .7 ? 3 : 2, 5, st * 1.5, h - st, st);
      else if (kind === 'oval') { raised(1, 1, st * 1.5, h - st, st); const disc = mesh(g, new THREE.CylinderGeometry(1, 1, T + .012, 48).rotateX(Math.PI / 2), glass, cx, h * .68, 0); disc.scale.set(w * .2, w * .28, 1); const rim = mesh(g, new THREE.TorusGeometry(1, .08, 12, 48), metal, cx, h * .68, T / 2); rim.scale.set(w * .2, w * .28, .3); } }
    if (handle) { const x = side * (w - .07), y = Math.min(h * .5, 1.02 - Math.min(y0, .4)); if (barn) k.rod({ mat: iron, name: 'timber' }, [cx - w * .38, h * .4, .06], [cx - w * .38, h * .55, .06], .012, {}, g);
      else { mesh(g, new THREE.CylinderGeometry(.026, .026, .01, 24).rotateX(Math.PI / 2), metal, x, y, T / 2 + .012); mesh(g, new THREE.SphereGeometry(.03, 24, 16), metal, x, y, T / 2 + .05); mesh(g, new THREE.BoxGeometry(.03, .09, .006), metal, x, y - .1, T / 2 + .01); } }
    return g;
  };
  const angle = THREE.MathUtils.degToRad(p.open), kind = { arched: 'plank', dutch: 'zbrace', barn: 'cross', double: 'panel4', french: 'glazed' }[p.item] ?? p.item;
  let main;
  if (pair) { main = leaf(-W / 2, 1, W / 2 - .003, .04, H - .045, kind); leaf(W / 2, -1, W / 2 - .003, .04, H - .045, kind).rotation.y = angle; main.rotation.y = -angle; }
  else if (p.item === 'dutch') { leaf(-W / 2, 1, W, .04, H * .48, 'cross'); main = leaf(-W / 2, 1, W, .04 + H * .485, H * .505, 'zbrace', false); main.rotation.y = -angle; }
  else if (barn) { main = leaf(-W / 2 + p.open / 90 * W * .9, 1, W, .05, H, kind); main.position.z = .09; for (const s of [.2, .8]) { mesh(main, new THREE.BoxGeometry(.035, .22, .01), iron, s * W, H + .02, .02); mesh(main, new THREE.CylinderGeometry(.05, .05, .018, 28).rotateX(Math.PI / 2), iron, s * W, H + .09, 0); } }
  else { main = leaf(-W / 2, 1, W, .04, H - .045, kind); main.rotation.y = -angle; }

  if (p.wreath) { const spots = pair ? [k.group.children.filter(c => c.isGroup)] : [[main]];
    for (const g of spots.flat()) { const lw = pair ? W / 4 : W / 2, s = g.position.x > 0 ? -1 : 1, y = p.item === 'dutch' ? H * .27 : H * .66, r = Math.min(.24, lw * .5);
      pine(g, wreathCurve(r, s * lw, y, T / 2 + .05), r * .32, { density: 8 }); for (let i = 0; i < 9; i++) mesh(g, new THREE.SphereGeometry(r * .08, 14, 10), material(i % 3 ? '#a3131d' : '#c9932e', { roughness: .2, metalness: .3 }), s * lw + Math.cos(i * .698) * r, y + Math.sin(i * .698) * r, T / 2 + .05 + r * .26);
      bow(g, satin('#a3131d'), r * .42, s * lw, y - r, T / 2 + .06 + r * .22); } }
  if (p.garland && !barn) { const x = W / 2 + .07, top = arched ? spring : H + .08, pts = arched ? Array.from({ length: 13 }, (_, i) => V(-Math.cos(i / 12 * Math.PI) * x, spring + Math.sin(i / 12 * Math.PI) * x, .1)) : [V(-x, top, .1), V(-x / 2, top + .02, .1), V(0, top + .03, .1), V(x / 2, top + .02, .1), V(x, top, .1)];
    k.garland(new THREE.CatmullRomCurve3([V(-x, .25, .1), V(-x, top * .6, .1), ...pts, V(x, top * .6, .1), V(x, .25, .1)], false, 'centripetal'), { radius: .085, colors: p.colors }); }
  if (p.snow && !barn && !arched) snowCap(k.group, freshSnow(context), W + .28, .17, .05, 0, H + .13, .01, 3);
  return k.done();
}
