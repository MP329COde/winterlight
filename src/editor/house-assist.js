// Onglet « Photos et IA » : références, redressement, couleurs relevées, description, moteur et IA.
import { el } from './fields.js';
import { t } from '../i18n.js';
import { isNative } from '../studio/native.js';
import { planFromText } from '../house/text.js';
import { planFromScene } from '../house/from-scene.js';
import { colorAt, readPhoto, rectify } from './house-reference.js';
import { button, hint, row, section, select, slider } from './house-controls.js';

const COLOR_TARGETS = [['wall', 'Murs'], ['roof', 'Toit'], ['trim', 'Boiseries'], ['door', 'Porte'], ['frame', 'Encadrements']];

export function applyColor(app, target, color) {
  app.change(p => {
    if (target === 'trim') p.trim = color;
    else if (target === 'wall' || target === 'roof') for (const b of p.blocks) {
      if (!app.allVolumes && b.id !== app.blockId) continue;
      b[target].color = color;
      // Une matière photographique se teinte mal : la version peinte rend la couleur exacte.
      if (target === 'wall' && ['render', 'plaster', 'brick', 'stone', 'ashlar', 'drystone'].includes(b.wall.finish)) b.wall.finish = 'paint';
      if (target === 'roof') b.roof.finish = 'metal';
    } else for (const o of p.openings) {
      if (target === 'door' && o.kind === 'door') o.color = color;
      if (target === 'frame') o.frame = color;
    }
  }, true);
}

// Calcul du moteur sur une photo ; renvoie la scène reconstruite.
async function runEngine(app, photo, ia, onStep) {
  const blob = await (await fetch(photo.url)).blob();
  const { id } = await app.api.importStart(new File([blob], 'maison.jpg', { type: 'image/jpeg' }), ia, 'non');
  app.engineJob = id;
  let next = 0, failures = 0;
  try {
    for (;;) {
      if (app.closed || app.engineJob !== id) throw new Error(t('Analyse annulée.'));
      let state = null;
      try { state = await app.api.importState(id, next); failures = 0; }
      catch (error) { if (error.status === 404 || ++failures >= 5) throw error; }
      if (state) {
        next = state.suivant;
        onStep(`${state.etape ? t(state.etape) : t('Démarrage du calcul…')} · ${state.pourcent} %`);
        if (state.fini) {
          if (state.erreur) throw new Error(state.erreur);
          return JSON.parse(await (await app.api.importFile(id, 'scene.json')).text());
        }
      }
      await new Promise(resolve => setTimeout(resolve, 1500));
    }
  } catch (error) { app.api.importCancel(id).catch(() => {}); throw error; }
  finally { if (app.engineJob === id) app.engineJob = null; }
}

export function assistTab(app) {
  const status = el('p', { className: 'hb-status', role: 'status', textContent: app.assistStatus ?? '' });
  const say = (text, tone = '') => { app.assistStatus = text; status.textContent = text; status.dataset.tone = tone; };
  const input = el('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, hidden: true });
  input.addEventListener('change', () => app.addPhotos([...input.files]));
  const current = app.photos[app.photo];
  const gallery = el('div', { className: 'hb-photos' }, ...app.photos.map((photo, i) => {
    const node = el('button', { type: 'button', className: 'hb-photo', title: photo.name }, el('img', { src: photo.url, alt: photo.name }));
    node.setAttribute('aria-pressed', String(i === app.photo));
    node.addEventListener('click', () => { app.photo = i; app.refresh(); });
    return node;
  }));

  const description = el('textarea', { rows: 4, value: app.description, placeholder: t('Ex. : chalet à deux étages, murs en bois, toit d’ardoise, volets verts, guirlandes autour des fenêtres, balcon.') });
  description.addEventListener('input', () => { app.description = description.value; });

  const busy = async (node, task) => {
    node.disabled = true;
    try { await task(); }
    catch (error) { say(error.message, 'error'); }
    finally { node.disabled = false; }
  };
  const engine = ia => event => busy(event.currentTarget, async () => {
    const scene = await runEngine(app, current, ia, text => say(text));
    const { plan, notes } = planFromScene(scene, app.plan);
    app.replace(plan); say(`${t('Relevé appliqué')} : ${notes.join(', ')}. ${t('Retouchez-le sur la façade ; Ctrl+Z revient en arrière.')}`, 'success');
  });
  const askAi = event => busy(event.currentTarget, async () => {
    say(t('L’IA compose la maison… Cela peut prendre quelques minutes.'));
    app.aiAbort = new AbortController();
    const images = app.photos.slice(0, 4).map(photo => photo.url.split(',')[1]);
    const result = await app.api.houseAi({ description: app.description, images, plan: app.plan }, app.aiAbort.signal);
    if (app.closed) return;
    app.replace(result.plan);
    say(`${t('Proposition de')} ${result.model}${result.local ? '' : ` (${t('en ligne')})`}. ${t('Ctrl+Z revient à la version précédente.')}`, 'success');
  });
  const native = isNative();

  return [
    section(t('Photos de référence'),
      hint(t('Façade voulue, fenêtres, guirlandes… La photo choisie sert de calque et l’IA les regarde toutes.')),
      button(t('Ajouter des photos…'), () => input.click(), 'hb-btn primary'), input, gallery,
      current ? el('div', { className: 'hb-buttons' },
        button(t('Redresser la façade'), () => app.startCorners(current), 'hb-btn', t('Cliquez les quatre coins du mur : la photo passe sous la façade à dessiner.')),
        button(t('Retirer'), () => { app.photos.splice(app.photo, 1); app.photo = 0; app.refresh(); })) : null,
      current ? row(t('Relever une couleur'), el('div', { className: 'hb-buttons' }, ...COLOR_TARGETS.map(([key, label]) => button(t(label), () => app.startPick(current, key))))) : null,
      app.underlay() ? slider(t('Visibilité du calque'), app.underlayAlpha, { min: 0, max: 1 }, v => { app.underlayAlpha = v; app.draw(); }) : null),
    section(t('Description'), description,
      button(t('Appliquer sans IA'), () => {
        const { plan, understood } = planFromText(app.description, app.plan);
        if (!understood.length) { say(t('Rien de reconnu : citez un type de maison, des matières, des couleurs ou des détails.'), 'error'); return; }
        app.replace(plan); say(`${t('Reconnu')} : ${understood.join(', ')}.`, 'success');
      }),
      native ? null : button(t('Proposer avec mon IA'), askAi, 'hb-btn primary'),
      native ? null : hint(t('L’IA est celle réglée dans l’Assistant (locale ou en ligne). Une IA extérieure peut aussi composer la maison par le serveur MCP (outil design_house).'))),
    native || !current ? null : section(t('Moteur de reconstruction'),
      hint(t('Le moteur mesure la photo choisie et relève murs, fenêtres et toit. Comptez plusieurs minutes ; la machine chauffe.')),
      el('div', { className: 'hb-buttons' }, button(t('Analyser sans IA'), engine('non')), button(t('Analyser avec IA'), engine('oui')),
        button(t('Arrêter'), () => { app.engineJob = null; app.aiAbort?.abort(); }))),
    status
  ];
}
