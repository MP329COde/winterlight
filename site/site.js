// Site Winterlight : neige, apparitions, visite de l'application, comparateur, configurateur,
// galerie, coloration du code et téléchargement adapté au système. Sans dépendance.
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Stockage : absent ou refusé (Safari « bloquer tous les cookies », navigation privée stricte) ;
// sans lui, le site reste entier, seule la préférence de neige n'est pas mémorisée.
const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* ignoré */ } }
};
const $ =(s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const REPO = 'MP329COde/winterlight-releases';

// ——— Thème : automatique (réglage du système), clair ou sombre. Appliqué avant l'affichage par un script de <head>. ———
const THEMES = ['auto', 'light', 'dark'];
const themeButton = $('#theme-toggle');
const systemLight = matchMedia('(prefers-color-scheme: light)');
function applyTheme(choice) {
  const theme = choice === 'auto' ? (systemLight.matches ? 'light' : 'dark') : choice;
  document.documentElement.dataset.theme = theme; document.documentElement.dataset.themeChoice = choice;
  $('meta[name=theme-color]')?.setAttribute('content', theme === 'light' ? '#f6f3ea' : '#071713');
  if (themeButton) {
    themeButton.dataset.choice = choice;
    const label = `${tr('Thème')} : ${tr({ auto: 'automatique', light: 'clair', dark: 'sombre' }[choice])}`;
    themeButton.setAttribute('aria-label', label); themeButton.title = label;
  }
}
const themeChoice = () => { const c = document.documentElement.dataset.themeChoice; return THEMES.includes(c) ? c : 'auto'; };
themeButton?.addEventListener('click', () => {
  const next = THEMES[(THEMES.indexOf(themeChoice()) + 1) % THEMES.length];
  store.set('winterlight.site.theme', next); applyTheme(next);
});
systemLight.addEventListener?.('change', () => { if (themeChoice() === 'auto') applyTheme('auto'); });

// ——— Langue : mêmes langues que l'application. Le français est le texte d'origine des pages ; les autres
// langues viennent de i18n/<langue>.json (clé = texte français). Un texte sans traduction reste en français. ———
const LANGUAGES = ['fr', 'en', 'es', 'de', 'it', 'pt', 'zh', 'ja'];
const langSelect = $('#lang');
let dictionary = {}, language = 'fr';
const normalize = text => text.replace(/\s+/g, ' ').trim();
function tr(text, vars) {
  let out = dictionary[text] ?? text;
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.replaceAll(`{${k}}`, v);
  return out;
}
function detectLanguage() {
  const saved = store.get('winterlight.site.lang');
  if (LANGUAGES.includes(saved)) return saved;
  for (const tag of navigator.languages ?? [navigator.language]) {
    const base = String(tag).toLowerCase().split('-')[0];
    if (LANGUAGES.includes(base)) return base;
  }
  return 'en'; // langue du système non prise en charge : anglais, comme dans l'application
}
const sources = new WeakMap(), attrSources = new WeakMap();
const ATTRS = ['alt', 'aria-label', 'title', 'placeholder', 'content'];
function translateTree(root = document) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n =>
    n.parentElement?.closest('script,style,pre,svg,[data-no-i18n]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const key = sources.get(n) ?? normalize(n.nodeValue);
    if (!key || !/[A-Za-zÀ-ÿ]/.test(key)) continue;
    if (!sources.has(n)) sources.set(n, key);
    const text = dictionary[key];
    if (text !== undefined || n.nodeValue !== key) {
      const lead = n.nodeValue.match(/^\s*/)[0], trail = n.nodeValue.match(/\s*$/)[0];
      n.nodeValue = lead + (text ?? key) + trail;
    }
  }
  for (const el of (root.querySelectorAll ? root.querySelectorAll('[alt],[aria-label],[title],[placeholder]') : [])) {
    const saved = attrSources.get(el) ?? {};
    for (const attr of ATTRS.slice(0, 4)) {
      if (!el.hasAttribute(attr)) continue;
      saved[attr] ??= el.getAttribute(attr);
      el.setAttribute(attr, dictionary[saved[attr]] ?? saved[attr]);
    }
    attrSources.set(el, saved);
  }
}
const pageMeta = { title: document.title, description: $('meta[name=description]')?.content ?? '', ogTitle: $('meta[property="og:title"]')?.content ?? '', ogDescription: $('meta[property="og:description"]')?.content ?? '' };
async function setLanguage(code, { persist = true } = {}) {
  if (!LANGUAGES.includes(code)) code = 'fr';
  dictionary = {};
  if (code !== 'fr') {
    try {
      const response = await fetch(new URL(`i18n/${code}.json`, document.baseURI), { cache: 'force-cache' });
      if (response.ok) dictionary = await response.json();
    } catch { /* hors ligne : le français reste affiché */ }
  }
  language = code;
  document.documentElement.lang = code;
  if (langSelect) langSelect.value = code;
  if (persist) store.set('winterlight.site.lang', code);
  document.title = dictionary[pageMeta.title] ?? pageMeta.title;
  $('meta[name=description]')?.setAttribute('content', dictionary[pageMeta.description] ?? pageMeta.description);
  $('meta[property="og:title"]')?.setAttribute('content', dictionary[pageMeta.ogTitle] ?? pageMeta.ogTitle);
  $('meta[property="og:description"]')?.setAttribute('content', dictionary[pageMeta.ogDescription] ?? pageMeta.ogDescription);
  translateTree(document.body);
  applyTheme(themeChoice());
  document.dispatchEvent(new CustomEvent('winterlight:language', { detail: code }));
}
langSelect?.addEventListener('change', () => setLanguage(langSelect.value));
applyTheme(themeChoice());
const startLanguage = detectLanguage();
if (startLanguage !== 'fr') setLanguage(startLanguage, { persist: false }); else if (langSelect) langSelect.value = 'fr';

// En-tête : fond au défilement, menu mobile.
const top = $('.top');
const onScroll = () => top?.classList.toggle('scrolled', scrollY > 30);
addEventListener('scroll', onScroll, { passive: true }); onScroll();
$('.menu-btn')?.addEventListener('click', e => { const open = top.classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', open); });
$$('.top nav a').forEach(a => a.addEventListener('click', () => top.classList.remove('open')));

// Neige : trois plans de profondeur, vent doux, la souris écarte les flocons proches.
(() => {
  const canvas = $('#snow'), toggle = $('#snow-toggle');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const saved = store.get('winterlight.site.snow');
  let on = saved ? saved === '1' : !reduced;
  let flakes = [], w = 0, h = 0, dpr = 1, raf = 0, last = 0, t = 0;
  const mouse = { x: -1e4, y: -1e4 };
  const sprite = document.createElement('canvas'); sprite.width = sprite.height = 32;
  const s = sprite.getContext('2d'), g = s.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.8)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  s.fillStyle = g; s.fillRect(0, 0, 32, 32);
  const make = (y = Math.random() * h) => {
    const z = Math.random();
    return { x: Math.random() * w, y, z, r: 1 + z * z * 4.2, vy: 18 + z * 46, sway: Math.random() * Math.PI * 2, swaySpeed: .4 + Math.random() * .8, a: .25 + z * .6 };
  };
  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, 2); w = innerWidth; h = innerHeight;
    canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(220, w * h / 9000));
    while (flakes.length < n) flakes.push(make()); flakes.length = n;
  };
  const frame = now => {
    const dt = Math.min(.05, (now - (last || now)) / 1000); last = now; t += dt;
    ctx.clearRect(0, 0, w, h);
    const wind = Math.sin(t * .15) * 14 + 8;
    for (const f of flakes) {
      f.sway += f.swaySpeed * dt;
      f.y += f.vy * dt;
      f.x += (wind * (.4 + f.z) + Math.sin(f.sway) * 10 * f.z) * dt;
      const dx = f.x - mouse.x, dy = f.y - mouse.y, d2 = dx * dx + dy * dy;
      if (d2 < 12000) { const k = (1 - d2 / 12000) * 90 * dt; f.x += dx / Math.sqrt(d2 + 1) * k; f.y += dy / Math.sqrt(d2 + 1) * k * .5; }
      if (f.y > h + 10) Object.assign(f, make(-10));
      if (f.x > w + 10) f.x = -10; else if (f.x < -10) f.x = w + 10;
      ctx.globalAlpha = f.a; const size = f.r * 2.6;
      ctx.drawImage(sprite, f.x - size / 2, f.y - size / 2, size, size);
    }
    raf = requestAnimationFrame(frame);
  };
  const start = () => { if (!raf && on && !document.hidden) { last = 0; raf = requestAnimationFrame(frame); } };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  const apply = () => { toggle?.setAttribute('aria-pressed', on); canvas.style.display = on ? '' : 'none'; on ? start() : stop(); };
  addEventListener('resize', resize); resize();
  addEventListener('pointermove', e => { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : start());
  toggle?.addEventListener('click', () => { on = !on; store.set('winterlight.site.snow', on ? '1' : '0'); apply(); });
  apply();
})();

// Apparitions au défilement (les enfants de [data-stagger] se décalent).
$$('[data-stagger]').forEach(group => [...group.children].forEach((child, i) => { child.classList.add('reveal'); child.style.setProperty('--d', `${i * .08}s`); }));
const io = new IntersectionObserver(entries => entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: .08 });
$$('.reveal, .reveal-scale').forEach(el => io.observe(el));

// Halo qui suit la souris sur les cartes.
$$('.feature').forEach(card => card.addEventListener('pointermove', e => {
  const r = card.getBoundingClientRect();
  card.style.setProperty('--mx', `${e.clientX - r.left}px`); card.style.setProperty('--my', `${e.clientY - r.top}px`);
}));

// Parallaxe douce de l'en-tête vidéo.
const heroMedia = $('.hero-media');
if (heroMedia && !reduced) addEventListener('scroll', () => { if (scrollY < innerHeight * 1.2) heroMedia.style.transform = `translateY(${scrollY * .25}px)`; }, { passive: true });

// Compteurs.
const countIO = new IntersectionObserver(entries => entries.forEach(e => {
  if (!e.isIntersecting) return; countIO.unobserve(e.target);
  const el = e.target, end = Number(el.dataset.count), suffix = el.dataset.suffix || '', t0 = performance.now();
  if (reduced) { el.textContent = end + suffix; return; }
  const step = now => { const k = Math.min(1, (now - t0) / 1400), v = Math.round(end * (1 - Math.pow(1 - k, 3))); el.textContent = v + suffix; if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}), { threshold: .5 });
$$('[data-count]').forEach(el => countIO.observe(el));

// Visite de l'application : onglets qui changent la capture, avance automatique.
$$('.tour').forEach(tour => {
  const tabs = $$('[role=tab]', tour), shots = $$('.screen img', tour), title = $('.chrome span', tour);
  let i = 0, timer = 0;
  const ms = Number(tour.dataset.ms || 6000); tour.style.setProperty('--tour-ms', `${ms}ms`);
  const show = (n, focus) => {
    i = (n + tabs.length) % tabs.length;
    tabs.forEach((t, k) => { t.setAttribute('aria-selected', k === i); t.tabIndex = k === i ? 0 : -1; });
    shots.forEach(s => s.classList.toggle('on', s.dataset.shot === tabs[i].dataset.shot));
    if (title) title.textContent = tabs[i].dataset.title || title.textContent;
    if (focus) tabs[i].focus();
    // Relance l'animation de progression.
    tabs[i].style.animation = 'none'; void tabs[i].offsetWidth; tabs[i].style.animation = '';
    clearTimeout(timer); if (!reduced && !tour.classList.contains('paused')) timer = setTimeout(() => show(i + 1), ms);
  };
  tabs.forEach((t, k) => {
    t.addEventListener('click', () => show(k));
    t.addEventListener('keydown', e => { if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); show(i + 1, true); } if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); show(i - 1, true); } });
  });
  tour.addEventListener('pointerenter', () => { tour.classList.add('paused'); clearTimeout(timer); });
  tour.addEventListener('pointerleave', () => { tour.classList.remove('paused'); show(i); });
  tour.addEventListener('focusin', () => { tour.classList.add('paused'); clearTimeout(timer); });
  show(0);
});

// Comparateur avant / après.
$$('.compare').forEach(c => { const input = $('input', c); const set = () => c.style.setProperty('--pos', `${input.value}%`); input.addEventListener('input', set); set(); });

// Configurateur : chaque bouton affiche une variante réellement rendue par le moteur.
$$('[data-config]').forEach(conf => {
  const imgs = $$('.stage img', conf), badge = $('.stage .badge', conf), buttons = $$('.swatch', conf);
  buttons.forEach(b => b.addEventListener('click', () => {
    buttons.forEach(o => o.setAttribute('aria-pressed', o === b));
    imgs.forEach(img => img.classList.toggle('on', img.dataset.key === b.dataset.show));
    if (badge) badge.textContent = b.dataset.badge || b.textContent.trim();
  }));
});

// Étiquette du cadeau : même nettoyage que l'application (src/personal.js › cleanName).
$$('[data-tag-input]').forEach(input => {
  const out = $(input.dataset.tagInput);
  const update = () => { out.textContent = input.value.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 24) || 'Léa'; };
  input.addEventListener('input', update); update();
});

// Galerie : extrait vidéo au survol, filtres, visionneuse.
(() => {
  const cards = $$('.scene-card[data-video]');
  cards.forEach(card => {
    const video = $('video', card);
    const play = () => { if (!video || reduced) return; if (!video.src) video.src = card.dataset.video; video.play().then(() => card.classList.add('playing')).catch(() => {}); };
    const pause = () => { if (!video) return; video.pause(); card.classList.remove('playing'); };
    card.addEventListener('pointerenter', play); card.addEventListener('pointerleave', pause);
    card.addEventListener('focusin', play); card.addEventListener('focusout', pause);
  });
  $$('.filters').forEach(bar => {
    const chips = $$('.chip', bar), grid = $(bar.dataset.target);
    chips.forEach(chip => chip.addEventListener('click', () => {
      chips.forEach(c => c.setAttribute('aria-pressed', c === chip));
      $$('.scene-card', grid).forEach(card => card.classList.toggle('hidden', chip.dataset.filter !== 'all' && !card.dataset.tags.includes(chip.dataset.filter)));
    }));
  });
  const box = $('.lightbox'); if (!box) return;
  const video = $('video', box), name = $('figcaption strong', box), meta = $('figcaption span', box);
  let list = [], index = 0, opener = null;
  const show = n => {
    index = (n + list.length) % list.length; const card = list[index];
    video.poster = $('img', card).src; video.src = card.dataset.video; video.play().catch(() => {});
    name.textContent = card.dataset.name; meta.textContent = tr(card.dataset.meta || '');
  };
  const open = card => { opener = document.activeElement; list = cards.filter(c => !c.classList.contains('hidden')); box.classList.add('open'); box.removeAttribute('aria-hidden'); show(list.indexOf(card)); $('.close', box).focus(); document.body.style.overflow = 'hidden'; };
  const close = () => { box.classList.remove('open'); box.setAttribute('aria-hidden', 'true'); video.pause(); document.body.style.overflow = ''; opener?.focus(); };
  cards.forEach(card => $('button', card)?.addEventListener('click', () => open(card)));
  $('.close', box).addEventListener('click', close);
  $('.prev', box).addEventListener('click', () => show(index - 1));
  $('.next', box).addEventListener('click', () => show(index + 1));
  box.addEventListener('click', e => { if (e.target === box) close(); });
  addEventListener('keydown', e => {
    if (!box.classList.contains('open')) return;
    if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') show(index + 1); if (e.key === 'ArrowLeft') show(index - 1);
    if (e.key === 'Tab') { const f = $$('button', box); const first = f[0], lastF = f[f.length - 1]; if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastF.focus(); } else if (!e.shiftKey && document.activeElement === lastF) { e.preventDefault(); first.focus(); } }
  });
})();

// Coloration du code (JSON, shell, JavaScript) et copie.
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const highlight = (text, lang) => {
  // Pas de lookbehind (?<=…) : ancien Safari (avant 16.4) refuserait tout le fichier.
  const rules = lang === 'sh'
    ? [[/#.*$/gm, 'c'], [/^(\$ )/gm, 'prompt'], [/"[^"]*"|'[^']*'/g, 's'], [/(^|\s)(--?[\w-]+)/gm, 'k']]
    : [[/\/\/.*$/gm, 'c'], [/"(?:[^"\\]|\\.)*"(?=\s*:)/g, 'k'], [/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`/g, 's'],
       [/\b(?:true|false|null)\b/g, 'b'], [/\b(?:import|from|export|const|let|await|async|return|new|function|for|of|if)\b/g, 'p'], [/-?\b\d+(?:\.\d+)?\b/g, 'n']];
  const marks = [];
  for (const [re, cls] of rules) for (const m of text.matchAll(re)) {
    // Dernier groupe capturé = la partie à colorer (le « espace » qui la précède ne l'est pas).
    const e = m.index + m[0].length, s = e - (m.length > 1 ? m[m.length - 1] : m[0]).length;
    if (!marks.some(k => s < k.e && e > k.s)) marks.push({ s, e, cls });
  }
  marks.sort((a, b) => a.s - b.s);
  let out = '', pos = 0;
  for (const k of marks) { out += esc(text.slice(pos, k.s)) + `<span class="${k.cls === 'prompt' ? 'prompt' : 'tok-' + k.cls}">${esc(text.slice(k.s, k.e))}</span>`; pos = k.e; }
  return out + esc(text.slice(pos));
};
$$('.code pre[data-lang]').forEach(pre => { const raw = pre.textContent; pre.dataset.raw = raw; pre.innerHTML = highlight(raw, pre.dataset.lang); });
$$('.code .copy').forEach(btn => btn.addEventListener('click', async () => {
  const pre = $('pre', btn.closest('.code'));
  const text = (pre.dataset.raw ?? pre.textContent).replace(/^\$ /gm, '');
  try { await navigator.clipboard.writeText(text); btn.textContent = tr('Copié'); } catch { btn.textContent = tr('Sélectionnez le texte'); }
  setTimeout(() => { btn.textContent = tr('Copier'); }, 1800);
}));

// Téléchargement adapté au système : dernière version publiée (API publique GitHub).
(async () => {
  const ua = navigator.userAgent, platform = navigator.userAgentData?.platform || navigator.platform || '';
  // iPhone, iPad (qui se présente comme un Mac) et Android : pas de version pour eux, sinon le bouton proposait macOS.
  const mobile = /iPhone|iPad|iPod|Android/.test(ua) || (/Mac/.test(platform) && navigator.maxTouchPoints > 1);
  const os = mobile ? null : /Mac/i.test(platform) || /Mac OS X/.test(ua) ? 'macos' : /Win/i.test(platform) ? 'windows' : /Linux|X11/i.test(platform) ? 'linux' : null;
  const names = { macos: 'macOS', windows: 'Windows', linux: 'Linux' };
  if (os) $$(`.platform[data-os=${os}]`).forEach(p => p.classList.add('detected'));
  const hints = $$('[data-download-hint]');
  try {
    // Dépôt de distribution d'abord, puis dépôt du code (la publication s'y replie si besoin).
    let response = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (response.status === 404) response = await fetch('https://api.github.com/repos/MP329COde/winterlight/releases/latest', { headers: { Accept: 'application/vnd.github+json' } });
    if (!response.ok) { if (response.status === 404) hints.forEach(h => { h.textContent = tr('Première version en préparation : revenez très bientôt.'); }); return; }
    const release = await response.json(), assets = release.assets ?? [], version = release.tag_name.replace(/^v/, '');
    const pick = {
      macos: assets.find(a => /\.dmg$/i.test(a.name)),
      windows: assets.find(a => /setup\.exe$/i.test(a.name)) ?? assets.find(a => /\.msi$/i.test(a.name)),
      linux: assets.find(a => /\.AppImage$/i.test(a.name)) ?? assets.find(a => /\.deb$/i.test(a.name))
    };
    $$('[data-download-os]').forEach(b => { const a = pick[b.dataset.downloadOs]; if (a) { b.href = a.browser_download_url; b.querySelector('small') && (b.querySelector('small').textContent = `${(a.size / 1048576).toFixed(0)} Mo`); } });
    const asset = os && pick[os];
    $$('[data-download]').forEach(b => { if (asset) { b.href = asset.browser_download_url; const label = $('span', b); if (label) label.textContent = tr('Télécharger pour {os}', { os: names[os] }); } });
    $$('[data-version]').forEach(el => { el.textContent = version; });
    hints.forEach(h => { h.innerHTML = asset
      ? `Version ${version} · ${(asset.size / 1048576).toFixed(0)} Mo · gratuit · <a href="installer.html#${os}">installation</a> · <a href="${release.html_url}">autres systèmes</a>`
      : `Version ${version} · macOS, Windows et Linux · <a href="installer.html">choisir son système</a>`; });
  } catch { /* hors ligne : les liens vers la page des versions restent valables */ }
})();
