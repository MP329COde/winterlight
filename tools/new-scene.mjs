#!/usr/bin/env node
// Crée un nouveau fond décrit en données, prêt à être édité et précalculé.
//   npm run new-scene -- mon-fond --base fireplace --label "Mon fond"
//   bases : fireplace, forest, tree, night, cabin, empty
import { parseArgs } from 'node:util';
import { NEW_SCENE_BASES, createSceneData, isBaseId } from '../src/scene-data.js';
import { checkId, contentDir, saveScene } from './scene-files.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  base: { type: 'string', default: 'empty' },
  label: { type: 'string' },
  help: { type: 'boolean', default: false }
} });

if (values.help || positionals.length !== 1) {
  console.log(`Usage : npm run new-scene -- <id> [--base ${NEW_SCENE_BASES.join('|')}] [--label "Nom affiché"]`);
  process.exit(values.help ? 0 : 1);
}
try {
  const id = checkId(positionals[0]);
  if (isBaseId(id)) throw new Error(`« ${id} » est une scène existante : ouvrez-la dans l’éditeur pour la surcharger.`);
  if (!NEW_SCENE_BASES.includes(values.base)) throw new Error(`Base inconnue : ${values.base} (attendu : ${NEW_SCENE_BASES.join(', ')}).`);
  const dir = contentDir();
  await saveScene(dir, createSceneData({ id, base: values.base, label: values.label || id }), { create: true });
  console.log(`Scène créée : ${dir}/scenes/${id}.json (ajoutée au catalogue de précalcul).`);
  console.log('Éditez-la avec : npm run editor');
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
