// Recherche de modèles du projet avant d'en créer : find → use → adapte.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { uniqueId } from '../../src/scene-data.js';
import { licenseUsage } from '../../src/asset-licenses.js';
import { listModels, listRecipes, saveModel } from '../scene-files.mjs';
import { importPack, MAX_PACK_BYTES, PACK_SUFFIX } from '../model-packs.mjs';
import { adaptGlb, glbInfo, packGltf, parseGlb } from './glb.mjs';


// Toutes les écritures sont gardées (japonais, chinois, cyrillique…) ; seuls les accents latins sont retirés.
export const normalize = text => String(text ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
  .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
// Chaque groupe : un même objet dit en français et en anglais (les noms des modèles sont souvent en anglais).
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

async function gather(dir) {
  const items = await localItems(dir);
  items.forEach(item => { item.usage ??= licenseUsage(item.license); });
  return items;
}

// Renvoie { results } : les modèles du projet, du plus proche au moins proche.
export async function findAssets(dir, query, { limit = 8, realistic = false } = {}) {
  const wanted = concepts(query);
  if (!wanted.length) throw Object.assign(new Error('Décrivez l’objet cherché (ex. « fauteuil en bois »).'), { status: 400 });
  const items = await gather(dir);
  // Style réaliste : les modèles sans texture passent après les autres.
  if (realistic) items.forEach(item => { item.stylized = !!item.flat; });
  const ranked = items.map(item => ({ ...item, score: score(wanted, item) }))
    .filter(item => item.score > 0 && (item.usage === 'libre' || item.usage === 'attribution')).sort((a, b) => !!a.stylized - !!b.stylized || b.score - a.score);
  const usable = realistic && ranked.some(item => !item.stylized) ? ranked.filter(item => !item.flat) : ranked;
  return { results: usable.slice(0, limit) };
}

async function freeName(dir, stem) {
  return uniqueId(stem, (await listModels(dir)).map(model => model.name.replace(/\.(glb|gltf)$/i, '')));
}

// Rend un résultat de recherche utilisable dans le projet, adapté si demandé. Renvoie { path, info, adapted }.
export async function useAsset(dir, id, { changes = {}, name } = {}) {
  const [kind, ref = ''] = String(id).split(/:(.*)/s);
  if (kind !== 'local') throw new Error(`Identifiant « ${id} » inconnu : reprenez un id renvoyé par find_asset (local:).`);
  let file = ref;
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
  return { path: `content/models/${file}`, info, adapted };
}
