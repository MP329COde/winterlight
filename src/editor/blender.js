// « Modifier dans Blender » : l'objet choisi part dans Blender ; à chaque enregistrement là-bas,
// la scène reçoit la nouvelle version (un modèle importé, à la même place). « Annuler » retrouve l'original.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { t } from '../i18n.js';
import { api } from './api.js';

const PERIOD = 2000, PATIENCE = 2 * 60 * 60 * 1000;
const slug = text => String(text).normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'objet';

const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap'];
const drawable = image => [globalThis.HTMLImageElement, globalThis.HTMLCanvasElement, globalThis.ImageBitmap, globalThis.OffscreenCanvas].some(kind => kind && image instanceof kind);

// Texture calculée en mémoire (octets RGBA) : mise sur un canvas ; illisible (compressée, un canal) : retirée.
function readable(texture, done) {
  if (!texture || drawable(texture.image)) return texture;
  if (done.has(texture)) return done.get(texture);
  const { data, width, height } = texture.image ?? {};
  let copy = null;
  if (data instanceof Uint8Array && data.length === width * height * 4) {
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
    copy = new THREE.CanvasTexture(canvas);
    for (const key of ['wrapS', 'wrapT', 'colorSpace', 'flipY']) copy[key] = texture[key];
    copy.repeat.copy(texture.repeat);
  }
  done.set(texture, copy);
  return copy;
}

// Copie de l'objet ramenée à l'origine, sans lumières ni effets animés (Blender ne les lirait pas).
export function exportable(object, position, rotation) {
  object.updateWorldMatrix(true, true);
  const origin = new THREE.Matrix4().compose(new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation.map(THREE.MathUtils.degToRad))), new THREE.Vector3(1, 1, 1));
  const copy = object.clone(true), dropped = [];
  copy.traverse(node => {
    const material = [node.material].flat()[0];
    if (node.isLight || node.isPoints || node.isSprite || node.isLine || (node.isMesh && (!node.visible || material?.isShaderMaterial))) dropped.push(node);
  });
  dropped.forEach(node => node.removeFromParent());
  const done = new Map();
  const plain = material => {
    const next = material.clone();
    for (const key of MAPS) if (next[key]) next[key] = readable(material[key], done);
    return next;
  };
  copy.traverse(node => { if (node.isMesh) node.material = Array.isArray(node.material) ? node.material.map(plain) : plain(node.material); });
  new THREE.Matrix4().copy(origin).invert().multiply(object.matrixWorld).decompose(copy.position, copy.quaternion, copy.scale);
  const holder = new THREE.Group();
  holder.add(copy);
  return holder;
}

export async function editInBlender(ed, { say }) {
  const selection = ed.selection, object = ed.viewport?.selection?.object;
  if (!object || !['element', 'base'].includes(selection?.kind)) return;
  const element = selection.kind === 'element' ? ed.doc.elements.find(item => item.id === selection.id) : null;
  if (element?.locked) { say(t('Verrouillé : déverrouillez (L) avant de modifier.'), 'error'); return; }
  const box = new THREE.Box3().setFromObject(object), center = box.getCenter(new THREE.Vector3());
  const position = element?.position ?? [center.x, box.min.y, center.z];
  const name = `${slug(element?.name || selection.id || selection.name)}-${Date.now().toString(36)}`;
  try {
    say(t('Ouverture dans Blender…'));
    const bytes = await new GLTFExporter().parseAsync(exportable(object, position, element?.rotation ?? [0, 0, 0]), { binary: true, onlyVisible: true });
    const response = await fetch(`/__editor/blender-edit/${name}`, { method: 'POST', headers: { 'X-Winterlight-Editor': '1', 'Content-Type': 'application/octet-stream' }, body: bytes });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || `Erreur ${response.status}`);
  } catch (error) { say(error.message, 'error'); return; }
  say(t('Objet ouvert dans Blender. Modifiez-le puis faites Ctrl+S (Cmd+S) là-bas : la scène se met à jour.'), 'success');
  follow(ed, say, name, { ...selection }, ed.doc.id);
}

function follow(ed, say, name, target, scene) {
  let seen = 0, version = 0, model = null, id = null, busy = false;
  const until = Date.now() + PATIENCE;
  const timer = setInterval(async () => {
    if (Date.now() > until) { clearInterval(timer); return; }
    if (busy || document.hidden || ed.doc.id !== scene || ed.frozen()) return;
    busy = true;
    try {
      const { saved } = await (await fetch(`/__editor/blender-edit/${name}`, { headers: { 'X-Winterlight-Editor': '1' } })).json();
      if (!saved || saved === seen) return;
      const file = await fetch(`/__editor/blender-edit/${name}/file`, { headers: { 'X-Winterlight-Editor': '1' } });
      if (!file.ok) return;
      const stored = await api.uploadModel(new File([await file.blob()], `blender-${name}-${++version}.glb`));
      seen = saved;
      if (!id) {
        ed.select(target);
        ed.replace();
        if (!ed.replacing) return;
        const before = new Set(ed.doc.elements.map(item => item.id));
        ed.addElement('model', { model: stored.path });
        id = ed.doc.elements.find(item => !before.has(item.id))?.id;
      } else if (ed.doc.elements.some(item => item.id === id && item.model === model)) {
        ed.mutate(doc => { doc.elements.find(item => item.id === id).model = stored.path; }, 'element');
        ed.viewport.overlay.setElement(ed.doc.elements.find(item => item.id === id));
        ed.viewport.overlay.apply(ed.viewport.engine.settings);
      } else { clearInterval(timer); return; }
      model = stored.path;
      say(t('Version reçue de Blender.'), 'success');
    } catch (error) { say(error.message, 'error'); } finally { busy = false; }
  }, PERIOD);
}
