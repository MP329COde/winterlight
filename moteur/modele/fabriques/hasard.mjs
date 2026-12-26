// Hasard à graine : la même scène donne toujours les mêmes formes.
export const hasard = graine => () => { graine = graine + 0x6D2B79F5 | 0; let t = Math.imul(graine ^ graine >>> 15, 1 | graine); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
// Graine tirée du type et de la place sur la photo : ajouter ou retirer un autre élément ne change pas la forme de celui-ci.
export const graineDuLieu = (type, boite) => [...`${type}:${Math.round((boite[0] + boite[2]) / 20)}:${Math.round((boite[1] + boite[3]) / 20)}`].reduce((g, c) => (g * 31 + c.charCodeAt(0)) % 9973, 7);
export const teinte = (c, f) => c.map(v => Math.max(0, Math.min(255, v * f)));
