// Planche de sapins : une case par modèle (ou par réglage), même éclairage pour tous.
//   tree.html?models=nordmann,pin-candelabre&columns=4&zoom=1&decor=classique
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { TextureLibrary } from '../../src/textures.js';
import { createDecoratedTree } from '../../src/christmas-tree.js';
import { TREE_MODELS } from '../../src/tree-models.js';

const query = new URLSearchParams(location.search);
const ids = query.get('models')?.split(',') ?? TREE_MODELS.map(model => model.id);
const columns = Number(query.get('columns') ?? 6), cell = Number(query.get('cell') ?? 300), tall = Math.round(cell * 1.35);
const count = query.get('decors')?.split(',').length ?? ids.length;
const rows = Math.ceil(count / columns), bare = query.get('bare') === '1';
const zoom = Number(query.get('zoom') ?? 1), focus = Number(query.get('focus') ?? .5), turn = Number(query.get('turn') ?? 0);
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(columns * cell, rows * tall);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setScissorTest(true);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x26302c);
const room = new RoomEnvironment();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(room, .04).texture;
scene.environmentIntensity = .55;
scene.add(new THREE.HemisphereLight(0xe4ecff, 0x3b342a, 1.1));
const sun = new THREE.DirectionalLight(0xfff0dc, 2.4); sun.position.set(3, 6, 4); scene.add(sun);
const textures = new TextureLibrary(8);
const height = 2.4;
const camera = new THREE.PerspectiveCamera(30, cell / tall, .1, 40);
const decor = query.get('decor');
// decors=a,b : une case par disposition, sur le premier modèle.
const decors = query.get('decors')?.split(',');
if (decors) ids.splice(0, ids.length, ...decors.map(() => ids[0]));
ids.forEach((id, index) => {
  const tree = createDecoratedTree({ textures, quality: query.get('quality') ?? 'medium', modelName: id, height, bulbs: 120 });
  const settings = { treeQuality: query.get('quality') ?? 'medium', treeModel: id, lights: !bare, treeLights: !bare, treeOrnaments: !bare, treeSnow: false,
    ornamentPalette: 'classic', lightColor: 'warm', treeDecor: decors?.[index] ?? decor ?? 'model' };
  tree.apply(settings);
  tree.animate(Number(query.get('time') ?? 1), 'steady', 1);
  tree.root.rotation.y = turn;
  scene.add(tree.root);
  const x = index % columns, y = rows - 1 - Math.floor(index / columns);
  renderer.setViewport(x * cell, y * tall, cell, tall); renderer.setScissor(x * cell, y * tall, cell, tall);
  const target = height * focus * (TREE_MODELS.find(model => model.id === id)?.height ?? 1);
  camera.position.set(0, target + .25 / zoom, 5.6 / zoom); camera.lookAt(0, target, 0);
  renderer.render(scene, camera);
  scene.remove(tree.root);
});
const sheet = document.createElement('div');
ids.forEach((id, index) => {
  const label = document.createElement('div');
  label.textContent = decors?.[index] ?? id;
  label.style.cssText = `position:absolute;left:${(index % columns) * cell + 6}px;top:${Math.floor(index / columns) * tall + 4}px`;
  sheet.append(label);
});
document.body.append(sheet);
window.sheetReady = true;
