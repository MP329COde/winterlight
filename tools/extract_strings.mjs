// Liste les textes français de l'interface (gabarits, attributs, appels t()).
import { readFileSync } from 'node:fs';
// src/component-models.js : libellés intégrés du décor (choix, familles, paramètres) ; sans gabarit HTML.
const files = ['src/app.js', 'src/onboarding.js', 'src/page-customize.js', 'src/decor-models.js', 'src/component-models.js', 'src/reference-scenes.js'];
const found = new Set();
const add = text => {
  text = text.replace(/\s+/g, ' ').trim();
  if (!text || !/[a-zA-ZÀ-ÿ]/.test(text) || text.includes('${') || /^[\w-]+$/.test(text) && !/[A-ZÀ-Ý]/.test(text[0])) return;
  found.add(text);
};
for (const file of files) {
  let src; try { src = readFileSync(file, 'utf8'); } catch { continue; }
  if (file !== 'src/component-models.js') for (const m of src.matchAll(/>([^<>`]+)</g)) add(m[1]);
  for (const m of src.matchAll(/(?:aria-label|title|label)="([^"$]+)"/g)) add(m[1]);
  for (const m of src.matchAll(/\bt\('((?:[^'\\]|\\.)+)'/g)) add(m[1]);
  for (const m of src.matchAll(/\? '([^']+)' : '([^']+)'/g)) { add(m[1]); add(m[2]); }
  for (const m of src.matchAll(/(?:name|title|description|label|detail): '([^']+)'/g)) add(m[1]);
  for (const m of src.matchAll(/\['[\w-]+', '([^']+)'(?:, '([^']+)')?\]/g)) { add(m[1]); if (m[2]) add(m[2]); }
  for (const m of src.matchAll(/: '([A-ZÀ-Ý][^']{2,})'/g)) add(m[1]);
}
console.log(JSON.stringify([...found].sort(), null, 1));
