import * as THREE from 'three';

// Rugosité filtrée (Tokuyoshi et Kaplanyan) : quand le relief d'une matière devient plus fin que le pixel, sa
// dispersion est rendue à la rugosité. Sans cela, un parquet ou des pierres vus de loin scintillent en points
// blancs, ou paraissent plus lisses qu'ils ne le sont de près. three.js ne filtre que la forme, pas le relief.
// Le remplacement vise le texte du shader de three : test/render-effects.test.js échoue s'il change.
const ANCHOR = 'material.roughness = min( material.roughness, 1.0 );';
export function patchRoughness(source) {
  return source.replace(ANCHOR, `${ANCHOR}
#if defined( USE_NORMALMAP ) || defined( USE_BUMPMAP )
{
	vec3 wlDx = dFdx( normal ), wlDy = dFdy( normal );
	float wlSpread = min( .318 * ( dot( wlDx, wlDx ) + dot( wlDy, wlDy ) ), .18 );
	float wlAlpha = material.roughness * material.roughness;
	material.roughness = min( sqrt( sqrt( wlAlpha * wlAlpha + wlSpread ) ), 1.0 );
}
#endif`);
}
THREE.ShaderChunk.lights_physical_fragment = patchRoughness(THREE.ShaderChunk.lights_physical_fragment);
