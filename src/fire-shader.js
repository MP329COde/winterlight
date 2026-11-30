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
  uniform float flameSpread; // étalement de la flambée le long des bûches (1 = inchangé)
  uniform vec3 flameTint;    // teinte multiplicative des flammes (blanc = inchangé)
  uniform float flameIntensity; // éclat des flammes (1 = inchangé)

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
    for (int i = 0; i < 48; i++) {
      if (i >= steps) break;
      vec3 p = localCamera + direction * (start + (float(i) + 0.5) * stepSize);
      float height = (p.y + .5) / flameShape.x;
      if (height < 0.0 || height > 1.25) continue;
      // Tri rapide avant tout bruit : hors de la nappe de flammes (et de la fumée), rien à intégrer.
      bool smoky = smokeEnabled > .5 && height > .4;
      float halfDepth = (.2 - .09 * min(height, 1.0)) * flameShape.y;
      if (abs(p.z) > halfDepth + .06 + (smoky ? .22 : 0.0) || abs(p.x) > .49) continue;
      if (!smoky && height > 1.12) continue;
      vec4 field = texture2D(fluid, vec2(clamp(p.x + .5, 0.0, 1.0), clamp(height, 0.0, 1.0)));
      // Advection verticale : les motifs montent, plus vite en haut (accélération de la flottabilité).
      vec3 flow = vec3(p.x * 4.0, height * 2.4 - t * (1.6 + height * 1.1), p.z * 4.0);
      float turbulence = fbm(flow, octaves);
      // Déformation de domaine : la nappe ondule de plus en plus avec la hauteur, poussée par le vent.
      vec2 bend = (vec2(noise(flow * .7 + vec3(4.1, 0.0, 0.0)), noise(flow * .7 + vec3(0.0, 0.0, 7.3))) - .5) * height * .34;
      bend.x -= wind * height * height * .22;
      vec3 q = p + vec3(bend.x, 0.0, bend.y) + (vec3(turbulence) - .5) * vec3(.08, 0.0, .05) * height;
      // Hauteur locale de la flamme le long des bûches : les crêtes font les grandes langues,
      // les creux des flammes basses ; elle respire lentement, chaque point à son rythme.
      float ridge = noise(vec3(q.x * 4.2 / flameShape.y + 3.0, t * .32, 1.0));
      float ridge2 = noise(vec3(q.x * 9.5 / flameShape.y - 7.0, t * .55, 5.0));
      // Extrémités de la flambée irrégulières : leur position varie avec la hauteur et le temps.
      float ends = min((.35 + .1 * noise(vec3(height * 2.6 - t * 1.1, sign(q.x) * 3.7, t * .2))) * flameSpread, .46);
      float curtain = 1.0 - smoothstep(ends - .1, ends + .02, abs(q.x));
      float tip = (.44 + .62 * ridge * sqrt(ridge) + .16 * ridge2) * (.72 + .28 * strength) * (.85 + .3 * field.b) * mix(.45, 1.0, curtain);
      float rel = height / max(tip, .05);
      // Langues : bruit étiré verticalement qui monte. Plein à la base (un seul front de flamme
      // le long des bûches), morcelé en langues puis en volutes détachées vers les pointes.
      vec3 tongueDomain = vec3(q.x * 7.5 / flameShape.y, height * 1.3 - t * 2.1, q.z * 2.0 + t * .15);
      float tongue = .72 * noise(tongueDomain) + .28 * noise(tongueDomain * vec3(2.3, 1.9, 2.0) + vec3(5.2, -t * .8, 1.3));
      float fill = smoothstep(.12, .9, 1.0 - rel);
      float shape = smoothstep(.52, .62, tongue + fill * .78 + (turbulence - .5) * .35);
      shape *= 1.0 - smoothstep(.8, 1.15, rel + (turbulence - .5) * .3);
      float thickness = 1.0 - smoothstep(halfDepth * .4, halfDepth, abs(q.z) + (turbulence - .5) * .05);
      // Fondu près des parois de la boîte : la nappe ondulée ne doit jamais y être coupée net.
      float walls = (1.0 - smoothstep(.38, .49, abs(p.x))) * (1.0 - smoothstep(halfDepth + .02, halfDepth + .06, abs(p.z)));
      float body = shape * thickness * curtain * walls;
      float density = strength * body * smoothstep(.0, .05, height);
      // Température : base et intérieur des langues les plus chauds (jaune-blanc), corps orange,
      // pointes et volutes rouge sombre.
      float interior = thickness * smoothstep(.6, .9, tongue + fill * .78);
      float heat = clamp((1.0 - smoothstep(.0, 1.05, rel)) * (.45 + .55 * interior) + .2 * (turbulence - .5), 0.0, 1.0);
      // Radiance raide : le corps reste un orange saturé (le rendu des tons AgX/ACES délave en
      // pêche un orange trop lumineux), seuls les cœurs les plus chauds montent au jaune-blanc.
      float kelvin = 900.0 + 1800.0 * heat + 220.0 * temperature;
      vec3 flame = blackbody(kelvin) * brightness * flameIntensity * (.06 + .9 * heat * heat * heat);
      // Pré-compensation de la désaturation du rendu des tons pour les fortes luminances :
      // orange vif et jaune légèrement brûlé, comme sur une photographie de feu.
      flame = max(mix(vec3(dot(flame, vec3(.2126, .7152, .0722))), flame, 1.4), 0.0) * flameTint;
      // Base bleutée de la combustion (radicaux CH) juste au-dessus des bûches.
      float blue = body * (1.0 - smoothstep(.02, .1, height)) * smoothstep(.0, .02, height);
      flame += vec3(.12, .22, .9) * blue * brightness * .45;
      // Fumée : voile sombre et ténu au-dessus des pointes, déchiré par la turbulence.
      float smoke = smokeEnabled * smoothstep(.75, 1.15, rel) * (1.0 - smoothstep(.95, 1.25, height)) * curtain *
        (1.0 - smoothstep(halfDepth, halfDepth + .2, abs(q.z))) * smoothstep(.45, .9, turbulence) * (.03 + field.a * .07);
      // Une flamme émet sans presque rien absorber : ses parties froides restent transparentes.
      float extinction = density * (1.2 + 8.0 * heat) + blue * 1.5 + smoke;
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
      flameShape: { value: new THREE.Vector3(1,1,1) }, flameSpread: { value: 1 }, flameTint: { value: new THREE.Color(1, 1, 1) },
      flameIntensity: { value: 1 }
    },
    vertexShader: fireVertex, fragmentShader: fireFragment,
    transparent: true, depthWrite: false, fog: false
  });
}
