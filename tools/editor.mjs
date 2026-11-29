#!/usr/bin/env node
// Éditeur visuel des scènes (développement uniquement).
//   npm run editor                    ouvre l'éditeur dans le navigateur
//   npm run editor -- --port 5180 --no-open
// Les scènes sont enregistrées dans content/scenes/, les modèles dans content/models/
// (ou dans WINTERLIGHT_CONTENT_DIR si cette variable est définie).
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { editorPlugin } from './editor-server.mjs';
import { contentDir } from './scene-files.mjs';

const { values } = parseArgs({ options: {
  port: { type: 'string', default: '5174' },
  host: { type: 'string', default: '127.0.0.1' },
  'no-open': { type: 'boolean', default: false },
  help: { type: 'boolean', default: false }
} });
if (values.help) {
  console.log('Usage : npm run editor -- [--port 5174] [--host 127.0.0.1] [--no-open]');
  process.exit(0);
}
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Port invalide : ${values.port}`);

const dir = contentDir();
const server = await createServer({
  configFile: false,
  // Cache distinct : ne perturbe pas le serveur de développement de l'application (npm run dev).
  cacheDir: 'node_modules/.vite-editor',
  plugins: [editorPlugin({ dir })],
  server: { host: values.host, port, strictPort: true, open: values['no-open'] ? false : '/editor.html',
    // Les fichiers écrits par l'éditeur ne déclenchent aucun rechargement de la page.
    watch: { ignored: [`${dir}/**`] } },
  clearScreen: false
});
await server.listen();
console.log(`Éditeur Winterlight : http://${values.host}:${port}/editor.html`);
console.log(`Contenu : ${dir}`);
