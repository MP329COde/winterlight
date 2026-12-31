// Fenêtres des décors de base. Telles que dessinées : un clic ouvre leurs vantaux, construits au
// premier clic à la place des pièces d'origine. Réglage « Fenêtres » changé (forme, ouverture,
// matériau, vitrage) : une fenêtre du catalogue prend leur place dans la même ouverture.
import * as THREE from 'three';
import { openable } from './openable.js';
import { buildWindow, outlinePoints } from './props-window.js';
import { frameMaterial, ring } from './window-parts.js';
import { shapeHeight, BASE_WINDOW_CHOICES } from './window-catalog.js';

const ANGLE = 72 * Math.PI / 180;
// Teinte des matériaux qui se peignent, quand on les choisit à la place de la menuiserie du décor.
const TINTS = { pvc: '#eeede8', aluminium: '#9aa0a6', steel: '#6b7076' };

// Les pièces d'origine changent de calque plutôt que de visibilité : les réglages de la scène
// (et l'éditeur) restent maîtres de « visible ».
function setShown(parts, shown) {
  parts.forEach(part => part.traverse(node => { shown ? node.layers.enable(0) : node.layers.disable(0); }));
}

/**
 * @param parts     pièces d'origine remplacées (vitre, meneaux, traverse)
 * @param targets   pièces d'origine sur lesquelles cliquer (parts comprises)
 * @param leaves    [{ from, to, hinge: 'left' | 'right' }] : vantaux, en x
 * @param holder    groupe où ranger ce qui est construit (masqué avec la menuiserie)
 */
export function addCasements(scene, { parts, targets = parts, leaves, bottom, top, z, transom, frame, glass, reflections, holder }) {
  if (!holder) { holder = new THREE.Group(); holder.name = 'window-casements'; scene.add(holder); }
  let built = null, shown = false, replaced = false, replacement = null, key = '';
  const bar = (parent, width, height, x, y, depth = .06) => {
    const item = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), frame);
    item.position.set(x, y, z); item.castShadow = item.receiveShadow = true; parent.add(item);
  };
  const pane = (parent, from, to) => {
    const width = to - from, height = top - bottom;
    const item = new THREE.Mesh(new THREE.PlaneGeometry(width, height), glass);
    item.position.set((from + to) / 2, (top + bottom) / 2, z - .01);
    item.userData.noAO = true; item.renderOrder = 2; parent.add(item);
    reflections?.addPane(item, width, height);
  };
  const build = () => {
    const group = new THREE.Group();
    group.userData.moving = true;
    const pivots = leaves.map(({ from, to, hinge }) => {
      const pivot = new THREE.Group(), sash = new THREE.Group(), axis = hinge === 'left' ? from : to;
      pivot.position.set(axis, 0, z); sash.position.set(-axis, 0, -z);
      pivot.add(sash); group.add(pivot);
      pane(sash, from, to);
      for (const x of [from + .025, to - .025]) bar(sash, .05, top - bottom, x, (top + bottom) / 2, .065);
      for (const y of [bottom + .03, top - .025]) bar(sash, to - from, .05, (from + to) / 2, y, .065);
      if (transom !== undefined) bar(sash, to - from, .04, (from + to) / 2, transom, .05);
      bar(sash, .025, .12, hinge === 'left' ? to - .025 : from + .025, bottom + (top - bottom) * .42, .11);
      // Vers la pièce (+z) : le bord libre s'avance.
      return { pivot, angle: (hinge === 'left' ? -1 : 1) * ANGLE };
    });
    holder.add(group);
    return { group, pivots };
  };
  const pose = value => {
    if (replaced) return;
    const open = value > .001;
    if (open) built ??= build();
    if (!built) return;
    if (open !== shown) { shown = open; setShown(parts, !open); }
    built.group.visible = open;
    for (const { pivot, angle } of built.pivots) pivot.rotation.y = angle * value;
    built.group.userData.openable = api;
  };
  const api = openable({ userData: {} }, { pose });
  for (const target of targets) target.userData.openable = api;

  // Fenêtre du catalogue dans la même ouverture ; large (le chalet), elle est faite de plusieurs modules.
  const rebuild = choices => {
    const group = new THREE.Group();
    const left = Math.min(...leaves.map(leaf => leaf.from)), right = Math.max(...leaves.map(leaf => leaf.to));
    const count = Math.max(1, Math.round((right - left) / 1.8)), slot = (right - left) / count, height = top - bottom;
    const frameWidth = .06, shape = choices.shape === 'original' ? 'classic' : choices.shape;
    const material = choices.material === 'original' ? 'paint' : choices.material;
    const frameColor = `#${frame.color.getHexString()}`;
    // La menuiserie d'origine a une texture : sa teinte peinte est alors un brun d'atelier.
    const colour = TINTS[choices.material] ?? (frame.map ? '#5c3a24' : frameColor);
    for (let i = 0; i < count; i++) {
      let width = slot - frameWidth * 2;
      const room = height - frameWidth * 2;
      if (shapeHeight(shape, width, room) > room + 1e-6) width *= room / shapeHeight(shape, width, room);
      const tall = shapeHeight(shape, width, room);
      const x = left + slot * (i + .5), y = bottom + (height - tall) / 2;
      const item = buildWindow({ params: { style: shape, width, height: room, frameWidth, frameColor: colour, material, view: 'clear',
        opening: choices.opening === 'original' ? 'double' : choices.opening, glassType: choices.glass === 'original' ? 'clear' : choices.glass,
        hinge: i < count / 2 ? 'left' : 'right', direction: 'in', curtains: 'none', decor: 'none', shutters: false, sill: false, frost: 0, frameDepth: .08 } });
      item.object.position.set(x, y, z);
      group.add(item.object);
      // Forme découpée dans une ouverture rectangulaire : les écoinçons sont pleins.
      const outline = outlinePoints(shape, width, tall).map(([a, b]) => [a, b]);
      const grow = outline.map(([a, b]) => [a * (1 + frameWidth * 2 / width), (b - tall / 2) * (1 + frameWidth * 2 / tall) + tall / 2]);
      const w = slot / 2 + .004, low = (tall - height) / 2 - .004, high = low + height + .008;
      const full = ['classic', 'georgian', 'french'].includes(shape) && Math.abs(tall - room) < 1e-3;
      if (!full) {
        const filler = new THREE.Mesh(ring([[-w, low], [w, low], [w, high], [-w, high]], grow, .05, 0), frameMaterial(material, colour));
        filler.position.set(x, y, z - .012); filler.castShadow = filler.receiveShadow = true; group.add(filler);
      }
    }
    holder.add(group);
    return group;
  };
  const apply = choices => {
    const next = JSON.stringify(choices);
    if (next === key) return false;
    key = next;
    if (replacement) {
      holder.remove(replacement);
      replacement.traverse(node => { node.geometry?.dispose(); if (node.material) node.material.dispose(); });
      replacement = null;
    }
    const custom = Object.values(choices).some(value => value !== 'original');
    if (custom) {
      api.set(0, { instant: true });
      replaced = true;
      if (built) built.group.visible = false;
      shown = false;
      setShown(parts, false);
      replacement = rebuild(choices);
    } else if (replaced) { replaced = false; setShown(parts, true); }
    // Les pièces d'origine ne s'ouvrent plus quand elles sont remplacées.
    for (const target of targets) target.userData.openable = custom ? undefined : api;
    return true;
  };
  holder.userData.baseWindow = { apply };
}

// Rend vrai si une fenêtre de base a été reconstruite.
export function applyBaseWindows(scene, settings) {
  const pick = key => BASE_WINDOW_CHOICES[key].includes(settings[key]) ? settings[key] : 'original';
  const choices = { shape: pick('baseWindowShape'), opening: pick('baseWindowOpening'), material: pick('baseWindowMaterial'), glass: pick('baseWindowGlass') };
  const windows = [];
  scene.traverse(node => { if (node.userData.baseWindow) windows.push(node.userData.baseWindow); });
  return windows.map(item => item.apply(choices)).some(Boolean);
}
