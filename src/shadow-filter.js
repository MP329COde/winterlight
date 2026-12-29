import * as THREE from 'three';

// Ombres des lumières ponctuelles (feu, lampes) : three les lit au texel le plus proche, ce qui dessine
// des marches d'escalier sur les murs en incidence rasante, même en PCFSoftShadowMap (seules les lumières
// directionnelles y sont interpolées). Ici : neuf prises, chacune interpolée entre ses quatre texels.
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
// Neuf prises sur un disque, dans le plan perpendiculaire au rayon : en diagonales du cube, elles dessinaient
// des losanges au bord des grandes ombres (couronne éclairée de loin).
const SOFT = /* glsl */`
			#if defined( SHADOWMAP_TYPE_PCF_SOFT )
				float spread = max( shadowRadius, 2.0 ) * 3.0 * texelSize.y;
				vec3 side = normalize( cross( bd3D, abs( bd3D.y ) < 0.99 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 ) ) );
				vec3 rise = cross( side, bd3D );
				shadow = 0.0;
				for ( int i = 0; i < 9; i ++ ) {
					float r = sqrt( ( float( i ) + 0.5 ) / 9.0 ) * spread, turn = float( i ) * 2.399963;
					vec3 tap = bd3D + ( side * cos( turn ) + rise * sin( turn ) ) * r;
					shadow += wlPointCompare( shadowMap, cubeToUV( tap, texelSize.y ), dp, texelSize );
				}
				shadow *= ( 1.0 / 9.0 );
			#elif defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_VSM )`;

export function patchPointShadows(source) {
  return source
    .replace('float getPointShadow(', `${BILINEAR}\tfloat getPointShadow(`)
    .replace(/#if defined\( SHADOWMAP_TYPE_PCF \) \|\| defined\( SHADOWMAP_TYPE_PCF_SOFT \) \|\| defined\( SHADOWMAP_TYPE_VSM \)(?=\s*vec2 offset = vec2\( - 1, 1 \) \* shadowRadius \* texelSize\.y;)/, SOFT);
}

THREE.ShaderChunk.shadowmap_pars_fragment = patchPointShadows(THREE.ShaderChunk.shadowmap_pars_fragment);
