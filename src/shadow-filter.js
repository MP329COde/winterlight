import * as THREE from 'three';

// Ombres douces à durcissement au contact : nette au pied de l'objet, de plus en plus floue à mesure qu'elle
// s'en éloigne, comme sous une vraie source étendue. Pour chaque pixel : on cherche d'abord ce qui fait écran
// (profondeur moyenne des obstacles), on en déduit la largeur de la pénombre, puis on filtre sur cette largeur.
//  - feu et lampes : pénombre exacte, taille de la source = shadow.radius × SOURCE mètres ;
//  - lune, soleil, spots : même loi, dans l'espace de leur carte.
// Hors de la pénombre (rien ne fait écran, ou tout), une seule prise suffit : c'est le cas de presque toute l'image.
// Aucun tirage au hasard : rien ne scintille d'une image à l'autre. Le seuil s'éloigne avec l'écart de la prise
// (biais en cône) : une paroi rasante ne se fait pas d'ombre à elle-même.
// three lit les cartes des lumières ponctuelles au texel le plus proche, ce qui dessine des marches d'escalier :
// chaque prise est ici interpolée entre ses quatre texels.
// Le remplacement vise le texte du shader de three : test/shadow-filter.test.js échoue s'il change.
const SEARCH = 8, TAPS = 9;
// Prises réparties sur un disque unité (spirale de Vogel), écrites en dur dans le shader : x, y, distance au centre.
const disk = (name, count) => `const vec3 ${name}[${count}] = vec3[${count}](${Array.from({ length: count }, (_, n) => {
  const r = Math.sqrt((n + .5) / count), turn = n * 2.399963;
  return `vec3(${[r * Math.cos(turn), r * Math.sin(turn), r].map(v => v.toFixed(5)).join(', ')})`;
}).join(', ')});`;
const HELPERS = /* glsl */`
	float wlPointCompare( sampler2D depths, vec2 uv, float compare, vec2 texel ) {
		vec2 st = uv / texel - 0.5;
		vec2 f = fract( st ), base = ( floor( st ) + 0.5 ) * texel;
		return mix(
			mix( texture2DCompare( depths, base, compare ), texture2DCompare( depths, base + vec2( texel.x, 0.0 ), compare ), f.x ),
			mix( texture2DCompare( depths, base + vec2( 0.0, texel.y ), compare ), texture2DCompare( depths, base + texel, compare ), f.x ),
			f.y );
	}
	${disk('wlSearch', SEARCH)}
	${disk('wlTaps', TAPS)}
	// Carte plane. spot : profondeur en perspective, la distance à la source se lit dans 1 − z.
	float wlPlaneShadow( sampler2D depths, vec2 mapSize, float radius, vec3 at, bool spot ) {
		vec2 texel = 1.0 / mapSize;
		float widest = min( 12.0 * texel.x, 0.004 * max( radius, 0.5 ) ), found = 0.0, total = 0.0;
		for ( int i = 0; i < ${SEARCH}; i ++ ) {
			vec3 tap = wlSearch[ i ] * widest;
			float limit = spot ? 1.0 - ( 1.0 - at.z ) * ( 1.0 + tap.z ) : at.z - tap.z;
			float depth = unpackRGBAToDepth( texture2D( depths, at.xy + tap.xy ) );
			if ( depth < limit ) { found += depth; total += 1.0; }
		}
		if ( total < 0.5 || total > ${SEARCH}.0 - 0.5 ) return wlPointCompare( depths, at.xy, at.z, texel );
		float spread = 1.3 * texel.x;
		{
			found /= total;
			float gap = spot ? 0.03 * max( 0.0, ( 1.0 - found ) / max( 1.0 - at.z, 1e-5 ) - 1.0 ) : 0.009 * ( at.z - found );
			spread = clamp( gap * radius, spread, max( widest, spread ) );
		}
		float lit = 0.0;
		for ( int i = 0; i < ${TAPS}; i ++ ) {
			vec3 tap = wlTaps[ i ] * spread;
			float limit = spot ? 1.0 - ( 1.0 - at.z ) * ( 1.0 + tap.z ) : at.z - tap.z;
			lit += wlPointCompare( depths, at.xy + tap.xy, limit, texel );
		}
		return lit / ${TAPS}.0;
	}
	float getSpotShadow( sampler2D depths, vec2 mapSize, float intensity, float bias, float radius, vec4 coord ) {
		#if defined( SHADOWMAP_TYPE_PCF_SOFT ) && ! defined( USE_REVERSED_DEPTH_BUFFER )
			vec3 at = coord.xyz / coord.w;
			at.z += bias;
			if ( at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0 || at.z > 1.0 ) return 1.0;
			return mix( 1.0, wlPlaneShadow( depths, mapSize, radius, at, true ), intensity );
		#else
			return getShadow( depths, mapSize, intensity, bias, radius, coord );
		#endif
	}
`;
// Source ponctuelle. Écarts mesurés en radians autour du rayon ; un texel de la face en vaut 4 × texelSize.y.
const SOURCE = .05;
const POINT = /* glsl */`
			#if defined( SHADOWMAP_TYPE_PCF_SOFT ) && ! defined( USE_REVERSED_DEPTH_BUFFER )
				float grain = 4.0 * texelSize.y, range = shadowCameraFar - shadowCameraNear;
				float size = max( shadowRadius, 0.5 ) * ${SOURCE.toFixed(3)};
				float widest = clamp( 1.5 * size / max( lightToPositionLength, 0.3 ), 2.5 * grain, 10.0 * grain );
				vec3 side = normalize( cross( bd3D, abs( bd3D.y ) < 0.99 ? vec3( 0.0, 1.0, 0.0 ) : vec3( 1.0, 0.0, 0.0 ) ) );
				vec3 rise = cross( side, bd3D );
				float found = 0.0, total = 0.0;
				for ( int i = 0; i < ${SEARCH}; i ++ ) {
					vec3 tap = wlSearch[ i ] * widest;
					float depth = unpackRGBAToDepth( texture2D( shadowMap, cubeToUV( bd3D + side * tap.x + rise * tap.y, texelSize.y ) ) );
					if ( depth < dp * ( 1.0 - tap.z ) ) { found += depth; total += 1.0; }
				}
				if ( total < 0.5 || total > ${SEARCH}.0 - 0.5 ) shadow = wlPointCompare( shadowMap, cubeToUV( bd3D, texelSize.y ), dp, texelSize );
				else {
					float spread = 1.2 * grain;
					float near = found / total * range + shadowCameraNear;
					spread = clamp( size * max( 0.0, lightToPositionLength - near ) / max( near * lightToPositionLength, 1e-3 ), spread, max( widest, spread ) );
					shadow = 0.0;
					for ( int i = 0; i < ${TAPS}; i ++ ) {
						vec3 tap = wlTaps[ i ] * spread;
						shadow += wlPointCompare( shadowMap, cubeToUV( bd3D + side * tap.x + rise * tap.y, texelSize.y ), dp * ( 1.0 - tap.z ), texelSize );
					}
					shadow *= ( 1.0 / ${TAPS}.0 );
				}
			#elif defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_VSM ) || defined( SHADOWMAP_TYPE_PCF_SOFT )`;
const PLANE = /* glsl */`
		#elif defined( SHADOWMAP_TYPE_PCF_SOFT ) && ! defined( USE_REVERSED_DEPTH_BUFFER )

			shadow = wlPlaneShadow( shadowMap, shadowMapSize, shadowRadius, shadowCoord.xyz, false );

		#elif defined( SHADOWMAP_TYPE_PCF_SOFT )`;

export function patchPointShadows(source) {
  return source
    // Ombre plane d'abord : le texte ajouté ensuite pour les lumières ponctuelles porte les mêmes directives.
    .replace(/#elif defined\( SHADOWMAP_TYPE_PCF_SOFT \)(?=\s*vec2 texelSize = vec2\( 1\.0 \) \/ shadowMapSize;\s*float dx = texelSize\.x;)/, PLANE.trim())
    // getShadow est déclaré avant les fonctions ajoutées, qui s'en servent dans les autres types d'ombre.
    .replace('float getShadow(', `float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord );\n${HELPERS}\n\tfloat getShadow(`)
    .replace(/#if defined\( SHADOWMAP_TYPE_PCF \) \|\| defined\( SHADOWMAP_TYPE_PCF_SOFT \) \|\| defined\( SHADOWMAP_TYPE_VSM \)(?=\s*vec2 offset = vec2\( - 1, 1 \) \* shadowRadius \* texelSize\.y;)/, POINT);
}
export const patchSpotShadows = source => source.replace('getShadow( spotShadowMap[ i ]', 'getSpotShadow( spotShadowMap[ i ]');

THREE.ShaderChunk.shadowmap_pars_fragment = patchPointShadows(THREE.ShaderChunk.shadowmap_pars_fragment);
THREE.ShaderChunk.lights_fragment_begin = patchSpotShadows(THREE.ShaderChunk.lights_fragment_begin);
