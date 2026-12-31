// Réglages des effets de rendu approfondis : relief et rugosité des matières, occlusion, ombres douces,
// reflet du sol, diffusion sous la surface, poussière, lumière volumétrique et étalonnage par tons.
// Module pur (ni DOM ni three.js) : partagé par les réglages, la clé des boucles et l'interface.
export const EFFECT_RANGES = {
  surfaceDetail: [0, 2], aoStrength: [0, 2], shadowSoftness: [0, 2], floorReflection: [0, 1], subsurface: [0, 2],
  airDust: [0, 2], volumetric: [0, 2],
  vibrance: [-1, 1], gradeShadows: [-1, 1], gradeHighlights: [-1, 1]
};
export const EFFECT_DEFAULTS = {
  surfaceDetail: 1, aoStrength: 1, shadowSoftness: 1, floorReflection: .3, subsurface: 1,
  airDust: 1, volumetric: 1,
  vibrance: 0, gradeShadows: 0, gradeHighlights: 0
};
export const EFFECT_KEYS = Object.keys(EFFECT_DEFAULTS);
// Étalonnage par tons : fait partie des ambiances d'image (src/settings.js).
export const GRADE_KEYS = ['vibrance', 'gradeShadows', 'gradeHighlights'];

// Uniformes partagés par tous les matériaux : un curseur agit sans recompiler ni parcourir la scène.
export const effectUniforms = { wlSurface: { value: 1 }, wlSubsurface: { value: 1 } };
export function setEffects(settings) {
  effectUniforms.wlSurface.value = settings.surfaceDetail ?? 1;
  effectUniforms.wlSubsurface.value = settings.subsurface ?? 1;
}
