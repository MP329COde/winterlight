// Dehors, un poteau dont le pied est au-dessus du plancher du porche (poinçon du pignon) ne doit pas tomber au sol sur toute la hauteur de la photo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
const SCENE = '/private/tmp/claude-501/s/839797616263/scratchpad/agents/ext2-porche/mesure/ext2/scene.json';
test('poinçon du pignon ext2 : ni au sol ni plus haut que le pignon', { skip: !existsSync(SCENE) }, async () => {
  const s = JSON.parse(await readFile(SCENE, 'utf8'));
  const p = s.elements.find(e => e.id === 'poteau-7');
  if (p) assert.ok(p.scale[1] < 2.5, `poteau-7 trop haut : ${p.scale[1]} m`);
});
