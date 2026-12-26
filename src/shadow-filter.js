import * as THREE from 'three';

// Ombres des lumières ponctuelles (feu, lampes) : three les lit au texel le plus proche, ce qui dessine
// des marches d'escalier sur les murs en incidence rasante, même en PCFSoftShadowMap (seules les lumières
// directionnelles y sont interpolées). Ici : cinq prises, chacune interpolée entre ses quatre texels.
// Le remplacement vise le texte du shader de three : test/shadow-filter.test.js échoue s'il change.
const BILINEAR = /* glsl */`
	float wlPointCompare( sampler2D depths, vec2 uv, float compare, vec2 texel ) {
		vec2 st = uv / texel - 0.5;
		vec2 f = fract( st ), base = ( floor( st ) + 0.5 ) * texel;
		return mix(
			mix( texture2DCompare( depths, base, compare ), texture2DCompare( depths, base + vec2( texel.x, 0.0 ), compare ), f.x ),
			mix( texture2DCompare( depths, base + vec2( 0.0, texel.y ), compare ), texture2DCompare( depths, base + texel, compare ), f.x ),
			f.y );
	}
`;
// Écart des prises, en texels de la face du cube (un texel = 4 × texelSize.y) ; shadow.radius l'élargit.
const SOFT = /* glsl */`
			#if defined( SHADOWMAP_TYPE_PCF_SOFT )
				vec2 spread = vec2( - 1, 1 ) * max( shadowRadius, 2.0 ) * 2.0 * texelSize.y;
				shadow = (
					wlPointCompare( shadowMap, cubeToUV( bd3D, texelSize.y ), dp, texelSize ) * 2.0 +
					wlPointCompare( shadowMap, cubeToUV( bd3D + spread.xyy, texelSize.y ), dp, texelSize ) +
					wlPointCompare( shadowMap, cubeToUV( bd3D + spread.yyx, texelSize.y ), dp, texelSize ) +
					wlPointCompare( shadowMap, cubeToUV( bd3D + spread.xxx, texelSize.y ), dp, texelSize ) +
					wlPointCompare( shadowMap, cubeToUV( bd3D + spread.yxy, texelSize.y ), dp, texelSize )
				) * ( 1.0 / 6.0 );
			#elif defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_VSM )`;

export function patchPointShadows(source) {
  return source
    .replace('float getPointShadow(', `${BILINEAR}\tfloat getPointShadow(`)
    .replace(/#if defined\( SHADOWMAP_TYPE_PCF \) \|\| defined\( SHADOWMAP_TYPE_PCF_SOFT \) \|\| defined\( SHADOWMAP_TYPE_VSM \)(?=\s*vec2 offset = vec2\( - 1, 1 \) \* shadowRadius \* texelSize\.y;)/, SOFT);
}

THREE.ShaderChunk.shadowmap_pars_fragment = patchPointShadows(THREE.ShaderChunk.shadowmap_pars_fragment);
