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
  uniform float strength;
  uniform float wind;
  uniform sampler2D fluid;
  uniform float brightness;
  uniform float temperature;
  uniform vec3 flameShape; // hauteur, largeur et rapidité des langues de feu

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
    int octaves = steps >= 30 ? 3 : 2;
    float t = time * flameShape.z;
    vec3 color = vec3(0.0);
    float alpha = 0.0;
    // Hauteur des pointes : chaque langue a sa propre respiration, corrélée à l'intensité.
    vec3 tips = vec3(
      .55 + .3 * noise(vec3(t * .45, 1.0, 2.0)),
      .68 + .26 * noise(vec3(t * .38, 3.0, 4.0)),
      .5 + .32 * noise(vec3(t * .5, 5.0, 6.0))) * (.75 + .25 * strength);
    // Chaque langue dérive latéralement à son propre rythme ; flammèches latérales intermittentes.
    vec3 sway = (vec3(noise(vec3(t * .4, 11.0, 0.0)), noise(vec3(t * .37, 12.0, 0.0)), noise(vec3(t * .43, 13.0, 0.0))) - .5) * .1;
    vec2 tips3 = vec2(.12, .14) + .3 * vec2(noise(vec3(t * .9, 21.0, 0.0)), noise(vec3(t * .85, 23.0, 0.0))) - .08;
    vec2 tips2 = vec2(.32 + .22 * noise(vec3(t * .62, 7.0, 1.0)), .36 + .2 * noise(vec3(t * .55, 9.0, 2.0)));
    float maxTip = max(max(tips.x, tips.y), tips.z) + .25;
    for (int i = 0; i < 48; i++) {
      if (i >= steps) break;
      vec3 p = localCamera + direction * (start + (float(i) + 0.5) * stepSize);
      float height = (p.y + .5) / flameShape.x;
      if (height < 0.0 || height > 1.2) continue;
      // Tri rapide avant tout bruit : hors de l'enveloppe des flammes (et de la fumée), rien à intégrer.
      bool smoky = smokeEnabled > .5 && height > .45;
      if (abs(p.z) > .2 + .22 * height + (smoky ? .25 : 0.0)) continue;
      if (!smoky && height > maxTip) continue;
      vec4 field = texture2D(fluid, vec2(clamp(p.x + .5, 0.0, 1.0), clamp(height, 0.0, 1.0)));
      // Advection verticale : les motifs montent plus vite en haut (accélération de la flottabilité).
      vec3 flow = vec3(p.x * 3.2, height * 2.6 - t * (1.5 + height * .9), p.z * 3.2);
      float turbulence = fbm(flow, octaves);
      // Déformation de domaine : la colonne ondule, de plus en plus avec la hauteur, poussée par le vent.
      vec2 bend = (vec2(noise(flow * .6 + vec3(4.1, 0.0, 0.0)), noise(flow * .6 + vec3(0.0, 0.0, 7.3))) - .5) * height * .4;
      bend.x -= wind * height * height * .22;
      vec3 q = p + vec3(bend.x, 0.0, bend.y) + (vec3(turbulence) - .5) * vec3(.07, 0., .05) * height;
      float width = flameShape.y * (.135 * (1.0 - .72 * height) + (field.b - .35) * .05);
      vec3 centers = vec3(-.23, 0.0, .23) + sway + .07 * height * sin(vec3(1.0, 3.1, 5.2) + height * 7.0 - t * 1.3);
      vec3 distances = sqrt((vec3(q.x) - centers) * (vec3(q.x) - centers) + pow(q.z * 1.35, 2.0));
      vec3 tongues = smoothstep(vec3(-.012), vec3(.03), vec3(width) - distances + (turbulence - .5) * (.08 + .12 * height));
      tongues *= 1.0 - smoothstep(tips - .28, tips, vec3(height + (turbulence - .5) * .22));
      vec2 centers2 = vec2(-.11, .12) + .06 * height * sin(vec2(2.3, 4.4) + height * 9.0 - t * 1.7);
      vec2 distances2 = sqrt((vec2(q.x) - centers2) * (vec2(q.x) - centers2) + pow((q.z + .07) * 1.35, 2.0));
      vec2 tongues2 = smoothstep(vec2(-.01), vec2(.025), vec2(width * .8) - distances2 + (turbulence - .5) * (.07 + .1 * height)) *
        (1.0 - smoothstep(tips2 - .17, tips2, vec2(height + (turbulence - .5) * .2)));
      vec2 centers3 = vec2(-.36, .35) + .05 * height * sin(vec2(1.7, 3.9) + height * 11.0 - t * 2.1);
      vec2 distances3 = sqrt((vec2(q.x) - centers3) * (vec2(q.x) - centers3) + pow((q.z - .04) * 1.35, 2.0));
      vec2 tongues3 = smoothstep(vec2(-.01), vec2(.02), vec2(width * .55) - distances3 + (turbulence - .5) * .08) *
        (1.0 - smoothstep(tips3 - .1, tips3, vec2(height + (turbulence - .5) * .15)));
      float body = max(max(max(tongues.x, tongues.y), tongues.z), max(max(tongues2.x, tongues2.y), max(tongues3.x, tongues3.y)));
      // Langues qui se détachent : la flamme se morcelle en montant.
      float breakup = smoothstep(height * .9 - .05, height * .9 + .25, turbulence + .25);
      float density = strength * body * mix(1.0, breakup, smoothstep(.2, .7, height));
      density *= smoothstep(.0, .06, height);
      // Température : cœur bas et central le plus chaud, bords et pointes plus froids et rouges.
      // Cœur : intérieur des langues (loin du bord) et bas de la flamme.
      vec3 inner = smoothstep(vec3(.0), vec3(.07), vec3(width) - distances);
      float core = max(max(inner.x, inner.y), inner.z) * (1.0 - smoothstep(.05, .6, height));
      float heat = clamp(core * (.7 + .5 * turbulence) + .25 * body * (1.0 - height), 0.0, 1.0);
      float kelvin = 820.0 + 1250.0 * heat + 220.0 * temperature;
      vec3 flame = blackbody(kelvin) * brightness * (.22 + 2.6 * heat * heat);
      // Base bleutée de la combustion (radicaux CH) juste au-dessus des bûches.
      float blue = body * (1.0 - smoothstep(.02, .12, height)) * smoothstep(.0, .025, height);
      flame += vec3(.12, .22, .9) * blue * brightness * .55;
      float smoke = smokeEnabled * (1.0 - smoothstep(.05, .35, length(q.xz) - .08)) *
        smoothstep(.5, .75, height) * (1.0 - smoothstep(.95, 1.2, height)) *
        smoothstep(.45, .9, turbulence) * (.04 + field.a * .08);
      float extinction = density * 4.2 + blue * 1.5 + smoke;
      float opacity = 1.0 - exp(-extinction * stepSize);
      vec3 sampleColor = mix(flame, vec3(.05, .045, .04), smoke / (extinction + .001));
      color += (1.0 - alpha) * sampleColor * opacity;
      alpha += (1.0 - alpha) * opacity;
      if (alpha > .985) break;
    }
    if (alpha < .002) discard;
    gl_FragColor = vec4(color / alpha, alpha);
  }
`;


export function createFireMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      time: { value: 0 }, localCamera: { value: new THREE.Vector3() }, steps: { value: 24 }, smokeEnabled: { value: 1 },
      strength: { value: 1 }, wind: { value: 0 }, fluid: { value: null }, brightness: { value: 2.3 }, temperature: { value: 0 },
      flameShape: { value: new THREE.Vector3(1,1,1) }
    },
    vertexShader: fireVertex, fragmentShader: fireFragment,
    transparent: true, depthWrite: false, fog: false
  });
}
