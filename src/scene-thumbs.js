// Vignettes légères de chaque fond, livrées avec l'application (tools/thumbs.mjs) : un aperçu reste visible
// même pour un fond dont la boucle n'est pas téléchargée. { identifiant : adresse }
const files = import.meta.glob?.('./editor/thumbs/*.jpg', { eager: true, query: '?url', import: 'default' }) ?? {};
export const sceneThumbs = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.split('/').pop().slice(0, -4), url]));
