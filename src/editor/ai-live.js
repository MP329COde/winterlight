// Exécute dans la page les demandes de l'IA : modifications visibles et annulables, capture du rendu.
import * as THREE from 'three';
import { applyOperation } from '../ai/scene-ops.js';
import { api } from './api.js';
import { renderLibrary } from './panels.js';
import { recipePicture } from './model-picture.js';

// En arrière-plan, le navigateur bride les minuteries (1 s, puis 1 min) : la pose de dizaines d'objets
// dépasserait le délai de réponse. On attend alors en rendant la main par messages, non bridés.
const yieldTask = () => new Promise(resolve => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); resolve(); }; port2.postMessage(0); });
async function sleep(ms) {
  if (!document.hidden) return new Promise(resolve => setTimeout(resolve, ms));
  for (const end = performance.now() + ms; performance.now() < end;) await yieldTask();
}

// Réduit une image (URL de données ou blob) à « max » pixels de côté, en JPEG.
export async function shrinkImage(source, max, quality = .85) {
  const bitmap = await createImageBitmap(source instanceof Blob ? source : await (await fetch(source)).blob());
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { mime: 'image/jpeg', data: canvas.toDataURL('image/jpeg', quality).split(',')[1] };
}

// Au-delà, les éléments ne sont plus posés un par un.
const WAVE = 8;
// Format d'un fond d'écran courant.
const SCREEN_ASPECT = 16 / 9;
const still = () => document.hidden || document.documentElement.dataset.motion === 'none' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = t => 1 - (1 - t) ** 3;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// Fait glisser un élément d'un état à l'autre : seules position, rotation et échelle sont interpolées,
// la vue ne reconstruit rien. L'état final est toujours appliqué.
async function glide(overlay, element, from, duration = 260, step = null) {
  if (!still() && from) {
    const start = performance.now();
    for (let t = 0; t < 1; t = (performance.now() - start) / duration) {
      const k = ease(t);
      overlay.setElement({ ...element, position: mix(from.position, element.position, k),
        rotation: mix(from.rotation, element.rotation, k), scale: mix(from.scale, element.scale, k) });
      step?.(mix(from.position, element.position, k));
      await sleep(16);
    }
  }
  overlay.setElement(element);
  step?.(element.position);
}
const tiny = element => ({ ...element, scale: element.scale.map(v => v * .05) });

export function createLiveActions(ed, ui, { onReference, onChange, cursor }) {
  // Point de la scène vers l'écran, avec la caméra que voit l'utilisateur.
  const screenPoint = position => {
    const viewport = ed.viewport, canvas = viewport.engine.renderer.domElement.getBoundingClientRect();
    viewport.camera.updateMatrixWorld();
    const point = new THREE.Vector3(...position).project(viewport.camera);
    // Derrière la caméra : on reste au bord de la vue.
    const x = point.z < 1 ? Math.max(-.96, Math.min(.96, point.x)) : -.96, y = point.z < 1 ? Math.max(-.96, Math.min(.96, point.y)) : 0;
    return [canvas.left + (x + 1) / 2 * canvas.width, canvas.top + (1 - y) / 2 * canvas.height];
  };
  const centerOf = element => {
    const holder = ed.viewport.overlay.holder(element.id), box = holder && elementBox(holder);
    return box ? box.getCenter(new THREE.Vector3()).toArray() : element.position;
  };
  async function reach(element, label) {
    if (!cursor || still()) return;
    cursor.move(...screenPoint(centerOf(element)), label);
    await sleep(380);
    cursor.click();
  }
  // Ce que l'assistant a changé depuis la demande en cours : de quoi l'annuler d'un clic.
  let turn = null;
  async function ensure(scene) {
    if (ed.tab !== 'scene') ed.setTab('scene');
    if (!scene || ed.doc.id === scene) return;
    if (ed.dirty) throw new Error(`La scène ouverte « ${ed.doc.id} » a des modifications non enregistrées : appelez save_scene (avec scene=${ed.doc.id}) ou demandez à l’utilisateur.`);
    ed.quietLoad = true;
    try { await ed.loadScene(scene); } finally { ed.quietLoad = false; }
    if (ed.doc.id !== scene) throw new Error(`Impossible d’ouvrir la scène « ${scene} ».`);
  }

  const kinds = { set_camera: 'camera', set_scene_settings: 'settings', set_base_objects: 'base' };

  async function operate(op, args) {
    if (ed.frozen()) throw new Error('La vue est en comparaison (lecture seule).');
    const result = applyOperation(ed.doc, op, args);
    // Image d'avant la première modification du tour : comparée à la fin.
    const picture = turn?.scene === ed.doc.id ? null : await screenshot().catch(() => null);
    const previous = new Map(ed.doc.elements.map(item => [item.id, structuredClone(item)]));
    const before = JSON.stringify(ed.doc);
    if (!ed.mutate(doc => Object.assign(doc, result.doc), kinds[op] ?? 'element')) throw new Error('Modification refusée (voir la barre d’état).');
    if (!turn || turn.scene !== ed.doc.id) turn = { scene: ed.doc.id, before, count: 0, picture };
    ed.aiTouched = true;
    const count = (result.touched.length + (result.removed?.length ?? 0)) || 1;
    turn.count += count;
    onChange?.(result.note);
    for (const id of result.removed ?? []) {
      const gone = previous.get(id);
      if (gone) await reach(gone, `supprime ${gone.name ?? id}`);
      if (gone) sparkle(gone.position, 'remove');
      if (gone && !still()) await glide(ed.viewport.overlay, tiny(gone), gone, 180);
      ed.viewport.overlay.removeElement(id);
    }
    // Gros lot : les éléments poussent en vague, l'un après l'autre sans s'attendre.
    if (result.touched.length > WAVE) await wave(result.touched, previous);
    else {
    // Les éléments apparaissent un à un, sélectionnés : on voit l'IA travailler.
    const pause = Math.min(220, 2500 / (result.touched.length || 1));
    for (const id of result.touched) {
      const element = ed.doc.elements.find(item => item.id === id);
      if (!element) continue;
      const from = previous.get(id) ?? tiny(element);
      if (!previous.has(id)) { ed.viewport.overlay.setElement(from); ed.viewport.overlay.apply(ed.viewport.engine.settings); }
      ed.select({ kind: 'element', id });
      const verb = previous.has(id) ? 'ajuste' : 'place', label = `${verb} ${element.name ?? id}`;
      await reach(from, label);
      await glide(ed.viewport.overlay, element, from, 260, position => cursor?.move(...screenPoint(position), label, true));
      ed.viewport.overlay.apply(ed.viewport.engine.settings);
      ed.viewport.select({ kind: 'element', id });
      sparkle(element.position);
      if (!document.hidden) await sleep(pause);
    }
    }
    ed.viewport.overlay?.apply(ed.viewport.engine.settings);
    ed.viewport.engine.renderer.shadowMap.needsUpdate = true;
    return { note: result.note };
  }

  const sparkle = (position, kind) => { if (cursor && !still()) cursor.burst(...screenPoint(position), kind); };

  async function wave(ids, previous) {
    const elements = ids.map(id => ed.doc.elements.find(item => item.id === id)).filter(Boolean);
    // Toute la vague tient en quelques secondes, quel que soit le nombre.
    const stagger = still() ? 0 : Math.min(110, 4200 / elements.length);
    const running = [];
    for (const [index, element] of elements.entries()) {
      const from = previous.get(element.id) ?? tiny(element);
      if (!previous.has(element.id)) { ed.viewport.overlay.setElement(from); ed.viewport.overlay.apply(ed.viewport.engine.settings); }
      cursor?.move(...screenPoint(element.position), `place ${element.name ?? element.id} (${index + 1}/${elements.length})`, true);
      sparkle(element.position);
      running.push(glide(ed.viewport.overlay, element, from, 420));
      if (stagger) await sleep(stagger);
    }
    await Promise.all(running);
    ed.viewport.overlay.apply(ed.viewport.engine.settings);
  }

  // Boîte réelle d'un élément affiché (les repères de l'éditeur exclus).
  function elementBox(holder) {
    const box = new THREE.Box3();
    holder.updateMatrixWorld(true);
    holder.traverseVisible(child => { if (child.geometry && !child.userData.editorHelper) box.expandByObject(child, true); });
    return box.isEmpty() ? null : box;
  }

  // Sans caméra propre, c'est celle de la scène de base : on la relève telle que le rendu l'utilise.
  function baseCamera() {
    const viewport = ed.viewport;
    const position = viewport.camera.position.clone(), target = viewport.orbit.target.clone(), free = !ui.root.classList.contains('previewing');
    viewport.setFreeCamera(false);
    const found = { position: viewport.camera.position.toArray(), target: viewport.engine.cameraTarget.toArray(), fov: viewport.camera.fov };
    viewport.setFreeCamera(free);
    if (free) { viewport.camera.position.copy(position); viewport.orbit.target.copy(target); viewport.orbit.update(); }
    return found;
  }

  const sceneCamera = () => {
    const data = ed.doc.camera ?? baseCamera();
    const camera = new THREE.PerspectiveCamera(data.fov, SCREEN_ASPECT, .05, 200);
    camera.position.fromArray(data.position); camera.lookAt(new THREE.Vector3(...data.target)); camera.updateMatrixWorld();
    return camera;
  };

  async function inspect() {
    await ed.viewport.overlay.ready?.();
    const camera = sceneCamera();
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    return { camera: ed.doc.camera ?? baseCamera(), items: ed.doc.elements.filter(item => !item.hidden).map(item => {
      const holder = ed.viewport.overlay.holder(item.id), box = holder && elementBox(holder);
      return box ? { id: item.id, box: { min: box.min.toArray(), max: box.max.toArray() }, visible: frustum.intersectsBox(box) } : { id: item.id, box: null };
    }) };
  }

  // Écrit l'identifiant de chaque élément à son emplacement sur l'image.
  async function label(image, marks) {
    const bitmap = await createImageBitmap(await (await fetch(`data:${image.mime};base64,${image.data}`)).blob());
    const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height });
    const paint = canvas.getContext('2d');
    paint.drawImage(bitmap, 0, 0);
    paint.font = '600 14px system-ui, sans-serif'; paint.textAlign = 'center';
    for (const { id, x, y } of marks) {
      const px = (x + 1) / 2 * canvas.width, py = (1 - y) / 2 * canvas.height, width = paint.measureText(id).width + 10;
      paint.fillStyle = 'rgba(0,0,0,.72)'; paint.fillRect(px - width / 2, py - 10, width, 19);
      paint.fillStyle = '#fff'; paint.fillText(id, px, py + 4);
    }
    return { mime: 'image/jpeg', data: canvas.toDataURL('image/jpeg', .88).split(',')[1] };
  }

  // Rogne au format voulu, autour du centre : le champ vertical voulu est conservé.
  async function crop(url, aspect) {
    const bitmap = await createImageBitmap(await (await fetch(url)).blob());
    const width = Math.min(bitmap.width, Math.round(bitmap.height * aspect)), height = Math.min(bitmap.height, Math.round(width / aspect));
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    canvas.getContext('2d').drawImage(bitmap, (bitmap.width - width) / 2, (bitmap.height - height) / 2, width, height, 0, 0, width, height);
    bitmap.close();
    return canvas.toDataURL('image/jpeg', .92);
  }

  // Lumière du rendu, mesurée sur une image réduite : moyenne, part noire et part brûlée.
  async function measure(url) {
    const bitmap = await createImageBitmap(await (await fetch(url)).blob());
    const canvas = Object.assign(document.createElement('canvas'), { width: 96, height: 54 });
    const paint = canvas.getContext('2d', { willReadFrequently: true });
    paint.drawImage(bitmap, 0, 0, 96, 54);
    bitmap.close();
    const pixels = paint.getImageData(0, 0, 96, 54).data;
    let sum = 0, dark = 0, clipped = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      const value = (pixels[i] * .2126 + pixels[i + 1] * .7152 + pixels[i + 2] * .0722) / 255;
      sum += value; if (value < .04) dark++; if (value > .97) clipped++;
    }
    const count = pixels.length / 4;
    return { mean: sum / count, dark: dark / count, clipped: clipped / count };
  }

  const VIEWS = { top: [0, 1, .001], front: [0, .08, 1], side: [1, .08, 0] };

  async function screenshot({ view = 'camera', labels = false, from = null, to = null, indoor = false, aspect = SCREEN_ASPECT } = {}) {
    const viewport = ed.viewport, selected = ed.selection, extras = ed.extras;
    const position = viewport.camera.position.clone(), target = viewport.orbit.target.clone();
    ed.select(null);
    viewport.setHelpersVisible(false);
    const plan = from ? null : VIEWS[view];
    viewport.setFreeCamera(!!plan || !!from);
    const near = viewport.camera.near;
    // Panneau plus étroit que l'image voulue : on élargit le champ le temps de la prise, puis on rogne.
    const wide = viewport.camera.aspect;
    let fov = null;
    const widen = () => {
      if (plan || wide >= aspect) return;
      fov = viewport.camera.fov;
      viewport.camera.fov = 2 * Math.atan(Math.tan(fov * Math.PI / 360) * aspect / wide) * 180 / Math.PI;
      viewport.camera.updateProjectionMatrix();
    };
    try {
      const outside = new Set(indoor ? ed.doc.elements.filter(item => /dehors|^lac|ponton|montagne/i.test(item.name ?? '')).map(item => item.id) : []);
      const boxes = (plan || labels) ? (await inspect()).items.filter(item => item.box && !outside.has(item.id)) : [];
      if (plan) {
        // Vue d'ensemble des éléments ; de dessus, ce qui dépasse 2,4 m (plafond, toit) est coupé.
        const all = new THREE.Box3();
        boxes.forEach(({ box }) => { all.expandByPoint(new THREE.Vector3(...box.min)); all.expandByPoint(new THREE.Vector3(...box.max)); });
        if (all.isEmpty()) all.set(new THREE.Vector3(-3, 0, -3), new THREE.Vector3(3, 2, 3));
        const center = all.getCenter(new THREE.Vector3()), radius = Math.max(2, all.getSize(new THREE.Vector3()).length() / 2);
        const distance = radius / Math.sin(viewport.camera.fov * Math.PI / 360) * 1.1;
        viewport.camera.position.copy(center).add(new THREE.Vector3(...plan).normalize().multiplyScalar(distance));
        viewport.orbit.target.copy(center); viewport.camera.lookAt(center);
        if (view === 'top') { viewport.camera.near = Math.max(.05, viewport.camera.position.y - 2.4); viewport.camera.updateProjectionMatrix(); }
      }
      // Caméra libre : on se place où l'on veut dans la scène.
      if (from) { viewport.camera.position.fromArray(from); viewport.orbit.target.fromArray(to ?? [0, 1, 0]); viewport.camera.lookAt(viewport.orbit.target); }
      widen();
      let url = null;
      for (let attempt = 0; attempt < 30 && !url; attempt++) { await sleep(attempt ? 500 : 300); url = await viewport.engine.captureStill(.9); }
      if (!url) throw new Error('Le rendu n’est pas encore prêt.');
      if (!plan) url = await crop(url, aspect);
      const image = await shrinkImage(url, 1024);
      if (!labels) return { ...image, stats: await measure(url) };
      const camera = viewport.camera;
      camera.updateMatrixWorld();
      return label(image, boxes.map(({ id, box }) => {
        const point = new THREE.Vector3(...box.min).add(new THREE.Vector3(...box.max)).multiplyScalar(.5).project(camera);
        return { id, x: point.x, y: point.y, z: point.z };
      }).filter(mark => mark.z < 1 && Math.abs(mark.x) < 1 && Math.abs(mark.y) < 1));
    } finally {
      if (fov !== null) viewport.camera.fov = fov;
      viewport.camera.near = near; viewport.camera.updateProjectionMatrix();
      const previewing = ui.root.classList.contains('previewing');
      viewport.setFreeCamera(!previewing);
      viewport.setHelpersVisible(!previewing);
      if (!previewing) { viewport.camera.position.copy(position); viewport.orbit.target.copy(target); viewport.orbit.update(); }
      if (selected) ed.select(selected, extras);
    }
  }

  // Visite de vérification : quatre points de vue à l'intérieur de la scène, assemblés en une image.
  async function tour() {
    const boxes = (await inspect()).items.filter(item => item.box && item.visible !== undefined);
    const camera = ed.doc.camera ?? { position: [0, 1.6, 6], target: [0, 1, 0] };
    const [x, y, z] = camera.position, [tx, ty, tz] = camera.target;
    // Le sol donne les limites de la pièce : la caméra reste à l'intérieur des murs.
    const floor = boxes.find(item => /^sol/i.test(item.id))?.box;
    const half = floor ? (floor.max[0] - floor.min[0]) / 2 - .5 : 6;
    const reach = Math.max(2, Math.min(half - Math.abs(tx), Math.abs(x - tx) + Math.abs(z - tz), 5));
    const stops = [
      ['gauche', { from: [tx - reach, 1.6, tz + reach * .7], to: [tx + 1, 1, tz - 1] }],
      ['droite', { from: [tx + reach * .55, 2.4, tz + reach], to: [tx - 1, .8, tz - 1] }],
      ['près du sol', { from: [x * .4, 1.1, tz + reach * .55], to: [tx, .5, tz] }],
      ['dessus', { view: 'top', indoor: true }]];
    const tiles = [];
    for (const [name, options] of stops) {
      const shot = await screenshot(options);
      tiles.push([name, await createImageBitmap(await (await fetch(`data:${shot.mime};base64,${shot.data}`)).blob())]);
    }
    const width = tiles[0][1].width, height = tiles[0][1].height;
    const canvas = Object.assign(document.createElement('canvas'), { width: width * 2, height: height * 2 });
    const paint = canvas.getContext('2d');
    paint.font = '600 26px system-ui, sans-serif';
    tiles.forEach(([name, tile], i) => {
      const left = (i % 2) * width, top = Math.floor(i / 2) * height;
      paint.drawImage(tile, left, top, width, height);
      paint.fillStyle = '#000b'; paint.fillRect(left, top, paint.measureText(name).width + 24, 40);
      paint.fillStyle = '#fff'; paint.fillText(name, left + 12, top + 29);
    });
    return { ...await shrinkImage(canvas.toDataURL('image/jpeg', .9), 1600), count: boxes.length };
  }

  const actions = {
    async tour({ scene }) { await ensure(scene); return tour(); },
    state: () => ({ scene: ed.doc.id, dirty: !!ed.dirty }),
    async open({ scene, refresh }) { if (refresh) await ed.refreshSceneList(); await ensure(scene); return {}; },
    async op({ scene, op, args }) { await ensure(scene); return operate(op, args); },
    async replace({ scene, doc }) { await ensure(scene); ed.restoreVersion(doc); return {}; },
    async get({ scene }) { await ensure(scene); return { doc: ed.doc }; },
    async screenshot({ scene, view, labels, from, to }) { await ensure(scene); return screenshot({ view, labels, from, to }); },
    async inspect({ scene }) { await ensure(scene); return inspect(); },
    async light({ scene }) { await ensure(scene); return (await screenshot()).stats; },
    async picture() { return screenshot(); },
    // Couleur dominante (médiane) de chaque cadre [0..1] de la photo.
    async sample({ reference, boxes }) {
      const bitmap = await createImageBitmap(await (await fetch(`data:${reference.mime};base64,${reference.data}`)).blob());
      const canvas = Object.assign(document.createElement('canvas'), { width: 24, height: 24 });
      const paint = canvas.getContext('2d', { willReadFrequently: true });
      return boxes.map(([left, top, right, bottom]) => {
        // Le cœur du cadre : les bords montrent surtout le décor derrière l'objet.
        const w = (right - left) * bitmap.width, h = (bottom - top) * bitmap.height;
        paint.drawImage(bitmap, left * bitmap.width + w * .2, top * bitmap.height + h * .2, Math.max(1, w * .6), Math.max(1, h * .6), 0, 0, 24, 24);
        const pixels = paint.getImageData(0, 0, 24, 24).data;
        return `#${[0, 1, 2].map(channel => {
          const values = [];
          for (let i = channel; i < pixels.length; i += 4) values.push(pixels[i]);
          return values.sort((a, b) => a - b)[values.length >> 1].toString(16).padStart(2, '0');
        }).join('')}`;
      });
    },
    // Planche de contrôle : pour chaque cadre, le détail de la photo (à gauche, s'il y en a une)
    // et le même détail agrandi dans le rendu. Une seule prise de vue pour toute la planche.
    async sheet({ scene, reference = null, cells, aspect = SCREEN_ASPECT }) {
      await ensure(scene);
      const load = async image => createImageBitmap(await (await fetch(`data:${image.mime};base64,${image.data}`)).blob());
      const photo = reference ? await load(reference) : null;
      const render = await load(await screenshot({ aspect: photo ? aspect : SCREEN_ASPECT }));
      const sides = photo ? 2 : 1;
      const columns = cells.length <= 1 ? 1 : photo ? 2 : 3, rows = Math.ceil(cells.length / columns);
      // Un seul cadre : agrandi ; une planche : des cases lisibles.
      const side = cells.length === 1 ? (photo ? 640 : 1100) : photo ? 300 : 400, height = Math.round(side * (cells.length === 1 ? .8 : .75)), head = 24, gap = 6;
      const canvas = Object.assign(document.createElement('canvas'), { width: columns * (side * sides + gap) + gap, height: rows * (height + head + gap) + gap });
      const paint = canvas.getContext('2d');
      paint.fillStyle = '#20242c'; paint.fillRect(0, 0, canvas.width, canvas.height);
      paint.font = '600 15px system-ui'; paint.textBaseline = 'middle';
      // Cadre élargi à la forme de la case : rien n'est déformé.
      const fit = (image, box) => {
        const pad = .15, bw = (box[2] - box[0]) * (1 + pad) * image.width, bh = (box[3] - box[1]) * (1 + pad) * image.height;
        const scale = Math.max(bw / side, bh / height, 24 / side), w = side * scale, h = height * scale;
        const cx = (box[0] + box[2]) / 2 * image.width, cy = (box[1] + box[3]) / 2 * image.height;
        return [Math.max(0, Math.min(image.width - w, cx - w / 2)), Math.max(0, Math.min(image.height - h, cy - h / 2)), w, h];
      };
      cells.forEach((cell, i) => {
        const x = gap + (i % columns) * (side * sides + gap), y = gap + Math.floor(i / columns) * (height + head + gap);
        paint.fillStyle = '#fff'; paint.fillText(`${cell.label}${photo ? ' — photo | rendu' : ''}`, x + 4, y + head / 2, side * sides - 8);
        const box = cell.box.map(v => Math.max(0, Math.min(1, v)));
        if (photo) paint.drawImage(photo, ...fit(photo, box), x, y + head, side, height);
        const seen = cell.renderBox ?? box;
        paint.drawImage(render, ...fit(render, photo ? box : seen), x + side * (sides - 1), y + head, side, height);
        if (photo) { paint.fillStyle = '#ff2d55'; paint.fillRect(x + side - 1, y + head, 2, height); }
      });
      return { mime: 'image/jpeg', data: canvas.toDataURL('image/jpeg', .9).split(',')[1] };
    },
    // Quadrillage de 0 à 1000 sur la photo et sur le rendu : des positions lues, pas devinées.
    async grid({ scene, reference, aspect }) {
      await ensure(scene);
      const load = async image => createImageBitmap(await (await fetch(`data:${image.mime};base64,${image.data}`)).blob());
      const photo = await load(reference), render = await load(await screenshot({ aspect }));
      const width = 900, height = Math.round(width / aspect);
      const canvas = Object.assign(document.createElement('canvas'), { width: width * 2 + 8, height });
      const paint = canvas.getContext('2d');
      paint.fillStyle = '#ff2d55'; paint.fillRect(0, 0, canvas.width, height);
      [photo, render].forEach((image, side) => {
        const left = side * (width + 8);
        paint.drawImage(image, left, 0, width, height);
        paint.font = '600 13px system-ui';
        for (let v = 100; v < 1000; v += 100) {
          paint.fillStyle = 'rgba(255,255,255,.35)';
          paint.fillRect(left + v / 1000 * width, 0, 1, height); paint.fillRect(left, v / 1000 * height, width, 1);
          paint.fillStyle = '#fff'; paint.fillText(String(v), left + v / 1000 * width + 2, 13); paint.fillText(String(v), left + 2, v / 1000 * height - 2);
        }
      });
      return { mime: 'image/jpeg', data: canvas.toDataURL('image/jpeg', .9).split(',')[1] };
    },
    // Le plan dessiné par le modèle, tracé sur la photo et sur le rendu.
    async sketch({ scene, reference, aspect, lines }) {
      await ensure(scene);
      const load = async image => createImageBitmap(await (await fetch(`data:${image.mime};base64,${image.data}`)).blob());
      const photo = await load(reference), render = await load(await screenshot({ aspect }));
      const width = 1000, height = Math.round(width / aspect);
      const canvas = Object.assign(document.createElement('canvas'), { width: width * 2 + 8, height });
      const paint = canvas.getContext('2d');
      paint.fillStyle = '#ff2d55'; paint.fillRect(0, 0, canvas.width, height);
      [photo, render].forEach((image, side) => {
        const left = side * (width + 8);
        paint.drawImage(image, left, 0, width, height);
        paint.lineWidth = 2; paint.font = '600 13px system-ui';
        for (const line of lines) {
          paint.strokeStyle = paint.fillStyle = line.color;
          paint.beginPath();
          line.points.forEach(([u, v], i) => paint[i ? 'lineTo' : 'moveTo'](left + u * width, v * height));
          paint.stroke();
          if (line.label && line.points.length) paint.fillText(line.label, left + line.points[0][0] * width + 3, line.points[0][1] * height - 4);
        }
      });
      return { mime: 'image/jpeg', data: canvas.toDataURL('image/jpeg', .9).split(',')[1] };
    },
    // Niveaux de gris de la photo (1000 px de large) pour l'aimant de tracé.
    // Gros plan d'une partie de la photo (cadre de 0 à 1000), pour interroger le modèle de près.
    async crop({ reference, box, lines = [] }) {
      const bitmap = await createImageBitmap(await (await fetch(`data:${reference.mime};base64,${reference.data}`)).blob());
      const [x0, y0, x1, y1] = box.map((v, i) => v / 1000 * (i % 2 ? bitmap.height : bitmap.width));
      const scale = Math.min(4, 1280 / Math.max(x1 - x0, y1 - y0));
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.round((x1 - x0) * scale), height: Math.round((y1 - y0) * scale) });
      const paint = canvas.getContext('2d');
      paint.drawImage(bitmap, x0, y0, x1 - x0, y1 - y0, 0, 0, canvas.width, canvas.height);
      paint.strokeStyle = '#ffe000'; paint.fillStyle = '#ffe000'; paint.lineWidth = 2; paint.font = 'bold 16px sans-serif';
      lines.forEach((entry, i) => {
        const line = entry.points ?? entry, label = entry.label ?? String(i + 1);
        paint.strokeStyle = paint.fillStyle = entry.color ?? '#ffe000';
        const spots = line.map(([x, y]) => [(x / 1000 * bitmap.width - x0) * scale, (y / 1000 * bitmap.height - y0) * scale]);
        paint.beginPath(); spots.forEach(([x, y], k) => k ? paint.lineTo(x, y) : paint.moveTo(x, y)); paint.stroke();
        paint.fillText(label, spots[0][0] + 3, spots[0][1] - 3);
      });
      return { mime: 'image/jpeg', data: canvas.toDataURL('image/jpeg', .92).split(',')[1] };
    },
    // Teinte médiane de la photo à l'intérieur de chaque polygone (0 à 1000).
    async colors({ reference, polygons }) {
      const bitmap = await createImageBitmap(await (await fetch(`data:${reference.mime};base64,${reference.data}`)).blob());
      const width = 640, height = Math.round(width * bitmap.height / bitmap.width);
      const canvas = Object.assign(document.createElement('canvas'), { width, height });
      const paint = canvas.getContext('2d', { willReadFrequently: true });
      paint.drawImage(bitmap, 0, 0, width, height);
      const pixels = paint.getImageData(0, 0, width, height).data;
      const mask = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true });
      return polygons.map(polygon => {
        mask.clearRect(0, 0, width, height); mask.beginPath();
        polygon.forEach(([x, y], k) => mask[k ? 'lineTo' : 'moveTo'](x / 1000 * width, y / 1000 * height));
        mask.fill();
        const inside = mask.getImageData(0, 0, width, height).data, found = [];
        for (let i = 0; i < inside.length; i += 4) if (inside[i + 3] > 200) found.push([pixels[i], pixels[i + 1], pixels[i + 2]]);
        if (found.length < 12) return null;
        found.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]);
        // Tranche centrale : ni la neige, ni les lampes, ni les ombres noires.
        const core = found.slice(Math.floor(found.length * .3), Math.ceil(found.length * .65));
        return '#' + [0, 1, 2].map(c => Math.min(255, Math.round(core.reduce((s, p) => s + p[c], 0) / core.length * 1.15)).toString(16).padStart(2, '0')).join('');
      });
    },
    async gray({ reference, width: wanted = 1000, rgb = false }) {
      const bitmap = await createImageBitmap(await (await fetch(`data:${reference.mime};base64,${reference.data}`)).blob());
      const width = wanted, height = Math.round(width * bitmap.height / bitmap.width);
      const canvas = Object.assign(document.createElement('canvas'), { width, height });
      const paint = canvas.getContext('2d', { willReadFrequently: true });
      paint.drawImage(bitmap, 0, 0, width, height);
      const pixels = paint.getImageData(0, 0, width, height).data;
      let binary = '';
      for (let i = 0; i < pixels.length; i += 4) binary += rgb ? String.fromCharCode(pixels[i], pixels[i + 1], pixels[i + 2]) : String.fromCharCode((pixels[i] * 3 + pixels[i + 1] * 6 + pixels[i + 2]) / 10 | 0);
      return { width, height, data: btoa(binary) };
    },
    // Loupe : chaque point du tracé agrandi sur la photo, avec sa mire graduée en coordonnées.
    async loupe({ reference, items }) {
      const photo = await createImageBitmap(await (await fetch(`data:${reference.mime};base64,${reference.data}`)).blob());
      const cell = 300, columns = 4, head = 20, reach = 30, sheets = [];
      for (let first = 0; first < items.length; first += 24) {
        const part = items.slice(first, first + 24);
        const canvas = Object.assign(document.createElement('canvas'), { width: columns * (cell + 6), height: Math.ceil(part.length / columns) * (cell + head + 6) });
        const paint = canvas.getContext('2d');
        paint.fillStyle = '#20242c'; paint.fillRect(0, 0, canvas.width, canvas.height);
        part.forEach((item, i) => {
          const left = (i % columns) * (cell + 6), top = Math.floor(i / columns) * (cell + head + 6) + head, [x, y] = item.at;
          // Carré en pixels : en y, l'unité (millième de hauteur) est plus petite.
          const half = reach * photo.width / 1000, ry = half * 1000 / photo.height, k = cell / (2 * half);
          paint.fillStyle = '#fff'; paint.font = '700 14px system-ui'; paint.fillText(`${item.id}  (${Math.round(x)}, ${Math.round(y)})`, left + 4, top - 5);
          paint.save(); paint.beginPath(); paint.rect(left, top, cell, cell); paint.clip();
          paint.drawImage(photo, left - (x * photo.width / 1000 - half) * k, top - (y * photo.height / 1000 - half) * k, photo.width * k, photo.height * k);
          const place = (u, v) => [left + cell / 2 + (u - x) * photo.width / 1000 * k, top + cell / 2 + (v - y) * photo.height / 1000 * k];
          paint.strokeStyle = '#ffd400'; paint.lineWidth = 1.5;
          for (const [u, v] of item.near) { paint.beginPath(); paint.moveTo(left + cell / 2, top + cell / 2); paint.lineTo(...place(u, v)); paint.stroke(); }
          paint.strokeStyle = '#ff2d55'; paint.beginPath(); paint.arc(left + cell / 2, top + cell / 2, 6, 0, Math.PI * 2); paint.stroke();
          paint.font = '600 11px system-ui';
          for (let d = -20; d <= 20; d += 10) {
            const [px] = place(x + d, y), [, py] = place(x, y + d * ry / half);
            paint.fillStyle = '#000a'; paint.fillRect(px - 14, top, 28, 13); paint.fillRect(left, place(x, y + d)[1] - 7, 28, 13);
            paint.fillStyle = '#fff'; paint.fillText(String(Math.round(x + d)), px - 11, top + 10); paint.fillText(String(Math.round(y + d)), left + 2, place(x, y + d)[1] + 4);
            paint.fillRect(px, top + 13, 1, 8); paint.fillRect(left + 28, place(x, y + d)[1], 8, 1);
          }
          paint.restore();
        });
        sheets.push({ mime: 'image/jpeg', data: canvas.toDataURL('image/jpeg', .9).split(',')[1] });
      }
      return sheets;
    },
    // Maison rendue par Blender : superposée à la photo, puis comparée zone par zone.
    async superpose({ reference, render, aspect, lines = [], zones = [] }) {
      const load = async (data, mime) => createImageBitmap(await (await fetch(`data:${mime};base64,${data}`)).blob());
      const photo = await load(reference.data, reference.mime), house = await load(render, 'image/png');
      const width = 1000, height = Math.round(width / aspect);
      const sheet = (w, h) => { const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }); const paint = canvas.getContext('2d'); paint.fillStyle = '#3b4557'; paint.fillRect(0, 0, w, h); return [canvas, paint]; };
      const out = canvas => ({ mime: 'image/jpeg', data: canvas.toDataURL('image/jpeg', .9).split(',')[1] });
      const [both, paint] = sheet(width * 2 + 8, height);
      paint.drawImage(photo, 0, 0, width, height);
      paint.globalAlpha = .62; paint.drawImage(house, 0, 0, width, height); paint.globalAlpha = 1;
      paint.lineWidth = 1.5;
      for (const line of lines) { paint.strokeStyle = line.color; paint.beginPath(); line.points.forEach(([u, v], i) => paint[i ? 'lineTo' : 'moveTo'](u * width, v * height)); paint.stroke(); }
      paint.drawImage(house, width + 8, 0, width, height);
      if (!zones.length) return [out(both)];
      const cell = 400, row = 300, head = 22, columns = Math.min(2, zones.length);
      const [canvas, board] = sheet(columns * (cell * 2 + 12), Math.ceil(zones.length / columns) * (row + head + 8));
      board.font = '600 14px system-ui';
      zones.forEach((zone, i) => {
        const x = (i % columns) * (cell * 2 + 12), y = Math.floor(i / columns) * (row + head + 8), [a, b, c, d] = zone.box;
        board.fillStyle = '#fff'; board.fillText(`${zone.label} — photo | maison`, x + 4, y + 15);
        [photo, house].forEach((image, side) => {
          const sw = Math.max(8, (c - a) * image.width), sh = Math.max(8, (d - b) * image.height), k = Math.min(cell / sw, row / sh);
          board.drawImage(image, a * image.width, b * image.height, sw, sh, x + side * cell, y + head, sw * k, sh * k);
        });
      });
      return [out(both), out(canvas)];
    },
    // Photo et rendu superposés à demi : les lignes qui ne coïncident pas se voient dédoublées.
    async overlay({ scene, reference, aspect }) {
      await ensure(scene);
      const load = async image => createImageBitmap(await (await fetch(`data:${image.mime};base64,${image.data}`)).blob());
      const photo = await load(reference), render = await load(await screenshot({ aspect }));
      const width = Math.min(1200, photo.width), height = Math.round(width / aspect);
      const canvas = Object.assign(document.createElement('canvas'), { width, height });
      const paint = canvas.getContext('2d');
      paint.drawImage(render, 0, 0, width, height);
      paint.globalAlpha = .5; paint.drawImage(photo, 0, 0, width, height);
      return { mime: 'image/jpeg', data: canvas.toDataURL('image/jpeg', .9).split(',')[1] };
    },
    // Même cadre dans la photo et dans le rendu, côte à côte.
    async crops({ scene, reference, box, aspect }) {
      await ensure(scene);
      const load = async image => createImageBitmap(await (await fetch(`data:${image.mime};base64,${image.data}`)).blob());
      const [photo, render] = [await load(reference), await load(await screenshot({ aspect }))];
      const pad = .03, [left, top, right, bottom] = [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad].map(v => Math.max(0, Math.min(1, v)));
      const height = 420, width = Math.max(80, Math.min(900, Math.round(height * (right - left) * photo.width / ((bottom - top) * photo.height))));
      const canvas = Object.assign(document.createElement('canvas'), { width: width * 2 + 8, height });
      const paint = canvas.getContext('2d');
      paint.fillStyle = '#ff2d55'; paint.fillRect(0, 0, canvas.width, height);
      paint.drawImage(photo, left * photo.width, top * photo.height, (right - left) * photo.width, (bottom - top) * photo.height, 0, 0, width, height);
      paint.drawImage(render, left * render.width, top * render.height, (right - left) * render.width, (bottom - top) * render.height, width + 8, 0, width, height);
      return { mime: 'image/jpeg', data: canvas.toDataURL('image/jpeg', .9).split(',')[1] };
    },
    // Référence à gauche, rendu à droite, à la même hauteur.
    async compare({ scene, reference }) {
      await ensure(scene);
      const load = async image => createImageBitmap(await (await fetch(`data:${image.mime};base64,${image.data}`)).blob());
      const photo = await load(reference);
      const [left, right] = [photo, await load(await screenshot({ aspect: photo.width / photo.height }))];
      const height = 640, width = image => Math.round(image.width * height / image.height);
      const canvas = Object.assign(document.createElement('canvas'), { width: width(left) + width(right) + 8, height });
      const paint = canvas.getContext('2d');
      paint.fillStyle = '#ff2d55'; paint.fillRect(0, 0, canvas.width, height);
      paint.drawImage(left, 0, 0, width(left), height); paint.drawImage(right, width(left) + 8, 0, width(right), height);
      return { mime: 'image/jpeg', data: canvas.toDataURL('image/jpeg', .88).split(',')[1] };
    },
    async base_objects({ scene }) {
      await ensure(scene);
      return { objects: ed.viewport.baseObjects().map(object => ed.viewport.targetOf(object) || object.name).filter(Boolean) };
    },
    async save({ scene }) {
      await ensure(scene);
      if (!(await ed.save())) throw new Error('Enregistrement refusé (voir la barre d’état).');
      return {};
    },
    async reference({ mime, data }) {
      const image = await shrinkImage(`data:${mime};base64,${data}`, 1536);
      onReference(image);
      return image;
    },
    async model_preview({ id }) {
      const recipe = await api.readRecipe(id);
      return recipePicture(recipe);
    },
    async refresh({ models, trees, family, libraries }) {
      if (models) { ed.models = await api.listModels(); renderLibrary(ed, ui.library); ed.modelsStale = true; }
      if (models || libraries) window.dispatchEvent(new CustomEvent('winterlight:studio-changed'));
      if (trees || family) await ed.modelsChanged(family ? { family } : {});
      return {};
    }
  };

  // Revient à l'état d'avant les modifications de l'assistant (lui-même annulable avec Ctrl+Z).
  function undoTurn(changes) {
    if (!changes || ed.doc.id !== changes.scene) throw new Error('Ouvrez la scène modifiée pour annuler.');
    if (ed.frozen()) throw new Error('La vue est en comparaison (lecture seule).');
    ed.history.begin(JSON.stringify(ed.doc));
    ed.history.end(changes.before);
    ed.restore(changes.before);
  }

  // Une demande à la fois.
  let queue = Promise.resolve();
  const perform = (action, args) => {
    const run = () => { if (!actions[action]) throw new Error(`Action inconnue : ${action}`); return actions[action](args); };
    return queue = queue.then(run, run);
  };
  perform.peekTurn = () => turn;
  perform.takeTurn = () => { const done = turn; turn = null; return done; };
  perform.undoTurn = undoTurn;
  return perform;
}
