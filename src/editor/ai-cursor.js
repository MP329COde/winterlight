// Curseur de l'assistant : montre où il agit (objet dans la vue, bouton de l'interface) et ce qu'il fait.
// Purement visuel : il ne clique sur rien et laisse passer la souris de l'utilisateur.
const ARROW = '<svg viewBox="0 0 24 24" width="28" height="28"><path d="M4 2l16 9-7 2-3 8z" fill="var(--accent-primary)" stroke="var(--bg-window)" stroke-width="1.8" stroke-linejoin="round"/></svg>';

export function createAiCursor() {
  const tag = document.createElement('span');
  const node = Object.assign(document.createElement('div'), { className: 'ai-cursor', hidden: true, innerHTML: ARROW });
  node.setAttribute('aria-hidden', 'true');
  node.append(tag);
  document.body.append(node);
  let x = innerWidth / 2, y = innerHeight / 2, rest = null;
  let placed = false;
  function show(label) {
    // Première apparition sans cible : au milieu de la fenêtre.
    if (!placed) { placed = true; x = innerWidth / 2; y = innerHeight / 2; node.style.transform = `translate(${x}px, ${y}px)`; }
    node.hidden = false;
    if (label !== undefined) tag.textContent = label ? `IA · ${label}` : 'IA';
    clearTimeout(rest);
    // Sans nouvelle action, le curseur s'efface.
    rest = setTimeout(() => { node.hidden = true; }, 120000);
  }
  // « follow » : suivi image par image, sans transition.
  function move(px, py, label, follow = false) {
    show(label);
    node.classList.toggle('follow', follow);
    x = Math.max(4, Math.min(innerWidth - 30, px)); y = Math.max(4, Math.min(innerHeight - 30, py));
    node.style.transform = `translate(${x}px, ${y}px)`;
  }
  function click() {
    const ring = Object.assign(document.createElement('i'), { className: 'ai-cursor-ring' });
    ring.style.left = `${x}px`; ring.style.top = `${y}px`;
    document.body.append(ring);
    setTimeout(() => ring.remove(), 600);
  }
  // Éclat à l'endroit où un objet vient de se poser (ou de disparaître) : anneau au sol et étincelles.
  function burst(px, py, kind = 'place') {
    const spot = Object.assign(document.createElement('div'), { className: `ai-burst ${kind}` });
    spot.style.left = `${px}px`; spot.style.top = `${py}px`;
    spot.append(document.createElement('b'), ...Array.from({ length: 8 }, (_, i) => {
      const spark = document.createElement('i');
      spark.style.setProperty('--angle', `${i * 45 + (px % 40)}deg`);
      return spark;
    }));
    document.body.append(spot);
    setTimeout(() => spot.remove(), 900);
  }
  // Vers un bouton ou un panneau de l'éditeur.
  function point(target, label) {
    const box = target?.getBoundingClientRect();
    if (!box?.width) return show(label);
    move(box.left + box.width / 2, box.top + box.height / 2, label);
  }
  return { move, point, click, burst, say: label => show(label), hide: () => { node.hidden = true; } };
}
