import * as THREE from 'three';

// Flocons rendus comme un objectif photographique les verrait :
//  - position calculée sur le GPU à partir de graines fixes (voir snow.js, même loi) ;
//  - défocalisation : cercle de confusion selon l'écart à la distance de mise au point,
//    énergie conservée (un flocon flou est plus grand mais plus ténu, avec un léger liseré) ;
//  - flou de mouvement : traînée orientée selon la vitesse à l'écran pendant l'obturation ;
//  - bord toujours anticrénelé sur au moins un pixel, taille minimale avec atténuation :
//    jamais de point carré ni de pixel isolé qui scintille ;
//  - silhouette irrégulière (agrégats) ; cristaux : petit disque à peine hexagonal, branches très fines
//    et peu contrastées, et surtout un bref éclat spéculaire (glint) quand une facette renvoie la lumière.
export const snowVertex = `
  attribute float flakeSize;
  attribute float phase;
  attribute float speed;
  uniform float viewportHeight;
  uniform float sizeScale;
  uniform int flakeStyle;
  uniform float swayScale; // amplitude des oscillations latérales (1 = inchangé)
  uniform float fall;
  uniform float drift;
  uniform float time;
  uniform float fallRate;
  uniform float driftRate;
  uniform float shutter;
  uniform float focusDistance;
  uniform float aperture;
  uniform float pixelRatio;
  uniform vec4 domain;   // minX, largeur, minZ, profondeur
  uniform vec2 heights;  // haut, bas du volume de chute
  uniform sampler2D field;
  uniform float useField;
  uniform float fieldRise; // relèvement (m) du sol enneigé, même loi que le shader du sol (snow-ground.js)
  uniform vec3 snowLight;
  varying vec3 vLight;
  varying float vAlpha;
  varying float vBlur;
  varying vec2 vDir;
  varying float vLength;
  varying float vRadius;
  varying float vSize;
  varying float vSeed;
  varying float vDepth;

  // Même loi que snowSway() (snow.js) : balancement propre à chaque flocon, hélice, rafales.
  // Lumières de la scène (material.lights) : un flocon est éclairé là où il se trouve.
  #if NUM_DIR_LIGHTS > 0
    struct DirectionalLight { vec3 direction; vec3 color; };
    uniform DirectionalLight directionalLights[NUM_DIR_LIGHTS];
  #endif
  #if NUM_POINT_LIGHTS > 0
    struct PointLight { vec3 position; vec3 color; float distance; float decay; };
    uniform PointLight pointLights[NUM_POINT_LIGHTS];
  #endif
  // Diffusion par un flocon (rapportée à une diffusion isotrope) : la glace diffuse surtout vers
  // l'avant. Large lobe de Henyey-Greenstein (g = 0,55) mêlé à une part isotrope, plus un halo
  // étroit (g = 0,92) : face à la lune ou à une lampe, les flocons s'allument ; dos à elles, ils restent ternes.
  float hg(float g, float c) { return (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * c, 1e-4), 1.5); }
  float scatterPhase(float c) { return .7 + .3 * hg(.55, c) + .004 * hg(.92, c); }

  vec2 sway(float t, float p) {
    float amplitude = .55 + .9 * fract(p * 3.17);
    float spin = 2.6 + 1.6 * sin(p * 4.3);
    float gust = pow(.5 + .5 * sin(t * .19 + .3 * sin(p)), 4.0);
    return swayScale * vec2(
      amplitude * (.06 * sin(t * .8 + p) + .025 * sin(t * 1.93 + p * 2.7)) + .012 * sin(t * spin + p * 5.1) + .22 * gust,
      amplitude * .045 * sin(t * .57 + p * 1.9) + .012 * cos(t * spin + p * 5.1) + .05 * gust);
  }
  // Vitesse latérale (dérivée centrée) : sert à la traînée de l'obturateur.
  vec2 swayRate(float t, float p) {
    return (sway(t + .02, p) - sway(t - .02, p)) * 25.0;
  }
  vec2 toScreen(vec3 p) {
    vec4 clip = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    // Largeur déduite de la projection (aspect = P[1][1] / P[0][0]) : seule la hauteur est fournie.
    vec2 size = vec2(viewportHeight * projectionMatrix[1][1] / projectionMatrix[0][0], viewportHeight);
    return clip.xy / max(clip.w, 1e-4) * .5 * size;
  }

  void main() {
    float height = heights.x - heights.y;
    vec2 s = sway(time, phase);
    float y = heights.x - mod(heights.x - position.y + fall * speed, height);
    float x = domain.x + mod(position.x - domain.x + drift + s.x, max(domain.y, 1e-4));
    float z = position.z + s.y;
    vec3 p = vec3(x, y, z);
    float floorY = heights.y;
    if (useField > .5) floorY = texture2D(field, vec2((x - domain.x) / domain.y, (z - domain.z) / max(domain.w, 1e-4))).r + fieldRise;

    vec4 viewPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * viewPosition;
    float depth = max(.05, -viewPosition.z);
    vDepth = depth;

    // Éclairage par flocon, évalué une fois par sommet : lumière d'ambiance de la scène (snowLight)
    // modulée par la diffusion vers l'avant de la lumière principale, plus les sources ponctuelles
    // proches (feu, lampes, lanternes) avec leur atténuation réelle.
    vec3 viewDir = normalize(viewPosition.xyz);
    float phaseSum = 0.0, phaseWeight = 0.0;
    #if NUM_DIR_LIGHTS > 0
      for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
        float w = dot(directionalLights[i].color, vec3(.2126, .7152, .0722));
        phaseSum += w * scatterPhase(dot(viewDir, directionalLights[i].direction));
        phaseWeight += w;
      }
    #endif
    vec3 light = snowLight * (phaseWeight > 0.0 ? phaseSum / phaseWeight : 1.0);
    #if NUM_POINT_LIGHTS > 0
      vec3 warm = vec3(0.0);
      for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
        vec3 toLight = pointLights[i].position - viewPosition.xyz;
        float dist = max(length(toLight), .05);
        float attenuation = 1.0 / max(pow(dist, pointLights[i].decay), .01);
        if (pointLights[i].distance > 0.0) {
          float k = clamp(1.0 - pow(dist / pointLights[i].distance, 4.0), 0.0, 1.0);
          attenuation *= k * k;
        }
        warm += pointLights[i].color * attenuation * scatterPhase(dot(viewDir, toLight / dist));
      }
      // Albédo ≈ 0,9, réflexion diffuse (ρ/π), la diffusion propre au flocon s'y ajoute au fragment.
      light += min(warm * .16, vec3(3.0));
    #endif
    vLight = light;
    vSeed = fract(phase * 7.31);

    // Diamètre net en pixels, puis cercle de confusion de l'objectif.
    // Projection exacte : pixels par mètre à cette profondeur = P[1][1]·H/2 / profondeur.
    float sharp = flakeSize * sizeScale * projectionMatrix[1][1] * viewportHeight * .5 / depth;
    // Un cristal reste petit (plaquette de 2 à 4 mm) : les réglages qui grossissent le modèle donnent
    // plus d'éclat, pas de grandes étoiles.
    if (flakeStyle == 2) sharp *= .5;
    float coc = aperture * abs(1.0 / depth - 1.0 / focusDistance) * viewportHeight;
    // Plafonné : un disque de flou plus grand coûterait beaucoup de remplissage pour un flocon à peine visible.
    coc = min(coc, 18.0 * pixelRatio);
    float diameter = sharp + coc;
    vBlur = coc / max(diameter, 1e-3);

    // Traînée pendant l'ouverture de l'obturateur (vitesse instantanée du flocon).
    vec2 rate = swayRate(time, phase);
    vec3 velocity = vec3(driftRate + rate.x, -fallRate * speed, rate.y);
    vec2 delta = toScreen(p) - toScreen(p - velocity * shutter);
    float streak = min(length(delta), 40.0 * pixelRatio);
    vDir = streak > 1e-3 ? vec2(delta.x, -delta.y) / streak : vec2(0.0, 1.0);

    // Jamais moins de 1,6 px : en dessous, la lumière est étalée sur 1,6 px et atténuée.
    float minimum = 1.6;
    float energy = diameter < minimum ? (diameter / minimum) * (diameter / minimum) : 1.0;
    diameter = max(diameter, minimum);
    vRadius = diameter * .5;
    vLength = streak;
    vSize = diameter + streak + 2.0;
    gl_PointSize = vSize;

    // Lumière conservée : flou et traînée étalent la même énergie sur une plus grande surface.
    float spread = (sharp * sharp) / max(diameter * diameter, 1e-3) * diameter / (diameter + streak);
    vAlpha = energy * clamp(mix(1.0, spread, .85), .05, 1.0);
    vAlpha *= smoothstep(.25, .9, depth) * (1.0 - smoothstep(16.0, 40.0, depth));
    // Au loin, un flocon n'est plus qu'un grain ténu, pas une étoile : la lumière d'un sous-pixel
    // se perd aussi dans la diffusion de l'air chargé de neige.
    vAlpha *= mix(1.0, .75, smoothstep(6.0, 22.0, depth));
    vAlpha *= smoothstep(heights.x, heights.x - .35, y);
    vAlpha *= step(floorY, y);
  }
`;

export const snowFragment = `
  uniform int flakeStyle;
  uniform vec3 snowLight;
  uniform vec3 snowTint; // teinte multiplicative des flocons (blanc = inchangé)
  uniform vec3 fogColor;
  uniform float fogDensity;
  uniform float time;
  varying vec3 vLight;
  varying float vAlpha;
  varying float vBlur;
  varying vec2 vDir;
  varying float vLength;
  varying float vRadius;
  varying float vSize;
  varying float vSeed;
  varying float vDepth;
  void main() {
    if (vAlpha < .002) discard;
    // Coordonnées en pixels autour du centre du sprite.
    vec2 q = (gl_PointCoord - .5) * vSize;
    float along = clamp(dot(q, vDir), -.5 * vLength, .5 * vLength);
    vec2 local = q - along * vDir;
    float radius = vRadius;
    float focus = 1.0 - smoothstep(.15, .6, vBlur);
    // Silhouette d'agrégat irrégulière ou cristal, seulement pour un flocon net et assez gros.
    float detail = focus * smoothstep(3.0, 9.0, radius * 2.0) * (1.0 - smoothstep(2.0, 8.0, vLength));
    // Le flocon tournoie en tombant : rotation lente propre à chacun, et léger aplatissement
    // quand il se présente de biais (plaquette vue par la tranche).
    float spin = time * (vSeed - .5) * 2.4 + vSeed * 40.0;
    float cs = cos(spin), sn = sin(spin);
    vec2 turned = mat2(cs, sn, -sn, cs) * local;
    turned.y /= mix(1.0, .62 + .38 * abs(cos(time * (.9 + vSeed) + vSeed * 17.0)), detail);
    float d = length(turned);
    float angle = atan(turned.y, turned.x);
    if (flakeStyle == 0) {
      // Agrégat : contour presque rond, finement irrégulier. Des lobes à 3 ou 5 harmoniques
      // marqués dessinaient des trèfles et des cœurs.
      radius *= 1.0 + detail * (.07 * sin(5.0 * angle + vSeed * 40.0) + .05 * sin(7.0 * angle + vSeed * 17.0)
        + .03 * sin(11.0 * angle + vSeed * 29.0));
    } else if (flakeStyle == 2) {
      // Plaquette : contour à peine hexagonal, plus petit que l'enveloppe des branches.
      radius *= 1.0 - detail * (.3 - .05 * cos(6.0 * angle));
    }
    float r = d / max(radius, 1e-3);
    // Bord anticrénelé : au moins un pixel, plus doux si l'image est floue.
    // Un flocon est un agrégat translucide : même net, son bord se fond sur près de la moitié du rayon.
    float soft = max(1.0, radius * mix(.5, .95, vBlur));
    float coverage = 1.0 - smoothstep(radius - soft, radius + .5, d);
    // Agrégat net : un amas de cristaux, pas un disque plein. Densité inégale (grumeaux) et
    // cœur plus dense que la frange, que la lumière traverse.
    float clumps = .5 + .5 * sin(angle * 3.0 + vSeed * 23.0 + r * 5.0) * sin(angle * 2.0 - vSeed * 11.0 + r * 7.0);
    coverage *= mix(1.0, (.55 + .45 * clumps) * (1.0 - .35 * smoothstep(.2, 1.0, r)), detail);
    // Poudreuse : cœur plus dense, halo diffus.
    if (flakeStyle == 1) coverage *= 1.0 - .55 * smoothstep(0.0, radius, d);
    if (flakeStyle == 2) {
      // Six branches d'un demi-pixel, translucides : on les devine sur un cristal proche et net,
      // elles disparaissent dès qu'il est flou ou lointain. Distance au plus proche des trois axes.
      float axis = d * abs(sin(3.0 * angle));
      float arm = (1.0 - smoothstep(.25, .9, axis)) * (1.0 - smoothstep(vRadius * .8, vRadius, d));
      coverage = max(coverage, .28 * detail * arm);
    }
    // Défocalisation : tache douce et translucide, à peine plus claire sur son pourtour (comme
    // l'aberration sphérique d'un objectif), et nuancée à l'intérieur — jamais un disque plat.
    float bokeh = smoothstep(.25, .8, vBlur);
    float rim = smoothstep(.5, .92, r) * (1.0 - smoothstep(.92, 1.1, r));
    float mottle = .9 + .1 * sin(q.x * .35 + vSeed * 31.0) * sin(q.y * .29 - vSeed * 19.0);
    coverage *= mix(1.0, (.62 + .3 * rim) * mottle, bokeh);
    float alpha = coverage * vAlpha;
    if (alpha < .003) discard;
    // Un flocon renvoie et diffuse vers l'avant presque toute la lumière reçue (albédo ≈ 0,9) ;
    // vLight porte déjà la diffusion directionnelle et les sources proches.
    float scatter = 1.5 + .5 * vSeed;
    // Cristal : bref éclat spéculaire (≈ 1/20 du temps, quelques images) quand une facette s'aligne
    // sur la lumière. Au loin, simple point qui scintille ; de près, l'éclat reste concentré au cœur.
    float glint = 0.0;
    if (flakeStyle == 2) {
      float facet = pow(max(0.0, sin(time * (1.7 + 1.9 * vSeed) + vSeed * 60.0)), 48.0);
      glint = facet * 3.2 * mix(1.0, 1.0 - smoothstep(0.0, radius * .6, d), detail);
      scatter *= .85;
    }
    // La glace et l'air piégé diffusent un peu plus le bleu : un flocon n'est jamais blanc pur.
    vec3 albedo = snowTint * vec3(.93, .96, 1.0);
    float transmission = exp(-fogDensity * fogDensity * vDepth * vDepth);
    vec3 color = mix(fogColor, vLight * albedo * (scatter + glint), transmission);
    gl_FragColor = vec4(color, alpha * .82 * transmission);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createSnowMaterial() {
  const field = new THREE.DataTexture(new Float32Array([0]), 1, 1, THREE.RedFormat, THREE.FloatType);
  field.needsUpdate = true;
  return new THREE.ShaderMaterial({
    // lights : les flocons reçoivent les lumières de la scène (diffusion vers la lune, lueur du feu).
    lights: true,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
      viewportHeight: { value: 1 }, pixelRatio: { value: 1 },
      sizeScale: { value: 1 }, swayScale: { value: 1 }, flakeStyle: { value: 0 }, snowTint: { value: new THREE.Color(1, 1, 1) },
      fall: { value: 0 }, drift: { value: 0 }, time: { value: 0 }, fallRate: { value: 1 }, driftRate: { value: 0 },
      shutter: { value: 1 / 60 }, focusDistance: { value: 8 }, aperture: { value: .03 },
      domain: { value: new THREE.Vector4(0, 1, 0, 1) }, heights: { value: new THREE.Vector2(1, 0) },
      field: { value: field }, useField: { value: 0 }, fieldRise: { value: 0 },
      snowLight: { value: new THREE.Color(.55, .65, .8) }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }
    },
    vertexShader: snowVertex, fragmentShader: snowFragment,
    transparent: true, depthWrite: false
  });
}

// Carte de hauteurs → texture flottante échantillonnée sans filtrage (WebGL2 : R32F).
export function snowFieldTexture({ data, size }) {
  const texture = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.FloatType);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}
