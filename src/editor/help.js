// Aide intégrée de l'éditeur : panneau d'aide (bouton « ? » ou F1), surimpression des raccourcis
// (touche « ? ») et visite guidée au premier lancement (relançable depuis l'aide).
//   const help = mountHelp(ui);  help.open('scene'); help.shortcuts(); help.tour();
// Le contenu reprend docs/editeur.md : le tenir à jour en même temps.
import { icon } from './icons.js';
import { el } from './fields.js';
import { t } from '../i18n.js';
import { keyLabel } from './key-labels.js';

const TOUR_KEY = 'winterlight.editor.tour';

// Raccourcis : [touches, effet]. Les touches séparées par « / » sont des alternatives.
export // Les pictogrammes insérés dans le texte d'aide.
const svg = name => icon(name, 14).outerHTML;

const SHORTCUTS = [
  ['Scène : sélection', [
    ['Clic', 'Sélectionner un objet (dans la vue ou la hiérarchie)'],
    ['Maj+clic', 'Ajouter ou retirer de la sélection'],
    ['Alt+clic', 'Choisir la pièce exacte plutôt que l’objet entier'],
    ['Ctrl+A', 'Sélectionner tous les éléments ajoutés'],
    ['Échap', 'Désélectionner'],
    ['F', 'Cadrer la sélection (double-clic dans la hiérarchie)'],
    ['H', 'Masquer ou afficher la sélection']]],
  ['Scène : modifier', [
    ['G / W', 'Poignée : déplacer'],
    ['R / E', 'Poignée : tourner'],
    ['S', 'Poignée : mettre à l’échelle'],
    ['Ctrl+D', 'Dupliquer'],
    ['Ctrl+C / X / V', 'Copier, couper, coller'],
    ['Ctrl+G / Ctrl+Maj+G', 'Grouper, dégrouper'],
    ['L', 'Verrouiller / déverrouiller'],
    ['Suppr', 'Supprimer (un objet de base est masqué, rétablissable)'],
    ['Ctrl+Z', 'Annuler'],
    ['Ctrl+Maj+Z / Ctrl+Y', 'Rétablir'],
    ['Ctrl+S', 'Enregistrer la scène (ou le modèle dans l’atelier des modèles)']]],
  ['Vue 3D', [
    ['Glisser', 'Tourner autour du point visé'],
    ['Clic droit + glisser', 'Déplacer la vue'],
    ['Molette', 'Zoomer'],
    ['Deux doigts', 'Trackpad : tourner (avec Maj : déplacer)'],
    ['Pincer', 'Trackpad : zoomer'],
    ['Clic droit', 'Menu d’actions de l’objet'],
    ['P', 'Voir depuis la caméra du précalcul (et revenir)']]],
  ['Atelier des modèles', [
    ['M', 'Ouvrir ou fermer l’atelier des modèles'],
    ['Ctrl+Z / Ctrl+Maj+Z', 'Annuler, rétablir dans l’atelier'],
    ['↑ ↓ (liste)', 'Modèle précédent, suivant'],
    ['Double-clic (aperçu)', 'Recadrer'],
    ['Glisser un point', 'Silhouette : changer le rayon'],
    ['Double-clic / clic droit', 'Silhouette : ajouter / retirer un point'],
    ['↑ ↓ puis ← → (Maj : ×5)', 'Silhouette : choisir un point puis l’ajuster'],
    ['Suppr', 'Silhouette : retirer le point choisi']]],
  ['Fenêtre', [
    ['?', 'Afficher ces raccourcis'],
    ['F1', 'Ouvrir l’aide'],
    ['Glisser un séparateur', 'Élargir une colonne (double-clic : largeur par défaut)'],
    ['Ctrl+K', 'Palette de commandes'],
    ['Ctrl+O', 'Mes scènes'],
    ['[ / ]', 'Masquer ou afficher la bibliothèque, l’inspecteur']]]
];

const kbd = keys => keys.split(/( \/ |\+| puis )/).map(part => /^( \/ |\+| puis )$/.test(part) ? part : `<kbd>${keyLabel(t(part))}</kbd>`).join('');
const shortcutTable = groups => groups.map(([title, rows]) => `<h4>${t(title)}</h4><dl class="eh-keys">${rows.map(([keys, what]) => `<dt>${kbd(keys)}</dt><dd>${t(what)}</dd>`).join('')}</dl>`).join('');

// Sections du panneau d'aide : [id, titre, HTML]. Contenu statique, rédigé ici (aucune donnée externe).
export const SECTIONS = [
  ['start', 'Prise en main', `
<p>L’éditeur compose les fonds d’écran de Winterlight sans toucher au code. Dans l’application installée, certaines fonctions (assistant, photos, modèles en ligne) sont absentes.</p>
<p>La fenêtre a trois espaces de travail, ouverts depuis la bande de gauche ou « ⋯ » (<b>Tracé photo</b>, expérimental, n’existe qu’en développement) :</p>
<ul><li><b>Scène</b> : à gauche la <b>bibliothèque</b> (ajouter des éléments) et la <b>hiérarchie</b> (ce que contient la scène), au centre la <b>vue 3D</b> rendue par le moteur de l’application, à droite l’<b>inspecteur</b>.</li>
<li><b>Atelier des modèles</b> (touche <kbd>M</kbd>) : sapins, cheminée, bougies, sols, murs, plinthes… créés sans code, réutilisables dans toutes les scènes.</li></ul>
<p>Les colonnes s’élargissent en glissant leur bord (double-clic : largeur par défaut) ; la largeur est mémorisée. La vue 3D affiche ce que l’application affichera : « Aperçu final » donne la qualité du précalcul, plus lente.</p>`],
  ['scene', 'Scènes et éléments', `
<p>Cliquez le nom de la scène dans la barre (<kbd>Ctrl+O</kbd>) pour ouvrir, renommer, dupliquer ou supprimer : les ambiances et les décors 3D existants sont modifiables. Le fichier <code>content/scenes/&lt;id&gt;.json</code> ne contient que les <b>différences</b> avec la scène procédurale d’origine, qui reste intacte :</p>
<ul><li><b>éléments ajoutés</b> depuis la bibliothèque : sapin décoré, cadeau, bougie, lumière, forme simple, modèle 3D, et pour l’extérieur traces dans la neige, congère, bonhomme de neige, lanterne, tas de bûches, luge ;</li>
<li><b>objets de base masqués</b> (<code>remove</code>) : œil de la hiérarchie, touche H ou Suppr ;</li>
<li><b>objets de base déplacés</b> (<code>overrides</code>) : poignée dans la vue ; « Rétablir la position d’origine » annule.</li></ul>
<p><b>Disperser…</b> place d’un coup de nombreux éléments tous différents (graine par élément) dans une zone rectangulaire ou circulaire, avec un espacement minimal.</p>
<p>La bande de gauche ouvre une rubrique à la fois (Ajouter, Guirlandes, Météo, Lumière, Objets, Ateliers) ; un second clic la referme. Dans Ajouter, cliquez une image ou glissez-la dans la vue ; la recherche trouve tous les modèles. Un clic droit sur un objet ouvre ses actions. <b>Bibliothèque de modèles…</b> propose plus de 1 700 modèles prêts à poser en 17 catégories, avec vignette et recherche : des formes déclinées en bois, couleurs et métaux, qui se règlent ensuite comme tout autre élément.</p>
<p>La hiérarchie regroupe les objets nommés <code>famille:variante</code> ; ${svg('chevronRight')} déplie les sous-objets. <b>⋯ → Nouvelle scène</b> crée une scène à partir de <code>fireplace</code>, <code>forest</code>, <code>tree</code>, <code>night</code>, <code>cabin</code> ou <code>empty</code> (aussi : <code>npm run new-scene -- &lt;id&gt; --base empty</code>).</p>
<p><b>Historique</b> revient à une action précédente ou restaure une version enregistrée (fichiers dans <code>.winterlight/versions/</code>, hors git, 50 par scène). <b>Labo</b> permet d’essayer sans rien enregistrer, puis de garder ou de jeter.</p>
<p>Un fichier invalide est refusé à l’enregistrement avec la liste des erreurs. Paramètres, bornes et valeurs par défaut : <code>src/scene-data.js</code>.</p>`],
  ['gizmo', 'Poignée et raccourcis', `
<p>La poignée de la vue déplace (G), tourne (R) ou met à l’échelle (S) la sélection ; les boutons de la barre font de même. <b>Aimanter</b> arrondit à 5 cm et 15°. Avec plusieurs objets sélectionnés (Maj+clic), la poignée agit sur le groupe autour de son centre. Un élément ne descend pas sous le sol (les lumières si).</p>
<p>L’inspecteur donne les valeurs exactes : position, rotation en degrés, échelle, puis les paramètres propres à l’élément. Un ${svg('reset')} ramène un champ à sa valeur par défaut ; un double-clic sur un curseur fait de même.</p>
${shortcutTable(SHORTCUTS.slice(0, 3))}`],
  ['render', 'Rendu et personnalisation', `
<p>La barre posée sur la vue 3D règle <b>l’aperçu</b> sans toucher à la scène ni au précalcul.</p>
<ul><li><b>Rendu</b> : préréglages Économe, Équilibré, Aperçu final, Maximal, puis résolution, images par seconde, ombres, anticrénelage, occlusion ambiante, halo, textures, détail des sapins et du feu, flocons ; <b>Ralentir au repos</b> et <b>Statistiques</b>. La cadence et la définition ne dépassent jamais celles de l’écran.</li>
<li><b>Mode d’affichage</b> : rendu, argile, fil de fer, normales. <b>Vue</b> : face, côtés, dessus, trois quarts.</li>
<li><b>${svg('pause')}</b> fige l’animation, <b>${svg('download')}</b> enregistre l’image de la vue, <b>${svg('panelLeft')} ${svg('panelRight')}</b> masquent les panneaux.</li>
<li><b>${svg('settings')} Préférences</b> : thème, couleur d’accent, densité, taille du texte, grille, poignée, guides, cadre de diffusion, champ de vision, pas d’aimantation.</li>
<li><b>Ctrl+K</b> : toutes les commandes, les éléments et les scènes, à la recherche.</li></ul>`],
  ['ambiance', 'Ambiance et caméra du précalcul', `
<p>Sans sélection (Échap), l’inspecteur affiche la scène : nom, <b>caméra du précalcul</b> et <b>ambiance</b> (ciel, étalonnage, exposition, neige, vent, brume, guirlandes, décorations du sapin, feu, clair de lune…). Une valeur propre à la scène est marquée ${svg('reset')}.</p>
<p>Les fonds sont précalculés depuis une <b>caméra fixe</b>. Placez la vue libre comme vous le souhaitez puis cliquez <b>Utiliser la vue actuelle</b>. <b>Caméra du précalcul</b> (touche P) montre exactement le cadrage livré, sans poignées.</p>`],
  ['workshops', 'Atelier des modèles', `
<p>L’onglet <b>Atelier des modèles</b> (touche <kbd>M</kbd>) liste à gauche toutes les familles, groupées par catégorie (Cheminée, Pièce, Sapin, Ciel, Extérieur) ; la barre de recherche filtre la liste (sans tenir compte des accents). À droite s’ouvre l’atelier de la famille choisie. Un modèle enregistré est aussitôt proposé dans les scènes.</p>
<ul><li><b>Sapins</b> (<code>content/trees/&lt;id&gt;.json</code>) : essence, pied, étages, retombée, volume, aiguilles, teinte… La <b>silhouette</b> se dessine point par point (rayon de la couronne du pied à la pointe) : glisser un point, double-clic pour en ajouter, clic droit pour en retirer, formes prédéfinies (Cône, Colonne, Étages, Ogive), <b>Adoucir</b>, <b>Symétrie</b> (deux moitiés ou demi-silhouette agrandie), <b>Grille</b>, panneau du point choisi (rayon exact).</li>
<li><b>Décors</b> (<code>content/components/&lt;famille&gt;/&lt;id&gt;.json</code>) : cheminée, feu, neige, nuages, aurore, bougies, guirlande, bûches, cadeaux, tapis… Choisissez la famille, un modèle de base intégré, puis ajustez ses paramètres ; « Tout à neutre » revient au modèle de base. L’aperçu montre le décor dans une scène qui l’utilise.</li></ul>
<p>Dans les deux ateliers : <b>Avant / après</b> affiche la version de référence pour comparer, <b>Varier</b> tire une variante plausible, <b>Recadrer</b> recentre l’aperçu, annuler/rétablir (Ctrl+Z) sont propres à l’atelier. Nouveau, Dupliquer, Renommer ; un modèle intégré modifié peut être rétabli. Un point signale un modèle non enregistré.</p>`],
  ['models', 'Importer un modèle 3D', `
<p>Déposez un <code>.glb</code> (recommandé : un seul fichier, textures incluses) ou un <code>.gltf</code> dans la vue, ou cliquez <b>Importer des modèles…</b> (plusieurs fichiers à la fois : <kbd>Cmd</kbd>/<kbd>Ctrl</kbd> ou <kbd>Maj</kbd> dans le sélecteur). Chaque fichier est copié dans <code>content/models/</code> sous un nom assaini (64 Mio au plus) ; les modèles sont posés côte à côte au centre de la vue et sélectionnés ensemble ; les modèles déjà importés s’ajoutent depuis la bibliothèque.</p>
<p>Les ombres sont activées. <b>Remplacer le matériau</b> applique une couleur, une rugosité, une émission ou une texture procédurale de l’application. Un <code>.gltf</code> qui référence des fichiers externes ne fonctionne qu’en développement : convertissez-le en <code>.glb</code> pour le livrer.</p>`],
  ['bake', 'Précalcul et file planifiée', `
<p>L’application diffuse des boucles vidéo <b>précalculées</b> depuis la caméra fixe de chaque scène. <b>Précalculer</b> enregistre la scène puis lance <code>node tools/bake.mjs --variants &lt;id&gt; --gpu</code> en priorité basse. Le panneau <b>Précalcul</b> s’ouvre à droite : étape, progression, temps restant estimé, <b>Annuler</b> et journal (déplié en cas d’échec). L’onglet <b>État des boucles</b> liste les variantes à jour, périmées ou absentes ; <b>File planifiée</b> gère la file ci-dessous.</p>
<p>La <b>file planifiée</b> (<code>tools/bake-queue.mjs</code>) précalcule plus tard, par exemple la nuit : plage horaire, pause sur batterie ou quand la machine est utilisée, arrêt hors plage. Le précalcul est incrémental : un élément arrêté reprend où il en était.</p>
<pre>npm run bake -- --variants tree     # une scène
npm run bake -- --stale             # ce qui est à refaire
npm run bake:pull                   # boucles publiées par la CI (gh connecté)</pre>
<p>Une boucle devient périmée quand la scène, ses modèles ou le code de rendu changent (<code>npm run bake -- --hash</code>).</p>`],
  ['library', 'Bibliothèque GitHub', `
<p>À ne pas confondre avec la bibliothèque d’éléments de la colonne de gauche : la <b>bibliothèque GitHub</b> partage une scène terminée avec d’autres personnes, sous forme de <i>release</i> d’un dépôt dédié (scène, modèles, sapins et boucle précalculée, empreintes sha256 vérifiées à l’installation). Tout passe par GitHub CLI (<code>gh auth login</code>) : aucun mot de passe n’est stocké.</p>
<pre>node tools/library.mjs auth
node tools/library.mjs publish &lt;scène&gt; --notes "…"
node tools/library.mjs list
node tools/library.mjs install &lt;étiquette&gt; [--overwrite]</pre>
<p><b>Bibliothèque partagée</b> : fond personnalisé ouvert, Échap, section <b>Partager</b> → <b>Proposer à la bibliothèque…</b>. Règles à accepter, licence CC-BY ou CC0, contrôles automatiques, puis examen avant publication (<code>docs/regles-bibliotheque.md</code>).</p>
<p>La boucle doit être précalculée et à jour sur votre ordinateur avant la publication. Guide complet : <code>docs/bibliotheque.md</code>.</p>`],
  ['publish', 'Publication', `
<p>Les fichiers de <code>content/</code> (scènes, sapins, décors, modèles) sont versionnés : commitez-les pour les livrer. Le build local précalcule les variantes manquantes du catalogue <code>content/bake-catalog.json</code> ; le build de la CI ne précalcule jamais et échoue si une boucle manque ou est périmée.</p>
<ol><li>Si le rendu ou le contenu a changé : workflow GitHub <b>Précalcul</b> (Actions → Précalcul → Run workflow).</li>
<li><code>npm run release -- &lt;version&gt;</code> sur <code>main</code> : version alignée, tests, étiquette, envoi.</li>
<li>Le workflow <b>Publication</b> construit et publie les installateurs signés.</li></ol>
<p>Détails : README, sections « Mode photographique » et « Installateurs et mises à jour ».</p>`],
  ['keys', 'Tous les raccourcis', shortcutTable(SHORTCUTS)]
];

// Étapes de la visite guidée : [sélecteur de la zone, titre, texte].
const TOUR = [
  ['.ed-left', 'Bibliothèque', 'La bande ouvre une rubrique à la fois. Dans Ajouter, cliquez une image ou glissez-la dans la vue ; Objets liste ce que contient la scène ; Ateliers fabrique maisons, meubles et objets.'],
  ['.ed-view', 'Vue 3D', 'Le rendu de l’application. Clic : sélectionner · glisser : tourner · clic droit : déplacer · molette : zoom. Glissez l’objet choisi pour le déplacer (Maj : en hauteur) ; l’anneau au sol le tourne, la boule au-dessus l’agrandit ; Échap annule le geste.'],
  ['.ed-right', 'Inspecteur', 'Les réglages exacts de la sélection. Sans sélection (Échap) : l’ambiance de la scène et sa caméra du précalcul.'],
  ['.ed-rail [data-rail=workshops]', 'Ateliers', 'Toutes les familles du décor et les sapins : dessinez la silhouette d’un sapin, réglez une cheminée, des bougies ou un sol, comparez avec Avant / après.'],
  ['#ed-scenes', 'Vos scènes', 'Le nom de la scène ouvre toutes les autres, en vignettes. « ⋯ » part de zéro, d’une photo ou importe une scène.'],
  ['#ed-more', 'Précalculer et le reste', 'L’application diffuse des boucles vidéo précalculées depuis la caméra fixe : « ⋯ » prépare celle de la scène ouverte, et réunit l’historique, l’import et les outils.'],
  ['#ed-save', 'Enregistrer', 'Enregistre la scène dans content/scenes/ (Ctrl+S). « ⋯ → Aide » rouvre cette aide ; la touche « ? » affiche les raccourcis.']
];

// Visites propres à un atelier, rejouables depuis l'aide (atelier des modèles) ou son en-tête (maison).
const WORKSHOP_TOUR = [
  ['.ed-trees .te-side', 'Familles et modèles', 'Choisissez une famille (sapins, cheminée, bougies, sols…) puis un modèle à copier ou à modifier.'],
  ['.ed-trees .te-stage, .ed-trees canvas', 'Aperçu', 'La vue tourne à la souris ou à deux doigts. Double-clic : recadrer.'],
  ['.ed-trees .te-inspector', 'Réglages', 'Chaque valeur change l’aperçu en direct. « Enregistrer » rend le modèle disponible dans toutes les scènes.']
];
const HOUSE_TOUR = [
  ['.hb-left', 'Modèles et parties', 'Partez d’un modèle, puis réglez volumes, matières et décor. « Photos et IA » propose une maison d’après vos photos.'],
  ['.hb-facade', 'La façade', 'Choisissez un outil au-dessus, puis cliquez la façade pour poser fenêtres, portes et guirlandes. Faites-les glisser pour les déplacer.'],
  ['.hb-view', 'La maison en volume', 'Le résultat, à tourner librement.'],
  ['.hb-side', 'L’élément choisi', 'Ses dimensions, sa couleur et sa suppression.']
];

const storage = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* stockage indisponible : la visite reviendra */ } }
};

export function mountHelp(ui) {
  // --- Panneau d'aide -------------------------------------------------------------------------
  const nav = el('nav', { className: 'eh-nav', ariaLabel: t('Sections de l’aide') });
  const content = el('div', { className: 'eh-content', tabIndex: -1 });
  const close = el('button', { type: 'button', className: 'eh-close', title: t('Fermer (Échap)'), ariaLabel: t('Fermer') }, icon('close'));
  const keysButton = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Raccourcis'), title: t('Raccourcis clavier (?)') });
  const tourButton = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Visite guidée') });
  const stepsButton = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Premiers pas') });
  const panel = el('dialog', { className: 'eh-dialog', ariaLabel: t('Aide de l’éditeur') },
    el('header', { className: 'eh-head' }, el('h2', { textContent: t('Aide de l’éditeur') }), el('span', { className: 'eh-head-actions' }, keysButton, stepsButton, tourButton, close)),
    el('div', { className: 'eh-body' }, nav, content));
  const links = SECTIONS.map(([id, title]) => {
    const link = el('button', { type: 'button', className: 'eh-link', textContent: t(title) });
    link.dataset.section = id;
    link.addEventListener('click', () => show(id));
    return link;
  });
  nav.append(...links);
  function show(id) {
    const [, title, html] = SECTIONS.find(section => section[0] === id) ?? SECTIONS[0];
    content.innerHTML = `<h3>${t(title)}</h3>${id === 'keys' ? shortcutTable(SHORTCUTS) : html}`;
    content.scrollTop = 0;
    links.forEach(link => link.setAttribute('aria-current', String(link.dataset.section === id)));
  }
  const open = (id = 'start') => { closeAll(); show(id); panel.showModal(); content.focus(); };
  close.addEventListener('click', () => panel.close());
  keysButton.addEventListener('click', () => shortcuts());
  tourButton.addEventListener('click', () => tour());
  panel.addEventListener('click', event => { if (event.target === panel) panel.close(); }); // clic sur le fond

  // --- Surimpression des raccourcis ------------------------------------------------------------
  const keysClose = el('button', { type: 'button', className: 'eh-close', title: t('Fermer (Échap ou ?)'), ariaLabel: t('Fermer') }, icon('close'));
  const keys = el('dialog', { className: 'eh-dialog eh-keys-dialog', ariaLabel: t('Raccourcis clavier') },
    el('header', { className: 'eh-head' }, el('h2', { textContent: t('Raccourcis clavier') }), keysClose),
    el('div', { className: 'eh-keys-grid', innerHTML: SHORTCUTS.map(([title, rows]) => `<section>${shortcutTable([[title, rows]])}</section>`).join('') }));
  keysClose.addEventListener('click', () => keys.close());
  keys.addEventListener('click', event => { if (event.target === keys) keys.close(); });
  const shortcuts = () => { if (keys.open) { keys.close(); return; } closeAll(); keys.showModal(); };

  // --- Visite guidée ---------------------------------------------------------------------------
  const spot = el('div', { className: 'eh-spot' });
  const cardTitle = el('h3'), cardText = el('p'), cardStep = el('small');
  const prev = el('button', { type: 'button', className: 'ed-button secondary', textContent: t('Précédent') });
  const next = el('button', { type: 'button', className: 'ed-button primary', textContent: t('Suivant') });
  const skip = el('button', { type: 'button', className: 'eh-skip', textContent: t('Passer la visite') });
  const card = el('div', { className: 'eh-card', role: 'dialog', ariaLabel: t('Visite guidée') }, cardStep, cardTitle, cardText,
    el('div', { className: 'eh-card-actions' }, skip, el('span', { className: 'eh-card-nav' }, prev, next)));
  const layer = el('div', { className: 'eh-tour', hidden: true }, spot, card);
  let step = -1, steps = TOUR;
  function place() {
    if (step < 0) return;
    const target = document.querySelector(steps[step][0]);
    const rect = target?.getBoundingClientRect();
    const pad = 6, gap = 14, vw = innerWidth, vh = innerHeight;
    const box = rect && rect.width ? { left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }
      : { left: vw / 2, top: vh / 2, width: 0, height: 0 };
    Object.assign(spot.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
    const cw = card.offsetWidth, ch = card.offsetHeight;
    // À droite de la zone, sinon à gauche, sinon dessous, sinon dessus ; toujours dans la fenêtre.
    let left, top;
    if (box.left + box.width + gap + cw <= vw - 16) { left = box.left + box.width + gap; top = box.top; }
    else if (box.left - gap - cw >= 16) { left = box.left - gap - cw; top = box.top; }
    else if (box.top + box.height + gap + ch <= vh - 16) { left = box.left; top = box.top + box.height + gap; }
    else { left = box.left; top = box.top - gap - ch; }
    if (box.height > vh * .5 && left !== box.left) top = box.top + Math.min(80, box.height / 4);
    card.style.left = `${Math.max(16, Math.min(vw - cw - 16, left))}px`;
    card.style.top = `${Math.max(16, Math.min(vh - ch - 16, top))}px`;
  }
  function go(index) {
    step = index;
    const [, title, text] = steps[step];
    cardStep.textContent = t('Étape {step} sur {total}', { step: step + 1, total: steps.length });
    cardTitle.textContent = t(title); cardText.textContent = t(text);
    prev.disabled = step === 0;
    next.textContent = step === steps.length - 1 ? t('Terminer') : t('Suivant');
    place();
    next.focus();
  }
  function endTour() {
    if (step < 0) return;
    step = -1; layer.hidden = true;
    if (layer.parentElement !== ui.root) ui.root.append(layer);
    storage.set(TOUR_KEY, 'done');
  }
  // which : 'house' (dans sa fenêtre, host) ; sans argument, la visite de l'onglet affiché.
  function tour(which, host) {
    closeAll();
    const workshop = ui.root.classList.contains('trees-mode');
    steps = which === 'house' ? HOUSE_TOUR : workshop ? WORKSHOP_TOUR : TOUR;
    if (ui.root.classList.contains('previewing')) ui.preview?.click();
    // Une fenêtre modale recouvre la page : la visite s'affiche à l'intérieur.
    (host ?? ui.root).append(layer);
    layer.hidden = false;
    go(0);
  }
  prev.addEventListener('click', () => go(Math.max(0, step - 1)));
  next.addEventListener('click', () => (step === steps.length - 1 ? endTour() : go(step + 1)));
  skip.addEventListener('click', endTour);
  addEventListener('resize', place);
  new ResizeObserver(place).observe(ui.root);

  function closeAll() {
    if (panel.open) panel.close();
    if (keys.open) keys.close();
    endTour();
  }

  // --- Clavier ----------------------------------------------------------------------------------
  // Écouteur en capture, posé avant ceux de main.js et shell.js : quand l'aide, les raccourcis ou la
  // visite sont affichés, aucune touche ne part vers la scène (H, G, Suppr…).
  addEventListener('keydown', event => {
    const typing = /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName);
    const busy = panel.open || keys.open || step >= 0;
    if (event.key === 'F1') { event.preventDefault(); event.stopImmediatePropagation(); if (panel.open) panel.close(); else open(); return; }
    if (event.key === '?' && !typing && !event.ctrlKey && !event.metaKey && (busy || !document.querySelector('dialog[open]'))) {
      event.preventDefault(); event.stopImmediatePropagation(); shortcuts(); return;
    }
    if (!busy) return;
    if (step >= 0) {
      if (event.key === 'Escape') endTour();
      else if (event.key === 'ArrowRight') next.click();
      else if (event.key === 'ArrowLeft' && step > 0) prev.click();
      else if (event.key === 'Enter' || event.key === ' ' || event.key === 'Tab') return; // boutons de la carte
      event.preventDefault(); event.stopImmediatePropagation();
      return;
    }
    // Dialogues : aucune touche ne part vers la scène ; leurs actions par défaut (Échap ferme,
    // Tab et Entrée pour les boutons) restent celles du navigateur.
    event.stopImmediatePropagation();
  }, { capture: true });

  ui.root.append(panel, keys, layer);
  // Premier lancement : visite après le chargement de la scène (jamais sous automatisation : tests e2e).
  const firstRun = !storage.get(TOUR_KEY) && !navigator.webdriver;
  const api = { steps: null };
  stepsButton.addEventListener('click', () => { panel.close(); api.steps?.(); });
  return Object.assign(api, { open, shortcuts, tour, startIfFirstRun: () => { if (firstRun && step < 0 && !document.querySelector('dialog[open]')) tour(); } });
}
