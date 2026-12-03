// L'application affiche une page par entrée du menu (showPage) ; ces tests, écrits pour une page unique,
// ont besoin de toutes les sections à la fois. La feuille de style les rend visibles sans changer le code.
export async function showAllPages(page) {
  await page.addInitScript(() => {
    addEventListener('DOMContentLoaded', () => {
      if (window.__singlePage) return;
      const style = document.createElement('style');
      style.textContent = 'main section[id][hidden], main .columns[hidden] { display: revert !important; }';
      document.head.append(style);
    });
  });
}
