// Ce que l'assistant reçoit de l'éditeur avec chaque demande : scène ouverte, sélection, éléments.
const round = list => list.map(v => Math.round(v * 100) / 100);
const MAX_LISTED = 40, MAX_SELECTED = 6;

export function describeEditor(doc, selected = []) {
  if (!doc) return '';
  const lines = [`Scène ouverte : ${doc.id}${doc.base ? ` (base ${doc.base})` : ''}, ${doc.elements.length} élément(s) ajouté(s).`];
  if (doc.camera) lines.push(`Caméra : position ${round(doc.camera.position)}, cible ${round(doc.camera.target)}, fov ${doc.camera.fov}.`);
  if (Object.keys(doc.settings ?? {}).length) lines.push(`Ambiance propre : ${JSON.stringify(doc.settings)}`);
  if (selected.length) {
    lines.push(`Sélection de l’utilisateur (« ceci », « ça » la désignent) :`);
    for (const item of selected.slice(0, MAX_SELECTED)) {
      const element = item.kind === 'element' && doc.elements.find(entry => entry.id === item.id);
      lines.push(element ? `- ${JSON.stringify(element)}` : `- objet de la scène de base « ${item.name ?? item.species} »`);
    }
    if (selected.length > MAX_SELECTED) lines.push(`- … ${selected.length - MAX_SELECTED} autre(s)`);
  }
  if (doc.elements.length) {
    lines.push('Éléments (id type position) :', ...doc.elements.slice(0, MAX_LISTED).map(item => `${item.id} ${item.type} ${round(item.position)}`));
    if (doc.elements.length > MAX_LISTED) lines.push(`… ${doc.elements.length - MAX_LISTED} autre(s) : voir get_scene.`);
  }
  return lines.join('\n');
}
