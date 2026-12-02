// Compatibilité avec les moteurs WebKit plus anciens (Safari et WKWebView de macOS 11 à 12.2,
// iOS 14) : ces repli ne servent que là où la fonction manque, Chromium et Firefox ne changent pas.
// Importé en premier par les points d'entrée (main.js, editor/main.js).

// Array / String.prototype.at (Safari 15.4), Object.hasOwn (Safari 15.4).
if (!Array.prototype.at) {
  Object.defineProperty(Array.prototype, 'at', { configurable: true, writable: true, value(index) {
    const n = this.length, k = index < 0 ? n + index : index;
    return k < 0 || k >= n ? undefined : this[k];
  } });
}
if (!String.prototype.at) {
  Object.defineProperty(String.prototype, 'at', { configurable: true, writable: true, value(index) {
    const n = this.length, k = index < 0 ? n + index : index;
    return k < 0 || k >= n ? undefined : this.charAt(k);
  } });
}
if (!Object.hasOwn) {
  Object.defineProperty(Object, 'hasOwn', { configurable: true, writable: true, value: (object, key) => Object.prototype.hasOwnProperty.call(object, key) });
}

// structuredClone (Safari 15.4) : les données clonées (scènes, réglages) sont du JSON, la copie par
// JSON suffit au repli.
if (typeof globalThis.structuredClone !== 'function') {
  globalThis.structuredClone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

// MediaQueryList.addEventListener (Safari 14 et avant) : addListener, seul disponible.
if (typeof MediaQueryList !== 'undefined' && !MediaQueryList.prototype.addEventListener) {
  MediaQueryList.prototype.addEventListener = function (_type, listener) { this.addListener(listener); };
  MediaQueryList.prototype.removeEventListener = function (_type, listener) { this.removeListener(listener); };
}

// Plein écran préfixé (Safari avant 16.4) : API standard par alias, événement « fullscreenchange »
// écouté sous son nom préfixé.
if (typeof document !== 'undefined' && !('fullscreenEnabled' in document) && 'webkitFullscreenEnabled' in document) {
  const alias = (proto, name, prefixed) => Object.defineProperty(proto, name, { configurable: true, get() { return this[prefixed]; } });
  alias(Document.prototype, 'fullscreenElement', 'webkitFullscreenElement');
  alias(Document.prototype, 'fullscreenEnabled', 'webkitFullscreenEnabled');
  Document.prototype.exitFullscreen = function exitFullscreen() { return this.webkitExitFullscreen?.(); };
  Element.prototype.requestFullscreen = function requestFullscreen() { return this.webkitRequestFullscreen?.(); };
  const addListener = EventTarget.prototype.addEventListener, removeListener = EventTarget.prototype.removeEventListener;
  const mapped = type => type === 'fullscreenchange' ? 'webkitfullscreenchange' : type;
  EventTarget.prototype.addEventListener = function addEventListener(type, ...rest) { return addListener.call(this, mapped(type), ...rest); };
  EventTarget.prototype.removeEventListener = function removeEventListener(type, ...rest) { return removeListener.call(this, mapped(type), ...rest); };
}
