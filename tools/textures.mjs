// Textures des objets 3D : photos livrées (src/assets/pbr), photos Poly Haven (CC0) téléchargées dans
// content/textures, ou motifs fabriqués. Chaque texture : color, et si possible normal et rough.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePng } from '../src/finishes.js';

const BUNDLED = fileURLToPath(new URL('../src/assets/pbr/', import.meta.url));
// Largeur réelle (m) d'une répétition.
const BUNDLED_SIZES = { brick: 1.6, stone: 1.9, planks: 1.6, paint: 1.6, slate: 2.2, tile: 2, snow: 2.5, plaster: 2, bark: 1,
  render: 2, cobble: 2, drystone: 2, ashlar: 1.9, timber: .5, pine: 1, varnish: 1.5, thatch: .54, velvet: .28, hessian: .27 };
const API = 'https://api.polyhaven.com';
const MIME = { webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png' };
export const TEXTURE_NAME = /^[a-z0-9_-]{2,60}$/i;

const folder = (dir, name) => resolve(dir, 'textures', name);
const image = async path => ({ bytes: new Uint8Array(await readFile(path)), mime: MIME[path.split('.').pop()] });

export async function loadTexture(dir, name) {
  if (Object.hasOwn(BUNDLED_SIZES, name)) {
    const map = async kind => image(join(BUNDLED, `${name}-${kind}.webp`));
    return { size: BUNDLED_SIZES[name], color: await map('color'), normal: await map('normal'), rough: await map('rough') };
  }
  const files = await readdir(folder(dir, name)).catch(() => []);
  const pick = kind => files.find(file => file.startsWith(`${kind}.`));
  if (!pick('color')) return null;
  const meta = await readFile(join(folder(dir, name), 'texture.json'), 'utf8').then(JSON.parse).catch(() => ({}));
  const out = { size: meta.size || 1.5 };
  for (const kind of ['color', 'normal', 'rough']) if (pick(kind)) out[kind] = await image(join(folder(dir, name), pick(kind)));
  return out;
}

// Toutes les textures citées par les pièces d'une recette.
export async function recipeTextures(dir, recipe) {
  const out = {};
  for (const name of new Set(recipe.parts.map(part => part.texture).filter(Boolean))) {
    const texture = await loadTexture(dir, name);
    if (!texture) throw Object.assign(new Error(`Texture « ${name} » absente : find_texture pour en télécharger une, ou create_texture pour la fabriquer.`), { status: 400 });
    out[name] = texture;
  }
  return out;
}

export async function localTextures(dir) {
  return [...Object.keys(BUNDLED_SIZES), ...await readdir(resolve(dir, 'textures')).catch(() => [])];
}

async function get(fetcher, url, signal) {
  const address = new URL(url);
  if (address.protocol !== 'https:' || !/(^|\.)polyhaven\.(com|org)$/.test(address.hostname)) throw new Error(`Adresse refusée : ${url}`);
  const response = await fetcher(url, { signal, headers: { 'User-Agent': 'Winterlight-editor' } });
  if (!response.ok) throw new Error(`Poly Haven : erreur ${response.status}`);
  return response;
}

export async function searchTextures(query, { fetcher = fetch, signal, limit = 8 } = {}) {
  const assets = await (await get(fetcher, `${API}/assets?t=textures`, signal)).json();
  const words = String(query).toLowerCase().split(/\W+/).filter(word => word.length > 2);
  return Object.entries(assets).map(([id, asset]) => {
    const text = [id, asset.name, ...(asset.tags ?? []), ...(asset.categories ?? [])].join(' ').toLowerCase();
    return { id, name: asset.name, score: words.filter(word => text.includes(word)).length, downloads: asset.download_count ?? 0 };
  }).filter(item => item.score).sort((a, b) => b.score - a.score || b.downloads - a.downloads).slice(0, limit);
}

export async function downloadTexture(dir, id, { fetcher = fetch, signal } = {}) {
  if (!TEXTURE_NAME.test(id)) throw new Error(`Id de texture invalide : ${id}`);
  if (await loadTexture(dir, id)) return id;
  const files = await (await get(fetcher, `${API}/files/${id}`, signal)).json();
  const wanted = { color: files.Diffuse, normal: files.nor_gl, rough: files.Rough };
  if (!wanted.color?.['1k']?.jpg) throw new Error(`Texture « ${id} » sans image de couleur.`);
  const path = folder(dir, id);
  await mkdir(path, { recursive: true });
  for (const [kind, map] of Object.entries(wanted)) {
    const file = map?.['1k']?.jpg;
    if (!file) continue;
    const bytes = Buffer.from(await (await get(fetcher, file.url, signal)).arrayBuffer());
    if (bytes.length > 8 * 1024 * 1024 || (file.md5 && createHash('md5').update(bytes).digest('hex') !== file.md5)) throw new Error(`Texture « ${id} » : fichier refusé.`);
    await writeFile(join(path, `${kind}.jpg`), bytes);
  }
  await writeFile(join(path, 'texture.json'), JSON.stringify({ source: 'polyhaven', license: 'CC0', size: 1.5 }));
  return id;
}

// Motifs fabriqués, répétables sans raccord visible.
export const PATTERNS = ['stripes', 'checker', 'plaid', 'marble', 'speckle', 'knit'];
const SIDE = 512;
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

export async function createTexture(dir, { name, pattern, colors = [], size = .8 }) {
  if (!TEXTURE_NAME.test(name ?? '')) throw new Error('« name » : lettres, chiffres, tirets.');
  if (!PATTERNS.includes(pattern)) throw new Error(`« pattern » : ${PATTERNS.join(', ')}.`);
  const [a, b, c] = ['#d8cfc0', '#8a3a30', '#f2ede2'].map((fallback, i) => rgb(/^#[0-9a-f]{6}$/i.test(colors[i] ?? '') ? colors[i] : fallback));
  const mix = (x, y, t) => x.map((v, i) => v + (y[i] - v) * t);
  const wave = (value, k) => Math.sin(value / SIDE * Math.PI * 2 * k);
  const noise = (x, y) => { const n = Math.sin((x % SIDE) * 12.9898 + (y % SIDE) * 78.233) * 43758.5453; return n - Math.floor(n); };
  const cell = value => Math.floor(value / (SIDE / 8)) % 2;
  const paint = {
    stripes: x => (cell(x) ? b : a),
    checker: (x, y) => (cell(x) ^ cell(y) ? b : a),
    plaid: (x, y) => { let out = mix(a, b, (cell(x) + cell(y)) * .45); if (x % 128 < 6 || y % 128 < 6) out = mix(out, c, .7); return out; },
    marble: (x, y) => mix(a, b, Math.abs(Math.sin(wave(x, 1) * 2 + wave(y, 2) * 1.5 + wave(x + y, 3) + noise(x >> 2, y >> 2) * .25)) ** 6),
    speckle: (x, y) => mix(a, b, noise(x, y) ** 4),
    knit: (x, y) => mix(a, b, .5 + .5 * Math.sin((x + 8 * Math.abs((y % 32) / 16 - 1)) / 16 * Math.PI))
  }[pattern];
  const pixels = new Uint8Array(SIDE * SIDE * 3);
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const grain = (noise(x, y) - .5) * 10;
    paint(x, y).forEach((v, i) => { pixels[(y * SIDE + x) * 3 + i] = Math.max(0, Math.min(255, Math.round(v + grain))); });
  }
  const path = folder(dir, name);
  await mkdir(path, { recursive: true });
  await writeFile(join(path, 'color.png'), encodePng(pixels, SIDE));
  await writeFile(join(path, 'texture.json'), JSON.stringify({ source: 'fabriquée', pattern, size: Number(size) || .8 }));
  return name;
}
