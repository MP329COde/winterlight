// Exécute les outils des IA. Éditeur ouvert : les modifications passent par lui (visibles et annulables).
// Sinon : lecture et écriture directe des fichiers de content/.
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { TOOLS, TOOL_NAMES } from '../../src/ai/tools.js';
import { SCENE_OPERATIONS, applyOperation, describeScene } from '../../src/ai/scene-ops.js';
import { TEXTURES } from '../../src/scene-data.js';
import { briefText, normalizeBrief } from '../../src/ai/brief.js';
import { GROUPS, planFurnish } from '../../src/ai/furnish.js';
import { BASE_LABELS, ELEMENT_TYPES, ID_PATTERN, createSceneData, isBaseId, uniqueId } from '../../src/scene-data.js';
import { defaults, validateSettings } from '../../src/settings.js';
import { COMPONENT_FAMILIES } from '../../src/component-models.js';
import { MAX_MODEL_BYTES, listComponents, listModels, listScenes, listTrees, listRecipes, readRecipe, readScene, saveComponent, saveModel, saveRecipe, saveScene, saveTree } from '../scene-files.mjs';
import { EXTRA } from './extra-tools.mjs';
import { WEATHER_PRESETS } from '../../src/editor/weather-mix.js';
import { recipeFromElements } from '../../src/editor/arrange.js';
import { verifyElements } from '../../src/ai/verify.js';
import { availableItems, exportPack, importPack, listLibraries, saveLibrary, MAX_PACK_BYTES, PACK_SUFFIX } from '../model-packs.mjs';
import { recipeStats } from '../../src/model-parts.js';
import { blenderStatus, buildModel, ensureBlender } from './blender.mjs';
import { concepts, findAssets, useAsset } from './assets.mjs';
import { repairParts } from './repair.mjs';
import { createTexture, downloadTexture, localTextures, searchTextures } from '../textures.mjs';
import { mergedKinds, planRoom, seatYaw } from '../../src/ai/room.js';
import { isStructure } from '../../src/ai/steps.js';
import { arrangeCopies, checkLayout, placeElement } from '../../src/ai/layout.js';
import { composeScene, footprint } from '../../src/ai/compose.js';
import { describeLight, planFixes } from '../../src/ai/fix.js';
import { scatterElements } from '../../src/editor/scatter.js';
import { imageSize, placeFromPhoto } from './photo.mjs';
import { makeView, measureRoom, normalizeBox, projectBox } from '../../src/ai/photo-layout.js';
import { buildObject, kindOf } from '../../src/ai/objects.js';
import { sculpt } from '../../src/ai/sculpt.js';
import { allow, newPipeline, pass, record, review, skip, stageOf } from '../../src/ai/stages.js';
import { describeVolumes, facadesOf, glazingFrom, houseModel, shellModel, zonesOf } from '../../src/ai/house-model.js';
import { runSurvey } from '../../src/ai/survey.js';
import { perspectiveOverlay, rebuild, rebuildRoom } from './rebuild.mjs';
import { withDistances } from './depth.mjs';
import { calibrate } from '../../src/ai/calibrate.js';
import { HOUSE_GUIDE, planFromArgs } from '../../src/house/ai-schema.js';
import { meshesToGlb } from '../../src/ai/mesh-glb.js';
import { waterOutline } from '../../src/props-lake.js';
import { decompose } from '../../src/ai/decompose.js';
import { makeFaithful } from '../../src/ai/faithful.js';
import { chat } from './providers.mjs';
import { activeProvider } from './config.mjs';
import { asPoints, loupeItems, movePoints, snapDrawing, weakSegments, decksFrom, garlandsFrom, interiorFrom, lakeFrom, makeDrawingView, cameraFrom, mergePlan, sketch, thingsFrom, treesFrom } from '../../src/ai/drawing.js';
import { snapPath } from '../../src/ai/snap.js';
import { forestSpecs, lakeSpec, planExterior, shorePiece } from '../../src/ai/architecture.js';
import { inZone, planCleanup } from '../../src/ai/optimize.js';
import { BULB_COLORS, planGarland, roofPoints } from '../../src/ai/garland.js';
import { ARCHITECTURES } from '../../src/props-houses.js';
import { BLINKS } from '../../src/garland-wire.js';
import { fitCamera, cameraChanged, CAMERA_STEPS, frameCamera, moveCamera, solveCamera } from '../../src/ai/camera.js';
import { MOODS } from '../../src/ai/moods.js';
import { commandChanges, findTargets } from '../../src/ai/commands.js';
import { glbBounds, parseGlb } from './glb.mjs';

// Un point est-il sur le lac ? Contour tracé (polygone) ou rectangle.
export function onWater(water, x, z) {
  const { shore, side, width, depth } = water.params;
  if (!(shore?.length > 1)) return Math.abs(x - water.position[0]) < width / 2 && Math.abs(z - water.position[2]) < depth / 2;
  const outline = waterOutline(shore, side);
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, az] = outline[i], [bx, bz] = outline[j];
    if ((az > z) !== (bz > z) && x < ax + (z - az) / (bz - az) * (bx - ax)) inside = !inside;
  }
  return inside;
}

export const AMBIENCE_KEYS = ['skyMood', 'look', 'exposure', 'snow', 'snowSpeed', 'snowSize', 'wind', 'fog', 'fogDensity', 'lights', 'lightColor',
  'lightAnimation', 'ornamentPalette', 'fireStrength', 'fireColor', 'roomLight', 'roomLightTint', 'moonLight'];
const PHOTO_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
const MAX_PHOTO_BYTES = 12 * 1024 * 1024;

// Ouvre Blender à l'écran (réglage « Voir Blender travailler ») ; vrai si un Blender ouvert répond.
async function watchBlender(ctx) {
  const status = ctx.config.watchBlender === true ? await ensureBlender({ blenderPath: ctx.config.blenderPath, signal: ctx.signal })
    : await blenderStatus(ctx.config.blenderPath);
  return !!status.live;
}

// Les petits modèles envoient parfois les listes et objets sous forme de texte JSON.
export function coerceArgs(name, args) {
  const schema = TOOLS.find(tool => tool.name === name)?.inputSchema;
  const out = { ...(args ?? {}) };
  if (out.__invalid !== undefined) throw new Error(`Arguments illisibles (JSON invalide) : ${out.__invalid}`);
  for (const [key, rule] of Object.entries(schema?.properties ?? {})) {
    if ((rule.type === 'array' || rule.type === 'object') && typeof out[key] === 'string') {
      try { out[key] = JSON.parse(out[key]); } catch { throw new Error(`« ${key} » : JSON invalide.`); }
    }
  }
  for (const key of schema?.required ?? []) if (out[key] === undefined) throw new Error(`Paramètre requis : « ${key} ».`);
  return out;
}

function describeRule(rule, fallback) {
  const kind = rule.type === 'enum' ? [rule.values ?? rule.options ?? []].flat().map(item => [item].flat()[0]).join('|') : rule.type === 'number' ? `${rule.min}..${rule.max}` : rule.type;
  return fallback === undefined ? kind : `${kind} (${fallback})`;
}

async function catalog(section, dir, types) {
  if (section === 'house') return HOUSE_GUIDE;
  if (section === 'elements') {
    const wanted = (Array.isArray(types) ? types : []).filter(type => ELEMENT_TYPES[type]);
    return Object.entries(ELEMENT_TYPES).filter(([type]) => !wanted.length || wanted.includes(type)).map(([type, spec]) =>
      `${type} — ${spec.label} : ${Object.entries(spec.params).map(([key, rule]) => `${key}=${describeRule(rule, spec.defaults[key])}`).join(', ')}`).join('\n');
  }
  if (section === 'settings') {
    return AMBIENCE_KEYS.map(key => `${key} (défaut ${JSON.stringify(defaults[key])})`).join(', ')
      + '\nskyMood=night|blueHour|dusk ; look=natural|cinematic|cozy|frost|vintage ; lightColor=warm|gold|cold|multicolor|candy|forest|ice|sunset|heritage ; lightAnimation=steady|twinkle|breathe|chase ; ornamentPalette=classic|nordic|royal|emerald|rose ; nombres : exposure .3..2.5, snowSpeed 0..2, snowSize .5..2, wind -1..1, fogDensity 0..0.08, fireStrength 0..2, fireColor -1..1, roomLight 0..2, roomLightTint -1..1, moonLight 0..2.';
  }
  if (section === 'scenes') {
    const custom = await listScenes(dir);
    return `Bases : ${Object.entries(BASE_LABELS).map(([id, label]) => `${id} (${label})`).join(', ')}, photo-0…photo-15 (décors 3D).\nFichiers : ${custom.map(item => `${item.id}${item.label?.fr ? ` « ${item.label.fr} »` : ''}`).join(', ') || 'aucun'}`;
  }
  if (section === 'models') {
    const [models, trees] = await Promise.all([listModels(dir), listTrees(dir)]);
    const sample = trees.find(tree => tree.id === 'nordmann') ?? trees[0];
    const { builtin, custom, ...format } = sample ?? {};
    const recipes = await listRecipes(dir);
    return `Modèles 3D : ${models.map(model => model.path).join(', ') || 'aucun'}\nObjets modifiables (get_model) : ${recipes.map(item => item.id).join(', ') || 'aucun'}\nSapins : ${trees.map(tree => tree.id).join(', ')}\nFormat d’un sapin (save_tree_model) : ${JSON.stringify(format)}`;
  }
  if (section === 'libraries') {
    const [libraries, items] = await Promise.all([listLibraries(dir), availableItems(dir)]);
    return `Bibliothèques : ${libraries.map(item => `${item.id} (${item.error ?? `${item.name}, ${item.items.length} éléments`})`).join(', ') || 'aucune'}\nÉléments disponibles : ${items.map(item => `${item.type}:${item.family ? `${item.family}/` : ''}${item.id}`).join(', ') || 'aucun'}`;
  }
  const components = await listComponents(dir);
  return Object.entries(components).map(([family, spec]) =>
    `${family} — ${spec.label} : bases ${Object.keys(COMPONENT_FAMILIES[family].presets).join('|')} ; params ${Object.entries(spec.params).map(([key, rule]) => `${key}=${describeRule(rule)}`).join(', ')}`).join('\n')
    + '\nFormat (save_component) : {"id","name":{"fr"},"base","params":{}}';
}

// Réglages que seul set_weather compose.
const WEATHER_KEYS = Object.keys(WEATHER_PRESETS.calm.values);

function checkSettings(settings) {
  for (const [key, value] of Object.entries(settings ?? {})) {
    if (value === null) continue;
    if (!AMBIENCE_KEYS.includes(key) && !WEATHER_KEYS.includes(key)) throw new Error(`Réglage « ${key} » inconnu (${AMBIENCE_KEYS.join(', ')}).`);
    if (validateSettings({ ...defaults, [key]: value })[key] !== value) throw new Error(`Valeur ${JSON.stringify(value)} invalide pour « ${key} » (voir get_catalog section settings).`);
  }
}

export async function readPhoto(path) {
  const mime = PHOTO_TYPES[extname(path).toLowerCase()];
  if (!mime) throw new Error('Photo : fichiers .jpg, .png ou .webp.');
  if ((await stat(path)).size > MAX_PHOTO_BYTES) throw new Error('Photo trop lourde (12 Mio au plus).');
  const bytes = await readFile(path);
  const magic = bytes.subarray(0, 12).toString('latin1');
  if (!(magic.startsWith('\xff\xd8') || magic.startsWith('\x89PNG') || magic.slice(8) === 'WEBP')) throw new Error('Ce fichier n’est pas une image.');
  return { mime, data: bytes.toString('base64') };
}

const describeResult = item => `- ${item.id} — ${item.name} [${item.source}]${item.detail ? ` ${item.detail}` : ''}`;

async function search(query, ctx) {
  const found = await findAssets(ctx.dir, query, { online: ctx.config.onlineAssets === true, fetcher: ctx.fetch, signal: ctx.signal, libraries: ctx.config.assetLibraries, realistic: ctx.config.style === 'realistic' });
  (ctx.state.searched ??= new Set()).add(searchKey(query));
  return found;
}
// Objet cherché : ses noms (« fauteuil », « sofa »…), quels que soient la langue et les qualificatifs.
const searchKey = query => {
  const all = concepts(query), nouns = all.filter(item => item.noun);
  return (nouns.length ? nouns : all).map(item => item.key).sort().join('+');
};

// Avant de créer : si un modèle existant correspond et n'a pas été proposé, il est montré d'abord.
// Un second appel identique construit quand même.
// En photoréaliste, un meuble ou un accessoire qui existe demande de dire pourquoi aucun ne convient.
async function alreadyExists(name, ctx, reason) {
  const strict = ctx.config.style === 'realistic' && concepts(name ?? '').some(item => item.noun && item.known);
  if (!/[a-z]/i.test(name ?? '') || (strict ? String(reason ?? '').trim().length > 8 : ctx.state.searched?.has(searchKey(name)))) return null;
  const found = await search(name, ctx);
  const results = found.results.filter(item => !item.stylized);
  if (!results.length) return null;
  return `Rien n’est construit : des modèles existants correspondent peut-être à « ${name} ».\n${results.map(describeResult).join('\n')}\nPrends-en un avec use_asset (couleur et dimensions adaptables). Si aucun ne convient, ${strict ? 'refais l’appel avec none_fits (pourquoi aucun ne convient)' : 'refais le même appel'} : il sera construit.`;
}

const HANGING = new Set(['light']);
const FLAT = new Set(['tracks', 'light']);

// Boîtes réelles des éléments : mesurées dans l'éditeur, sinon calculées pour les modèles 3D.
async function layoutBoxes(doc, editor, dir) {
  if (editor) {
    const seen = await editor.call('inspect', { scene: doc.id });
    doc.camera ??= seen.camera;
    return seen.items;
  }
  const items = [];
  for (const element of doc.elements) {
    let box = null;
    if (element.type === 'model' && element.model?.endsWith('.glb')) {
      const { size, min } = glbBounds(parseGlb(await readFile(join(dir, element.model.replace(/^content\//, '')))).json);
      box = { min: min.map((v, i) => element.position[i] + v * element.scale[i]), max: min.map((v, i) => element.position[i] + (v + size[i]) * element.scale[i]) };
    }
    items.push({ id: element.id, box });
  }
  return items;
}

// ctx : { dir, config, bridge?, state: { scene, searched, reference }, signal?, fetch?, approve?(titre, détail) }
const makeViewBox = (camera, aspect, box) => projectBox(makeView(camera, aspect), box);

// Du côté de la caméra du fond, un peu au-dessus, à une distance qui remplit l'image.
function closeup(bridge, scene, doc, box) {
  const size = box.max.map((v, i) => v - box.min[i]), center = box.max.map((v, i) => (v + box.min[i]) / 2);
  const eye = doc.camera?.position ?? [0, 1.6, 6];
  const way = eye.map((v, i) => v - center[i]); way[1] = Math.max(way[1], Math.hypot(way[0], way[2]) * .3);
  const length = Math.hypot(...way) || 1, distance = Math.min(length, Math.max(.8, Math.hypot(...size) * 1.3));
  return bridge.call('screenshot', { scene, from: center.map((v, i) => v + way[i] / length * distance), to: center });
}

// Construit l'étape en cours à partir du plan dessiné.
// Image en niveaux de gris de la photo, pour caler les points sur les bords réels.
async function grayOf(ctx, bridge) {
  const reference = ctx.state.reference;
  if (ctx.state.grayFor !== reference) {
    const raw = await bridge.call('gray', { reference });
    ctx.state.gray = { width: raw.width, height: raw.height, data: Buffer.from(raw.data, 'base64') };
    ctx.state.grayFor = reference;
  }
  return ctx.state.gray;
}

// Couleur médiane de la photo sous chaque pièce relevée (un peu éclaircie : le moteur l'éclaire ensuite).
async function paint(plan, bridge, reference) {
  const band = (line, size = 5) => [...line.map(([x, y]) => [x - size, y]), ...line.map(([x, y]) => [x + size, y]).reverse()];
  const targets = [
    ...(plan.beams ?? []).map(item => [item, band(item.line)])
  ].filter(([, polygon]) => polygon?.length >= 3);
  const colors = await bridge.call('colors', { reference, polygons: targets.map(([, polygon]) => polygon) });
  targets.forEach(([item], i) => { if (colors[i]) item.color = colors[i]; });
}

async function buildStage(ctx, { execute, operate, readDoc, sceneId, needEditor }) {
  const pipeline = ctx.state.pipeline, plan = ctx.state.drawing, stage = stageOf(pipeline);
  if (stage.id === 'plan') throw new Error('Le plan n’est pas validé : regarde ton tracé, corrige avec draw, puis review_stage.');
  const signature = stage.id + JSON.stringify(plan);
  if (ctx.state.lastBuild === signature) throw new Error('Rien n’a changé depuis le dernier build : compare l’image, corrige avec draw (moves ou section), ou valide avec review_stage verdict « ok ».');
  ctx.state.lastBuild = signature;
  if (stage.id === 'final') return { text: 'Tout est construit : compare_elements, puis corrige avec edit_element ou draw.' };
  const reference = ctx.state.reference, [w, h] = imageSize(reference), view = makeDrawingView(plan, w / h);
  const scene = await sceneId(), model = houseModel(view, plan), decks = decksFrom(view, plan);
  const facades = facadesOf(model.volumes), house = { facades, blocks: facades.map(item => item.block) };
  // Repères pour l'intérieur : sol, centre et taille de chaque corps.
  ctx.state.volumes = house.blocks.map(b => ({ name: b.name, position: [b.x, b.floor, b.z], info: { width: b.width, depth: b.depth, height: b.height } }));
  const nothing = why => ({ text: skip(pipeline, why) });
  // Une reconstruction remplace ce que la même étape avait posé.
  const mine = ctx.state.built ??= {};
  const replace = async () => {
    const doc = await readDoc(), old = doc.elements.filter(element => (mine[stage.id] ?? []).includes(element.id)).map(element => element.id);
    if (old.length) await operate('remove_elements', { ids: old });
    return new Set((await readDoc()).elements.map(element => element.id));
  };
  const remember = async before => { mine[stage.id] = (await readDoc()).elements.filter(element => !before.has(element.id)).map(element => element.id); };
  const add = async elements => { for (let i = 0; i < elements.length; i += 30) await operate('add_elements', { elements: elements.slice(i, i + 30) }); };
  const show = async (text, extra = []) => ({ text: `${text} À gauche la photo, à droite le rendu, avec ton tracé : compare, corrige, puis review_stage.`, images: [await needEditor().call('sketch', { scene, reference, aspect: w / h, lines: sketch(plan) }), ...extra] });
  const exterior = blocks => ({ blocks, decks: stage.id === 'decks' ? decks : [], chimneys: stage.id === 'decks' ? plan.chimneys ?? [] : [] });

  const HOUSE = ['volumes', 'roofs', 'openings', 'details', 'decks'];
  if (HOUSE.includes(stage.id)) {
    // Les vitres sont des « Baies vitrées » de l'éditeur, modifiables une par une, posées sur les façades.
    if (stage.id === 'openings') {
      if (!plan.windows?.length) return nothing('aucune vitre dessinée');
      const before = await replace();
      await add(glazingFrom(view, plan, model.volumes));
      await remember(before);
      return show(`${mine.openings.length} baie(s) et porte(s) posées (éléments « Baie vitrée », réglables avec edit_element : carreaux, cadre, couleur).`);
    }
    const empty = { details: !plan.beams?.length && !plan.panels?.length && 'ni poutre ni panneau dessiné', decks: !decks.length && 'aucune terrasse dessinée' }[stage.id];
    if (empty) return nothing(empty);
    // Le bloc entier est remonté dans Blender avec tout ce qui est déjà validé.
    const built = houseModel(view, plan, HOUSE.slice(0, HOUSE.indexOf(stage.id) + 1).filter(step => step !== 'openings'));
    await ensureBlender({ blenderPath: ctx.config.blenderPath, signal: ctx.signal });
    const out = await buildModel({ name: 'maison', house: { meshes: built.meshes, camera: { ...cameraFrom(plan), aspect: w / h }, photo: reference } }, { blenderPath: ctx.config.blenderPath, signal: ctx.signal });
    const saved = await saveModel(ctx.dir, `maison-${Date.now().toString(36)}.glb`, out.bytes);
    await needEditor().call('refresh', { models: true });
    ctx.state.exterior = mine.house;
    const before = await (async () => {
      const doc = await readDoc(), old = doc.elements.filter(element => (mine.house ?? []).includes(element.id)).map(element => element.id);
      if (old.length) await operate('remove_elements', { ids: old });
      return new Set((await readDoc()).elements.map(element => element.id));
    })();
    const glows = built.holes ? facades.slice(0, 3).map(f => ({ type: 'light', name: 'Lueur des baies', position: [f.block.x, f.floor + 2, f.z + 1.2], params: { kind: 'point', color: '#ffb060', intensity: 9, distance: 8 } })) : [];
    await add([{ type: 'model', model: saved.path, name: 'Maison', position: [0, 0, 0] }, ...glows]);
    ctx.state.exterior = mine.house = (await readDoc()).elements.filter(element => !before.has(element.id)).map(element => element.id);
    const zones = zonesOf(plan, stage.id);
    const section = { volumes: ['volumes'], roofs: ['roofs', 'volumes'], details: ['panels'] }[stage.id];
    const items = section ? loupeItems(plan, section).slice(0, 24) : [];
    const loupe = items.length ? await needEditor().call('loupe', { reference, items }) : [];
    const images = out.render ? await needEditor().call('superpose', { reference, render: out.render.toString('base64'), aspect: w / h, lines: sketch(plan), zones }) : [];
    images.push(...loupe);
    return { text: `Bloc « Maison » monté ${out.live ? 'dans Blender (ouvert à l’écran)' : 'dans Blender'} : ${out.objects} pièces, importé dans l’éditeur.${built.lost.length ? ` Non placé : ${built.lost.join(', ')}.` : ''} ${describeVolumes(built.volumes)}. Image 1 : la maison superposée à la photo (et à droite, seule). Image 2 : chaque zone, photo | maison. Puis la loupe des points de cette étape. Compare forme, place, pente, couleur et matière, zone par zone ; corrige avec draw (moves pour un point, ou une section), rappelle build, puis review_stage.`, images };
  }
  if (stage.id === 'sky') {
    const before = await replace();
    await add([{ type: 'horizon', name: 'Ciel et lointains', params: { mood: plan.sky ?? 'twilight', mountains: plan.mountains !== false, light: 1.6 } }]);
    await operate('set_scene_settings', { settings: { fog: false, exposure: 1.3 } });
    await remember(before);
    return show('Ciel et massifs posés.');
  }
  if (stage.id === 'ground') {
    const lake = lakeFrom(view, plan);
    // L'eau ne passe jamais sous la maison ni sous les terrasses.
    const solid = [...house.blocks, ...decks];
    if (lake) {
      const front = Math.max(...solid.map(b => b.z + b.depth / 2)), least = lake.side === 'front' ? front + 1.5 : 1.5 + Math.max(...solid.map(b => lake.side === 'right' ? b.x + b.width / 2 : b.width / 2 - b.x));
      lake.edge = Math.round(Math.max(lake.edge, least) * 10) / 10;
    }
    ctx.state.landscape = mine.ground;
    await execute('build_landscape', { lake: lake ?? undefined, snow: plan.snow }, ctx);
    mine.ground = ctx.state.landscape;
    return show(`Neige${lake ? `, lac (côté ${lake.side}, bord à ${lake.edge} m) et rive posés.` : ' posée. AUCUNE eau dessinée : si la photo montre un lac, fais draw water:{side, surface, shore} puis build.'}`);
  }
  if (stage.id === 'trees') {
    const trees = treesFrom(view, plan);
    if (!trees.length && !plan.forest) return nothing('aucun arbre dessiné');
    ctx.state.planted = mine.trees;
    const done = await execute('plant', { trees: trees.length ? trees : [{ kind: 'fir', x: -12, z: -28, height: 8 }], forest: plan.forest === true, drawn: true, species: plan.treeModels }, ctx);
    mine.trees = ctx.state.planted;
    return show(done.text);
  }
  if (stage.id === 'inside') {
    const rooms = interiorFrom(view, plan, house.facades);
    if (!rooms.length) return nothing('rien de dessiné derrière les vitres');
    ctx.state.furniture = mine.inside;
    const done = await execute('furnish_exterior', { rooms }, ctx);
    mine.inside = ctx.state.furniture;
    return show(done.text);
  }
  if (stage.id === 'garlands') {
    const lines = garlandsFrom(view, plan, house.facades, decks);
    if (!lines.length) return nothing('aucune guirlande dessinée');
    const before = await replace();
    await add(lines.flatMap(({ name, points, colors, blink, greenery, sag }) => planGarland({ style: 'path', name, points, colors: colors ?? 'warm', blink, greenery, sag, density: 14 })));
    await remember(before);
    return show(`${lines.length} guirlande(s) posées point par point.`);
  }
  // Objets : ceux que le catalogue connaît ; les autres sont à modéliser avec sculpt.
  const things = thingsFrom(view, plan, house.facades, decks);
  if (!things.length) return nothing('aucun objet dessiné');
  const before = await replace(), unknown = [];
  let made = 0;
  for (const thing of things) {
    try {
      const size = [thing.width, thing.height, Math.min(thing.width, 1.5)];
      await execute('create_object', { kind: kindOf(thing.kind) ?? thing.kind, size, color: thing.color, name: thing.name, position: thing.position }, ctx);
      made++;
    } catch { unknown.push(`${thing.kind} en [${thing.position.join(', ')}], ${thing.width} × ${thing.height} m`); }
  }
  await remember(before);
  return show(`${made} objet(s) posés.${unknown.length ? ` À modéliser avec sculpt : ${unknown.join(' ; ')}.` : ''}`);
}

// Une petite question au modèle sur la photo, entière ou rognée.
export const photoAsker = (ctx, reference, bridge, provider = activeProvider(ctx.config)) => async (text, crop) => {
  const image = crop ? await bridge.call('crop', { reference, box: crop.box ?? crop, lines: crop.lines }) : reference;
  const reply = await chat(provider, { system: 'You locate things in photos. Coordinates go from 0 to 1000 across the image you are given. Answer with JSON only.', messages: [{ role: 'user', text, images: [image] }], tools: [], temperature: 0, reasoning: 'none', maxTokens: 9000, signal: ctx.signal });
  return reply.text || reply.reasoning;
};

// Dernière reconstruction : ses teintes peuvent être réglées sur la photo, rendu après rendu.
let lastBuild = null;
export async function recolor(ctx, photo, render) {
  if (!lastBuild) return null;
  lastBuild.textures = calibrate(lastBuild, photo, render);
  const saved = await saveModel(ctx.dir, `teintes-${Date.now().toString(36)}.glb`, Buffer.from(meshesToGlb(lastBuild)));
  await ctx.bridge.call('refresh', { models: true });
  const before = lastBuild.path;
  lastBuild.path = saved.path;
  return { before, path: saved.path };
}

export async function runTool(name, rawArgs, ctx) {
  // Extérieur d'après photo : un plan d'abord, puis les étapes dans l'ordre.
  if (ctx.state.staged && ['build_exterior', 'build'].includes(name) && !ctx.state.pipeline) throw new Error('Commence par draw : le plan de la scène dessiné sur la photo (measure d’abord).');
  if (ctx.state.pipeline) allow(ctx.state.pipeline, name);
  // Après un relevé fidèle, le modèle ne « retouche » plus de lui-même : ses retouches déplaçaient tout.
  if (ctx.state.faithful && /^(draw|build|edit_element|update_elements|remove_elements|add_elements|create_object|sculpt|set_camera|adjust_camera|set_scene_settings|scatter|fix_scene|garland|optimize_scene|cut_zone|design_house)$/.test(name)) throw new Error('La reproduction est terminée et verrouillée : appelle save_scene, puis résume. L’utilisateur demandera les retouches.');
  if (ctx.state.pipeline && rawArgs?.scene) rawArgs = { ...rawArgs, scene: undefined };
  const at = ctx.state.pipeline?.index;
  const done = await execute(name, rawArgs, ctx);
  // Une étape sautée faute de matière ne marque pas la suivante comme construite.
  if (ctx.state.pipeline && (at === undefined || ctx.state.pipeline.index === at)) record(ctx.state.pipeline, name);
  return done;
}

// Gestes internes de « build » : le modèle ne les appelle pas directement.
const BUILD_STEPS = new Set(['build_landscape', 'plant', 'furnish_exterior']);

async function execute(name, rawArgs, ctx) {
  if (!TOOL_NAMES.has(name) && !BUILD_STEPS.has(name)) throw new Error(`Outil inconnu « ${name} ».`);
  let args = coerceArgs(name, rawArgs);
  const editor = ctx.bridge?.connected() ? ctx.bridge : null;
  const needEditor = () => { if (!editor) throw new Error('Cet outil demande l’éditeur ouvert (npm run editor).'); return editor; };
  const sceneId = async () => {
    // « open », « current »… désignent la scène ouverte : sans cela, une scène vide de ce nom est créée.
    const named = /^(open|current|actuelle?|ouverte|scene)$/i.test(args.scene ?? '') ? undefined : args.scene;
    const id = named ?? (editor ? (await editor.call('state')).scene : ctx.state.scene);
    if (!id) throw new Error('Précisez « scene » (ou créez-en une avec create_scene).');
    if (!ID_PATTERN.test(id)) throw new Error(`Id de scène invalide : « ${id} ».`);
    return ctx.state.scene = id;
  };
  const diskScene = async id => (await readScene(ctx.dir, id)) ?? (isBaseId(id) ? createSceneData({ id }) : null);
  const operate = async (op, opArgs) => {
    const id = await sceneId();
    // Le style graphique appartient à l'utilisateur : il ne change que sur demande.
    if (name === 'set_scene_settings' && opArgs.settings?.look !== undefined && ctx.state.allowLook === false) {
      const { look, ...settings } = opArgs.settings;
      opArgs = { ...opArgs, settings };
    }
    if (op === 'set_scene_settings') {
      // « day » : le ciel de jour est une toile posée par build_room, le réglage de ciel reste le plus clair.
      if (opArgs.settings?.skyMood === 'day') opArgs = { ...opArgs, settings: { ...opArgs.settings, skyMood: 'dusk' } };
      // Sous cette exposition, un intérieur reproduit paraît bouché.
      if (ctx.state.reference && ctx.state.room && opArgs.settings?.exposure < 1.2) opArgs = { ...opArgs, settings: { ...opArgs.settings, exposure: 1.2 } };
      checkSettings(opArgs.settings);
    }
    if (op === 'update_elements' && ctx.state.reference && ctx.state.room) opArgs = guard(opArgs);
    if (op === 'update_elements') opArgs = await retexture(id, opArgs);
    if (op === 'add_elements' || op === 'update_elements') {
      const known = new Set((await listModels(ctx.dir)).map(model => model.path));
      for (const spec of opArgs.elements ?? opArgs.updates ?? []) if (spec.model && (!spec.type || spec.type === 'model') && !known.has(spec.model)) throw new Error(`Modèle « ${spec.model} » absent de content/models.`);
    }
    // Contrôle après action : masqués, enterrés, flottants ou hors cadre.
    if (editor) {
      const watched = ['add_elements', 'update_elements'].includes(op);
      const current = async () => (await editor.call('get', { scene: id }))?.doc?.elements ?? [];
      const before = new Set(watched ? (await current()).map(element => element.id) : []);
      const { note } = await editor.call('op', { scene: id, op, args: opArgs });
      if (!watched) return note;
      ctx.state.added = new Set();
      // Les ajouts n'ont pas d'id dans la demande : ce sont ceux qui n'existaient pas.
      const doc = (await editor.call('get', { scene: id }))?.doc;
      const ids = (doc?.elements ?? []).map(element => element.id).filter(found => !before.has(found)).concat((opArgs.updates ?? []).map(change => change.id));
      if (op === 'add_elements') ctx.state.added = new Set(ids);
      const warning = ids.length ? verifyElements(doc, ids) : '';
      return warning ? `${note}\n${warning}` : note;
    }
    const doc = await diskScene(id);
    if (!doc) throw new Error(`Scène « ${id} » introuvable.`);
    const result = applyOperation(doc, op, opArgs);
    await saveScene(ctx.dir, result.doc, { id });
    if (op === 'add_elements') ctx.state.added = new Set(result.touched);
    const warning = result.touched?.length ? verifyElements(result.doc, result.touched) : '';
    return `${result.note} (enregistré)${warning ? `\n${warning}` : ''}`;
  };
  // Reproduction d'une photo : l'architecture reste où build_room l'a posée, le sapin se règle par sa hauteur.
  const guard = opArgs => {
    const refused = [];
    const updates = (opArgs.updates ?? []).map(change => {
      const fixed = /^(sol|parquet|mur-|plafond|poutre|faitiere|pignon|baie|mezzanine|garde-corps)/.test(String(change.id)) && (change.position || change.rotation || change.scale);
      const shrunk = /^(grand-sapin|cadeau)/.test(String(change.id)) && change.scale;
      if (!fixed && !shrunk) return change;
      refused.push(change.id);
      const { position, rotation, scale, ...rest } = change;
      return fixed ? rest : { ...rest, ...(position ? { position } : {}), ...(rotation ? { rotation } : {}) };
    }).filter(change => Object.keys(change).length > 1);
    if (refused.length && !updates.length) throw new Error(`Déplacement refusé (${refused.join(', ')}) : l’architecture posée par build_room est juste ; pour la changer, rappelle build_room avec d’autres dimensions. La taille du sapin se règle par params.height, pas par scale.`);
    return { ...opArgs, updates };
  };
  // Texture photo sur un objet construit : sa recette est refaite (le modèle d'origine reste intact).
  const retexture = async (id, opArgs) => {
    const wanted = change => String(change?.params?.texture ?? change?.texture ?? '').replace(/^ph:/, '');
    if (!(opArgs.updates ?? []).some(change => wanted(change) && !TEXTURES.includes(wanted(change)))) return opArgs;
    const doc = editor ? (await editor.call('get', { scene: id })).doc : await diskScene(id);
    const updates = [];
    for (const change of opArgs.updates) {
      const texture = wanted(change), element = doc.elements.find(item => item.id === change.id);
      if (!texture || TEXTURES.includes(texture) || element?.type !== 'model') { updates.push(change); continue; }
      const recipe = await readRecipe(ctx.dir, element.model.replace(/^.*\//, '').replace(/\.glb$/, ''));
      if (!recipe) throw new Error(`« ${change.id} » vient d’un fichier importé : sa texture ne se change pas. Remplace-le, ou choisis-en un autre.`);
      if (!(await localTextures(ctx.dir)).includes(texture)) {
        if (ctx.config.onlineAssets !== true) throw new Error(`Texture « ${texture} » absente et téléchargement désactivé.`);
        await downloadTexture(ctx.dir, texture, { fetcher: ctx.fetch, signal: ctx.signal });
      }
      const next = `${recipe.id.slice(0, 40)}-${texture.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 20)}`;
      await saveRecipe(ctx.dir, { ...recipe, id: next, parts: recipe.parts.map(part => part.opacity < 1 || part.emissive ? part : { ...part, texture, color: '#ffffff' }) }, { id: next });
      const params = { ...change.params }; delete params.texture;
      updates.push({ ...change, texture: undefined, params, model: `content/models/${next}.glb` });
    }
    if (editor) await editor.call('refresh', { models: true });
    return { ...opArgs, updates };
  };
  const place = async (path, label, spot) => {
    if (!spot) return '';
    return ` ${await operate('add_elements', { elements: [{ type: 'model', model: path, name: label, position: spot.position ?? [0, 0, 0], rotation: spot.rotation, scale: spot.scale }] })}${await faceSeats()}`;
  };
  // Sièges posés dos à la table : tournés vers elle (règle imposée, les petits modèles se trompent).
  const faceSeats = async () => {
    const id = await sceneId();
    const doc = editor ? (await editor.call('get', { scene: id })).doc : await diskScene(id);
    const turns = (doc?.elements ?? []).flatMap(element => {
      // Seuls les sièges que l'appel vient d'ajouter : ceux déjà là restent comme ils sont.
      if (!ctx.state.added?.has(element.id)) return [];
      const yaw = seatYaw(element, doc.elements);
      return yaw === null ? [] : [{ id: element.id, rotation: [element.rotation[0], yaw, element.rotation[2]] }];
    });
    if (!turns.length) return '';
    await operate('update_elements', { updates: turns });
    return ` Orientation corrigée vers la table : ${turns.map(turn => turn.id).join(', ')}.`;
  };
  const addModel = async (fileName, bytes) => {
    const taken = (await listModels(ctx.dir)).map(model => model.name.replace(/\.(glb|gltf)$/, ''));
    const extension = extname(fileName).toLowerCase();
    const stem = uniqueId(fileName.slice(0, fileName.length - extension.length), taken);
    const model = await saveModel(ctx.dir, `${stem}${extension}`, bytes);
    await editor?.call('refresh', { models: true });
    return model;
  };

  // Ce qui était là avant la demande n'est retiré que si l'utilisateur l'a demandé.
  const kept = id => ctx.state.protected?.has(id) && !ctx.state.allowRemove;
  const readDoc = async () => {
    const id = await sceneId();
    const doc = editor ? (await editor.call('get', { scene: id })).doc : await diskScene(id);
    if (!doc) throw new Error(`Scène « ${id} » introuvable.`);
    return doc;
  };
  const treeIds = async () => (await listTrees(ctx.dir)).map(tree => tree.id);
  if (SCENE_OPERATIONS.includes(name)) {
    if (name === 'set_camera' && ctx.state.reference && ctx.state.measured && !ctx.state.allowCamera) throw new Error('La caméra a été calculée d’après la photo : ne la change pas. Si un objet paraît mal placé, corrige l’objet (place_from_photo ou edit_element).');
    if ((name === 'set_camera' || name === 'adjust_camera') && ctx.state.fitted && !ctx.state.allowCamera && !ctx.state.composingCamera) throw new Error('La caméra est calculée d’après le cadre de la photo : ne la déplace pas. Corrige frame ou view_angle en rappelant build_exterior.');
    if (name === 'set_camera' && !ctx.state.composingCamera) {
      const now = (await readDoc()).camera;
      if (now?.target && args.position && args.target && !cameraChanged(now, { fov: now.fov, ...args })) throw new Error('Ce changement de caméra est imperceptible. Utilise adjust_camera (mouvement net), frame_view (cadrer) ou match_camera (photo).');
    }
    if (name === 'remove_elements' && Array.isArray(args.ids)) {
      const refused = args.ids.filter(kept);
      if (refused.length === args.ids.length) throw new Error(`Suppression refusée (${refused.join(', ')}) : ces éléments existaient avant la demande, qui ne parle pas de supprimer. Déplace-les ou règle-les avec update_elements.`);
      args = { ...args, ids: args.ids.filter(id => !kept(id)) };
    }
    if (name === 'update_elements' && Array.isArray(args.updates)) args = { ...args, updates: args.updates.map(change => change && change.hidden && kept(change.id) ? { ...change, hidden: undefined } : change) };
    const note = await operate(name, args);
    // Une rotation donnée ensuite à la main (update_elements) est respectée.
    return { text: name === 'add_elements' ? `${note}${await faceSeats()}` : note };
  }
  // Recette enregistrée pour un objet composé ; renvoie le chemin du modèle.
  const saveObject = async (key, label, parts) => {
    const recipe = { id: `objet-${key.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 30)}-${Date.now().toString(36)}`, name: { fr: label }, parts: repairParts(parts, { realistic: true, name: label }) };
    const { model } = await saveRecipe(ctx.dir, recipe, {});
    await editor?.call('refresh', { models: true });
    return model.path;
  };
  // Id donné tel quel, ou nom de l'objet : « le fauteuil gauche ».
  const resolveIds = async (target, plural = true) => {
    const doc = await readDoc();
    const ids = [target].flat().flatMap(item => findTargets(item, doc.elements, ctx.state.selection ?? []));
    if (!ids.length) throw new Error(`Aucun élément ne correspond à « ${target} » (ids : ${doc.elements.map(item => item.id).join(', ') || 'aucun'}).`);
    if (!plural && ids.length > 1) throw new Error(`Plusieurs éléments correspondent à « ${target} » : ${ids.join(', ')}. Précise l’id.`);
    return { doc, ids: [...new Set(ids)] };
  };
  if (Object.hasOwn(EXTRA, name)) {
    const readDoc = async id => (editor ? (await editor.call('get', { scene: id })).doc : await diskScene(id));
    const replace = async (id, doc) => { if (editor) await editor.call('replace', { scene: id, doc }); else await saveScene(ctx.dir, doc, { id }); };
    if (name === 'object_from_shapes') {
      // L'objet est construit comme par build_model : recette et .glb.
      const doc = await readDoc(await sceneId()), chosen = doc.elements.filter(element => args.ids.includes(element.id));
      const recipe = recipeFromElements(chosen, { id: 'objet', name: String(args.name).slice(0, 80) });
      if (!recipe) throw new Error('Aucune forme simple parmi ces ids.');
      return execute('build_model', { name: recipe.name.fr, parts: recipe.parts }, ctx);
    }
    return { text: await EXTRA[name](args, { dir: ctx.dir, sceneId, readDoc, operate: (op, opArgs) => operate(op, opArgs), replace }) };
  }
  switch (name) {
    case 'place_from_photo': {
      const bridge = needEditor();
      return placeFromPhoto(args, ctx, { operate, readDoc, saveObject,
        sample: async boxes => bridge.call('sample', { reference: ctx.state.reference, boxes }),
        inspect: async () => bridge.call('inspect', { scene: await sceneId() }),
        findAsset: async (item, height) => {
          const found = await search(item.query || item.name, ctx);
          const best = found.results.find(result => !result.stylized);
          if (!best || (!best.id.startsWith('local:') && ctx.config.onlineAssets !== true)) return null;
          const asset = await useAsset(ctx.dir, best.id, { changes: { height }, fetcher: ctx.fetch, signal: ctx.signal, libraries: ctx.config.assetLibraries });
          await editor?.call('refresh', { models: true });
          return asset.path;
        } });
    }
    case 'create_object': {
      const object = buildObject({ kind: args.kind, size: args.size, color: args.color, material: args.material, name: args.name });
      const label = String(args.name || object.kind);
      const path = await saveObject(object.kind, label, object.parts);
      const spot = args.position ?? args.place?.position ?? [0, 0, 0];
      const note = await operate('add_elements', { elements: [{ type: 'model', model: path, name: label, position: spot, rotation: args.rotation ?? args.place?.rotation, scale: object.scale }] });
      return { text: `« ${label} » créé (${object.kind}, ${object.size.map(v => Math.round(v * 100) / 100).join(' × ')} m) et posé. ${note}${await faceSeats()}` };
    }
    case 'sculpt': {
      const label = String(args.name || 'Objet').slice(0, 60);
      const parts = sculpt(args.parts, { color: args.color, material: args.material, height: args.height });
      const model = await saveObject('modele', label, parts);
      const doc = await readDoc();
      const old = args.id ? doc.elements.find(item => item.id === args.id) : null;
      let id = old?.id;
      if (old) await operate('update_elements', { updates: [{ id, model, ...(args.position ? { position: args.position } : {}) }] });
      else {
        const before = new Set(doc.elements.map(item => item.id));
        await operate('add_elements', { elements: [{ type: 'model', model, name: label, position: args.position ?? [0, 0, 0] }] });
        id = (await readDoc()).elements.find(item => !before.has(item.id))?.id;
      }
      let images;
      if (editor && id) {
        const scene = await sceneId(), box = (await editor.call('inspect', { scene })).items.find(item => item.id === id)?.box;
        if (box) images = [await closeup(editor, scene, await readDoc(), box)];
      }
      return { text: `« ${label} » modélisé (${parts.length} pièces), élément ${id}.${images ? ' Regarde le gros plan : silhouette, proportions, détails, couleurs. Si quelque chose manque ou flotte, rappelle sculpt avec id pour le refaire.' : ''}`, images };
    }
    case 'garland': {
      // Les modèles écrivent souvent « target », « id » ou « element » pour l'objet à décorer.
      args = { ...args, around: args.around ?? args.target ?? args.id ?? args.element };
      let box = null, doc = await readDoc(), label = 'Guirlande', room = ctx.state.room ?? null;
      const style = args.points && !args.around ? 'path' : args.style ?? (args.around ? 'top' : 'ceiling');
      // Sur une maison, « le dessus » est le bord du toit, pas le haut de sa boîte.
      const house = args.around && ['top', 'ceiling', 'roof'].includes(style) && (await resolveIds(args.around, false)).doc.elements.find(item => item.id === findTargets(args.around, doc.elements)[0] && item.type === 'house');
      if (house) {
        const elements = planGarland({ ...args, style: 'path', points: roofPoints(house, ARCHITECTURES[house.params.architecture] ?? ARCHITECTURES.cottage), sag: 0, name: `Guirlande de toit`.slice(0, 40) });
        return { text: `Guirlande posée le long du toit. ${await operate('add_elements', { elements })}` };
      }
      if (args.around) {
        const found = await resolveIds(args.around, false);
        const seen = await needEditor().call('inspect', { scene: doc.id });
        box = seen.items.find(item => item.id === found.ids[0])?.box;
        if (!box) throw new Error(`« ${found.ids[0]} » n’a pas de volume mesurable : utilise style « path » avec points.`);
        label = `Guirlande ${found.doc.elements.find(item => item.id === found.ids[0])?.name ?? found.ids[0]}`;
      }
      // Pièce d'une session précédente : ses dimensions se lisent sur les murs en place.
      if (style === 'ceiling' && !room) {
        const seen = await needEditor().call('inspect', { scene: doc.id });
        const walls = seen.items.filter(item => item.box && /^(mur|sol|parquet|plafond)/i.test(doc.elements.find(element => element.id === item.id)?.name ?? '')).map(item => item.box);
        if (walls.length) {
          const span = k => Math.max(...walls.map(w => w.max[k])) - Math.min(...walls.map(w => w.min[k]));
          room = { width: span(0), depth: span(2), height: Math.max(...walls.map(w => w.max[1])) };
        }
      }
      const elements = planGarland({ ...args, style, box, room, name: label.slice(0, 40) });
      const note = await operate('add_elements', { elements });
      return { text: `Guirlande continue posée (${elements[0].params.points.length} points d’accroche). ${note}` };
    }
    case 'edit_element': {
      const { doc, ids } = await resolveIds(args.target);
      const action = String(args.action);
      const refused = ids.filter(id => action === 'delete' && kept(id));
      if (refused.length) throw new Error(`Suppression refusée (${refused.join(', ')}) : la demande ne parle pas de supprimer.`);
      const off = ctx.state.scope ? ids.filter(id => doc.elements.some(item => item.id === id) && !ctx.state.scope.has(id) && ctx.state.protected?.has(id)) : [];
      if (off.length) throw new Error(`Hors de la demande : ${off.join(', ')}. Ne modifie que ${[...ctx.state.scope].join(', ')}.`);
      if (['recolor', 'retexture'].includes(action)) {
        const updates = [];
        for (const id of ids) {
          const element = doc.elements.find(item => item.id === id);
          const recipe = element.type === 'model' && await readRecipe(ctx.dir, element.model.replace(/^.*\//, '').replace(/\.glb$/, ''));
          if (recipe) {
            const { materialProps } = await import('../../src/ai/objects.js');
            // La matière dominante change ; flammes et verre restent.
            const main = recipe.parts[0].color;
            const parts = recipe.parts.map(part => {
              if (part.color !== main || part.emissive || part.opacity < 1) return part;
              const next = { ...part };
              if (action === 'retexture') { delete next.texture; delete next.finish; Object.assign(next, materialProps(args.material, 'bois')); }
              if (args.color) next.color = args.color;
              return next;
            });
            updates.push({ id, model: await saveObject(`teinte-${id}`, element.name ?? id, parts) });
          } else if (element.type === 'model') updates.push({ id, params: { overrideMaterial: true, ...(args.color ? { color: args.color } : {}), ...(args.material ? { texture: /bois|wood/i.test(args.material) ? 'planks' : /pierre|stone/i.test(args.material) ? 'stone' : 'fabric' } : {}) } });
          else {
            const key = ['color', 'wallColor', 'paper', 'wax', 'coatColor', 'metal', 'wood'].find(name => ELEMENT_TYPES[element.type].params[name]?.type === 'color');
            if (!key || !args.color) throw new Error(`« ${id} » (${element.type}) ne change pas de cette façon : voir get_catalog section elements.`);
            updates.push({ id, params: { [key]: args.color } });
          }
        }
        return { text: await operate('update_elements', { updates }) };
      }
      const picked = ids.map(id => doc.elements.find(item => item.id === id));
      const update = async updates => ({ text: await operate('update_elements', { updates }) });
      if (action === 'hide' || action === 'show') return update(ids.map(id => ({ id, hidden: action === 'hide' })));
      if (picked.every(element => element.type === 'stringlights') && ['animate', 'recolor'].includes(action)) {
        const custom = BULB_COLORS[args.color] ?? (/^#[0-9a-f]{6}$/i.test(args.color ?? '') ? args.color : null);
        const params = action === 'animate' ? { blink: BLINKS.includes(args.motion) ? args.motion : 'blink', ...(args.amount ? { speed: Number(args.amount) } : {}) }
          : custom ? { colors: 'custom', bulbColor: custom } : { colors: args.color };
        return update(ids.map(id => ({ id, params })));
      }
      if (action === 'animate') {
        const still = picked.filter(element => !ELEMENT_TYPES[element.type].params.motion);
        if (still.length) throw new Error(`Animation réservée aux modèles 3D, formes et lumières (pas « ${still[0].type} », qui a la sienne).`);
        if (!ELEMENT_TYPES[picked[0].type].params.motion.values.includes(args.motion)) throw new Error(`motion : ${ELEMENT_TYPES[picked[0].type].params.motion.values.join(', ')}.`);
        return update(ids.map(id => ({ id, params: { motion: args.motion } })));
      }
      if (action === 'align') {
        const [reference] = (await resolveIds(args.to, false)).ids, anchor = doc.elements.find(item => item.id === reference);
        const axis = ['forward', 'back'].includes(args.direction) ? 0 : 2;
        return update(picked.filter(element => element.id !== reference).map(element => ({ id: element.id, position: element.position.map((v, i) => i === axis ? anchor.position[i] : v) })));
      }
      if (action === 'resize') {
        const seen = await needEditor().call('inspect', { scene: doc.id });
        return update(picked.map(element => {
          const box = seen.items.find(item => item.id === element.id)?.box;
          if (!box || !Array.isArray(args.size)) throw new Error('resize : size [largeur, hauteur, profondeur] en mètres, sur un objet mesurable.');
          const now = box.max.map((v, i) => v - box.min[i]), wanted = args.size.map(Number);
          // Sur les éléments paramétrés, la hauteur se règle par son paramètre.
          if (ELEMENT_TYPES[element.type].params.height && wanted[1] > 0 && element.type !== 'model') return { id: element.id, params: { height: wanted[1] } };
          const only = wanted.filter(v => v > 0).length === 1 ? wanted.findIndex(v => v > 0) : -1;
          const scale = element.scale.map((v, i) => {
            const axis = only >= 0 ? only : i;
            return wanted[axis] > 0 && now[axis] > .01 ? Math.round(v * wanted[axis] / now[axis] * 1000) / 1000 : v;
          });
          return { id: element.id, scale };
        }));
      }
      if (action === 'replace') {
        if (ids.some(kept) && !ctx.state.allowRemove) throw new Error('Remplacement refusé : la demande ne demande pas de remplacer.');
        const kind = ELEMENT_TYPES[args.to] && args.to !== 'model' ? null : kindOf(args.to);
        if (!kind && !ELEMENT_TYPES[args.to]) throw new Error(`to : un type d’élément (${Object.keys(ELEMENT_TYPES).join(', ')}) ou un genre d’objet (canapé, table, lampe…).`);
        const fresh = [];
        for (const element of picked) {
          const place = { position: element.position, rotation: element.rotation, name: String(args.to) };
          if (kind) {
            const object = buildObject({ kind, color: args.color, material: args.material });
            fresh.push({ type: 'model', model: await saveObject(kind, String(args.to), object.parts), ...place });
          } else fresh.push({ type: args.to, ...place });
        }
        // Les nouveaux d'abord : rien n'est perdu si l'ajout échoue.
        const note = await operate('add_elements', { elements: fresh });
        await operate('remove_elements', { ids });
        return { text: `Remplacé à la même place. ${note}` };
      }
      if (action === 'move') {
        // Ce qui est posé dessus suit : bougies sur la table, coussins sur le canapé.
        const seen = editor ? await editor.call('inspect', { scene: doc.id }) : null;
        const boxes = new Map((seen?.items ?? []).filter(item => item.box).map(item => [item.id, item.box]));
        for (let i = 0; i < ids.length; i++) {
          const under = boxes.get(ids[i]);
          if (!under) continue;
          for (const [id, box] of boxes) {
            const centre = [(box.min[0] + box.max[0]) / 2, (box.min[2] + box.max[2]) / 2];
            if (!ids.includes(id) && box.min[1] > .2 && Math.abs(box.min[1] - under.max[1]) < .12 && centre[0] >= under.min[0] && centre[0] <= under.max[0] && centre[1] >= under.min[2] && centre[1] <= under.max[2]) ids.push(id);
          }
        }
      }
      const map = { move: 'move', turn: 'turn', flip: 'mirror', scale: 'grow', delete: 'delete', duplicate: 'duplicate' };
      if (action === 'face') {
        const yaw = { camera: 0, left: -90, right: 90, back: 180 }[args.direction];
        if (yaw === undefined) throw new Error('direction : camera, left, right ou back.');
        return { text: await operate('update_elements', { updates: ids.map(id => ({ id, rotation: [0, yaw, 0] })) }) };
      }
      if (!map[action]) throw new Error(`action : move, turn, flip, face, scale, resize, recolor, retexture, animate, replace, align, hide, show, duplicate, delete.`);
      const command = { action: map[action], ids, direction: args.direction, amount: args.amount === undefined ? undefined : Number(args.amount), unit: action === 'turn' ? '°' : 'm', side: args.direction };
      if (action === 'move' && !['left', 'right', 'forward', 'back', 'up', 'down'].includes(args.direction)) throw new Error('direction : left, right, forward, back, up ou down.');
      if (action === 'scale') {
        const factor = Number(args.amount);
        if (!(factor > .05 && factor < 20)) throw new Error('amount : facteur d’échelle, ex. 1.3 (plus grand) ou 0.7 (plus petit).');
        return { text: await operate('update_elements', { updates: ids.map(id => ({ id, scale: doc.elements.find(item => item.id === id).scale.map(v => Math.round(v * factor * 1000) / 1000) })) }) };
      }
      const change = commandChanges(command, doc.elements, doc.camera);
      return { text: await operate(change.op, change.args) };
    }
    case 'set_mood': {
      if (!MOODS[args.mood]) throw new Error(`mood : ${Object.keys(MOODS).join(', ')}.`);
      await operate('set_scene_settings', { settings: MOODS[args.mood] });
      return { text: `Ambiance « ${args.mood} » appliquée.` };
    }
    case 'measure': {
      const reference = ctx.state.reference;
      if (!reference) throw new Error('measure sert à lire une photo jointe.');
      const [w, h] = imageSize(reference);
      const image = await needEditor().call(args.overlay ? 'overlay' : 'grid', { scene: await sceneId(), reference, aspect: w / h });
      return { text: args.overlay ? 'Photo et rendu superposés : ce qui est dédoublé ne coïncide pas.' : 'À gauche la photo, à droite le rendu, avec le même quadrillage de 0 à 1000 (x en haut, y à gauche).', images: [image] };
    }
    case 'zoom':
    case 'compare_elements': {
      const bridge = needEditor(), id = await sceneId();
      let aspect, reference = ctx.state.reference ?? null;
      if (reference) { const [w, h] = imageSize(reference); aspect = w / h; }
      let cells, more = '';
      if (name === 'zoom') {
        const box = (Array.isArray(args.box) ? args.box : []).map(v => Number(v) > 1 ? v / 1000 : Number(v));
        if (box.length !== 4 || !box.every(Number.isFinite) || box[2] <= box[0] || box[3] <= box[1]) throw new Error('box : [gauche, haut, droite, bas] de 0 à 1000.');
        cells = [{ label: 'Zone', box }];
      } else {
        const doc = await readDoc();
        const seen = await bridge.call('inspect', { scene: id });
        const boxes = new Map(seen.items.map(item => [item.id, item]));
        const asked = (Array.isArray(args.ids) ? args.ids : []).flatMap(item => findTargets(item, doc.elements));
        const decor = /^(sol|parquet|mur|plafond|poutre)/i;
        const ids = (asked.length ? asked : doc.elements.filter(element => !['light', 'tracks', 'snowdrift'].includes(element.type) && !decor.test(element.name ?? '')).map(element => element.id));
        const all = ids.map(item => {
          const target = ctx.state.targets?.[item], found = boxes.get(item);
          const projected = found?.box ? makeViewBox(doc.camera, aspect ?? 16 / 9, found.box) : null;
          const box = target?.box ?? projected;
          return box ? { label: item, box, renderBox: projected ?? box } : null;
        }).filter(Boolean);
        if (!all.length) throw new Error('Aucun élément visible à comparer.');
        const page = Math.max(1, Math.trunc(Number(args.page) || 1)), pages = Math.ceil(all.length / 8);
        cells = all.slice((page - 1) * 8, page * 8);
        if (!cells.length) throw new Error(`Page ${page} vide : ${pages} page(s).`);
        if (pages > page) more = ` Page ${page}/${pages} : appelle page ${page + 1} pour la suite.`;
      }
      const image = await bridge.call('sheet', { scene: id, reference, cells, aspect });
      return { text: `${reference ? 'À gauche la photo, à droite le rendu au même endroit' : 'Rendu agrandi'}, ${cells.length} cadre(s) : ${cells.map(cell => cell.label).join(', ')}. Pour chacun, cherche une différence de forme, couleur, matière, taille, orientation ou un détail absent, et corrige avec edit_element.${more}`, images: [image] };
    }
    case 'adjust_camera': {
      const step = CAMERA_STEPS[args.move];
      if (!step) throw new Error(`move : ${Object.keys(CAMERA_STEPS).join(', ')}.`);
      const doc = await readDoc(), times = Math.max(.5, Math.min(4, Number(args.amount) || 1));
      const camera = moveCamera(doc.camera ?? { position: [0, 2, 8], target: [0, 1.5, 0], fov: 55 },
        { orbit: (step.orbit ?? 0) * times, rise: (step.rise ?? 0) * times, dolly: (step.dolly ?? 1) ** times, fov: (step.fov ?? 0) * times, front: step.front });
      await operate('set_camera', camera);
      return { text: `Caméra : ${args.move}. Position [${camera.position}], champ ${camera.fov}°. Vérifie avec screenshot.` };
    }
    case 'match_camera': {
      const reference = ctx.state.reference;
      if (!reference) throw new Error('match_camera sert à reproduire une photo jointe.');
      const [w, h] = imageSize(reference);
      const unit = value => Array.isArray(value) && value.length === 2 ? value.map((v, i) => Number(v) > 1000 ? v / [w, h][i] : Number(v) > 1 ? v / 1000 : Number(v)) : undefined;
      const solved = solveCamera({ corners: Object.fromEntries(Object.entries(args.corners ?? {}).map(([key, value]) => [key, unit(value)])), vanishing: unit(args.vanishing) ?? null, cameraHeight: Number(args.camera_height) || null, aspect: w / h });
      if (solved.error > .08) throw new Error('Ces coins ne forment pas un mur plausible : relis-les sur la photo (coins du mur du FOND, de 0 à 1000).');
      ctx.state.measured = solved;
      const allow = ctx.state.allowCamera;
      ctx.state.allowCamera = true;
      try { await operate('set_camera', solved.camera); } finally { ctx.state.allowCamera = allow; }
      let images;
      if (editor) images = [await editor.call('overlay', { scene: await sceneId(), reference, aspect: w / h })];
      return { text: `Caméra calée : angle ${solved.angle}°, champ ${solved.camera.fov}°, pièce ${solved.width} × ${solved.depth} × ${solved.height} m (écart ${Math.round(solved.error * 100)} %). Sur l’image superposée, les lignes des murs doivent coïncider. Si la pièce est déjà construite, reconstruis-la avec build_room pour qu’elle prenne ces dimensions.`, images };
    }
    case 'draw': {
      const reference = ctx.state.reference;
      if (!reference) throw new Error('draw dessine sur une photo jointe.');
      const [w, h] = imageSize(reference);
      await grayOf(ctx, needEditor());
      if (!ctx.state.pipeline) Object.assign(ctx.state, { drawing: null, lastBuild: null, moved: false, insisted: false });
      const changes = asPoints(args);
      const snapped = snapDrawing(mergePlan(ctx.state.drawing, changes), ctx.state.gray, ['volumes', 'roofs', 'windows', 'panels', 'beams'].filter(key => changes[key] !== undefined));
      const corrected = movePoints(snapped.plan, args.moves);
      if (args.moves?.length) ctx.state.moved = true;
      const plan = corrected.plan;
      if (plan.horizon === undefined) throw new Error('horizon manquant : le y de la ligne d’horizon sur la photo (0 à 1000).');
      // La géométrie est vérifiée tout de suite, avant de garder le plan.
      const view = makeDrawingView(plan, w / h), model = houseModel(view, plan), decks = decksFrom(view, plan);
      ctx.state.drawing = plan;
      ctx.state.pipeline ??= newPipeline();
      const id = await sceneId();
      // La caméra vient du dessin : ce qui sera construit se superposera à la photo.
      const allowed = ctx.state.allowCamera;
      ctx.state.composingCamera = ctx.state.allowCamera = true;
      try { await operate('set_camera', cameraFrom(plan)); } finally { ctx.state.allowCamera = allowed; ctx.state.composingCamera = false; }
      ctx.state.fitted = true;
      const image = await needEditor().call('sketch', { scene: id, reference, aspect: w / h, lines: sketch(plan) });
      const stage = stageOf(ctx.state.pipeline);
      // Loupe sur ce qui vient de changer : le modèle voit chaque point sur la photo.
      const touched = new Set((args.moves ?? []).map(move => String(move.id).split('.')[0].toUpperCase()));
      const items = loupeItems(plan, ['volumes', 'roofs', 'windows', 'panels'].filter(key => changes[key] !== undefined));
      const asked = touched.size ? loupeItems(plan).filter(item => touched.has(item.id.split('.')[0])) : [];
      const loupe = items.length || asked.length ? await needEditor().call('loupe', { reference, items: [...asked, ...items].slice(0, 48) }) : [];
      const weak = weakSegments(plan, ctx.state.gray);
      return { text: `${snapped.moved ? `Aimant : ${snapped.moved} point(s) calé(s) sur un bord. ` : ''}${corrected.missed.length ? `Points inconnus : ${corrected.missed.join(', ')}. ` : ''}Loupe (images 2 et suivantes) : le rond rouge de chaque case doit tomber EXACTEMENT sur le coin réel (angle du toit, coin de vitre, pied de mur) et les traits jaunes suivre un bord ; sinon draw moves:[{id, to:[x,y]}] en lisant la graduation.${weak.length ? ` Traits qui ne suivent aucun bord : ${weak.map(item => `${item.a}→${item.b.split('.')[1]} (${item.name})`).join(', ')}.` : ''} Plan noté. Mètres déduits : ${describeVolumes(model.volumes)}. ${model.holes} vitre(s)/porte(s). ${decks.length} terrasse(s), ${treesFrom(view, plan).length} arbre(s), ${(plan.objects ?? []).length} objet(s).${model.lost.length ? ` Non placé : ${model.lost.join(', ')}.` : ''} L’image montre ton tracé sur la photo (à gauche) : chaque trait doit suivre un bord réel. ${stage?.id === 'plan' ? 'Corrige avec draw, puis review_stage.' : `Rappelle build pour refaire l’étape « ${stage?.label} ».`}`, images: [image, ...loupe] };
    }
    case 'decompose': {
      const reference = ctx.state.reference;
      if (!reference) throw new Error('decompose analyse une photo jointe.');
      const bridge = needEditor(), width = 1344;
      const read = async rgb => { const made = await bridge.call('gray', { reference, width, rgb }); return { width: made.width, height: made.height, data: Buffer.from(made.data, 'base64') }; };
      const seen = perspectiveOverlay(await read(false)), found = decompose(await read(true));
      const frame = ([a, b, c, d]) => [[a, b], [c, b], [c, d], [a, d], [a, b]];
      const marks = [...found.windows.map((box, i) => ({ color: '#ff3df0', label: `V${i + 1}`, points: frame(box) })), ...found.lights.map(([x, y]) => ({ color: '#35ff6a', label: '', points: [[x - 2, y], [x + 2, y]] }))];
      const images = [await bridge.call('crop', { reference, box: [0, 0, 1000, 1000], lines: seen.lines }), await bridge.call('crop', { reference, box: [0, 0, 1000, 1000], lines: marks })];
      return { text: `Décomposition sans modèle. Perspective : ${seen.note}. Image 1 : bords des deux directions (jaune, bleu). Image 2 : ${found.windows.length} zones chaudes numérotées (vitres probables, à confirmer) : ${found.windows.map((box, i) => `V${i + 1}[${box}]`).join(' ')} ; ${found.lights.length} points lumineux (ampoules, en vert). Sers-t’en pour placer vitres, guirlandes et toits.`, images };
    }
    case 'survey': {
      if (ctx.state.faithful) throw new Error('Le relevé est déjà fait : appelle save_scene.');
      const reference = ctx.state.reference;
      if (!reference) throw new Error('survey relève une photo jointe.');
      const [w, h] = imageSize(reference), provider = activeProvider(ctx.config), bridge = needEditor();
      const ask = photoAsker(ctx, reference, bridge, provider);
      const notes = [];
      const faithful = args.style === 'photo';
      // Atelier de tracé : le plan vient des formes corrigées à la main, sans modèle.
      const plan = args.plan ? structuredClone(args.plan) : await runSurvey(ask, note => { notes.push(note); ctx.emit?.({ type: 'status', text: `Relevé : ${note}` }); }, { photo: faithful });
      if (plan.room) {
        const fine = await bridge.call('gray', { reference, width: 1344 });
        const placed = await withDistances(plan, reference, ctx.signal);
        const made = rebuildRoom(placed, { width: fine.width, height: fine.height, data: Buffer.from(fine.data, 'base64') });
        ctx.emit?.({ type: 'status', text: `Construction : ${made.note}` });
        const allowed = ctx.state.allowCamera;
        ctx.state.composingCamera = ctx.state.allowCamera = true;
        try { await operate('set_camera', made.camera); } finally { ctx.state.allowCamera = allowed; ctx.state.composingCamera = false; }
        const saved = await saveModel(ctx.dir, `piece-photo-${Date.now().toString(36)}.glb`, made.glb);
        lastBuild = { meshes: made.meshes, textures: made.textures, camera: made.camera, path: saved.path };
        await bridge.call('refresh', { models: true });
        const lines = made.garlands.flatMap(({ name, points, colors }) => planGarland({ style: 'path', name, points, colors: colors ?? 'warm', greenery: true, sag: 0, density: 12 }));
        const elements = [{ type: 'model', model: saved.path, name: 'Pièce', position: [0, 0, 0] }, ...made.elements, ...lines];
        for (let i = 0; i < elements.length; i += 30) await operate('add_elements', { elements: elements.slice(i, i + 30) });
        await operate('set_scene_settings', { settings: { snow: false, fog: false, exposure: 1.1 } });
        const image = await bridge.call('sketch', { scene: await sceneId(), reference, aspect: w / h, lines: [] });
        ctx.state.faithful = true;
        return { text: `Relevé et construction faits, scène VERROUILLÉE : appelle seulement save_scene. ${made.note}.`, images: [image] };
      }
      // La perspective est lue sur la photo ; sans deux directions lisibles, façade à plat.
      const fine = faithful ? null : await bridge.call('gray', { reference, width: Math.min(1600, Math.max(1344, w)) });
      const rebuilt = fine && rebuild(plan, { width: fine.width, height: fine.height, data: Buffer.from(fine.data, 'base64') });
      if (rebuilt) {
        Object.assign(plan, { horizon: rebuilt.horizon, fov: rebuilt.fov }); notes.push(rebuilt.note);
        // Aucun arbre devant la maison : ceux qui la chevauchent passent derrière.
        const [left, right] = rebuilt.span;
        plan.trees = plan.trees.map(tree => tree.box[2] > left - 30 && tree.box[0] < right + 30 ? { ...tree, distance: rebuilt.distance + 9 } : tree);
      }
      if (!faithful) Object.assign(plan, makeFaithful(plan, w / h));
      // Chaque pièce prend la teinte relevée sur la photo à son emplacement.
      if (!faithful) await paint(plan, bridge, reference);
      Object.assign(ctx.state, { drawing: plan, pipeline: newPipeline(), built: {}, lastBuild: null, fitted: true });
      // Le relevé vaut plan validé ; le code enchaîne ensuite toutes les étapes de construction.
      const allowed = ctx.state.allowCamera;
      ctx.state.composingCamera = ctx.state.allowCamera = true;
      try { await operate('set_camera', cameraFrom(plan)); } finally { ctx.state.allowCamera = allowed; ctx.state.composingCamera = false; }
      pass(ctx.state.pipeline);
      if (faithful) {
        // Fidélité photo : Blender monte la coque et y projette la photo ; le moteur garde ciel, neige, lac et arbres.
        const view = makeDrawingView(plan, w / h);
        // Le bord de l'image photo reste le repère : l'arbre qui cache le bâtiment n'est pas replanté devant.
        plan.shell.outline = snapPath(await grayOf(ctx, bridge), plan.shell.outline, { closed: true, radius: 8 });
        const shell = shellModel(view, plan);
        ctx.emit?.({ type: 'status', text: 'Construction : Blender monte le bâtiment et projette la photo' });
        await ensureBlender({ blenderPath: ctx.config.blenderPath, signal: ctx.signal });
        const out = await buildModel({ name: 'maison', house: { meshes: shell.meshes, camera: { ...cameraFrom(plan), aspect: w / h }, photo: reference, project: true } }, { blenderPath: ctx.config.blenderPath, signal: ctx.signal });
        const saved = await saveModel(ctx.dir, `maison-${Date.now().toString(36)}.glb`, out.bytes);
        await bridge.call('refresh', { models: true });
        await operate('add_elements', { elements: [
          { type: 'model', model: saved.path, name: 'Maison (photo)', position: [0, 0, 0] },
          { type: 'horizon', name: 'Ciel et lointains', params: { mood: plan.sky ?? 'twilight', mountains: true, light: 1.6 } }
        ] });
        await operate('set_scene_settings', { settings: { fog: false, exposure: 1 } });
        const xs = plan.shell.outline.map(p => p[0]), left = Math.min(...xs) - 30, right = Math.max(...xs) + 30;
        // Un arbre devant le bâtiment le cacherait : on ne garde que ceux des côtés, repoussés derrière lui.
        const sides = { trees: plan.trees.filter(tree => (tree.box[0] + tree.box[2]) / 2 < left || (tree.box[0] + tree.box[2]) / 2 > right).map(tree => ({ ...tree, distance: shell.distance + 4 })) };
        const behind = treesFrom(view, { ...plan, ...sides });
        const lake = lakeFrom(view, plan);
        if (lake) lake.edge = Math.max(lake.edge, lake.side === 'front' ? -shell.distance + 6 : 8);
        await execute('build_landscape', { lake: lake ?? undefined, snow: 'low' }, ctx);
        if (behind.length || plan.forest) await execute('plant', { trees: behind.length ? behind : [{ kind: 'fir', x: -12, z: -28, height: 8 }], forest: plan.forest === true, drawn: true }, ctx);
        while (stageOf(ctx.state.pipeline)?.id !== 'final') pass(ctx.state.pipeline);
        const image = await bridge.call('sketch', { scene: await sceneId(), reference, aspect: w / h, lines: [] });
        ctx.state.faithful = true;
        return { text: `Bâtiment monté dans Blender (${out.objects} volumes, photo projetée) : ${notes.join(' ; ')}. À gauche la photo, à droite la scène. La reproduction est TERMINÉE et verrouillée : ne déplace et n’ajoute rien, appelle seulement save_scene.`, images: [image] };
      }
      // Arbres générés pour la photo : posés tels quels, hors de la forêt du moteur.
      const generated = (plan.trees ?? []).filter(tree => plan.treeModels?.[tree.kind]);
      if (generated.length) plan.trees = plan.trees.filter(tree => !generated.includes(tree));
      const failed = [];
      // La maison reconstruite remplace les étapes de la façade à plat.
      const done = new Set(['inside']);
      if (rebuilt) {
        // Éclairage d'heure bleue ; le ciel garde sa teinte bleu-violet à horizon rose, celle des photos.
        if ((plan.sky ?? 'twilight') === 'twilight') await operate('set_scene_settings', { settings: { skyMood: 'blueHour' } });
        // Couronnes déjà posées sur la façade reconstruite : pas de seconde fois.
        plan.objects = (plan.objects ?? []).filter(item => item.kind !== 'wreath');
        for (const id of ['volumes', 'roofs', 'openings', 'details', 'decks', 'garlands']) done.add(id);
        ctx.emit?.({ type: 'status', text: `Construction : ${rebuilt.note}` });
        const saved = await saveModel(ctx.dir, `maison-${Date.now().toString(36)}.glb`, rebuilt.glb);
        lastBuild = { meshes: rebuilt.meshes, textures: rebuilt.textures, camera: rebuilt.camera, path: saved.path };
        await bridge.call('refresh', { models: true });
        const lines = rebuilt.garlands.flatMap(({ name, points, colors, greenery }) => planGarland({ style: 'path', name, points, colors: colors ?? 'warm', greenery, sag: 0, density: greenery ? 6 : 12 }));
        const lights = rebuilt.spill.map(({ position, size }) => ({ type: 'light', name: 'Lueur des baies', position, params: { kind: 'point', color: '#ffa94e', intensity: Math.round(Math.min(13, 6 + size)), distance: 7 } }));
        lights.push(...(rebuilt.eaves ?? []).map(position => ({ type: 'light', name: 'Spot sous la rive', position, params: { kind: 'point', color: '#ffb35c', intensity: .9, distance: 2.2 } })));
        const elements = [{ type: 'model', model: saved.path, name: 'Maison', position: [0, 0, 0] }, ...rebuilt.glazing, ...(rebuilt.wreaths ?? []), ...lines, ...lights];
        for (let i = 0; i < elements.length; i += 30) await operate('add_elements', { elements: elements.slice(i, i + 30) });
      }
      for (let stage = stageOf(ctx.state.pipeline); stage && stage.id !== 'final'; stage = stageOf(ctx.state.pipeline)) {
        const at = ctx.state.pipeline.index;
        // L'intérieur est peint dans les baies : rien à meubler derrière des murs pleins.
        if (!done.has(stage.id)) {
          ctx.emit?.({ type: 'status', text: `Construction : ${stage.label}` });
          try { await buildStage(ctx, { execute, operate, readDoc, sceneId, needEditor }); } catch (error) {
            if (error.name === 'AbortError') throw error;
            failed.push(`${stage.label} : ${error.message}`);
          }
        }
        if (ctx.state.pipeline.index === at) pass(ctx.state.pipeline);
      }
      if (generated.length) {
        const made = treesFrom(makeDrawingView(plan, w / h), { trees: generated });
        await operate('add_elements', { elements: made.map((tree, i) => { const size = Math.round(Math.min(18, Math.max(2, tree.height)) / 10 * 100) / 100; return { type: 'model', model: plan.treeModels[generated[i].kind], name: `Arbre ${i + 1}`, position: [tree.x, 0, tree.z], rotation: [0, (i * 67) % 360, 0], scale: [size, size, size] }; }) });
      }
      // Le sapin décoré de la photo : un sapin de Noël du catalogue, à sa place et à sa taille.
      const view = makeDrawingView(plan, w / h);
      const lit = treesFrom(view, { trees: (plan.decorated ?? []).map(box => ({ box, kind: 'fir' })) });
      if (lit.length) await operate('add_elements', { elements: lit.slice(0, 3).map((tree, i) => ({ type: 'tree', name: `Sapin illuminé ${i + 1}`, position: [tree.x, 0, tree.z], params: { height: Math.min(6, Math.max(1, tree.height)), snow: true, lights: true } })) });
      const image = await bridge.call('sketch', { scene: await sceneId(), reference, aspect: w / h, lines: [] });
      ctx.state.faithful = true;
      return { text: `Relevé et construction faits, scène VERROUILLÉE : appelle seulement save_scene. ${notes.join(' ; ')}. ${describeVolumes(houseModel(view, plan, ['volumes']).volumes)}.${failed.length ? ` Étapes en échec : ${failed.join(' | ')}.` : ''} L’image : la photo à gauche, ta scène à droite.`, images: [image] };
    }
    case 'build':
      return buildStage(ctx, { execute, operate, readDoc, sceneId, needEditor });
    case 'review_stage': {
      if (!ctx.state.pipeline) throw new Error('Aucune étape en cours : commence par draw.');
      // Le plan n'est pas validé sans avoir repris au moins une fois les points douteux.
      if (stageOf(ctx.state.pipeline)?.id === 'plan' && args.verdict === 'ok' && !ctx.state.moved && !ctx.state.insisted && ctx.state.gray) {
        const weak = weakSegments(ctx.state.drawing, ctx.state.gray);
        ctx.state.insisted = true;
        if (weak.length) throw new Error(`Avant de valider : relis la loupe case par case, en particulier ${weak.map(item => `${item.a} et ${item.b}`).join(' ; ')}. Corrige avec draw moves:[{id, to:[x,y]}] (les toits d’abord), puis review_stage.`);
      }
      return { text: review(ctx.state.pipeline, args) };
    }
    case 'build_landscape': {
      let doc = await readDoc();
      const old = doc.elements.filter(element => (ctx.state.landscape ?? []).includes(element.id)).map(element => element.id);
      if (old.length) { await operate('remove_elements', { ids: old }); doc = await readDoc(); }
      const before = new Set(doc.elements.map(element => element.id));
      const elements = [];
      if (args.lake) {
        // Rive tracée : le lac pose lui-même pierres et neige.
        const shore = args.lake.shore?.length > 1 ? null : shorePiece(args.lake);
        elements.push(lakeSpec(args.lake), ...(shore ? [{ type: 'model', model: await saveObject(shore.key, shore.name, shore.parts), name: shore.name, position: shore.position }] : []));
      }
      // Relief de neige : des congères de tailles variées, jamais sur l'eau.
      const relief = { low: [6, .15], medium: [10, .28], high: [14, .45] }[args.snow ?? 'medium'] ?? [10, .28];
      const water = elements[0];
      for (let i = 0; i < relief[0]; i++) {
        const x = ((i * 37) % 27) - 13, z = -((i * 17) % 13) - 5 + (i % 3);
        if (water && onWater(water, x, z)) continue;
        elements.push({ type: 'snowdrift', name: 'Congère', position: [x, 0, z], rotation: [0, (i * 71) % 180, 0], params: { width: 2 + (i % 4), depth: 1.4 + (i % 3) * .7, height: Math.round(relief[1] * (.6 + (i % 5) * .2) * 100) / 100, seed: i + 1 } });
      }
      await operate('add_elements', { elements });
      await operate('set_scene_settings', { settings: { snow: true, snowSpeed: .4 } });
      doc = await readDoc();
      ctx.state.landscape = doc.elements.filter(element => !before.has(element.id)).map(element => element.id);
      return { text: `Décor naturel posé (ciel, massifs${args.lake ? ', lac réfléchissant, rive' : ''}, congères). Regarde avec measure, puis review_stage.` };
    }
    case 'plant': {
      let doc = await readDoc();
      const old = doc.elements.filter(element => (ctx.state.planted ?? []).includes(element.id)).map(element => element.id);
      if (old.length) { await operate('remove_elements', { ids: old }); doc = await readDoc(); }
      const before = new Set(doc.elements.map(element => element.id));
      const models = new Map(), elements = [];
      for (const tree of (Array.isArray(args.trees) ? args.trees : []).slice(0, 60)) {
        if (![tree?.x, tree?.z, tree?.height].every(v => Number.isFinite(Number(v)))) continue;
        const height = Math.max(1, Math.min(16, Number(tree.height))), position = [Number(tree.x), 0, Number(tree.z)];
        if (!tree.kind || tree.kind === 'fir') { elements.push({ type: 'conifer', name: 'Sapin', position, rotation: [0, (elements.length * 67) % 360, 0], params: { height } }); continue; }
        // Pin : un tronc nu et la ramure photo des sapins de l'application, haut perchée.
        if (tree.kind === 'pine') {
          const key = `tronc-${Math.round(height)}`;
          if (!models.has(key)) models.set(key, await saveObject(key, 'Tronc de pin', [{ shape: 'cylinder', size: [height * .045, height * .6, height * .045], position: [0, height * .3, 0], finish: 'wood', color: '#6b4a35', roughness: .95 }]));
          elements.push({ type: 'model', model: models.get(key), name: 'Tronc de pin', position }, { type: 'conifer', name: 'Pin', position: [position[0], height * .42, position[2]], params: { height: height * .58 } });
          continue;
        }
        const key = `${tree.kind}-${Math.round(height)}`;
        if (!models.has(key)) models.set(key, await saveObject(key, tree.kind, buildObject({ kind: tree.kind, size: [height * .4, height, height * .4] }).parts));
        elements.push({ type: 'model', model: models.get(key), name: tree.kind === 'birch' ? 'Bouleau' : tree.kind === 'pine' ? 'Pin' : 'Arbre nu', position });
      }
      if (!elements.length) throw new Error('trees : [{kind, x, z, height}], un par arbre visible sur la photo.');
      if (args.forest) forestSpecs(ctx.state.volumes ?? [{ position: [0, 0, -8], info: { width: 10, depth: 6 } }], {}).filter(tree => !tree.model).forEach((tree, i) => {
        // Forêt mêlée : hauteurs inégales, un pin étagé sur trois et quelques bouleaux quand ils ont été générés.
        // Au fond, les cimes dépassent le faîte, comme sur les photos : sinon la forêt disparaît derrière la maison.
        const height = Math.round(tree.params.height * (1.2 + (i * 37 % 11) / 20) * 10) / 10, kind = i % 3 === 1 ? 'pine' : i % 11 === 5 ? 'birch' : null, model = args.species?.[kind];
        if (!model) { elements.push({ ...tree, params: { ...tree.params, height } }); return; }
        const size = Math.round(height * (kind === 'pine' ? 1.15 : .95) / 10 * 100) / 100;
        elements.push({ type: 'model', model, name: kind === 'pine' ? 'Pin' : 'Bouleau', position: tree.position, rotation: tree.rotation, scale: [size, size, size] });
      });
      // Un arbre ne doit ni pousser dans le lac ni masquer la maison : il est écarté et signalé.
      const camera = doc.camera, lake = doc.elements.find(element => element.type === 'icelake'), refused = [];
      const house = ctx.state.exterior?.length && camera ? (await needEditor().call('inspect', { scene: doc.id })).items.filter(item => item.box && ctx.state.exterior.includes(item.id)) : [];
      let aspect = 16 / 9;
      if (ctx.state.reference) { const [w, h] = imageSize(ctx.state.reference); aspect = w / h; }
      const shown = house.map(item => makeViewBox(camera, aspect, item.box)).filter(Boolean);
      const frame = shown.length ? [0, 1, 2, 3].map(k => (k < 2 ? Math.min : Math.max)(...shown.map(box => box[k]))) : null;
      const far = point => Math.hypot(point[0] - camera.position[0], point[2] - camera.position[2]);
      const nearest = house.length ? Math.min(...house.map(item => far([(item.box.min[0] + item.box.max[0]) / 2, 0, item.box.max[2]]))) : 0;
      const kept = elements.filter(element => {
        const [x, y, z] = element.position, height = element.params?.height ?? 6;
        const wet = lake && onWater(lake, x, z);
        const box = frame && far(element.position) < nearest && makeViewBox(camera, aspect, { min: [x - height * .2, y, z - height * .2], max: [x + height * .2, y + height, z + height * .2] });
        const cover = box ? Math.max(0, Math.min(box[2], frame[2]) - Math.max(box[0], frame[0])) / (frame[2] - frame[0]) : 0;
        if (wet || cover > (args.drawn ? .6 : .12)) { refused.push(`[${Math.round(x)}, ${Math.round(z)}] ${wet ? 'dans le lac' : 'devant la maison'}`); return false; }
        return true;
      });
      elements.length = 0; elements.push(...kept);
      for (let i = 0; i < elements.length; i += 30) await operate('add_elements', { elements: elements.slice(i, i + 30) });
      doc = await readDoc();
      ctx.state.planted = doc.elements.filter(element => !before.has(element.id)).map(element => element.id);
      return { text: `${refused.length ? `Refusés : ${refused.slice(0, 8).join(', ')}. ` : ''}${ctx.state.planted.length} arbre(s) plantés. Compare chaque groupe avec la photo (measure, zoom), puis review_stage.` };
    }
    case 'furnish_exterior': {
      const volumes = ctx.state.volumes ?? [];
      if (!volumes.length) throw new Error('Aucun volume construit : build_exterior d’abord.');
      let doc = await readDoc();
      const old = doc.elements.filter(element => (ctx.state.furniture ?? []).includes(element.id)).map(element => element.id);
      if (old.length) { await operate('remove_elements', { ids: old }); doc = await readDoc(); }
      const before = new Set(doc.elements.map(element => element.id)), elements = [];
      for (const [index, room] of (Array.isArray(args.rooms) ? args.rooms : []).slice(0, 6).entries()) {
        const volume = volumes.find(item => item.name.toLowerCase() === String(room?.volume ?? '').toLowerCase()) ?? volumes[index];
        if (!volume) continue;
        const [cx, floor, cz] = volume.position, { width, depth, height } = volume.info;
        const clamp = (value, span) => Math.max(-span / 2 + .3, Math.min(span / 2 - .3, Number(value) || 0));
        for (const [i, item] of (Array.isArray(room.items) ? room.items : []).slice(0, 14).entries()) {
          const position = [cx + clamp(item.x, width), floor + .08 + Math.max(0, Number(item.y) || 0), cz + clamp(item.z, depth)];
          if (item.kind === 'tree') { elements.push({ type: 'tree', name: 'Sapin intérieur', position, params: { height: Math.max(.5, Math.min(height + 1.5, Number(item.height) || 2)), lights: true, ornaments: true } }); continue; }
          const size = [item.width, item.height, item.depth].map(Number);
          try {
            const object = buildObject({ kind: kindOf(item.kind) ?? item.kind, size: size.every(v => v > 0) ? size : undefined, color: item.color, name: item.kind });
            elements.push({ type: 'model', model: await saveObject(`${object.kind}-${index}-${i}`, `${item.kind} intérieur`, object.parts), name: `${item.kind} intérieur`, position, scale: object.scale });
          } catch { /* genre inconnu : à modéliser avec sculpt */ }
        }
        elements.push({ type: 'light', name: 'Lumière intérieure', position: [cx, floor + height - .7, cz + depth * .1], params: { kind: 'point', color: '#ffb870', intensity: 10, distance: Math.max(width, depth) } });
      }
      if (!elements.length) throw new Error('rooms : [{volume, items:[{kind, x, z}]}].');
      for (let i = 0; i < elements.length; i += 30) await operate('add_elements', { elements: elements.slice(i, i + 30) });
      doc = await readDoc();
      ctx.state.furniture = doc.elements.filter(element => !before.has(element.id)).map(element => element.id);
      return { text: `${ctx.state.furniture.length} élément(s) posés à l’intérieur. Zoome sur chaque baie, puis review_stage.` };
    }
    case 'design_house': {
      const { scene: _scene, id, position, rotation, ...wanted } = args;
      if (!id) {
        const plan = planFromArgs(wanted);
        if (!wanted.template && !wanted.blocks) throw new Error('Donne « template » ou « blocks » (get_catalog section house).');
        return { text: await operate('add_elements', { elements: [{ type: 'customhouse', name: plan.name || 'Maison', position: position ?? [0, 0, 0], rotation, params: { plan } }] }) };
      }
      const element = (await readDoc()).elements.find(item => item.id === id);
      if (element?.type !== 'customhouse') throw new Error(`« ${id} » n’est pas une maison sur mesure.`);
      const plan = planFromArgs(wanted, structuredClone(element.params.plan));
      return { text: await operate('update_elements', { updates: [{ id, position, rotation, params: { plan } }] }) };
    }
    case 'build_exterior': {
      // La couleur des murs est relevée sur la photo, pas devinée.
      let blocks = args.blocks;
      // Le relevé est pris dans la pénombre : la matière, elle, doit rester lisible une fois éclairée.
      const brighten = hex => /^#[0-9a-f]{6}$/i.test(hex ?? '') ? `#${[1, 3, 5].map(i => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * 1.5 + 12)).toString(16).padStart(2, '0')).join('')}` : undefined;
      const wanted = ctx.state.reference && editor && Array.isArray(blocks) ? blocks.map(block => Array.isArray(block?.photo_box) && block.photo_box.length === 4 && !block.color) : [];
      if (wanted.some(Boolean)) {
        const colors = await editor.call('sample', { reference: ctx.state.reference, boxes: blocks.filter((_, i) => wanted[i]).map(block => block.photo_box.map(v => Math.max(0, Math.min(1, Number(v) / 1000)))) }).catch(() => []);
        let next = 0;
        blocks = blocks.map((block, i) => wanted[i] ? { ...block, color: brighten(colors[next++]) } : block);
      }
      const plan = planExterior({ ...args, blocks });
      ctx.state.volumes = plan.pieces.filter(piece => piece.key.startsWith('volume')).map(({ name, position, info }) => ({ name, position, info }));
      let doc = await readDoc();
      // Une nouvelle construction remplace la précédente, pas le reste de la scène.
      const old = doc.elements.filter(element => (ctx.state.exterior ?? []).includes(element.id)).map(element => element.id);
      if (old.length) { await operate('remove_elements', { ids: old }); doc = await readDoc(); }
      const before = new Set(doc.elements.map(element => element.id));
      const elements = [];
      for (const piece of plan.pieces) elements.push({ type: 'model', model: await saveObject(piece.key, piece.name, piece.parts), name: piece.name, position: piece.position });
      // Intérieurs réels derrière les baies : meubles séparés, mêmes matières que le reste.
      let lamps = 0;
      for (const piece of args.furnish === false ? [] : plan.pieces) {
        for (const [i, item] of (piece.interior?.items ?? []).entries()) {
          const kind = kindOf(item.kind) ?? item.kind;
          let object;
          try { object = buildObject({ kind, size: item.size, color: item.color, material: item.material, name: item.name }); } catch { continue; }
          elements.push({ type: 'model', model: await saveObject(`${item.kind}-${piece.key}-${i}`, item.name, object.parts), name: item.name, position: item.position, rotation: item.rotation, scale: object.scale });
        }
        for (const element of piece.interior?.elements ?? []) if (element.type !== 'light' || ++lamps <= 3) elements.push(element);
      }
      if (args.lake) {
        // Rive tracée : le lac pose lui-même pierres et neige.
        const shore = args.lake.shore?.length > 1 ? null : shorePiece(args.lake);
        elements.push(lakeSpec(args.lake), ...(shore ? [{ type: 'model', model: await saveObject(shore.key, shore.name, shore.parts), name: shore.name, position: shore.position }] : []));
      }
      // Le ciel va avec la construction : la base vide n'a qu'un fond nuit.
      if (args.sky && !doc.elements.some(element => element.type === 'horizon')) elements.push({ type: 'horizon', name: 'Ciel et lointains', params: { mood: args.sky, light: 1.6 } });
      if (args.sky) await operate('set_scene_settings', { settings: { fog: false, exposure: 1.3 } });
      if (args.railing_garlands) for (const piece of plan.pieces) for (const [from, to] of piece.lines ?? []) {
        elements.push(...planGarland({ style: 'path', points: [from, to], sag: .16, density: 14, greenery: true, name: 'Guirlande de rambarde' }));
      }
      if (args.trees !== false) {
        const models = new Map();
        const listed = Array.isArray(args.trees) ? args.trees.slice(0, 40).filter(tree => [tree?.x, tree?.z, tree?.height].every(v => Number.isFinite(Number(v)))).map(tree => {
          const height = Math.max(1, Math.min(16, Number(tree.height))), position = [Number(tree.x), 0, Number(tree.z)];
          return tree.kind === 'fir' || !tree.kind ? { type: 'conifer', name: 'Sapin', position, params: { height } } : { model: tree.kind, size: [height * .4, height, height * .4], position };
        }) : null;
        const planted = listed?.length ? [...listed, ...(args.forest ? forestSpecs(plan.pieces.filter(piece => piece.info.width), { lake: args.lake }).filter(tree => !tree.model) : [])] : forestSpecs(plan.pieces.filter(piece => piece.info.width), { lake: args.lake });
        for (const tree of planted) {
          if (!tree.model) { elements.push(tree); continue; }
          const key = `${tree.model}-${tree.size[1]}`;
          if (!models.has(key)) models.set(key, await saveObject(key, tree.model, buildObject({ kind: tree.model, size: tree.size }).parts));
          elements.push({ type: 'model', model: models.get(key), name: tree.model === 'pine' ? 'Pin' : 'Bouleau', position: tree.position });
        }
      }
      // Lumière chaude débordant des grandes baies sur la neige et le bois.
      for (const piece of plan.pieces.filter(piece => piece.key.startsWith('volume')).slice(0, 4)) {
        elements.push({ type: 'light', name: 'Lueur des baies', position: [piece.position[0], piece.position[1] + 2, piece.position[2] + piece.info.depth / 2 + 1], params: { kind: 'point', color: '#ffb060', intensity: 14, distance: 9 } });
      }
      for (let i = 0; i < elements.length; i += 30) await operate('add_elements', { elements: elements.slice(i, i + 30) });
      doc = await readDoc();
      ctx.state.exterior = doc.elements.filter(element => !before.has(element.id)).map(element => element.id);
      let framed = '';
      const frame = Array.isArray(args.frame) ? args.frame.map(v => Number(v) / 1000) : null;
      if (frame?.length === 4 && frame[2] > frame[0] && frame[3] > frame[1]) {
        const seen = await needEditor().call('inspect', { scene: doc.id });
        const boxes = seen.items.filter(item => item.box && ctx.state.exterior.includes(item.id) && !/lac|guirlande/i.test(item.id)).map(item => item.box);
        const bounds = { min: [0, 1, 2].map(k => Math.min(...boxes.map(b => b.min[k]))), max: [0, 1, 2].map(k => Math.max(...boxes.map(b => b.max[k]))) };
        let aspect = 16 / 9;
        if (ctx.state.reference) { const [w, h] = imageSize(ctx.state.reference); aspect = w / h; }
        const { error, ...camera } = fitCamera(bounds, frame, { angle: Number(args.view_angle) || 0, cameraHeight: Number(args.camera_height) || 2, horizon: args.horizon > 1 ? args.horizon / 1000 : args.horizon ?? .55, aspect });
        ctx.state.composingCamera = true;
        const allow = ctx.state.allowCamera;
        ctx.state.allowCamera = true;
        try { await operate('set_camera', camera); } finally { ctx.state.allowCamera = allow; ctx.state.composingCamera = false; }
        ctx.state.fitted = true;
        framed = ` Caméra calculée d’après le cadre (écart ${Math.round(error * 100)} %) : ne la déplace plus ; si le cadrage diffère, rappelle build_exterior avec un frame corrigé.`;
      }
      const lines = plan.pieces.flatMap(piece => piece.lines ?? []).length;
      const marks = [...plan.pieces.filter(piece => piece.facade).map(piece => piece.facade), ...plan.pieces.flatMap(piece => (piece.lines ?? []).map(([from, to]) => `garde-corps [${from.map(v => Math.round(v * 10) / 10)}] → [${to.map(v => Math.round(v * 10) / 10)}]`))];
      return { text: `Repères 3D pour le décor — ${marks.join(' ; ')}.\nConstruction posée : ${plan.pieces.map(piece => piece.name).join(', ')}${args.lake ? ', lac gelé' : ''}.${framed}${lines && !args.railing_garlands ? ` ${lines} rambardes peuvent recevoir une guirlande.` : ''} Compare maintenant avec la photo (screenshot ou compare_elements), puis rappelle build_exterior avec les valeurs corrigées si la silhouette diffère, et ajoute sapins, guirlandes et décor.` };
    }
    case 'optimize_scene':
    case 'cut_zone': {
      const doc = await readDoc();
      const seen = await needEditor().call('inspect', { scene: doc.id });
      const camera = doc.camera ?? { position: [0, 2, 8], target: [0, 1.5, 0], fov: 55 };
      let ids, detail, hidden = true;
      if (name === 'optimize_scene') {
        const plan = planCleanup({ elements: doc.elements, items: seen.items, camera, room: ctx.state.room });
        ids = plan.map(item => item.id);
        detail = plan.map(item => `${item.id} : ${item.reason}`).join(' ; ');
        if (args.dry_run) return { text: ids.length ? `À masquer : ${detail}.` : 'Rien de superflu.' };
      } else {
        const zone = (Array.isArray(args.box) ? args.box : []).map(v => Number(v) / 1000);
        if (zone.length !== 4 || !zone.every(Number.isFinite) || zone[2] <= zone[0] || zone[3] <= zone[1]) throw new Error('box : [gauche, haut, droite, bas] de 0 à 1000.');
        ids = inZone({ items: seen.items, camera, zone });
        // Les murs et le sol traversent la zone sans en faire partie.
        ids = ids.filter(id => !/^(sol|parquet|mur|plafond)/i.test(doc.elements.find(item => item.id === id)?.name ?? ''));
        hidden = args.restore !== true;
        detail = ids.join(', ');
      }
      if (!ids.length) return { text: name === 'cut_zone' ? 'Aucun élément ajouté dans cette zone. Le décor de base se retire avec set_base_objects.' : 'Rien de superflu : la scène est propre.' };
      for (let i = 0; i < ids.length; i += 40) await operate('update_elements', { updates: ids.slice(i, i + 40).map(id => ({ id, hidden })) });
      return { text: `${ids.length} élément(s) ${hidden ? 'masqué(s), sans suppression' : 'réaffiché(s)'} : ${detail}.` };
    }
    case 'frame_view': {
      const doc = await readDoc();
      const seen = await needEditor().call('inspect', { scene: doc.id });
      const boxes = new Map(seen.items.filter(item => item.box).map(item => [item.id, item.box]));
      const asked = (Array.isArray(args.subjects) ? args.subjects : []).flatMap(subject => findTargets(subject, doc.elements));
      // Sans consigne : les sujets, pas la lisière ni les lueurs.
      const main = doc.elements.filter(element => !['conifer', 'light', 'tracks', 'snowdrift'].includes(element.type) && !/^(sol|parquet|mur|plafond|poutre|lac|ciel)/i.test(element.name ?? '')).map(element => element.id);
      const ids = (asked.length ? asked : main.length ? main : doc.elements.map(element => element.id)).filter(id => boxes.has(id));
      if (!ids.length) throw new Error('Rien à cadrer : ajoute d’abord des éléments.');
      const camera = frameCamera(ids.map(id => boxes.get(id)), { angle: args.angle, inside: ctx.state.room });
      await operate('set_camera', camera);
      return { text: `Cadrage calculé sur ${ids.length} sujet(s), angle « ${args.angle ?? 'front'} » : caméra [${camera.position}], cible [${camera.target}], champ ${camera.fov}°.` };
    }
    case 'compose_scene': {
      let doc = await readDoc();
      if (['fireplace', 'tree', 'cabin'].includes(doc.base)) throw new Error(`« ${doc.id} » est un intérieur (base ${doc.base}) : compose_scene construit des extérieurs. Demande une nouvelle scène, ou complète celle-ci avec add_elements.`);
      // Un second appel remplace la composition précédente de cette conversation, jamais le travail d'avant.
      const previous = (ctx.state.composed ?? []).filter(id => doc.elements.some(element => element.id === id));
      if (previous.length) { await operate('remove_elements', { ids: previous }); doc = await readDoc(); }
      const before = new Set(doc.elements.map(element => element.id)), fresh = !doc.elements.length;
      const plan = composeScene({ theme: args.theme, richness: args.richness, seed: Number(args.seed) || 1, existing: doc.elements, trees: await treeIds() });
      // Posé par plans, du sujet vers le fond : on voit le décor se construire.
      await operate('add_elements', { elements: plan.elements });
      ctx.state.composed = (await readDoc()).elements.filter(element => !before.has(element.id)).map(element => element.id);
      // Scène vierge : caméra et ambiance. Sinon les réglages de l'utilisateur restent.
      if (fresh || previous.length) {
        await operate('set_camera', plan.camera);
        await operate('set_scene_settings', { settings: plan.settings });
      }
      if (ctx.state.progress) Object.assign(ctx.state.progress, { camera: true, structure: true });
      const groups = new Map();
      for (const element of plan.elements) { const label = element.name.replace(/ \d+$/, ''); groups.set(label, (groups.get(label) ?? 0) + 1); }
      return { text: `Décor « ${plan.theme} » posé, ${ctx.state.composed.length} éléments : ${[...groups].map(([label, count]) => `${count} × ${label}`).join(', ')}.${fresh || previous.length ? ' Caméra, ambiance et neige réglées.' : ' Caméra et ambiance de la scène conservées.'} Ids : ${ctx.state.composed.join(', ')}.\nÉtape suivante : ajoute ce que la demande précise et qui manque, puis screenshot.` };
    }
    case 'scatter': {
      const doc = await readDoc();
      const count = Math.max(1, Math.min(40, Math.round(Number(args.count)) || 1));
      if (!ELEMENT_TYPES[args.type] || args.type === 'model') throw new Error(`type : ${Object.keys(ELEMENT_TYPES).filter(type => type !== 'model').join(', ')}.`);
      const radius = footprint({ type: args.type, params: { ...ELEMENT_TYPES[args.type].defaults, ...args.params, ...(Array.isArray(args.height) ? { height: Number(args.height[1] ?? args.height[0]) } : {}) } });
      const ranges = { rotationY: ['conifer', 'snowdrift', 'snowman'].includes(args.type) ? [-180, 180] : undefined,
        height: Array.isArray(args.height) && args.height.length ? [Number(args.height[0]), Number(args.height.at(-1))] : undefined,
        params: Object.fromEntries(Object.entries(args.params ?? {}).map(([key, value]) => [key, Array.isArray(value) ? value : [value]])) };
      const placed = scatterElements({ type: args.type, count, area: { x: Number(args.x), z: Number(args.z), width: Math.abs(Number(args.width)), depth: Math.abs(Number(args.depth)) },
        ranges, models: ['conifer', 'tree'].includes(args.type) ? await treeIds() : [], seed: Number(args.seed) || doc.elements.length + 1, minSpacing: radius * 1.6, existing: doc.elements });
      if (!placed.length) throw new Error('Aucune place libre dans cette zone : agrandis width et depth, ou déplace-la.');
      const note = await operate('add_elements', { elements: placed });
      return { text: `${note}${placed.length < count ? ` Zone pleine : ${placed.length} posés sur ${count} demandés.` : ''}` };
    }
    case 'fix_scene': {
      const doc = await readDoc(), bridge = needEditor();
      const seen = await bridge.call('inspect', { scene: doc.id });
      const light = await bridge.call('light', { scene: doc.id });
      const plan = planFixes({ elements: doc.elements, items: seen.items, camera: doc.camera ?? seen.camera, settings: doc.settings, light });
      if (plan.updates.length) await operate('update_elements', { updates: plan.updates });
      if (plan.camera) await operate('set_camera', plan.camera);
      if (plan.settings) await operate('set_scene_settings', { settings: plan.settings });
      return { text: plan.notes.length ? `${plan.notes.length} correction(s) :\n- ${plan.notes.slice(0, 20).join('\n- ')}` : `Aucun défaut mesurable. ${describeLight(light)}`, fixed: plan.notes.length };
    }
    case 'get_catalog': return { text: await catalog(args.section, ctx.dir, args.types) };
    case 'get_scene': {
      const id = await sceneId();
      const doc = editor ? (await editor.call('get', { scene: id })).doc : await diskScene(id);
      if (!doc) throw new Error(`Scène « ${id} » introuvable.`);
      return { text: JSON.stringify(describeScene(doc)) };
    }
    case 'create_scene': {
      if (editor && ctx.state.allowNewScene === false) throw new Error('L’utilisateur n’a pas demandé de nouvelle scène : travaille dans la scène ouverte. (S’il la demande bien, demande-lui de confirmer « crée une nouvelle scène ».)');
      const taken = [...(await listScenes(ctx.dir)).map(item => item.id), ...Object.keys(BASE_LABELS), 'photo'];
      const id = uniqueId(args.label, taken);
      await saveScene(ctx.dir, createSceneData({ id, base: args.base ?? 'empty', label: args.label }), { id, create: true });
      ctx.state.scene = id;
      await editor?.call('open', { scene: id, refresh: true });
      const next = ctx.state.reference ? ' La scène est vide. Étape suivante : build_room (dimensions, baies « windows », « view », « mezzanine », « kitchen », « stove » d’après la photo), et seulement ensuite les meubles.' : '';
      return { text: `Fond « ${args.label} » créé : id ${id}.${next}` };
    }
    case 'open_scene': {
      const id = await sceneId();
      if (editor) await editor.call('open', { scene: id });
      else if (!(await diskScene(id))) throw new Error(`Scène « ${id} » introuvable.`);
      return { text: `Scène ${id} ouverte.` };
    }
    case 'list_base_objects': return { text: (await needEditor().call('base_objects', { scene: await sceneId() })).objects.join(', ') };
    case 'place_element':
    case 'arrange_copies':
    case 'check_scene': {
      const id = await sceneId();
      const doc = editor ? (await editor.call('get', { scene: id })).doc : await diskScene(id);
      if (!doc) throw new Error(`Scène « ${id} » introuvable.`);
      const items = await layoutBoxes(doc, editor, ctx.dir);
      const boxes = new Map(items.filter(item => item.box).map(item => [item.id, item.box]));
      if (name === 'check_scene') {
        const issues = checkLayout(items.map(item => {
          const type = doc.elements.find(element => element.id === item.id)?.type;
          return { ...item, hanging: HANGING.has(type), flat: FLAT.has(type) };
        }));
        const sizes = items.filter(item => item.box).map(item => `${item.id} : ${item.box.max.map((v, i) => (v - item.box.min[i]).toFixed(2)).join(' × ')} m, centre [${item.box.max.map((v, i) => ((v + item.box.min[i]) / 2).toFixed(2)).join(', ')}]`);
        return { text: `${sizes.join('\n') || 'Aucun élément mesurable.'}\n${issues.length ? `À vérifier :\n- ${issues.join('\n- ')}` : 'Aucun problème détecté.'}` };
      }
      const element = doc.elements.find(item => item.id === args.id);
      if (!element && !doc.elements.length) throw new Error('La scène est vide : rien à placer. Crée d’abord les éléments — build_room pour la pièce, puis use_asset (avec « place ») ou add_elements.');
      if (!element) throw new Error(`Élément « ${args.id} » introuvable (ids : ${doc.elements.map(item => item.id).join(', ') || 'aucun'}).`);
      if (name === 'place_element') return { text: await operate('update_elements', { updates: [placeElement(element, boxes.get(element.id), args, boxes, doc.camera)] }) };
      const { updates, adds } = arrangeCopies(element, args, boxes.get(element.id));
      await operate('update_elements', { updates });
      return { text: await operate('add_elements', { elements: adds }) };
    }
    case 'find_asset': {
      const { results, errors } = await search(args.query, ctx);
      const notes = [...errors, ...(ctx.config.onlineAssets === true ? [] : ['Recherche en ligne désactivée.'])];
      return { text: [results.length ? `${results.length} modèle(s), du plus proche au moins proche :\n${results.map(describeResult).join('\n')}` : 'Aucun modèle existant : crée-le avec build_model.', ...notes].join('\n') };
    }
    case 'use_asset': {
      // Un sapin de Noël est un élément « tree » décoré, pas un arbre de catalogue.
      if (/sapin|christmas ?tree|no[ëe]l.*tree/i.test(args.name ?? '')) throw new Error('Pour le sapin de Noël, utilise add_elements avec type « tree » (height, lights, ornaments) : il est décoré et illuminé.');
      if (!String(args.id).startsWith('local:') && ctx.config.onlineAssets !== true) throw new Error('Le téléchargement de modèles est désactivé (réglages de l’assistant).');
      const { id, name, place: spot, ...changes } = args;
      const asset = await useAsset(ctx.dir, id, { changes, name, fetcher: ctx.fetch, signal: ctx.signal, libraries: ctx.config.assetLibraries });
      if (asset.downloaded || asset.adapted) await editor?.call('refresh', { models: true });
      const info = asset.info ? ` Dimensions : ${asset.info.size.join(' × ')} m ; matériaux : ${asset.info.materials.join(', ')}.` : '';
      const others = asset.others.length ? ` Aussi installés : ${asset.others.join(', ')}.` : '';
      return { text: `${asset.downloaded ? 'Téléchargé' : 'Disponible'}${asset.adapted ? ' et adapté' : ''} : ${asset.path}.${info}${others}${await place(asset.path, name || asset.path.split('/').pop(), spot)}` };
    }
    case 'build_room': {
      // Une photo de grand séjour : les petits modèles sous-estiment toujours le volume, on impose un minimum.
      const atLeast = (value, min) => Math.max(Number(value) || min, min);
      // Taille et cadrage notés dans la fiche, si l'appel ne les redonne pas.
      for (const [key, value] of Object.entries({ ...ctx.state.brief?.camera, ...ctx.state.brief?.room })) if (key !== 'note' && value !== null && args[key] === undefined) args = { ...args, [key]: value };
      if (/\b(jour|journ|day|daylight|overcast|couvert)/i.test(ctx.state.brief?.light ?? '')) args = { ...args, sky: 'day' };
      // Vue trop basse ou trop large : la pièce paraît vide et lointaine.
      const measured = ctx.state.measured;
      const framed = { ...args, camera_height: atLeast(args.camera_height, 2.8), fov: Math.min(Number(args.fov) || 60, 62) };
      const sky = args.sky === 'day' ? 'day' : 'dusk';
      const room = planRoom(measured ? { ...args, width: measured.width, depth: measured.depth, height: measured.height, sky }
        : ctx.state.reference ? { ...framed, width: atLeast(args.width, 13), depth: atLeast(args.depth, 11), height: atLeast(args.height, 6.5), sky } : args), id = await sceneId();
      if (measured) room.camera = measured.camera;
      const doc = editor ? (await editor.call('get', { scene: id })).doc : await diskScene(id);
      // Une pièce déjà construite par cet outil est remplacée, pas superposée.
      const old = (doc?.elements ?? []).filter(element => element.model?.startsWith('content/models/piece-') || element.name === 'Sapin du dehors' || element.name === 'Lumière chaude').map(element => element.id);
      if (old.length) await operate('remove_elements', { ids: old });
      // Textures propres de Poly Haven à la place de celles du projet (usées), si le réseau est permis.
      if (ctx.config.onlineAssets === true) {
        const floorId = ['concrete', 'mixed'].includes(args.floor_material) ? 'concrete_floor_02' : 'wood_floor', woodId = 'oak_veneer_01', plasterId = 'white_plaster_02', lambrisId = 'wood_floor';
        const ready = new Set();
        for (const id of new Set([floorId, woodId, plasterId, lambrisId, 'wood_floor'])) {
          try { await downloadTexture(ctx.dir, id, { fetcher: ctx.fetch, signal: ctx.signal }); ready.add(id); }
          catch (error) { ctx.signal?.throwIfAborted(); }
        }
        for (const piece of room.pieces) for (const part of piece.parts) {
          const id = part.finish === 'concrete' && piece.key === 'sol' ? floorId : part.lambris && ready.has(lambrisId) ? lambrisId : part.texture === 'planks' ? (piece.key === 'sol' ? floorId : piece.key === 'parquet' ? 'wood_floor' : woodId) : !part.texture && part.finish === 'plaster' ? plasterId : null;
          // La photo porte sa couleur : teinte presque neutre.
          // Le lambris brut tire sur le rouge : teinte miel.
          if (id && ready.has(id)) Object.assign(part, { texture: id, color: piece.key === 'sol' || piece.key === 'parquet' ? '#efe6da' : part.lambris ? '#fff4de' : '#fbf3e8' });
        }
      }
      for (const piece of room.pieces) for (const part of piece.parts) delete part.lambris;
      const elements = [], stamp = Date.now().toString(36);
      for (const piece of room.pieces) {
        ctx.signal?.throwIfAborted();
        const recipe = { id: `piece-${piece.key}-${stamp}`, name: { fr: piece.name }, parts: repairParts(piece.parts, { realistic: true, name: piece.name }) };
        const { model } = await saveRecipe(ctx.dir, recipe, {});
        const shelter = piece.shelter ? { params: { shelterWidth: piece.shelter[0], shelterHeight: piece.shelter[1], shelterDepth: piece.shelter[2] } } : {};
        piece.spots.forEach((position, i) => elements.push({ type: 'model', model: model.path, position, ...(piece.yaw ? { rotation: [0, piece.yaw, 0] } : {}), name: piece.spots.length > 1 ? `${piece.name} ${i + 1}` : piece.name, ...shelter }));
      }
      await editor?.call('refresh', { models: true });
      for (const tree of room.trees) elements.push({ type: 'conifer', position: tree.position, params: { height: tree.height }, name: 'Sapin du dehors' });
      for (const light of room.lights) elements.push({ type: 'light', position: light.position, name: 'Lumière chaude', params: { color: '#ffb469', intensity: 14, distance: 9 } });
      await operate('add_elements', { elements });
      await operate('set_camera', room.camera);
      await operate('set_scene_settings', { settings: room.settings });
      if (ctx.state.progress) Object.assign(ctx.state.progress, { camera: true, structure: true, cameraHeight: room.camera.position[1] });
      const before = ctx.state.room;
      ctx.state.room = { width: room.width, depth: room.depth, height: room.height, mezzanine: room.mezzanine, kitchen: room.kitchen };
      let refit = '';
      if (before && ctx.state.furnished && (before.width !== room.width || before.depth !== room.depth || before.height !== room.height)) {
        const scale = (spot) => Array.isArray(spot) ? [spot[0] * room.width / before.width, spot.at(-1) * room.depth / before.depth] : spot;
        const { living, dining, tree, plant } = ctx.state.furnished;
        await runTool('furnish', { ...ctx.state.furnished, living: scale(living), dining: scale(dining), tree: scale(tree), plant: scale(plant) }, ctx);
        refit = ' Le mobilier a été reposé aux nouvelles proportions.';
      }
      return { text: `Pièce ${room.width} × ${room.depth} × ${room.height} m construite, un élément par objet : ${[...new Set(elements.map(element => element.name.replace(/ \d+$/, '')))].join(', ')}. Caméra et ambiance réglées.${refit} Compare avec la photo : si la pièce paraît trop grande (meubles perdus dans le vide) ou trop petite, rappelle build_room avec d’autres width, depth, height. Meuble-la maintenant avec furnish (salon, salle à manger, sapin et cadeaux), en donnant les positions [x, z] vues sur la photo ; complète avec find_asset puis use_asset, sans déplacer l’architecture.` };
    }
    case 'furnish': {
      const id = await sceneId();
      const doc = editor ? (await editor.call('get', { scene: id })).doc : await diskScene(id);
      // Pièce construite plus tôt (autre session) : dimensions courantes par défaut.
      if (!ctx.state.room && !doc?.elements.some(element => element.name === 'Sol')) throw new Error('Construis d’abord la pièce avec build_room.');
      const plan = planFurnish(args, ctx.state.room ?? {});
      // Tous les ensembles déjà posés (pas seulement ceux du dernier appel), pour les reposer si la pièce change.
      ctx.state.furnished = { ...ctx.state.furnished, ...args, groups: [...new Set([...(ctx.state.furnished?.groups ?? []), ...(args.groups?.length ? args.groups : GROUPS)])] };
      // Un ensemble reposé remplace le précédent au lieu de s'y superposer.
      const names = new Set([...plan.items, ...plan.rugs, ...plan.elements, ...plan.pieces].map(item => item.name));
      const old = (doc?.elements ?? []).filter(element => names.has(element.name)).map(element => element.id);
      if (old.length) await operate('remove_elements', { ids: old });
      const elements = [...plan.elements], models = new Map(), missing = [];
      for (const item of plan.items) {
        ctx.signal?.throwIfAborted();
        const key = `${item.asset}|${item.tint ?? ''}`;
        if (!models.has(key)) {
          try {
            if (ctx.config.onlineAssets !== true) throw new Error('téléchargement désactivé');
            const asset = await useAsset(ctx.dir, item.asset, { changes: item.tint ? { tint: item.tint } : {}, fetcher: ctx.fetch, signal: ctx.signal });
            models.set(key, asset.path);
          } catch (error) { ctx.signal?.throwIfAborted(); models.set(key, null); missing.push(`${item.name} (${error.message})`); }
        }
        if (models.get(key)) elements.push({ type: 'model', model: models.get(key), name: item.name, position: item.position, rotation: item.rotation, ...(item.scale ? { scale: item.scale } : {}), ...(item.params ? { params: item.params } : {}) });
      }
      if (plan.rugs.length) await createTexture(ctx.dir, { name: 'tapis-laine', pattern: 'speckle', colors: ['#9c876c', '#5a4a38'] });
      for (const rug of plan.rugs) {
        const recipe = { id: `meuble-tapis-${Date.now().toString(36)}`, name: { fr: rug.name }, parts: [{ shape: 'box', size: rug.size, position: [0, 0, 0], color: '#ffffff', texture: 'tapis-laine', roughness: .95, bevel: .008 }] };
        const { model } = await saveRecipe(ctx.dir, recipe, {});
        elements.push({ type: 'model', model: model.path, name: rug.name, position: rug.position });
      }
      // Meubles composés : une recette par modèle, réutilisée, modifiable dans l'atelier.
      const built = new Map();
      let oak = false;
      if (ctx.config.onlineAssets === true && plan.pieces.length) {
        try { await downloadTexture(ctx.dir, 'oak_veneer_01', { fetcher: ctx.fetch, signal: ctx.signal }); oak = true; }
        catch (error) { ctx.signal?.throwIfAborted(); }
      }
      for (const piece of plan.pieces) {
        if (oak) for (const part of piece.parts) if (part.texture === 'planks') Object.assign(part, { texture: 'oak_veneer_01', color: '#fff6ea' });
        if (!built.has(piece.key)) {
          const recipe = { id: `meuble-${piece.key}-${Date.now().toString(36)}`, name: { fr: piece.name }, parts: repairParts(piece.parts, { realistic: true, name: piece.name }) };
          built.set(piece.key, (await saveRecipe(ctx.dir, recipe, {})).model.path);
        }
        elements.push({ type: 'model', model: built.get(piece.key), name: piece.name, position: piece.position, rotation: piece.rotation });
      }
      await editor?.call('refresh', { models: true });
      await operate('add_elements', { elements });
      return { text: `${elements.length} objets posés : ${elements.map(item => item.name).join(', ')}.${missing.length ? ` Introuvables : ${missing.join(' ; ')}.` : ''} Vérifie avec compare, puis déplace ou redimensionne chaque objet qui ne correspond pas à la photo.` };
    }
    case 'compare': {
      if (!ctx.state.reference) throw new Error('Aucune photo de référence : utilisez screenshot.');
      const image = await needEditor().call('compare', { scene: await sceneId(), reference: ctx.state.reference });
      return { text: 'À gauche la référence, à droite le rendu. Liste les différences (objets manquants, places, tailles, couleurs, lumière, cadrage), puis corrige-les.', images: [image] };
    }
    case 'screenshot': {
      const { stats, ...image } = await needEditor().call('screenshot', { scene: await sceneId(), view: args.view, labels: args.labels, from: args.position, to: args.target });
      const own = !args.position && (!args.view || args.view === 'camera');
      return { text: own ? `Rendu depuis la caméra du fond. ${describeLight(stats)}` : args.view && args.view !== 'camera' ? `Vue ${args.view}.` : 'Vue libre.', images: [image] };
    }
    case 'inspect_scene': {
      const { count, ...image } = await needEditor().call('tour', { scene: await sceneId() });
      const layout = await runTool('check_scene', {}, ctx);
      return { text: `Visite de la scène (vues gauche, droite, près du sol, dessus).\n${layout.text}\nVérifie chaque élément : posé (rien ne flotte ni ne traverse), taille réelle (chaise ≈ 0,9 m, canapé ≈ 2,2 m, table ≈ 0,75 m, grand sapin ≥ 3 m), orientation (sièges vers leur table), aplats sans texture. Corrige avec update_elements ou place_element.`, images: [image] };
    }
    case 'analyze': {
      ctx.state.brief = normalizeBrief(args);
      let measured = '';
      if (args.corners && ctx.state.reference) {
        try {
          const [w, h] = imageSize(ctx.state.reference);
          const scale = value => Array.isArray(value) && value.length === 2 ? value.map((v, i) => Number(v) > 1000 ? v / [w, h][i] : Number(v) > 1 ? v / 1000 : Number(v)) : undefined;
          const solved = solveCamera({ corners: Object.fromEntries(Object.entries(args.corners).map(([key, value]) => [key, scale(value)])), vanishing: scale(args.vanishing) ?? null,
            cameraHeight: ctx.state.brief.camera.camera_height, fov: ctx.state.brief.camera.fov, aspect: w / h });
          if (solved.error > .08) throw new Error('les coins donnés ne forment pas un mur plausible, relis-les');
          ctx.state.measured = solved;
          Object.assign(ctx.state.brief.room, { width: solved.width, depth: solved.depth, height: solved.height });
          Object.assign(ctx.state.brief.camera, { view_angle: solved.angle, camera_height: solved.camera.position[1], fov: solved.camera.fov });
          measured = ` Caméra et pièce calculées d’après la photo : angle ${solved.angle}°, champ ${solved.camera.fov}°, hauteur ${solved.camera.position[1]} m, pièce ${solved.width} × ${solved.depth} × ${solved.height} m. Ne les règle plus à la main.`;
        } catch (error) { measured = ` Coins inexploitables (${error.message}).`; }
      }
      if (args.back_wall && ctx.state.reference && !ctx.state.measured) {
        try {
          const [w, h] = imageSize(ctx.state.reference);
          const room = measureRoom({ backWall: normalizeBox(args.back_wall, [w, h]), cameraHeight: ctx.state.brief.camera.camera_height ?? 1.6,
            fov: ctx.state.brief.camera.fov ?? 55, horizon: args.horizon > 1 ? args.horizon / 1000 : args.horizon ?? .5, aspect: w / h });
          ctx.state.measured = room;
          Object.assign(ctx.state.brief.room, { width: room.width, depth: room.depth, height: room.height });
          measured = ` Dimensions calculées d’après la photo : ${room.width} × ${room.depth} × ${room.height} m.`;
        } catch (error) { measured = ` Mur du fond non exploitable (${error.message}).`; }
      }
      const folder = join(ctx.dir, 'descriptions');
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, 'derniere-analyse.md'), briefText(ctx.state.brief));
      return { text: `Fiche enregistrée (content/descriptions/derniere-analyse.md) : ${ctx.state.brief.elements.length} éléments.${measured} Étape suivante : plan (une tâche par zone ou élément de la fiche), puis build_room avec la taille et le cadrage de la fiche. S’il reste un vrai choix impossible à trancher, ask_user.` };
    }
    case 'ask_user': {
      const question = String(args.question ?? '').trim();
      if (!question) throw new Error('« question » est vide.');
      if ((ctx.state.asked = (ctx.state.asked ?? 0) + 1) > 2) return { text: 'Plus de questions : décide toi-même d’après la photo et dis ce que tu as choisi.' };
      const answer = await ctx.ask?.(question, (Array.isArray(args.options) ? args.options : []).map(String).slice(0, 4));
      return { text: answer ? `Réponse de l’utilisateur : ${answer}` : 'Pas de réponse : décide toi-même d’après la photo et dis ce que tu as choisi.' };
    }
    case 'plan': {
      const tasks = (Array.isArray(args.tasks) ? args.tasks : []).map(item => String(item?.title ?? item).trim()).filter(Boolean).slice(0, 40);
      if (!tasks.length) throw new Error('« tasks » : liste de titres courts.');
      ctx.state.plan = tasks.map(title => ({ title, status: 'todo' }));
      return { text: `Plan de ${tasks.length} tâches :\n${tasks.map((title, i) => `${i + 1}. ${title}`).join('\n')}\nCommence par la tâche 1.${ctx.state.room ? '' : ' Première action à faire maintenant : build_room (ou create_scene si la scène n’existe pas), pas « task ».'}` };
    }
    case 'task': {
      const item = ctx.state.plan?.[Number(args.index) - 1];
      if (!item) throw new Error(ctx.state.plan
        ? `Le plan n’a que ${ctx.state.plan.length} tâches. N’appelle plus « task » : agis (${ctx.state.room ? 'furnish, add_elements, compare' : 'build_room'}).`
        : 'Aucun plan : appelle d’abord plan.');
      item.status = args.status === 'done' ? 'done' : 'doing';
      const left = ctx.state.plan.map((entry, i) => [i + 1, entry]).filter(([, entry]) => entry.status !== 'done');
      return { text: left.length ? `Tâche ${args.index} : ${item.status}. Reste : ${left.map(([i, entry]) => `${i}. ${entry.title}`).join(' ; ')}` : 'Toutes les tâches sont faites : visite (inspect_scene), compare, puis bilan honnête.' };
    }
    case 'inspect_element': {
      const id = await sceneId(), bridge = needEditor();
      const doc = (await bridge.call('get', { scene: id })).doc;
      const element = doc.elements.find(item => item.id === args.id);
      if (!element) throw new Error(`Élément « ${args.id} » introuvable (ids : ${doc.elements.map(item => item.id).join(', ') || 'aucun'}).`);
      const target = ctx.state.targets?.[args.id];
      if (target && ctx.state.reference) {
        const [w, h] = imageSize(ctx.state.reference);
        const image = await bridge.call('crops', { scene: id, reference: ctx.state.reference, box: target.box, aspect: w / h });
        return { text: `${args.id} : à gauche le détail de la photo, à droite le même cadre dans le rendu. Compare forme, couleur, matière, taille et orientation ; corrige avec edit_element.`, images: [image] };
      }
      const box = (await bridge.call('inspect', { scene: id })).items.find(item => item.id === args.id)?.box;
      if (!box) throw new Error(`« ${args.id} » n’a pas de volume mesurable : utilise screenshot.`);
      const size = box.max.map((v, i) => v - box.min[i]), center = box.max.map((v, i) => (v + box.min[i]) / 2);
      const image = await closeup(bridge, id, doc, box);
      let material = '';
      if (element.model?.endsWith('.glb')) {
        const { json } = parseGlb(await readFile(join(ctx.dir, element.model.replace(/^content\//, ''))));
        material = json.images?.length ? `, ${json.images.length} image(s) de texture` : ', AUCUNE texture (aplat)';
      }
      return { text: `${args.id} : ${size.map(v => v.toFixed(2)).join(' × ')} m, base à y=${box.min[1].toFixed(2)}, rotation ${element.rotation.map(Math.round).join(' / ')}°${material}. Vérifie la forme, la taille réelle, la pose, l’orientation et la matière ; corrige avant de cocher la tâche.`, images: [image] };
    }
    case 'save_scene': {
      if (!editor) return { text: 'Déjà enregistré (éditeur fermé : écriture immédiate).' };
      await editor.call('save', { scene: await sceneId() });
      return { text: 'Scène enregistrée.' };
    }
    case 'load_reference_photo': {
      let image = await readPhoto(args.path);
      if (editor) image = await editor.call('reference', image);
      ctx.state.reference = image;
      return { text: `Photo ${basename(args.path)} chargée.`, images: [image] };
    }
    case 'import_model': {
      if (!['.glb', '.gltf'].includes(extname(args.path).toLowerCase())) throw new Error('Seuls les fichiers .glb et .gltf sont acceptés.');
      if ((await stat(args.path)).size > MAX_MODEL_BYTES) throw new Error('Modèle trop lourd (64 Mio au plus).');
      const model = await addModel(basename(args.path), await readFile(args.path));
      return { text: `Modèle importé : ${model.path}` };
    }
    case 'build_models': {
      if (!Array.isArray(args.models) || !args.models.length || args.models.length > 30) throw new Error('« models » : de 1 à 30 objets {name, parts, place}.');
      // Chaque objet est construit et vérifié à part : une erreur n'arrête pas les autres.
      const lines = [];
      for (const [index, model] of args.models.entries()) {
        ctx.signal?.throwIfAborted();
        try { lines.push(`${index + 1}. ${(await runTool('build_model', model, ctx)).text}`); }
        catch (error) { lines.push(`${index + 1}. ${model?.name ?? '?'} : ÉCHEC — ${error.message}`); }
      }
      return { text: lines.join('\n') };
    }
    case 'build_model': {
      const id = args.id ?? uniqueId(args.name, [...(await listModels(ctx.dir)).map(model => model.name.replace(/\.(glb|gltf)$/, '')), ...(await listRecipes(ctx.dir)).map(item => item.id)]);
      if (args.id && !(await readRecipe(ctx.dir, args.id))) throw new Error(`Objet « ${args.id} » introuvable : omettez « id » pour en créer un.`);
      // Sapins et guirlandes existent en éléments animés : une copie en cônes ou en boules serait laide.
      const native = /sapin|christmas.?tree/i.test(args.name) ? 'tree' : /guirlande|garland/i.test(args.name) ? 'stringlights' : null;
      if (native && !args.id) throw new Error(`« ${args.name} » existe déjà en mieux : add_elements avec le type « ${native} » (${native === 'tree' ? 'params.height, ornaments, lights' : 'params.length, swags, greenery: true'}).`);
      // L'architecture se construit toujours : aucun catalogue n'a « ce » mur ni « ces » baies.
      if (!args.id && ctx.config.style === 'realistic' && mergedKinds(args.name)) throw new Error(`Un objet par élément : « ${args.name} » en réunit plusieurs. Fais un appel par objet (chaque mur, baie, poutre, meuble…), pour pouvoir le sélectionner et le déplacer.`);
      if (!args.id && !isStructure(args.parts)) { const existing = await alreadyExists(args.name, ctx, args.none_fits); if (existing) return { text: existing }; }
      const recipe = { id, name: { fr: args.name }, parts: repairParts(args.parts, { realistic: ctx.config.style === 'realistic', name: args.name }) };
      let engine = args.engine ?? 'auto';
      // Les textures photo sont écrites par le moteur interne (Blender ne les connaît pas), sauf si
      // Blender est demandé pour un objet absent des catalogues : ses finitions les remplacent.
      if (engine === 'blender') recipe.parts = recipe.parts.map(({ texture, ...part }) => part);
      else if (recipe.parts.some(part => part.texture && part.texture !== 'none')) engine = 'native';
      if (engine === 'auto') engine = (await watchBlender(ctx)) ? 'blender' : 'native';
      let glb = null, live = false, warning = '';
      if (engine === 'blender') {
        try {
          const built = await buildModel({ name: id, parts: recipe.parts }, { blenderPath: ctx.config.blenderPath, signal: ctx.signal });
          glb = built.bytes; live = built.live;
        } catch (error) {
          if (args.engine === 'blender' || ctx.signal?.aborted) throw error;
          // Le moteur interne sait construire les mêmes pièces : la tâche continue.
          warning = ` (Blender indisponible : ${error.message.slice(0, 200)} ; construit par le moteur interne)`;
        }
      }
      const saved = await saveRecipe(ctx.dir, recipe, { glb });
      await editor?.call('refresh', { models: true });
      const size = recipeStats(saved.recipe).size.join(' × ');
      return { text: `Objet ${args.id ? 'mis à jour' : 'créé'}${live ? ' dans Blender ouvert' : ''} : id ${id}, ${saved.recipe.parts.length} pièces, ${size} m, ${saved.model.path}${warning}.${args.id ? '' : await place(saved.model.path, args.name, args.place)}` };
    }
    case 'find_texture': {
      const local = await localTextures(ctx.dir);
      const found = ctx.config.onlineAssets === true ? await searchTextures(args.query, { fetcher: ctx.fetch, signal: ctx.signal }) : [];
      return { text: [`Déjà disponibles : ${local.join(', ')}.`, found.length ? `Poly Haven (use_texture pour télécharger) :\n${found.map(item => `- ${item.id} — ${item.name}`).join('\n')}` : 'Rien d’autre trouvé : create_texture la fabrique.'].join('\n') };
    }
    case 'use_texture': {
      args = { ...args, id: String(args.id ?? '').replace(/^ph:/, '') };
      if (ctx.config.onlineAssets !== true && !(await localTextures(ctx.dir)).includes(args.id)) throw new Error('Le téléchargement est désactivé (réglages de l’assistant).');
      await downloadTexture(ctx.dir, args.id, { fetcher: ctx.fetch, signal: ctx.signal });
      return { text: `Texture « ${args.id} » prête : mets "texture": "${args.id}" sur les pièces (color blanc pour garder ses couleurs), ou update_elements params.texture sur un objet déjà construit.` };
    }
    case 'create_texture': {
      await createTexture(ctx.dir, args);
      return { text: `Texture « ${args.name} » fabriquée : mets "texture": "${args.name}" sur les pièces (color blanc).` };
    }
    case 'get_model': {
      const recipe = await readRecipe(ctx.dir, args.id);
      if (!recipe) throw new Error(`Objet « ${args.id} » introuvable (get_catalog section models).`);
      return { text: JSON.stringify({ ...recipe, stats: recipeStats(recipe) }) };
    }
    case 'preview_model': {
      const image = await needEditor().call('model_preview', { id: args.id });
      return { text: `Objet ${args.id} : trois quarts, face, côté, dessus.`, images: [image] };
    }
    case 'save_library': {
      const id = args.id ?? uniqueId(args.name, (await listLibraries(ctx.dir)).map(item => item.id));
      const library = await saveLibrary(ctx.dir, { ...args, id });
      await editor?.call('refresh', { libraries: true });
      return { text: `Bibliothèque « ${library.name} » enregistrée : id ${id}, ${library.items.length} éléments.` };
    }
    case 'export_library': {
      const pack = await exportPack(ctx.dir, args.id);
      const folder = resolve(ctx.dir, '..', '.winterlight', 'exports');
      await mkdir(folder, { recursive: true });
      const file = join(folder, `${args.id}${PACK_SUFFIX}`);
      await writeFile(file, JSON.stringify(pack));
      return { text: `Bibliothèque exportée : ${file}` };
    }
    case 'import_library': {
      if (!args.path.endsWith(PACK_SUFFIX)) throw new Error('Seuls les fichiers .wlpack sont acceptés.');
      if ((await stat(args.path)).size > MAX_PACK_BYTES) throw new Error('Bibliothèque trop lourde.');
      // Remplacer des fichiers existants reste une décision de l'utilisateur.
      if (args.overwrite && !(await ctx.approve?.(`Remplacer des fichiers existants avec « ${basename(args.path)} »`, args.path))) throw new Error('L’utilisateur a refusé le remplacement.');
      const result = await importPack(ctx.dir, JSON.parse(await readFile(args.path, 'utf8')), { overwrite: !!args.overwrite });
      await editor?.call('refresh', { models: true, trees: true, libraries: true });
      return { text: `« ${result.name} » installée : ${result.written.length} fichier(s) écrit(s)${result.kept.length ? `, conservés : ${result.kept.join(', ')}` : ''}.` };
    }
    case 'blender_python': {
      if (!ctx.config.allowPython) throw new Error('Les scripts Blender libres sont désactivés (réglages de l’assistant). Utilisez build_model.');
      // Sans confirmation : le script est filtré dans Blender (ni fichiers, ni réseau, ni système).
      const strict = ctx.config.pythonAuto === true;
      if (!strict && !(await ctx.approve?.(`Exécuter un script Blender « ${args.name} » sur cet ordinateur`, args.code))) throw new Error('L’utilisateur a refusé l’exécution du script.');
      await watchBlender(ctx);
      const built = await buildModel({ name: args.name, code: args.code, strict }, { blenderPath: ctx.config.blenderPath, signal: ctx.signal });
      const slug = uniqueId(args.name, []);
      const model = await addModel(`${slug}.glb`, built.bytes);
      return { text: `Modèle construit${built.live ? ' dans Blender ouvert' : ''} (${built.objects} objets) : ${model.path}.${await place(model.path, args.name, args.place)}` };
    }
    case 'save_tree_model': {
      const tree = await saveTree(ctx.dir, args.model, { id: args.model.id });
      await editor?.call('refresh', { trees: true });
      return { text: `Sapin « ${tree.id} » enregistré.` };
    }
    case 'save_component': {
      const item = await saveComponent(ctx.dir, args.family, args.model, { id: args.model.id });
      await editor?.call('refresh', { family: args.family });
      return { text: `Modèle ${args.family}/${item.id} enregistré.` };
    }
    default: throw new Error(`Outil non géré : ${name}`);
  }
}
