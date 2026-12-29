// L'assistant dans sa propre fenêtre : le panneau y est déplacé tel quel (conversation et commandes gardées),
// puis rendu à l'éditeur quand la fenêtre se ferme.
export function detachable(panel, root, onClosed) {
  let popup = null;
  function back() {
    if (!popup) return;
    const closing = popup;
    popup = null;
    root.append(panel);
    if (!closing.closed) closing.close();
    onClosed();
  }
  addEventListener('beforeunload', () => popup?.close());
  return {
    get window() { return popup && !popup.closed ? popup : null; },
    open() {
      popup = open('', 'winterlight-assistant', 'popup,width=460,height=820');
      if (!popup) return;
      const page = popup.document;
      page.title = 'Winterlight · Assistant';
      page.head.replaceChildren(...[...document.querySelectorAll('style, link[rel="stylesheet"]')].map(node => page.importNode(node, true)));
      for (const { name, value } of document.documentElement.attributes) page.documentElement.setAttribute(name, value);
      page.body.className = document.body.className;
      // Même habillage que l'éditeur, sans sa grille.
      const shell = page.createElement('div');
      for (const { name, value } of root.attributes) if (name !== 'id') shell.setAttribute(name, value);
      shell.classList.remove('ai-open');
      shell.classList.add('ai-detached');
      shell.dataset.aiDock = 'window';
      shell.style.cssText = root.style.cssText;
      shell.append(panel);
      page.body.replaceChildren(shell);
      root.classList.remove('ai-open');
      panel.hidden = false;
      popup.addEventListener('pagehide', back);
    },
    close: back
  };
}
