// Bruit procédural commun aux shaders. Bruit de gradient (et non de valeur) : pas de taches alignées sur une
// grille. Hachage entier par fract, sans sinus : mêmes valeurs d'une carte graphique à l'autre.
//  - wlNoise3 : bruit de gradient en volume, sans étirement sur une paroi verticale (environ −1 à 1) ;
//  - wlPatina : deux octaves tournées l'une par rapport à l'autre, dans un espace ondulé : des formes naturelles
//    (nuages d'un enduit, patine d'un bois) sans grille ni répétition. Rend les deux octaves séparément, pour en
//    tirer à la fois une teinte et une usure sans payer un second bruit.
export const NOISE_GLSL = /* glsl */`
#ifndef WL_NOISE
#define WL_NOISE
vec3 wlHash33(vec3 p) {
  p = fract(p * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx) * 2. - 1.;
}
float wlNoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return 1.3 * mix(
    mix(mix(dot(wlHash33(i), f), dot(wlHash33(i + vec3(1, 0, 0)), f - vec3(1, 0, 0)), u.x),
        mix(dot(wlHash33(i + vec3(0, 1, 0)), f - vec3(0, 1, 0)), dot(wlHash33(i + vec3(1, 1, 0)), f - vec3(1, 1, 0)), u.x), u.y),
    mix(mix(dot(wlHash33(i + vec3(0, 0, 1)), f - vec3(0, 0, 1)), dot(wlHash33(i + vec3(1, 0, 1)), f - vec3(1, 0, 1)), u.x),
        mix(dot(wlHash33(i + vec3(0, 1, 1)), f - vec3(0, 1, 1)), dot(wlHash33(i + vec3(1)), f - vec3(1)), u.x), u.y), u.z);
}
const mat3 wlTurn = mat3(.00, .80, .60, -.80, .36, -.48, -.60, -.48, .64);
vec2 wlPatina(vec3 p) {
  p += .45 * sin(p.yzx * 1.31 + vec3(0., 2.1, 4.2)) + .2 * sin(p.zxy * 2.9 + 1.3);
  return vec2(wlNoise3(p), wlNoise3(wlTurn * p * 2.37 + 17.1));
}
#endif
`;
