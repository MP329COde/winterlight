// Formes de toit courbes et montée de chaque toit. Module pur (lu par le plan, le rendu et les vignettes).
export const CURVED_ROOFS = ['spire', 'dome', 'onion'];
// Toits sans pente où poser une lucarne.
export const NO_DORMER = ['flat', 'crenel', 'butterfly', ...CURVED_ROOFS];
// Profil d'un toit tourné : [rayon, hauteur], en fractions du rayon de base et de la montée.
export const CURVES = {
  spire: [[1.08, 0], [.84, .08], [0, 1]],
  dome: [[1.04, 0], [1, .03], [.98, .2], [.91, .4], [.79, .58], [.62, .73], [.43, .85], [.22, .93], [.1, .95], [.09, 1.06], [0, 1.1]],
  onion: [[.82, 0], [.8, .08], [.99, .2], [1.06, .33], [.96, .47], [.72, .6], [.42, .72], [.2, .82], [.09, .9], [0, 1]]
};

export const curveRadius = block => Math.min(block.width, block.depth) / 2;

export function curveRise(block) {
  const r = curveRadius(block), { type, pitch } = block.roof;
  const rise = type === 'spire' ? r * Math.tan(pitch * Math.PI / 180) * 1.35 : type === 'dome' ? r * (.55 + pitch / 100) : r * (1.3 + pitch / 55);
  return Math.min(16, rise);
}

// Hauteur (au-dessus des murs) d'un toit courbe à la distance d de son axe.
export function curveHeight(block, d) {
  const at = d / curveRadius(block), rise = curveRise(block), line = CURVES[block.roof.type];
  for (let i = line.length - 1; i > 0; i--) {
    const [r1, y1] = line[i], [r0, y0] = line[i - 1];
    if (at >= Math.min(r0, r1) && at <= Math.max(r0, r1)) return rise * (y0 + (y1 - y0) * (at - r0) / (r1 - r0 || 1));
  }
  return 0;
}
