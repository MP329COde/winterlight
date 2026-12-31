#!/usr/bin/env node
// Construit le site (site/ → dossier de sortie) : insère l'en-tête, le pied de page et les
// icônes communs (marqueurs <!--#header page--> et <!--#footer-->), puis construit la démo :
// l'application web elle-même (vite build, chemins relatifs) servie sous demo/.
//   node tools/build-site.mjs [dossier]      (défaut : dist-site)
//   node tools/build-site.mjs --no-demo      sans reconstruire la démo
import { spawnSync } from 'node:child_process';
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { loadSiteDictionaries, siteStrings } from './site-strings.mjs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const out = resolve(root, args.find(a => !a.startsWith('--')) ?? 'dist-site');
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
// Adresse publique du site (GitHub Pages, sous-dossier du dépôt) : URL absolues des métadonnées et de la page 404.
const SITE = 'https://mp329code.github.io/winterlight-releases/';

const PAGES = [
  ['accueil', 'index.html', 'Accueil'],
  ['scenes', 'scenes.html', 'Scènes'],
  ['personnaliser', 'personnaliser.html', 'Personnaliser'],
  ['developpeurs', 'developpeurs.html', 'Développeurs'],
  ['installer', 'installer.html', 'Installer'],
  ['demo', 'demo/', 'Essayer']
];

// Scènes de la galerie (médias produits par tools/site-media.mjs) : nom, catégorie, filtres.
const SCENES = [
  ['fireplace', 'Cheminée d’hiver', 'Ambiance', 'interieur feu'], ['forest', 'Forêt enchantée', 'Ambiance', 'exterieur aurore'],
  ['tree', 'Au pied du sapin', 'Ambiance', 'interieur'], ['night', 'Nuit d’hiver', 'Ambiance', 'exterieur aurore'],
  ['cabin', 'Chalet', 'Ambiance', 'interieur feu'],
  ['photo-00', 'Refuge dans la forêt', 'Décor', 'exterieur'], ['photo-01', 'Balcon au crépuscule', 'Décor', 'terrasse exterieur'],
  ['photo-02', 'Jardin d’hiver vitré', 'Décor', 'interieur feu'], ['photo-03', 'Grand salon alpin', 'Décor', 'interieur feu'],
  ['photo-04', 'Chalet illuminé', 'Décor', 'exterieur'], ['photo-05', 'Sentier des lanternes', 'Décor', 'exterieur'],
  ['photo-06', 'Village de Noël', 'Décor', 'exterieur aurore'], ['photo-07', 'Salon au coin du feu', 'Décor', 'interieur feu'],
  ['photo-08', 'Terrasse panoramique', 'Décor', 'terrasse exterieur'], ['photo-09', 'Refuge au bord du lac', 'Décor', 'exterieur'],
  ['photo-10', 'Table de fête', 'Décor', 'interieur feu'], ['photo-11', 'Chambre sous les combles', 'Décor', 'interieur'],
  ['photo-12', 'Salon face aux sapins', 'Décor', 'interieur feu'], ['photo-13', 'Balcon des sommets', 'Décor', 'terrasse exterieur'],
  ['photo-14', 'Porche des guirlandes', 'Décor', 'terrasse exterieur aurore'], ['photo-15', 'Chalet sous les étoiles', 'Décor', 'exterieur aurore']
];
const marquee = SCENES.filter((_, i) => i % 2 === 0 || i < 5).map(([id, name]) =>
  `<figure class="scene-card"><img src="media/scenes/${id}.webp" alt="" loading="lazy" width="1280" height="720"><figcaption><strong>${name}</strong></figcaption></figure>`).join('');
const gallery = SCENES.map(([id, name, kind, tags], i) =>
  `<figure class="scene-card${i === 0 ? ' wide' : ''}" data-video="media/scenes/${id}.mp4" data-name="${name}" data-meta="${kind} · boucle 2560 × 1440" data-tags="${tags}">
  <img src="media/scenes/${id}.webp" alt="${name}" loading="${i < 6 ? 'eager' : 'lazy'}" width="1280" height="720"><video muted loop playsinline preload="none" aria-hidden="true"></video>
  <figcaption><strong>${name}</strong><span>${kind}</span></figcaption><button type="button" aria-label="Voir ${name} en mouvement"></button></figure>`).join('\n');

const ICONS = {
  snow: '<path d="M12 2v20M4.9 6l14.2 12M4.9 18 19.1 6M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5"/>',
  download: '<path d="M12 3v12m0 0-5-5m5 5 5-5M4 19h16"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  left: '<path d="m15 5-7 7 7 7"/>', right: '<path d="m9 5 7 7-7 7"/>',
  fire: '<path d="M12 21c-4 0-6.5-2.6-6.5-6 0-3.8 3.3-5.6 3.8-9.5 2.3 1.6 3.4 3.6 3.2 6 1-.6 1.7-1.7 2-3 1.7 1.6 3 3.9 3 6.5 0 3.4-2.5 6-5.5 6z"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.3 0 2-.8 2-1.8 0-1.3-1.2-1.7-1.2-2.9 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.2 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6"/>',
  battery: '<rect x="3" y="7" width="16" height="10" rx="2"/><path d="M21 11v2M7 10v4M11 10v4"/>',
  shield: '<path d="M12 3 5 6v5c0 4.5 3 8.2 7 10 4-1.8 7-5.5 7-10V6z"/><path d="m9 12 2 2 4-4"/>',
  code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>',
  flask: '<path d="M9 3h6M10 3v6l-5.5 9.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7.5 15h9"/>',
  github: '<path d="M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  tree: '<path d="M12 2 6 10h3l-4 6h5v5h4v-5h5l-4-6h3z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z"/>',
  auto: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" stroke="none"/>',
  sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>'
};
const sprite = `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${Object.entries(ICONS).map(([k, v]) =>
  `<symbol id="i-${k}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${v}</symbol>`).join('')}</svg>`;

const LANGS = [['fr', 'Français'], ['en', 'English'], ['es', 'Español'], ['de', 'Deutsch'], ['it', 'Italiano'], ['pt', 'Português'], ['zh', '中文'], ['ja', '日本語']];
// Thème appliqué avant le premier affichage (pas d'éclair clair/sombre) : choix mémorisé, sinon réglage du système.
const THEME_SCRIPT = `<script>(function(){try{var c=localStorage.getItem('winterlight.site.theme'),d=document.documentElement;if(c!=='light'&&c!=='dark')c='auto';var t=c==='auto'?(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):c;d.dataset.theme=t;d.dataset.themeChoice=c;var m=document.querySelector('meta[name=theme-color]');if(m)m.content=t==='light'?'#f6f3ea':'#071713'}catch(e){}})()</script>`;

const header = (page, prefix) => `${sprite}
<a class="skip" href="#contenu">Aller au contenu</a>
<canvas id="snow" aria-hidden="true"></canvas>
<header class="top${page === 'accueil' ? '' : ' solid'}">
  <a class="brand" href="${prefix}index.html"><img src="${prefix}media/mark.svg" alt="" width="30" height="30">Winterlight</a>
  <nav id="menu" aria-label="Pages">
    ${PAGES.slice(1).map(([id, href, label]) => `<a href="${prefix}${href}"${id === page ? ' aria-current="page"' : ''}>${label}</a>`).join('\n    ')}
  </nav>
  <div class="top-actions">
    <select id="lang" data-no-i18n aria-label="Langue" title="Langue">${LANGS.map(([code, name]) => `<option value="${code}">${name}</option>`).join('')}</select>
    <button class="icon-btn" id="theme-toggle" type="button" data-choice="auto" aria-label="Thème : automatique" title="Thème : automatique"><svg class="auto"><use href="#i-auto"/></svg><svg class="sun"><use href="#i-sun"/></svg><svg class="moon"><use href="#i-moon"/></svg></button>
    <button class="icon-btn" id="snow-toggle" type="button" aria-pressed="true" aria-label="Neige animée" title="Neige animée"><svg><use href="#i-snow"/></svg></button>
    <a class="button primary small" href="${prefix}installer.html" data-download><svg><use href="#i-download"/></svg><span>Télécharger</span></a>
    <button class="icon-btn menu-btn" type="button" aria-expanded="false" aria-controls="menu" aria-label="Menu"><svg><use href="#i-menu"/></svg></button>
  </div>
</header>`;

const footer = prefix => `<footer>
  <div class="wrap">
    <div class="footer-grid">
      <div>
        <a class="brand" href="${prefix}index.html"><img src="${prefix}media/mark.svg" alt="" width="30" height="30">Winterlight</a>
        <p class="muted">Fonds d’écran animés d’hiver, photoréalistes et personnalisables, pour macOS, Windows et Linux. Gratuit, sans compte, sans publicité.</p>
      </div>
      <div><h3>Découvrir</h3><ul><li><a href="${prefix}scenes.html">Scènes</a></li><li><a href="${prefix}personnaliser.html">Personnaliser</a></li><li><a href="${prefix}demo/">Essayer en ligne</a></li></ul></div>
      <div><h3>Obtenir</h3><ul><li><a href="${prefix}installer.html">Installer</a></li><li><a href="https://github.com/MP329COde/winterlight-releases/releases">Toutes les versions</a></li><li><a href="${prefix}installer.html#questions">Questions</a></li></ul></div>
      <div><h3>Créer</h3><ul><li><a href="${prefix}developpeurs.html">Développeurs</a></li><li><a href="https://github.com/MP329COde/winterlight">Code source</a></li><li><a href="https://github.com/MP329COde/winterlight-releases/issues">Signaler un problème</a></li></ul></div>
    </div>
    <div class="small"><span>Winterlight ${version} · rendu par le moteur de l’application, captures non retouchées.</span><span>Aucune donnée collectée sur ce site · <a href="https://github.com/MP329COde/winterlight/blob/main/LICENSE">Licence</a> : utilisation libre, republication et revente interdites.</span></div>
  </div>
</footer>
<script src="${prefix}site.js" type="module"></script>`;

rmSync(out, { recursive: true, force: true });
cpSync(join(root, 'site'), out, { recursive: true });
for (const file of readdirSync(out).filter(f => f.endsWith('.html'))) {
  const path = join(out, file), prefix = file === '404.html' ? SITE : '';
  const html = readFileSync(path, 'utf8')
    .replace('</head>', `  ${THEME_SCRIPT}\n</head>`)
    // La page 404 est servie à n'importe quelle adresse : ses liens sont absolus.
    .replace(/<!--#header (\w+)-->/, (_, page) => header(page, prefix))
    .replace('<!--#footer-->', footer(prefix))
    .replaceAll('{{site}}', SITE).replaceAll('{{version}}', version).replaceAll('{{marquee}}', marquee).replace('{{gallery}}', gallery);
  writeFileSync(path, html);
}
// Dictionnaires de langues : i18n/<langue>.json (clé = texte français). Un texte manquant reste en français.
{
  const dictionaries = loadSiteDictionaries(root);
  mkdirSync(join(out, 'i18n'), { recursive: true });
  const strings = siteStrings(out, version);
  for (const [lang, dictionary] of Object.entries(dictionaries)) {
    writeFileSync(join(out, 'i18n', `${lang}.json`), JSON.stringify(dictionary));
    const missing = strings.filter(text => !dictionary[text]);
    if (missing.length) console.warn(`i18n ${lang} : ${missing.length} texte(s) sans traduction`);
  }
}
if (!args.includes('--no-demo')) {
  const result = spawnSync('npx', ['vite', 'build', '--base', './', '--outDir', join(out, 'demo'), '--emptyOutDir'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, VITE_DEMO: '1' } });
  if (result.status !== 0) { console.error('La construction de la démo a échoué.'); process.exit(1); }
  const demo = join(out, 'demo', 'index.html');
  if (!existsSync(demo)) { console.error('Démo absente.'); process.exit(1); }
  // Boucles précalculées de la démo : vite ne les copie pas (l'application de bureau les embarque à part).
  // Sans elles, la démo perd ses vidéos et le panneau « Scènes à télécharger » : on refuse de publier.
  // Qualité d'origine : chacun ne télécharge que les scènes qu'il choisit.
  const loops = join(root, 'baked');
  const entries = existsSync(join(loops, 'index.json')) ? JSON.parse(readFileSync(join(loops, 'index.json'), 'utf8')).entries ?? [] : [];
  if (!entries.length) { console.error('Boucles précalculées absentes : node tools/bake-release.mjs pull --out baked'); process.exit(1); }
  const baked = join(out, 'demo', 'baked');
  mkdirSync(baked, { recursive: true });
  cpSync(join(loops, 'index.json'), join(baked, 'index.json'));
  for (const { dir, video, poster } of entries) for (const file of [video, poster, 'manifest.json']) cpSync(join(loops, dir, file), join(baked, dir, file));
  console.log(`${entries.length} boucle(s) dans la démo.`);
  // Lien discret vers le site : la démo est l'application telle quelle, sans autre ajout.
  const back = `<style>.wl-back{position:fixed;left:max(10px,env(safe-area-inset-left));top:max(10px,env(safe-area-inset-top));z-index:2147483000;display:inline-flex;align-items:center;gap:8px;min-height:36px;padding:8px 13px;border-radius:999px;background:rgba(7,23,19,.86);border:1px solid #45675a;color:#f4f3ea;font:500 13px/1 Inter,system-ui,sans-serif;text-decoration:none;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);opacity:.9}.wl-back:hover{opacity:1}@media (max-width:900px),(max-height:500px){.wl-back span{display:none}.wl-back{width:36px;height:36px;padding:0;justify-content:center;font-size:16px}}.tv-mode-on .wl-back{display:none}@media (orientation:landscape) and (max-height:500px){.wl-back{left:50%;transform:translateX(-50%)}}</style><a class="wl-back" href="../index.html" aria-label="Retour au site Winterlight">←<span> Site Winterlight · démo en ligne</span></a>`;
  // Téléviseur : la 3D y rame. La démo y ouvre tv.html (boucles vidéo seules), sauf demande contraire (?app=1).
  const television = `<script>if(/SMART-?TV|SmartTV|Tizen|Web0S|webOS|HbbTV|NetCast|VIDAA|Roku|CrKey|BRAVIA|AFT[A-Z]|GoogleTV|Android[^)]*\\bTV\\b|AppleTV|Large Screen/i.test(navigator.userAgent)&&!/[?&]app=1/.test(location.search))location.replace('tv.html')</script>`;
  writeFileSync(demo, readFileSync(demo, 'utf8').replace('<head>', `<head>${television}`).replace('</body>', `${back}</body>`));
}
console.log(`Site construit dans ${out}`);
