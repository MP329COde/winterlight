// Morceaux de GLSL de l'eau libre : fond de galets des hauts-fonds, glace de rive, eau calme
// (lac) et eau courante (rivière). Assemblés par reflective-surface.js.

// Nombre d'objets posés dans un lac dont l'eau tient compte (neige fondante, ronds).
export const MAX_OBSTACLES = 16;

export const shallows = `
  // Réseaux de lumière : les rides font lentilles et dessinent au fond des filets clairs qui bougent.
  float wlCausticNet(vec2 p, float t) {
    p += vec2(wlNoise(p * .7 + t * .23), wlNoise(p * .7 + 19. - t * .19)) * 1.3;
    float a = 1. - abs(wlNoise(p * 1.9 + t * .31) * 2. - 1.), b = 1. - abs(wlNoise(p * 2.6 - t * .27 + 7.) * 2. - 1.);
    return pow(a * b, 5.);
  }
  // Nappes lentes de la lueur venue du fond.
  float wlPools(vec2 p, float t) {
    return smoothstep(.42, .85, wlFbm(p * .55 + vec2(t * .07, -t * .05))) * (.75 + .5 * wlNoise(p * 2.2 - t * .4));
  }
  // Fond de galets : une pierre par cellule, teintes mêlées, joints de sable sombre.
  vec3 wlPebbles(vec2 p) {
    vec2 i = floor(p), f = fract(p); float best = 9., next = 9.; vec2 id = i;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y); float d = length(g + wlHash2(i + g) * .8 + .1 - f);
      if (d < best) { next = best; best = d; id = i + g; } else next = min(next, d);
    }
    float tone = wlHash(id + 3.);
    vec3 stone = mix(vec3(.07, .072, .075), vec3(.19, .155, .11), smoothstep(.2, .75, tone));
    stone = mix(stone, vec3(.27, .27, .25), smoothstep(.82, .9, wlHash(id + 9.)));
    stone *= .75 + .5 * wlNoise(p * 5.);
    return mix(vec3(.035, .032, .026), stone * (1.1 - best * .5), smoothstep(.0, .14, next - best));
  }
  // Ce qu'on voit à travers l'eau : le fond, absorbé par l'épaisseur (le rouge part le premier).
  vec3 wlThrough(vec3 deep, vec3 bed, float depth) {
    return mix(deep, bed, exp(-depth * vec3(5., 3.2, 2.7)));
  }
`;

// Surface d'un lac : houle croisée, risées par plaques, hauts-fonds, glace de rive, objets posés dans l'eau.
export const lakeSurface = `
    vec3 wlView = normalize(vWlWorld - cameraPosition);
    vec2 wlP = vWlWorld.xz + wlSeed;
    float wlT = wlTime * wlWaveSpeed, wlFar = length(vWlWorld - cameraPosition);
    mat2 wlTurn = mat2(wlWind.x, -wlWind.y, wlWind.y, wlWind.x);
    vec2 wlQ = wlTurn * wlP / wlWaveScale;
    // Clapotis : la ligne d'eau avance et recule le long de la rive.
    float wlEdge = wlShore(vWlLocal);
    wlEdge += .045 * min(1.5, wlRipple) * sin(wlT * 1.6 + wlNoise(wlP * 1.3) * 7.) * (1. - smoothstep(.0, .9, wlEdge));
    float wlAir = min(1., abs(windGust));
    // Risées : le vent froisse l'eau par plaques qui se déplacent ; ailleurs, elle reste un miroir.
    float wlGustPatch = smoothstep(.3, .72, wlFbm(wlP * vec2(.11, .17) + vec2(wlTime * .045, wlTime * .012)));
    float wlForce = wlRipple * (.35 + .65 * wlAir) * (.25 + 1.5 * wlGustPatch);
    vec2 wlSlope = ((wlWaves(wlQ, wlT) * .075 * wlForce + wlSwell(wlQ, wlT) * .016 * wlSwellAmp) * wlTurn
      + wlRings(wlP * 1.1, wlTime) * .08 * wlDrops) / (1. + wlFar * .022);
    // Glace de rive : plaque mince au bord irrégulier, ourlée d'un liseré clair.
    float wlReach = wlShoreIce * (.25 + 1.5 * wlFbm(wlP * .8));
    float wlCrust = wlShoreIce > 0. ? 1. - smoothstep(wlReach - .05, wlReach + .02, wlEdge + (wlNoise(wlP * 6.) - .5) * .18) : 0.;
    float wlRim = wlShoreIce > 0. ? (1. - smoothstep(.0, .06, abs(wlEdge - wlReach))) : 0.;
    float wlCover = 1. - smoothstep(.0, .35, wlEdge + (wlFbm(wlP * 1.6) - .5) * .9);
    // Objets dans l'eau : liseré sombre, neige gorgée d'eau et ronds qui s'en éloignent.
    float wlSlush = 0., wlWet = 0.;
    for (int i = 0; i < WL_OBSTACLES; i++) {
      vec4 o = wlObstacle[i];
      if (o.z <= 0.) continue;
      vec2 d = vWlWorld.xz - o.xy; float size = min(o.z, o.w);
      float k = length(d / o.zw), gap = (k - 1.) * size + (wlFbm(wlP * 2.4 + float(i)) - .5) * .5;
      if (gap > 3.) continue;
      wlSlush = max(wlSlush, (1. - smoothstep(.0, .45, gap)) * smoothstep(.3, .65, wlFbm(wlP * 3.3 - wlTime * .03) + .3 * (1. - gap)));
      wlWet = max(wlWet, 1. - smoothstep(.0, .9, gap));
      wlSlope += normalize(d + .0001) * sin(gap * 21. - wlTime * 3.2) * exp(-max(gap, 0.) * 2.2) * .03 * (.4 + wlRipple) / (1. + wlFar * .03);
    }
    wlSlope *= 1. - wlCrust * .93;
    // Hauts-fonds : profondeur croissante depuis la rive, fond vu par réfraction.
    float wlDepth = (smoothstep(.0, 2.6, wlEdge + (wlFbm(wlP * .7) - .5) * .8) * 1.1 + .03) * mix(1.8, .3, wlClarity);
    vec2 wlInto = wlView.xz / max(.22, -wlView.y) * wlDepth;
    vec3 wlDeep = wlDepth < 1. ? wlThrough(diffuse, wlPebbles((wlP + wlInto + wlSlope * .7) * 6.5), wlDepth) : diffuse;
    diffuseColor.rgb = mix(wlDeep, diffuse * .55, wlWet * .6);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34, .47, .6) + .12 * wlNoise(wlP * 9.), wlCrust * (.5 + .35 * wlFbm(wlP * 2.)));
    diffuseColor.rgb += vec3(.3, .36, .42) * wlRim * step(.3, wlNoise(wlP * 4.));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55, .66, .8), wlSlush * .85);
    wlCover = max(wlCover, wlSlush * .75);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .8, .88), 1. - smoothstep(.0, .35, wlEdge + (wlFbm(wlP * 1.6) - .5) * .9));
    float wlRough = clamp(.025 + .2 * min(1., wlForce) + wlFrost + .14 * wlCrust + .3 * wlSlush, 0., 1.);
    vec3 wlEmit = vec3(0.);
    float wlOpen = (1. - wlCover) * (1. - wlCrust);
    if (wlCaustics > 0.) wlEmit += vec3(.3, .55, .65) * wlCausticNet((wlP + wlInto * .6 + wlSlope * .8) * 2.4, wlT) * wlCaustics * .16 * exp(-wlDepth * 2.) * wlOpen;
    if (wlGlow > 0.) wlEmit += wlGlowColor * wlPools(wlP + wlSlope * 3., wlT) * wlGlow * .22 * (.6 + 1.6 * wlCausticNet(wlP * 1.7 + wlSlope * 2., wlT)) * wlOpen;
    float wlStreak = .05 * min(1., wlForce * 2.) + .012 * wlRipple;
    float wlClear = 1. - exp(-wlDepth * 3.);`;

// Eau courante : la surface est portée par le courant (deux phases croisées, sans étirement sans fin) ;
// écume, fond et pierres noyées viennent des attributs calculés par river-flow.js.
export const riverSurface = `
    vec3 wlView = normalize(vWlWorld - cameraPosition);
    float wlFar = length(vWlWorld - cameraPosition);
    vec2 wlP = vWlCoord + wlSeed;
    vec2 wlTan = normalize(vWlTan), wlPerp = vec2(-wlTan.y, wlTan.x);
    float wlDepth = vWlInfo.x, wlFoam = vWlInfo.y, wlEdge = vWlInfo.z, wlFall = vWlInfo.w;
    float wlSpeed = length(vWlFlow);
    float wlT = wlTime * wlWaveSpeed;
    float wlAge0 = fract(wlT / 1.3), wlAge1 = fract(wlT / 1.3 + .5), wlMix1 = abs(1. - 2. * wlAge0);
    vec2 wlP0 = wlP - vWlFlow * (wlAge0 - .5) * 1.3, wlP1 = wlP - vWlFlow * (wlAge1 - .5) * 1.3 + vec2(7.3, 3.1);
    // Rides étirées dans le sens du courant, plus creusées dans l'eau vive.
    vec2 wlFlowSlope = mix(wlRapids(wlP0 / wlWaveScale, wlT), wlRapids(wlP1 / wlWaveScale, wlT + 4.), wlMix1) / sqrt(wlMix1 * wlMix1 + (1. - wlMix1) * (1. - wlMix1));
    float wlForce = .016 + .02 * min(2., wlSpeed) + .06 * wlFoam + .012 * min(1., abs(windGust));
    wlFlowSlope *= wlForce * (.4 + 1.2 * wlRipple) / (1. + wlFar * .03);
    vec2 wlSlope = wlTan * wlFlowSlope.x + wlPerp * wlFlowSlope.y
      + wlRings(vWlWorld.xz * 1.3, wlTime) * .05 * wlDrops * (1. - min(1., wlSpeed)) / (1. + wlFar * .03);
    // Écume : des filaments emportés, d'autant plus serrés que l'eau est brassée.
    // L'écume est portée moins loin que les rides : au-delà, le courant tordu par les rochers la tirait en spirales.
    vec2 wlF0 = wlP - vWlFlow * (wlAge0 - .5) * .45, wlF1 = wlP - vWlFlow * (wlAge1 - .5) * .45 + vec2(7.3, 3.1);
    float wlGrain = mix(wlFroth(wlF0), wlFroth(wlF1), wlMix1);
    // Bulles : un grain fin qui crible la mousse.
    wlGrain += (mix(wlNoise(wlF0 * 41.), wlNoise(wlF1 * 41.), wlMix1) - .5) * .35;
    float wlWhite = smoothstep(1.02 - wlFoam * .72, 1.24 - wlFoam * .62, wlGrain + .22 * wlFoam) * min(1., wlFoam * 2.2);
    // Chute : longues mèches blanches qui tombent, lèvre claire et lisse en haut.
    float wlSheet = wlNoise(vec2(wlP.y * 9., wlP.x * 1.3 - wlTime * 5.)) * .65 + wlNoise(vec2(wlP.y * 23., wlP.x * 3. - wlTime * 8.)) * .35;
    wlWhite = max(wlWhite, wlFall * smoothstep(.28, .78, wlSheet + wlFall * .12));
    // Glace accrochée aux berges, là où l'eau est lente.
    float wlReach = wlShoreIce * (.08 + .75 * smoothstep(.3, .75, wlFbm(wlP * vec2(.55, 1.4)))) * (1. - smoothstep(.25, .9, wlSpeed * (1. - wlEdge * .5)) * .5);
    float wlCrust = wlShoreIce > 0. ? (1. - smoothstep(wlReach - .04, wlReach + .02, wlEdge + (wlNoise(wlP * 7.) - .5) * .14)) * (1. - wlFall) : 0.;
    float wlRim = wlShoreIce > 0. ? (1. - smoothstep(.0, .05, abs(wlEdge - wlReach))) * (1. - wlFall) : 0.;
    wlSlope *= 1. - wlCrust * .93;
    wlWhite *= 1. - wlCrust * .8;
    // Fond vu à travers : réfraction par la pente, pierres noyées plus claires et plus proches.
    vec2 wlRay = wlView.xz / max(.22, -wlView.y) * wlDepth;
    vec2 wlBedAt = wlP + vec2(dot(wlRay, wlTan), dot(wlRay, wlPerp)) + wlFlowSlope * (.7 + wlDepth);
    vec3 wlBed = wlPebbles(wlBedAt * 7.);
    wlBed = mix(wlBed, vec3(.14, .135, .12) * (.6 + .8 * wlFbm(wlBedAt * 6.)), vWlStone);
    wlDepth *= mix(1.8, .3, wlClarity);
    vec3 wlDeep = wlThrough(diffuse, wlBed, wlDepth);
    diffuseColor.rgb = mix(wlDeep, vec3(.34, .47, .6) + .12 * wlNoise(wlP * 9.), wlCrust * (.55 + .35 * wlFbm(wlP * 2.)));
    diffuseColor.rgb += vec3(.3, .36, .42) * wlRim * step(.3, wlNoise(wlP * 4.));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2, .32, .4), wlFall * .55);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.68, .77, .87), wlWhite);
    float wlCover = clamp(max(wlWhite, wlFall * .7), 0., 1.);
    float wlRough = clamp(.03 + .045 * min(2., wlSpeed) + .25 * wlFoam + wlFrost + .12 * wlCrust, 0., 1.);
    vec3 wlEmit = vec3(0.);
    float wlOpen = (1. - wlCover) * (1. - wlCrust);
    if (wlCaustics > 0.) wlEmit += vec3(.3, .55, .65) * wlCausticNet(wlBedAt * 2.4, wlT) * wlCaustics * .16 * exp(-wlDepth * 2.) * wlOpen;
    if (wlGlow > 0.) wlEmit += wlGlowColor * wlPools(wlP - vWlFlow * wlT * .15 + wlSlope * 3., wlT) * wlGlow * .22 * (.6 + 1.6 * wlCausticNet(wlBedAt * 1.7, wlT)) * wlOpen;
    float wlStreak = .012 + .02 * min(1.5, wlSpeed);
    float wlClear = 1. - exp(-wlDepth * 4.);`;

export const riverHelpers = `
  // Pente des rides d'eau courante : bosses allongées dans le sens (x) du courant, en deux finesses.
  float wlRapidHeight(vec2 p, float t) {
    return wlNoise(p * vec2(1.7, 3.4)) + .5 * wlNoise(p * vec2(4.3, 7.9) + t * .7) + .22 * wlNoise(p * vec2(11., 17.) - t * 1.3);
  }
  vec2 wlRapids(vec2 p, float t) {
    float e = .035, h = wlRapidHeight(p, t);
    return vec2(wlRapidHeight(p + vec2(e, 0.), t) - h, wlRapidHeight(p + vec2(0., e), t) - h) / e;
  }
  // Étirement constant : une échelle qui suivrait la vitesse dessinerait des courbes de niveau.
  float wlFroth(vec2 p) {
    return .55 * wlNoise(p * vec2(2.4, 6.5)) + .3 * wlNoise(p * vec2(7., 14.) + 5.) + .15 * wlNoise(p * 27.);
  }
`;

export const swell = `
  // Houle : quelques trains réguliers qui se croisent, déformés pour ne pas faire de grille.
  vec2 wlSwell(vec2 p, float t) {
    p += (vec2(wlNoise(p * .21), wlNoise(p * .21 + 31.)) - .5) * 3.;
    vec2 slope = vec2(0.);
    vec2 d = vec2(.35, .94); slope += d * cos(dot(p, d) * 2.1 - t * 1.5);
    d = vec2(-.62, .78); slope += d * cos(dot(p, d) * 3.3 - t * 1.9) * .6;
    d = vec2(.93, .36); slope += d * cos(dot(p, d) * 5.2 - t * 2.4) * .35;
    return slope;
  }
`;
