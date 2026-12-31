// Boucle de l'assistant : le modèle appelle des outils jusqu'à sa réponse finale.
// Une conversation à la fois ; chaque étape est émise (emit) pour le panneau de discussion.
import { SYSTEM_PROMPT, TOOLS } from '../../src/ai/tools.js';
import { compactMessages, contextBreakdown, estimateTokens, SUMMARY_PROMPT } from '../../src/ai/context.js';
import { limitBatch, noteProgress, orderError, repeatError } from '../../src/ai/steps.js';
import { DRAWING_TOOLS, STAGES as PHOTO_STEPS, stageOf } from '../../src/ai/stages.js';
import { namedElements, asksRemoval, intentOf, isAddition, isCompact, promptFor, themeOf, toolsFor } from '../../src/ai/profiles.js';
import { PHOTO_SKILL } from '../../src/ai/skills.js';
import { commandChanges, parseCamera, parseCommand, scopeOf } from '../../src/ai/commands.js';
import { activeProvider } from './config.mjs';
import { chat } from './providers.mjs';
import { contextWindow, listModels } from './models.mjs';
import { runTool } from './executor.mjs';

const toolTokens = tools => Math.ceil(JSON.stringify(tools).length / 3.5);
// Une nouvelle scène seulement sur demande explicite (« crée une scène », « nouveau fond »…).
// Au-delà, les petits modèles déplacent les objets sans fin : la demande doit se conclure.
export const MAX_LOOKS = 5;
const NEW_SCENE = [
  // fr, en, es, it, pt, de, nl : un verbe de création ou « nouveau », près d'un mot désignant la scène.
  /(cr[ée]+[ea]?[rz]?\b|cre[ae]\w*|fai[st]\b|faire\b|g[ée]n[èe]r\w*|gener\w*|compose\w*|nouve\w+|new|create|make|build|nuev[oa]|haz|hacer|nuov[oa]|fa\b|fai\b|nov[oa]|faz\b|fazer|neue?[mnrs]?|erstell\w*|mach\w*|nieuwe?|maak)[^.!?\n]{0,40}(sc[èe]ne|fond|d[ée]cor|scene|scena|sfondo|wallpaper|background|escena|escenario|fondo|cena|cen[áa]rio|plano de fundo|szene|hintergrund|achtergrond)/iu,
  // Verbe après le nom (allemand, néerlandais).
  /(szene|hintergrund|scene|achtergrond)[^.!?\n]{0,40}(erstell\w*|machen?|maak)/iu,
  /(新しい|新規)[^。！？\n]{0,12}(シーン|背景|壁紙)|(シーン|背景|壁紙)[^。！？\n]{0,12}(作|つく)/u,
  /(新建|创建|建立|創建|生成|制作|製作|做一个|做個|新的)[^。！？\n]{0,12}(场景|場景|背景|壁纸|壁紙)/u,
  /(새|만들)[^.!?\n]{0,20}(장면|배경)|(장면|배경)[^.!?\n]{0,20}(만들)/u,
  /(созда\p{L}*|нов\p{L}+|сдела\p{L}*)[^.!?\n]{0,40}(сцен|фон|обои)/iu
];
export const asksNewScene = text => NEW_SCENE.some(pattern => pattern.test(text));
const MUTATIONS = new Set(['design_house', 'survey', 'draw', 'build', 'build_exterior', 'optimize_scene', 'cut_zone', 'adjust_camera', 'match_camera', 'sculpt', 'set_mood', 'frame_view', 'place_from_photo', 'create_object', 'garland', 'edit_element', 'compose_scene', 'scatter', 'fix_scene', 'build_room', 'furnish', 'place_element', 'arrange_copies', 'use_asset', 'build_model', 'build_models', 'add_elements', 'update_elements', 'remove_elements', 'set_camera', 'set_scene_settings', 'set_base_objects']);
export const REALISM = `Style imposé : PHOTORÉALISTE (sauf si l’utilisateur demande explicitement un autre style). Préfère les modèles texturés aux modèles stylisés. Objets créés : vraies proportions et dimensions, 15 à 60 pièces (cadres, épaisseurs, pieds, coutures, poignées), finish sur chaque pièce (wood, fabric, boucle, leather, stone, metal, ceramic, plaster), couleurs naturelles peu saturées, arêtes arrondies (bevel), jamais de forme unique en guise d’objet. Ambiance : lumière douce et chaude, exposition modérée.`;
const MAX_FAILURES = 15;
const STEP_COUNT = PHOTO_STEPS.length;
// Étapes d'une reproduction : une comparaison à chaque changement d'étape, ou toutes les 6 modifications.
const STAGES = { design_house: 'maison sur mesure', build_exterior: 'architecture extérieure', sculpt: 'objets modélisés', place_from_photo: 'objets placés d’après la photo', create_object: 'objets créés', garland: 'guirlandes', compose_scene: 'composition', scatter: 'décor et lumières', fix_scene: 'corrections', build_room: 'architecture', furnish: 'mobilier', build_model: 'objets modélisés', build_models: 'objets modélisés', use_asset: 'mobilier', arrange_copies: 'mobilier',
  place_element: 'placement', add_elements: 'décor et lumières', update_elements: 'ajustements', set_camera: 'cadrage', set_scene_settings: 'ambiance' };
// Chaque ajout ou modification est comparé ; au-delà, seulement aux changements d'étape.
const MAX_STAGE_CHECKS = 60, MAX_CLOSEUPS = 2;
const CRITIQUE = 'Juge en critique exigeant, pas en auteur. Pour CHAQUE élément ou groupe ajouté ou modifié, écris « conforme » ou « non conforme » avec la raison (absent, mal placé, mauvaise taille, mal orienté, flotte, traverse, couleur, matière, texture plate). Regarde aussi les coins, le fond, sous la mezzanine, le plafond et le sol. Corrige ce qui est non conforme avant de passer à la suite. Cette comparaison est à jour : inutile de rappeler compare avant d’avoir modifié quelque chose.';
const STYLES = { brief: '', normal: 'Explique tes choix en quelques phrases.', detailed: 'Détaille chaque étape : ce que tu fais, pourquoi, et ce qui reste à faire.' };

// La température des appels d'outils reste basse sur un modèle local : au-delà, les arguments dérivent.
export const MAX_TOOL_TEMPERATURE = .7;
export function systemPrompt(config, profile = { intent: 'general', compact: false }) {
  // Photo, pièce et demande libre gardent la consigne complète.
  const full = profile.intent === 'photo' || (!profile.compact && (profile.intent === 'room' || profile.intent === 'general'));
  return [full ? SYSTEM_PROMPT : promptFor(profile), profile.intent === 'photo' ? PHOTO_SKILL : '', profile.compact ? '' : STYLES[config.replyStyle], !full || config.style === 'free' ? '' : REALISM,
    config.verify === false ? 'Ne fais pas de screenshot sauf si on te le demande.' : 'Après des modifications visibles, vérifie le rendu avec screenshot avant de conclure.',
    config.instructions?.trim() ? `Consignes de l’utilisateur :\n${config.instructions.trim()}` : ''].filter(Boolean).join('\n');
}

export function createAgent({ dir, readConfig, bridge, emit, deps = {} }) {
  const model = { chat: deps.chat ?? chat, window: deps.contextWindow ?? contextWindow, list: deps.listModels ?? listModels };
  const state = { scene: null };
  let messages = [], controller = null, pending = new Map(), approvals = 0, lastWindow = 0, lastUsed = 0;
  // Outils et consigne de la demande en cours.
  let profile = { intent: 'general', compact: false }, tools = TOOLS;

  // Autorisation demandée à l'utilisateur dans le panneau (scripts Blender).
  const approve = (title, detail, kind) => new Promise(resolve => {
    const id = `autorisation-${++approvals}`;
    pending.set(id, value => resolve(!!value));
    emit({ type: 'approval', id, title, detail, ...(kind ? { kind } : {}) });
  });
  // Question à l'utilisateur : sans réponse au bout de cinq minutes, l'IA décide seule.
  const ask = (question, options) => new Promise(resolve => {
    const id = `question-${++approvals}`;
    const timer = setTimeout(() => pending.get(id)?.(null), 300_000);
    pending.set(id, value => { clearTimeout(timer); pending.delete(id); resolve(typeof value === 'string' ? value.slice(0, 500) : null); });
    emit({ type: 'question', id, question, options });
  });

  async function compact(provider, window, force, config) {
    const summarize = async text => (await model.chat(provider, { system: SUMMARY_PROMPT, messages: [{ role: 'user', text }], temperature: .2,
      contextTokens: window, signal: controller.signal })).text;
    const result = await compactMessages(messages, { window, reserved: toolTokens(tools) + 3000, system: systemPrompt(config, profile), summarize, force,
      threshold: (config.compactAt ?? 80) / 100, keepRecent: config.keepRecent, keepImages: config.keepImages, toolMax: config.toolResultChars });
    if (result.compacted) {
      messages = result.messages;
      emit({ type: 'compacted', before: result.before, after: result.after });
    }
  }

  // Avant de conclure : si rien n'a été regardé depuis la dernière modification, le rendu est montré d'office.
  async function review(config, forced, args = {}) {
    if (config.verify === false || !bridge?.connected()) return null;
    const context = { dir, config, bridge, state, signal: controller.signal, emit };
    const name = forced ?? (state.reference ? 'compare' : 'screenshot');
    const id = `verification-${Date.now()}-${name}`;
    emit({ type: 'tool', id, name, args });
    try {
      const shot = await runTool(name, args, context), layout = forced ? { text: '' } : await runTool('check_scene', {}, context);
      const present = await runTool('get_scene', {}, context).then(seen => JSON.parse(seen.text).elements.map(item => item.id)).catch(() => []);
      const inventory = present.length ? `\nÉléments en place (${present.length}) : ${present.slice(0, 80).join(', ')}.` : '';
      emit({ type: 'tool_result', id, ok: true, text: layout.text.slice(0, 2000), image: shot.images?.[0] });
      return { text: `[Vérification automatique] ${shot.text}\n${layout.text}${inventory}\nN’annonce comme fait ou conforme que ce que l’image montre, et dis ce qui manque ou diffère. Corrige d’abord les objets absents, mal placés ou mal orientés, puis conclus dans la langue de l’utilisateur.`, images: shot.images };
    } catch (error) {
      emit({ type: 'tool_result', id, ok: false, text: error.message });
      return null;
    }
  }

  // Enregistre aussi après un arrêt ou une erreur : le travail fait n'est pas perdu.
  async function autoSave() {
    if (!state.changed) return;
    state.changed = false;
    try {
      const config = await readConfig();
      if (!config.autoSave) return;
      await runTool('save_scene', {}, { dir, config, bridge, state });
      emit({ type: 'status', text: 'Scène enregistrée automatiquement.' });
    } catch (error) { emit({ type: 'error', text: `Enregistrement automatique : ${error.message}` }); }
  }

  async function run(text, images, context) {
    let config = await readConfig();
    const provider = activeProvider(config);
    emit({ type: 'status', text: `${provider.model || 'aucun modèle'} · ${provider.label}` });
    const full = context && config.sceneContext !== false ? `${text}\n\n[État actuel de l’éditeur]\n${context}` : text;
    state.allowNewScene = asksNewScene(text) || /^\s*(continue|oui|vas-y)\b/i.test(text) && state.allowNewScene === true;
    if (images?.length) state.reference = images[0];
    const info = (await model.list(provider).catch(() => [])).find(item => item.id === provider.model);
    if (info?.vision === false) throw new Error(`« ${provider.model} » ne lit pas les images : choisissez un modèle avec vision.`);
    // Ce qui est déjà là : la demande porte dessus, et rien n'en sera retiré sans qu'on le demande.
    const opened = bridge?.connected() ? await bridge.call('state').then(seen => bridge.call('get', { scene: seen.scene })).then(seen => seen.doc).catch(() => null) : null;
    const present = opened?.elements ?? [], existing = present.map(item => item.id);
    // Sélection de l'éditeur, lue dans le contexte joint : « ceci », « ça » la désignent.
    const selection = present.map(item => item.id).filter(id => context?.includes(`- {"id":"${id}"`));
    state.selection = selection;
    state.protected = new Set(existing);
    state.allowRemove = asksRemoval(text);
    state.allowLook = /style|[ée]talonnage|filtre|\blook\b|vintage|cin[ée]ma/i.test(text);
    state.allowCamera = !images?.length && /cam[ée]ra|angle|cadr|\bvue\b|zoom|camera|view|point de vue/i.test(text);
    // « continue » garde le profil de la demande précédente.
    if (!/^\s*(continue|oui|vas-y)\b/i.test(text) || !messages.length) profile = { intent: intentOf(text, { images: !!images?.length, elements: existing.length }), compact: isCompact(provider.model, info ?? {}) };
    // Une photo déjà jointe reste la référence tant que la demande n'est pas une retouche.
    if (state.reference && !images?.length && ['general', 'room', 'outdoor'].includes(profile.intent)) profile = { ...profile, intent: 'photo' };
    // Retouche d'objets désignés : le travail est borné à eux.
    const scope = profile.intent === 'edit' || profile.intent === 'targeted' ? scopeOf(text, present, selection) ?? (isAddition(text) ? [] : null) : null;
    // Nouvelle photo : les mesures et les cadres de la précédente ne comptent plus.
    // Une nouvelle demande de l’utilisateur lève le verrou du relevé fidèle.
    state.faithful = false;
    if (images?.length) { state.targets = {}; state.measured = null; state.fitted = false; state.staged = true; state.pipeline = null; state.drawing = null; state.built = {}; }
    state.scope = scope ? new Set(scope) : null;
    if (scope) profile = { ...profile, intent: 'targeted' };
    else if (profile.intent === 'targeted') profile = { ...profile, intent: 'edit' };
    tools = toolsFor(TOOLS, { ...profile, request: text });
    // Ce que la demande nomme est joint avec sa position.
    const named = namedElements(text, present);
    const cited = named.length ? `\nÉléments cités dans la demande (id type position) :\n${named.map(item => `${item.id} ${item.type} [${item.position.join(', ')}]`).join('\n')}` : '';
    const view = !images?.length && opened?.camera ? parseCamera(text) : null;
    if (view) {
      const id = `ordre-${Date.now()}`;
      emit({ type: 'tool', id, name: 'adjust_camera', args: view });
      const done = await runTool('adjust_camera', view, { dir, config, bridge, state, signal: controller.signal, emit });
      emit({ type: 'tool_result', id, ok: true, text: done.text });
      state.changed = true;
      emit({ type: 'assistant', text: `Fait : ${done.text}` });
      messages.push({ role: 'user', text: full }, { role: 'assistant', text: done.text, calls: [] });
      return;
    }
    // Ordre simple et sans ambiguïté : exécuté tel quel, sans modèle, exact quelle que soit sa taille.
    const command = !images?.length && present.length ? parseCommand(text, present, selection) : null;
    if (command) {
      const change = commandChanges(command, present, opened.camera);
      const id = `ordre-${Date.now()}`;
      emit({ type: 'tool', id, name: change.op, args: change.args });
      state.allowRemove = command.action === 'delete';
      const done = await runTool(change.op, change.args, { dir, config, bridge, state, signal: controller.signal, emit });
      emit({ type: 'tool_result', id, ok: true, text: done.text });
      state.changed = true;
      const answer = `Fait : ${done.text}`;
      emit({ type: 'assistant', text: answer });
      messages.push({ role: 'user', text: full }, { role: 'assistant', text: answer, calls: [] });
      return;
    }
    const message = { role: 'user', text: full + cited, ...(images?.length ? { images, pinned: true } : {}) };
    // La nouvelle photo devient la référence ; les précédentes peuvent être retirées.
    if (images?.length) messages = messages.map(({ pinned, ...item }) => item);
    messages.push(message);
    const window = lastWindow = await model.window(provider, config);
    // Petit contexte : une capture de contrôle n'y tient pas, la demande finirait sur une erreur.
    if (window && window <= 16_000) config = { ...config, verify: false };
    const system = systemPrompt(config, profile);
    const temperature = provider.local ? Math.min(config.temperature, MAX_TOOL_TEMPERATURE) : config.temperature;
    let reloads = 0, failures = 0;
    state.changed = false;
    state.repeats = {};
    state.unseen = 0;
    state.ticked = false;
    state.asked = 0;
    state.autoFurnished = false;
    state.toured = false;
    state.compared = false;
    let stage = null, since = 0, stageChecks = 0, nudges = 0, truncatedRetries = 0;
    // Une photo se reproduit à partir d'un décor vide.
    let retried = false, unchecked = false, reviews = 0, looks = 0, repaired = false;
    state.composed ??= [];
    // Petit modèle devant une scène vierge : la base est posée par le code, il n'a plus qu'à la compléter.
    if (profile.compact && profile.intent === 'outdoor' && !existing.length && bridge?.connected()) {
      const id = `composition-${Date.now()}`, args = { theme: themeOf(text) };
      emit({ type: 'tool', id, name: 'compose_scene', args });
      try {
        const done = await runTool('compose_scene', args, { dir, config, bridge, state, signal: controller.signal, emit });
        emit({ type: 'tool_result', id, ok: true, text: done.text.slice(0, 2000) });
        state.changed = unchecked = true;
        messages.push({ role: 'user', text: `[Déjà fait pour toi] ${done.text}\nAjoute seulement ce que la demande précise et qui manque (scatter ou add_elements), sans rappeler compose_scene. Puis réponds en une phrase.` });
      } catch (error) { controller.signal.throwIfAborted(); emit({ type: 'tool_result', id, ok: false, text: error.message }); }
    }
    // maxSteps = 0 : aucune limite ; on ne s'arrête que si l'agent enchaîne les échecs.
    for (let step = 0; (!config.maxSteps || step < config.maxSteps) && failures < MAX_FAILURES; step++) {
      controller.signal.throwIfAborted();
      await compact(provider, window, false, config);
      let reply;
      try {
        // Réflexion approfondie là où elle change le résultat : la conception, puis après chaque comparaison.
        const deep = !profile.compact && profile.intent !== 'targeted' && (step === 0 || messages.at(-1)?.role === 'user' && messages.at(-1).images?.length);
        const offered = state.pipeline ? TOOLS.filter(tool => DRAWING_TOOLS.includes(tool.name)) : tools;
        reply = await model.chat(provider, { system, messages, tools: offered, temperature, reasoning: deep ? 'high' : 'low',
          contextTokens: window, maxTokens: config.maxOutputTokens, signal: controller.signal, onText: delta => emit({ type: 'delta', text: delta }),
          onProgress: (kind, size, name, tail) => emit({ type: 'progress', kind, size, name, tail }) });
      } catch (error) {
        if (!controller.signal.aborted && reloads < 1 && /unloaded|no models? (are )?loaded|model not found|terminated|fetch failed|server_shutdown/i.test(error.message)) {
          reloads++;
          emit({ type: 'status', text: 'Le modèle a été déchargé : rechargement puis reprise…' });
          await model.window(provider, config);
          continue;
        }
        if (retried || !/context|too long|too many tokens|maximum/i.test(error.message)) throw error;
        retried = true;
        await compact(provider, window, true, config);
        continue;
      }
      if (reply.reasoning) emit({ type: 'reasoning', text: reply.reasoning.slice(-4000) });
      emit({ type: 'assistant_end' });
      lastUsed = reply.usage?.input ?? estimateTokens(messages, system) + toolTokens(tools);
      emit({ type: 'usage', used: lastUsed, window });
      messages.push({ role: 'assistant', text: reply.text, calls: reply.calls, ...(reply.raw ? { raw: reply.raw } : {}) });
      if (!reply.calls.length) {
        // Une fin de génération par limite de sortie n’est pas une réponse complète.
        if (reply.truncated) {
          if (truncatedRetries >= 2) throw new Error('La réponse reste tronquée après deux reprises. Réduisez la demande ou augmentez la limite de sortie du modèle.');
          truncatedRetries++;
          messages.push({ role: 'user', text: '[Réponse tronquée par la limite de sortie] Continue exactement où tu t’es arrêté. Ne répète pas le texte déjà écrit et termine la tâche avant de conclure.' });
          continue;
        }
        // Pièce construite mais jamais meublée (petits modèles) : le mobilier composé est posé d'office.
        if (profile.intent !== 'targeted' && state.reference && state.room && !state.furnished && !state.autoFurnished && !Object.keys(state.targets ?? {}).length) {
          state.autoFurnished = true;
          const id = `mobilier-${Date.now()}`;
          emit({ type: 'tool', id, name: 'furnish', args: {} });
          try {
            const done = await runTool('furnish', {}, { dir, config, bridge, state, signal: controller.signal, emit });
            emit({ type: 'tool_result', id, ok: true, text: done.text.slice(0, 2000) });
            state.changed = true; state.toured = false;
            const check = await review(config, 'compare');
            messages.push({ role: 'user', text: `[Mobilier posé d’office : la pièce était vide] ${done.text} ${CRITIQUE}`, ...(check?.images ? { images: check.images } : {}) });
            continue;
          } catch (error) { controller.signal.throwIfAborted(); emit({ type: 'tool_result', id, ok: false, text: error.message }); }
        }
        // Étapes non terminées : la réponse n'est pas une fin, on reprend à l'étape en cours.
        const open = state.pipeline ? stageOf(state.pipeline) : null;
        if (open && nudges < 6) {
          nudges++;
          messages.push({ role: 'user', text: `[Pas fini] Étape « ${open.label} » (${state.pipeline.index + 1}/${STEP_COUNT}) : ${open.goal} Puis review_stage. Appelle un outil maintenant.` });
          continue;
        }
        // Photo reproduite : une visite en caméra libre avant de conclure, si l'IA ne l'a pas faite.
        if (profile.intent !== 'targeted' && state.reference && state.changed && !state.toured && config.verify !== false) {
          state.toured = true;
          const tour = await review(config, 'inspect_scene');
          if (tour) {
            const seen = tour;
            messages.push({ role: 'user', text: seen.text, ...(seen.images ? { images: seen.images } : {}) });
            continue;
          }
        }
        // Dernier contrôle au plus près : chaque objet face à son détail sur la photo.
        if (profile.intent !== 'targeted' && state.reference && state.changed && !state.compared && config.verify !== false && bridge?.connected()) {
          state.compared = true;
          const id = `detail-${Date.now()}`;
          emit({ type: 'tool', id, name: 'compare_elements', args: {} });
          try {
            const done = await runTool('compare_elements', {}, { dir, config, bridge, state, signal: controller.signal, emit });
            emit({ type: 'tool_result', id, ok: true, text: done.text.slice(0, 2000), image: done.images?.[0] });
            messages.push({ role: 'user', text: `[Contrôle des détails] ${done.text}\nCite chaque écart puis corrige-le. S’il n’y en a aucun, conclus sans rien changer.`, images: done.images });
            continue;
          } catch (error) { controller.signal.throwIfAborted(); emit({ type: 'tool_result', id, ok: false, text: error.message }); }
        }
        // Extérieur : les défauts mesurables sont corrigés d'office avant de conclure.
        if (!repaired && state.changed && !state.reference && (profile.intent === 'outdoor' || profile.intent === 'edit') && config.verify !== false && bridge?.connected()) {
          repaired = true;
          const id = `correction-${Date.now()}`;
          emit({ type: 'tool', id, name: 'fix_scene', args: {} });
          try {
            const done = await runTool('fix_scene', {}, { dir, config, bridge, state, signal: controller.signal, emit });
            emit({ type: 'tool_result', id, ok: true, text: done.text.slice(0, 2000) });
            if (done.fixed) unchecked = true;
          } catch (error) { controller.signal.throwIfAborted(); emit({ type: 'tool_result', id, ok: false, text: error.message }); }
        }
        if (unchecked && reviews < 2 && looks < MAX_LOOKS) {
          reviews++; unchecked = false;
          const check = await review(config);
          if (check) {
            const seen = check;
            messages.push({ role: 'user', text: seen.text, ...(seen.images ? { images: seen.images } : {}) });
            continue;
          }
        }
        return;
      }
      nudges = 0;
      for (const [index, call] of reply.calls.entries()) {
        if (controller.signal.aborted) {
          for (const rest of reply.calls.slice(index)) messages.push({ role: 'tool', id: rest.id, name: rest.name, text: 'Interrompu par l’utilisateur.' });
          controller.signal.throwIfAborted();
        }
        emit({ type: 'tool', id: call.id, name: call.name, args: call.args });
        let result, ok = true;
        try {
          const confirmFirst = MUTATIONS.has(call.name) && (config.confirm === 'always' || (config.confirm === 'remove' && /^remove/.test(call.name)));
          if (confirmFirst && !(await approve(`Autoriser « ${call.name} » ?`, JSON.stringify(call.args, null, 1)))) throw new Error('L’utilisateur a refusé cette modification.');
          if (call.name === 'save_scene' && !config.autoSave && !(await approve('Enregistrer la scène ?', 'La version actuelle reste dans l’historique.', 'save'))) throw new Error('L’utilisateur garde la version enregistrée : ne rappelle pas save_scene, conclus.');
          const look = call.name === 'screenshot' || call.name === 'compare';
          if (look && !state.reference && looks >= MAX_LOOKS) throw new Error('Vérifications épuisées : arrête de retoucher et conclus avec ce qui est en place.');
          const blocked = orderError(call.name, call.args, state.progress) ?? repeatError(call.name, call.args, state.repeats ??= {});
          if (blocked) throw new Error(blocked);
          if (call.name === 'task' && call.args?.status === 'done' && state.unseen && !state.pipeline) throw new Error('Vérifie d’abord à l’image (inspect_element ou compare) ce que tu viens de modifier, puis coche la tâche.');
          // Une tâche par regard : pas de cases cochées à la chaîne.
          if (call.name === 'task' && call.args?.status === 'done' && state.ticked) throw new Error('Une tâche à la fois : regarde d’abord l’élément de cette tâche (inspect_element ou compare), juge-le, puis coche-la.');
          const batch = limitBatch(call.name, call.args);
          const height = state.progress?.cameraHeight, spot = batch.args?.position;
          if (call.name === 'set_camera' && state.reference && state.room && !state.measured && Array.isArray(spot)) {
            // Pièce ouverte côté caméra : on reste face aux baies, à hauteur et focale crédibles.
            const { width, depth } = state.room, within = (v, min, max) => Math.min(max, Math.max(min, Number(v)));
            batch.args = { ...batch.args, position: [within(spot[0], -width * .22, width * .22), within(spot[1], height * .8, height * 1.15), within(spot[2], depth / 2 - .5, depth / 2 + 1.8)], ...(batch.args.fov ? { fov: within(batch.args.fov, 50, 66) } : {}) };
          } else if (call.name === 'set_camera' && height && Array.isArray(spot) && Number(spot[1]) < height * .8) batch.args = { ...batch.args, position: [spot[0], height, spot[2]] };
          if (state.scope) {
            const asked = call.name === 'remove_elements' ? [batch.args.ids].flat() : call.name === 'update_elements' ? [batch.args.updates].flat().map(item => item?.id) : [];
            const off = asked.filter(id => state.protected.has(id) && !state.scope.has(id));
            if (off.length) throw new Error(`Hors de la demande : ${off.join(', ')}. Ne modifie que ${[...state.scope].join(', ')}, puis arrête.`);
          }
          if (call.name === 'create_scene' && state.reference) batch.args = { ...batch.args, base: 'empty' };
          result = await runTool(call.name, batch.args, { dir, config, bridge, state, approve, ask, signal: controller.signal });
          if (batch.note) result = { ...result, text: `${result.text}${batch.note}` };
          noteProgress(call.name, batch.args, state.progress);
          // Nouvelle scène : la pièce et le mobilier de la précédente ne comptent plus.
          if (call.name === 'create_scene') { state.targets = {}; state.measured = null; state.room = null; state.furnished = null; state.autoFurnished = false; }
          if (call.name === 'create_scene' && state.reference && (batch.args.base ?? 'empty') === 'empty') state.progress = { analysis: !!state.brief, plan: !!state.plan, camera: false, structure: false };
          if (look && !state.reference && ++looks >= MAX_LOOKS - 1) result = { ...result, text: `${result.text}\nDernière vérification : ne corrige que ce qui manque vraiment, puis conclus.` };
          if (MUTATIONS.has(call.name)) unchecked = state.changed = true;
          // Avec une photo de référence, seule la comparaison vaut vérification.
          if (call.name === 'compare' || (call.name === 'screenshot' && !state.reference)) unchecked = false;
          if (call.name === 'inspect_scene' && ok) state.toured = true;
          if (call.name === 'compare_elements' && ok) state.compared = true;
          if (call.name === 'task' && call.args?.status === 'done' && ok) state.ticked = true;
          if (/^(compare|screenshot|inspect_scene|inspect_element|preview_model)$/.test(call.name)) { state.unseen = 0; state.ticked = false; }
          else if (MUTATIONS.has(call.name)) state.unseen++;
          if ((call.name === 'plan' || call.name === 'task') && state.plan) emit({ type: 'plan', tasks: state.plan.map(item => ({ ...item })) });
          if (call.name === 'compare') since = 0;
          else if (STAGES[call.name]) since++;
        }
        catch (error) { ok = false;
          // Un essai raté ne compte pas parmi les répétitions autorisées.
          if (state.repeats?.[call.name]) state.repeats[call.name]--;
          result = { text: `Erreur : ${error.message}${error.errors ? ` (${error.errors.join(' ; ')})` : ''}` }; }
        failures = ok ? 0 : failures + 1;
        emit({ type: 'tool_result', id: call.id, ok, text: result.text.slice(0, 2000), image: result.images?.[0] });
        const seen = result;
        messages.push({ role: 'tool', id: call.id, name: call.name, text: seen.text, ...(seen.images ? { images: seen.images } : {}) });
      }
      const done = reply.calls.map(call => STAGES[call.name]).filter(Boolean).at(-1);
      if (profile.intent !== 'targeted' && state.reference && config.verify !== false && since && done && (stageChecks < MAX_STAGE_CHECKS || done !== stage)) {
        stage = done; since = 0; stageChecks++; state.unseen = 0; state.ticked = false;
        const check = await review(config, 'compare');
        if (check) {
          const seen = check;
          messages.push({ role: 'user', text: `[Étape « ${done} » — comparaison] Photo à gauche, rendu à droite. ${CRITIQUE}${state.brief ? `\nAttendu d’après ta fiche : ${state.brief.elements.map(item => `${item.name} (${item.zone})`).join(' ; ')}.` : ''}`, ...(seen.images ? { images: seen.images } : {}) });
        }
        // Retouche d'un ou deux éléments : un gros plan de chacun, l'image d'ensemble ne suffit pas.
        const touched = reply.calls.filter(call => call.name === 'update_elements' || call.name === 'place_element')
          .flatMap(call => call.args?.id ? [call.args.id] : (Array.isArray(call.args?.updates) ? call.args.updates.map(item => item?.id) : []));
        const ids = [...new Set(touched.filter(Boolean))];
        if (ids.length && ids.length <= MAX_CLOSEUPS) for (const id of ids) {
          const close = await review(config, 'inspect_element', { id });
          if (close) messages.push({ role: 'user', text: `[Gros plan de « ${id} »] ${close.text}`, ...(close.images ? { images: close.images } : {}) });
        }
      }
    }
    emit({ type: 'status', text: failures >= MAX_FAILURES ? `Arrêt : ${failures} actions de suite ont échoué. Écrivez « continue » pour reprendre.`
      : `Arrêt après ${config.maxSteps} étapes : écrivez « continue » pour poursuivre.` });
  }

  return {
    get busy() { return !!controller; },
    get messages() { return messages; },
    // Occupation du contexte, détaillée pour le panneau.
    async context() {
      const config = await readConfig(), provider = activeProvider(config);
      const window = provider.model ? await model.window(provider, config).catch(() => config.contextTokens) : config.contextTokens;
      return { ...contextBreakdown(messages, { system: systemPrompt(config, profile), tools: toolTokens(tools) }), window, measured: messages.length ? lastUsed : 0, compactAt: config.compactAt };
    },
    async compactNow() {
      if (controller) throw Object.assign(new Error('L’assistant travaille déjà.'), { status: 409 });
      if (messages.length < 3) return { compacted: false };
      controller = new AbortController();
      try {
        const config = await readConfig(), provider = activeProvider(config);
        const size = messages.length;
        await compact(provider, lastWindow || await model.window(provider, config), true, config);
        return { compacted: messages.length !== size };
      } finally { controller = null; }
    },
    async send(text, images = [], context = '') {
      if (controller) throw Object.assign(new Error('L’assistant travaille déjà.'), { status: 409 });
      controller = new AbortController();
      emit({ type: 'user', text, images });
      try { await run(text, images, context); }
      catch (error) { emit(controller.signal.aborted ? { type: 'status', text: 'Arrêté.' } : { type: 'error', text: error.message }); }
      finally { await autoSave(); controller = null; emit({ type: 'done' }); }
    },
    stop() {
      controller?.abort();
      for (const resolve of [...pending.values()]) resolve(false);
      pending.clear();
    },
    answer(id, value) {
      pending.get(id)?.(value);
      pending.delete(id);
    },
    reset() {
      this.stop();
      messages = []; profile = { intent: 'general', compact: false }; tools = TOOLS; state.composed = []; state.protected = null; state.scope = null; state.exterior = []; state.fitted = false; state.staged = false; state.pipeline = null; state.drawing = null; state.built = {}; state.allowCamera = false; state.targets = {}; state.measured = null; state.selection = []; state.scene = null; state.searched = null; state.reference = null; state.progress = null; state.plan = null; state.room = null; state.furnished = null; state.autoFurnished = false; state.brief = null; state.asked = 0; lastUsed = 0;
    }
  };
}
