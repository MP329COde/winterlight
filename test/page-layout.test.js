import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LAYOUT_KEY, MAX_LAYOUT_BYTES, emptyLayout, normaliseLayout, parseLayout, serialiseLayout, loadLayout, saveLayout,
  mergeOrder, resolvePage, setHidden, moveBlock, setDensity, setAccent, resetPage, setStartPage, inkFor
} from '../src/page-layout.js';

const PAGES = ['accueil', 'scenes', 'audio', 'apparence'];

test('une disposition corrompue, absente ou trop grosse donne la disposition par défaut', () => {
  assert.deepEqual(parseLayout('{pas du json', PAGES), emptyLayout());
  assert.deepEqual(parseLayout('', PAGES), emptyLayout());
  assert.deepEqual(parseLayout('[1,2]', PAGES), emptyLayout());
  assert.deepEqual(parseLayout(null, PAGES), emptyLayout());
  assert.deepEqual(parseLayout(' '.repeat(MAX_LAYOUT_BYTES + 1), PAGES), emptyLayout());
});

test('la normalisation ignore pages, identifiants, densités et couleurs invalides', () => {
  const layout = normaliseLayout({
    startPage: 'audio',
    pages: {
      audio: { hidden: ['a', 'a', 7, '<script>', 'b/c#1'], order: ['b', 'a'], density: 'compact', accent: '#ABCDEF' },
      inconnue: { hidden: ['x'] },
      scenes: { hidden: 'oups', density: 'énorme', accent: 'rouge' },
      __proto__: { hidden: ['y'] }
    }
  }, PAGES);
  assert.equal(layout.startPage, 'audio');
  assert.deepEqual(Object.keys(layout.pages), ['audio']);
  assert.deepEqual(layout.pages.audio, { hidden: ['a', 'b/c#1'], order: ['b', 'a'], density: 'compact', accent: '#abcdef' });
  assert.equal(normaliseLayout({ startPage: 'inconnue' }, PAGES).startPage, null);
  assert.equal(normaliseLayout({ startPage: 'accueil' }, PAGES).startPage, null);
});

test('le nombre d’identifiants est borné', () => {
  const many = Array.from({ length: 1000 }, (_, i) => `b${i}`);
  assert.equal(normaliseLayout({ pages: { audio: { hidden: many } } }, PAGES).pages.audio.hidden.length, 200);
});

test('l’ordre enregistré ignore les blocs inconnus et garde les nouveaux blocs à leur place d’origine', () => {
  assert.deepEqual(mergeOrder(['c', 'zzz', 'a'], ['a', 'b', 'c']), ['c', 'a', 'b']);
  assert.deepEqual(mergeOrder(undefined, ['a', 'b']), ['a', 'b']);
  assert.deepEqual(mergeOrder(['b', 'b', 'a'], ['a', 'b']), ['b', 'a']);
});

test('resolvePage ne masque que des blocs connus', () => {
  const page = resolvePage({ hidden: ['b', 'fantome'], order: ['c'], density: 'spacious', accent: null }, ['a', 'b', 'c']);
  assert.deepEqual(page.order, ['c', 'a', 'b']);
  assert.deepEqual([...page.hidden], ['b']);
  assert.equal(page.density, 'spacious');
  assert.deepEqual([...resolvePage(undefined, ['a']).hidden], []);
});

test('masquer, déplacer, densité, accent et remise à zéro', () => {
  const ids = ['a', 'b', 'c'];
  let layout = emptyLayout();
  layout = setHidden(layout, 'audio', 'b', true);
  assert.deepEqual(layout.pages.audio.hidden, ['b']);
  layout = moveBlock(layout, 'audio', ids, 'c', -1);
  assert.deepEqual(layout.pages.audio.order, ['a', 'c', 'b']);
  assert.equal(moveBlock(layout, 'audio', ids, 'a', -1), layout, 'déjà en tête : inchangé');
  assert.equal(moveBlock(layout, 'audio', ids, 'b', 1), layout, 'déjà en queue : inchangé');
  layout = setDensity(layout, 'audio', 'compact');
  layout = setAccent(layout, 'audio', '#336699');
  assert.equal(layout.pages.audio.density, 'compact');
  assert.equal(layout.pages.audio.accent, '#336699');
  assert.equal(setDensity(layout, 'audio', 'bof').pages.audio.density, 'normal');
  assert.equal(setAccent(layout, 'audio', 'bleu').pages.audio.accent, null);
  layout = setHidden(layout, 'audio', 'b', false);
  assert.deepEqual(layout.pages.audio.hidden, []);
  layout = resetPage(layout, 'audio');
  assert.deepEqual(layout, emptyLayout());
});

test('le déplacement reste dans le groupe de même parent', () => {
  const ids = ['a1', 'a2', 'b1', 'b2'];
  const layout = moveBlock(emptyLayout(), 'apparence', ids, 'a2', 1, ['a1', 'a2']);
  assert.equal(layout.pages.apparence, undefined, 'a2 est le dernier de son groupe');
  const moved = moveBlock(emptyLayout(), 'apparence', ids, 'b1', 1, ['b1', 'b2']);
  assert.deepEqual(moved.pages.apparence.order, ['a1', 'a2', 'b2', 'b1']);
});

test('les modifications ne changent pas la disposition d’origine', () => {
  const base = emptyLayout();
  setHidden(base, 'audio', 'x', true);
  assert.deepEqual(base, emptyLayout());
});

test('page de démarrage : valide, jamais « accueil », effaçable', () => {
  assert.equal(setStartPage(emptyLayout(), 'audio', PAGES).startPage, 'audio');
  assert.equal(setStartPage(emptyLayout(), 'inconnue', PAGES).startPage, null);
  assert.equal(setStartPage(setStartPage(emptyLayout(), 'audio', PAGES), null, PAGES).startPage, null);
  assert.equal(setStartPage(emptyLayout(), 'accueil', PAGES).startPage, null);
});

test('enregistrement local : aller-retour, clé et échecs du stockage', () => {
  const map = new Map();
  const storage = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  const layout = setHidden(emptyLayout(), 'scenes', 'recherche', true);
  assert.ok(saveLayout(storage, layout, PAGES));
  assert.ok(map.has(LAYOUT_KEY));
  assert.equal(LAYOUT_KEY, 'winterlight.layout.v1');
  assert.deepEqual(loadLayout(storage, PAGES), layout);
  assert.equal(saveLayout({ setItem() { throw new Error('quota'); } }, layout), false);
  assert.deepEqual(loadLayout({ getItem() { throw new Error('refusé'); } }), emptyLayout());
  assert.deepEqual(loadLayout(null), emptyLayout());
  assert.deepEqual(parseLayout(serialiseLayout(layout, PAGES), PAGES), layout);
});

test('le texte de l’accent reste lisible', () => {
  assert.equal(inkFor('#ffffff'), '#0b1410');
  assert.equal(inkFor('#000000'), '#ffffff');
  assert.equal(inkFor('n’importe quoi'), '#0b1410');
});
