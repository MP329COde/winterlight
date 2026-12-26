// Mise en forme minimale des réponses (gras, code, listes, titres), construite nœud par nœud :
// le texte du modèle n'est jamais interprété comme du HTML.
const make = (tag, text) => Object.assign(document.createElement(tag), text === undefined ? {} : { textContent: text });

function inline(parent, text) {
  for (const part of text.split(/(\*\*[^*]+\*\*|`[^`]+`)/)) {
    if (!part) continue;
    if (part.startsWith('**') && part.endsWith('**')) parent.append(make('strong', part.slice(2, -2)));
    else if (part.startsWith('`') && part.endsWith('`')) parent.append(make('code', part.slice(1, -1)));
    else parent.append(part);
  }
  return parent;
}

export function renderMarkdown(source) {
  const out = [];
  let list = null, code = null;
  for (const line of String(source).split('\n')) {
    if (line.startsWith('```')) {
      if (code) code = null;
      else { code = make('code', ''); out.push(make('pre')); out.at(-1).append(code); list = null; }
      continue;
    }
    if (code) { code.textContent += `${line}\n`; continue; }
    const item = /^\s*(?:([-*•])|(\d+)[.)])\s+(.*)/.exec(line);
    if (item) {
      const tag = item[2] ? 'OL' : 'UL';
      if (list?.tagName !== tag) { list = make(tag.toLowerCase()); out.push(list); }
      list.append(inline(make('li'), item[3]));
      continue;
    }
    list = null;
    if (!line.trim()) continue;
    const heading = /^#{1,4}\s+(.*)/.exec(line);
    out.push(inline(make(heading ? 'h4' : 'p'), heading ? heading[1] : line));
  }
  return out;
}
