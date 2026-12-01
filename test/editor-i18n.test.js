import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { t, registerLanguage, setLanguage } from '../src/i18n.js';

const dir = new URL('../tools/i18n/', import.meta.url);
const rows = readdirSync(dir).filter(f => f.endsWith('.psv')).sort()
  .flatMap(f => readFileSync(new URL(f, dir), 'utf8').split('\n').filter(line => line.trim()));

test('chaque ligne des .psv a 8 colonnes (fr|en|es|de|it|pt|zh|ja)', () => {
  for (const line of rows) assert.equal(line.split('|').length, 8, line.slice(0, 60));
});

test('l’éditeur : textes de la barre traduits en anglais, français inchangé', () => {
  const english = Object.fromEntries(rows.map(line => { const c = line.split('|'); return [c[0], c[1]]; }));
  registerLanguage('en', { ...english });
  setLanguage('en');
  assert.equal(t('Avant / après'), 'Before / after');
  assert.equal(t('Enregistrer'), 'Save');
  assert.equal(t('Mettre à l’échelle'), 'Change scale');
  setLanguage('fr');
  assert.equal(t('Avant / après'), 'Avant / après');
});
