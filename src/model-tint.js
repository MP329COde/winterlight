// Teinte d'un modèle 3D importé, partie par partie (une partie = une matière du fichier) : la couleur
// change, le grain, les plis et le relief de la texture restent.
import * as THREE from 'three';

export function modelParts(root) {
  const parts = new Map();
  root.traverse(mesh => {
    if (!mesh.isMesh || Array.isArray(mesh.material) || !mesh.material.color) return;
    let part = parts.get(mesh.material);
    if (!part) parts.set(mesh.material, part = { material: mesh.material, name: mesh.material.name, meshes: [], size: 0 });
    part.meshes.push(mesh);
    part.size += (mesh.geometry.index ?? mesh.geometry.attributes.position).count;
  });
  return [...parts.values()];
}

const toLinear = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
const toSrgb = v => v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055;

// Image d'une texture que le canevas sait dessiner : les matières calculées par l'application sont des
// tableaux de pixels RVBA ; tout autre format est laissé de côté.
function drawable(image) {
  if (!image?.data) return image instanceof HTMLImageElement || image instanceof HTMLCanvasElement || image instanceof ImageBitmap ? image : null;
  if (image.data.length !== image.width * image.height * 4 || !(image.data instanceof Uint8Array || image.data instanceof Uint8ClampedArray)) return null;
  const canvas = document.createElement('canvas');
  canvas.width = image.width; canvas.height = image.height;
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
  return canvas;
}

// Pixels sRGB d'une texture réduite, ou null hors navigateur.
function pixels(image, size) {
  if (typeof document === 'undefined' || !image?.width) return null;
  const source = drawable(image);
  if (!source) return null;
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(size, image.width); canvas.height = Math.min(size, image.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { canvas, ctx, data };
}

// Couleur qu'on voit d'une partie, en « #rrggbb » : moyenne de sa texture multipliée par sa couleur.
export function shadeOf(material) {
  const mean = [1, 1, 1], read = material.map && pixels(material.map.image, 32);
  if (read) {
    const d = read.data.data;
    for (let k = 0; k < 3; k++) { let sum = 0; for (let i = k; i < d.length; i += 4) sum += toLinear(d[i] / 255); mean[k] = sum / (d.length / 4); }
  }
  const rgb = [material.color.r, material.color.g, material.color.b].map((v, k) => Math.round(255 * toSrgb(Math.min(1, v * mean[k]))));
  return `#${rgb.map(v => v.toString(16).padStart(2, '0')).join('')}`;
}

// Copie de la matière dans la couleur demandée. La texture est ramenée à sa seule clarté, puis la
// couleur est réglée pour que la moyenne soit exactement celle choisie.
export function recolor(material, hex) {
  const copy = material.clone();
  copy.color.set(hex);
  const read = material.map && pixels(material.map.image, 1024);
  if (!read) return copy;
  const d = read.data.data, light = new Float32Array(d.length / 4);
  let sum = 0, max = 0;
  for (let i = 0; i < light.length; i++) {
    const v = .2126 * toLinear(d[4 * i] / 255) + .7152 * toLinear(d[4 * i + 1] / 255) + .0722 * toLinear(d[4 * i + 2] / 255);
    light[i] = v; sum += v; max = Math.max(max, v);
  }
  if (!sum) return copy;
  for (let i = 0; i < light.length; i++) d[4 * i] = d[4 * i + 1] = d[4 * i + 2] = Math.round(255 * toSrgb(light[i] / max));
  read.ctx.putImageData(read.data, 0, 0);
  const map = new THREE.CanvasTexture(read.canvas), old = material.map;
  for (const key of ['wrapS', 'wrapT', 'flipY', 'channel', 'anisotropy', 'colorSpace', 'magFilter', 'minFilter']) map[key] = old[key];
  map.repeat.copy(old.repeat); map.offset.copy(old.offset); map.rotation = old.rotation; map.center.copy(old.center);
  copy.map = map;
  copy.color.multiplyScalar(max / (sum / light.length));
  return copy;
}
