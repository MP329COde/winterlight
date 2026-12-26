// Accumulation de la neige au fil de la session (réglage snowAccumulation).
// Fonction pure : fraction 0..1 de l'épaisseur finale, selon le temps écoulé et la vitesse.
// Le moteur la recalcule au plus une fois par seconde et l'écrit dans un uniform partagé
// (snowDepth), lu par les shaders du sol, des rochers et des surfaces horizontales.

// Durée (en secondes) pour atteindre l'épaisseur maximale.
export const SNOW_ACCUMULATION_SECONDS = { slow: 1800, normal: 600, fast: 180 };

// Fonte (redoux, mode 'thaw') : le manteau complet s'amincit jusqu'à quelques plaques.
export const SNOW_THAW_SECONDS = 600;
export const SNOW_THAW_DEPTH = .05;

// Fraction posée dès le départ : une fine base de neige fraîche, jamais un sol nu.
export const SNOW_BASE_DEPTH = .12;

// 'off' : pas d'accumulation, la scène garde son manteau complet (fraction 1).
export function snowAccumulationProgress(seconds, mode = 'off') {
  if (mode === 'thaw') {
    const k = Math.min(1, Math.max(0, Number.isFinite(seconds) ? seconds / SNOW_THAW_SECONDS : 0));
    return 1 - (1 - SNOW_THAW_DEPTH) * k;
  }
  const duration = SNOW_ACCUMULATION_SECONDS[mode];
  if (!duration) return 1;
  const t = Math.min(1, Math.max(0, Number.isFinite(seconds) ? seconds / duration : 0));
  // Ralentissement progressif (la neige tombe vite au début, puis se tasse) : monotone, borné.
  const eased = 1 - (1 - t) * (1 - t);
  return SNOW_BASE_DEPTH + (1 - SNOW_BASE_DEPTH) * eased;
}

// Épaisseur effective : fraction de l'accumulation multipliée par l'épaisseur finale (snowDepthMax).
export function snowThickness(progress, depthMax = 1) {
  return Math.max(0, Math.min(1, progress)) * depthMax;
}

// Réglages de flocons : taille, densité, vitesse de chute, amplitude de balancement et dérive.
// 'fluffy' (défaut) reproduit exactement le comportement précédent.
export const SNOW_STYLES = {
  fine: { size: .7, density: 1.35, speed: 1.15, sway: .8, drift: .8 },
  fluffy: { size: 1, density: 1, speed: 1, sway: 1, drift: 1 },
  blizzard: { size: 1.15, density: 1.7, speed: 1.6, sway: 1.35, drift: 2.2 }
};

export function snowStyleLook(style = 'fluffy') {
  return SNOW_STYLES[style] ?? SNOW_STYLES.fluffy;
}

// Uniforms partagés (même objet dans tous les matériaux neigeux) : une seule écriture par seconde.
// snowDepth : progression 0..1 ; snowThickness : progression × épaisseur finale (snowDepthMax).
export const snowDepthUniforms = { snowDepth: { value: 1 }, snowThickness: { value: 1 }, snowEdges: { value: 0 } };

// Couverture des surfaces horizontales (toits, rebords, rochers, souches, branches) : 0 = nues, 1 = pleines.
// Lue par les matériaux neigeux (materials.js, surface-detail.js) ; 1 par défaut, donc inchangée hors accumulation.
export const snowCoverUniforms = { snowCoverage: { value: 1 } };

// Neige mouillée (0 sèche, 1 détrempée) : monte vite au début du redoux, nulle hors fonte.
export const snowWetUniforms = { snowWet: { value: 0 } };

// Couverture 0..1 pour une progression 0..1 : lissée (la neige se pose vite au début, puis se tasse).
export function snowCoverFraction(progress) {
  const t = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  return t * t * (3 - 2 * t);
}

// Relèvement du sol (m) par unité d'épaisseur au-dessus de la référence : 0 à 1, négatif en dessous.
// Même valeur que le shader du sol (snow-ground.js, .4) et que le suivi des flocons (snow-material.js).
export const SNOW_RISE = .4;
export function snowRise(thickness) {
  return (thickness - 1) * SNOW_RISE;
}

// Met à jour les uniforms partagés pour une durée écoulée (secondes) ; debug >= 0 remplace la progression (captures).
// permanent : couche que rien ne retire (ni la fonte, ni le début d'accumulation, ni l'épaisseur finale).
export function setSnowDepth(seconds, mode = 'off', depthMax = 1, debug = -1, permanent = 0) {
  const progress = debug >= 0 ? Math.min(1, debug) : snowAccumulationProgress(seconds, mode);
  snowDepthUniforms.snowDepth.value = Math.max(progress, Math.min(1, permanent));
  snowDepthUniforms.snowThickness.value = Math.max(snowThickness(progress, depthMax), permanent);
  snowCoverUniforms.snowCoverage.value = Math.max(snowCoverFraction(progress), snowCoverFraction(permanent));
  snowWetUniforms.snowWet.value = mode === 'thaw' ? Math.min(1, .25 + (1 - progress) * 2) * (1 - Math.min(1, permanent)) : 0;
  return progress;
}
