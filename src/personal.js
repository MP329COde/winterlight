// Personnalisation de la scène : un prénom sur l'étiquette d'un cadeau et une photo dans le cadre
// au mur (ou, sans tableau, dans un petit cadre posé sur le manteau de la cheminée).
// La photo, réduite à 1280 px, est conservée à part (PHOTO_KEY) : les réglages n'en gardent que
// l'identifiant, ce qui allège la synchronisation avec les fenêtres du bureau.
import * as THREE from 'three';

export const PHOTO_KEY = 'winterlight.photo.v1';
export const NAME_MAX = 24;      // un prénom
export const NAMES_MAX = 120;    // tous les prénoms (séparés par des virgules)
export const TAG_STYLES = ['classic', 'kraft', 'white', 'red', 'slate'];

export function cleanName(value) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, NAME_MAX) : '';
}
// « Léa, Tom, Maman » → ['Léa', 'Tom', 'Maman'] : une étiquette par paquet (huit au plus).
export function cleanNames(value) {
  if (typeof value !== 'string') return [];
  return value.replace(/[\u0000-\u001f\u007f<>]/g, '').split(',').map(name => name.trim().slice(0, NAME_MAX)).filter(Boolean).slice(0, 8);
}
// Papier, encre et bordure de chaque style : contraste élevé pour rester lisible de loin et sous flou.
const TAG_LOOKS = {
  classic: { paper: ['#f6ecd8', '#e8d9bb'], ink: '#2b140a', border: 'rgba(150,30,22,.8)', eyelet: '#c9b48c' },
  kraft: { paper: ['#c9a06a', '#b78c55'], ink: '#24140a', border: 'rgba(60,34,14,.75)', eyelet: '#e3cfa6' },
  white: { paper: ['#ffffff', '#efefef'], ink: '#14202a', border: 'rgba(20,32,42,.7)', eyelet: '#b9bec4' },
  red: { paper: ['#b3261e', '#8f1b15'], ink: '#fff6e5', border: 'rgba(255,246,229,.85)', eyelet: '#f0d9a6' },
  slate: { paper: ['#2c3a3f', '#1f2b2f'], ink: '#fff3d6', border: 'rgba(232,184,109,.85)', eyelet: '#e8b86d' }
};

export function storedPhoto(storage = globalThis.localStorage) {
  try {
    const value = storage?.getItem(PHOTO_KEY);
    return typeof value === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(value) ? value : null;
  } catch { return null; }
}

// Réduit et recadre une image choisie par la personne, l'enregistre et renvoie son identifiant.
export async function importPhoto(file, storage = globalThis.localStorage) {
  if (!file || !/^image\//.test(file.type)) throw new Error('Choisissez une image (JPEG, PNG ou WebP).');
  if (file.size > 40 * 1048576) throw new Error('Image trop lourde (40 Mo au plus).');
  let bitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error('Cette image ne peut pas être lue. Essayez une autre photo (JPEG, PNG ou WebP).'); }
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const url = canvas.toDataURL('image/jpeg', .88);
  storage.setItem(PHOTO_KEY, url);
  return Date.now().toString(36);
}

export function removePhoto(storage = globalThis.localStorage) {
  try { storage.removeItem(PHOTO_KEY); } catch { /* stockage indisponible */ }
}

// Étiquette de cadeau : carte en papier crème, bord découpé, œillet et ficelle, prénom à l'encre.
function tagTexture(name, styleId = 'classic') {
  const look = TAG_LOOKS[styleId] ?? TAG_LOOKS.classic;
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 300;
  const ctx = canvas.getContext('2d');
  const paper = ctx.createLinearGradient(0, 0, 512, 300);
  paper.addColorStop(0, look.paper[0]); paper.addColorStop(1, look.paper[1]);
  ctx.fillStyle = paper; ctx.fillRect(0, 0, 512, 300);
  // Grain du papier.
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = `rgba(${Math.random() > .5 ? '120,96,60' : '255,250,240'},${.04 + Math.random() * .05})`;
    ctx.fillRect(Math.random() * 512, Math.random() * 300, 1 + Math.random() * 2, 1);
  }
  ctx.strokeStyle = look.border; ctx.lineWidth = 7;
  ctx.strokeRect(22, 22, 468, 256);
  ctx.fillStyle = look.ink;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let size = 200;
  // Graisse forte : un trait fin disparaît avec le flou de profondeur de champ.
  const font = s => `italic 700 ${s}px "Cormorant Garamond", "Snell Roundhand", "Segoe Script", Georgia, serif`;
  ctx.font = font(size);
  while (ctx.measureText(name).width > 400 && size > 36) { size -= 6; ctx.font = font(size); }
  // Contour de la couleur de l'encre : épaissit le trait pour qu'il survive à la réduction de l'image.
  ctx.strokeStyle = look.ink; ctx.lineWidth = Math.max(3, size / 22); ctx.lineJoin = 'round';
  ctx.strokeText(name, 280, 158);
  ctx.fillText(name, 280, 158);
  // Œillet.
  ctx.fillStyle = look.eyelet; ctx.beginPath(); ctx.arc(62, 150, 18, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#3a2c20'; ctx.beginPath(); ctx.arc(62, 150, 9, 0, Math.PI * 2); ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  return texture;
}

function createTag() {
  const group = new THREE.Group(); group.name = 'gift-tag';
  const shape = new THREE.Shape();
  // Carte à angles coupés côté œillet (forme d'étiquette).
  const w = .11, h = .064, c = .016;
  shape.moveTo(-w / 2 + c, -h / 2); shape.lineTo(w / 2, -h / 2); shape.lineTo(w / 2, h / 2);
  shape.lineTo(-w / 2 + c, h / 2); shape.lineTo(-w / 2, h / 2 - c); shape.lineTo(-w / 2, -h / 2 + c); shape.closePath();
  const geometry = new THREE.ShapeGeometry(shape);
  const uv = geometry.attributes.uv, p = geometry.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5);
  // Légèrement émissive : l'étiquette reste lisible même dans la pénombre d'une scène de nuit ou par-dessus une boucle.
  const material = new THREE.MeshStandardMaterial({ roughness: .86, side: THREE.DoubleSide, emissive: 0xffffff, emissiveIntensity: .6 });
  const card = new THREE.Mesh(geometry, material); card.castShadow = true; card.receiveShadow = true;
  group.add(card);
  const string = new THREE.Mesh(new THREE.CylinderGeometry(.0012, .0012, .07, 5), new THREE.MeshStandardMaterial({ color: 0xc9b48c, roughness: .9 }));
  string.position.set(-w / 2 + .012, .035, -.002); string.rotation.z = -.5; group.add(string);
  return { group, material };
}

// Cadre posé (sans tableau dans la scène) : baguette en bois sombre, verre et pied arrière.
function createStandingFrame() {
  const group = new THREE.Group(); group.name = 'photo-frame';
  const W = .62, H = .47, border = .035;
  const wood = new THREE.MeshStandardMaterial({ color: 0x3b2516, roughness: .55, metalness: .05 });
  for (const [w, h, x, y] of [[W, border, 0, H / 2 - border / 2], [W, border, 0, -H / 2 + border / 2], [border, H, -W / 2 + border / 2, 0], [border, H, W / 2 - border / 2, 0]]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, .018), wood); bar.position.set(x, y, 0); bar.castShadow = true; group.add(bar);
  }
  // Photo légèrement lumineuse : lisible à la lueur des bougies, comme un tirage brillant.
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(W - border * 2, H - border * 2), new THREE.MeshStandardMaterial({ roughness: .5, emissive: 0xffffff, emissiveIntensity: .18 }));
  photo.position.z = .004; photo.name = 'photo-frame-picture'; group.add(photo);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(W - border * 2, H - border * 2), new THREE.MeshPhysicalMaterial({
    color: 0x000000, roughness: .05, clearcoat: 1, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glass.position.z = .009; group.add(glass);
  const leg = new THREE.Mesh(new THREE.BoxGeometry(.05, .24, .01), wood);
  leg.position.set(0, -.06, -.075); leg.rotation.x = -.42; group.add(leg);
  group.rotation.x = -.12;
  return { group, photo };
}

// Recadrage « cover » : la photo remplit la surface sans être déformée.
// Recadrage « cover » de la photo dans un cadre de rapport `aspect`, puis zoom (1 = cadre plein)
// et position (-1 … 1 : bord gauche/bas … bord droit/haut de la marge disponible).
export function coverCrop(ratio, aspect, { zoom = 1, x = 0, y = 0 } = {}) {
  let rx = 1, ry = 1;
  if (ratio > aspect) rx = aspect / ratio; else ry = ratio / aspect;
  const z = Math.max(1, zoom || 1);
  rx /= z; ry /= z;
  const clamp = v => Math.max(-1, Math.min(1, v || 0));
  return { repeat: [rx, ry], offset: [(1 - rx) / 2 * (1 + clamp(x)), (1 - ry) / 2 * (1 + clamp(y))] };
}
let crop = { zoom: 1, x: 0, y: 0 };
function cover(texture, aspect) {
  const image = texture.image;
  const { repeat, offset } = coverCrop(image.width / image.height, aspect, crop);
  texture.repeat.set(...repeat); texture.offset.set(...offset);
  texture.needsUpdate = true;
}

export function createPersonalizer({ storage = globalThis.localStorage } = {}) {
  const tags = [];
  let activeCanvas = null, photoId = '', photoTexture = null, frame = null;
  const loadPhoto = (id, onReady) => {
    if (id === photoId && photoTexture) return photoTexture;
    photoTexture?.dispose(); photoTexture = null; photoId = id;
    const url = id ? storedPhoto(storage) : null;
    if (!url) return null;
    photoTexture = new THREE.TextureLoader().load(url, onReady);
    photoTexture.colorSpace = THREE.SRGBColorSpace; photoTexture.anisotropy = 8;
    return photoTexture;
  };
  return {
    apply(scene, settings, onChange = () => {}) {
      // Une étiquette par prénom, sur les paquets visibles dans l'ordre.
      const names = cleanNames(settings.giftName);
      const styleId = TAG_STYLES.includes(settings.giftTagStyle) ? settings.giftTagStyle : 'classic';
      const gifts = scene.getObjectByName('gifts');
      const boxes = gifts?.children.filter(child => child.visible && child.userData.size) ?? [];
      names.forEach((name, index) => {
        const box = boxes[index];
        if (!box) return;
        const entry = tags[index] ??= createTag();
        if (name !== entry.name || styleId !== entry.style) {
          entry.material.map?.dispose(); entry.material.map = entry.material.emissiveMap = tagTexture(name, styleId); entry.material.needsUpdate = true;
          entry.name = name; entry.style = styleId;
        }
        if (entry.group.parent !== box) {
          const [w, h, d] = box.userData.size;
          box.add(entry.group);
          entry.group.position.set(w * .12, h * .55, d / 2 + .004);
          entry.group.rotation.set(0, 0, -.18 + (index % 2 ? .3 : 0));
          entry.group.scale.setScalar(3); // lisible depuis la caméra fixe, même avec profondeur de champ
        }
        entry.group.visible = true;
      });
      tags.forEach((entry, index) => { if (index >= Math.min(names.length, boxes.length)) entry.group.visible = false; });

      // Photo : toile du tableau, sinon cadre posé sur le manteau.
      const id = typeof settings.framePhoto === 'string' ? settings.framePhoto : '';
      crop = { zoom: settings.framePhotoZoom ?? 1, x: settings.framePhotoX ?? 0, y: settings.framePhotoY ?? 0 };
      const canvas = scene.getObjectByName('painting-canvas');
      activeCanvas = canvas ?? null;
      const hearth = scene.getObjectByName('hearth');
      const ready = texture => { cover(texture, canvas ? canvas.geometry.parameters.width / canvas.geometry.parameters.height : 1.4); onChange(); };
      const texture = id ? loadPhoto(id, ready) : (loadPhoto('', null), null);
      if (canvas) {
        canvas.userData.originalMap ??= canvas.material.map;
        const map = texture ?? canvas.userData.originalMap;
        if (canvas.material.map !== map) { canvas.material.map = map; canvas.material.needsUpdate = true; }
        if (texture?.image) cover(texture, canvas.geometry.parameters.width / canvas.geometry.parameters.height);
      }
      if (!canvas && hearth && texture) {
        frame ??= createStandingFrame();
        if (frame.group.parent !== hearth) { hearth.add(frame.group); frame.group.position.set(.5, 3.96, -2.74); }
        frame.photo.material.map = frame.photo.material.emissiveMap = texture; frame.photo.material.needsUpdate = true;
        if (texture.image) cover(texture, (.62 - .07) / (.47 - .07));
        frame.group.visible = true;
      } else if (frame) frame.group.visible = false;
    },
    // Objets personnalisés à dessiner par-dessus une boucle précalculée (étiquettes, photo du cadre).
    overlayObjects() {
      const list = tags.filter(entry => entry.group.visible && entry.group.parent).map(entry => entry.group);
      if (activeCanvas && activeCanvas.material.map && activeCanvas.userData.originalMap !== activeCanvas.material.map) list.push(activeCanvas);
      if (frame?.group.visible && frame.group.parent) list.push(frame.group);
      return list;
    },
    dispose() { photoTexture?.dispose(); tags.forEach(entry => entry.material.map?.dispose()); }
  };
}
