// Construit src/locales/*.json à partir de tools/i18n/*.psv
// (colonnes : fr|en|es|de|it|pt|zh|ja).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const langs = ['en', 'es', 'de', 'it', 'pt', 'zh', 'ja'];
const out = Object.fromEntries(langs.map(l => [l, {}]));
for (const file of readdirSync('tools/i18n').filter(f => f.endsWith('.psv')).sort()) {
  for (const [n, line] of readFileSync(`tools/i18n/${file}`, 'utf8').split('\n').entries()) {
    if (!line.trim()) continue;
    const cells = line.split('|');
    if (cells.length !== 8) throw new Error(`${file}:${n + 1} : ${cells.length} colonnes`);
    langs.forEach((l, i) => { out[l][cells[0]] = cells[i + 1]; });
  }
}
for (const l of langs) writeFileSync(`src/locales/${l}.json`, JSON.stringify(out[l], null, 1) + '\n');
console.log(`${Object.keys(out.en).length} textes × ${langs.length} langues`);
