// Deux façades d'une même maison se rejoignent au coin. Une façade de face arrêtée trop tôt, parce qu'un poteau ou une ombre a brouillé
// le relief, est prolongée jusqu'au mur de côté si la photo montre bien du mur à cet endroit.
// panneaux : [{ axe, valeur, contour: [[u, y], …] }] ; estMur(point 3D) : vrai si ce point tombe sur la maison ou sur un objet posé devant elle.
// Rend [{ i, contour }] pour les façades à prolonger.
export function fermerCoins(panneaux, estMur, metre, { portee = 2, mini = .06 } = {}) {
  const suite = [];
  panneaux.forEach((p, i) => {
    if (p.axe !== 2 || p.pignon) return; let contour = p.contour; const u = contour.map(c => c[0]), y = contour.map(c => c[1]), y0 = Math.min(...y), y1 = Math.max(...y);
    for (const s of [-1, 1]) {
      const bout = s > 0 ? Math.max(...u) : Math.min(...u), bord = p.contour.filter(c => Math.abs(c[0] - bout) < .05 * metre).map(c => c[1]);
      if (bord.length < 2 || Math.max(...bord) - Math.min(...bord) < .7 * (y1 - y0)) continue; // pas un bord vertical : l'étirer mettrait le mur de travers
      const cote = panneaux.filter(q => q.axe === 0 && s * (q.valeur - bout) > mini * metre && s * (q.valeur - bout) < portee * metre).filter(q => {
        const w = q.contour.map(c => c[0]), v = q.contour.map(c => c[1]); return Math.abs(Math.max(...w) - p.valeur) < .6 * metre && Math.min(...v) < y1 - .5 * metre && Math.max(...v) > y0 + .5 * metre;
      }).sort((a, b) => Math.abs(a.valeur - bout) - Math.abs(b.valeur - bout))[0]; if (!cote) continue;
      let vus = 0, total = 0; for (const a of [.15, .4, .65, .9]) for (const b of [.2, .4, .6, .8]) { total++; if (estMur([bout + (cote.valeur - bout) * a, y0 + (y1 - y0) * b, p.valeur])) vus++; }
      if (vus < total * .7) continue; contour = contour.map(c => Math.abs(c[0] - bout) < .05 * metre ? [cote.valeur, c[1]] : c);
    }
    if (contour !== p.contour) suite.push({ i, contour });
  });
  return suite;
}
