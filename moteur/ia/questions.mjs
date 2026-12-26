// Questions fermées posées à l'assistant. Un petit modèle choisit bien dans une liste courte, mais préfère parfois une place dans la liste :
// la même question est donc posée dans des ordres différents, et seule une majorité nette est crue. Module pur.

// Numéro choisi dans une réponse, 1 à n, ou null. Le dernier nombre compte : certains modèles expliquent avant de conclure.
export function lireChoix(texte, n) { const l = [...String(texte ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').matchAll(/\d+/g)].map(m => +m[0]).filter(v => v >= 1 && v <= n); return l.at(-1) ?? null; }
// Ordres : la liste, la liste retournée, puis décalée de moitié ; chaque réponse change ainsi de place.
export function ordres(n, essais) { const l = Array.from({ length: n }, (_, i) => i), m = n >> 1; return [l, [...l].reverse(), [...l.slice(m), ...l.slice(0, m)]].slice(0, essais); }

// choix : [{ id, texte }]. Rend { id, voix, essais } si une majorité stricte existe, sinon { id: null }. Deux premières voix identiques suffisent.
export async function choisir(demander, question, choix, images, { essais = 3 } = {}) {
  const voix = new Map(); let poses = 0;
  for (const ordre of ordres(choix.length, essais)) {
    const texte = await demander(`${question}\nAnswer with the number only.\n${ordre.map((k, i) => `${i + 1}. ${choix[k].texte}`).join('\n')}`, images), c = lireChoix(texte, choix.length); poses++;
    if (c !== null) { const id = choix[ordre[c - 1]].id, v = (voix.get(id) ?? 0) + 1; voix.set(id, v); if (v > essais / 2) return { id, voix: v, essais: poses }; }
  }
  return { id: null, voix: Math.max(0, ...voix.values()), essais: poses };
}

// Réponse par nom : le choix le plus tard cité dans la réponse (le nom le plus long à égalité), ou null.
export function lireNom(texte, choix) {
  const t = String(texte ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').toLowerCase(); let trouve = null;
  for (const c of choix) { const n = c.texte.toLowerCase(), i = t.lastIndexOf(n); if (i < 0) continue; if (!trouve || i > trouve.i || (i === trouve.i && n.length > trouve.n.length)) trouve = { id: c.id, i, n }; }
  return trouve?.id ?? null;
}

// Pour une zone que rien n'explique : trois questions, dans trois ordres ; la réponse se lit par nom, sinon par numéro.
// Seule une réponse identique aux trois est gardée ; sinon id est null.
export async function choisirUnanime(demander, question, choix, images, { essais = 3 } = {}) {
  const reponses = []; let poses = 0;
  for (const ordre of ordres(choix.length, essais)) {
    const texte = await demander(`${question}\nAnswer with the name only, exactly as written in the list.\n${ordre.map((k, i) => `${i + 1}. ${choix[k].texte}`).join('\n')}`, images), c = lireNom(texte, ordre.map(k => choix[k])) ?? (lireChoix(texte, choix.length) !== null ? choix[ordre[lireChoix(texte, choix.length) - 1]].id : null); poses++;
    reponses.push(c);
  }
  const id = reponses.length === essais && reponses[0] !== null && reponses.every(r => r === reponses[0]) ? reponses[0] : null;
  return { id, voix: reponses.filter(r => r !== null && r === id).length, essais: poses };
}
