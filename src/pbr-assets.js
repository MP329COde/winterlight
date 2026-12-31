// Matériaux photographiques (src/assets/pbr, Poly Haven CC0) : couleur, relief et rugosité. Les uv des
// géométries sont mises à l'échelle en mètres (worldUv) pour que briques et planches gardent leur taille.
// Sans Vite (tests Node), les matériaux se réduisent à leur couleur.
import * as THREE from 'three';
import { enhanceMaterial } from './materials.js';
import { breakRepeat } from './texture-repeat.js';

const files = import.meta.env
  ? import.meta.glob('./assets/pbr/*.webp', { eager: true, query: '?url&no-inline', import: 'default' }) : {};
const images = new Map();

// Largeur réelle (m) couverte par une répétition, et couleur de repli.
export const PBR = {
  brick: { size: 1.6, color: '#9a5a48' }, stone: { size: 1.9, color: '#8a847a' }, planks: { size: 1.6, color: '#7a5436' },
  paint: { size: 1.6, color: '#c8c2b4' }, slate: { size: 2.2, color: '#4a4c54' }, tile: { size: 2, color: '#8a4a34' },
  snow: { size: 2.5, color: '#eef3fa' }, plaster: { size: 2, color: '#d8d2c4' }, bark: { size: 1, color: '#5a4434' },
  render: { size: 2, color: '#d6cfc0' }, cobble: { size: 2, color: '#77736d' }, drystone: { size: 2, color: '#7f7a70' },
  ashlar: { size: 1.9, color: '#8b877f' }, timber: { size: .5, color: '#8a6a4a' }, pine: { size: 1, color: '#8c6844' },
  varnish: { size: 1.5, color: '#7a4a2a' }, thatch: { size: .54, color: '#6e675a' }, velvet: { size: .28, color: '#c8c8c8' },
  hessian: { size: .27, color: '#a58c66' }, siding: { size: 1.7, color: '#a89c70' }, parquet: { size: 2.4, color: '#9c7050' },
  // Versions neutres (grises, moyenne connue) du vernis et de la peinture, à teindre : relief de l'original.
  veneer: { size: 1.5, color: '#ffffff', relief: 'varnish' }, enamel: { size: 1.6, color: '#ffffff', relief: 'paint' }
};
// Réflectance moyenne (linéaire) des photos : les diviser rend exactement la couleur demandée.
const MEANS = { timber: [.153, .129, .101], pine: [.334, .249, .16], veneer: [.49, .49, .49], enamel: [.5, .5, .5],
  bark: [.123, .102, .059], planks: [.121, .075, .044], stone: [.252, .182, .112], plaster: [.498, .492, .454], snow: [.729, .741, .788],
  siding: [.314, .255, .14], parquet: [.33, .199, .113] };

// Matériau photographique dont la couleur moyenne est hex : la photo n'apporte que le veinage et l'usure.
export function dyedMaterial(context, name, hex, options = {}) {
  const material = plainMaterial(context, name, options), mean = MEANS[name];
  material.color.set(hex);
  if (material.map) { material.color.r /= mean[0]; material.color.g /= mean[1]; material.color.b /= mean[2]; }
  return material;
}

function load(context, url, srgbColor) {
  let image = images.get(url);
  if (!image) { image = new THREE.TextureLoader().loadAsync(url); images.set(url, image); }
  const texture = new THREE.Texture();
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.anisotropy = 8;
  if (srgbColor) texture.colorSpace = THREE.SRGBColorSpace;
  // Source partagée : une seule image par fichier sur la carte graphique. Seule la version de la texture
  // avance : needsUpdate marquerait aussi l'image, renvoyée alors en entier à chaque nouvelle matière.
  const ready = image.then(loaded => { texture.source = loaded.source; texture.version++; context?.onLoad?.(); })
    .catch(error => { images.delete(url); console.error(`Texture illisible ${url} : ${error.message}`); });
  context?.textures?.pending?.add(ready);
  ready.finally(() => context?.textures?.pending?.delete(ready));
  return texture;
}

// tint : teinte multipliée sur la photo (blanc : couleurs d'origine).
// La neige reçoit toujours son optique (paillettes, diffusion), avec ou sans photo.
export function photoMaterial(context, name, options) {
  const material = plainMaterial(context, name, options);
  return name === 'snow' ? enhanceMaterial(material, { glints: .8 }) : material;
}
function plainMaterial(context, name, { tint = '#ffffff', roughness = 1, normal = 1, ...options } = {}) {
  const spec = PBR[name], url = kind => files[`./assets/pbr/${kind === 'color' ? name : spec.relief ?? name}-${kind}.webp`];
  if (!url('color')) {
    return new THREE.MeshStandardMaterial({ color: new THREE.Color(spec.color).multiply(new THREE.Color(tint)), roughness: .85, ...options });
  }
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(tint), map: load(context, url('color'), true), normalMap: load(context, url('normal')),
    roughnessMap: load(context, url('rough')), roughness, normalScale: new THREE.Vector2(normal, normal), ...options
  });
  return GRAINED.has(name) ? breakRepeat(material) : material;
}
// Bois à un seul fil, répétés court : leurs nœuds se voyaient en grille.
const GRAINED = new Set(['timber', 'pine']);

// Projection par face : uv = position en mètres / taille d'une répétition.
export function worldUv(geometry, name) {
  const size = PBR[name].size, position = geometry.attributes.position, normal = geometry.attributes.normal;
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i)), nz = Math.abs(normal.getZ(i));
    const [u, v] = ny >= nx && ny >= nz ? [x, z] : nx >= nz ? [z, y] : [x, y];
    uv[i * 2] = u / size; uv[i * 2 + 1] = v / size;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

export const photoBox = (name, w, h, d) => worldUv(new THREE.BoxGeometry(w, h, d), name);

// Couche de neige : dalle arrondie, bosselée et débordante, au relief déterministe.
export function snowSlab(width, depth, thickness, seed = 1) {
  const geometry = new THREE.BoxGeometry(width, thickness, depth, Math.max(4, Math.ceil(width * 14)), 3, Math.max(4, Math.ceil(depth * 14)));
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const edge = Math.min(1, Math.min(width / 2 - Math.abs(x), depth / 2 - Math.abs(z)) / (thickness * 1.4));
    const round = Math.sqrt(Math.max(0, 1 - (1 - edge) ** 2));
    const lumps = .5 * Math.sin(x * 5.3 + seed) * Math.sin(z * 4.1 + seed * 2) + .3 * Math.sin(x * 13 + z * 11 + seed);
    p.setY(i, y > 0 ? -thickness / 2 + thickness * (.25 + .75 * round) * (1 + .45 * lumps) : y);
  }
  geometry.computeVertexNormals();
  // Projection par le dessus partout : le grain reste continu entre le plat et les bords arrondis.
  const uv = geometry.attributes.uv, size = PBR.snow.size;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / size + seed * .37, (p.getZ(i) + p.getY(i) * .6) / size + seed * .21);
  return geometry;
}

// Maillages reconstruits d'une photo : un matériau nommé « pbr:matière:#teinte[:v] » (veinage vertical avec
// « v ») reçoit la photo de la matière, teintée à la couleur relevée. null si le nom n'en demande pas.
export function namedMaterial(context, name) {
  const [, kind, hex, turn] = /^pbr:(\w+):(#[0-9a-f]{6})(:v)?$/i.exec(name ?? '') ?? [];
  if (!kind || !PBR[kind] || !MEANS[kind]) return null;
  return { kind, turn: !!turn, material: dyedMaterial(context, kind, hex, { side: THREE.DoubleSide, normal: 1.2 }) };
}
// uv en mètres recalculés par face, tournés d'un quart de tour pour les lames dressées.
export function namedUv(geometry, { kind, turn }) {
  worldUv(geometry, kind);
  if (!turn) return geometry;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
  return geometry;
}
