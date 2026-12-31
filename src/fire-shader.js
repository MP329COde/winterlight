import * as THREE from 'three';

// Feu volumétrique : langues de flammes procédurales parcourues par lancer de rayons dans
// une boîte, déformées par le champ GPU de vitesse/chaleur. Sortie HDR pour le bloom ;
// `temperature` décale le spectre du rouge sombre (bois humide) au jaune-blanc (feu vif).
export const fireVertex = `
  varying vec3 localPosition;
  void main() {
    localPosition = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const fireFragment = `
  varying vec3 localPosition;
  uniform float time;
  uniform vec3 localCamera;
  uniform int steps;
  uniform float smokeEnabled;
  uniform float smokeStrength;
  uniform vec3 smokeOrigin;
  uniform vec2 smokeLean;
  uniform float smokeWidth;
  uniform float strength;
  uniform float wind;
  uniform sampler2D fluid;
  uniform float brightness;
  uniform float temperature;
  uniform vec3 flameShape; // hauteur, largeur et rapidité des langues de feu
  uniform float flameSpread; // étalement de la flambée le long des bûches (1 = inchangé)
  uniform vec3 flameTint;    // teinte multiplicative des flammes (blanc = inchangé)
  uniform float flameIntensity; // éclat des flammes (1 = inchangé)
  // Précalcul : durée de la boucle (s). Au-delà de 0, tout ce qui dépend du temps devient périodique
  // de cette durée : la dernière image de la boucle enchaîne exactement sur la première.
  uniform float loopPeriod;

  // Hachage sans sinus (stable en précision float, pas de motifs ni de bandes).
  float hash(vec3 p) {
    p = fract(p * .1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1., 0., 0.)), f.x), mix(hash(i + vec3(0., 1., 0.)), hash(i + vec3(1., 1., 0.)), f.x), f.y),
      mix(mix(hash(i + vec3(0., 0., 1.)), hash(i + vec3(1., 0., 1.)), f.x), mix(hash(i + vec3(0., 1., 1.)), hash(i + vec3(1., 1., 1.)), f.x), f.y), f.z);
  }
  // Turbulence fractale : octaves tournées pour éviter l'alignement sur la grille.
  float fbm(vec3 p, int octaves) {
    float value = 0.0, amplitude = .5;
    for (int i = 0; i < 4; i++) {
      if (i >= octaves) break;
      value += amplitude * noise(p);
      p = mat3(.8, .6, 0., -.6, .8, 0., 0., 0., 1.) * p * 2.03 + vec3(1.7, 9.2, 3.1);
      amplitude *= .5;
    }
    return value;
  }
  // Rayonnement du corps noir (loi de Planck sur trois bandes), en radiance linéaire.
  vec3 blackbody(float kelvin) {
    vec3 spectrum = exp(-vec3(23587.0, 26160.0, 31278.0) / kelvin) / pow(vec3(.61, .55, .46), vec3(5.0));
    return spectrum / max(spectrum.r, 1e-9);
  }
  // Bruit de gradient entrelacé : décale le départ de chaque rayon (supprime les bandes de pas).
  float interleaved(vec2 pixel) { return fract(52.9829189 * fract(dot(pixel, vec2(.06711056, .00583715)))); }

  // Vacillement global (même formule que fireFlicker côté JavaScript, qui module la lumière portée) :
  // somme de sinusoïdes de fréquences incommensurables, rapide et irrégulière, centrée sur 0.
  float flickerAt(float t) {
    return .34 * sin(t * 6.1) + .24 * sin(t * 9.7 + 1.3) + .18 * sin(t * 15.3 + 4.1) + .24 * sin(t * 2.3 + .7);
  }
  float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  // Bruit 1D lisse (vie de chaque langue).
  float noise1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash1(i), hash1(i + 1.0), f); }
  // Versions périodiques (période entière de cellules) pour la boucle précalculée.
  float noise1p(float x, float period) {
    float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(hash1(mod(i, period)), hash1(mod(i + 1.0, period)), f);
  }
  float noiseYp(vec3 p, float period) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float y0 = mod(i.y, period), y1 = mod(i.y + 1.0, period);
    return mix(
      mix(mix(hash(vec3(i.x, y0, i.z)), hash(vec3(i.x + 1., y0, i.z)), f.x), mix(hash(vec3(i.x, y1, i.z)), hash(vec3(i.x + 1., y1, i.z)), f.x), f.y),
      mix(mix(hash(vec3(i.x, y0, i.z + 1.)), hash(vec3(i.x + 1., y0, i.z + 1.)), f.x), mix(hash(vec3(i.x, y1, i.z + 1.)), hash(vec3(i.x + 1., y1, i.z + 1.)), f.x), f.y), f.z);
  }
  // Vitesse ramenée à un nombre entier de périodes sur la boucle (inchangée hors précalcul).
  float loopRate(float rate, float period) { return period > 0.0 ? max(1.0, floor(rate * period + .5)) / period : rate; }
  // Vacillement périodique : mêmes sinusoïdes, fréquences calées sur la boucle.
  float flickerLoop(float t, float period) {
    if (period <= 0.0) return flickerAt(t);
    float k = 6.28318530718 / period;
    return .34 * sin(floor(6.1 / k + .5) * k * t) + .24 * sin(floor(9.7 / k + .5) * k * t + 1.3)
      + .18 * sin(floor(15.3 / k + .5) * k * t + 4.1) + .24 * sin(floor(2.3 / k + .5) * k * t + .7);
  }

  void main() {
    vec3 direction = normalize(localPosition - localCamera);
    vec3 inv = 1.0 / direction;
    vec3 a = (-0.5 - localCamera) * inv, b = (0.5 - localCamera) * inv;
    vec3 nearSide = min(a, b), farSide = max(a, b);
    float enter = max(max(nearSide.x, nearSide.y), nearSide.z);
    float exit = min(min(farSide.x, farSide.y), farSide.z);
    float start = max(0.0, enter);
    if (exit <= start) discard;
    float stepSize = (exit - start) / float(steps);
    start += stepSize * (interleaved(gl_FragCoord.xy + fract(time * 7.0) * 113.0) - .5);
    int octaves = steps >= 30 ? 3 : steps <= 8 ? 1 : 2;
    float t = time * flameShape.z;
    bool looping = loopPeriod > 0.0;
    float tp = loopPeriod * flameShape.z; // période de la boucle, en unités de t
    float flick = flickerLoop(time, loopPeriod);
    // Montée turbulente en boucle : deux couches décalées d'une demi-période se relaient, chacune
    // repart à zéro quand son poids est nul (technique des « flow maps ») ; la somme des poids vaut 1.
    float phaseA = looping ? fract(t / tp) : 0.0, phaseB = fract(phaseA + .5);
    float weightA = looping ? 1.0 - abs(2.0 * phaseA - 1.0) : 1.0;
    // Langues de feu : N cellules le long des bûches, chacune avec sa hauteur, sa vie et sa profondeur.
    const float N = 7.0;
    float span = min(.41 * flameSpread, .46);
    float cellW = 2.0 * span / N;
    vec3 color = vec3(0.0);
    float transmittance = 1.0;
    for (int i = 0; i < 48; i++) {
      if (i >= steps) break;
      vec3 p = localCamera + direction * (start + (float(i) + 0.5) * stepSize);
      float height = (p.y + .5) / flameShape.x;
      if (height < 0.0 || height > 1.3) continue;
      bool smoky = smokeEnabled > .5 && height > .45;
      float halfDepth = (.2 - .08 * min(height, 1.0)) * flameShape.y;
      if (abs(p.z) > halfDepth + .08 + (smoky ? .22 : 0.0) || abs(p.x) > .49) continue;
      vec4 field = texture2D(fluid, vec2(clamp(p.x + .5, 0.0, 1.0), clamp(height, 0.0, 1.0)));
      // La simulation 2D ne se répète pas : en boucle, valeurs moyennes (sinon saut au raccord).
      if (looping) field = vec4(0.0, 0.0, .5, .3);
      // Turbulence montante : motifs advectés vers le haut, plus vite en haut (flottabilité).
      vec3 flow = vec3(p.x * 4.5, height * 2.6 - t * (1.9 + height * 1.4), p.z * 4.0);
      float turbulence;
      vec2 bend;
      if (looping) {
        vec3 flowA = vec3(p.x * 4.5, height * 2.6 - phaseA * tp * (1.9 + height * 1.4), p.z * 4.0);
        vec3 flowB = vec3(p.x * 4.5, height * 2.6 - phaseB * tp * (1.9 + height * 1.4), p.z * 4.0) + vec3(17.3, 5.1, 9.7);
        turbulence = mix(fbm(flowB, octaves), fbm(flowA, octaves), weightA);
        // Contraste rétabli : le mélange de deux bruits indépendants est plus plat que chacun d'eux.
        turbulence = .5 + (turbulence - .5) / sqrt(weightA * weightA + (1.0 - weightA) * (1.0 - weightA));
        bend = mix(vec2(noise(flowB * .8 + vec3(4.1, 0.0, 0.0)), noise(flowB * .8 + vec3(0.0, 0.0, 7.3))),
                   vec2(noise(flowA * .8 + vec3(4.1, 0.0, 0.0)), noise(flowA * .8 + vec3(0.0, 0.0, 7.3))), weightA);
        bend = (bend - .5) * height * .3;
      } else {
        turbulence = fbm(flow, octaves);
        bend = (vec2(noise(flow * .8 + vec3(4.1, 0.0, 0.0)), noise(flow * .8 + vec3(0.0, 0.0, 7.3))) - .5) * height * .3;
      }
      bend.x -= wind * height * height * .22;
      vec3 q = p + vec3(bend.x, 0.0, bend.y) + (vec3(turbulence) - .5) * vec3(.09, 0.0, .05) * height;
      float edges = 1.0 - smoothstep(span - .02, span + .07, abs(q.x));
      // Les trois langues voisines du point ; on garde la plus dense.
      float cell = floor((q.x + span) / cellW);
      float body = 0.0, rel = 2.0, core = 0.0, frag = 0.0;
      for (int k = -1; k <= 1; k++) {
        float id = clamp(cell + float(k), 0.0, N - 1.0);
        float h0 = hash1(id + 3.7), h1 = hash1(id * 1.93 + 11.1), h2 = hash1(id * 2.71 + 5.3);
        float side = ((id + .5) / N) * 2.0 - 1.0;
        // Vie de la langue : grandit, s'effondre, repart ; centre plus haut que les extrémités.
        float life;
        if (looping) {
          float r1 = loopRate(.9 + .9 * h1, tp), r2 = loopRate(2.6 + 1.5 * h2, tp);
          life = noise1p(t * r1 + floor(h0 * 37.0), r1 * tp) * .7 + noise1p(t * r2 + floor(h1 * 19.0), r2 * tp) * .3;
        } else life = noise1(t * (.9 + .9 * h1) + h0 * 37.0) * .7 + noise1(t * (2.6 + 1.5 * h2) + h1 * 19.0) * .3;
        float tipK = (.42 + .78 * life) * (1.0 - .4 * side * side) * (.86 + .2 * flick) * (.72 + .28 * strength)
          * (.85 + .3 * field.b) * (.75 + .5 * h2);
        float relK = height / max(tipK, .05);
        // Balancement : la langue ondule en montant, chacune à sa phase.
        float swayRate = loopRate(2.2, tp);
        float sway = ((looping ? noise1p(height * 2.8 - t * swayRate + floor(h1 * 23.0), swayRate * tp) : noise1(height * 2.8 - t * 2.2 + h1 * 23.0)) - .5) * .16 * height;
        float xk = -span + (id + .5) * cellW + (h0 - .5) * .5 * cellW + sway;
        float zk = (h1 - .5) * halfDepth * .9;
        // Profil en goutte : large à la base (les langues voisines s'y soudent), effilé vers la pointe.
        float w = cellW * (1.0 + .55 * h2) * pow(max(1.0 - relK, 0.0), .6) * (.75 + .25 * smoothstep(.0, .2, relK));
        vec2 dxz = vec2((q.x - xk) / max(w, 1e-3), (q.z - zk) / max(halfDepth * (.75 - .3 * min(relK, 1.0)), 1e-3));
        float d = length(dxz) + (turbulence - .5) * .55;
        float dens = smoothstep(1.0, .45, d) * step(relK, 1.0);
        if (dens > body) { body = dens; rel = relK; core = 1.0 - clamp(d, 0.0, 1.0); }
        // Lambeaux : volutes détachées au-dessus de la pointe, emportées vers le haut, qui s'éteignent.
        float above = smoothstep(.85, 1.05, relK) * (1.0 - smoothstep(1.15, 1.7, relK));
        float blobRate = loopRate(5.5, tp);
        float blob = looping ? noiseYp(vec3(q.x * 11.0 + h0 * 9.0, height * 6.0 - t * blobRate, q.z * 5.0), blobRate * tp)
                             : noise(vec3(q.x * 11.0 + h0 * 9.0, height * 6.0 - t * 5.5, q.z * 5.0));
        frag = max(frag, above * smoothstep(.62, .8, blob) * smoothstep(2.2, 1.0, abs(q.x - xk) / cellW));
      }
      // Nappe basse continue le long des bûches (les langues en naissent, pas d'un plan net).
      float sheet = (1.0 - smoothstep(.05, .2 + .06 * turbulence, height)) * (1.0 - smoothstep(halfDepth * .5, halfDepth, abs(q.z)));
      body = max(body, sheet * .9);
      if (sheet * .9 >= body) { rel = min(rel, height / .25); core = max(core, .6); }
      float walls = (1.0 - smoothstep(.4, .49, abs(p.x))) * (1.0 - smoothstep(halfDepth + .03, halfDepth + .08, abs(p.z)));
      body *= edges * walls * smoothstep(.0, .04, height);
      frag *= edges * walls;
      float density = strength * (body + frag * .35);
      // Température : base et cœur jaune-blanc, corps jaune-orange, pointes et lambeaux rouge sombre.
      float heat = clamp((1.0 - smoothstep(.1, 1.02, rel)) * (.45 + .55 * core) + .15 * (turbulence - .5), 0.0, 1.0);
      heat = mix(heat, .12, frag / max(body + frag, 1e-3));
      float kelvin = 850.0 + 1900.0 * heat + 220.0 * temperature;
      vec3 flame = blackbody(kelvin) * brightness * flameIntensity * (.05 + 1.0 * heat * heat * heat);
      flame = max(mix(vec3(dot(flame, vec3(.2126, .7152, .0722))), flame, 1.35), 0.0) * flameTint;
      // Base bleutée de la combustion (radicaux CH) juste au-dessus des bûches.
      float blue = body * (1.0 - smoothstep(.02, .09, height)) * smoothstep(.0, .02, height);
      // Les parties froides (pointes, lambeaux) s'éteignent vite : rouge sombre ténu, jamais un voile.
      vec3 emission = flame * density * (.5 + 14.0 * heat) * smoothstep(.0, .3, heat + .05) + vec3(.12, .22, .9) * blue * brightness * .8;
      // Fumée sombre et ténue au-dessus des pointes, déchirée par la turbulence.
      float smokeRise = p.y - smokeOrigin.y;
      vec2 smokeCenter = smokeOrigin.xz + smokeLean * max(smokeRise, 0.0);
      vec2 smokeOffset = p.xz - smokeCenter;
      float smokeZone = smoothstep(0.0, .08, smokeRise) * (1.0 - smoothstep(1.0, 1.3, smokeRise)) *
        (1.0 - smoothstep(.22 * smokeWidth, .48 * smokeWidth, abs(smokeOffset.x))) *
        (1.0 - smoothstep(.16 * smokeWidth, .36 * smokeWidth, abs(smokeOffset.y)));
      float smoke = smokeEnabled * smokeStrength * smokeZone * smoothstep(.7, 1.1, rel) * (1.0 - smoothstep(1.0, 1.3, height)) * edges *
        (1.0 - smoothstep(halfDepth, halfDepth + .2, abs(q.z))) * smoothstep(.45, .85, turbulence) * (.6 + field.a * 1.4);
      // Flamme : émission additive (bords doux, sans voile) ; seule la fumée (et un peu la flamme) absorbe.
      color += transmittance * emission * stepSize;
      transmittance *= exp(-(smoke * 2.2 + density * .4) * stepSize);
      if (transmittance < .02) break;
    }
    float alpha = 1.0 - transmittance;
    if (alpha < .002 && max(max(color.r, color.g), color.b) < .002) discard;
    // Alpha prémultiplié : la flamme s'ajoute, la fumée assombrit ce qui est derrière.
    gl_FragColor = vec4(color, alpha);
  }
`;


export function createFireMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 }, localCamera: { value: new THREE.Vector3() }, steps: { value: 24 }, smokeEnabled: { value: 1 }, smokeStrength: { value: 1 },
      smokeOrigin: { value: new THREE.Vector3() }, smokeLean: { value: new THREE.Vector2() }, smokeWidth: { value: 1 },
      strength: { value: 1 }, wind: { value: 0 }, fluid: { value: null }, brightness: { value: 2.3 }, temperature: { value: 0 },
      flameShape: { value: new THREE.Vector3(1,1,1) }, flameSpread: { value: 1 }, flameTint: { value: new THREE.Color(1, 1, 1) },
      flameIntensity: { value: 1 }, loopPeriod: { value: 0 }
    },
    vertexShader: fireVertex, fragmentShader: fireFragment,
    // Prémultiplié : couleur ajoutée telle quelle (lumière émise), alpha = absorption de la fumée.
    transparent: true, depthWrite: false, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor
  });
}

// Même vacillement que flickerAt dans le shader : la lumière portée suit les flammes.
// Avec loopPeriod > 0 (précalcul), fréquences calées sur la boucle, comme flickerLoop.
export function fireFlicker(time, loopPeriod = 0) {
  if (loopPeriod > 0) {
    const k = 2 * Math.PI / loopPeriod, q = f => Math.max(1, Math.round(f / k)) * k;
    return .34 * Math.sin(q(6.1) * time) + .24 * Math.sin(q(9.7) * time + 1.3) + .18 * Math.sin(q(15.3) * time + 4.1) + .24 * Math.sin(q(2.3) * time + .7);
  }
  return .34 * Math.sin(time * 6.1) + .24 * Math.sin(time * 9.7 + 1.3) + .18 * Math.sin(time * 15.3 + 4.1) + .24 * Math.sin(time * 2.3 + .7);
}
