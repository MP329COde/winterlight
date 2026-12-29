// Icônes de l'éditeur : tracés 24×24 au trait (currentColor), même style partout.
// icon(nom) renvoie un élément SVG décoratif ; setIcon(bouton, nom, libellé) compose icône + texte.
const PATHS = {
  undo: 'M9 14 4 9l5-5 M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  redo: 'm15 14 5-5-5-5 M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
  move: 'M12 3v18 M3 12h18 M9 6l3-3 3 3 M9 18l3 3 3-3 M6 9l-3 3 3 3 M18 9l3 3-3 3',
  rotate: 'M20 11a8 8 0 1 0-2.3 6.3 M20 4v7h-7',
  scale: 'M4 14v6h6 M20 10V4h-6 M4 20l7-7 M20 4l-7 7',
  magnet: 'M6 3v8a6 6 0 0 0 12 0V3h-4v8a2 2 0 0 1-4 0V3Z M6 7h4 M14 7h4',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4Z M12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8 M3 3v5h5 M12 7v5l3 2',
  split: 'M4 4h16v16H4Z M12 2v20',
  compare: 'M8 7l-5 5 5 5 M16 7l5 5-5 5 M12 3v18',
  more: 'M5 12h.01 M12 12h.01 M19 12h.01',
  sparkles: 'M10 4l1.8 4.7L16.500 10.500l-4.700 1.800L10 17l-1.800-4.700L3.500 10.500l4.700-1.800Z M18 15l.9 2.100L21 18l-2.100.900L18 21l-.900-2.100L15 18l2.100-.900Z',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.700.300-1 .900-1 1.700 M12 17h.01',
  flame: 'M12 3c1 4 6 5.500 6 11a6 6 0 0 1-12 0c0-2 1-3.500 2-4.500 0 2 1 3 2 3 0-3 0-6 2-9.500Z',
  braces: 'M8 4H7a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h1 M16 4h1a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-1',
  save: 'M5 4h11l3 3v13H5Z M8 4v5h7V4 M8 20v-6h8v6',
  plus: 'M12 5v14 M5 12h14',
  scene: 'M3 20h18 M7 20l5-14 5 14 M9 14h6',
  cube: 'M12 3l8 4.500v9L12 21l-8-4.500v-9Z M4 7.500l8 4.500 8-4.500 M12 12v9',
  pause: 'M9 5v14 M15 5v14',
  play: 'M7 5l12 7-12 7Z',
  download: 'M12 4v11 M7 11l5 5 5-5 M5 20h14',
  panelLeft: 'M4 4h16v16H4Z M10 4v16',
  panelRight: 'M4 4h16v16H4Z M14 4v16',
  settings: 'M4 7h9 M17 7h3 M4 17h3 M11 17h9 M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z M9 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z',
  command: 'M9 9h6v6H9Z M9 9V6.500A2.500 2.500 0 1 0 6.500 9H9Z M15 9V6.500A2.500 2.500 0 1 1 17.500 9H15Z M9 15v2.500A2.500 2.500 0 1 1 6.500 15H9Z M15 15v2.500a2.500 2.500 0 1 0 2.500-2.500H15Z',
  sliders: 'M6 4v6 M6 14v6 M12 4v10 M12 18v2 M18 4v2 M18 10v10 M4 10h4 M10 14h4 M16 6h4',
  close: 'M6 6l12 12 M18 6 6 18',
  reset: 'M4 12a8 8 0 1 0 2.300-5.700L4 8.500 M4 4v4.500h4.500',
  image: 'M4 5h16v14H4Z M4 16l5-5 5 5 2-2 4 4 M15 9.500h.01',
  send: 'M4 12 20 4l-4 16-4-7Z M12 13l8-9',
  stop: 'M7 7h10v10H7Z',
  chat: 'M4 5h16v11H9l-5 4Z',
  gauge: 'M4 18a9 9 0 1 1 16 0 M12 15l4-5',
  eye: 'M2 12s3.500-7 10-7 10 7 10 7-3.500 7-10 7-10-7-10-7Z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  trash: 'M5 7h14 M9 7V4h6v3 M7 7l1 13h8l1-13',
  copy: 'M9 9h11v11H9Z M5 15H4V4h11v1',
  target: 'M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12Z M12 2v4 M12 18v4 M2 12h4 M18 12h4',
  external: 'M14 4h6v6 M20 4l-9 9 M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  dock: 'M3 4h18v16H3Z M15 4v16 M6 9h6 M6 13h4',
  // Éléments de scène
  tree: 'M12 3 7 10h2.500L5 16h14l-4.500-6H17Z M12 16v5',
  conifer: 'M12 2 8 8h2l-4 5h2l-3 5h14l-3-5h2l-4-5h2Z M12 18v4',
  gift: 'M4 10h16v10H4Z M3 7h18v3H3Z M12 7v13 M12 7C9 7 7 6 8 4.500S12 5 12 7Zm0 0c3 0 5-1 4-2.500S12 5 12 7Z',
  candle: 'M9 11h6v10H9Z M12 11V9 M12 3c2 2.500 2 4 0 6-2-2-2-3.500 0-6Z',
  light: 'M9 18h6 M10 21h4 M12 3a6 6 0 0 0-3.500 10.900c.700.600 1 1.300 1 2.100h5c0-.800.300-1.500 1-2.100A6 6 0 0 0 12 3Z',
  primitive: 'M12 3l8 4.500v9L12 21l-8-4.500v-9Z',
  model: 'M12 3l8 4.500v9L12 21l-8-4.500v-9Z M4 7.500l8 4.500 8-4.500 M12 12v9',
  tracks: 'M7 4c2 0 2.500 2.500 2.500 4S9 11 7.500 11 5 9.500 5 8s0-4 2-4Z M6 14h3v2H6Z M17 9c2 0 2 2.500 2 4s-1 3-2.500 3S14 14.500 14 13s1-4 3-4Z M15 19h3v2h-3Z',
  snowdrift: 'M2 18c3-6 6-6 9-3s6 0 11 3Z M7 5v5 M5 6.500l4 2 M9 6.500l-4 2',
  snowman: 'M12 21a5.500 5.500 0 1 0 0-11 5.500 5.500 0 0 0 0 11Z M12 10a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7Z M11 6h.01 M13 6h.01 M12 14h.01 M12 17h.01',
  lantern: 'M9 7h6 M10 7V5h4v2 M12 5V3 M8 9h8l-1 10H9Z M12 12c1.200 1.500 1.200 2.500 0 3.500-1.200-1-1.200-2 0-3.500Z',
  logpile: 'M7 20a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M17 20a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M7 17h.01 M17 17h.01 M12 8h.01',
  sled: 'M3 17h13a4 4 0 0 0 4-4 M5 17v-5h10v5 M5 12h10 M3 20h14a5 5 0 0 0 4-2',
  lightarch: 'M4 21v-9a8 8 0 0 1 16 0v9 M4 12h.01 M7 6.500h.01 M12 4h.01 M17 6.500h.01 M20 12h.01',
  candycane: 'M9 21V8a4 4 0 0 1 8 0v2 M9 12l4-3 M9 17l4-3',
  lightstar: 'M12 3l2.600 5.800 6.400.600-4.800 4.200 1.400 6.200L12 16.600 6.400 19.800l1.400-6.200L3 9.400l6.400-.600Z',
  frontdoor: 'M6 21V4h12v17 M3 21h18 M15 12.500h.01',
  mailbox: 'M4 17V11a4 4 0 0 1 8 0v6Z M8 7h8a4 4 0 0 1 4 4v6h-8 M12 17v4 M16 11V5h3',
  bench: 'M3 12h18 M4 8h16 M5 12v7 M19 12v7 M6 8v4 M18 8v4',
  brazier: 'M5 13h14l-2 4H7Z M8 17l-2 4 M16 17l2 4 M12 4c1 2.500 3 3.500 3 6H9c0-1.500.500-2 1.500-3 0 1 .500 1.500 1 1.500 0-1.500 0-2.500.500-4.500Z',
  icicles: 'M3 4h18 M5 4l1.500 9L8 4 M10 4l2 15 2-15 M16 4l1.500 9L19 4',
  marketstall: 'M3 9l2-5h14l2 5Z M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0 M5 12v9 M19 12v9 M5 17h14',
  check: 'M5 12.500l4.500 4.500L19 7',
  eyeoff: 'M2 12s3.500-7 10-7 10 7 10 7-3.500 7-10 7-10-7-10-7Z M4 20 20 4',
  chevronRight: 'm9 6 6 6-6 6',
  chevronDown: 'm6 9 6 6 6-6',
  child: 'M6 4v8a3 3 0 0 0 3 3h9 M14 11l4 4-4 4',
  up: 'M12 20V5 M6 11l6-6 6 6',
  dice: 'M4 4h16v16H4Z M8.500 8.500h.01 M15.500 8.500h.01 M12 12h.01 M8.500 15.500h.01 M15.500 15.500h.01',
  window: 'M5 3h14v16H5Z M12 3v16 M5 11h14 M3 21h18',
  wreath: 'M12 18.500a7.500 7.500 0 1 0 0-15 7.500 7.500 0 0 0 0 15Z M12 14.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7Z M12 18.500l-3 3 M12 18.500l3 3',
  stocking: 'M8 3h8v4H8Z M9 7v6l-3.500 3a3 3 0 0 0 4 4.500L16 16V7',
  nutcracker: 'M8 8V3h8v5 M7 8h10 M9 8v4h6V8 M8 12h8v6H8Z M10 18v3 M14 18v3 M11 10h.01 M13 10h.01',
  stringlights: 'M2 6c4 4 16 4 20 0 M7 9v3 M12 9v4 M17 9v3 M7 15h.01 M12 16h.01 M17 15h.01',
  timber: 'M3 6h18 M3 18h18 M6 6v12 M18 6v12 M6 12h12',
  door: 'M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17 M3 21h18 M14 12h.01',
  furniture: 'M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3 M3 12a2 2 0 0 1 4 0v4h10v-4a2 2 0 0 1 4 0v6H3Z M6 18v2 M18 18v2',
  present: 'M4 10h16v10H4Z M3 7h18v3H3Z M12 7v13 M12 7C9 3 7 4 8.5 6 M12 7c3-4 5-3 3.5-1',
  garden: 'M12 21v-7 M7 21h10 M12 14a5 5 0 1 0 0-10a5 5 0 0 0 0 10 M9 8l1 1 M14 10l1-1',
  toy: 'M12 14a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9Z M8 6a2 2 0 1 1 1.500-2 M16 6a2 2 0 1 0-1.500-2 M8.500 13C6 14.500 5.500 18 7 20.500h10c1.500-2.500 1-6-1.500-7.500 M10.500 9h.01 M13.500 9h.01',
  fixture: 'M12 3v5 M7 14a5 5 0 0 1 10 0Z M12 14v2 M8.500 18.500l-1 1.500 M12 19v2 M15.500 18.500l1 1.500',
  tabletop: 'M5 21h14 M7 21v-8h2v8 M11 21V9h2v12 M15 21v-6h2v6 M8 11V8 M12 9V5 M16 13v-3',
  lightdecor: 'M12 3l1.800 4.200L18 9l-4.200 1.800L12 15l-1.800-4.200L6 9l4.200-1.800Z M6 16v4 M4 18h4 M18 15v4 M16 17h4',
  yarddecor: 'M8 21V7a3 3 0 0 1 6 0 M8 14l-4 2 M8 18l4-2 M17 20.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7Z M17 13.500V11',
  house: 'M3 11l9-7 9 7 M5 10v10h14V10 M10 20v-5h4v5 M16 7V4h2v4.500',
  reindeer: 'M9 11c0 6 1.500 9 3 9s3-3 3-9c-2-1.500-4-1.500-6 0Z M9 11 6 9 M15 11l3-2 M10 10 8 6 5 5 M8 6V3 M14 10l2-4 3-1 M16 6V3',
  streetlamp: 'M12 10v11 M8 21h8 M8 5h8l-1.500 5h-5Z M12 3v2 M7 5h10',
  fence: 'M5 20V8l2-2 2 2v12Z M10 20V8l2-2 2 2v12Z M15 20V8l2-2 2 2v12Z M3 11h18 M3 16h18',
  santasleigh: 'M4 6c0 6 2 8 6 8h7V9 M3 19h14c3 0 4-2 4-4 M7 14v5 M15 14v5 M17 9h3',
  bandstand: 'M3 9l9-6 9 6Z M5 9v11 M19 9v11 M10 9v11 M14 9v11 M3 20h18 M5 15h14',
  woodbridge: 'M2 17c6-6 14-6 20 0 M2 12c6-6 14-6 20 0 M5 10v5 M12 7.500v5 M19 10v5',
  icepond: 'M3 14c0-4 5-6 10-5s9 3 8 6-5 4-10 4-8-2-8-5Z M8 14l5-2 M12 16l4-2 M5 9V4 M7 8V5',
  cobblepath: 'M9 3 4 21h16L15 3Z M7.500 9h9 M6 15h12 M12 3v6 M10 9v6 M14 15v6',
  deciduous: 'M12 22V9 M12 14l-5-5 M12 12l5-5 M7 9V5 M7 9H4 M17 7V3 M17 7h3 M12 9 9 3 M12 9l2-5',
  drystonewall: 'M3 8h18v11H3Z M3 12h18 M3 15.500h18 M9 8v4 M15 8v4 M6 12v3.500 M13 12v3.500 M10 15.500V19 M17 15.500V19',
  carousel: 'M3 9l9-6 9 6Z M3 9c0 2 3 2 3 0 0 2 6 2 6 0 0 2 6 2 6 0 0 2 3 2 3 0 M7 11v9 M17 11v9 M3 20h18 M5 15h4l1-1.500 M15 15h4l1-1.500',
  icesculpture: 'M7 20h10 M8 20l-1-4h10l-1 4 M12 3l3 4-3 9-3-9Z M9 7h6',
  frozenfountain: 'M4 16h16l-2 5H6Z M8 9h8l-1 2H9Z M12 9V5 M12 11v5 M9 11v3 M15 11v3 M12 5c-1-2-3-2-4 0 M12 5c1-2 3-2 4 0',
  campfire: 'M5 20l14-4 M5 16l14 4 M12 4c4 3.500 4 7.500 0 11-4-3.500-4-6.500 0-11Z',
  other: 'M12 4l8 8-8 8-8-8Z'
};

const NS = 'http://www.w3.org/2000/svg';
export const hasIcon = name => name in PATHS;

export function icon(name, size = 16) {
  const svg = document.createElementNS(NS, 'svg');
  const attributes = { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'wl-icon' };
  for (const [key, value] of Object.entries(attributes)) svg.setAttribute(key, value);
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', PATHS[name] ?? PATHS.other);
  svg.append(path);
  return svg;
}

// Icône puis libellé ; sans libellé, bouton carré (le nom accessible doit alors venir d'aria-label).
export function setIcon(node, name, label = '') {
  const text = label ? Object.assign(document.createElement('span'), { className: 'wl-label', textContent: label }) : null;
  node.replaceChildren(icon(name), ...(text ? [text] : []));
  node.classList.add(label ? 'has-icon' : 'icon-only');
  return node;
}
