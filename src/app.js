import './style.css';
import { Engine } from './engine.js';
import { profiles, looks, loadSettings, saveSettings, validateSettings, exportSettings, importSettings, interiorModels } from './settings.js';
import treeCatalog from './tree-catalog.json' with { type: 'json' };
import { decorModels } from './decor-models.js';
import logoUrl from '../Winterlight_design-systeme/assets/Logos/winterlight-mark.svg';
import { invoke } from '@tauri-apps/api/core';
import { AudioEngine } from './audio.js';
import { Diagnostics } from './diagnostics.js';

const app = document.querySelector('#app');
const hearthSwatches = Object.entries(decorModels.hearthModel.choices).filter(([id]) => id !== 'none').map(([id,label],i) =>
  `<button type="button" class="tree-swatch hearth-swatch" data-hearth="${id}" aria-pressed="false"><span aria-hidden="true" style="background-position:${i%4*100/3}% ${Math.floor(i/4)*100}%"></span>${label}</button>`).join('');
const treeSwatches = interiorModels.map(model => {
  const i = treeCatalog.models.indexOf(model);
  const x = (i % treeCatalog.columns) / (treeCatalog.columns - 1) * 100;
  const y = Math.floor(i / treeCatalog.columns) / (treeCatalog.rows - 1) * 100;
  return `<button type="button" class="tree-swatch" data-model="${model.id}" aria-pressed="false"><span aria-hidden="true" style="background-size:${treeCatalog.columns * 100}% ${treeCatalog.rows * 100}%;background-position:${x}% ${y}%"></span>${model.label}</button>`;
}).join('');
app.innerHTML = `
  <aside class="sidebar">
    <div class="brand"><img src="${logoUrl}" alt="" /><span>Winterlight</span></div>
    <p class="side-label">VOTRE ESPACE</p>
    <nav aria-label="Navigation principale">
      <a href="#accueil" aria-label="Vue d’ensemble">◈ <span>Vue d’ensemble</span></a>
      <a href="#scenes" aria-label="Scènes">▦ <span>Scènes</span></a>
      <a href="#personnalisation" aria-label="Personnalisation">✧ <span>Personnalisation</span></a>
      <a href="#rendu" aria-label="Rendu photoréaliste">◉ <span>Rendu photoréaliste</span></a>
      <a href="#performances" aria-label="Performances">◷ <span>Performances</span></a>
      <a href="#audio" aria-label="Audio">♫ <span>Audio</span></a>
      <a href="#apparence" aria-label="Apparence">◐ <span>Apparence</span></a>
    </nav>
    <div class="sidebar-note"><strong>Prototype de référence</strong><p id="platform-note">Fond de bureau indisponible dans le navigateur.</p></div>
  </aside>
  <main>
    <header class="topbar"><span>WINTERLIGHT <span class="slash">/</span> VUE D’ENSEMBLE</span><span class="tag">Prototype 0.1</span></header>
    <div class="content">
      <section id="accueil">
        <div class="heading"><div><p class="eyebrow">UN HIVER CHEZ VOUS</p><h1>Un moment de calme.</h1><p>Composez votre ambiance, à votre rythme.</p></div><a class="button secondary" href="#performances">Régler les performances</a></div>
        <div class="hero">
          <canvas id="scene" aria-label="Aperçu 3D d’une cheminée et d’un sapin"></canvas>
          <div class="hero-top"><span class="badge"><span class="dot"></span> Scène de référence</span><span class="badge">Aperçu 3D</span></div>
          <div class="hero-bottom"><div><p>VOTRE AMBIANCE</p><h2 id="scene-title">Au coin du feu</h2><span id="scene-description">Un intérieur chaleureux, inspiré de vos ressources.</span></div><div class="hero-actions"><button id="wallpaper" class="button light" type="button" hidden>Activer sur le bureau</button><button id="wallpaper-pause" class="button light" type="button" hidden>Mettre le bureau en pause</button><button id="pause" class="button light" type="button">Mettre l’aperçu en pause</button></div></div>
          <p id="error" class="error" role="alert" hidden></p>
        </div>
        <div class="summary"><div><span>SCÈNE</span><strong id="summary-scene"></strong></div><div><span>PROFIL GRAPHIQUE</span><strong id="summary-profile"></strong></div><div><span>RENDU</span><strong id="summary-render"></strong></div><div><span>FOND D’ÉCRAN</span><strong id="wallpaper-status">Non disponible</strong></div></div>
      </section>
      <section id="scenes" class="panel scenes-panel">
        <p class="eyebrow">BIBLIOTHÈQUE</p><h2>Choisir une scène</h2>
        <p class="intro">Cinq environnements 3D et une collection d’images fixes.</p>
        <button id="filter-favorites" type="button" class="button secondary" aria-pressed="false">Afficher les favoris</button>
        <p id="favorites-empty" class="hint" hidden>Aucune scène favorite. Désactivez le filtre pour en ajouter.</p>
        <div class="scene-choices">
          <div class="scene-card" data-scene-card="fireplace"><button type="button" class="scene-choice" data-scene="fireplace" aria-pressed="false"><strong>Cheminée d’hiver</strong><small>Feu, bougies et sapin</small></button><button type="button" class="favorite" data-favorite="fireplace" aria-pressed="false">Ajouter aux favoris</button></div>
          <div class="scene-card" data-scene-card="forest"><button type="button" class="scene-choice" data-scene="forest" aria-pressed="false"><strong>Forêt enchantée</strong><small>Neige, lune et aurore</small></button><button type="button" class="favorite" data-favorite="forest" aria-pressed="false">Ajouter aux favoris</button></div>
          <div class="scene-card" data-scene-card="tree"><button type="button" class="scene-choice" data-scene="tree" aria-pressed="false"><strong>Sapin de Noël</strong><small>Décorations, neige et cadeaux</small></button><button type="button" class="favorite" data-favorite="tree" aria-pressed="false">Ajouter aux favoris</button></div>
          <div class="scene-card" data-scene-card="night"><button type="button" class="scene-choice" data-scene="night" aria-pressed="false"><strong>Nuit d’hiver</strong><small>Montagnes, lune et nuages</small></button><button type="button" class="favorite" data-favorite="night" aria-pressed="false">Ajouter aux favoris</button></div>
          <div class="scene-card" data-scene-card="cabin"><button type="button" class="scene-choice" data-scene="cabin" aria-pressed="false"><strong>Chalet d’hiver</strong><small>Feu et vue sur la forêt enneigée</small></button><button type="button" class="favorite" data-favorite="cabin" aria-pressed="false">Ajouter aux favoris</button></div>
          <div class="scene-card" data-scene-card="photo"><button type="button" class="scene-choice" data-scene="photo" aria-pressed="false"><strong>Images d’hiver</strong><small>16 images fixes fournies</small></button><button type="button" class="favorite" data-favorite="photo" aria-pressed="false">Ajouter aux favoris</button></div>
        </div>
        <label class="field" data-photo-only hidden>Image de fond<select id="photoIndex">${Array.from({ length: 16 }, (_, i) => `<option value="${i}">Image ${i + 1}</option>`).join('')}</select><span class="hint">Image 2D fixe, sans scène 3D ni animation.</span></label>
        <button id="previous-scene" type="button" class="button secondary" disabled>Revenir à la scène précédente</button>
      </section>
      <div class="columns">
        <section id="personnalisation" class="panel">
          <p class="eyebrow">VOTRE SCÈNE</p><h2>Personnalisation</h2><p class="intro">Activez les éléments de cette scène de référence.</p>
          <details class="decor-gallery" data-camera-scenes><summary>Modèles du décor</summary>
            <details class="tree-gallery" data-fire-only><summary>Comparer les huit cheminées</summary>
              <p class="hint">Les vignettes montrent les références du dépôt. Dans la scène, le feu et les accessoires se règlent séparément.</p>
              <div class="tree-swatches" role="group" aria-label="Références des cheminées">${hearthSwatches}</div>
            </details>
            ${Object.entries(decorModels).map(([key, spec]) => `<label class="field" data-decor="${key}">${spec.label}<select id="${key}">${Object.entries(spec.choices).map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}</select></label>`).join('')}
          </details>
          <div data-interior-scenes>
            <label class="field">Sapin d’intérieur<select id="treeModel"><option value="none">Sans sapin</option>${interiorModels.map(m => `<option value="${m.id}">${m.label}</option>`).join('')}</select></label>
            <details class="tree-gallery"><summary>Comparer les ${interiorModels.length} silhouettes</summary><div class="tree-swatches" role="group" aria-label="Modèles de sapins">${treeSwatches}</div></details>
          </div>
          <label class="setting-row" data-camera-scenes><span><strong>Sapins du paysage</strong><small>Arbres en extérieur, y compris derrière les fenêtres.</small></span><input id="landscapeTrees" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-fire-only><span><strong>Feu et éclairage</strong><small>Flammes procédurales et lumière animée.</small></span><input id="fire" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-fire-only><span><strong>Fumée</strong><small>Brume procédurale au-dessus des flammes.</small></span><input id="smoke" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-fire-only><span><strong>Braises et étincelles</strong><small>Particules rares qui refroidissent en montant.</small></span><input id="embers" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-falling-snow-scenes><span><strong>Neige</strong><small>Flocons animés dans la scène.</small></span><input id="snow" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-fire-only><span><strong>Bougies</strong><small>Flammes et éclairage sur le manteau.</small></span><input id="candles" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-light-scenes><span><strong>Guirlandes lumineuses</strong><small>Lumières décoratives de la scène.</small></span><input id="lights" type="checkbox" role="switch" /></label>
          <label class="setting-row" data-interior-tree><span><strong>Décorations</strong><small>Boules et étoile du sapin.</small></span><input id="treeOrnaments" type="checkbox" role="switch" /></label>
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
          <label class="field" data-falling-snow-scenes>Vitesse de la neige <output id="snowSpeed-value"></output><input id="snowSpeed" type="range" min="0" max="2" step="0.1" /></label>
          <label class="field" data-falling-snow-scenes>Vent <output id="wind-value"></output><input id="wind" type="range" min="-1" max="1" step="0.1" /></label>
          <label class="field" data-fire-only>Couleur des flammes <output id="fireColor-value"></output><input id="fireColor" type="range" min="-1" max="1" step="0.1" /><span class="hint">Du rouge profond des braises au jaune vif d’un feu sec.</span></label>
          <label class="field" data-light-scenes>Couleur des guirlandes<select id="lightColor"><option value="warm">Blanc chaud</option><option value="gold">Doré</option><option value="cold">Blanc froid</option><option value="multicolor">Multicolore</option></select></label>
          <label class="field" data-light-scenes>Animation des guirlandes<select id="lightAnimation"><option value="steady">Fixe</option><option value="twinkle">Scintillement</option><option value="breathe">Respiration</option><option value="chase">Vague</option></select></label>
          <label class="field" data-interior-tree>Palette des décorations<select id="ornamentPalette"><option value="classic">Classique rouge et or</option><option value="nordic">Nordique blanc et argent</option><option value="royal">Bleu royal</option><option value="emerald">Émeraude et cuivre</option><option value="rose">Rose poudré</option></select></label>
          <label class="field" data-sky-scenes hidden>Heure du ciel<select id="skyMood"><option value="night">Nuit profonde</option><option value="blueHour">Heure bleue</option><option value="dusk">Crépuscule</option></select></label>
          <label class="field" data-sky-scenes hidden>Clair de lune <output id="moonLight-value"></output><input id="moonLight" type="range" min="0" max="2" step="0.1" /></label>
          <label class="field" data-falling-snow-scenes>Taille des flocons <output id="snowSize-value"></output><input id="snowSize" type="range" min="0.5" max="2" step="0.1" /></label>
          <label class="field" data-camera-scenes>Angle de la caméra <output id="cameraAngle-value"></output><input id="cameraAngle" type="range" min="-20" max="20" step="1" /></label>
        </section>
        <section id="performances" class="panel">
          <p class="eyebrow">MAÎTRISER LES RESSOURCES</p><h2>Performances</h2><p class="intro">Réduisez la résolution, les images par seconde et les détails pour alléger le rendu.</p>
          <label class="field">Profil graphique<select id="profile"><option value="economy">Économie</option><option value="balanced">Équilibré</option><option value="high">Élevé</option><option value="ultra">Ultra</option><option value="custom">Personnalisé</option></select></label>
          <label class="field">Images par seconde <output id="fps-value"></output><input id="fps" type="range" min="10" max="60" step="1" /></label>
          <label class="field">Échelle de résolution <output id="scale-value"></output><input id="scale" type="range" min="0.5" max="1.5" step="0.05" /></label>
          <label class="field" data-falling-snow-scenes>Nombre de flocons <output id="particles-value"></output><input id="particles" type="range" min="0" max="400" step="10" /></label>
          <label class="field" data-fire-only>Qualité du feu<select id="fireQuality"><option value="low">Économie</option><option value="medium">Équilibrée</option><option value="high">Élevée</option></select></label>
          <label class="field" data-camera-scenes>Détail des sapins<select id="treeQuality"><option value="low">Économie</option><option value="medium">Équilibré</option><option value="high">Élevé</option></select></label>
          <label class="setting-row"><span><strong>Ombres</strong><small>Désactivez-les pour réduire le travail du GPU.</small></span><input id="shadows" type="checkbox" role="switch" /></label>
          <label class="setting-row"><span><strong>Adaptation automatique</strong><small id="automatic-description">Réduit la qualité si la cadence reste faible, puis la rétablit progressivement quand elle se stabilise.</small></span><input id="automatic" type="checkbox" role="switch" /></label>
          <p id="stats" class="hint" aria-live="polite">Cadence mesurée après quelques secondes de rendu.</p>
          <p id="resource-stats" class="hint"></p>
          <p class="hint">La mémoire et la consommation dépendent du matériel et ne sont pas mesurées ici. Le rendu se suspend lorsque la page est masquée.</p>
        </section>
      </div>
      <section id="rendu" class="panel render-panel">
        <p class="eyebrow">IMAGE PHOTORÉALISTE</p><h2>Rendu photoréaliste</h2>
        <p class="intro">Éclairage physique, matériaux PBR, réflexions de l’environnement et étalonnage de type caméra. Chaque réglage s’applique immédiatement.</p>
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
            <label class="setting-row"><span><strong>Profondeur de champ</strong><small>Flou optique hors du plan de mise au point.</small></span><input id="dof" type="checkbox" role="switch" /></label>
            <label class="field">Ouverture <output id="dofAperture-value"></output><input id="dofAperture" type="range" min="0" max="1" step="0.05" /></label>
          </div>
          <div>
            <h3>Étalonnage</h3>
            <label class="field">Température de couleur <output id="colorTemperature-value"></output><input id="colorTemperature" type="range" min="-1" max="1" step="0.05" /></label>
            <label class="field">Saturation <output id="saturation-value"></output><input id="saturation" type="range" min="0" max="2" step="0.05" /></label>
            <label class="field">Contraste <output id="contrast-value"></output><input id="contrast" type="range" min="0.5" max="1.5" step="0.02" /></label>
            <label class="field">Vignettage <output id="vignette-value"></output><input id="vignette" type="range" min="0" max="1" step="0.05" /></label>
            <label class="field">Grain argentique <output id="grain-value"></output><input id="grain" type="range" min="0" max="1" step="0.02" /></label>
            <label class="field">Aberration chromatique <output id="chromaticAberration-value"></output><input id="chromaticAberration" type="range" min="0" max="1" step="0.05" /></label>
          </div>
          <div>
            <h3>Qualité</h3>
            <label class="field">Anticrénelage<select id="antialias"><option value="off">Désactivé</option><option value="fxaa">FXAA (léger)</option><option value="smaa">SMAA (net)</option><option value="msaa">MSAA ×4 (précis)</option></select></label>
            <label class="field">Finesse des ombres<select id="shadowQuality"><option value="low">Économie</option><option value="medium">Équilibrée</option><option value="high">Élevée</option></select></label>
            <label class="field">Résolution des textures<select id="textureQuality"><option value="low">256 px</option><option value="medium">512 px</option><option value="high">1024 px</option></select><span class="hint">Textures PBR générées sur l’appareil (couleur, relief, rugosité).</span></label>
            <button id="reset-render" type="button" class="button secondary">Rétablir l’ambiance naturelle</button>
          </div>
        </div>
      </section>
      <section id="audio" class="panel audio-panel">
        <p class="eyebrow">AMBIANCE SONORE</p><h2>Une atmosphère à écouter</h2>
        <p class="intro">Sons synthétiques facultatifs. Aucun son ne démarre sans votre action.</p>
        <label class="setting-row"><span><strong>Crépitement</strong><small>Ambiance de feu synthétique.</small></span><input id="audio-fire-enabled" type="checkbox" role="switch" /></label>
        <label class="setting-row"><span><strong>Vent</strong><small>Souffle hivernal synthétique.</small></span><input id="audio-wind-enabled" type="checkbox" role="switch" /></label>
        <label class="setting-row"><span><strong>Forêt</strong><small>Ambiance synthétique discrète, sans enregistrement naturel.</small></span><input id="audio-forest-enabled" type="checkbox" role="switch" /></label>
        <label class="field">Volume général <output id="audioMaster-value"></output><input id="audioMaster" type="range" min="0" max="1" step="0.05" /></label>
        <label class="field">Volume du feu <output id="audioFire-value"></output><input id="audioFire" type="range" min="0" max="1" step="0.05" /></label>
        <label class="field">Volume du vent <output id="audioWind-value"></output><input id="audioWind" type="range" min="0" max="1" step="0.05" /></label>
        <label class="field">Volume de la forêt <output id="audioForest-value"></output><input id="audioForest" type="range" min="0" max="1" step="0.05" /></label>
        <p id="audio-status" class="hint" role="status">Le son est coupé quand la fenêtre est masquée.</p>
      </section>
      <section id="apparence" class="panel appearance"><div><p class="eyebrow">UNE INTERFACE À VOTRE IMAGE</p><h2>Apparence</h2><p class="intro">Choisissez votre thème d’interface.</p></div><label class="field">Thème<select id="theme"><option value="midnight">Midnight Pine</option><option value="snowlight">Snowlight</option><option value="system">Système</option></select></label></section>
      <section id="backup" class="panel backup-panel">
        <p class="eyebrow">VOS PRÉFÉRENCES</p><h2>Sauvegarde des réglages</h2>
        <p class="intro">Exportez vos préférences ou remplacez-les avec une sauvegarde Winterlight. Les sons restent désactivés au démarrage.</p>
        <button id="export-settings" type="button" class="button secondary">Exporter les réglages</button>
        <label class="field">Restaurer et remplacer les réglages<input id="import-settings" type="file" accept=".json,application/json" /></label>
        <p id="backup-status" class="hint" role="status"></p>
      </section>
      <section id="diagnostics" class="panel backup-panel">
        <p class="eyebrow">ASSISTANCE</p><h2>Journal local</h2>
        <p class="intro">Au maximum 100 événements techniques, sans noms de fichiers ni contenu des réglages. Rien n’est envoyé automatiquement.</p>
        <div class="hero-actions"><button id="export-diagnostics" type="button" class="button secondary">Exporter le journal</button><button id="clear-diagnostics" type="button" class="button secondary">Effacer le journal</button></div>
        <p id="diagnostics-status" class="hint" role="status"></p>
      </section>
      <footer>Winterlight · Prototype en développement <span>Les réglages sont conservés sur cet appareil.</span></footer>
    </div>
  </main>`;

let storage;
try { storage = window.localStorage; } catch { storage = null; }
const diagnostics = new Diagnostics(storage);
diagnostics.record('startup');
let settings = loadSettings(storage);
const $ = id => document.getElementById(id);
let engine;
let audio;
let paused = false;
let previousScene = null;
let favoritesOnly = false;
let previewPausedForWallpaper = false;
let previewOverride = false;
let updateWallpaperControls = () => {};
let syncRevision = 0;
const syncSession = window.__TAURI_INTERNALS__ ? invoke('begin_wallpaper_sync') : null;
const media = matchMedia('(prefers-color-scheme: light)');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const lookKeys = Object.keys(looks.natural);
const renderProfileKeys = ['bloom', 'ao', 'antialias', 'shadowQuality', 'textureQuality'];
const newRanges = ['fireColor', 'moonLight', 'snowSize', 'exposure', 'envIntensity', 'bloomStrength', 'dofAperture', 'colorTemperature', 'saturation', 'contrast', 'vignette', 'grain', 'chromaticAberration'];
const newSelects = [...Object.keys(decorModels), 'treeModel', 'lightColor', 'lightAnimation', 'ornamentPalette', 'skyMood', 'look', 'toneMapping', 'antialias', 'shadowQuality', 'textureQuality'];
const percent = value => `${Math.round(value * 100)} %`;
const signed = (value, warm, cold) => Math.abs(value) < .001 ? 'neutre' : `${value > 0 ? '+' : '−'}${Math.round(Math.abs(value) * 100)} % ${value > 0 ? warm : cold}`;
const formats = {
  fireColor: v => signed(v, 'vif', 'profond'), moonLight: percent, snowSize: percent,
  exposure: v => `× ${v.toFixed(2)}`, envIntensity: percent, bloomStrength: percent, dofAperture: percent,
  colorTemperature: v => signed(v, 'chaud', 'froid'), saturation: percent, contrast: percent,
  vignette: percent, grain: percent, chromaticAberration: percent
};
const labels = { economy: 'Économie', balanced: 'Équilibré', high: 'Élevé', ultra: 'Ultra', custom: 'Personnalisé' };
const scenes = {
  fireplace: { name: 'Cheminée d’hiver', title: 'Au coin du feu', description: 'Un intérieur chaleureux, inspiré de vos ressources.' },
  forest: { name: 'Forêt enchantée', title: 'Sous les aurores', description: 'Une forêt enneigée sous le ciel nocturne.' },
  tree: { name: 'Sapin de Noël', title: 'Au pied du sapin', description: 'Lumières et décorations dans une ambiance chaleureuse.' },
  night: { name: 'Nuit d’hiver', title: 'Sous la lune', description: 'Montagnes enneigées et nuages sous les aurores.' },
  cabin: { name: 'Chalet d’hiver', title: 'Au cœur du chalet', description: 'Un feu chaleureux face à la forêt enneigée.' },
  photo: { name: 'Images d’hiver', title: 'Images d’hiver', description: 'Une image fixe issue de vos ressources.' }
};

function showError(message, code) {
  if (code) diagnostics.record(code);
  $('error').textContent = message; $('error').hidden = false;
}
function updateTheme() {
  document.documentElement.dataset.theme = settings.theme === 'system' ? (media.matches ? 'snowlight' : 'midnight') : settings.theme;
}
function update(save = true) {
  let success = true;
  settings = validateSettings(settings);
  for (const key of ['profile', 'fps', 'scale', 'particles', 'theme', 'fireQuality', 'treeQuality', 'photoIndex', 'fireStrength', 'wind', 'snowSpeed', 'cameraAngle', 'cabinLight', 'fogDensity', 'audioMaster', 'audioFire', 'audioWind', 'audioForest', ...newRanges, ...newSelects]) $(key).value = settings[key];
  for (const key of newRanges) $(`${key}-value`).textContent = formats[key](settings[key]);
  $('bloomStrength').disabled = !settings.bloom;
  $('dofAperture').disabled = !settings.dof;
  for (const key of ['snow', 'fire', 'smoke', 'embers', 'candles', 'lights', 'aurora', 'stars', 'clouds', 'fog', 'landscapeTrees', 'treeMotion', 'treeOrnaments', 'treeSnow', 'treeGifts', 'shadows', 'automatic', 'bloom', 'ao', 'dof']) $(key).checked = settings[key];
  $('fps-value').textContent = `${settings.fps} i/s`;
  $('scale-value').textContent = `${Math.round(settings.scale*100)} %`;
  $('particles-value').textContent = settings.particles;
  $('fireStrength-value').textContent = `${Math.round(settings.fireStrength*100)} %`;
  $('snowSpeed-value').textContent = `${Math.round(settings.snowSpeed*100)} %`;
  $('wind-value').textContent = `${Math.round(settings.wind*100)} %`;
  $('cameraAngle-value').textContent = `${settings.cameraAngle}°`;
  $('cabinLight-value').textContent = `${Math.round(settings.cabinLight*100)} %`;
  $('fogDensity-value').textContent = `${Math.round(settings.fogDensity / .08 * 100)} %`;
  $('fogDensity').disabled = !settings.fog;
  $('automatic-description').textContent = settings.scene === 'photo'
    ? 'Sans effet sur une image fixe.'
    : settings.scene === 'tree'
    ? 'Réduit puis rétablit progressivement la résolution selon la cadence.'
    : 'Réduit la résolution puis les flocons si la cadence reste faible, et les rétablit progressivement.';
  for (const key of ['audioMaster', 'audioFire', 'audioWind', 'audioForest']) $(`${key}-value`).textContent = `${Math.round(settings[key]*100)} %`;
  $('summary-profile').textContent = labels[settings.profile];
  $('summary-scene').textContent = scenes[settings.scene].name;
  const emptyRoom = settings.scene === 'tree' && settings.treeModel === 'none';
  $('scene-title').textContent = emptyRoom ? 'Le salon d’hiver' : scenes[settings.scene].title;
  $('scene-description').textContent = emptyRoom ? 'Une pièce calme, sans sapin d’intérieur.' : scenes[settings.scene].description;
  $('scene').setAttribute('aria-label', `Aperçu 3D : ${scenes[settings.scene].name}`);
  document.querySelectorAll('[data-scene]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.scene === settings.scene)));
  document.querySelectorAll('[data-favorite]').forEach(button => {
    const scene = button.dataset.favorite;
    const favorite = settings.favorites.includes(scene);
    button.setAttribute('aria-pressed', String(favorite));
    button.setAttribute('aria-label', `${favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'} : ${scenes[scene].name}`);
    button.textContent = favorite ? '★ Favori' : '☆ Ajouter aux favoris';
  });
  document.querySelectorAll('[data-scene-card]').forEach(card => { card.hidden = favoritesOnly && !settings.favorites.includes(card.dataset.sceneCard); });
  $('filter-favorites').setAttribute('aria-pressed', String(favoritesOnly));
  $('filter-favorites').textContent = favoritesOnly ? 'Afficher toutes les scènes' : 'Afficher les favoris';
  $('favorites-empty').hidden = !favoritesOnly || settings.favorites.length > 0;
  document.querySelectorAll('[data-fire-only]').forEach(element => { element.hidden = settings.scene !== 'fireplace' && settings.scene !== 'cabin'; });
  document.querySelectorAll('[data-forest-only]').forEach(element => { element.hidden = settings.scene !== 'forest' && settings.scene !== 'night'; });
  document.querySelectorAll('[data-night-only]').forEach(element => { element.hidden = settings.scene !== 'night'; });
  const interior = ['fireplace', 'tree', 'cabin'].includes(settings.scene);
  const hasTree = interior && settings.treeModel !== 'none';
  const hearthAbsent = settings.hearthModel === 'none';
  document.querySelectorAll('[data-hearth]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.hearth === settings.hearthModel)));
  for (const [key, spec] of Object.entries(decorModels)) $(key).closest('label').hidden = !spec.scenes.includes(settings.scene);
  for (const key of ['fire', 'fireStrength', 'fireColor', 'smoke', 'embers', 'candles', 'fireQuality', 'logModel', 'garlandModel']) $(key).disabled = hearthAbsent;
  $('candleModel').disabled = hearthAbsent || !settings.candles;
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
  document.querySelectorAll('[data-sky-scenes]').forEach(element => { element.hidden = !['forest', 'night', 'cabin'].includes(settings.scene); });
  document.querySelectorAll('[data-cabin-only]').forEach(element => { element.hidden = settings.scene !== 'cabin'; });
  document.querySelectorAll('[data-photo-only]').forEach(element => { element.hidden = settings.scene !== 'photo'; });
  document.querySelectorAll('[data-camera-scenes]').forEach(element => { element.hidden = settings.scene === 'photo'; });
  document.querySelectorAll('[data-light-scenes]').forEach(element => { element.hidden = !interior || (settings.scene === 'tree' && !hasTree); });
  document.querySelectorAll('[data-falling-snow-scenes]').forEach(element => { element.hidden = settings.scene === 'tree' || settings.scene === 'photo'; });
  $('previous-scene').disabled = previousScene === null;
  $('summary-render').textContent = `${settings.fps} i/s max · ${Math.round(settings.scale*100)} %`;
  updateTheme();
  try { engine?.apply(settings); }
  catch {
    engine?.dispose(); engine = null; $('pause').disabled = true;
    showError('La scène ne peut pas être chargée. Vos réglages sont conservés ; rechargez la page pour réessayer.', 'render-update-failed');
    success = false;
  }
  audio?.setVolumes({ master: settings.audioMaster, fire: settings.audioFire, wind: settings.audioWind, forest: settings.audioForest });
  if (save && !saveSettings(storage, settings)) {
    showError('Impossible de conserver les réglages sur cet appareil.', 'storage-failed');
    success = false;
  }
  if (window.__TAURI_INTERNALS__) {
    const revision = ++syncRevision, snapshot = JSON.stringify(settings);
    syncSession.then(generation => invoke('sync_wallpaper_settings', { generation, revision, settings: snapshot }))
      .catch(() => showError('La synchronisation du bureau a échoué.', 'render-update-failed'));
  }
  updateWallpaperControls();
  return success;
}
try {
  engine = new Engine($('scene'), settings, message => showError(message, 'render-context-lost'), stats => {
    const cadence = stats.fps === null ? 'Cadence non mesurée' : `Dernière cadence observée : ${Math.round(stats.fps)} i/s`;
    $('stats').textContent = `${cadence} · résolution effective : ${Math.round(stats.scale * 100)} % · flocons : ${stats.particles}.`;
    $('resource-stats').textContent = `Tableaux CPU de neige : ${(stats.snowBytes/1024).toFixed(1)} Kio · matrices CPU du sapin : ${(stats.treeBytes/1024).toFixed(1)} Kio · budget théorique des pixels du feu : ${(stats.firePixelBytes/1024).toFixed(1)} Kio (hors surcharge GPU).`;
  });
  if (reducedMotion.matches) { paused = true; engine.setRunning(false); $('pause').textContent = 'Reprendre l’aperçu'; }
} catch {
  showError('Le rendu 3D ne peut pas démarrer. Vérifiez la disponibilité de WebGL puis rechargez la page.', 'render-start-failed');
  $('pause').disabled = true;
}
update(false);
media.addEventListener('change', updateTheme);
reducedMotion.addEventListener('change', event => {
  if (event.matches && !paused) {
    previewPausedForWallpaper = false;
    paused = true; engine?.setRunning(false); $('pause').textContent = 'Reprendre l’aperçu';
  }
});
$('profile').addEventListener('change', event => {
  const profile = event.target.value;
  settings = { ...settings, profile, ...(profiles[profile] || {}) }; update();
});
function selectScene(scene) {
  if (scene === settings.scene) return;
  previousScene = settings.scene;
  settings = { ...settings, scene };
  diagnostics.record('scene-changed');
  update();
}
document.querySelectorAll('[data-scene]').forEach(button => button.addEventListener('click', () => selectScene(button.dataset.scene)));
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
}));
$('filter-favorites').addEventListener('click', () => { favoritesOnly = !favoritesOnly; update(false); });
$('previous-scene').addEventListener('click', () => { if (previousScene) selectScene(previousScene); });
for (const key of ['fps', 'scale', 'particles']) $(key).addEventListener('input', event => {
  settings = { ...settings, profile: 'custom', [key]: Number(event.target.value) }; update();
});
for (const key of ['fireStrength', 'wind', 'snowSpeed', 'cameraAngle', 'cabinLight', 'fogDensity', 'audioMaster', 'audioFire', 'audioWind', 'audioForest']) $(key).addEventListener('input', event => {
  settings = { ...settings, [key]: Number(event.target.value) }; update();
});
for (const key of ['snow', 'fire', 'smoke', 'embers', 'candles', 'lights', 'aurora', 'stars', 'clouds', 'fog', 'landscapeTrees', 'treeMotion', 'treeOrnaments', 'treeSnow', 'treeGifts', 'shadows', 'automatic']) $(key).addEventListener('change', event => {
  settings = { ...settings, [key]: event.target.checked, ...(key === 'shadows' ? { profile: 'custom' } : {}) }; update();
});
$('theme').addEventListener('change', event => { settings = { ...settings, theme: event.target.value }; update(); });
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
$('look').addEventListener('change', event => {
  const look = event.target.value;
  settings = { ...settings, look, ...(looks[look] || {}) }; update();
});
$('reset-render').addEventListener('click', () => {
  settings = { ...settings, look: 'natural', ...looks.natural, dof: false, envIntensity: 1 }; update();
});
function downloadJson(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('export-diagnostics').addEventListener('click', () => {
  downloadJson(diagnostics.export(), 'winterlight-journal.json');
  $('diagnostics-status').textContent = 'Journal exporté.';
});
$('clear-diagnostics').addEventListener('click', () => {
  $('diagnostics-status').textContent = diagnostics.clear()
    ? 'Journal local effacé.' : 'Journal effacé en mémoire, mais le stockage local est indisponible.';
});
$('export-settings').addEventListener('click', () => {
  downloadJson(exportSettings(settings), 'winterlight-reglages.json');
  $('backup-status').textContent = 'Sauvegarde des réglages exportée.';
});
$('import-settings').addEventListener('change', async event => {
  const input = event.target;
  const file = input.files[0];
  if (!file) return;
  input.disabled = true;
  try {
    if (file.size > 65536) throw new Error('Le fichier dépasse la limite de 64 Ko.');
    const restored = importSettings(await file.text());
    if (restored.scene !== settings.scene) previousScene = settings.scene;
    settings = restored;
    $('backup-status').textContent = update() ? 'Réglages restaurés.' : 'Réglages restaurés, mais leur application ou leur sauvegarde a échoué.';
  } catch (error) {
    diagnostics.record('backup-invalid');
    $('backup-status').textContent = error instanceof SyntaxError
      ? 'Fichier JSON invalide. Les réglages actuels sont inchangés.'
      : `${error.message} Les réglages actuels sont inchangés.`;
  } finally { input.value = ''; input.disabled = false; }
});
$('fireQuality').addEventListener('change', event => { settings = { ...settings, fireQuality: event.target.value, profile: 'custom' }; update(); });
$('treeQuality').addEventListener('change', event => { settings = { ...settings, treeQuality: event.target.value, profile: 'custom' }; update(); });
$('photoIndex').addEventListener('change', event => { settings = { ...settings, photoIndex: Number(event.target.value) }; update(); });
$('pause').addEventListener('click', () => {
  previewPausedForWallpaper = false;
  previewOverride = paused;
  paused = !paused; engine?.setRunning(!paused); $('pause').textContent = paused ? 'Reprendre l’aperçu' : 'Mettre l’aperçu en pause';
});
for (const name of ['fire', 'wind', 'forest']) $(`audio-${name}-enabled`).addEventListener('change', async event => {
  const control = event.target;
  control.disabled = true;
  try {
    if (!audio && control.checked) {
      audio = new AudioEngine(() => { diagnostics.record('audio-failed'); $('audio-status').textContent = 'Le son a été interrompu par le système.'; });
      audio.setVolumes({ master: settings.audioMaster, fire: settings.audioFire, wind: settings.audioWind, forest: settings.audioForest });
    }
    await audio?.setChannel(name, control.checked);
    $('audio-status').textContent = 'Le son est coupé quand la fenêtre est masquée.';
  } catch {
    diagnostics.record('audio-failed');
    control.checked = false;
    $('audio-status').textContent = 'Impossible de démarrer le son. Vérifiez la sortie audio.';
  } finally { control.disabled = false; }
});
window.addEventListener('pagehide', event => { if (!event.persisted) { engine?.dispose(); audio?.dispose(); } });

async function initializeDesktop() {
  let capabilities;
  try {
    capabilities = await invoke('get_desktop_capabilities');
  } catch {
    $('platform-note').textContent = 'Impossible de déterminer les capacités du système.';
    $('wallpaper-status').textContent = 'État indisponible';
    return;
  }
  $('platform-note').textContent = capabilities.reason;
  if (!capabilities.wallpaperSupported) {
    $('wallpaper-status').textContent = `Non disponible · ${capabilities.backend}`;
    return;
  }
  const button = $('wallpaper');
  const pauseButton = $('wallpaper-pause');
  let active = capabilities.wallpaperActive;
  let changing = false;
  button.hidden = false;
  updateWallpaperControls = () => {
    const running = active && !settings.wallpaperPaused && !reducedMotion.matches;
    if (running && !paused && !previewOverride) {
      previewPausedForWallpaper = true;
      paused = true; engine?.setRunning(false); $('pause').textContent = 'Reprendre l’aperçu';
    } else if (!running && previewPausedForWallpaper) {
      previewPausedForWallpaper = false;
      if (!reducedMotion.matches) {
        paused = false; engine?.setRunning(true); $('pause').textContent = 'Mettre l’aperçu en pause';
      }
    }
    if (!running) previewOverride = false;
    button.textContent = active ? 'Désactiver le bureau' : 'Activer sur le bureau';
    pauseButton.hidden = !active;
    pauseButton.disabled = reducedMotion.matches;
    pauseButton.setAttribute('aria-pressed', String(settings.wallpaperPaused));
    pauseButton.textContent = settings.wallpaperPaused ? 'Reprendre le bureau' : 'Mettre le bureau en pause';
    $('wallpaper-status').textContent = !active ? 'Désactivé · expérimental'
      : reducedMotion.matches ? 'En pause · mouvement réduit'
      : settings.wallpaperPaused ? 'En pause · écran principal' : 'Actif · écran principal';
  };
  updateWallpaperControls();
  reducedMotion.addEventListener('change', updateWallpaperControls);
  pauseButton.addEventListener('click', () => {
    const next = validateSettings({ ...settings, wallpaperPaused: !settings.wallpaperPaused });
    if (!saveSettings(storage, next)) {
      showError('Impossible de modifier la pause du bureau : le stockage est indisponible.', 'storage-failed');
      return;
    }
    settings = next;
    update(false);
  });
  button.addEventListener('click', async () => {
    changing = true;
    button.disabled = true;
    try {
      active = await invoke('set_wallpaper', { enabled: !active });
      updateWallpaperControls();
    } catch (error) {
      showError(`Fond d’écran indisponible : ${String(error)}`, 'wallpaper-failed');
    } finally { changing = false; button.disabled = false; }
  });
  window.addEventListener('focus', async () => {
    if (changing) return;
    try {
      const current = await invoke('get_desktop_capabilities');
      if (!changing) { active = current.wallpaperActive; updateWallpaperControls(); }
    } catch {
      showError('Impossible de vérifier l’état du bureau.', 'wallpaper-failed');
    }
  });
}
if (window.__TAURI_INTERNALS__) initializeDesktop();
