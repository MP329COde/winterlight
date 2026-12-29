// Recherche de modèles avant d'en créer : projet, bibliothèque partagée (GitHub) et Poly Haven (CC0).
// find → use (télécharge si besoin) → adapte. Chaque source en ligne échoue seule (hors ligne compris).
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { uniqueId } from '../../src/scene-data.js';
import { licenseUsage, usableLicense } from '../../src/asset-licenses.js';
import { listModels, listRecipes, saveModel, MAX_MODEL_BYTES } from '../scene-files.mjs';
import { importPack, MAX_PACK_BYTES, PACK_SUFFIX } from '../model-packs.mjs';
import { DEFAULT_SHARED_REPO } from '../library.mjs';
import { adaptGlb, glbInfo, packGltf, parseGlb } from './glb.mjs';

const POLYHAVEN = 'https://api.polyhaven.com';
const AGENT = { 'User-Agent': 'winterlight-editor' };
const DAY = 86_400_000;

// Toutes les écritures sont gardées (japonais, chinois, cyrillique…) ; seuls les accents latins sont retirés.
export const normalize = text => String(text ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
  .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
// Chaque groupe : un même objet dit en français et en anglais (les catalogues en ligne sont en anglais).
const NOUNS = [
  'canape sofa couch', 'fauteuil armchair', 'chaise chair', 'tabouret stool', 'banc bench', 'table', 'bureau desk', 'lit bed',
  'etagere shelf shelves bookshelf bookcase', 'commode buffet meuble cabinet drawer dresser sideboard', 'armoire wardrobe cupboard',
  'poele stove', 'cheminee fireplace hearth', 'lanterne lantern', 'lampe lamp light', 'lustre chandelier', 'bougie candle',
  'bougeoir chandelier candlestick candleholder', 'horloge pendule clock', 'vase', 'pot planter', 'plante plant', 'livre book',
  'tasse mug cup', 'bol bowl', 'assiette plate', 'bouteille bottle', 'theiere teapot kettle', 'panier basket', 'tonneau barrel',
  'caisse crate box', 'coussin pillow cushion', 'tapis rug carpet', 'miroir mirror', 'cadre tableau frame painting', 'porte door',
  'fenetre window', 'cloture barriere fence', 'rocher pierre rock boulder stone', 'souche stump', 'buche bois-de-chauffage log firewood',
  'sapin pin fir pine', 'arbre tree', 'couronne wreath', 'guirlande garland', 'cadeau gift present', 'luge sled', 'ski', 'bonhomme snowman',
  'traineau sleigh', 'renne cerf reindeer deer', 'chat cat', 'chien dog', 'jouet toy', 'instrument guitare guitar', 'piano',
  'radio', 'television tv', 'telephone phone', 'outil tool', 'hache axe', 'seau bucket', 'echelle ladder', 'parapluie umbrella'
].map(group => group.split(' '));
const MORE = {
  canape: 'sofa couch divano sofá ソファ 沙发 沙發 диван', fauteuil: 'sessel sillon poltrona 肘掛け椅子 扶手椅 кресло', chaise: 'stuhl silla sedia cadeira 椅子 стул',
  table: 'tisch mesa tavolo テーブル 桌子 стол', lit: 'bett cama letto ベッド 床 кровать', etagere: 'regal estante scaffale prateleira 棚 书架 полка',
  commode: 'schrank kommode armario mueble mobile 箪笥 柜子 шкаф', poele: 'ofen estufa stufa fogao ストーブ 炉子 печь', cheminee: 'kamin chimenea camino lareira 暖炉 壁炉 камин',
  lanterne: 'laterne linterna farol lanterna ランタン 灯笼 фонарь', lampe: 'lampara lampada luminaria ランプ 灯 лампа', bougie: 'kerze vela candela ろうそく キャンドル 蜡烛 свеча',
  horloge: 'uhr reloj orologio relogio 時計 时钟 часы', livre: 'buch libro livro 本 书 книга', coussin: 'kissen cojin cuscino almofada クッション 靠垫 подушка',
  tapis: 'teppich alfombra tappeto tapete ラグ 地毯 ковер', miroir: 'spiegel espejo specchio espelho 鏡 镜子 зеркало', buche: 'holzscheit leña legna lenha 薪 木柴 дрова',
  sapin: 'tanne tannenbaum abeto abete pinheiro もみの木 圣诞树 ель', couronne: 'kranz corona ghirlanda coroa リース 花环 венок',
  cadeau: 'geschenk regalo presente プレゼント 礼物 подарок', luge: 'schlitten trineo slitta treno そり 雪橇 санки', banc: 'bank banco panca ベンチ 长椅 скамейка',
  porte: 'tur puerta porta ドア 门 дверь', fenetre: 'fenster ventana finestra janela 窓 窗户 окно', caisse: 'kiste caja cassa caixa 箱 箱子 ящик'
};
for (const group of NOUNS) if (MORE[group[0]]) group.push(...normalize(MORE[group[0]]).split(' '));
// Écritures sans espaces : les noms connus sont repérés à l'intérieur du texte.
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;
const segment = text => (UNSPACED.test(text)
  ? NOUNS.flat().filter(term => UNSPACED.test(term) && text.includes(term)).join(' ') || text : text);
// Qualités qu'une adaptation corrige : elles classent les résultats mais ne suffisent pas à en retenir un.
const QUALITIES = [
  'bois wood wooden', 'metal metallic', 'cuir leather', 'tissu fabric cloth', 'rond round circular', 'carre square',
  'rectangulaire rectangular', 'ancien vintage antique old', 'moderne modern', 'beige', 'blanc white', 'noir black', 'rouge red',
  'vert green', 'bleu blue', 'gris gray grey', 'marron brun brown', 'dore or gold golden', 'bas coffee low', 'mouton sheep boucle',
  'suspendu hanging', 'angle corner', 'noel christmas'
].map(group => group.split(' '));
const IGNORED = new Set('de du des la le les un une et a au aux en pour avec sans d l the of and with for petit petite grand grande small large modele model 3d objet'.split(' '));

const singular = word => (word.length > 3 && /[sx]$/.test(word) ? word.slice(0, -1) : word);
const words = text => normalize(text).split(' ').filter(word => word && !IGNORED.has(word) && !/^\d+$/.test(word));

// Requête → concepts { terms, noun }. Un mot inconnu compte comme un nom d'objet.
export function concepts(query) {
  let text = ` ${words(query).map(singular).join(' ')} `;
  text = text.replace(' table basse ', ' table bas ').replace(' coffee table ', ' table bas ');
  const found = [];
  for (const word of segment(text.trim()).split(' ').filter(Boolean)) {
    const match = list => list.find(group => group.some(term => term === word || singular(term) === word || singular(normalize(term)) === word));
    const noun = match(NOUNS), quality = noun ? null : match(QUALITIES);
    const concept = { key: (noun ?? quality)?.[0] ?? word, terms: noun ?? quality ?? [word], noun: !quality };
    concept.known = !!(noun ?? quality);
    if (!found.some(item => item.key === concept.key)) found.push(concept);
  }
  return found;
}

// 0 si aucun nom d'objet demandé n'apparaît ; sinon noms d'abord, puis qualités et étiquettes.
export function score(wanted, { name = '', tags = '' }) {
  // « Arm Chair » compte aussi comme « armchair ».
  const parts = words(name);
  const main = new Set([...parts, ...parts.slice(1).map((word, i) => parts[i] + word)].map(singular)), extra = new Set(words(tags).map(singular));
  // L'objet doit figurer dans le nom (ou deux notions dans les mots-clés) : une étiquette seule ramène du hors-sujet.
  let total = 0, noun = false, tagged = 0;
  for (const concept of wanted) {
    const hit = set => concept.terms.some(term => set.has(singular(term)));
    const value = hit(main) ? 3 : hit(extra) ? 1 : 0;
    if (value === 3 && concept.noun) noun = true;
    if (value) tagged++;
    total += value * (concept.noun ? 2 : 1);
  }
  return noun || tagged > 1 || !wanted.some(c => c.noun) ? total : 0;
}

async function json(fetcher, url, signal) {
  const response = await fetcher(url, { headers: AGENT, signal: AbortSignal.any([AbortSignal.timeout(15_000), ...(signal ? [signal] : [])]) });
  if (!response.ok) throw new Error(`${new URL(url).hostname} : erreur ${response.status}`);
  return response.json();
}

async function download(fetcher, url, { hosts, max, md5, signal }) {
  const address = new URL(url);
  if (address.protocol !== 'https:' || !hosts.includes(address.hostname)) throw new Error(`Adresse de téléchargement refusée : ${address.hostname}.`);
  const response = await fetcher(url, { headers: AGENT, signal: AbortSignal.any([AbortSignal.timeout(120_000), ...(signal ? [signal] : [])]) });
  if (!response.ok) throw new Error(`Téléchargement impossible (erreur ${response.status}).`);
  if (Number(response.headers?.get('content-length') ?? 0) > max) throw new Error('Fichier trop lourd.');
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > max) throw new Error('Fichier trop lourd.');
  if (md5 && createHash('md5').update(bytes).digest('hex') !== md5) throw new Error('Fichier téléchargé corrompu.');
  return bytes;
}

// --- Index local : origine, licence et mots-clés des modèles récupérés ----------------------
const indexPath = dir => join(dir, 'asset-index.json');
export async function readIndex(dir) {
  try { return JSON.parse(await readFile(indexPath(dir), 'utf8')); } catch { return {}; }
}
export async function remember(dir, file, entry) {
  const index = await readIndex(dir);
  index[file] = { ...index[file], ...entry };
  await mkdir(dir, { recursive: true });
  await writeFile(indexPath(dir), `${JSON.stringify(index, null, 2)}\n`);
}

async function localItems(dir) {
  const [models, recipes, index] = await Promise.all([listModels(dir), listRecipes(dir), readIndex(dir)]);
  // Dimensions réelles : sans elles, l'assistant pose des meubles démesurés.
  const sizes = new Map(await Promise.all(models.filter(model => /\.glb$/i.test(model.name)).map(async model => {
    try { return [model.name, `, ${glbInfo(await readFile(join(dir, 'models', model.name))).size.map(v => v.toFixed(2)).join(' × ')} m`]; }
    catch { return [model.name, '']; }
  })));
  // Sans aucune image, un modèle n'a que des aplats : peu réaliste.
  const flat = new Set((await Promise.all(models.filter(model => /\.glb$/i.test(model.name)).map(async model => {
    try { return parseGlb(await readFile(join(dir, 'models', model.name))).json.images?.length ? null : model.name; }
    catch { return null; }
  }))).filter(Boolean));
  return models.map(model => {
    const stem = model.name.replace(/\.(glb|gltf)$/i, '');
    const recipe = recipes.find(item => item.id === stem && !item.error), known = index[model.name];
    return { id: `local:${model.name}`, source: recipe ? 'projet (modifiable)' : 'projet', name: recipe?.name.fr ?? known?.name ?? stem,
      // Sans origine enregistrée, le modèle a été fait ou importé par l'auteur du projet.
      license: known?.license ?? '', usage: known?.license ? licenseUsage(known.license) : 'libre',
      tags: `${stem} ${known?.tags ?? ''}`, flat: flat.has(model.name), detail: `${model.path}${sizes.get(model.name) ?? ''}${flat.has(model.name) ? ', sans texture' : ''}` };
  });
}

async function sharedItems(fetcher, signal) {
  const repo = process.env.WINTERLIGHT_SHARED_LIBRARY || DEFAULT_SHARED_REPO;
  const releases = await json(fetcher, `https://api.github.com/repos/${repo}/releases?per_page=100`, signal);
  return releases.filter(release => !release.draft && release.assets?.some(asset => asset.name.endsWith(PACK_SUFFIX))).map(release => {
    let meta = {};
    try { meta = JSON.parse(/<!--\s*winterlight-pack\s*([\s\S]*?)-->/.exec(release.body || '')[1]); } catch { /* notes libres */ }
    return { id: `lib:${release.tag_name}`, source: 'bibliothèque en ligne', name: meta.name ?? release.name ?? release.tag_name,
      tags: `${release.tag_name} ${(release.body || '').replace(/<!--[\s\S]*?-->/g, '').slice(0, 400)} ${[meta.contents ?? []].flat().join(' ')}`,
      // Les propositions à la bibliothèque sont en CC BY ou CC0 (tools/library-rules.mjs).
      license: String(meta.license ?? 'CC-BY-4.0 ou CC0-1.0').slice(0, 60),
      detail: `bibliothèque de ${meta.items ?? '?'} élément(s)`, release };
  });
}

const catalogs = new Map();
const cacheFile = () => process.env.WINTERLIGHT_ASSET_CACHE || join(homedir(), '.winterlight', 'polyhaven-models.json');

async function polyhavenCatalog(fetcher, signal) {
  const path = cacheFile();
  const cached = catalogs.get(path);
  if (cached && Date.now() - cached.date < DAY) return cached.assets;
  let stored = null;
  try { stored = JSON.parse(await readFile(path, 'utf8')); } catch { /* pas de cache */ }
  if (!stored || Date.now() - stored.date > DAY) {
    try {
      stored = { date: Date.now(), assets: await json(fetcher, `${POLYHAVEN}/assets?type=models`, signal) };
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, JSON.stringify(stored));
    } catch (error) { if (!stored) throw error; }
  }
  catalogs.set(path, stored);
  return stored.assets;
}

async function polyhavenItems(fetcher, signal) {
  return Object.entries(await polyhavenCatalog(fetcher, signal)).map(([slug, asset]) => ({
    id: `ph:${slug}`, source: 'Poly Haven (CC0, photoréaliste)', name: asset.name ?? slug,
    tags: [slug.replace(/_/g, ' '), ...(asset.tags ?? []), ...(asset.categories ?? [])].join(' '),
    thumbnail: `https://cdn.polyhaven.com/asset_img/thumbs/${slug}.png?width=256&height=256`, license: 'CC0',
    detail: asset.dimensions ? `${asset.dimensions.map(v => (v / 1000).toFixed(2)).join(' × ')} m` : '' }));
}

// --- Open Source 3D Assets (ToxSam, CC0) : registre JSON sur GitHub, un .glb par objet ------------
const OPEN3D = 'https://raw.githubusercontent.com/ToxSam/open-source-3D-assets/main/data';
const open3dFile = () => `${cacheFile().replace(/\.json$/, '')}-open3d.json`;

async function open3dCatalog(fetcher, signal) {
  const path = open3dFile();
  if (catalogs.has(path) && Date.now() - catalogs.get(path).date < DAY) return catalogs.get(path).assets;
  let stored = null;
  try { stored = JSON.parse(await readFile(path, 'utf8')); } catch { /* pas de cache */ }
  if (!stored || Date.now() - stored.date > DAY) {
    try {
      const projects = (await json(fetcher, `${OPEN3D}/projects.json`, signal))
        .filter(project => project.is_public && project.license === 'CC0' && /^assets\/[\w-]+\.json$/.test(project.asset_data_file));
      const lists = await Promise.all(projects.map(project => json(fetcher, `${OPEN3D}/${project.asset_data_file}`, signal).catch(() => [])));
      const assets = lists.flat().filter(asset => asset.format === 'GLB' && asset.model_file_url?.startsWith('https://raw.githubusercontent.com/'))
        .map(asset => ({ id: asset.id, name: String(asset.name).replace(/_/g, ' '), url: asset.model_file_url, thumbnail: asset.thumbnail_url ?? null,
          tags: [asset.project_id, ...(asset.metadata?.attributes ?? []).map(item => item.value)].join(' ') }));
      if (!assets.length) throw new Error('catalogue vide');
      stored = { date: Date.now(), assets };
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, JSON.stringify(stored));
    } catch (error) { if (!stored) throw error; }
  }
  catalogs.set(path, stored);
  return stored.assets;
}

async function open3dItems(fetcher, signal) {
  return (await open3dCatalog(fetcher, signal)).map(asset => ({ id: `os3a:${asset.id}`, source: 'Open Source 3D Assets (CC0, stylisé)',
    name: asset.name, tags: asset.tags, thumbnail: asset.thumbnail, license: 'CC0', detail: '', url: asset.url }));
}

// --- Catalogues ajoutés par l'utilisateur : { "name", "assets": [{ "name", "url" (.glb), "tags", "license", "thumbnail" }] }
const hashId = url => createHash('sha256').update(url).digest('hex').slice(0, 12);
async function catalogItems(fetcher, address, signal) {
  const host = new URL(address);
  if (host.protocol !== 'https:') throw new Error('adresse https attendue');
  const data = await json(fetcher, address, signal);
  return (data.assets ?? []).slice(0, 20_000).flatMap(asset => {
    let url;
    try { url = new URL(asset.url, address); } catch { return []; }
    // Les modèles doivent venir du même hôte que leur catalogue.
    if (url.protocol !== 'https:' || url.hostname !== host.hostname || !/\.glb$/i.test(url.pathname)) return [];
    return [{ id: `cat:${hashId(url.href)}`, source: String(data.name ?? host.hostname).slice(0, 60), name: String(asset.name ?? '').slice(0, 80),
      tags: [asset.tags ?? []].flat().join(' '), license: String(asset.license ?? 'non précisée').slice(0, 60),
      thumbnail: typeof asset.thumbnail === 'string' && asset.thumbnail.startsWith('https://') ? asset.thumbnail : null,
      detail: asset.author ? `par ${String(asset.author).slice(0, 60)}` : '', author: String(asset.author ?? '').slice(0, 60), url: url.href }];
  });
}

export const SOURCES = [['project', 'Ce projet'], ['shared', 'Bibliothèque partagée'], ['polyhaven', 'Poly Haven'], ['open3d', 'Open Source 3D Assets'], ['custom', 'Mes catalogues']];

// Listes par source, dans l'ordre de préférence ; une source en panne n'arrête pas les autres.
async function gather(dir, { online, fetcher, signal, libraries = [], only }) {
  const errors = [];
  const source = (key, label, load) => {
    if ((only && only !== key) || (key !== 'project' && !online)) return [];
    return load().catch(error => { errors.push(`${label} injoignable (${error.message})`); return []; });
  };
  const lists = await Promise.all([
    source('project', 'Projet', () => localItems(dir)),
    source('shared', 'Bibliothèque en ligne', () => sharedItems(fetcher, signal)),
    source('polyhaven', 'Poly Haven', () => polyhavenItems(fetcher, signal)),
    source('open3d', 'Open Source 3D Assets', () => open3dItems(fetcher, signal)),
    ...libraries.map(address => source('custom', address, () => catalogItems(fetcher, address, signal)))
  ]);
  lists.forEach(list => list.forEach(item => { item.usage ??= licenseUsage(item.license); }));
  return { lists, errors };
}

// Parcours du menu « Bibliothèques 3D » : tout, ou filtré par la recherche.
// license : 'compatible' (défaut), 'libre' (rien à citer) ou 'all' (les autres sont montrées, non ajoutables).
export async function browseAssets(dir, { query = '', source: only, license = 'compatible', offset = 0, limit = 48, fetcher = fetch, signal, libraries } = {}) {
  const { lists, errors } = await gather(dir, { online: true, fetcher, signal, libraries, only });
  const all = lists.flat();
  let items = license === 'all' ? all : all.filter(item => license === 'libre' ? item.usage === 'libre' : item.usage === 'libre' || item.usage === 'attribution');
  if (query.trim()) {
    const wanted = concepts(query);
    items = items.map(item => ({ item, value: score(wanted, item) })).filter(entry => entry.value > 0).sort((a, b) => b.value - a.value).map(entry => entry.item);
  }
  // Sans recherche ni source choisie, les modèles illustrés d'abord.
  else if (!only) items = [...items].sort((a, b) => !!b.thumbnail - !!a.thumbnail);
  // hidden : modèles écartés par le filtre de licence, avant la recherche.
  return { total: items.length, hidden: license === 'all' ? 0 : all.length - all.filter(item => license === 'libre' ? item.usage === 'libre' : item.usage === 'libre' || item.usage === 'attribution').length, errors, items: items.slice(offset, offset + limit).map(({ release, url, tags, rank, ...item }) => item) };
}

// online : false pour ne chercher que dans le projet. Renvoie { results, errors }.
export async function findAssets(dir, query, { online = true, fetcher = fetch, signal, limit = 8, libraries, realistic = false } = {}) {
  const wanted = concepts(query);
  if (!wanted.length) throw Object.assign(new Error('Décrivez l’objet cherché (ex. « fauteuil en bois »).'), { status: 400 });
  const { lists, errors } = await gather(dir, { online, fetcher, signal, libraries });
  // Style réaliste : les modèles stylisés passent après les photoréalistes.
  if (realistic) lists.forEach(list => list.forEach(item => { item.stylized = item.id.startsWith('os3a:') || !!item.flat; }));
  // À score égal : projet, puis bibliothèque partagée, puis Poly Haven.
  const ranked = lists.flatMap((list, rank) => list.map(item => ({ ...item, rank, score: score(wanted, item) })))
    .filter(item => item.score > 0 && (item.usage === 'libre' || item.usage === 'attribution')).sort((a, b) => !!a.stylized - !!b.stylized || b.score - a.score || a.rank - b.rank);
  const usable = realistic && ranked.some(item => !item.stylized) ? ranked.filter(item => !item.flat) : ranked;
  const local = usable.filter(item => item.rank === 0).slice(0, limit);
  const remote = usable.filter(item => item.rank > 0).slice(0, Math.max(4, limit - local.length));
  return { results: [...local, ...remote].sort((a, b) => !!a.stylized - !!b.stylized || b.score - a.score || a.rank - b.rank), errors };
}

async function freeName(dir, stem) {
  return uniqueId(stem, (await listModels(dir)).map(model => model.name.replace(/\.(glb|gltf)$/i, '')));
}

async function fromPolyhaven(dir, slug, { fetcher, signal, resolution = '1k' }) {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(slug)) throw new Error(`Identifiant Poly Haven invalide : « ${slug} ».`);
  const index = await readIndex(dir);
  const known = Object.keys(index).find(file => index[file].origin === `ph:${slug}`);
  if (known && existsSync(join(dir, 'models', known))) return { file: known, fresh: false };
  const files = await json(fetcher, `${POLYHAVEN}/files/${slug}`, signal);
  const entry = (files.gltf?.[resolution] ?? files.gltf?.['1k'])?.gltf;
  if (!entry) throw new Error(`Pas de modèle glTF pour « ${slug} ».`);
  const limits = { hosts: ['dl.polyhaven.org'], max: MAX_MODEL_BYTES, signal };
  const source = JSON.parse((await download(fetcher, entry.url, { ...limits, md5: entry.md5 })).toString('utf8'));
  const parts = new Map(await Promise.all(Object.entries(entry.include ?? {}).map(async ([uri, item]) =>
    [uri, await download(fetcher, item.url, { ...limits, md5: item.md5 })])));
  const asset = (await polyhavenCatalog(fetcher, signal).catch(() => ({})))[slug] ?? {};
  const stem = await freeName(dir, `ph-${slug.replace(/_/g, '-')}`);
  const saved = await saveModel(dir, `${stem}.glb`, packGltf(source, parts));
  await remember(dir, saved.name, { origin: `ph:${slug}`, name: asset.name ?? slug, license: 'CC0 (Poly Haven)',
    tags: [...(asset.tags ?? []), ...(asset.categories ?? [])].join(' ') });
  return { file: saved.name, fresh: true };
}

// Modèle .glb d'un registre ou d'un catalogue : téléchargé une seule fois.
async function fromCatalog(dir, id, items, { fetcher, signal }) {
  const index = await readIndex(dir);
  const known = Object.keys(index).find(file => index[file].origin === id);
  if (known && existsSync(join(dir, 'models', known))) return { file: known, fresh: false };
  const item = items.find(entry => entry.id === id);
  if (!item) throw new Error(`Modèle « ${id} » introuvable : reprenez un id renvoyé par find_asset.`);
  if (!usableLicense(item.license)) throw new Error(`« ${item.name} » : licence « ${item.license} » incompatible avec le projet, modèle non téléchargé.`);
  const bytes = await download(fetcher, item.url, { hosts: [new URL(item.url).hostname], max: MAX_MODEL_BYTES, signal });
  glbInfo(bytes); // refuse ce qui n'est pas un glTF binaire
  const stem = await freeName(dir, normalize(item.name).replace(/ /g, '-').slice(0, 50) || 'modele');
  const saved = await saveModel(dir, `${stem}.glb`, bytes);
  await remember(dir, saved.name, { origin: id, name: item.name, license: item.license, tags: item.tags,
    ...(item.author ? { author: item.author } : {}), url: item.url });
  return { file: saved.name, fresh: true };
}

async function fromSharedLibrary(dir, tag, { fetcher, signal }) {
  if (!/^pack-[a-z0-9-]+$/.test(tag)) throw new Error(`Étiquette de bibliothèque invalide : « ${tag} ».`);
  const item = (await sharedItems(fetcher, signal)).find(entry => entry.id === `lib:${tag}`);
  if (!item) throw new Error(`Bibliothèque « ${tag} » introuvable en ligne.`);
  const asset = item.release.assets.find(entry => entry.name.endsWith(PACK_SUFFIX));
  const bytes = await download(fetcher, asset.browser_download_url, { hosts: ['github.com'], max: MAX_PACK_BYTES, signal });
  // importPack vérifie empreintes et contenu ; un fichier différent déjà présent est conservé.
  const result = await importPack(dir, JSON.parse(bytes.toString('utf8')));
  const models = result.written.filter(path => /^models\/.+\.(glb|gltf)$/i.test(path)).map(path => path.slice(7));
  return { models, name: result.name, written: result.written, kept: result.kept };
}

// Rend un résultat de recherche utilisable dans le projet, adapté si demandé.
// Renvoie { path, info, downloaded, adapted, others } ; « others » : autres modèles de la bibliothèque.
export async function useAsset(dir, id, { changes = {}, name, fetcher = fetch, signal, resolution, file: wantedFile, libraries = [] } = {}) {
  const [kind, ref = ''] = String(id).split(/:(.*)/s);
  let file, downloaded = false, others = [];
  if (kind === 'local') file = ref;
  else if (kind === 'ph') ({ file, fresh: downloaded } = await fromPolyhaven(dir, ref, { fetcher, signal, resolution }));
  else if (kind === 'os3a') ({ file, fresh: downloaded } = await fromCatalog(dir, id, await open3dItems(fetcher, signal), { fetcher, signal }));
  else if (kind === 'cat') {
    const items = (await Promise.all(libraries.map(address => catalogItems(fetcher, address, signal).catch(() => [])))).flat();
    ({ file, fresh: downloaded } = await fromCatalog(dir, id, items, { fetcher, signal }));
  } else if (kind === 'lib') {
    const pack = await fromSharedLibrary(dir, ref, { fetcher, signal });
    const present = pack.models.length ? pack.models : pack.kept.filter(path => path.startsWith('models/')).map(path => path.slice(7));
    file = present.includes(wantedFile) ? wantedFile : present[0];
    if (!file) throw new Error(`« ${pack.name} » est installée mais ne contient pas de nouveau modèle 3D : utilisez find_asset.`);
    others = present.filter(item => item !== file);
    downloaded = true;
  } else throw new Error(`Identifiant « ${id} » inconnu : reprenez un id renvoyé par find_asset (local:, ph:, os3a:, cat: ou lib:).`);
  if (!(await listModels(dir)).some(model => model.name === file)) throw new Error(`Modèle « ${file} » absent du projet : utilisez find_asset.`);

  const adapted = ['color', 'tint', 'roughness', 'metalness', 'size', 'height'].some(key => changes[key] !== undefined && changes[key] !== null);
  if (adapted) {
    if (!/\.glb$/i.test(file)) throw new Error('Seuls les modèles .glb peuvent être adaptés.');
    const bytes = adaptGlb(await readFile(join(dir, 'models', file)), changes);
    const stem = await freeName(dir, name || `${file.replace(/\.glb$/i, '')}-adapte`);
    const origin = (await readIndex(dir))[file];
    file = (await saveModel(dir, `${stem}.glb`, bytes)).name;
    await remember(dir, file, { ...(origin ? { license: origin.license, tags: origin.tags, ...(origin.author ? { author: origin.author } : {}) } : {}), name: name || stem });
  }
  const info = /\.glb$/i.test(file) ? glbInfo(await readFile(join(dir, 'models', file))) : null;
  return { path: `content/models/${file}`, info, downloaded, adapted, others };
}
