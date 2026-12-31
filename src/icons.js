// Bibliothèque d'icônes de Winterlight : pictogrammes au trait du design system
// (grille 24, trait 1,5, extrémités arrondies, currentColor). Aucun emoji ni glyphe.
const paths = {
  // Navigation
  home: '<path d="M4 11 12 4l8 7M6 10v10h12V10M10 20v-5h4v5"/><path d="M15.500 7V4.500H18V9"/>',
  scenes: '<rect x="4" y="4" width="7" height="7" rx="1.500"/><rect x="13" y="4" width="7" height="7" rx="1.500"/><rect x="4" y="13" width="7" height="7" rx="1.500"/><rect x="13" y="13" width="7" height="7" rx="1.500"/>',
  display: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  decor: '<circle cx="12" cy="14" r="7"/><path d="M10 7.300V5h4v2.300M12 5V3M5.500 12c4 2.500 9 2.500 13 0"/>',
  appearance: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/>',
  effects: '<path d="M12 3v18M4.200 7.500l15.600 9M4.200 16.500l15.600-9M9.500 4.500 12 6.500l2.500-2M9.500 19.500l2.500-2 2.500 2"/>',
  lighting: '<path d="M9.500 17.500h5M10.500 20.500h3M12 3a6 6 0 0 0-3.500 10.900c.6.500 1 1.100 1 1.800h5c0-.7.4-1.300 1-1.800A6 6 0 0 0 12 3z"/><path d="M12 9v3"/>',
  performance: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="m12 17 4-5"/>',
  audio: '<path d="M9 18V6l10-2v12"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/>',
  library: '<path d="M4 5.500A1.500 1.500 0 0 1 5.500 4H9v16H5.500A1.500 1.500 0 0 1 4 18.500z"/><path d="M9 4h4v16H9z"/><path d="m14.500 5.200 3.400-.9 2.600 15-3.400.9z"/>',

  // Éléments de Noël (un par type de scène)
  tree: '<path d="m12 4 4 5.500h-2L18 15H6l4-5.500H8zM12 15v5M9.500 20h5"/><path d="M12 2v2"/>',
  conifer: '<path d="m12 3 4 6h-2.500l4.500 7H6l4.500-7H8zM12 16v5"/>',
  gift: '<path d="M5 11h14v9H5zM4 7.500h16V11H4zM12 7.500V20"/><path d="M12 7.500C9 7.500 7.500 6.500 7.500 5S9.500 3.500 10.500 4.500L12 7.500l1.500-3c1-1 3-1 3 .5s-1.500 2.500-4.500 2.500"/>',
  candle: '<path d="M9 11h6v10H9zM12 11V9"/><path d="M12 3c2 2 2.500 4 0 5.500C9.500 7 10 5 12 3Z"/>',
  light: '<path d="M10 9h4v3h-4zM12 9V5M4 5h16"/><path d="M10 12c-2 2-2 6 2 9 4-3 4-7 2-9z"/>',
  primitive: '<path d="m12 3 8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>',
  model: '<path d="M12 3 4 7.500v9L12 21l8-4.500v-9z"/><path d="m12 8 3 4h-1.500l2 3h-7l2-3H9zM12 15v2"/>',
  tracks: '<ellipse cx="8" cy="8" rx="2.500" ry="3.500"/><ellipse cx="16" cy="15" rx="2.500" ry="3.500"/><path d="M8 14v.01M16 21v.01"/>',
  snowdrift: '<path d="M3 20c3 0 4-7 8-7s4 3.500 6 3.500 2-1.500 4-1.500v5zM7 5v.01M13 8v.01M18 4v.01"/>',
  snowman: '<circle cx="12" cy="8" r="3.500"/><circle cx="12" cy="16.200" r="4.800"/><path d="M8.500 4.500h7M10 4.500V2h4v2.500M12 15h.01M12 18h.01"/>',
  lantern: '<path d="M9 3h6M12 3v3M7 9l5-3 5 3v9l-2 3H9l-2-3zM12 11c1.500 1.500 1.500 3 0 4-1.500-1-1.500-2.500 0-4"/>',
  logpile: '<circle cx="7" cy="17" r="3.500"/><circle cx="17" cy="17" r="3.500"/><circle cx="12" cy="9" r="3.500"/><path d="M7 17h.01M17 17h.01M12 9h.01"/>',
  sled: '<path d="M4 10h12M6 10v6M14 10v6M3 16h14c3 0 4-2 4-4s-2-2-2-1M5 19h13"/>',
  window: '<rect x="5" y="3" width="14" height="16" rx="1"/><path d="M12 3v16M5 11h14M3 21h18"/>',
  wreath: '<circle cx="12" cy="11" r="7.500"/><circle cx="12" cy="11" r="3.500"/><path d="m12 18.500-3 3M12 18.500l3 3M9.500 17.500l5 2.500M14.500 17.500l-5 2.500"/>',
  stocking: '<path d="M8 3h8v4H8zM9 7v6l-3.500 3a3 3 0 0 0 4 4.500L16 16V7"/>',
  nutcracker: '<path d="M8 8V3h8v5M7 8h10M9 8v4h6V8M8 12h8v6H8zM10 18v3M14 18v3M11 10h.01M13 10h.01"/>',
  stringlights: '<path d="M2 6c4 4 16 4 20 0M7 8.500v2M12 9v2M17 8.500v2"/><circle cx="7" cy="13" r="2"/><circle cx="12" cy="14" r="2.500"/><circle cx="17" cy="13" r="2"/>',
  timber: '<path d="M3 6h18M3 18h18M6 6v12M18 6v12M6 12h12"/>',
  door: '<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M3 21h18M14 12h.01"/>',
  furniture: '<path d="M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3M3 12a2 2 0 0 1 4 0v4h10v-4a2 2 0 0 1 4 0v6H3zM6 18v2M18 18v2"/>',
  present: '<path d="M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7C9 3 7 4 8.5 6M12 7c3-4 5-3 3.5-1"/>',
  garden: '<path d="M12 21v-7M7 21h10M12 14a5 5 0 1 0 0-10a5 5 0 0 0 0 10M9 8l1 1M14 10l1-1"/>',
  toy: '<circle cx="12" cy="9.500" r="4.500"/><circle cx="7.500" cy="5.500" r="2"/><circle cx="16.500" cy="5.500" r="2"/><path d="M8.500 13C6 14.500 5.500 18 7 20.500h10c1.500-2.500 1-6-1.500-7.500M10.500 9h.01M13.500 9h.01M11 11.500h2"/>',
  fixture: '<path d="M12 3v5M7 14a5 5 0 0 1 10 0zM12 14v2M8.500 18.500l-1 1.500M12 19v2M15.500 18.500l1 1.500"/>',
  tabletop: '<path d="M5 21h14M7 21v-8h2v8M11 21V9h2v12M15 21v-6h2v6M8 11V8M12 9V5M16 13v-3"/>',
  lightdecor: '<path d="M12 3l1.800 4.200L18 9l-4.200 1.800L12 15l-1.800-4.200L6 9l4.200-1.800zM6 16v4M4 18h4M18 15v4M16 17h4"/>',
  yarddecor: '<path d="M8 21V7a3 3 0 0 1 6 0M8 10h.01"/><path d="M8 14l-4 2M8 18l4-2"/><circle cx="17" cy="17" r="3.500"/><path d="M17 13.500V11"/>',
  house: '<path d="M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5M16 7V4h2v4.500"/>',
  reindeer: '<path d="M9 11c0 6 1.500 9 3 9s3-3 3-9c-2-1.500-4-1.500-6 0zM9 11 6 9M15 11l3-2M10 10 8 6 5 5M8 6V3M14 10l2-4 3-1M16 6V3M12 17h.01"/>',
  streetlamp: '<path d="M12 10v11M8 21h8M8 5h8l-1.500 5h-5zM12 3v2M7 5h10"/>',
  fence: '<path d="M5 20V8l2-2 2 2v12zM10 20V8l2-2 2 2v12zM15 20V8l2-2 2 2v12zM3 11h18M3 16h18"/>',
  santasleigh: '<path d="M4 6c0 6 2 8 6 8h7V9 M3 19h14c3 0 4-2 4-4 M7 14v5 M15 14v5 M17 9h3"/>',
  bandstand: '<path d="M3 9l9-6 9 6Z M5 9v11 M19 9v11 M10 9v11 M14 9v11 M3 20h18 M5 15h14"/>',
  bridge: '<path d="M2 9h20 M2 9v10h4c0-8 12-8 12 0h4V9 M6 6v3 M12 6v3 M18 6v3"/>',
  wirefence: '<path d="M4 4v17 M20 4v17 M4 8h16 M4 13h16 M4 18h16 M12 6.5v3 M12 11.5v3 M12 16.5v3"/>',
  gate: '<path d="M3 4v17 M21 4v17 M3 9c3-3 6-3 9 0c3-3 6-3 9 0 M7 8v12 M12 9v11 M17 8v12 M3 17h18"/>',
  woodbridge: '<path d="M2 17c6-6 14-6 20 0 M2 12c6-6 14-6 20 0 M5 10v5 M12 7.500v5 M19 10v5"/>',
  river: '<path d="M3 7c3-3 6 3 9 0s6-3 9 0 M3 12c3-3 6 3 9 0s6-3 9 0 M3 18c2-2 4-2 5 0 M10 18c1-3 5-3 6 0 M16 18c2-2 4-1 5 0"/>',
  icepond: '<path d="M3 14c0-4 5-6 10-5s9 3 8 6-5 4-10 4-8-2-8-5Z M8 14l5-2 M12 16l4-2 M5 9V4 M7 8V5"/>',
  cobblepath: '<path d="M9 3 4 21h16L15 3Z M7.500 9h9 M6 15h12 M12 3v6 M10 9v6 M14 15v6"/>',
  deciduous: '<path d="M12 22V9 M12 14l-5-5 M12 12l5-5 M7 9V5 M7 9H4 M17 7V3 M17 7h3 M12 9 9 3 M12 9l2-5"/>',
  wall: '<path d="M4 20V5h16v15Z"/>',
  roof: '<path d="M2 13 12 5l10 8M5 11v9h14v-9"/>',
  slab: '<path d="M3 11l5-4h13l-5 4Z M3 11v4h13v-4M16 15l5-4V7"/>',
  stairs: '<path d="M4 20v-4h4v-4h4V8h4V4h4v16Z"/>',
  railing: '<path d="M3 8h18M3 18h18M5 8v12M9.500 8v10M14.500 8v10M19 8v12"/>',
  drystonewall: '<path d="M3 8h18v11H3Z M3 12h18 M3 15.500h18 M9 8v4 M15 8v4 M6 12v3.500 M13 12v3.500 M10 15.500V19 M17 15.500V19"/>',
  carousel: '<path d="M3 9l9-6 9 6Z M3 9c0 2 3 2 3 0 0 2 6 2 6 0 0 2 6 2 6 0 0 2 3 2 3 0 M7 11v9 M17 11v9 M3 20h18 M5 15h4l1-1.500 M15 15h4l1-1.500"/>',
  icesculpture: '<path d="M7 20h10 M8 20l-1-4h10l-1 4 M12 3l3 4-3 9-3-9Z M9 7h6"/>',
  frozenfountain: '<path d="M4 16h16l-2 5H6Z M8 9h8l-1 2H9Z M12 9V5 M12 11v5 M9 11v3 M15 11v3 M12 5c-1-2-3-2-4 0 M12 5c1-2 3-2 4 0"/>',
  campfire: '<path d="M5 20l14-4 M5 16l14 4 M12 4c4 3.500 4 7.500 0 11-4-3.500-4-6.500 0-11Z"/>',
  lightarch: '<path d="M4 21V12a8 8 0 0 1 16 0v9M8 21v-9a4 4 0 0 1 8 0v9M4 12h.01M6.500 6.500h.01M12 4h.01M17.500 6.500h.01M20 12h.01"/>',
  candycane: '<path d="M9 21V7.500a4 4 0 0 1 8 0V9h-3V7.500a1 1 0 0 0-2 0V21zM9 11l3-2M9 15l3-2M9 19l3-2"/>',
  lightstar: '<path d="m12 3 2.700 5.600 6.100.800-4.500 4.200 1.200 6-5.500-3-5.500 3 1.200-6-4.500-4.200 6.100-.800z"/>',
  frontdoor: '<path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M4 21h16M15 13h.01"/><circle cx="12" cy="8" r="2.500"/>',
  mailbox: '<path d="M4 16V11a4 4 0 0 1 8 0v5zM8 7h8a4 4 0 0 1 4 4v5h-8M16 12V4h3v2.500h-3M12 16v5"/>',
  bench: '<path d="M4 8h16M4 11h16M3 15h18M6 8v7M18 8v7M6 15v5M18 15v5"/>',
  brazier: '<path d="M4 13h16c0 3-3.500 5-8 5s-8-2-8-5zM8 17.500 6 21M16 17.500l2 3.500M12 3c4 3.500 4 7 0 10-4-3-4-6.500 0-10"/>',
  icicles: '<path d="M3 5h18M5 5l1.500 9L8 5M10 5l2 15 2-15M16 5l1.500 11L19 5"/>',
  marketstall: '<path d="M3 9l2-5h14l2 5M3 9c0 3 4.500 3 4.500 0 0 3 4.500 3 4.500 0 0 3 4.500 3 4.500 0 0 3 4.500 3 4.500 0M5 12v9M19 12v9M5 16h14"/>',

  // Commandes
  play: '<path d="M8 5v14l11-7z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  playpause: '<path d="M4 5v14l9-7zM16 6v12M20 6v12"/>',
  previous: '<path d="M18 5v14L8 12zM6 5v14"/>',
  next: '<path d="M6 5v14l10-7zM18 5v14"/>',
  fullscreen: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12.500 4.500 4.500L19 7"/>',
  cross: '<circle cx="12" cy="12" r="8"/><path d="m9 9 6 6M15 9l-6 6"/>',
  star: '<path d="m12 3 2.700 5.600 6.100.800-4.500 4.200 1.200 6-5.500-3-5.500 3 1.200-6-4.500-4.200 6.100-.800z"/>',
  starfilled: '<path fill="currentColor" d="m12 3 2.700 5.600 6.100.800-4.500 4.200 1.200 6-5.500-3-5.500 3 1.200-6-4.500-4.200 6.100-.800z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.500"/><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M18.700 5.300l-2.100 2.100M7.400 16.600l-2.100 2.100"/>',
  sparkle: '<path d="M10 4l1.800 5.200L17 11l-5.200 1.800L10 18l-1.800-5.200L3 11l5.200-1.800zM18 3v5M15.500 5.500h5M18 17v3M16.500 18.500h3"/>',
  search: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="m15.500 15.500 5 5"/>',
  download: '<path d="M12 4v11M7 10.500l5 5 5-5M5 20h14"/>',
  panelleft: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  panelright: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  eye: '<path d="M2.500 12S6 6 12 6s9.500 6 9.500 6-3.500 6-9.500 6-9.500-6-9.500-6z"/><circle cx="12" cy="12" r="2.500"/>',
  eyeoff: '<path d="M2.500 12S6 6 12 6s9.500 6 9.500 6-3.500 6-9.500 6-9.500-6-9.500-6zM4 20 20 4"/>',
  chevronright: '<path d="m9 6 6 6-6 6"/>',
  chevrondown: '<path d="m6 9 6 6 6-6"/>',
  child: '<path d="M6 4v8a3 3 0 0 0 3 3h9M14 11l4 4-4 4"/>',
  up: '<path d="M12 20V5M6 11l6-6 6 6"/>',
  arrowright: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.500-5.800M6.500 2.500v4h4"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.500 8.500h.01M15.500 8.500h.01M12 12h.01M8.500 15.500h.01M15.500 15.500h.01"/>',
  photo: '<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M8 6l1.500-2.500h5L16 6"/><circle cx="12" cy="13" r="3.500"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.300-1 .9-1 1.700v.5M12 17h.01"/>'
};

export const ICON_NAMES = Object.keys(paths);

/** Balisage SVG d'une icône ; `size` accepte toute longueur CSS (par défaut : liée au texte). */
export function icon(name, size = '1.25em') {
  return `<svg class="wl-icon" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.500" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" style="flex:none;vertical-align:-.25em">${paths[name] ?? paths.gift}</svg>`;
}

/** La même icône sous forme de nœud DOM. */
export function iconNode(name, size) {
  const template = document.createElement('template');
  template.innerHTML = icon(name, size);
  return template.content.firstChild;
}

/** Découpe un texte contenant des marques `{nom}` en texte et icônes, à passer à `append`. */
export function withIcons(text) {
  return String(text).split(/\{(\w+)\}/).map((part, i) => (i % 2 ? (paths[part] ? iconNode(part) : `{${part}}`) : part));
}
