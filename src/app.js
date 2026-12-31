import './style.css';
import './theme.css';
import './startup.css';
import { icon } from './icons.js';
import { EFFECT_DEFAULTS, EFFECT_KEYS } from './render-effects.js';
import { liteRendering, profiles, looks, loadSettings, saveSettings, validateSettings, exportSettings, importSettings, interiorModels, LANGUAGES } from './settings.js';
import { capturePreset, applyPreset, loadPresets, savePresets, exportPreset, importPreset, PRESET_LIMIT } from './presets.js';
import { t, translateTree, setLanguage, resolveLanguage, ensureLanguage, isLoaded, LANGUAGE_NAMES, number, language } from './i18n.js';
import { BASE_WINDOW_CHOICES, FRAME_MATERIAL_LABELS, GLASS_LABELS, WINDOW_OPENING_LABELS, WINDOW_SHAPE_LABELS } from './window-catalog.js';
import { pauseReasons, memoryBudget } from './host-rules.js';
import { nextRotation, rotationPick } from './rotation.js';
import { mountLibraryPanel } from './library-panel.js';
import { mountCreatorPanel } from './creator-panel.js';
import { importPhoto, removePhoto } from './personal.js';
import { createAmbientView } from './ambient-view.js';
import { posterUrls } from './photo-store.js';
import { sceneThumbs } from './scene-thumbs.js';
import { createStartup, askStartup } from './startup.js';
import { initWeatherPanel } from './weather-panel.js';
import { createVideoMode, hasVideoLoops } from './video-mode.js';
import { createLoopDownloads } from './loop-downloads.js';
import { sceneValue } from './loop-geometry.js';
import { startOnboarding, detectHardware, priorityChoices, planSummary } from './onboarding.js';
import { planMachine, PRIORITIES } from './machine-plan.js';
import { benchmarkEngine } from './benchmark.js';
import treeCatalog from './tree-catalog.json' with { type: 'json' };
import { decorModels, decorBase } from './decor-models.js';
import { builtinBases, COMPONENT_FAMILIES, resolveComponent, BUILTIN_DECOR_MODELS } from './component-models.js';
import { recordUsage, recommend, loadUsage, saveUsage, loadSeen, saveSeen } from './recommend.js';
import { BUILTIN_TREE_DEFINITIONS } from './tree-model-data.js';
import packageInfo from '../package.json' with { type: 'json' };
import logoUrl from '../Winterlight_design-systeme/assets/Logos/winterlight-mark.svg';
import { invoke } from '@tauri-apps/api/core';
import { AudioEngine, CHANNELS } from './audio.js';
import { Diagnostics } from './diagnostics.js';
import { referenceScenes, referenceFor, sceneKind } from './reference-scenes.js';
import { SCENES, customScenes, isShippedScene, sceneLabel, sceneData } from './scene-registry.js';
import { GARLAND_CHOICES, hasGarlands } from './garland-style.js';
import { TREE_PRESETS } from './tree-design.js';
import { GARLAND_PRESETS } from './garland-presets.js';
import { customizedData } from './scene-custom.js';
import { ELEMENT_TYPES, overlayKey } from './scene-data.js';
import { initPageCustomize } from './page-customize.js';
import { initScreenProfiles } from './screen-profiles-ui.js';
import { embedScreens } from './screen-profiles.js';
import { initLightStudio } from './light-studio.js';
import { initDecorPage } from './decor-page.js';
import { initFeaturesUi, PINNED_PAGES } from './features-ui.js';
import { featureReleased } from './release-gate.js';
import { applyDayCycle } from './day-cycle.js';
import { fadeApply, sceneChanged } from './scene-fade.js';
import { createMoments } from './moments.js';
import { skyArea } from './scene-view.js';
import { actionFor, accelerator, shortcutLabel, nextScene, ACTIONS } from './shortcuts.js';
import { recordingsFor, TRACKS } from './recorded-sounds.js';

const app = document.querySelector('#app');
// Version du paquet ; l'application de bureau affiche celle que rapporte Tauri (identique au build).
const appVersion = packageInfo.version;
let storage;
try { storage = window.localStorage; } catch { storage = null; }
const diagnostics = new Diagnostics(storage);
diagnostics.record('startup');
let settings = loadSettings(storage);
// Démarrage prudent (src/startup.js) : sur un appareil faible ou après un plantage, rien de lourd sans accord.
const startup = createStartup(storage);
const firstVisit = (() => { try { return storage?.getItem('winterlight.settings.v1') == null; } catch { return false; } })();
if (firstVisit && startup.tier === 'weak') settings = validateSettings({ ...settings, profile: 'tv', ...profiles.tv });
let videoMode = null, bootReady = () => {}, weatherPanel = null;
const cautious = startup.ask || startup.choice === 'video';
// Profils par écran (src/screen-profiles.js) : stockés à part des réglages, joints à leur synchronisation vers le bureau.
const screenProfiles = initScreenProfiles({
  storage, settings: () => settings, onChange: () => update(),
  scenes: { get: () => settings.wallpaperScenes, set: wallpaperScenes => { settings = { ...settings, wallpaperScenes }; } },
  rerender: () => renderMonitors()
});
// Mes préréglages : liste enregistrée dans le stockage local (voir src/presets.js).
let presets = loadPresets(storage);
// Moteur 3D et textures de la première scène : chargés en parallèle de la langue et de l'interface.
const engineModule = import('./engine.js');
const startupTextures = cautious ? Promise.resolve() : engineModule.then(module => module.prefetchStartupTextures(settings)).catch(() => {});
await ensureLanguage(resolveLanguage(settings.language));
setLanguage(resolveLanguage(settings.language));
// Fonds créés avec l'éditeur (content/scenes) : ajoutés à la galerie et au sélecteur rapide.
const escapeHtml = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sceneLanguage = resolveLanguage(settings.language);
// Brouillons (fond vide sans aucun élément) : gardés dans l'éditeur, absents de la galerie.
const shownScenes = customScenes().filter(data => data.base !== 'empty' || data.elements.length);
const windowField = (id, label, labels) => `<label class="field" data-window-only>${label}<select id="${id}">${BASE_WINDOW_CHOICES[id].map(value => `<option value="${value}">${value === 'original' ? 'Celles du décor' : labels[value]}</option>`).join('')}</select></label>`;
const customSceneCards = shownScenes.map(data => `<div class="scene-card" data-scene-card="${data.id}"><button type="button" class="scene-choice" data-scene="${data.id}" aria-pressed="false"><strong data-i18n-skip data-custom-name="${data.id}">${escapeHtml(sceneLabel(data, sceneLanguage))}</strong><small data-i18n-skip data-custom-description="${data.id}">${escapeHtml(data.description?.[sceneLanguage] || data.description?.fr || (isShippedScene(data.id) ? '' : t('Fond personnalisé')))}</small></button><button type="button" class="favorite" data-favorite="${data.id}" aria-pressed="false">Ajouter aux favoris</button></div>`).join('');
const customSceneOptions = shownScenes.length ? `<optgroup label="Fonds personnalisés">${shownScenes.map(data => `<option value="${data.id}" data-i18n-skip data-custom-name="${data.id}">${escapeHtml(sceneLabel(data, sceneLanguage))}</option>`).join('')}</optgroup>` : '';
// Case d'atlas d'un choix du décor : celle de sa base intégrée (un modèle personnalisé n'a pas de case propre).
const atlasIndex = (family, id) => builtinBases(family).indexOf(decorBase(family, id));
const hearthSwatches = Object.entries(decorModels.hearthModel.choices).filter(([id]) => id !== 'none').map(([id,label]) => {
  const i = atlasIndex('hearthModel', id);
  const art = i < 0 ? '' : `background-position:${i%4*100/3}% ${Math.floor(i/4)*100}%`;
  return `<button type="button" class="tree-swatch hearth-swatch" data-hearth="${id}" aria-pressed="false"><span aria-hidden="true" style="${art}"></span>${escapeHtml(label)}</button>`;
}).join('');
// Sapin personnalisé sans case d'atlas : vignette du modèle intégré de même essence à la silhouette la plus proche.
const sampleProfile = (profile, t) => { const r = t * (profile.length - 1), i = Math.floor(r), j = Math.min(i + 1, profile.length - 1); return profile[i] + (profile[j] - profile[i]) * (r - i); };
const treeAtlasIndex = model => {
  const own = treeCatalog.models.findIndex(item => item.id === model.id);
  if (own >= 0) return own;
  const distance = def => Array.from({ length: 17 }, (_, k) => (sampleProfile(def.profile, k / 16) - sampleProfile(model.profile, k / 16)) ** 2).reduce((a, b) => a + b, 0);
  const interior = BUILTIN_TREE_DEFINITIONS.filter(def => !def.frosted);
  const pool = interior.filter(def => def.species === model.species);
  const best = (pool.length ? pool : interior).reduce((a, b) => distance(b) < distance(a) ? b : a);
  return treeCatalog.models.findIndex(item => item.id === best.id);
};
const treeSwatches = interiorModels.map(model => {
  const i = treeAtlasIndex(model);
  const x = (i % treeCatalog.columns) / (treeCatalog.columns - 1) * 100;
  const y = Math.floor(i / treeCatalog.columns) / (treeCatalog.rows - 1) * 100;
  return `<button type="button" class="tree-swatch" data-model="${model.id}" aria-pressed="false"><span aria-hidden="true" style="background-size:${treeCatalog.columns * 100}% ${treeCatalog.rows * 100}%;background-position:${x}% ${y}%"></span>${model.label}</button>`;
}).join('');
// Icônes propres à ce gabarit (même tracé que icons.js : 24 × 24, trait courant).
const svgIcon = body => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const aboutIcon = svgIcon('<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8h.01"/>');
const quitIcon = svgIcon('<path d="M12 4v7"/><path d="M7.5 6.8a7 7 0 1 0 9 0"/>');
app.innerHTML = `
  <aside class="sidebar">
    <div class="brand"><img src="${logoUrl}" alt="" /><span>Winterlight</span></div>
    <div class="ui-mode" role="group" aria-label="Affichage"><button type="button" data-ui-mode-choice="simple" aria-pressed="false">Simple</button><button type="button" data-ui-mode-choice="advanced" aria-pressed="false">Avancé</button></div>
    <p class="hint ui-mode-hint">Simple : l’essentiel pour composer votre ambiance. Avancé : étalonnage, performances, rendu détaillé et limites du bureau.</p>
    <p class="side-label">VOTRE ESPACE</p>
    <nav aria-label="Navigation principale">
      <a href="#accueil" aria-label="Vue d’ensemble">${icon('home')}<span>Vue d’ensemble</span></a>
      <a href="#scenes" aria-label="Scènes">${icon('scenes')}<span>Scènes</span></a>
      <a href="#bibliotheque" aria-label="Bibliothèque">${icon('library')}<span>Bibliothèque</span></a>
      <a href="#creer" aria-label="Créer">${icon('tree')}<span>Créer</span></a>
      <a href="#bureau" aria-label="Bureau et écrans">${icon('display')}<span>Bureau et écrans</span></a>
      <a href="#personnalisation" aria-label="Personnalisation">${icon('decor')}<span>Personnalisation</span></a>
      <a href="#decor" aria-label="Décor">${icon('stringlights')}<span>Décor</span></a>
      <a href="#eclairage" aria-label="Éclairage">${icon('lighting')}<span>Éclairage</span></a>
      <a href="#meteo" aria-label="Météo">${icon('scenes')}<span>Météo</span></a>
      <a href="#rendu" aria-label="Rendu photoréaliste">${icon('effects')}<span>Rendu photoréaliste</span></a>
      <a href="#performances" aria-label="Performances" data-advanced>${icon('performance')}<span>Performances</span></a>
      <a href="#audio" aria-label="Audio">${icon('audio')}<span>Audio</span></a>
      <a href="#apparence" aria-label="Apparence">${icon('appearance')}<span>Apparence</span></a>
      <a href="#apropos" aria-label="À propos">${aboutIcon}<span>À propos</span></a>
    </nav>
    <div class="sidebar-note"><strong>Intégration système</strong><p id="platform-note">Fond de bureau indisponible dans le navigateur.</p><button id="quit-app" class="button secondary quit" type="button" aria-label="Quitter Winterlight" hidden>${quitIcon}<span>Quitter Winterlight</span></button></div>
  </aside>
  <main>
    <header class="topbar"><span>WINTERLIGHT <span class="slash">/</span> <span id="topbar-section">VUE D’ENSEMBLE</span></span><span class="tag" id="app-version" data-i18n-skip>v${appVersion}</span></header>
    <div class="content">
      <section id="accueil">
        <div class="heading"><div><p class="eyebrow">UN HIVER CHEZ VOUS</p><h1>Un moment de calme.</h1><p>Composez votre ambiance, à votre rythme.</p></div><a class="button secondary" href="#performances" data-advanced>Régler les performances</a></div>
        <div class="hero" id="preview">
          <canvas id="scene" aria-label="Aperçu 3D d’une cheminée et d’un sapin"></canvas>
          <div class="load-panel" id="load-card" role="dialog" aria-labelledby="load-title" hidden>
            <div class="load-titlebar" id="load-drag"><span class="load-mark" aria-hidden="true"></span><strong id="load-title"></strong><button type="button" id="load-close" class="load-x" aria-label="Masquer">${icon('close')}</button></div>
            <div class="load-body">
              <svg class="load-logo" viewBox="0 0 64 64" aria-hidden="true"><g class="load-flake"><path d="M32 6v52M9.5 19l45 26M9.5 45l45-26" stroke="currentColor" stroke-width="3" stroke-linecap="round" fill="none"/><circle cx="32" cy="32" r="5" fill="currentColor"/></g></svg>
              <div class="load-bar"><i id="load-fill"></i></div>
              <span id="load-eta"></span>
            </div>
            <div class="load-actions"><button type="button" id="load-cancel" class="button secondary">Annuler</button></div>
          </div>
          <div class="hero-top"><span class="badge"><span class="dot"></span> Aperçu en direct</span><span class="badge" id="preview-fps" data-i18n-skip hidden></span></div>
          <button id="presentation" class="preview-expand presentation-button" type="button" aria-label="Mode présentation : plein écran avec travelling lent, pour une télévision" hidden>${icon('play')} <span>Présentation</span></button>
          <button id="fullscreen-preview" class="preview-expand" type="button" aria-label="Afficher l’aperçu en plein écran" aria-controls="preview" aria-pressed="false" hidden>${icon('fullscreen')} <span>Plein écran</span></button>
          <div class="hero-bottom"><div><p>VOTRE AMBIANCE</p><h2 id="scene-title">Au coin du feu</h2><span id="scene-description">Un intérieur chaleureux, inspiré de vos ressources.</span></div><div class="hero-actions"><button id="wallpaper" class="button light" type="button" hidden>Activer sur le bureau</button><button id="wallpaper-pause" class="button light" type="button" hidden>Mettre le bureau en pause</button><button id="pause" class="button light" type="button">Mettre l’aperçu en pause</button></div></div>
          <p id="error" class="error" role="alert" hidden></p>
          <p id="fullscreen-status" class="fullscreen-status" role="status"></p>
        </div>
        <div id="perf-advice" class="perf-advice" role="status" hidden>
          <p id="perf-advice-text"></p>
          <div class="perf-advice-actions"><button id="perf-advice-apply" class="button secondary" type="button">Appliquer le conseil</button><button id="perf-advice-ignore" class="button secondary" type="button">Ignorer</button></div>
        </div>
        <div class="quick-controls" role="group" aria-label="Réglages rapides de l’aperçu">
          <label class="field">Scène<select id="quick-scene" aria-label="Choisir une scène pour l’aperçu">
            <optgroup label="Ambiances principales">
              <option value="fireplace">Cheminée d’hiver</option><option value="forest">Forêt enchantée</option><option value="tree">Sapin de Noël</option><option value="night">Nuit d’hiver</option><option value="cabin">Chalet d’hiver</option>
            </optgroup>
            <optgroup label="Décors de référence · 3D">${referenceScenes.map((recipe, i) => `<option value="photo:${i}">${recipe.name}</option>`).join('')}</optgroup>${customSceneOptions}
          </select></label>
          <label class="field">Ambiance d’image<select id="quick-look" aria-label="Choisir l’ambiance d’image"></select></label>
          <label class="field">Qualité graphique<select id="quick-profile" aria-label="Choisir la qualité graphique"></select></label>
        </div>
        <div class="summary"><div><span>SCÈNE</span><strong id="summary-scene"></strong></div><div><span>PROFIL GRAPHIQUE</span><strong id="summary-profile"></strong></div><div><span>RENDU</span><strong id="summary-render"></strong></div><div><span>FOND D’ÉCRAN</span><strong id="wallpaper-status" data-state="unavailable">Non disponible</strong></div></div>
      </section>
      <section id="scenes" class="panel scenes-panel">
        <p class="eyebrow">COLLECTION</p><h2>Choisir une scène</h2>
        <p class="intro">Cinq ambiances et seize décors reconstruits en 3D, animés et personnalisables.</p>
        <div class="recommend-band" data-recommend hidden></div>
        <div class="scene-tools"><button id="filter-favorites" type="button" class="button secondary" aria-pressed="false">Afficher les favoris</button>
        <label class="field inline-field">Rotation des favoris<select id="rotation"><option value="off">Désactivée</option><option value="hourly">Un fond par heure</option><option value="daily">Un fond par jour</option></select></label></div>
        <p id="rotation-hint" class="hint" hidden>Ajoutez au moins deux favoris pour la rotation.</p>
        <p id="favorites-empty" class="hint" hidden>Aucune scène favorite. Désactivez le filtre pour en ajouter.</p>
        <div class="scene-choices">
          <div class="scene-card" data-scene-card="fireplace"><button type="button" class="scene-choice" data-scene="fireplace" aria-pressed="false"><strong>Cheminée d’hiver</strong><small>Feu, bougies et sapin</small></button><button type="button" class="favorite" data-favorite="fireplace" aria-pressed="false">Ajouter aux favoris</button></div>
          <div class="scene-card" data-scene-card="forest"><button type="button" class="scene-choice" data-scene="forest" aria-pressed="false"><strong>Forêt enchantée</strong><small>Neige, lune et aurore</small></button><button type="button" class="favorite" data-favorite="forest" aria-pressed="false">Ajouter aux favoris</button></div>
          <div class="scene-card" data-scene-card="tree"><button type="button" class="scene-choice" data-scene="tree" aria-pressed="false"><strong>Sapin de Noël</strong><small>Décorations, neige et cadeaux</small></button><button type="button" class="favorite" data-favorite="tree" aria-pressed="false">Ajouter aux favoris</button></div>
          <div class="scene-card" data-scene-card="night"><button type="button" class="scene-choice" data-scene="night" aria-pressed="false"><strong>Nuit d’hiver</strong><small>Montagnes, lune et nuages</small></button><button type="button" class="favorite" data-favorite="night" aria-pressed="false">Ajouter aux favoris</button></div>
          <div class="scene-card" data-scene-card="cabin"><button type="button" class="scene-choice" data-scene="cabin" aria-pressed="false"><strong>Chalet d’hiver</strong><small>Feu et vue sur la forêt enneigée</small></button><button type="button" class="favorite" data-favorite="cabin" aria-pressed="false">Ajouter aux favoris</button></div>
          <div class="scene-card" data-scene-card="photo"><button type="button" class="scene-choice" data-scene="photo" aria-pressed="false"><strong>Décors d’hiver</strong><small>16 compositions en 3D</small></button><button type="button" class="favorite" data-favorite="photo" aria-pressed="false">Ajouter aux favoris</button></div>${customSceneCards}
        </div>
        <label class="field" data-photo-only hidden>Décor 3D<select id="photoIndex">${referenceScenes.map((recipe, i) => `<option value="${i}">${recipe.name}</option>`).join('')}</select><span class="hint">Reconstruction des références : éléments en volume, éclairage physique et effets réglables. Ce ne sont pas des copies exactes des photographies.</span></label>
        <button id="previous-scene" type="button" class="button secondary" disabled>Revenir à la scène précédente</button>
      </section>
      <section id="bibliotheque" class="panel library-panel">
        <p class="eyebrow">VOS CRÉATIONS</p>
        <h2>Bibliothèque</h2>
        <p class="lede">Enregistrez une création dans un fichier, envoyez-le à qui vous voulez, et importez ceux que vous recevez. Aucun compte, rien n’est mis en ligne.</p>
        <div id="library-actions" class="hero-actions"></div>
        <p id="library-status" class="hint" role="status"></p>
        <ul id="library-list" class="library-list" aria-label="Créations"></ul>
        <h3 class="library-builtin-title">Éléments intégrés</h3>
        <p class="hint">Tous les modèles livrés avec Winterlight, rangés par famille. Choisissez-en un pour l’appliquer à la scène (les familles absentes de la scène en cours sont grisées).</p>
        <div id="library-builtin" class="library-builtin"></div>
      </section>
      <section id="creer" class="panel creator-panel">
        <p class="eyebrow">À VOTRE MANIÈRE</p>
        <h2>Créer une scène</h2>
        <p class="lede">Choisissez un décor, ajoutez des éléments en un clic et placez-les avec des curseurs : l’aperçu se met à jour en direct. Aucune compétence technique n’est nécessaire.</p>
        <div id="creer-body" class="creator-body"></div>
      </section>
      <section id="machine" class="panel">
        <p class="eyebrow">VOTRE MACHINE</p><h2>Adapter à cette machine</h2>
        <p class="intro">Winterlight mesure cet appareil, puis règle qualité, cadence, batterie et chaleur selon ce que vous privilégiez.</p>
        <label class="field">Priorité<select id="priority">${priorityChoices.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select><span class="hint" id="priority-detail"></span></label>
        <button id="calibrate" class="button secondary" type="button">Mesurer et appliquer</button>
        <p class="hint" id="calibrate-result" aria-live="polite"></p>
        <div data-advanced>
          <p class="hint">Quand la cadence chute, l’adaptation automatique peut réduire :</p>
          <label class="setting-row"><span><strong>Occlusion ambiante</strong><small>Les ombres de contact ; la perte la moins visible.</small></span><input id="adaptAo" type="checkbox" role="switch" /></label>
          <label class="setting-row"><span><strong>Résolution</strong><small>L’image devient un peu moins nette.</small></span><input id="adaptScale" type="checkbox" role="switch" /></label>
          <label class="setting-row"><span><strong>Flocons</strong><small>La neige devient moins dense.</small></span><input id="adaptSnow" type="checkbox" role="switch" /></label>
          <label class="setting-row"><span><strong>Cadence</strong><small>Moins d’images par seconde, en dernier recours.</small></span><input id="adaptFps" type="checkbox" role="switch" /></label>
          <label class="field">Résolution minimale <output id="adaptMinScale-value"></output><input id="adaptMinScale" type="range" min="0.35" max="1" step="0.05" /></label>
        </div>
      </section>
      <section id="bureau" class="panel desktop-panel">
        <p class="eyebrow">INTÉGRATION AU SYSTÈME</p><h2>Bureau et écrans</h2>
        <p class="intro" id="desktop-intro">Le fond animé, l’écran de veille et le démarrage automatique sont disponibles dans l’application de bureau.</p>
        <div class="desktop-grid" data-native hidden>
          <div>
            <h3>Fond animé</h3>
            <label class="setting-row"><span><strong>Tous les écrans</strong><small>Inclut automatiquement les écrans branchés plus tard.</small></span><input id="all-monitors" type="checkbox" role="switch" /></label>
            <div id="monitor-list" class="monitor-list" role="group" aria-label="Écrans"></div>
            <label id="layout-field" class="field" hidden>Répartition sur plusieurs écrans<select id="wallpaperLayout"><option value="duplicate">Dupliquer</option><option value="span">Étendre</option><option value="perScreen">Une scène par écran</option></select><span class="hint">Étendre : une même scène panoramique couvre tous les écrans choisis.</span></label>
            <label class="setting-row"><span><strong id="still-wallpaper-title">Image fixe sur l’écran verrouillé</strong><small id="still-wallpaper-description">Une image de la scène devient le fond du système : visible sur l’écran verrouillé, au démarrage et en veille. Désactivez pour rétablir votre fond d’origine.</small><small id="still-wallpaper-windows" hidden>Sous Windows, l’écran de verrouillage utilise une image distincte, non modifiée par Winterlight.</small></span><input id="stillWallpaper" type="checkbox" role="switch" /></label>
            <label class="setting-row"><span><strong>Lancer à l’ouverture de session</strong><small>Winterlight démarre dans la zone de notification et rétablit le fond animé actif.</small></span><input id="autostart" type="checkbox" role="switch" /></label>
            <label class="field">Images par seconde du bureau <output id="wallpaperFps-value"></output><input id="wallpaperFps" type="range" min="5" max="144" step="1" /></label>
            <label class="field">Résolution du bureau <output id="wallpaperScale-value"></output><input id="wallpaperScale" type="range" min="0.25" max="1.5" step="0.05" /><span class="hint">Chaque écran actif utilise son propre rendu : réduisez ces valeurs avec plusieurs écrans.</span></label>
          </div>
          <div>
            <h3>Pause automatique</h3>
            <label class="field">Sur batterie<select id="batteryMode"><option value="economy">Passer en mode économie</option><option value="pause">Mettre en pause</option><option value="ignore">Ne rien changer</option></select></label>
            <label class="setting-row"><span><strong>Application en plein écran</strong><small>Jeu, vidéo ou présentation au premier plan.</small></span><input id="pauseOnFullscreen" type="checkbox" role="switch" /></label>
            <label class="setting-row"><span><strong>Température élevée</strong><small>Pause si le GPU ou le CPU dépasse la limite ; reprise 5 °C plus bas.</small></span><input id="pauseOnHeat" type="checkbox" role="switch" /></label>
            <label class="field" data-advanced>Limite du GPU<output id="gpuTempLimit-value"></output><input id="gpuTempLimit" type="range" min="55" max="100" step="1" /></label>
            <label class="field" data-advanced>Limite du CPU<output id="cpuTempLimit-value"></output><input id="cpuTempLimit" type="range" min="55" max="105" step="1" /></label>
            <label class="setting-row"><span><strong>Processeur très sollicité</strong><small>Pause quand d’autres applications occupent le processeur.</small></span><input id="pauseOnLoad" type="checkbox" role="switch" /></label>
            <label class="field" data-advanced>Seuil de charge du CPU<output id="cpuLoadLimit-value"></output><input id="cpuLoadLimit" type="range" min="40" max="100" step="5" /></label>
            <label class="field" data-advanced>Budget mémoire<output id="memoryLimit-value"></output><input id="memoryLimit" type="range" min="256" max="4096" step="64" /><div id="memory-gauge" class="budget-gauge" hidden><div class="budget-track" aria-hidden="true"><span id="memory-gauge-fill"></span></div><span id="memory-gauge-text" class="hint"></span></div><span class="hint">Au-delà, la qualité du bureau baisse par paliers puis remonte.</span></label>
          </div>
          <div>
            <h3>Système</h3>
            <dl id="host-stats" class="host-stats"></dl>
            <p id="pause-reason" class="hint" role="status"></p>
            <div class="screensaver-block">
              <h3>Économiseur d’écran</h3>
              <label class="field">Démarrer après une inactivité de<select id="screensaverMinutes"><option value="0">Jamais</option><option value="1">1 minute</option><option value="3">3 minutes</option><option value="5">5 minutes</option><option value="10">10 minutes</option><option value="15">15 minutes</option><option value="30">30 minutes</option><option value="60">1 heure</option></select></label>
              <label class="field">Scène<select id="screensaverScene"><option value="current">Scène actuelle</option><option value="favorites">Une favorite au hasard</option><option value="random">Au hasard</option></select></label>
              <label class="setting-row"><span><strong>Afficher l’horloge</strong><small>Heure et date, déplacées régulièrement pour ménager l’écran.</small></span><input id="screensaverClock" type="checkbox" role="switch" /></label>
              <label class="setting-row"><span><strong>Mouvement lent de la caméra</strong><small>La vue glisse très lentement pendant l’économiseur d’écran et le mode Présentation.</small></span><input id="screensaverDrift" type="checkbox" role="switch" /></label>
              <div class="hero-actions"><button id="preview-screensaver" class="button secondary" type="button">Aperçu</button><button id="system-screensaver" class="button secondary" type="button" hidden>Définir comme écran de veille Windows</button></div>
            </div>
            <p id="screensaver-status" class="hint" role="status">Toute saisie ferme l’écran de veille. Il ne démarre pas pendant une vidéo ou un jeu en plein écran.</p>
          </div>
        </div>
      </section>
      <div class="columns">
        <section id="personnalisation" class="panel">
          <p class="eyebrow">VOTRE SCÈNE</p><h2>Personnalisation</h2><p class="intro">Activez les éléments de cette scène.</p>
          <div class="recommend-band" data-recommend hidden></div>
          <div class="personal-fields">
            <label class="field">Prénoms sur les cadeaux<input id="giftName" type="text" maxlength="120" autocomplete="off" placeholder="Par exemple : Léa, Tom, Maman" /><span class="hint">Une étiquette par paquet : séparez les prénoms par une virgule (huit au plus).</span></label>
            <label class="field">Style des étiquettes<select id="giftTagStyle"><option value="classic">Papier crème</option><option value="kraft">Kraft</option><option value="white">Blanc</option><option value="red">Rouge</option><option value="slate">Ardoise et or</option></select></label>
            <label class="setting-row" data-window-only><span><strong>Fenêtres ouvertes</strong><small>Visible aussi sur le fond d’écran. Un clic dans l’aperçu ouvre ou referme une seule fenêtre.</small></span><input id="windowsOpen" type="checkbox" role="switch" /></label>
            ${windowField('baseWindowShape', 'Forme des fenêtres', WINDOW_SHAPE_LABELS)}
            ${windowField('baseWindowOpening', 'Ouverture des fenêtres', WINDOW_OPENING_LABELS)}
            ${windowField('baseWindowMaterial', 'Matériau des fenêtres', FRAME_MATERIAL_LABELS)}
            ${windowField('baseWindowGlass', 'Vitrage', GLASS_LABELS)}
            <label class="field">Chocolat chaud<select id="cocoaSteam"><option value="realistic">Fume puis refroidit</option><option value="always">Toujours fumant</option><option value="off">Sans vapeur</option></select><span class="hint">Réaliste : une tasse fraîche toutes les 45 minutes, qui cesse de fumer en refroidissant.</span></label>
            <label class="field" data-fire-only>Animal près de la cheminée<select id="pet"><option value="cat">Chat endormi</option><option value="dog">Chien couché</option><option value="rabbit">Lapin assis</option><option value="none">Aucun</option></select></label>
            <label class="field" data-fire-only>Oiseau sur le rebord<select id="windowBird"><option value="none">Aucun</option><option value="owl">Hibou</option><option value="robin">Rouge-gorge</option></select></label>
            <label class="setting-row" data-forest-only hidden><span><strong>Renard dans la neige</strong><small>Un renard roux traverse la clairière.</small></span><input id="wildlife" type="checkbox" role="switch" /></label>
            <label class="setting-row"><span><strong>Les bougies se consument au fil de la journée</strong><small>Pleines le matin, à un quart de leur hauteur la nuit.</small></span><input id="candleBurn" type="checkbox" role="switch" /></label>
            <div class="field">Photo du cadre<div class="photo-row"><button id="framePhoto-pick" type="button" class="button secondary">Choisir une photo…</button><button id="framePhoto-remove" type="button" class="button secondary" hidden>Retirer</button><input id="framePhoto-file" type="file" accept="image/jpeg,image/png,image/webp" hidden /></div><span id="framePhoto-status" class="hint">Dans le tableau au mur, ou dans un cadre posé sur la cheminée. Elle reste sur cet appareil.</span></div>
            <div class="photo-crop" id="framePhoto-crop" hidden><label class="field">Zoom de la photo <output id="framePhotoZoom-value"></output><input id="framePhotoZoom" type="range" min="1" max="4" step="0.1" /></label><label class="field">Cadrage horizontal <output id="framePhotoX-value"></output><input id="framePhotoX" type="range" min="-1" max="1" step="0.05" /></label><label class="field">Cadrage vertical <output id="framePhotoY-value"></output><input id="framePhotoY" type="range" min="-1" max="1" step="0.05" /></label></div>
          </div>
          <details class="decor-gallery" data-camera-scenes><summary>Modèles du décor</summary>
            <details class="tree-gallery" data-fire-only><summary>Comparer les huit cheminées</summary>
              <p class="hint">Les vignettes montrent les références du dépôt. Dans la scène, le feu et les accessoires se règlent séparément.</p>
              <div class="tree-swatches" role="group" aria-label="Références des cheminées">${hearthSwatches}</div>
            </details>
            ${Object.entries(decorModels).map(([key, spec]) => `<label class="field" data-decor="${key}">${spec.label}<select id="${key}">${Object.entries(spec.choices).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}</select></label>`).join('')}
          </details>
          <div id="fine-tune" class="fine-tune-list"></div>
          <div data-interior-scenes>
            <label class="field">Sapin d’intérieur<select id="treeModel"><option value="none">Sans sapin</option>${interiorModels.map(m => `<option value="${m.id}">${m.label}</option>`).join('')}</select></label>
            <details class="tree-gallery"><summary id="tree-compare">Comparer les ${interiorModels.length} silhouettes</summary><div class="tree-swatches" role="group" aria-label="Modèles de sapins">${treeSwatches}</div></details>
          </div>
          <label class="setting-row" data-camera-scenes><span><strong>Sapins du paysage</strong><small>Arbres en extérieur, y compris derrière les fenêtres.</small></span><input id="landscapeTrees" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-fire-only><span><strong>Feu et éclairage</strong><small>Flammes procédurales et lumière animée.</small></span><input id="fire" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-fire-only><span><strong>Fumée</strong><small>Brume procédurale au-dessus des flammes.</small></span><input id="smoke" type="checkbox" role="switch" /></label>
          <label class="field" data-fire-only>Intensité de la fumée <output id="smokeStrength-value"></output><input id="smokeStrength" type="range" min="0" max="2" step="0.1" /></label>
          <label class="setting-row" data-fire-only><span><strong>Braises et étincelles</strong><small>Particules rares qui refroidissent en montant.</small></span><input id="embers" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-falling-snow-scenes><span><strong>Neige</strong><small>Flocons animés dans la scène.</small></span><input id="snow" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-fire-only><span><strong>Bougies</strong><small>Flammes et éclairage sur le manteau.</small></span><input id="candles" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-light-scenes><span><strong>Guirlandes lumineuses</strong><small>Lumières décoratives de la scène.</small></span><input id="lights" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-light-scenes><span><strong>Lampes d’appoint</strong><small>Lampadaire, applique et suspension des pièces.</small></span><input id="lamps" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-interior-tree><span><strong>Décorations</strong><small>Boules, rubans, pommes de pin et étoile.</small></span><input id="treeOrnaments" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-interior-tree><span><strong>Neige sur les branches</strong><small>Touches de neige sur le feuillage.</small></span><input id="treeSnow" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-interior-scenes><span><strong>Cadeaux</strong><small>Paquets dans la pièce, avec ou sans sapin.</small></span><input id="treeGifts" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-forest-only hidden><span><strong>Aurore boréale</strong><small>Voiles lumineux dans le ciel.</small></span><input id="aurora" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-forest-only hidden><span><strong>Étoiles</strong><small>Scintillement discret.</small></span><input id="stars" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-night-only hidden><span><strong>Nuages</strong><small>Voiles animés dans le ciel nocturne.</small></span><input id="clouds" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-forest-only hidden><span><strong>Brouillard</strong><small>Brume atmosphérique de la forêt.</small></span><input id="fog" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-forest-only hidden><span><strong>Mouvement des sapins</strong><small>Animation subtile selon le vent ; désactivez-la pour réduire les calculs.</small></span><input id="treeMotion" type="checkbox" role="switch" /></label>
          <label class="field" data-forest-only hidden>Densité du brouillard <output id="fogDensity-value"></output><input id="fogDensity" type="range" min="0" max="0.08" step="0.005" /></label>
          <label class="field" data-fire-only>Intensité du feu <output id="fireStrength-value"></output><input id="fireStrength" type="range" min="0" max="2" step="0.1" /></label>
          <label class="field" data-cabin-only hidden>Éclairage du chalet <output id="cabinLight-value"></output><input id="cabinLight" type="range" min="0" max="2" step="0.1" /></label>
          <label class="field" data-room-light hidden>Lumière de la pièce <output id="roomLight-value"></output><input id="roomLight" type="range" min="0" max="2" step="0.1" /></label>
          <label class="field" data-room-light hidden>Teinte de la lumière <output id="roomLightTint-value"></output><input id="roomLightTint" type="range" min="-1" max="1" step="0.1" /><span class="hint">De la lumière froide à la lumière chaude.</span></label>
          <label class="field" data-falling-snow-scenes>Vitesse de la neige <output id="snowSpeed-value"></output><input id="snowSpeed" type="range" min="0" max="2" step="0.1" /></label>
          <label class="field" data-falling-snow-scenes>Vent <output id="wind-value"></output><input id="wind" type="range" min="-1" max="1" step="0.1" /></label>
          <label class="field" data-fire-only>Couleur des flammes <output id="fireColor-value"></output><input id="fireColor" type="range" min="-1" max="1" step="0.1" /><span class="hint">Du rouge profond des braises au jaune vif d’un feu sec.</span></label>
          <label class="field" data-light-scenes>Couleur des guirlandes<select id="lightColor"><option value="warm">Blanc chaud</option><option value="gold">Doré</option><option value="cold">Blanc froid</option><option value="multicolor">Multicolore</option><option value="candy">Sucre d’orge</option><option value="forest">Forêt dorée</option><option value="ice">Glace</option><option value="sunset">Coucher de soleil</option><option value="heritage">Rétro</option><option value="custom">Personnalisées</option></select></label>
          <label class="field" data-light-custom>Couleurs personnalisées<input id="lightCustomColors" type="text" maxlength="120" autocomplete="off" placeholder="#ff3b30, #ffffff, #34c759" /><span class="hint">De 1 à 6 couleurs hexadécimales séparées par des virgules, réparties en cycle sur les ampoules.</span></label>
          <label class="field" data-light-scenes>Animation des guirlandes<select id="lightAnimation"><option value="steady">Fixe</option><option value="twinkle">Scintillement</option><option value="breathe">Respiration</option><option value="chase">Vague</option><option value="program">Mon programme</option></select></label>
          <label class="field" data-garlands hidden>Modèle de guirlande<select id="garlandPreset"></select><span class="hint">Change toute l’apparence des guirlandes tendues, sans toucher à leur tracé.</span></label>
          <label class="field" data-garlands hidden>Couleurs des guirlandes tendues<select id="garlandColors"></select></label>
          <label class="field" data-garlands hidden>Forme des ampoules<select id="garlandBulb"></select></label>
          <label class="field" data-garlands hidden>Clignotement des guirlandes<select id="garlandBlink"></select></label>
          <label class="field" data-garlands hidden>Intensité des ampoules <output id="garlandGlow-value"></output><input id="garlandGlow" type="range" min="0" max="3" step="0.1" /></label>
          <label class="field" data-garlands hidden>Vitesse du clignotement <output id="garlandSpeed-value"></output><input id="garlandSpeed" type="range" min="0.2" max="4" step="0.1" /></label>
          <label class="field" data-garlands hidden>Nombre d’ampoules <output id="garlandDensity-value"></output><input id="garlandDensity" type="range" min="0.4" max="2" step="0.1" /></label>
          <label class="field" data-interior-tree>Disposition du sapin<select id="treeDecor"><option value="model">Comme le modèle</option><option value="origin">Habillage d’origine</option>${TREE_PRESETS.map(preset => `<option value="${preset.id}">${preset.label}</option>`).join('')}</select></label>
          <label class="field" data-interior-tree>Palette des décorations<select id="ornamentPalette"><option value="classic">Classique rouge et or</option><option value="nordic">Nordique blanc et argent</option><option value="royal">Bleu royal</option><option value="emerald">Émeraude et cuivre</option><option value="rose">Rose poudré</option></select></label>
          <label class="field" data-sky-scenes hidden>Heure du ciel<select id="skyMood"><option value="night">Nuit profonde</option><option value="dawn">Aube</option><option value="day">Plein jour</option><option value="blueHour">Heure bleue</option><option value="dusk">Crépuscule</option></select></label>
          <label class="field" data-sky-scenes hidden>Clair de lune <output id="moonLight-value"></output><input id="moonLight" type="range" min="0" max="2" step="0.1" /></label>
          <label class="field" data-falling-snow-scenes>Taille des flocons <output id="snowSize-value"></output><input id="snowSize" type="range" min="0.5" max="2" step="0.1" /></label>
          <label class="field" data-falling-snow-scenes>Style des flocons<select id="snowStyle"><option value="fine">Fins et denses</option><option value="fluffy">Gros et duveteux</option><option value="blizzard">Tempête</option></select></label>
          <label class="field" data-falling-snow-scenes>Accumulation de la neige<select id="snowAccumulation"><option value="off">Désactivée</option><option value="slow">Lente (environ 30 min)</option><option value="normal">Normale (environ 10 min)</option><option value="fast">Rapide (environ 3 min)</option><option value="thaw">Fonte (redoux)</option></select><span class="hint">La neige s'accumule ou fond pendant la session.</span></label>
          <label class="field" data-falling-snow-scenes>Épaisseur maximale de la neige <output id="snowDepthMax-value"></output><input id="snowDepthMax" type="range" min="0.5" max="2" step="0.1" /></label>
          <label class="field" data-camera-scenes>Angle de la caméra <output id="cameraAngle-value"></output><input id="cameraAngle" type="range" min="-20" max="20" step="1" /></label>
        <div class="living">
          <h3>Ambiance vivante</h3>
          <p class="hint">Facultatif : tout est désactivé tant que vous ne l’activez pas.</p>
          <label class="setting-row"><span><strong>Suivre l’heure réelle</strong><small>Aube, jour, crépuscule et nuit. Le jour, le rendu passe en temps réel et sollicite davantage l’ordinateur.</small></span><input id="dayCycle" type="checkbox" role="switch" /></label>
          <label class="setting-row"><span><strong>Fondu entre les scènes</strong><small>L’ancienne scène s’efface en douceur, rotation des favoris comprise.</small></span><input id="sceneFade" type="checkbox" role="switch" /></label>
          <label class="setting-row"><span><strong>Traîneau dans le ciel</strong><small>Il traverse le ciel de temps en temps.</small></span><input id="momentSleigh" type="checkbox" role="switch" /></label>
          <label class="setting-row"><span><strong>Renne à la fenêtre</strong><small>Dans les scènes avec une fenêtre.</small></span><input id="momentDeer" type="checkbox" role="switch" /></label>
          <label class="setting-row"><span><strong>Étoile filante</strong><small>Un trait de lumière, très bref.</small></span><input id="momentStar" type="checkbox" role="switch" /></label>
          <label class="field">Fréquence des moments rares<select id="momentFrequency"><option value="rare">Rare (toutes les 4 à 10 minutes)</option><option value="sometimes">De temps en temps (2 à 4 minutes)</option><option value="often">Souvent (30 à 90 secondes)</option></select></label>
          <button id="moment-preview" class="button secondary" type="button">Voir un aperçu</button>
          </div>
        </section>
        <section id="performances" class="panel" data-advanced>
          <p class="eyebrow">MAÎTRISER LES RESSOURCES</p><h2>Performances</h2><p class="intro">Réduisez la résolution, les images par seconde et les détails pour alléger le rendu.</p>
          <label class="field">Profil graphique<select id="profile"><option value="minimal">Minimal</option><option value="economy">Économie</option><option value="tv">Télé</option><option value="balanced">Équilibré</option><option value="high">Élevé</option><option value="ultra">Ultra</option><option value="custom">Personnalisé</option></select></label>
          <label class="field">Images par seconde <output id="fps-value"></output><input id="fps" type="range" min="5" max="144" step="1" /><span class="hint">Au-delà de 60 i/s, un écran 120 Hz ou plus est nécessaire.</span></label>
          <label class="field">Échelle de résolution <output id="scale-value"></output><input id="scale" type="range" min="0.25" max="1.5" step="0.05" /></label>
          <label class="field">Plafond de pixels <output id="maxPixels-value"></output><input id="maxPixels" type="range" min="0.3" max="8.3" step="0.1" /><span class="hint">Limite la mémoire graphique, même sur un écran 4K ou 5K.</span></label>
          <label class="field">Processeur graphique<select id="gpuPreference"><option value="default">Automatique</option><option value="low-power">Économe (GPU intégré)</option><option value="high-performance">Performances (GPU dédié)</option></select></label>
          <label class="field" data-falling-snow-scenes>Nombre de flocons <output id="particles-value"></output><input id="particles" type="range" min="0" max="400" step="10" /></label>
          <label class="field" data-fire-only>Qualité du feu<select id="fireQuality"><option value="low">Économie</option><option value="medium">Équilibrée</option><option value="high">Élevée</option></select></label>
          <label class="field" data-camera-scenes>Détail des sapins<select id="treeQuality"><option value="low">Économie</option><option value="medium">Équilibré</option><option value="high">Élevé</option></select></label>
          <label class="setting-row"><span><strong>Ombres</strong><small>Désactivez-les pour réduire le travail du GPU.</small></span><input id="shadows" type="checkbox" role="switch" /></label>
          <label class="setting-row"><span><strong>Adaptation automatique</strong><small id="automatic-description">Réduit la qualité si la cadence reste faible, puis la rétablit progressivement quand elle se stabilise.</small></span><input id="automatic" type="checkbox" role="switch" /></label>
          <p id="stats" class="hint" aria-live="polite">Cadence mesurée après quelques secondes de rendu.</p>
          <p id="resource-stats" class="hint"></p>
          <p class="hint">Le rendu se suspend lorsque la fenêtre est masquée. Les mesures système détaillées figurent dans « Bureau et écrans ».</p>
        </section>
      </div>
      <section id="decor" class="panel decor-section">
        <p class="eyebrow">VOTRE DÉCOR</p><h2>Décor et guirlandes</h2>
        <p class="intro">Réglez chaque élément de la scène, tracez vos guirlandes, ajoutez ou recolorez ce que vous voulez.</p>
        <h3>Guirlandes</h3>
        <div class="decor-toolbar">
          <label class="field">Préréglage de guirlande<select data-decor-preset></select></label>
          <button type="button" class="button primary" data-draw>Tracer dans l’aperçu</button>
          <button type="button" class="button secondary" data-ceiling>Tour du plafond</button>
          <button type="button" class="button secondary" data-mantel hidden>Remplacer la guirlande de cheminée</button>
        </div>
        <div data-tree hidden>
          <h3>Sapin</h3>
          <div class="decor-toolbar">
            <button type="button" class="button secondary" data-dress>Habiller le sapin d’une guirlande</button>
            <label class="setting-row"><span><strong>Ampoules d’origine du sapin</strong></span><input type="checkbox" role="switch" data-tree-lights /></label>
          </div>
        </div>
        <h3>Ajouter un élément</h3>
        <div class="decor-toolbar">
          <label class="field">Type d’élément<select data-decor-type></select></label>
          <button type="button" class="button secondary" data-add>Poser dans l’aperçu</button>
          <button type="button" class="button secondary" data-pick>Choisir dans l’aperçu</button>
        </div>
        <p class="hint" data-decor-status role="status"></p>
        <div class="decor-bar" data-decor-bar hidden><button type="button" class="button primary" data-done>Terminer</button><button type="button" class="button secondary" data-cancel>Annuler</button></div>
        <h3>Éléments de la scène</h3>
        <ul class="decor-list" data-decor-list></ul>
        <div data-decor-editor></div>
        <h3>Objets du décor modifiés</h3>
        <ul class="decor-objects" data-decor-objects></ul>
        <div class="decor-actions"><button type="button" class="button secondary" data-reset-scene>Rétablir le décor de cette scène</button></div>
      </section>
      <section id="meteo" class="panel weather-panel"></section>
      <section id="eclairage" class="panel light-panel">
        <p class="eyebrow">STUDIO DE LUMIÈRE</p><h2>Éclairage</h2>
        <p class="intro">Choisissez une ambiance, puis réglez chaque lumière de la scène. L’aperçu suit vos gestes.</p>
        <h3>Ambiances</h3>
        <div class="light-scenes" data-light-scenes-grid></div>
        <h3>Lumières de la scène</h3>
        <div class="light-groups" data-light-groups></div>
        <h3>Lune, ombres et halo</h3>
        <div class="light-globals" data-light-globals></div>
        <h3>Mes lampes</h3>
        <div class="light-place"><button type="button" class="button primary" data-place-lamp>Poser une lampe</button><p class="hint" data-place-hint role="status"></p></div>
        <div data-light-lamps></div>
      </section>
      <section id="rendu" class="panel render-panel">
        <p class="eyebrow">IMAGE PHOTORÉALISTE</p><h2>Rendu photoréaliste</h2>
        <p class="intro">Éclairage physique, matériaux PBR, réflexions de l’environnement et étalonnage de type caméra. Chaque réglage s’applique immédiatement.</p>
        <div class="photo-mode">
          <label class="field">Mode de rendu<select id="renderMode"><option value="photographic">Photographique (caméra fixe, précalculé)</option><option value="realtime">Temps réel (interactif)</option></select></label>
          <p id="photo-status" class="hint" role="status" aria-live="polite"></p>
        </div>
        <details id="advanced-render" class="advanced-render" data-advanced>
          <summary>Réglages avancés de l’image <span>Optique, lumière et textures</span></summary>
        <div class="render-grid">
          <div>
            <h3>Optique et lumière</h3>
            <label class="field">Ambiance d’image<select id="look"><option value="natural">Naturelle</option><option value="cinematic">Cinéma</option><option value="cozy">Chaleureuse</option><option value="frost">Givrée</option><option value="vintage">Pellicule ancienne</option><option value="custom">Personnalisée</option></select></label>
            <label class="field">Rendu des tons<select id="toneMapping"><option value="agx">AgX (naturel)</option><option value="aces">ACES (cinéma)</option><option value="neutral">Neutre Khronos</option><option value="filmic">Pellicule</option></select></label>
            <label class="field">Exposition <output id="exposure-value"></output><input id="exposure" type="range" min="0.3" max="2.5" step="0.05" /></label>
            <label class="field">Reflets de l’environnement <output id="envIntensity-value"></output><input id="envIntensity" type="range" min="0" max="2" step="0.05" /></label>
            <label class="setting-row"><span><strong>Halo lumineux</strong><small>Diffusion des sources intenses dans l’optique (bloom).</small></span><input id="bloom" type="checkbox" role="switch" /></label>
            <label class="field">Intensité du halo <output id="bloomStrength-value"></output><input id="bloomStrength" type="range" min="0" max="2" step="0.05" /></label>
            <label class="setting-row"><span><strong>Occlusion ambiante</strong><small>Ombres de contact dans les recoins (GTAO). Coûteux.</small></span><input id="ao" type="checkbox" role="switch" /></label>
            <label class="field">Force de l’occlusion <output id="aoStrength-value"></output><input id="aoStrength" type="range" min="0" max="2" step="0.05" /></label>
            <label class="field">Douceur des ombres <output id="shadowSoftness-value"></output><input id="shadowSoftness" type="range" min="0" max="2" step="0.05" /></label>
            <label class="setting-row"><span><strong>Profondeur de champ</strong><small>Flou optique hors du plan de mise au point.</small></span><input id="dof" type="checkbox" role="switch" /></label>
            <label class="field">Ouverture <output id="dofAperture-value"></output><input id="dofAperture" type="range" min="0" max="1" step="0.05" /></label>
          </div>
          <div>
            <h3>Matières et air</h3>
            <label class="field">Relief des matières <output id="surfaceDetail-value"></output><input id="surfaceDetail" type="range" min="0" max="2" step="0.05" /></label>
            <label class="field">Matières translucides <output id="subsurface-value"></output><input id="subsurface" type="range" min="0" max="2" step="0.05" /><span class="hint">Cire, glace, papier et velours laissent passer un peu de lumière.</span></label>
            <label class="field">Reflet du sol <output id="floorReflection-value"></output><input id="floorReflection" type="range" min="0" max="1" step="0.05" /><span class="hint">Intérieurs seulement. La pièce est dessinée une seconde fois.</span></label>
            <label class="field">Lumière dans l’air <output id="volumetric-value"></output><input id="volumetric" type="range" min="0" max="2" step="0.05" /></label>
            <label class="field">Poussière dans la lumière <output id="airDust-value"></output><input id="airDust" type="range" min="0" max="2" step="0.05" /></label>
            <p class="hint">Sans effet dans les profils Minimal, Économie et Télé. En mode photographique, visible après un nouveau calcul de la boucle.</p>
            <h3>Qualité</h3>
            <label class="field">Anticrénelage<select id="antialias"><option value="off">Désactivé</option><option value="fxaa">FXAA (léger)</option><option value="smaa">SMAA (net)</option><option value="msaa">MSAA ×4 (précis)</option></select></label>
            <label class="field">Finesse des ombres<select id="shadowQuality"><option value="low">Économie</option><option value="medium">Équilibrée</option><option value="high">Élevée</option></select></label>
            <label class="field">Résolution des textures<select id="textureQuality"><option value="low">256 px</option><option value="medium">512 px</option><option value="high">1024 px</option></select><span class="hint">Textures PBR générées sur l’appareil (couleur, relief, rugosité).</span></label>
          </div>
          <div>
            <h3>Étalonnage</h3>
            <label class="field">Température de couleur <output id="colorTemperature-value"></output><input id="colorTemperature" type="range" min="-1" max="1" step="0.05" /></label>
            <label class="field">Saturation <output id="saturation-value"></output><input id="saturation" type="range" min="0" max="2" step="0.05" /></label>
            <label class="field">Vibrance <output id="vibrance-value"></output><input id="vibrance" type="range" min="-1" max="1" step="0.05" /><span class="hint">Ravive les couleurs ternes sans forcer les vives.</span></label>
            <label class="field">Teinte des ombres <output id="gradeShadows-value"></output><input id="gradeShadows" type="range" min="-1" max="1" step="0.05" /></label>
            <label class="field">Teinte des lumières <output id="gradeHighlights-value"></output><input id="gradeHighlights" type="range" min="-1" max="1" step="0.05" /></label>
            <label class="field">Contraste <output id="contrast-value"></output><input id="contrast" type="range" min="0.5" max="1.5" step="0.02" /></label>
            <label class="field">Vignettage <output id="vignette-value"></output><input id="vignette" type="range" min="0" max="1" step="0.05" /></label>
            <label class="field">Grain argentique <output id="grain-value"></output><input id="grain" type="range" min="0" max="1" step="0.02" /></label>
            <label class="field">Aberration chromatique <output id="chromaticAberration-value"></output><input id="chromaticAberration" type="range" min="0" max="1" step="0.05" /></label>
          </div>
        </div>
        <button id="reset-render" type="button" class="button secondary">Rétablir l’ambiance naturelle</button>
        </details>
      </section>
      <section id="audio" class="panel audio-panel">
        <p class="eyebrow">AMBIANCE SONORE</p><h2>Une atmosphère à écouter</h2>
        <p class="intro">Ambiance facultative. Aucun son ne démarre sans votre action.</p>
        <label class="field">Origine des sons<select id="soundSource"><option value="synthetic">Sons synthétiques</option><option value="recorded">Enregistrements (domaine public)</option></select><span class="hint">Le vent et l’eau restent synthétiques.</span></label>
        <label class="setting-row"><span><strong>Crépitement</strong><small>Feu qui crépite.</small></span><input id="audio-fire-enabled" type="checkbox" role="switch" /></label>
        <label class="setting-row"><span><strong>Vent</strong><small>Souffle d’hiver.</small></span><input id="audio-wind-enabled" type="checkbox" role="switch" /></label>
        <label class="setting-row"><span><strong>Eau</strong><small>Ruisseau qui coule.</small></span><input id="audio-water-enabled" type="checkbox" role="switch" /></label>
        <label class="setting-row"><span><strong>Forêt</strong><small>Brise et oiseaux, en sourdine.</small></span><input id="audio-forest-enabled" type="checkbox" role="switch" /></label>
        <label class="setting-row"><span><strong>Horloge</strong><small>Tic-tac discret.</small></span><input id="audio-clock-enabled" type="checkbox" role="switch" /></label>
        <label class="setting-row" id="music-row"><span><strong>Musique</strong><small>Morceaux de Noël libres de droits.</small></span><input id="audio-music-enabled" type="checkbox" role="switch" /></label>
        <label class="field" id="music-track">Morceau<select id="musicTrack">${TRACKS.map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}</select></label>
        <label class="field">Volume général <output id="audioMaster-value"></output><input id="audioMaster" type="range" min="0" max="1" step="0.05" /></label>
        <label class="field">Volume du feu <output id="audioFire-value"></output><input id="audioFire" type="range" min="0" max="1" step="0.05" /></label>
        <label class="field">Volume du vent <output id="audioWind-value"></output><input id="audioWind" type="range" min="0" max="1" step="0.05" /></label>
        <label class="field">Volume de l’eau <output id="audioWater-value"></output><input id="audioWater" type="range" min="0" max="1" step="0.05" /></label>
        <label class="field">Volume de la forêt <output id="audioForest-value"></output><input id="audioForest" type="range" min="0" max="1" step="0.05" /></label>
        <label class="field">Volume de l’horloge <output id="audioClock-value"></output><input id="audioClock" type="range" min="0" max="1" step="0.05" /></label>
        <label class="field">Volume de la musique <output id="audioMusic-value"></output><input id="audioMusic" type="range" min="0" max="1" step="0.05" /></label>
        <p id="audio-status" class="hint" role="status">Le son est coupé quand la fenêtre est masquée.</p>
      </section>
      <section id="apparence" class="panel appearance"><div><p class="eyebrow">UNE INTERFACE À VOTRE IMAGE</p><h2>Apparence</h2><p class="intro">Choisissez votre thème d’interface.</p></div><div class="appearance-fields"><div class="field theme-field"><span id="theme-label">Thème</span><div class="theme-cards" role="group" aria-labelledby="theme-label"><button type="button" class="theme-card" data-theme-choice="midnight" aria-pressed="false"><strong>Sombre</strong><small data-i18n-skip>Midnight Pine</small></button><button type="button" class="theme-card" data-theme-choice="snowlight" aria-pressed="false"><strong>Clair</strong><small data-i18n-skip>Snowlight</small></button><button type="button" class="theme-card" data-theme-choice="system" aria-pressed="false"><strong>Système</strong><small>Selon votre ordinateur</small></button></div><select id="theme" hidden><option value="midnight">Midnight Pine</option><option value="snowlight">Snowlight</option><option value="system">Système</option></select></div><label class="field">Langue<select id="language" data-i18n-skip><option value="auto">Auto</option>${LANGUAGES.map(code => `<option value="${code}">${LANGUAGE_NAMES[code]}</option>`).join('')}</select></label></div><button id="restart-onboarding" class="button secondary" type="button">Relancer l’assistant de configuration</button>
        <div class="shortcuts"><h3>Raccourcis clavier</h3><p class="hint">Cliquez un champ puis tapez la combinaison voulue.</p><label class="field">Mettre en pause ou reprendre<input id="shortcutPause" type="text" readonly data-shortcut /></label><label class="field">Scène suivante<input id="shortcutNext" type="text" readonly data-shortcut /></label><label class="field">Couper ou rétablir le son<input id="shortcutMute" type="text" readonly data-shortcut /></label>
        <label class="setting-row" id="global-shortcuts-row" hidden><span><strong>Actifs dans toutes les applications</strong><small>Les combinaisons choisies sont réservées à Winterlight tant que l’option est active.</small></span><input id="globalShortcuts" type="checkbox" role="switch" /></label>
        <p id="shortcut-status" class="hint" role="status"></p></div></section>
      <section id="backup" class="panel backup-panel">
        <p class="eyebrow">VOS PRÉFÉRENCES</p><h2>Sauvegarde des réglages</h2>
        <p class="intro">Exportez vos préférences ou remplacez-les avec une sauvegarde Winterlight. Les sons restent désactivés au démarrage.</p>
        <div class="hero-actions"><button id="export-settings" type="button" class="button secondary">Exporter les réglages</button><button id="import-settings-button" type="button" class="button secondary">Restaurer et remplacer les réglages</button></div><input id="import-settings" type="file" accept=".json,application/json" hidden />
        <p id="backup-status" class="hint" role="status"></p>
        <div class="preset-block">
          <h3>Mes préréglages</h3>
          <p class="hint">Enregistrez la configuration visuelle actuelle sous un nom. La scène, les écrans et la langue ne sont pas touchés.</p>
          <div class="hero-actions"><input id="preset-name" type="text" maxlength="40" placeholder="Nom du préréglage" aria-label="Nom du préréglage" /><button id="preset-save" type="button" class="button secondary">Enregistrer le préréglage</button><button id="preset-import-button" type="button" class="button secondary">Importer un préréglage</button></div>
          <input id="preset-import" type="file" accept=".json,application/json" hidden />
          <ul id="preset-list" class="preset-list"></ul>
          <p id="preset-status" class="hint" role="status"></p>
        </div>
      </section>
      <section id="apropos" class="panel backup-panel about-panel">
        <p class="eyebrow">WINTERLIGHT</p><h2>À propos</h2>
        <p class="intro" id="about-version" data-i18n-skip></p>
        <p class="hint" id="about-web">Les mises à jour automatiques concernent l’application de bureau.</p>
        <div data-native hidden>
          <h3>Mises à jour</h3>
          <label class="setting-row" id="autoUpdate-row"><span><strong>Vérifier automatiquement</strong><small>Une fois par jour au plus, en arrière-plan. Chaque mise à jour est signée et vérifiée avant installation.</small></span><input id="autoUpdate" type="checkbox" role="switch" /></label>
          <label class="setting-row" id="updateFrequency-row"><span><strong>Fréquence</strong><small>Fréquence des vérifications automatiques.</small></span><select id="updateFrequency"><option value="launch">Au démarrage seulement</option><option value="daily">Une fois par jour</option><option value="twice">Deux fois par jour</option><option value="hourly">Toutes les heures</option><option value="never">Jamais</option></select></label>
          <label class="setting-row" id="updateAutoInstall-row"><span><strong>Installer automatiquement les mises à jour vérifiées</strong><small>La mise à jour est téléchargée et sa signature vérifiée, puis Winterlight redémarre pour l’installer.</small></span><input id="updateAutoInstall" type="checkbox" role="switch" /></label>
          <label class="setting-row" id="updateChannel-row"><span><strong>Canal</strong><small>Les versions bêta arrivent plus tôt et peuvent contenir des défauts.</small></span><select id="updateChannel"><option value="stable">Stable</option><option value="beta">Bêta</option></select></label>
          <p id="update-status" class="hint" role="status" aria-live="polite"></p>
          <div id="update-notes" class="update-notes" hidden><strong id="update-notes-title" data-i18n-skip></strong><p id="update-notes-text" data-i18n-skip></p></div>
          <div class="hero-actions"><button id="check-update" class="button secondary" type="button">Rechercher une mise à jour</button><button id="install-update" class="button primary" type="button" hidden>Installer et redémarrer</button><button id="download-page" class="button secondary" type="button" hidden>Ouvrir la page de téléchargement</button></div>
          <progress id="update-progress" max="1" value="0" hidden aria-label="Téléchargement de la mise à jour…"></progress>
        </div>
          <details class="support-details" id="diagnostics" data-advanced>
            <summary>Assistance et journal technique</summary>
            <p class="intro">Un problème ? Signalez-le : le journal (au plus 100 événements techniques, sans noms de fichiers ni contenu des réglages) est enregistré sur votre ordinateur, à joindre au signalement. Rien n’est envoyé automatiquement.</p>
            <div class="hero-actions"><button id="report-problem" type="button" class="button secondary">Signaler un problème</button><button id="export-diagnostics" type="button" class="button secondary">Exporter le journal</button><button id="clear-diagnostics" type="button" class="button secondary">Effacer le journal</button></div>
            <p id="diagnostics-status" class="hint" role="status"></p>
          </details>
      </section>
      <footer>Winterlight <span>Les réglages sont conservés sur cet appareil.</span></footer>
    </div>
  </main>`;

const $ = id => document.getElementById(id);
const native = !!window.__TAURI_INTERNALS__;
$('quick-look').innerHTML = $('look').innerHTML;
$('quick-profile').innerHTML = $('profile').innerHTML;
// Listes des guirlandes : tirées des préréglages et des libellés de l'éditeur, pour ne rien répéter.
{
  const labels = { ...ELEMENT_TYPES.stringlights.valueLabels, ...Object.fromEntries(GARLAND_PRESETS.map(preset => [preset.id, preset.label])) };
  for (const [key, values] of Object.entries(GARLAND_CHOICES)) {
    $(key).replaceChildren(...values.map(value => new Option(value === 'scene' ? 'Comme la scène' : labels[value], value)));
  }
}
let engine, EngineClass;
// État de l'avertissement de surconsommation (lu dès le premier rapport du moteur, voir updatePerfAdvice).
let lowSince = 0;
let perfAdviceDismissed = false;
let perfAdvice = null;
const qualityCost = { low: .2, medium: .5, high: 1 };
let audio;
let paused = false;
let lastGoodSettings = null, recovering = false, contextRecoveryTimer = 0;
let previousScene = null;
let favoritesOnly = false;
let previewPausedForWallpaper = false;
let previewOverride = false;
let updateWallpaperControls = () => {};
let syncRevision = 0;
const syncSession = native ? invoke('begin_wallpaper_sync') : null;
// Rétablir le bureau sans attendre la construction de l'aperçu 3D.
const restoreDesktop = native && settings.wallpaperEnabled
  ? syncSession.then(generation => invoke('sync_wallpaper_settings', {
    generation, revision: ++syncRevision, settings: embedScreens(settings, screenProfiles.screens())
  })).then(() => invoke('set_wallpaper', { enabled: true, monitors: settings.wallpaperMonitors }))
    .catch(error => { console.warn('Rétablissement du bureau impossible :', error); })
  : Promise.resolve();
let hostState = null;
let desktopState = null;
const media = matchMedia('(prefers-color-scheme: light)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const lookKeys = Object.keys(looks.natural);
const adaptKeys = ['adaptAo', 'adaptScale', 'adaptSnow', 'adaptFps'];
const renderProfileKeys = ['bloom', 'ao', 'antialias', 'shadowQuality', 'textureQuality'];
const desktopRanges = ['wallpaperFps', 'wallpaperScale', 'gpuTempLimit', 'cpuTempLimit', 'cpuLoadLimit', 'memoryLimit', 'maxPixels'];
const desktopSelects = ['batteryMode', 'gpuPreference', 'language', 'screensaverMinutes', 'screensaverScene', 'wallpaperLayout'];
const desktopChecks = ['screensaverDrift', 'screensaverClock', 'stillWallpaper', 'pauseOnFullscreen', 'pauseOnHeat', 'pauseOnLoad'];
const newRanges = ['framePhotoZoom', 'framePhotoX', 'framePhotoY', 'fireColor', 'roomLight', 'roomLightTint', 'moonLight','snowSize', 'snowDepthMax','exposure', 'envIntensity', 'bloomStrength', 'dofAperture', 'colorTemperature', 'saturation', 'contrast', 'vignette', 'grain', 'chromaticAberration', ...EFFECT_KEYS, 'garlandGlow', 'garlandSpeed', 'garlandDensity'];
const newSelects = [...Object.keys(decorModels), 'snowAccumulation', 'snowStyle', 'cocoaSteam', 'pet', 'windowBird', 'treeModel', 'lightColor', 'lightAnimation', 'ornamentPalette', 'treeDecor', 'skyMood', 'look', 'toneMapping', 'antialias', 'shadowQuality', 'textureQuality', 'renderMode', 'giftTagStyle', ...Object.keys(BASE_WINDOW_CHOICES), ...Object.keys(GARLAND_CHOICES)];
// Nouveautés pour vous : choix du décor jamais vus, proposés d’après les plus utilisés.
const decorChoiceIds = () => Object.entries(BUILTIN_DECOR_MODELS).flatMap(([family, spec]) => Object.keys(spec.choices).filter(choice => choice !== 'none').map(choice => `${family}:${choice}`));
let usageCounts = loadUsage(storage);
let lastUsageRecord = 0;
let seenChoices = loadSeen(storage);
if (!seenChoices) { seenChoices = new Set(decorChoiceIds()); saveSeen(storage, [...seenChoices]); } // premier lancement : tout est vu
function noteUsage() {
  if (Date.now() - lastUsageRecord < 30000) return;
  lastUsageRecord = Date.now();
  usageCounts = recordUsage(usageCounts, settings);
  saveUsage(storage, usageCounts);
}
function renderRecommendations() {
  const items = recommend(usageCounts, [...seenChoices], decorChoiceIds());
  const html = items.length ? `<p class="eyebrow">${escapeHtml(t('NOUVEAUTÉS POUR VOUS'))}</p><ul class="recommend-list">${items.map(item => {
    const id = `${item.famille}:${item.choix}`;
    return `<li><span><strong>${escapeHtml(t(BUILTIN_DECOR_MODELS[item.famille].choices[item.choix]))}</strong> <small>${escapeHtml(t(BUILTIN_DECOR_MODELS[item.famille].label))} · ${escapeHtml(item.raison)}</small></span><button type="button" data-try="${escapeHtml(id)}">${escapeHtml(t('Essayer'))}</button><button type="button" data-ignore="${escapeHtml(id)}">${escapeHtml(t('Ignorer'))}</button></li>`;
  }).join('')}</ul>` : '';
  document.querySelectorAll('[data-recommend]').forEach(band => { band.hidden = !items.length; band.innerHTML = html; });
}
document.addEventListener('click', event => {
  const button = event.target.closest?.('[data-try], [data-ignore]');
  if (!button) return;
  const id = button.dataset.try ?? button.dataset.ignore;
  seenChoices.add(id);
  saveSeen(storage, [...seenChoices]);
  if (button.dataset.try) {
    const [family, choice] = id.split(':');
    const select = $(family);
    if (select) { select.value = choice; select.dispatchEvent(new Event('change')); }
  }
  renderRecommendations();
});
// Panneau de chargement flottant (comme les écrans de démarrage d'Office) : n'apparaît que si le chargement
// dure plus de 1,2 s ; déplaçable, masquable (Échap), avec annulation (retour au rendu temps réel).
let loadShowTimer = 0, loadHiddenKey = null, loadKey = null;
function updateLoadCard(photo) {
  const card = $('load-card');
  if (!card) return;
  const loading = photo?.state === 'loading';
  if (!loading) { clearTimeout(loadShowTimer); loadShowTimer = 0; loadKey = null; card.hidden = true; return; }
  if (loadKey === null) {
    loadKey = Symbol('chargement'); const mine = loadKey;
    loadShowTimer = setTimeout(() => { if (loadKey === mine && loadHiddenKey !== mine) card.hidden = false; }, 1200);
  }
  $('load-title').textContent = t('Winterlight se prépare…');
  $('load-fill').style.width = `${Math.round((photo.progress || 0) * 100)}%`;
  $('load-eta').textContent = photo.eta ? t('Environ {seconds} s restantes', { seconds: photo.eta }) : t('Estimation en cours…');
}
function wireLoadPanel() {
  const card = $('load-card'), drag = $('load-drag'), hero = $('preview');
  $('load-close').addEventListener('click', () => { loadHiddenKey = loadKey; card.hidden = true; });
  $('load-cancel').addEventListener('click', () => { loadHiddenKey = loadKey; card.hidden = true; engine?.cancelPhotoLoad(); });
  card.addEventListener('keydown', event => { if (event.key === 'Escape') $('load-close').click(); });
  let origin = null;
  drag.addEventListener('pointerdown', event => {
    if (event.target.closest('button')) return;
    const box = card.getBoundingClientRect(), area = hero.getBoundingClientRect();
    origin = { x: event.clientX - box.left, y: event.clientY - box.top, area };
    card.style.transform = 'none'; card.style.left = `${box.left - area.left}px`; card.style.top = `${box.top - area.top}px`; card.style.bottom = 'auto';
    drag.setPointerCapture(event.pointerId);
  });
  drag.addEventListener('pointermove', event => {
    if (!origin) return;
    const area = hero.getBoundingClientRect();
    const x = Math.min(Math.max(0, event.clientX - area.left - origin.x), area.width - card.offsetWidth);
    const y = Math.min(Math.max(0, event.clientY - area.top - origin.y), area.height - card.offsetHeight);
    card.style.left = `${x}px`; card.style.top = `${y}px`;
  });
  const end = () => { origin = null; };
  drag.addEventListener('pointerup', end); drag.addEventListener('pointercancel', end);
}
function photoStatus(photo) {
  if (!photo || photo.state === 'off') return t('Rendu temps réel : la caméra et chaque effet sont calculés à chaque image.');
  if (photo.state === 'loading') return photo.progress > 0 ? t('Chargement de la boucle précalculée : {percent} %', { percent: Math.round(photo.progress * 100) }) : t('Recherche de la boucle précalculée…');
  if (photo.state === 'unavailable' && photo.reason === 'cancelled') return t('Chargement annulé : rendu temps réel.');
  if (photo.state === 'unavailable' && photo.reason === 'custom') return t('Vos réglages personnalisés (prénom, photo, éléments ajoutés) ne sont pas dans la boucle précalculée : le rendu est passé automatiquement en temps réel pour les afficher.');
  if (photo.state === 'unavailable') return t('Aucune boucle précalculée n’est livrée avec cette version : rendu temps réel.');
  if (photo.state === 'error') return t('Boucle précalculée illisible, rendu temps réel conservé : {error}', { error: photo.error });
  if (photo.hybrid) return t('Boucle photoréaliste {width} × {height} avec vos éléments personnalisés (prénoms, photo) rendus en temps réel par-dessus.', { width: photo.width, height: photo.height });
  if (photo.exact === false) return t('Boucle photographique {width} × {height} la plus proche de vos réglages (précalculée au build). Passez en temps réel pour un rendu exact.', { width: photo.width, height: photo.height });
  return t('Boucle photographique {width} × {height}, précalculée au build et livrée avec l’application.', { width: photo.width, height: photo.height });
}
const percent = value => number(value, { style: 'percent', maximumFractionDigits: 0 });
// Ponctuation et unités selon la langue : « Neige : 12 Kio » en français, « Snow: 12 KiB » ailleurs.
const colon = () => ({ fr: ' : ', zh: '：', ja: '：' })[language()] ?? ': ';
const unit = name => language() === 'fr' ? name : ({ Kio: 'KiB', Mio: 'MiB', Gio: 'GiB' })[name] ?? name;
const signed = (value, warm, cold) => Math.abs(value) < .001 ? t('neutre') : `${value > 0 ? '+' : '−'}${percent(Math.abs(value))} ${t(value > 0 ? warm : cold)}`;
const fpsLabel = value => t('{n} i/s', { n: value });
const desktopFormats = {
  wallpaperFps: fpsLabel, wallpaperScale: percent, gpuTempLimit: v => `${v} °C`, cpuTempLimit: v => `${v} °C`,
  cpuLoadLimit: v => percent(v / 100), memoryLimit: v => (v = memoryBudget(v)) >= 1024 ? `${number(v / 1024, { maximumFractionDigits: 2 })} ${unit('Gio')}` : `${v} ${unit('Mio')}`,
  maxPixels: v => `${number(v, { maximumFractionDigits: 1 })} Mpx`
};
const formats = {
  framePhotoZoom: v => `× ${v.toFixed(1)}`, framePhotoX: v => signed(v, 'droite', 'gauche'), framePhotoY: v => signed(v, 'haut', 'bas'),
  fireColor: v => signed(v, 'vif', 'profond'), roomLight: percent, roomLightTint: v => signed(v, 'chaud', 'froid'), moonLight: percent, snowSize: percent, snowDepthMax: percent, garlandGlow: percent, garlandSpeed: v => `× ${number(v)}`, garlandDensity: percent,
  exposure: v => `× ${v.toFixed(2)}`, envIntensity: percent, bloomStrength: percent, dofAperture: percent,
  colorTemperature: v => signed(v, 'chaud', 'froid'), saturation: percent, contrast: percent,
  vignette: percent, grain: percent, chromaticAberration: percent,
  surfaceDetail: percent, aoStrength: percent, shadowSoftness: percent, floorReflection: percent, subsurface: percent, airDust: percent, volumetric: percent,
  vibrance: v => `${v > 0 ? '+' : ''}${percent(v)}`, gradeShadows: v => signed(v, 'chaud', 'froid'), gradeHighlights: v => signed(v, 'chaud', 'froid')
};
const labels = { minimal: 'Minimal', economy: 'Économie', tv: 'Télé', balanced: 'Équilibré', high: 'Élevé', ultra: 'Ultra', custom: 'Personnalisé' };
const scenes = {
  fireplace: { name: 'Cheminée d’hiver', title: 'Au coin du feu', description: 'Un intérieur chaleureux, inspiré de vos ressources.' },
  forest: { name: 'Forêt enchantée', title: 'Sous les aurores', description: 'Une forêt enneigée sous le ciel nocturne.' },
  tree: { name: 'Sapin de Noël', title: 'Au pied du sapin', description: 'Lumières et décorations dans une ambiance chaleureuse.' },
  night: { name: 'Nuit d’hiver', title: 'Sous la lune', description: 'Montagnes enneigées et nuages sous les aurores.' },
  cabin: { name: 'Chalet d’hiver', title: 'Au cœur du chalet', description: 'Un feu chaleureux face à la forêt enneigée.' },
  photo: { name: 'Décors d’hiver', title: 'Décors d’hiver', description: 'Des compositions en volume inspirées de vos références.' }
};
// Fonds personnalisés : libellés propres à chaque langue (repli sur le français), recalculés
// à chaque changement de langue (ils ne passent pas par les dictionnaires).
function localizeCustomScenes(language) {
  for (const data of customScenes()) {
    const name = sceneLabel(data, language);
    const description = data.description?.[language] || data.description?.fr || (isShippedScene(data.id) ? '' : 'Fond personnalisé');
    scenes[data.id] = { name, title: name, description };
    document.querySelectorAll(`[data-custom-name="${data.id}"]`).forEach(element => { element.textContent = name; });
    document.querySelectorAll(`[data-custom-description="${data.id}"]`).forEach(element => { element.textContent = t(description); });
  }
}
localizeCustomScenes(sceneLanguage);

// Textes fixes renvoyés par le processus natif (français) : traduits comme ceux de l'interface.
function nativeText(text) {
  const x11 = /^Fond animé X11 sous les icônes \((.*)\)\.$/.exec(String(text ?? ''));
  if (x11) return t('Fond animé X11 sous les icônes ({desktop}).', { desktop: x11[1] === 'bureau inconnu' ? t('bureau inconnu') : x11[1] });
  return t(String(text ?? ''));
}
function showError(message, code) {
  if (code) diagnostics.record(code);
  $('error').textContent = t(message); $('error').hidden = false;
  clearTimeout(showError.timer);
  // Un moteur 3D absent ne revient pas seul : le message reste, sinon l'aperçu noir n'est plus expliqué.
  if (code !== 'render-start-failed') showError.timer = setTimeout(() => { $('error').hidden = true; }, 12000);
}
function updateTheme() {
  document.documentElement.dataset.theme = settings.theme === 'system' ? (media.matches ? 'snowlight' : 'midnight') : settings.theme;
  document.documentElement.dataset.uiMode = settings.uiMode;
  document.querySelectorAll('[data-ui-mode-choice]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.uiModeChoice === settings.uiMode)));
  document.querySelectorAll('[data-theme-choice]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.themeChoice === settings.theme)));
}
// Réglages fins du décor (settings.decorOverrides) : un bloc repliable par modèle visible dans la scène.
// Reconstruit seulement quand la liste des modèles change ; sinon les valeurs sont resynchronisées,
// pour qu'un curseur en cours de glissement garde le focus.
const fineTuneHost = $('fine-tune');
let fineTuneSignature = null;
let fineTuneControls = [];

function setDecorOverride(family, key, value) {
  const overrides = { ...settings.decorOverrides }, params = { ...overrides[family] };
  if (value === undefined) delete params[key]; else params[key] = value;
  if (Object.keys(params).length) overrides[family] = params; else delete overrides[family];
  settings = { ...settings, decorOverrides: overrides }; update();
}

function resetDecorFamily(family) {
  const overrides = { ...settings.decorOverrides };
  delete overrides[family];
  settings = { ...settings, decorOverrides: overrides }; update();
}

// Valeur affichée : celle du modèle choisi, réglée par l'éventuelle surcharge.
const effectiveDecorParams = family => ({ ...resolveComponent(family, settings[family]).params, ...settings.decorOverrides?.[family] });

function fineTuneControl(family, key, rule) {
  const current = () => effectiveDecorParams(family)[key];
  const entry = {};
  if (rule.type === 'bool') {
    const row = document.createElement('label');
    row.className = 'setting-row';
    const text = document.createElement('span');
    const strong = document.createElement('strong'); strong.textContent = t(rule.label);
    const small = document.createElement('small'); small.textContent = t(rule.help);
    text.append(strong, small);
    const input = document.createElement('input');
    input.type = 'checkbox'; input.setAttribute('role', 'switch');
    input.addEventListener('change', () => setDecorOverride(family, key, input.checked));
    row.append(text, input);
    entry.input = input; entry.sync = () => { input.checked = current(); };
    entry.element = row;
    return entry;
  }
  const field = document.createElement('div');
  field.className = 'field fine-tune-row';
  const head = document.createElement('div');
  head.className = 'fine-tune-head';
  const label = document.createElement('span');
  label.className = 'fine-tune-name';
  label.textContent = t(rule.label);
  head.append(label);
  field.append(head);
  const hint = document.createElement('span');
  hint.className = 'hint';
  hint.textContent = t(rule.help);
  if (rule.type === 'enum') {
    const select = document.createElement('select');
    for (const [value, text] of Object.entries(rule.values)) {
      const option = document.createElement('option');
      option.value = value; option.textContent = t(text);
      select.append(option);
    }
    select.addEventListener('change', () => setDecorOverride(family, key, select.value));
    field.append(select);
    entry.input = select; entry.sync = () => { select.value = current(); };
  } else if (rule.type === 'color') {
    const input = document.createElement('input');
    input.type = 'color';
    const reset = document.createElement('button');
    reset.type = 'button'; reset.className = 'button secondary fine-tune-reset';
    reset.textContent = t('Valeur d’origine');
    input.addEventListener('input', () => setDecorOverride(family, key, input.value.toLowerCase()));
    reset.addEventListener('click', () => setDecorOverride(family, key, undefined));
    head.append(input, reset);
    entry.input = input; entry.reset = reset;
    // Le bouton « Valeur d'origine » suit l'état réel même quand le sélecteur garde le focus (sinon il restait grisé).
    entry.syncReset = () => { reset.disabled = !(key in (settings.decorOverrides?.[family] ?? {})); };
    entry.sync = () => { input.value = current(); entry.syncReset(); };
  } else if (rule.integer) {
    const input = document.createElement('input');
    input.type = 'number'; input.min = rule.min; input.max = rule.max; input.step = 1;
    input.addEventListener('change', () => { if (input.value !== '') setDecorOverride(family, key, Math.round(Number(input.value))); });
    head.append(input);
    entry.input = input; entry.sync = () => { input.value = current(); };
  } else {
    const output = document.createElement('output');
    const input = document.createElement('input');
    input.type = 'range'; input.min = rule.min; input.max = rule.max; input.step = rule.step ?? 0.05;
    input.addEventListener('input', () => setDecorOverride(family, key, Number(input.value)));
    head.append(output);
    field.append(input);
    entry.input = input; entry.output = output;
    entry.sync = () => { input.value = current(); output.textContent = number(current(), { maximumFractionDigits: 2 }); };
  }
  field.append(hint);
  entry.element = field;
  return entry;
}

function renderFineTune(visible) {
  const signature = visible.map(([family]) => `${family}:${settings[family]}`).join('|');
  if (signature !== fineTuneSignature) {
    fineTuneSignature = signature;
    fineTuneControls = [];
    const blocks = visible.map(([family, spec]) => {
      const details = document.createElement('details');
      details.className = 'fine-tune';
      details.setAttribute('data-advanced', '');
      const summary = document.createElement('summary');
      summary.textContent = `${t('Réglages fins')} : ${t(spec.label)}`;
      const body = document.createElement('div');
      body.className = 'fine-tune-body';
      const reset = document.createElement('button');
      reset.type = 'button'; reset.className = 'button secondary fine-tune-all';
      reset.textContent = t('Tout réinitialiser');
      reset.addEventListener('click', () => resetDecorFamily(family));
      const controls = Object.entries(COMPONENT_FAMILIES[family].params).map(([key, rule]) => fineTuneControl(family, key, rule));
      fineTuneControls.push({ family, reset, controls });
      body.append(...controls.map(entry => entry.element), reset);
      details.append(summary, body);
      return details;
    });
    fineTuneHost.replaceChildren(...blocks);
  }
  for (const { family, reset, controls } of fineTuneControls) {
    const overridden = Object.keys(settings.decorOverrides?.[family] ?? {}).length > 0;
    reset.disabled = !overridden;
    for (const entry of controls) {
      if (document.activeElement !== entry.input) entry.sync(); else entry.syncReset?.();
    }
  }
}

// Réglages envoyés au rendu : ceux de l'utilisateur, ajustés à l'heure réelle si l'option est active.
let committed = null, features = null, lightStudio = null, decorPage = null, moments = null, shownSettings = null, muted = false, registeredShortcuts = '';
const shown = () => applyDayCycle(settings);
function applyToEngine() {
  if (videoMode) void videoMode.show(shown());
  if (!engine) return;
  const next = shown(), apply = () => engine.apply(next);
  if (settings.sceneFade && sceneChanged(shownSettings, next)) fadeApply(engine, $('scene'), apply); else apply();
  shownSettings = next;
}
const volumes = () => ({ master: muted ? 0 : settings.audioMaster, fire: settings.audioFire, wind: settings.audioWind, forest: settings.audioForest, water: settings.audioWater,
  clock: settings.audioClock, music: settings.audioMusic });
let audioSignature = '';
function syncAudio() {
  if (!audio) return;
  audio.setVolumes(volumes());
  // Changement d'origine ou de morceau : les pistes en cours sont relancées.
  const signature = `${settings.soundSource}|${settings.musicTrack}`;
  if (signature === audioSignature) return;
  audioSignature = signature;
  audio.recordings = recordingsFor(settings);
  for (const name of [...audio.channels.keys()]) void audio.setChannel(name, false).then(() => audio.setChannel(name, true))
    .catch(() => { $(`audio-${name}-enabled`).checked = false; });
}
function syncExtras(previous) {
  if (previous && previous.pinPreview !== settings.pinPreview) showPage(currentSection);
  features?.sync(settings);
  lightStudio?.sync();
  decorPage?.sync();
  moments?.refresh();
  $('skyMood').disabled = settings.dayCycle;
  $('momentFrequency').disabled = !(settings.momentSleigh || settings.momentDeer || settings.momentStar);
  const mac = /Mac/.test(navigator.platform);
  for (const key of Object.values(ACTIONS)) $(key).value = shortcutLabel(settings[key], mac);
  if (!native) return;
  const wanted = settings.globalShortcuts ? Object.fromEntries(Object.entries(ACTIONS).map(([action, key]) => [action, settings[key]])) : {};
  const signature = JSON.stringify(wanted);
  if (signature === registeredShortcuts) return;
  registeredShortcuts = signature;
  invoke('set_global_shortcuts', { shortcuts: wanted }).then(() => { $('shortcut-status').textContent = ''; })
    .catch(error => { $('shortcut-status').textContent = t('Raccourci global refusé : {error}', { error: String(error) }); });
}
// Pause, scène suivante, son coupé : raccourcis clavier et module natif.
function runAction(action) {
  if (action === 'pause') $(desktopActive ? 'wallpaper-pause' : 'pause').click();
  else if (action === 'next') {
    const next = nextScene(settings, SCENES);
    if (next.scene === 'photo') {
      settings = { ...settings, photoIndex: next.photoIndex, skyMood: referenceScenes[next.photoIndex].mood };
      if (settings.scene === 'photo') update(); else selectScene('photo');
    } else selectScene(next.scene);
  } else if (action === 'mute') { muted = !muted; audio?.setVolumes(volumes()); $('audio-status').textContent = t(muted ? 'Son coupé.' : 'Son rétabli.'); }
}

function update(save = true) {
  let success = true;
  const previous = committed;
  settings = validateSettings(settings);
  if (save && previous) features?.record(previous, settings);
  committed = settings;
  if (save) noteUsage();
  renderRecommendations();
  updateLanguage();
  const activeScene = sceneKind(settings);
  const recipe = referenceFor(settings);
  for (const key of ['profile', 'fps', 'scale', 'particles', 'theme', 'fireQuality', 'treeQuality', 'photoIndex', 'fireStrength', 'smokeStrength', 'wind', 'snowSpeed', 'cameraAngle', 'cabinLight', 'fogDensity', 'audioMaster', 'audioFire', 'audioWind', 'audioForest', 'audioWater', ...newRanges, ...newSelects]) $(key).value = settings[key];
  $('quick-scene').value = settings.scene === 'photo' ? `photo:${settings.photoIndex}` : settings.scene;
  $('quick-look').value = settings.look;
  $('quick-profile').value = settings.profile;
  for (const key of newRanges) $(`${key}-value`).textContent = formats[key](settings[key]);
  for (const key of [...desktopRanges, ...desktopSelects]) $(key).value = settings[key];
  for (const key of desktopRanges) $(`${key}-value`).textContent = desktopFormats[key](settings[key]);
  for (const key of desktopChecks) $(key).checked = settings[key];
  $('autoUpdate').checked = settings.autoUpdate;
  $('updateFrequency').value = settings.updateFrequency;
  $('updateAutoInstall').checked = settings.updateAutoInstall;
  $('updateChannel').value = settings.updateChannel;
  $('gpuTempLimit').disabled = $('cpuTempLimit').disabled = !settings.pauseOnHeat;
  $('cpuLoadLimit').disabled = !settings.pauseOnLoad;
  $('bloomStrength').disabled = !settings.bloom;
  $('dofAperture').disabled = !settings.dof;
  $('aoStrength').disabled = !settings.ao;
  $('shadowSoftness').disabled = !settings.shadows;
  for (const key of ['floorReflection', 'airDust', 'volumetric']) $(key).disabled = liteRendering(settings);
  for (const key of ['snow', 'fire', 'smoke', 'embers', 'candles', 'lights', 'aurora', 'stars', 'clouds', 'fog', 'landscapeTrees', 'treeMotion', 'treeOrnaments', 'treeSnow', 'treeGifts', 'shadows', 'automatic', 'bloom', 'ao', 'dof', 'candleBurn', 'windowsOpen', 'lamps', 'wildlife', ...adaptKeys]) $(key).checked = settings[key];
  $('priority').value = settings.priority;
  $('priority-detail').textContent = t(priorityChoices.find(([value]) => value === settings.priority)[2]);
  $('adaptMinScale').value = settings.adaptMinScale;
  $('adaptMinScale-value').textContent = percent(settings.adaptMinScale);
  $('adaptMinScale').disabled = !settings.adaptScale;
  $('fps-value').textContent = fpsLabel(settings.fps);
  $('scale-value').textContent = percent(settings.scale);
  $('particles-value').textContent = settings.particles;
  $('fireStrength-value').textContent = percent(settings.fireStrength);
  $('smokeStrength-value').textContent = percent(settings.smokeStrength);
  $('snowSpeed-value').textContent = percent(settings.snowSpeed);
  $('wind-value').textContent = percent(settings.wind);
  $('cameraAngle-value').textContent = `${settings.cameraAngle}°`;
  $('cabinLight-value').textContent = percent(settings.cabinLight);
  $('fogDensity-value').textContent = percent(settings.fogDensity / .08);
  $('fogDensity').disabled = !settings.fog;
  $('automatic-description').textContent = t(activeScene === 'tree'
    ? 'Réduit puis rétablit progressivement la résolution selon la cadence.'
    : 'Réduit la résolution puis les flocons si la cadence reste faible, et les rétablit progressivement.');
  for (const key of ['audioMaster', 'audioFire', 'audioWind', 'audioForest', 'audioWater', 'audioClock', 'audioMusic']) $(`${key}-value`).textContent = percent(settings[key]);
  $('summary-profile').textContent = t(labels[settings.profile]);
  $('summary-scene').textContent = recipe ? `${t(scenes.photo.name)} · ${t(recipe.name)}` : t(scenes[settings.scene].name);
  const emptyRoom = settings.scene === 'tree' && settings.treeModel === 'none';
  $('scene-title').textContent = t(recipe?.name ?? (emptyRoom ? 'Le salon d’hiver' : scenes[settings.scene].title));
  $('scene-description').textContent = t(recipe ? 'Décor 3D animé, inspiré de la photographie de référence.' : emptyRoom ? 'Une pièce calme, sans sapin d’intérieur.' : scenes[settings.scene].description);
  $('scene').setAttribute('aria-label', `${t('Aperçu 3D')}${colon()}${t(scenes[settings.scene].name)}`);
  document.querySelectorAll('[data-scene]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.scene === settings.scene)));
  document.querySelectorAll('[data-favorite]').forEach(button => {
    const scene = button.dataset.favorite;
    const favorite = settings.favorites.includes(scene);
    button.setAttribute('aria-pressed', String(favorite));
    button.setAttribute('aria-label', `${t(favorite ? 'Retirer des favoris' : 'Ajouter aux favoris')}${colon()}${t(scenes[scene].name)}`);
    button.innerHTML = `${icon(favorite ? 'starfilled' : 'star')} ${escapeHtml(t(favorite ? 'Favori' : 'Ajouter aux favoris'))}`;
  });
  document.querySelectorAll('[data-scene-card]').forEach(card => { card.hidden = favoritesOnly && !settings.favorites.includes(card.dataset.sceneCard); });
  $('filter-favorites').setAttribute('aria-pressed', String(favoritesOnly));
  $('filter-favorites').textContent = t(favoritesOnly ? 'Afficher toutes les scènes' : 'Afficher les favoris');
  $('favorites-empty').hidden = !favoritesOnly || settings.favorites.length > 0;
  if (document.activeElement !== $('giftName')) $('giftName').value = settings.giftName;
  if (document.activeElement !== $('lightCustomColors')) $('lightCustomColors').value = settings.lightCustomColors;
  $('framePhoto-remove').hidden = !settings.framePhoto;
  $('framePhoto-crop').hidden = !settings.framePhoto;
  $('rotation').value = settings.rotation;
  for (const key of ['dayCycle', 'sceneFade', 'momentSleigh', 'momentDeer', 'momentStar', 'globalShortcuts']) $(key).checked = settings[key];
  for (const key of ['momentFrequency', 'soundSource', 'musicTrack', 'audioClock', 'audioMusic']) $(key).value = settings[key];
  $('rotation-hint').hidden = settings.rotation === 'off' || rotationPick(settings.favorites, settings.rotation) !== null;
  const sceneHasHearth = recipe?.hearth !== false;
  document.querySelectorAll('[data-fire-only]').forEach(element => { element.hidden = !sceneHasHearth || (activeScene !== 'fireplace' && activeScene !== 'cabin'); });
  // Fenêtres à choisir : seulement là où le décor en dessine (cheminée, sapin, chalet).
  document.querySelectorAll('[data-window-only] select').forEach(element => { element.closest('label').hidden = !['fireplace', 'tree', 'cabin'].includes(sceneKind(settings)); });
  document.querySelectorAll('[data-forest-only]').forEach(element => { element.hidden = activeScene !== 'forest' && activeScene !== 'night'; });
  document.querySelectorAll('[data-night-only]').forEach(element => { element.hidden = activeScene !== 'night'; });
  const interior = ['fireplace', 'tree', 'cabin'].includes(activeScene);
  const hasTree = interior && settings.treeModel !== 'none';
  const hearthAbsent = !sceneHasHearth || settings.hearthModel === 'none';
  document.querySelectorAll('[data-hearth]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.hearth === settings.hearthModel)));
  for (const [key, spec] of Object.entries(decorModels)) {
    const hearthSpecific = ['hearthModel', 'candleModel', 'logModel', 'garlandModel', 'flameModel'].includes(key);
    $(key).closest('label').hidden = !spec.scenes.includes(activeScene) || (hearthSpecific && !sceneHasHearth);
  }
  renderFineTune(Object.entries(COMPONENT_FAMILIES).filter(([family, spec]) => !$(family).closest('label').hidden && settings[family] !== 'none' && Object.keys(spec.params).length));
for (const key of ['fire', 'fireStrength', 'fireColor', 'smoke', 'smokeStrength', 'embers', 'candles', 'fireQuality', 'logModel', 'garlandModel']) $(key).disabled = hearthAbsent || (key === 'smokeStrength' && !settings.smoke);
  $('candleModel').disabled = hearthAbsent || !settings.candles;
  $('candleBurn').disabled = hearthAbsent || !settings.candles;
  $('flameModel').disabled = hearthAbsent || !settings.fire;
  $('flakeModel').disabled = !settings.snow;
  $('cloudModel').disabled = !settings.clouds;
  $('auroraModel').disabled = !settings.aurora;
  $('giftModel').disabled = !settings.treeGifts;
  $('cabinLight').disabled = settings.lampModel === 'none';
  document.querySelectorAll('[data-interior-scenes]').forEach(element => { element.hidden = !interior; });
  document.querySelectorAll('[data-interior-tree]').forEach(element => { element.hidden = !hasTree; });
  document.querySelectorAll('[data-model]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.model === settings.treeModel)));
  $('treeMotion').disabled = !settings.landscapeTrees;
  $('treeQuality').disabled = !hasTree && !settings.landscapeTrees;
  $('ornamentPalette').disabled = !settings.treeOrnaments;
  document.querySelectorAll('[data-sky-scenes]').forEach(element => { element.hidden = !['forest', 'night', 'cabin'].includes(activeScene); });
  document.querySelectorAll('[data-cabin-only]').forEach(element => { element.hidden = activeScene !== 'cabin'; });
  document.querySelectorAll('[data-room-light]').forEach(element => { element.hidden = activeScene !== 'fireplace' && activeScene !== 'tree'; });
  document.querySelectorAll('[data-photo-only]').forEach(element => { element.hidden = settings.scene !== 'photo'; });
  document.querySelectorAll('[data-camera-scenes]').forEach(element => { element.hidden = false; });
  document.querySelectorAll('[data-light-scenes]').forEach(element => { element.hidden = (!interior && !recipe) || (activeScene === 'tree' && !hasTree); });
  document.querySelectorAll('[data-falling-snow-scenes]').forEach(element => { element.hidden = activeScene === 'tree'; });
  const garlands = hasGarlands(customizedData(sceneData(overlayKey(settings)) ?? null, settings));
  document.querySelectorAll('[data-garlands]').forEach(element => { element.hidden = !garlands; });
  $('lightCustomColors').closest('label').hidden = !(garlands && settings.garlandColors === 'custom') && (settings.lightColor !== 'custom' || $('lightColor').closest('label').hidden);
  $('previous-scene').disabled = previousScene === null;
  $('summary-render').textContent = `${fpsLabel(settings.fps)} max · ${percent(settings.scale)}`;
  updateTheme();
  weatherPanel?.refresh();
  paintRanges();
  try { applyToEngine(); lastGoodSettings = settings; }
  catch (error) {
    console.error('Mise à jour du rendu en échec :', error);
    if (!recoverPreview()) {
      showError('La scène ne peut pas être chargée. Vos réglages sont conservés ; rechargez la page pour réessayer.', 'render-update-failed');
      success = false;
    }
  }
  syncAudio();
  syncExtras(previous);
  if (save && !saveSettings(storage, settings)) {
    showError('Impossible de conserver les réglages sur cet appareil.', 'storage-failed');
    success = false;
  }
  if (native) {
    const revision = ++syncRevision, snapshot = embedScreens(settings, screenProfiles.screens());
    syncSession.then(generation => invoke('sync_wallpaper_settings', { generation, revision, settings: snapshot }))
      .catch(() => showError('La synchronisation du bureau a échoué.', 'render-update-failed'));
  }
  updateWallpaperControls();
  updateHostView();
  return success;
}
/** Remplissage doré de la piste des curseurs (Slider du design système). */
function paintRanges(root = document) {
  for (const input of root.querySelectorAll('input[type=range]')) {
    const min = Number(input.min || 0), max = Number(input.max || 100);
    input.style.setProperty('--p', `${((Number(input.value) - min) / (max - min || 1)) * 100}%`);
  }
}
document.addEventListener('input', event => { if (event.target.matches?.('input[type=range]')) paintRanges(event.target.parentElement); });
let renderedLanguage = null;
function updateLanguage() {
  const wanted = resolveLanguage(settings.language);
  if (!isLoaded(wanted) && wanted !== 'fr') { ensureLanguage(wanted).then(() => update(false)); return; }
  const next = setLanguage(wanted);
  if (next === renderedLanguage) return;
  renderedLanguage = next;
  translateTree(document.body);
  renderPresets();
  // translateTree ne traduit pas l'attribut label des groupes d'options.
  document.querySelectorAll('optgroup[label]').forEach(group => {
    group.dataset.i18nLabel ??= group.label;
    group.label = t(group.dataset.i18nLabel);
  });
  localizeCustomScenes(next);
  $('about-version').textContent = t('Version {version}', { version: desktopState?.version ?? appVersion });
  // Textes posés par le code (textContent) : translateTree ne connaît plus leur source.
  if (!$('pause').disabled) $('pause').textContent = t(paused ? 'Reprendre l’aperçu' : 'Mettre l’aperçu en pause');
  if (desktopState) {
    $('platform-note').textContent = nativeText(desktopState.reason);
    if (desktopState.platform === 'windows') {
      $('still-wallpaper-title').textContent = 'Image fixe du bureau';
      $('still-wallpaper-description').hidden = true;
      $('still-wallpaper-windows').hidden = false;
    }
    $('desktop-intro').textContent = t('Animez le bureau sur un ou plusieurs écrans, réglez les pauses automatiques et l’écran de veille.');
  }
  $('tree-compare').textContent = t('Comparer les {n} silhouettes', { n: interiorModels.length });
  updateSection();
  if (native) invoke('set_tray_state', { paused: settings.wallpaperPaused, labels: {
    show: t('Afficher Winterlight'), hide: t('Masquer la fenêtre'), wallpaper: t('Fond animé sur le bureau'),
    pause: t('Mettre le bureau en pause'), autostart: t('Lancer à l’ouverture de session'), quit: t('Quitter Winterlight')
  } }).catch(() => {});
}
// Navigation : le lien actif et le fil d'Ariane suivent la section visible.
const sectionNames = { accueil: 'VUE D’ENSEMBLE', scenes: 'SCÈNES', bibliotheque: 'BIBLIOTHÈQUE', creer: 'CRÉER', bureau: 'BUREAU ET ÉCRANS', personnalisation: 'PERSONNALISATION', decor: 'DÉCOR', eclairage: 'ÉCLAIRAGE', meteo: 'MÉTÉO', performances: 'PERFORMANCES', rendu: 'RENDU PHOTORÉALISTE', audio: 'AUDIO', apparence: 'APPARENCE', backup: 'SAUVEGARDE', diagnostics: 'ASSISTANCE', apropos: 'À PROPOS' };
let currentSection = 'accueil';
function updateSection() {
  $('topbar-section').textContent = t(sectionNames[currentSection] || sectionNames.accueil);
  document.querySelectorAll('nav a').forEach(link => {
    const active = link.getAttribute('href') === `#${currentSection}`;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'location'); else link.removeAttribute('aria-current');
  });
}
// Une page par entrée du menu : seules les sections de la page choisie sont affichées. Les liens
// internes (#performances, #bibliotheque…) et le fil d'Ariane suivent la page.
const pages = { accueil: ['accueil'], scenes: ['scenes'], bibliotheque: ['bibliotheque'], creer: ['accueil', 'creer'], bureau: ['machine', 'bureau'],
  personnalisation: ['personnalisation'], decor: ['decor'], eclairage: ['eclairage'], meteo: ['meteo'], rendu: ['rendu'], performances: ['performances'], audio: ['audio'],
  apparence: ['apparence', 'backup'], apropos: ['apropos'] };
// Pages d'une version à venir (src/release-gate.js) : ni lien, ni section, ni adresse.
for (const id of ['decor', 'eclairage']) {
  if (featureReleased(id)) continue;
  delete pages[id];
  document.getElementById(id).hidden = true;
  document.querySelector(`.sidebar nav a[href="#${id}"]`)?.remove();
}
let pageCustomize = null; // Personnalisation locale des pages (src/page-customize.js).
const pageOf = id => {
  const owner = section => Object.keys(pages).find(page => pages[page].includes(section)) ?? null;
  return owner(id) ?? owner(document.getElementById(id)?.closest('main section[id]')?.id);
};
function showPage(page, { focus = false } = {}) {
  if (!pages[page]) page = 'accueil';
  // La page Performances détaillée est masquée en mode simple : retour à l’accueil.
  if (page === 'performances' && settings.uiMode === 'simple') page = 'accueil';
  const pinned = settings.pinPreview && PINNED_PAGES.includes(page);
  const visible = pinned ? ['accueil', ...pages[page]] : pages[page];
  document.documentElement.toggleAttribute('data-pinned', pinned);
  for (const id of Object.values(pages).flat()) { const section = document.getElementById(id); if (section) section.hidden = !visible.includes(id); }
  // Conteneurs de mise en page (grilles) : masqués quand aucune de leurs sections n'est affichée.
  document.querySelectorAll('main .content > :not(section):not(footer)').forEach(box => {
    const inner = [...box.querySelectorAll(':scope > section[id]')];
    if (inner.length) box.hidden = inner.every(section => section.hidden);
  });
  document.documentElement.dataset.section = page;
  if (currentSection !== page) { currentSection = page; scrollTo({ top: 0, behavior: 'instant' }); }
  updateSection();
  pageCustomize?.onPage(page);
  syncPreviewRunning();
  if (focus) document.querySelector('main h1, main h2:not([hidden])')?.focus?.();
}
function followHash() {
  const id = decodeURIComponent(location.hash.slice(1));
  const page = id ? pageOf(id) : 'accueil';
  showPage(page || 'accueil');
  // Lien vers un élément précis d'une page (par exemple un réglage) : il est amené à l'écran.
  if (id && !pages[id]) document.getElementById(id)?.scrollIntoView({ block: 'center' });
}
addEventListener('hashchange', followHash);
followHash();
pageCustomize = initPageCustomize({ pages, storage });
pageCustomize.onPage(currentSection);
// L'interface est peinte avant la construction de la scène 3D (synchrone, plusieurs secondes sur
// téléphone) : sans cette pause, le premier affichage attend la fin de la construction.
// Le moteur 3D (three.js et les scènes, l'essentiel du code) est construit après l'interface : les écouteurs
// sont posés et html[data-app-ready] est levé sans attendre ni son chargement, ni les textures, ni la
// construction de la scène ; data-engine-ready indique que l'aperçu a démarré (ou échoué).
// Lecteur vidéo sans moteur 3D (src/video-mode.js) : « Passer en 3D » le remplace par l'aperçu calculé.
async function enterVideoMode() {
  const downloads = await createLoopDownloads(loop => {
    const value = sceneValue(loop), select = $('quick-scene');
    if (select.value !== value) { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); }
  }).catch(() => null);
  videoMode = createVideoMode($('preview'), {
    onDownloads: downloads ? () => downloads.open() : null,
    onFull: () => { videoMode.dispose(); videoMode = null; startup.remember('light'); void startEngine('light'); }
  });
  await videoMode.show(settings);
  if (paused) videoMode.setPaused(true);
}
async function startEngine(choice) {
  // 3D allégée : profil télé et temps réel (une boucle vidéo ajoutée à la scène doublerait la mémoire).
  if (choice === 'light') { settings = validateSettings({ ...settings, profile: 'tv', ...profiles.tv, renderMode: 'realtime' }); saveSettings(storage, settings); }
  // Message visible pendant la construction et la compilation de la scène (plusieurs secondes sur les grandes).
  const waiting = Object.assign(document.createElement('p'), { className: 'preview-loading', role: 'status', textContent: t('Préparation de la scène…') });
  $('preview').append(waiting);
  const reveal = () => { if (engine?.warming) setTimeout(reveal, 250); else waiting.remove(); };
  try {
    // Au plus 4 s d'attente : un worker lent ne retarde jamais la scène, qui génère alors elle-même ce qui manque.
    await Promise.all([
      new Promise(resolve => { requestAnimationFrame(() => setTimeout(resolve, 0)); setTimeout(resolve, 150); }),
      Promise.race([startupTextures, new Promise(resolve => setTimeout(resolve, 4000))])
    ]);
    ({ Engine: EngineClass } = await engineModule);
    startup.begin();
    engine = new EngineClass($('scene'), shown(), message => handleContextLost(message), reportEngineStats);
    // Réussi seulement quand la scène est compilée et a tenu quelques secondes.
    const confirm = () => { if (!engine) return; if (engine.warming) setTimeout(confirm, 1000); else setTimeout(() => startup.succeed(), 5000); };
    confirm();
    reveal();
    if (reducedMotion.matches) { paused = true; engine.setRunning(false); $('pause').textContent = t('Reprendre l’aperçu'); }
    else if (paused) engine.setRunning(false);
    else syncPreviewRunning();
  } catch {
    startup.succeed(); // erreur signalée, pas un plantage
    waiting.remove();
    showError('Le rendu 3D ne peut pas démarrer. Vérifiez la disponibilité de WebGL puis rechargez la page.', 'render-start-failed');
    $('pause').disabled = true;
  }
  update(false);
}
(async () => {
  let choice = startup.choice;
  if (startup.ask) {
    choice = await askStartup($('preview'), { crashed: startup.crashed, videos: await hasVideoLoops().catch(() => false) });
    startup.remember(choice);
  }
  if (choice === 'video') await enterVideoMode();
  else await startEngine(choice);
  document.documentElement.dataset.engineReady = 'true';
  bootReady();
})();
function reportEngineStats(stats) {
  const cadence = stats.fps === null ? t('Cadence non mesurée') : t('Dernière cadence observée : {fps}', { fps: fpsLabel(Math.round(stats.fps)) });
  $('stats').textContent = `${cadence} · ${t('résolution effective')}${colon()}${percent(stats.scale)} · ${t('flocons')}${colon()}${stats.particles}.`;
  updatePerfAdvice(stats);
  $('preview-fps').hidden = stats.fps === null;
  if (stats.fps !== null) $('preview-fps').textContent = fpsLabel(Math.round(stats.fps));
  const kib = bytes => `${number(bytes / 1024, { maximumFractionDigits: 1 })} ${unit('Kio')}`;
  $('photo-status').textContent = photoStatus(stats.photo);
  updateLoadCard(stats.photo);
  $('resource-stats').textContent = `${t('Neige')}${colon()}${kib(stats.snowBytes)} · ${t('Sapin')}${colon()}${kib(stats.treeBytes)} · ${t('Feu')}${colon()}${kib(stats.firePixelBytes)}${performance.memory ? ` · JavaScript${colon()}${Math.round(performance.memory.usedJSHeapSize / 1048576)} ${unit('Mio')}` : ''}.`;
}
weatherPanel = initWeatherPanel({ section: $('meteo'), getSettings: () => settings, getEngine: () => engine, canvas: () => $('scene'),
  patch: values => { settings = validateSettings({ ...settings, ...values }); update(); } });
lightStudio = initLightStudio({ section: $('eclairage'), preview: $('preview'), canvas: () => $('scene'), getSettings: () => settings, getEngine: () => engine,
  onPage: () => currentSection === 'eclairage', patch: values => { settings = { ...settings, ...values }; update(); } });
decorPage = initDecorPage({ section: $('decor'), preview: $('preview'), canvas: () => $('scene'), getSettings: () => settings, getEngine: () => engine,
  onPage: () => currentSection === 'decor', patch: values => { settings = { ...settings, ...values }; update(); } });
features = initFeaturesUi({ getSettings: () => settings, getEngine: () => engine, currentPage: () => currentSection,
  patch: values => { settings = { ...settings, ...values }; update(); } });
moments = createMoments($('preview'), { getSettings: () => settings, area: () => {
  const zone = skyArea(engine), canvas = $('scene');
  if (!zone || !canvas.clientWidth) return null;
  // Fractions du canevas ramenées à celles de la carte d'aperçu.
  const box = $('preview').getBoundingClientRect(), view = canvas.getBoundingClientRect();
  return { ...zone, x: (view.left - box.left + zone.x * view.width) / box.width, y: (view.top - box.top + zone.y * view.height) / box.height,
    width: zone.width * view.width / box.width, height: zone.height * view.height / box.height };
} });
$('moment-preview').addEventListener('click', () => {
  const kinds = [settings.momentSleigh && 'sleigh', settings.momentDeer && 'deer', settings.momentStar && 'star'].filter(Boolean);
  if (!(kinds.length ? kinds : ['star', 'sleigh', 'deer']).some(kind => moments.play(kind))) $('fullscreen-status').textContent = t('Aucun ciel visible dans cette scène.');
});
if (native) $('global-shortcuts-row').hidden = false;
// Suivi de l'heure : une vérification par minute suffit.
setInterval(() => { if (settings.dayCycle && engine && shown().skyMood !== shownSettings?.skyMood) applyToEngine(); }, 60_000);
showPage(currentSection);
update(false);
media.addEventListener('change', updateTheme);
// Aperçu hors écran (autre page du menu : la section Vue d'ensemble est masquée) : le moteur s'arrête au lieu de
// dessiner pour rien ; il repart dès que l'aperçu réapparaît. La page Performances garde l'aperçu actif :
// la cadence qu'elle affiche vient de ce rendu. Une pause demandée par l'utilisateur prime toujours.
let previewOnScreen = true;
function syncPreviewRunning() {
  if (!engine || paused) return;
  const wanted = previewOnScreen || currentSection === 'performances';
  if (engine.running !== wanted) engine.setRunning(wanted);
}
if (typeof IntersectionObserver === 'function') {
  new IntersectionObserver(entries => { previewOnScreen = entries[entries.length - 1].isIntersecting; syncPreviewRunning(); }).observe($('preview'));
}
reducedMotion.addEventListener('change', event => {
  if (event.matches && !paused) {
    previewPausedForWallpaper = false;
    paused = true; engine?.setRunning(false); $('pause').textContent = t('Reprendre l’aperçu');
  }
});
function selectProfile(event) {
  const profile = event.target.value;
  settings = { ...settings, profile, ...(profiles[profile] || {}) }; update();
}
$('profile').addEventListener('change', selectProfile);
$('quick-profile').addEventListener('change', selectProfile);
function selectScene(scene) {
  if (scene === settings.scene) return;
  previousScene = settings.scene;
  perfAdviceDismissed = false; lowSince = 0;
  settings = { ...settings, scene, ...(scene === 'photo' ? { skyMood: referenceScenes[settings.photoIndex].mood } : {}) };
  diagnostics.record('scene-changed');
  update();
}
document.querySelectorAll('[data-scene]').forEach(button => button.addEventListener('click', () => selectScene(button.dataset.scene)));
$('quick-scene').addEventListener('change', event => {
  const value = event.target.value;
  if (!value.startsWith('photo:')) { selectScene(value); return; }
  const photoIndex = Number(value.split(':')[1]);
  if (!Number.isInteger(photoIndex) || !referenceScenes[photoIndex]) return;
  settings = { ...settings, photoIndex, skyMood: referenceScenes[photoIndex].mood };
  if (settings.scene !== 'photo') selectScene('photo');
  else update();
});
document.querySelectorAll('[data-model]').forEach(button => button.addEventListener('click', () => {
  settings = { ...settings, treeModel: button.dataset.model }; update();
}));
document.querySelectorAll('[data-hearth]').forEach(button => button.addEventListener('click', () => {
  settings = { ...settings, hearthModel: button.dataset.hearth }; update();
}));
document.querySelectorAll('[data-favorite]').forEach(button => button.addEventListener('click', () => {
  const scene = button.dataset.favorite;
  const favorites = settings.favorites.includes(scene)
    ? settings.favorites.filter(value => value !== scene) : [...settings.favorites, scene];
  settings = { ...settings, favorites }; update();
  if (favoritesOnly && !favorites.includes(scene)) $('filter-favorites').focus();
  // La rotation tient compte tout de suite des favoris ajoutés ou retirés.
  if (settings.rotation !== 'off') { rotationPeriodKey = null; applyRotation(true); }
}));
$('filter-favorites').addEventListener('click', () => { favoritesOnly = !favoritesOnly; update(false); });
// Rotation : au changement de chaque période (heure ou jour local), le fond du moment est choisi
// parmi les favoris ; un choix manuel reste affiché jusqu'à la période suivante.
let rotationTimer = 0, rotationPeriodKey = null;
function applyRotation(force = false) {
  clearTimeout(rotationTimer);
  const pick = rotationPick(settings.favorites, settings.rotation);
  if (!pick) return;
  // Clé de la période : son instant de fin (arrondi à la minute).
  const key = `${settings.rotation}:${Math.round((Date.now() + nextRotation(settings.rotation)) / 60e3)}`;
  if (force || key !== rotationPeriodKey) {
    rotationPeriodKey = key;
    if (pick.scene === 'photo' && Number.isInteger(pick.photoIndex) && pick.photoIndex !== settings.photoIndex) {
      settings = { ...settings, photoIndex: pick.photoIndex, skyMood: referenceScenes[pick.photoIndex].mood };
      if (settings.scene === 'photo') update();
    }
    if (pick.scene !== settings.scene) selectScene(pick.scene);
  }
  rotationTimer = setTimeout(() => applyRotation(), Math.min(nextRotation(settings.rotation) + 1000, 3600e3));
}
$('rotation').addEventListener('change', event => {
  settings = { ...settings, rotation: event.target.value }; update();
  rotationPeriodKey = null; applyRotation(true);
});
applyRotation(true);
// Vignettes des cartes de scènes : affiches des boucles précalculées, chargées en différé.
// Fond sans boucle sur cet appareil : sa vignette livrée.
posterUrls().catch(() => ({})).then(posters => {
  document.querySelectorAll('[data-scene-card]').forEach(card => {
    const id = card.dataset.sceneCard;
    const url = posters[id] ?? sceneThumbs[id === 'photo' ? 'photo-0' : id];
    if (!url) return;
    const image = new Image();
    image.onload = () => { card.style.setProperty('--poster', `url("${url}")`); card.classList.add('has-poster'); };
    image.src = url;
  });
}).catch(() => {});
// Personnalisation : prénom (appliqué à la saisie) et photo réduite, conservée sur l'appareil.
$('giftName').addEventListener('input', event => { settings = { ...settings, giftName: event.target.value }; update(); });
$('lightCustomColors').addEventListener('input', event => { settings = { ...settings, lightCustomColors: event.target.value }; update(); });
$('framePhoto-pick').addEventListener('click', () => $('framePhoto-file').click());
$('framePhoto-file').addEventListener('change', async event => {
  const file = event.target.files?.[0]; event.target.value = '';
  if (!file) return;
  try {
    $('framePhoto-status').textContent = t('Préparation de la photo…');
    settings = { ...settings, framePhoto: await importPhoto(file) }; update();
    $('framePhoto-status').textContent = t('Photo placée dans le cadre.');
  } catch (error) { $('framePhoto-status').textContent = t(error.message); }
});
$('framePhoto-remove').addEventListener('click', () => {
  removePhoto(); settings = { ...settings, framePhoto: '' }; update();
  $('framePhoto-status').textContent = t('Photo retirée.');
});
// Bibliothèque partagée : après une installation, la scène installée est choisie et la page est
// rechargée (les créations sont enregistrées au démarrage, src/main.js).
mountLibraryPanel({ $, native, escapeHtml, onInstalled: id => {
  if (id) settings = { ...settings, scene: id };
  update();
  setTimeout(() => location.reload(), 600);
} });
// Page « Créer » : aperçu en direct (le décor est reconstruit sans relancer tout le rendu), enregistrement natif.
let creatorTimer = 0;
mountCreatorPanel({ $, native, escapeHtml,
  onPreview: id => {
    clearTimeout(creatorTimer);
    const label = sceneLabel(sceneData(id), sceneLanguage) || id;
    scenes[id] = { name: label, title: label, description: t('Fond personnalisé') };
    creatorTimer = setTimeout(() => {
      if (settings.scene !== id) { settings = { ...settings, scene: id }; update(); } else engine?.createOverlay(settings);
    }, 150);
  },
  onSaved: () => {} });
// « Éléments intégrés » de la bibliothèque : chaque famille du décor et ses modèles, appliqués en un clic.
function renderBuiltinLibrary() {
  const host = $('library-builtin');
  if (!host) return;
  const active = settings.scene === 'photo' ? 'photo' : settings.scene;
  host.replaceChildren(...Object.entries(decorModels).map(([family, spec]) => {
    const details = document.createElement('details');
    const inScene = spec.scenes.includes(active);
    details.className = 'builtin-family'; details.dataset.inScene = String(inScene);
    const choices = Object.entries(spec.choices);
    details.innerHTML = `<summary><strong>${escapeHtml(t(spec.label))}</strong><small>${choices.length} ${t('modèles')}</small></summary>
      <div class="builtin-choices">${choices.map(([id, name]) => `<button type="button" class="chip" data-builtin="${family}:${id}" aria-pressed="${settings[family] === id}">${escapeHtml(t(name))}</button>`).join('')}</div>`;
    return details;
  }));
}
$('library-builtin')?.addEventListener('click', event => {
  const button = event.target.closest('[data-builtin]');
  if (!button) return;
  const [family, id] = button.dataset.builtin.split(':');
  settings = { ...settings, [family]: id }; update();
  renderBuiltinLibrary();
});
renderBuiltinLibrary();
$('previous-scene').addEventListener('click', () => { if (previousScene) selectScene(previousScene); });
for (const key of ['dayCycle', 'sceneFade', 'momentSleigh', 'momentDeer', 'momentStar', 'globalShortcuts']) $(key).addEventListener('change', event => {
  settings = { ...settings, [key]: event.target.checked }; update();
});
for (const key of ['momentFrequency', 'soundSource', 'musicTrack']) $(key).addEventListener('change', event => {
  settings = { ...settings, [key]: event.target.value }; update();
});
for (const key of ['audioClock', 'audioMusic']) $(key).addEventListener('input', event => {
  settings = { ...settings, [key]: Number(event.target.value) }; update();
});
for (const key of Object.values(ACTIONS)) $(key).addEventListener('keydown', event => {
  if (event.key === 'Tab' || event.key === 'Escape') return;
  event.preventDefault(); event.stopPropagation();
  const value = accelerator(event, /Mac/.test(navigator.platform));
  if (!value) return;
  if (Object.values(ACTIONS).some(other => other !== key && settings[other] === value)) { $('shortcut-status').textContent = t('Cette combinaison est déjà utilisée.'); return; }
  $('shortcut-status').textContent = '';
  settings = { ...settings, [key]: value }; update();
});
document.addEventListener('keydown', event => {
  // Raccourcis globaux actifs : le module natif les reçoit déjà, même fenêtre au premier plan.
  if (event.repeat || (native && settings.globalShortcuts) || event.target.matches?.('[data-shortcut]')) return;
  const action = actionFor(event, settings, /Mac/.test(navigator.platform));
  if (action) { event.preventDefault(); runAction(action); }
});
for (const key of ['fps', 'scale', 'particles']) $(key).addEventListener('input', event => {
  settings = { ...settings, profile: 'custom', [key]: Number(event.target.value) }; update();
});
for (const key of ['fireStrength', 'smokeStrength', 'wind', 'snowSpeed', 'cameraAngle', 'cabinLight', 'fogDensity', 'audioMaster', 'audioFire', 'audioWind', 'audioForest', 'audioWater']) $(key).addEventListener('input', event => {
  settings = { ...settings, [key]: Number(event.target.value) }; update();
});
for (const key of ['snow', 'fire', 'smoke', 'embers', 'candles', 'lights', 'aurora', 'stars', 'clouds', 'fog', 'landscapeTrees', 'treeMotion', 'treeOrnaments', 'treeSnow', 'treeGifts', 'shadows', 'automatic', 'candleBurn', 'windowsOpen', 'lamps', 'wildlife', ...adaptKeys]) $(key).addEventListener('change', event => {
  settings = { ...settings, [key]: event.target.checked, ...(key === 'shadows' ? { profile: 'custom' } : {}) }; update();
});
$('adaptMinScale').addEventListener('input', event => { settings = { ...settings, adaptMinScale: Number(event.target.value) }; update(); });
// La priorité règle aussitôt batterie et chaleur ; « Mesurer et appliquer » ajoute qualité et cadence.
$('priority').addEventListener('change', event => {
  const { batteryMode, gpuTempLimit, cpuTempLimit, pauseOnLoad, cpuLoadLimit } = PRIORITIES[event.target.value];
  settings = { ...settings, priority: event.target.value, pauseOnHeat: true, batteryMode, gpuTempLimit, cpuTempLimit, pauseOnLoad, cpuLoadLimit };
  $('calibrate-result').textContent = '';
  update();
});
// Le moteur 3D arrive après l'interface : la première installation attend qu'il existe (20 s au plus).
const measureMachine = async () => {
  for (let i = 0; !engine && i < 100; i++) await new Promise(done => setTimeout(done, 200));
  return benchmarkEngine(engine);
};
$('calibrate').addEventListener('click', async () => {
  const button = $('calibrate'), result = $('calibrate-result');
  button.disabled = true; result.textContent = t('Analyse du matériel…');
  try {
    const [hardware, bench] = [await detectHardware(), await measureMachine().catch(() => null)];
    const plan = planMachine(hardware, bench, settings.priority);
    settings = { ...settings, ...plan.settings }; update();
    result.textContent = planSummary(plan);
  } finally { button.disabled = false; }
});
$('theme').addEventListener('change', event => { settings = { ...settings, theme: event.target.value }; update(); });
document.querySelectorAll('[data-theme-choice]').forEach(button => button.addEventListener('click', () => { settings = { ...settings, theme: button.dataset.themeChoice }; update(); }));
document.querySelectorAll('[data-ui-mode-choice]').forEach(button => button.addEventListener('click', () => { settings = { ...settings, uiMode: button.dataset.uiModeChoice }; update(); }));
for (const key of newRanges) $(key).addEventListener('input', event => {
  settings = { ...settings, [key]: Number(event.target.value), ...(lookKeys.includes(key) ? { look: 'custom' } : {}) }; update();
});
for (const key of newSelects.filter(key => key !== 'look')) $(key).addEventListener('change', event => {
  settings = { ...settings, [key]: event.target.value,
    ...(lookKeys.includes(key) ? { look: 'custom' } : {}), ...(renderProfileKeys.includes(key) ? { profile: 'custom' } : {}) };
  update();
});
for (const key of ['bloom', 'ao', 'dof']) $(key).addEventListener('change', event => {
  settings = { ...settings, [key]: event.target.checked, ...(renderProfileKeys.includes(key) ? { profile: 'custom' } : {}) }; update();
});
function selectLook(event) {
  const look = event.target.value;
  settings = { ...settings, look, ...(looks[look] || {}) }; update();
}
$('look').addEventListener('change', selectLook);
$('quick-look').addEventListener('change', selectLook);
$('reset-render').addEventListener('click', () => {
  settings = { ...settings, look: 'natural', ...EFFECT_DEFAULTS, ...looks.natural, dof: false, envIntensity: 1 }; update();
});
function downloadJson(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// Signaler un problème : le journal est enregistré sur l'ordinateur, puis la page de signalement
// GitHub s'ouvre, pré-remplie (version, système) ; la personne y joint le fichier si elle le souhaite.
$('report-problem').addEventListener('click', () => {
  downloadJson(diagnostics.export(), 'winterlight-journal.json');
  const title = t('Problème : ');
  const body = [`Winterlight ${appVersion} · ${navigator.userAgent}`, '', t('Ce que j’ai fait :'), '', t('Ce que j’ai vu :'), '', t('Ce que j’attendais :'), '',
    t('Journal : joignez le fichier winterlight-journal.json qui vient d’être enregistré.')].join('\n');
  const url = `https://github.com/MP329COde/winterlight-releases/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  (native ? invoke('open_report_page', { title, body }) : Promise.resolve(open(url, '_blank', 'noopener'))).catch(() => {});
  $('diagnostics-status').textContent = t('Journal enregistré. Joignez-le au signalement qui s’ouvre.');
});
$('export-diagnostics').addEventListener('click', () => {
  downloadJson(diagnostics.export(), 'winterlight-journal.json');
  $('diagnostics-status').textContent = t('Journal exporté.');
});
$('clear-diagnostics').addEventListener('click', () => {
  $('diagnostics-status').textContent = t(diagnostics.clear()
    ? 'Journal local effacé.' : 'Journal effacé en mémoire, mais le stockage local est indisponible.');
});
$('export-settings').addEventListener('click', () => {
  downloadJson(exportSettings(settings), 'winterlight-reglages.json');
  $('backup-status').textContent = t('Sauvegarde des réglages exportée.');
});
// Bouton du thème plutôt que le sélecteur natif, dont le libellé suit la langue du système.
$('import-settings-button').addEventListener('click', () => $('import-settings').click());
$('import-settings').addEventListener('change', async event => {
  const input = event.target;
  const file = input.files[0];
  if (!file) return;
  input.disabled = $('import-settings-button').disabled = true;
  try {
    if (file.size > 65536) throw new Error('Le fichier dépasse la limite de 64 Ko.');
    const restored = importSettings(await file.text());
    if (restored.scene !== settings.scene) previousScene = settings.scene;
    settings = restored;
    $('backup-status').textContent = t(update() ? 'Réglages restaurés.' : 'Réglages restaurés, mais leur application ou leur sauvegarde a échoué.');
  } catch (error) {
    diagnostics.record('backup-invalid');
    $('backup-status').textContent = error instanceof SyntaxError
      ? t('Fichier JSON invalide. Les réglages actuels sont inchangés.')
      : `${t(error.message)} ${t('Les réglages actuels sont inchangés.')}`;
  } finally { input.value = ''; input.disabled = $('import-settings-button').disabled = false; }
});
// Mes préréglages. Les noms passent par textContent : ce sont des données, jamais du HTML.
const presetStatus = text => { $('preset-status').textContent = text; };
function savePresetList() {
  if (!savePresets(presets, storage)) presetStatus(t('Préréglages non enregistrés : le stockage local est indisponible.'));
}
function renderPresets() {
  const list = document.getElementById('preset-list');
  if (!list) return;
  list.replaceChildren(...presets.map((preset, index) => {
    const item = document.createElement('li');
    const name = document.createElement('span');
    name.className = 'preset-name';
    name.textContent = preset.name;
    item.append(name);
    for (const [action, label] of [['apply', 'Appliquer'], ['export', 'Exporter'], ['delete', 'Supprimer']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button secondary';
      button.dataset.presetAction = action;
      button.dataset.presetIndex = String(index);
      button.textContent = t(label);
      item.append(button);
    }
    return item;
  }));
}
$('preset-save').addEventListener('click', () => {
  if (presets.length >= PRESET_LIMIT) { presetStatus(t('Limite de {count} préréglages atteinte : supprimez-en un pour en enregistrer un autre.', { count: PRESET_LIMIT })); return; }
  const preset = capturePreset($('preset-name').value, settings);
  presets = [...presets, preset];
  $('preset-name').value = '';
  savePresetList();
  renderPresets();
  presetStatus(t('Préréglage « {name} » enregistré.', { name: preset.name }));
});
$('preset-list').addEventListener('click', event => {
  const button = event.target.closest('[data-preset-action]');
  if (!button) return;
  const preset = presets[Number(button.dataset.presetIndex)];
  if (!preset) return;
  if (button.dataset.presetAction === 'apply') {
    settings = applyPreset(settings, preset);
    update();
    presetStatus(t('Préréglage « {name} » appliqué.', { name: preset.name }));
  } else if (button.dataset.presetAction === 'export') {
    const slug = preset.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'preset';
    downloadJson(exportPreset(preset), `winterlight-prereglage-${slug}.json`);
    presetStatus(t('Préréglage « {name} » exporté.', { name: preset.name }));
  } else {
    presets = presets.filter((_, index) => index !== Number(button.dataset.presetIndex));
    savePresetList();
    renderPresets();
    presetStatus(t('Préréglage « {name} » supprimé.', { name: preset.name }));
  }
});
$('preset-import-button').addEventListener('click', () => $('preset-import').click());
$('preset-import').addEventListener('change', async event => {
  const input = event.target;
  const file = input.files[0];
  if (!file) return;
  input.disabled = $('preset-import-button').disabled = true;
  try {
    if (file.size > 65536) throw new Error('Le fichier dépasse la limite de 64 Ko.');
    const imported = importPreset(await file.text());
    if (presets.length >= PRESET_LIMIT) throw new Error('Limite de {count} préréglages atteinte : supprimez-en un pour en enregistrer un autre.');
    presets = [...presets, imported];
    savePresetList();
    renderPresets();
    presetStatus(t('Préréglage « {name} » importé.', { name: imported.name }));
  } catch (error) {
    diagnostics.record('preset-invalid');
    presetStatus(error instanceof SyntaxError
      ? t('Fichier JSON invalide. Les réglages actuels sont inchangés.')
      : `${t(error.message, { count: PRESET_LIMIT })} ${t('Les réglages actuels sont inchangés.')}`);
  } finally { input.value = ''; input.disabled = $('preset-import-button').disabled = false; }
});
renderPresets();
$('fireQuality').addEventListener('change', event => { settings = { ...settings, fireQuality: event.target.value, profile: 'custom' }; update(); });
$('treeQuality').addEventListener('change', event => { settings = { ...settings, treeQuality: event.target.value, profile: 'custom' }; update(); });
$('photoIndex').addEventListener('change', event => {
  const photoIndex = Number(event.target.value);
  settings = { ...settings, photoIndex, skyMood: referenceScenes[photoIndex].mood };
  update();
});
$('pause').addEventListener('click', () => {
  if (released && paused) { restorePreview(true); }
  previewPausedForWallpaper = false;
  previewOverride = paused;
  paused = !paused; engine?.setRunning(!paused); videoMode?.setPaused(paused); $('pause').textContent = t(paused ? 'Reprendre l’aperçu' : 'Mettre l’aperçu en pause');
});
const preview = $('preview');
const fullscreenButton = $('fullscreen-preview');
fullscreenButton.hidden = !document.fullscreenEnabled || typeof preview.requestFullscreen !== 'function';
async function toggleFullscreen(exitOnly = false) {
  $('fullscreen-status').textContent = '';
  try {
    if (document.fullscreenElement === preview) await document.exitFullscreen();
    else if (!exitOnly) await preview.requestFullscreen();
  } catch {
    $('fullscreen-status').textContent = t('Le plein écran est indisponible. Vous pouvez continuer dans l’aperçu.');
  }
}
fullscreenButton.addEventListener('click', () => toggleFullscreen());
// Mode présentation (télévision, écran secondaire) : plein écran, interface masquée, travelling
// lent et horloge facultative ; le curseur disparaît à l'arrêt. Échap pour quitter.
let presentation = null, cursorTimer = 0;
const presentationButton = $('presentation');
presentationButton.hidden = fullscreenButton.hidden;
presentationButton.addEventListener('click', async () => {
  try {
    presentation = createAmbientView(preview, $('scene'), { drift: settings.screensaverDrift, clock: settings.screensaverClock,
      locale: settings.language === 'auto' ? undefined : settings.language });
    preview.classList.add('presenting');
    await preview.requestFullscreen();
  } catch {
    presentation?.dispose(); presentation = null; preview.classList.remove('presenting');
    $('fullscreen-status').textContent = t('Le plein écran est indisponible. Vous pouvez continuer dans l’aperçu.');
  }
});
const hideCursor = () => { clearTimeout(cursorTimer); preview.classList.remove('idle'); cursorTimer = setTimeout(() => preview.classList.add('idle'), 2500); };
preview.addEventListener('pointermove', () => { if (presentation) hideCursor(); });
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement === preview && presentation) { hideCursor(); return; }
  if (presentation) { presentation.dispose(); presentation = null; preview.classList.remove('presenting', 'idle'); clearTimeout(cursorTimer); }
});
let previewWasFullscreen = false;
document.addEventListener('fullscreenchange', () => {
  const active = document.fullscreenElement === preview;
  fullscreenButton.setAttribute('aria-pressed', String(active));
  const label = active ? 'Quitter le plein écran' : 'Afficher l’aperçu en plein écran';
  fullscreenButton.dataset.i18nAriaLabel = label;
  fullscreenButton.setAttribute('aria-label', t(label));
  fullscreenButton.querySelector('span').textContent = t(active ? 'Quitter · Échap' : 'Plein écran');
  if (active || previewWasFullscreen) fullscreenButton.focus({ preventScroll: true });
  previewWasFullscreen = active;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && document.fullscreenElement === preview) void toggleFullscreen(true);
});
for (const name of CHANNELS) $(`audio-${name}-enabled`).addEventListener('change', async event => {
  const control = event.target;
  control.disabled = true;
  try {
    if (!audio && control.checked) {
      audio = new AudioEngine(() => { diagnostics.record('audio-failed'); $('audio-status').textContent = t('Le son a été interrompu par le système.'); });
      audio.setVolumes(volumes());
      audio.recordings = recordingsFor(settings); audioSignature = `${settings.soundSource}|${settings.musicTrack}`;
    }
    await audio?.setChannel(name, control.checked);
    $('audio-status').textContent = t('Le son est coupé quand la fenêtre est masquée.');
  } catch {
    diagnostics.record('audio-failed');
    control.checked = false;
    $('audio-status').textContent = t('Impossible de démarrer le son. Vérifiez la sortie audio.');
  } finally { control.disabled = false; }
});
window.addEventListener('pagehide', event => { if (!event.persisted) { engine?.dispose(); audio?.dispose(); } });

// ——— Mesures système et règles de pause (affichage) ———
const pauseLabels = {
  fullscreen: 'application en plein écran', battery: 'fonctionnement sur batterie', 'gpu-heat': 'température du GPU',
  'cpu-heat': 'température du CPU', thermal: 'surchauffe signalée par le système', 'cpu-load': 'processeur très sollicité'
};
// ——— Avertissement de surconsommation ———
// Cause probable : parmi les réglages actifs, celui au coût relatif le plus élevé.
// Poids heuristiques (0 à 1) : résolution = (échelle / 1,5)², qualité = élevée 1, moyenne 0,5, économie 0,2,
// flocons = nombre / 400. Aucune mesure par réglage n'existe : c'est une estimation pour orienter le conseil.
const stepDown = { high: 'medium', medium: 'low' };
function probableCause() {
  const tree = sceneKind(settings) === 'tree' || settings.landscapeTrees;
  const candidates = [
    { key: 'scale', cost: (settings.scale / 1.5) ** 2, patch: { scale: Math.max(.25, Math.round((settings.scale - .1) * 100) / 100) }, label: 'la résolution × échelle', advice: 'Réduire l’échelle de résolution' },
    { key: 'shadows', cost: settings.shadows ? (qualityCost[settings.shadowQuality] ?? .5) : 0,
      patch: settings.shadowQuality === 'low' ? { shadows: false } : { shadowQuality: stepDown[settings.shadowQuality] ?? 'low' },
      label: 'les ombres haute qualité', advice: settings.shadowQuality === 'low' ? 'Désactiver les ombres' : 'Réduire la finesse des ombres' },
    { key: 'fire', cost: settings.fire ? (qualityCost[settings.fireQuality] ?? .5) : 0, patch: { fireQuality: stepDown[settings.fireQuality] ?? 'low' },
      label: 'la qualité du feu', advice: 'Réduire la qualité du feu' },
    { key: 'particles', cost: settings.snow && sceneKind(settings) !== 'tree' ? settings.particles / 400 : 0, patch: { particles: Math.max(0, settings.particles - 100) },
      label: 'le nombre de flocons', advice: 'Réduire le nombre de flocons' },
    { key: 'treeQuality', cost: tree ? (qualityCost[settings.treeQuality] ?? .5) : 0, patch: { treeQuality: stepDown[settings.treeQuality] ?? 'low' },
      label: 'les sapins haute qualité', advice: 'Réduire le détail des sapins' }
  ].filter(candidate => candidate.cost > 0 && Object.entries(candidate.patch).some(([k, v]) => settings[k] !== v));
  candidates.sort((a, b) => b.cost - a.cost);
  return candidates[0] ?? null;
}
function updatePerfAdvice(stats) {
  const banner = $('perf-advice');
  // Cadence : sous 60 % de la cible pendant plus de 8 s (les mesures arrivent toutes les 5 s).
  const slow = stats.fps !== null && stats.fps < settings.fps * .6;
  if (!slow) lowSince = 0;
  else lowSince ||= performance.now();
  const slowLongEnough = lowSince && performance.now() - lowSince > 8000;
  // Mémoire : seule la mesure du bureau (Tauri) existe ; sans elle, ce critère est ignoré.
  const memoryOver = hostState?.memoryMb != null && hostState.memoryMb > memoryBudget(settings.memoryLimit);
  if (perfAdviceDismissed || !(slowLongEnough || memoryOver)) { banner.hidden = true; perfAdvice = null; return; }
  const cause = probableCause();
  const lines = [];
  if (memoryOver) lines.push(t('La mémoire utilisée atteint {used} {unit}, au-delà de la limite de {limit} {unit}.', { used: hostState.memoryMb, limit: memoryBudget(settings.memoryLimit), unit: unit('Mio') }));
  if (slowLongEnough) lines.push(t('Le rendu tient {fps} i/s pour {target} visés.', { fps: Math.round(stats.fps), target: settings.fps }));
  if (cause) lines.push(t('Cause probable : {cause}.', { cause: t(cause.label) }), t('Conseil : {advice}.', { advice: t(cause.advice) }));
  perfAdvice = cause ? { patch: { ...cause.patch, profile: 'custom' } } : null;
  $('perf-advice-text').textContent = lines.join(' ');
  $('perf-advice-apply').hidden = !perfAdvice;
  banner.hidden = false;
}
$('perf-advice-apply').addEventListener('click', () => {
  if (!perfAdvice) return;
  settings = { ...settings, ...perfAdvice.patch }; lowSince = 0; perfAdvice = null;
  update();
});
$('perf-advice-ignore').addEventListener('click', () => { perfAdviceDismissed = true; perfAdvice = null; $('perf-advice').hidden = true; });
function updateMemoryGauge() {
  const gauge = $('memory-gauge');
  if (hostState?.memoryMb == null) { gauge.hidden = true; return; }
  const ratio = Math.min(1, hostState.memoryMb / memoryBudget(settings.memoryLimit));
  $('memory-gauge-fill').style.width = `${Math.round(ratio * 100)}%`;
  $('memory-gauge-fill').className = hostState.memoryMb > memoryBudget(settings.memoryLimit) ? 'over' : '';
  $('memory-gauge-text').textContent = t('Mémoire utilisée : {used} {unit} sur {limit} {unit}', { used: hostState.memoryMb, limit: memoryBudget(settings.memoryLimit), unit: unit('Mio') });
  gauge.hidden = false;
}
let pauseView = { reasons: [], since: 0 };
function updateHostView() {
  if (!native || !hostState) return;
  updateMemoryGauge();
  const unknown = t('non mesurée');
  // Une mesure absente (capteurs indisponibles) n'est pas répétée à côté d'une mesure connue.
  const sensors = (load, temp) => [load == null ? null : `${Math.round(load)} %`, temp == null ? null : `${Math.round(temp)} °C`].filter(Boolean).join(' · ') || unknown;
  const thermal = ['nominal', 'correct', 'sérieux', 'critique'];
  const rows = [
    ['Processeur', sensors(hostState.cpuLoad, hostState.cpuTemp)],
    ['Carte graphique', sensors(hostState.gpuLoad, hostState.gpuTemp)],
    ...(hostState.thermal != null ? [['État thermique', t(thermal[hostState.thermal])]] : []),
    ['Mémoire de Winterlight', hostState.memoryMb == null ? unknown : `${hostState.memoryMb} ${unit('Mio')} / ${desktopFormats.memoryLimit(settings.memoryLimit)}`],
    ['Alimentation', t(hostState.onBattery ? 'Batterie' : 'Secteur')]
  ];
  const list = $('host-stats');
  list.replaceChildren(...rows.flatMap(([label, value]) => {
    const term = document.createElement('dt'); term.textContent = t(label);
    const detail = document.createElement('dd'); detail.textContent = value;
    if (label === 'Mémoire de Winterlight' && hostState.memoryMb > memoryBudget(settings.memoryLimit)) detail.className = 'warning';
    return [term, detail];
  }));
  pauseView = pauseReasons(hostState, settings, pauseView);
  $('pause-reason').textContent = pauseView.reasons.length
    ? t('Fond animé en pause automatique : {reasons}.', { reasons: pauseView.reasons.map(reason => t(pauseLabels[reason])).join(', ') })
    : '';
}

// ——— Intégration au bureau (Tauri) ———
let desktopActive = false;
function renderMonitors() {
  const list = $('monitor-list');
  const monitors = desktopState?.monitors ?? [];
  const all = settings.wallpaperMonitors.length === 0;
  $('all-monitors').checked = all;
  list.hidden = all || monitors.length < 2;
  $('layout-field').hidden = all || monitors.length < 2;
  screenProfiles.beforeRender();
  const everyId = () => monitors.map(monitor => monitor.id);
  list.replaceChildren(...monitors.map(monitor => {
    const row = document.createElement('div');
    row.className = 'monitor-row';
    const label = document.createElement('label');
    label.className = 'monitor';
    const input = document.createElement('input');
    input.type = 'checkbox'; input.value = monitor.id;
    input.checked = settings.wallpaperMonitors.includes(monitor.id);
    input.addEventListener('change', () => { chooseMonitors(); scene.disabled = !input.checked; });
    // Scène propre à cet écran : vide = scène de l’aperçu.
    const scene = document.createElement('select');
    scene.className = 'monitor-scene';
    scene.setAttribute('aria-label', t('Scène de l’écran {screen}', { screen: monitor.name }));
    scene.append(new Option(t('Comme l’aperçu'), ''), ...SCENES.map(id => new Option(t(scenes[id]?.name ?? id), id)));
    scene.value = settings.wallpaperScenes[monitor.id] ?? '';
    scene.disabled = !input.checked;
    scene.hidden = settings.wallpaperLayout !== 'perScreen';
    scene.addEventListener('change', () => chooseScreenScene(monitor.id, scene.value));
    const text = document.createElement('span');
    const name = document.createElement('strong'); name.textContent = monitor.name;
    const detail = document.createElement('small');
    detail.textContent = `${monitor.width} × ${monitor.height}${monitor.primary ? ` · ${t('principal')}` : ''}${monitor.active ? ` · ${t('actif')}` : ''}`;
    text.append(name, detail);
    label.append(input, text);
    row.append(label, scene, screenProfiles.block(monitor, everyId));
    return row;
  }), screenProfiles.status);
}
function chooseScreenScene(screen, scene) {
  const wallpaperScenes = { ...settings.wallpaperScenes };
  if (scene) wallpaperScenes[screen] = scene; else delete wallpaperScenes[screen];
  settings = { ...settings, wallpaperScenes }; update();
}
async function applyWallpaper(enabled, monitors = settings.wallpaperMonitors) {
  const result = await invoke('set_wallpaper', { enabled, monitors });
  desktopState = { ...desktopState, ...result };
  desktopActive = result.wallpaperActive;
  if (settings.wallpaperEnabled !== enabled) { settings = { ...settings, wallpaperEnabled: enabled }; update(); }
  renderMonitors();
  updateWallpaperControls();
}
async function chooseMonitors() {
  const chosen = [...$('monitor-list').querySelectorAll('input:checked')].map(input => input.value);
  settings = { ...settings, wallpaperMonitors: chosen }; update();
  if (desktopActive) {
    try { await applyWallpaper(true, chosen); }
    catch (error) { showError(t('Fond d’écran indisponible : {error}', { error: String(error) }), 'wallpaper-failed'); }
  } else renderMonitors();
}
function wireDesktopControls() {
  for (const key of desktopRanges) $(key).addEventListener('input', event => {
    settings = { ...settings, [key]: Number(event.target.value), ...(key === 'maxPixels' ? { profile: 'custom' } : {}) }; update();
  });
  for (const key of desktopChecks) $(key).addEventListener('change', event => {
    settings = { ...settings, [key]: event.target.checked }; update();
    // Sans fenêtre de fond active, c'est la fenêtre principale qui rétablit le fond d'origine.
    if (key === 'stillWallpaper' && !event.target.checked && native) invoke('restore_still_wallpaper').catch(() => {});
  });
  $('wallpaperLayout').addEventListener('change', event => {
    settings = { ...settings, wallpaperLayout: event.target.value }; update(); renderMonitors();
  });
  $('batteryMode').addEventListener('change', event => { settings = { ...settings, batteryMode: event.target.value }; update(); });
  $('language').addEventListener('change', event => { settings = { ...settings, language: event.target.value }; update(); });
  $('gpuPreference').addEventListener('change', event => {
    settings = { ...settings, gpuPreference: event.target.value, profile: 'custom' };
    update();
    restartPreview();
  });
  $('screensaverMinutes').addEventListener('change', event => {
    settings = { ...settings, screensaverMinutes: Number(event.target.value) }; update();
    if (native) invoke('configure_screensaver', { idleMinutes: settings.screensaverMinutes }).catch(() => {});
  });
  $('screensaverScene').addEventListener('change', event => {
    settings = { ...settings, screensaverScene: event.target.value }; update();
  });
  $('restart-onboarding').addEventListener('click', () => openOnboarding());
  $('autoUpdate').addEventListener('change', event => {
    settings = { ...settings, autoUpdate: event.target.checked }; update();
    if (settings.autoUpdate) maybeCheckUpdate();
  });
  $('updateFrequency').addEventListener('change', event => { settings = { ...settings, updateFrequency: event.target.value }; update(); });
  $('updateAutoInstall').addEventListener('change', event => { settings = { ...settings, updateAutoInstall: event.target.checked }; update(); });
  $('updateChannel').addEventListener('change', event => { settings = { ...settings, updateChannel: event.target.value }; update(); });
}
wireDesktopControls();
wireLoadPanel();

/** Recrée l'aperçu (le choix du GPU n'est lu qu'à la création du contexte). */
let previewStats = engine?.onStats ?? reportEngineStats;
function createPreview(running, { quiet = false } = {}) {
  const old = $('scene');
  const fresh = old.cloneNode(false);
  old.replaceWith(fresh);
  try {
    engine = new EngineClass(fresh, shown(), message => handleContextLost(message), previewStats);
    engine.setRunning(running);
    syncPreviewRunning();
    $('pause').disabled = false;
  } catch (error) {
    console.error('Création de l’aperçu en échec :', error);
    engine = null;
    if (!quiet) showError('Le rendu 3D ne peut pas démarrer. Vérifiez la disponibilité de WebGL puis rechargez la page.', 'render-start-failed');
  }
}
// Derniers réglages appliqués sans erreur, et réglages allégés (moins de mémoire graphique) pour se rétablir.
const lowerQuality = { high: 'medium', medium: 'low', low: 'low' };
function lighterSettings(source) {
  return validateSettings({
    ...source, textureQuality: lowerQuality[source.textureQuality] ?? 'low', treeQuality: lowerQuality[source.treeQuality] ?? 'low',
    shadowQuality: lowerQuality[source.shadowQuality] ?? 'low', scale: Math.min(source.scale, .75), ao: false, bloom: false
  });
}
// Toute erreur du moteur (réglage trop lourd, contexte graphique perdu) est rattrapée ici : l'aperçu est recréé
// avec les réglages demandés, puis allégés, puis les derniers réglages stables, sans jamais s'arrêter ni demander de relancer.
function recoverPreview() {
  if (recovering) return false;
  recovering = true;
  try {
    const running = engine?.running ?? !paused;
    previewStats = engine?.onStats ?? previewStats;
    try { engine?.dispose(); } catch { /* déjà libéré */ }
    engine = null;
    const requested = settings;
    const candidates = [requested, lighterSettings(requested), lastGoodSettings].filter(Boolean);
    for (const [index, candidate] of candidates.entries()) {
      settings = candidate;
      createPreview(running, { quiet: true });
      if (engine) {
        if (index > 0) {
          settings = candidate; saveSettings(storage, settings);
          showError(index === 1 ? 'Ce réglage était trop lourd pour la carte graphique : l’aperçu a été rétabli avec une qualité allégée.'
            : 'Ce réglage a provoqué une erreur : les derniers réglages stables ont été rétablis.', 'render-update-failed');
          queueMicrotask(() => update(false));
        } else settings = requested;
        return true;
      }
    }
    settings = requested;
    return false;
  } finally { recovering = false; }
}
function handleContextLost() {
  clearTimeout(contextRecoveryTimer);
  diagnostics.record('render-context-lost');
  // Three.js restaure lui-même le contexte ; sans retour sous 2 s, l'aperçu est recréé.
  $('scene').addEventListener('webglcontextrestored', () => clearTimeout(contextRecoveryTimer), { once: true });
  contextRecoveryTimer = setTimeout(() => { if (!recoverPreview()) showError('Le contexte graphique a été perdu. Rechargez la page pour réessayer.', 'render-context-lost'); }, 2000);
}
function restartPreview() {
  if (!engine) return;
  const running = engine.running;
  previewStats = engine.onStats;
  engine.dispose();
  createPreview(running);
}

// Fenêtre masquée (zone de notification) : après 15 s, l'aperçu est libéré
// entièrement (contexte WebGL, textures, géométries) ; seul le fond animé
// reste en mémoire. Il est recréé dès que la fenêtre réapparaît.
// Même chose lorsque l'aperçu est en pause parce que le fond animé tourne :
// une seule scène reste alors en mémoire (celle du bureau).
let releaseTimer = 0;
let released = null;
function releasePreview() {
  if (!engine) return;
  released = { running: engine.running };
  previewStats = engine.onStats;
  engine.dispose(); engine = null;
  $('preview').dataset.released = 'true';
  $('preview').dataset.releasedLabel = t('Aperçu libéré pour économiser la mémoire pendant que le bureau est animé. Reprenez l’aperçu pour l’afficher.');
  diagnostics.record('preview-released');
}
function restorePreview(running) {
  if (!released) return false;
  released = null;
  delete $('preview').dataset.released;
  createPreview(running);
  return true;
}
function scheduleRelease() {
  clearTimeout(releaseTimer);
  if (document.hidden || previewPausedForWallpaper) {
    releaseTimer = setTimeout(() => { if (document.hidden || previewPausedForWallpaper) releasePreview(); }, 15000);
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) scheduleRelease();
  else {
    clearTimeout(releaseTimer);
    if (released && !previewPausedForWallpaper) restorePreview(released.running && !paused);
    else scheduleRelease();
  }
});

function setWallpaperState() {
  const status = $('wallpaper-status');
  const state = !desktopActive ? 'off' : reducedMotion.matches || settings.wallpaperPaused || pauseView.reasons.length ? 'paused' : 'active';
  status.dataset.state = state;
  const count = desktopState?.monitors?.filter(monitor => monitor.active).length ?? 0;
  const screens = t(count > 1 ? '{n} écrans' : '{n} écran', { n: count });
  status.textContent = state === 'off' ? t('Désactivé')
    : reducedMotion.matches ? t('En pause · mouvement réduit')
    : settings.wallpaperPaused ? `${t('En pause')} · ${screens}`
    : pauseView.reasons.length ? `${t('Pause automatique')} · ${screens}` : `${t('Actif')} · ${screens}`;
}

// ——— Mises à jour (application de bureau) ———
// Codes d'erreur renvoyés par updates.rs. Une vérification automatique reste silencieuse en cas
// d'échec (aucune Release publiée, hors ligne…) ; une vérification manuelle explique le problème.
const updateErrors = {
  'no-release': 'Aucune version publiée pour le moment (version installée : {version}).',
  offline: 'Serveur des mises à jour injoignable. Vérifiez la connexion puis réessayez.',
  signature: 'Signature de la mise à jour invalide : rien n’a été installé. Vos réglages sont intacts.',
  'invalid-manifest': 'Informations de mise à jour illisibles. Réessayez plus tard.',
  'no-pending': 'La mise à jour n’est plus disponible. Relancez la recherche.'
};
const UPDATE_CHECK_KEY = 'winterlight.update-check';
const installedVersion = () => desktopState?.version ?? appVersion;
let updateBusy = false;
function showPackageUpdateHelp() {
  $('update-status').textContent = t('Installé avec un paquet .deb ou .rpm : mettez à jour avec le gestionnaire de paquets, ou téléchargez la dernière version.');
  $('download-page').hidden = false;
  $('check-update').hidden = true;
  $('autoUpdate-row').hidden = $('updateFrequency-row').hidden = $('updateAutoInstall-row').hidden = $('updateChannel-row').hidden = true;
}
function showUpdateNotes(update) {
  const notes = update?.notes?.trim();
  $('update-notes').hidden = !notes;
  if (!notes) return;
  $('update-notes-title').textContent = t('Nouveautés de la version {version}', { version: update.version });
  $('update-notes-text').textContent = notes.length > 4000 ? `${notes.slice(0, 4000)}…` : notes;
}
async function checkUpdate(silent = false) {
  if (updateBusy) return;
  updateBusy = true;
  const status = $('update-status');
  $('check-update').disabled = true;
  if (!silent) status.textContent = t('Recherche d’une mise à jour…');
  let installAfter = false;
  try {
    const update = await invoke('check_update', { channel: settings.updateChannel });
    try { storage?.setItem(UPDATE_CHECK_KEY, String(Date.now())); } catch { /* stockage indisponible */ }
    if (update) {
      status.textContent = t('Version {version} disponible (actuelle : {current}).', { version: update.version, current: update.currentVersion });
      showUpdateNotes(update);
      $('install-update').hidden = false;
      $('install-update').disabled = false;
      if (silent) showNotice(t('Winterlight {version} est disponible.', { version: update.version }));
      // Installation après la fin de la vérification (elle reprend updateBusy pour son propre compte).
      installAfter = silent && settings.updateAutoInstall;
    } else {
      showUpdateNotes(null);
      $('install-update').hidden = true;
      if (!silent) status.textContent = t('Winterlight est à jour (version {version}).', { version: installedVersion() });
    }
  } catch (error) {
    const code = String(error);
    if (code === 'unsupported-package') showPackageUpdateHelp();
    else {
      // Aucune Release publiée : ce n'est pas une panne, la prochaine vérification aura lieu demain.
      if (code === 'no-release') try { storage?.setItem(UPDATE_CHECK_KEY, String(Date.now())); } catch { /* stockage indisponible */ }
      else if (code !== 'offline') diagnostics.record('update-failed');
      if (!silent) status.textContent = t(updateErrors[code] ?? 'Impossible de vérifier les mises à jour. Réessayez plus tard.', { version: installedVersion() });
    }
  } finally { $('check-update').disabled = false; updateBusy = false; }
  if (installAfter) void installUpdate();
}
/** Installe la mise à jour en attente (bouton « Installer et redémarrer » ou installation automatique). */
async function installUpdate() {
  $('install-update').disabled = $('check-update').disabled = true;
  updateBusy = true;
  $('update-status').textContent = t('Téléchargement de la mise à jour…');
  try { await invoke('install_update', { channel: settings.updateChannel }); }
  catch (error) {
    const code = String(error);
    diagnostics.record('update-failed');
    // Le processus natif a consommé la mise à jour en attente : une nouvelle recherche est nécessaire.
    $('update-status').textContent = t(code === 'offline' ? 'Téléchargement interrompu. Vérifiez la connexion puis réessayez.'
      : updateErrors[code] ?? 'La mise à jour a échoué. Vos réglages sont intacts.', { version: installedVersion() });
    $('install-update').hidden = true;
    $('update-progress').hidden = true;
    $('check-update').disabled = false;
    updateBusy = false;
  }
}
/** Intervalles des vérifications automatiques ; « launch » = une fois par lancement, « never » = jamais. */
const UPDATE_INTERVALS = { daily: 86400000, twice: 43200000, hourly: 3600000 };
let launchUpdateChecked = false;
/** Vérification automatique selon updateFrequency. Appelée au démarrage puis toutes les 10 minutes. */
function maybeCheckUpdate() {
  if (!desktopState?.updater || !settings.autoUpdate || updateBusy || !$('install-update').hidden) return;
  const frequency = settings.updateFrequency;
  if (frequency === 'never') return;
  if (frequency === 'launch') {
    if (launchUpdateChecked) return;
  } else {
    let last = 0;
    try { last = Number(storage?.getItem(UPDATE_CHECK_KEY) || 0); } catch { /* stockage indisponible */ }
    if (Date.now() - last < (UPDATE_INTERVALS[frequency] ?? UPDATE_INTERVALS.daily)) return;
  }
  launchUpdateChecked = true;
  void checkUpdate(true);
}
function showNotice(message) {
  const notice = $('error');
  notice.textContent = message; notice.hidden = false; notice.classList.add('notice');
  clearTimeout(showError.timer);
  showError.timer = setTimeout(() => { notice.hidden = true; notice.classList.remove('notice'); }, 8000);
}

// Événements envoyés par le processus natif (zone de notification, écrans, mesures).
window.__winterlightHost = (event, payload) => {
  switch (event) {
    case 'host': hostState = payload; updateHostView(); setWallpaperState(); break;
    case 'monitors': if (desktopState) { desktopState.monitors = payload; renderMonitors(); setWallpaperState(); } break;
    case 'wallpaper':
      desktopState = { ...desktopState, ...payload }; desktopActive = payload.wallpaperActive;
      settings = { ...settings, wallpaperEnabled: desktopActive }; update(); renderMonitors(); break;
    case 'wallpaper-error': showError(t('Fond d’écran indisponible : {error}', { error: String(payload) }), 'wallpaper-failed'); break;
    case 'toggle-pause': $('wallpaper-pause').click(); break;
    case 'autostart': $('autostart').checked = !!payload; break;
    case 'update-progress': {
      const bar = $('update-progress');
      bar.hidden = false;
      // Taille inconnue : barre indéterminée plutôt que pleine dès le premier paquet.
      if (payload.total) { bar.max = payload.total; bar.value = Math.min(payload.downloaded, payload.total); } else bar.removeAttribute('value');
      break;
    }
    case 'update-installing':
      $('update-progress').hidden = true;
      $('update-status').textContent = t('Installation… Winterlight va redémarrer.');
      break;
    case 'shortcut': runAction(String(payload)); break;
    case 'hidden': audio?.dispose(); audio = null;
      for (const name of CHANNELS) $(`audio-${name}-enabled`).checked = false;
      break;
  }
};

async function initializeDesktop() {
  try {
    desktopState = await invoke('get_desktop_capabilities');
  } catch {
    $('platform-note').textContent = t('Impossible de déterminer les capacités du système.');
    $('wallpaper-status').textContent = t('État indisponible');
    return;
  }
  document.querySelectorAll('[data-native]').forEach(element => { element.hidden = false; });
  $('desktop-intro').textContent = t('Animez le bureau sur un ou plusieurs écrans, réglez les pauses automatiques et l’écran de veille.');
  $('quit-app').hidden = false;
  $('app-version').textContent = `v${desktopState.version}`;
  $('platform-note').textContent = nativeText(desktopState.reason);
  $('autostart').checked = desktopState.autostart;
  $('system-screensaver').hidden = !desktopState.systemScreensaver;
  $('check-update').hidden = !desktopState.updater;
  $('about-web').hidden = true;
  hostState = desktopState.host;
  desktopActive = desktopState.wallpaperActive;
  renderMonitors();
  invoke('configure_screensaver', { idleMinutes: settings.screensaverMinutes }).catch(() => {});
  $('update-status').textContent = t('Version installée : {version}', { version: desktopState.version });
  $('about-version').textContent = t('Version {version}', { version: desktopState.version });
  if (!desktopState.updater) showPackageUpdateHelp();

  $('quit-app').addEventListener('click', () => invoke('quit_app'));
  $('autostart').addEventListener('change', async event => {
    const input = event.target;
    input.disabled = true;
    try { input.checked = await invoke('set_autostart', { enabled: input.checked }); }
    catch (error) { input.checked = !input.checked; showError(t('Démarrage automatique indisponible : {error}', { error: String(error) }), 'autostart-failed'); }
    finally { input.disabled = false; }
  });
  $('all-monitors').addEventListener('change', async event => {
    if (event.target.checked) {
      settings = { ...settings, wallpaperMonitors: [] }; update();
      if (desktopActive) await applyWallpaper(true, []).catch(error => showError(t('Fond d’écran indisponible : {error}', { error: String(error) }), 'wallpaper-failed'));
      renderMonitors();
    } else {
      const primary = desktopState.monitors.find(monitor => monitor.primary) ?? desktopState.monitors[0];
      settings = { ...settings, wallpaperMonitors: primary ? [primary.id] : [] }; update();
      if (desktopActive) await applyWallpaper(true).catch(error => showError(t('Fond d’écran indisponible : {error}', { error: String(error) }), 'wallpaper-failed'));
      renderMonitors();
    }
  });
  $('preview-screensaver').addEventListener('click', () => invoke('preview_screensaver')
    .catch(error => showError(t('Écran de veille indisponible : {error}', { error: String(error) }), 'screensaver-failed')));
  $('system-screensaver').addEventListener('click', async () => {
    try {
      await invoke('install_system_screensaver');
      $('screensaver-status').textContent = t('Winterlight est désormais l’écran de veille de Windows. Le délai se règle dans les paramètres de Windows.');
    } catch (error) {
      showError(t('Écran de veille indisponible : {error}', { error: String(error) }), 'screensaver-failed');
    }
  });
  $('check-update').addEventListener('click', () => checkUpdate());
  $('download-page').addEventListener('click', () => invoke('open_download_page')
    .catch(() => showError('Impossible d’ouvrir la page de téléchargement.')));
  $('install-update').addEventListener('click', () => installUpdate());

  if (!desktopState.wallpaperSupported) {
    $('wallpaper-status').textContent = `${t('Non disponible')} · ${desktopState.backend}`;
    $('wallpaper-status').dataset.state = 'unavailable';
  } else {
    const button = $('wallpaper');
    const pauseButton = $('wallpaper-pause');
    let changing = false;
    button.hidden = false;
    updateWallpaperControls = () => {
      const running = desktopActive && !settings.wallpaperPaused && !reducedMotion.matches;
      if (running && !paused && !previewOverride) {
        previewPausedForWallpaper = true;
        paused = true; engine?.setRunning(false); $('pause').textContent = t('Reprendre l’aperçu');
      } else if (!running && previewPausedForWallpaper) {
        previewPausedForWallpaper = false;
        if (!reducedMotion.matches) {
          paused = false; engine?.setRunning(true); $('pause').textContent = t('Mettre l’aperçu en pause');
        }
      }
      if (!running) previewOverride = false;
      if (previewPausedForWallpaper) scheduleRelease();
      else if (released && !document.hidden && !paused) restorePreview(true);
      button.textContent = t(desktopActive ? 'Désactiver le bureau' : 'Activer sur le bureau');
      pauseButton.hidden = !desktopActive;
      pauseButton.disabled = reducedMotion.matches;
      pauseButton.setAttribute('aria-pressed', String(settings.wallpaperPaused));
      pauseButton.textContent = t(settings.wallpaperPaused ? 'Reprendre le bureau' : 'Mettre le bureau en pause');
      setWallpaperState();
    };
    updateWallpaperControls();
    reducedMotion.addEventListener('change', updateWallpaperControls);
    pauseButton.addEventListener('click', () => {
      settings = validateSettings({ ...settings, wallpaperPaused: !settings.wallpaperPaused });
      if (!update()) return;
      invoke('set_tray_state', { paused: settings.wallpaperPaused }).catch(() => {});
    });
    button.addEventListener('click', async () => {
      changing = true;
      button.disabled = true;
      try { await applyWallpaper(!desktopActive); }
      catch (error) { showError(t('Fond d’écran indisponible : {error}', { error: String(error) }), 'wallpaper-failed'); }
      finally { changing = false; button.disabled = false; }
    });
    window.addEventListener('focus', async () => {
      if (changing) return;
      try {
        const current = await invoke('get_desktop_capabilities');
        if (!changing) { desktopState = current; desktopActive = current.wallpaperActive; renderMonitors(); updateWallpaperControls(); }
      } catch {
        showError('Impossible de vérifier l’état du bureau.', 'wallpaper-failed');
      }
    });
    // Rétablir le fond animé actif lors de la session précédente.
    if (settings.wallpaperEnabled && !desktopActive) {
      applyWallpaper(true).catch(error => showError(t('Fond d’écran indisponible : {error}', { error: String(error) }), 'wallpaper-failed'));
    }
  }
  updateHostView();
  translateTree(document.body);
  // Vérification discrète des mises à jour : peu après le démarrage, puis toutes les 10 minutes ;
  // la fréquence choisie (updateFrequency) décide de l'appel réel (Winterlight reste ouvert des jours).
  setTimeout(maybeCheckUpdate, 8000);
  setInterval(maybeCheckUpdate, 600000);
}

function openOnboarding() {
  startOnboarding({
    settings, native, desktop: () => desktopState, measure: () => measureMachine(),
    apply: async (patch, options = {}) => {
      settings = validateSettings({ ...settings, ...patch });
      update();
      if (options.autostart !== undefined && native) {
        $('autostart').checked = await invoke('set_autostart', { enabled: options.autostart }).catch(() => false);
      }
      if (options.wallpaper !== undefined && native && desktopState?.wallpaperSupported && options.wallpaper !== desktopActive) {
        await applyWallpaper(options.wallpaper).catch(error => showError(t('Fond d’écran indisponible : {error}', { error: String(error) }), 'wallpaper-failed'));
      }
      if (patch.screensaverMinutes !== undefined && native) invoke('configure_screensaver', { idleMinutes: settings.screensaverMinutes }).catch(() => {});
      if (patch.gpuPreference !== undefined) restartPreview();
    }
  });
}

updateLanguage();
const desktopReady = native ? restoreDesktop.then(() => initializeDesktop()) : Promise.resolve();
// Après le choix du démarrage prudent, jamais par-dessus ; inutile devant un fond vidéo (télé).
const bootDone = new Promise(resolve => { bootReady = resolve; });
// Adresse « voir le fond » ou mode télé : la scène d'abord, pas d'assistant par-dessus (ou caché dessous).
const viewOnly = /(^#|&)(tv|fond)(&|$)/.test(location.hash) || new URLSearchParams(location.search).has('tv');
if (!settings.onboarded && !viewOnly) Promise.allSettled([desktopReady, bootDone]).then(() => { if (!videoMode) openOnboarding(); });
// Interface prête : tous les écouteurs sont posés (le module attend plusieurs secondes au démarrage, voir plus haut) ; les tests e2e s'en servent.
document.documentElement.dataset.appReady = 'true';
