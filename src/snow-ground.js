import { HOUSE_CUT_FRAGMENT, HOUSE_CUT_PARS, houseCutUniforms } from './house-cuts.js';
import * as THREE from 'three';
import { windUniforms } from './wind.js';
import { snowDepthUniforms, snowCoverUniforms, snowWetUniforms } from './snow-accumulation.js';

// Neige de plein air : ce qui manquait à un manteau photographié de nuit.
//  - micro-relief en espace monde : rides de vent (sastrugi) orientées, congères douces
//    de quelques mètres et grain fin, atténués selon la taille du pixel (pas de scintillement) ;
//  - variation de surface : croûte de vent un peu plus lisse et plus claire, poudreuse
//    plus mate, creux légèrement bleutés (diffusion sous la surface) ;
//  - traces (sol uniquement) : une piste de bottes qui part de sous la caméra et mène à la
//    porte de la cabane (empreintes alternées de 30 × 12 cm, creux sombre et bleuté, bourrelet
//    de neige repoussée qui accroche la lune, comblement par la neige fraîche avec l'âge et
//    les congères) ; une seconde piste plus ancienne, presque comblée ; un renard en ligne
//    droite et un lièvre par groupes de quatre dans la neige vierge.
// Injecté après enhanceMaterial (dont il réutilise vWorldPos) : un seul programme de plus,
// aucun échantillonnage de texture, au plus trois évaluations du relief par fragment ; chaque trace
// sort tôt hors de sa bande (quelques décimètres autour de son tracé).

const COMMON = /* glsl */`
  uniform float sgTracks;
  uniform vec4 sgTrail;   // xy : départ de la piste fraîche (sous la caméra), zw : arrivée (porte)
  uniform vec4 sgOldTrail;
  uniform float snowThickness; // épaisseur relative (1 = manteau de référence, voir snow-accumulation.js)
  float sgHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float sgNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
    return mix(mix(sgHash(i), sgHash(i + vec2(1, 0)), u.x), mix(sgHash(i + vec2(0, 1)), sgHash(i + vec2(1, 1)), u.x), u.y);
  }
  // Ellipse « signée » approchée (mètres) : < 0 à l'intérieur.
  float sgEllipse(vec2 q, vec2 r) { return (length(q / r) - 1.) * min(r.x, r.y); }
  // Tracé d'une piste : abscisse selon la profondeur, droite entre départ et arrivée plus une
  // flânerie nulle aux deux bouts. t : avancement (0 départ, 1 arrivée).
  float sgPathX(vec4 ends, float z, float wander, float seed, out float t) {
    t = clamp((ends.y - z) / (ends.y - ends.w), 0., 1.);
    float bend = sin(t * 3.14159);
    return mix(ends.x, ends.z, t) + wander * bend * (sin(z * .23 + seed) * .7 + sin(z * .61 + seed * 2.3) * .3);
  }
  // Empreinte de botte en repère local (x latéral, y vers la pointe) : semelle et talon.
  float sgBoot(vec2 q) {
    // Avant large, talon plus étroit, réunis par la cambrure (minimum lissé) : une semelle, pas un « 8 ».
    float sole = sgEllipse(q - vec2(.004, .05), vec2(.054, .1));
    float heel = sgEllipse(q - vec2(-.002, -.092), vec2(.04, .055));
    float k = clamp(.5 + .5 * (heel - sole) / .075, 0., 1.);
    return mix(heel, sole, k) - .075 * k * (1. - k);
  }
  // Une piste de pas : x = creux (0..1), y = bourrelet (0..1), z = profondeur relative.
  // fill0 : comblement de base (0 fraîche, 1 effacée) ; blur : flou d'anticrénelage (m).
  vec3 sgWalk(vec2 p, vec4 ends, float wander, float seed, float fill0, float stride, float blur) {
    float span = ends.y - ends.w;
    if (p.y > ends.y + .3 || p.y < ends.w - .3) return vec3(0.);
    float t;
    float x = sgPathX(ends, p.y, wander, seed, t);
    float lat = p.x - x;
    if (abs(lat) > .45 + blur) return vec3(0.);
    float u = (ends.y - p.y) / stride, k = floor(u);
    vec3 acc = vec3(0.);
    for (int j = 0; j < 2; j++) {
      float kk = k + float(j);
      float h1 = sgHash(vec2(kk, seed)), h2 = sgHash(vec2(kk + 17.3, seed * 1.7));
      float z = ends.y - (kk + (h1 - .5) * .3) * stride;
      float tz;
      float cx = sgPathX(ends, z, wander, seed, tz);
      float cx2 = sgPathX(ends, z - .1, wander, seed, tz);
      vec2 fwd = normalize(vec2(cx2 - cx, -.1));
      vec2 side = vec2(-fwd.y, fwd.x);           // à droite du marcheur
      float s = mod(kk, 2.) < 1. ? -1. : 1.;      // gauche, droite, gauche…
      vec2 c = vec2(cx, z) + side * s * (.1 + (h2 - .5) * .075);
      // Pointe légèrement ouverte vers l'extérieur.
      float a = s * (.12 + (h2 - .5) * .3) + (h1 - .5) * .16;
      vec2 f2 = fwd * cos(a) + side * sin(a), s2 = vec2(-f2.y, f2.x);
      // Chaque pas diffère : taille, allongement (le pied glisse) et enfoncement.
      float h3 = sgHash(vec2(kk + 5.1, seed * 2.9));
      vec2 d = p - c, q = vec2(dot(d, s2), dot(d, f2)) / vec2(.86 + .3 * h3, .84 + .4 * fract(h3 * 7.3));
      if (abs(q.y) > .36 || abs(q.x) > .2) continue;
      // Comblement : âge le long de la piste, congères qui en effacent par plaques, bout final.
      float fill = clamp(fill0 + (sgNoise(c * .7 + seed) - .45) * .85 + (h1 - .5) * .24, 0., .96);
      fill = max(fill, smoothstep(.2, .3, kk * stride - span * 1.04));
      float soft = .006 + fill * .03 + blur;      // la neige fraîche arrondit les arêtes
      float sd = sgBoot(q * (1. + fill * .12));
      // La neige se casse au bord : contour irrégulier au lieu d'un trait de pochoir.
      sd += ((sgNoise(p * 14. + kk * 7.) - .5) * .034 + (sgNoise(p * 46. + kk * 7.) - .5) * .014 + (sgNoise(p * 110.) - .5) * .004) * (1. - smoothstep(.004, .02, blur));
      // Marche dans la poudreuse : la jambe laboure la neige en sortant ; un sillon peu profond, inégal, prolonge
      // l'empreinte vers l'avant et l'arrière, et relie parfois deux pas.
      float drag = exp(-pow((q.x + (h2 - .5) * .05) / (.022 + .03 * h1), 2.)) * smoothstep(.34, .1, abs(q.y)) * (.12 + .5 * h2 * h1);
      float cav = max(1. - smoothstep(-soft, soft, sd), drag);
      // Fond : pointe enfoncée par la poussée, crampons visibles de près.
      float floorShape = .8 + .3 * smoothstep(-.1, .12, q.y) 
        - .13 * smoothstep(.25, .45, abs(fract(q.y * 26. + abs(q.x) * 9.) - .5)) * (1. - smoothstep(.002, .008, blur)) * (.4 + .6 * h2)
        + (sgNoise(p * 70.) - .5) * .16;
      float rim = exp(-pow((sd - .016 - soft * .5) / (.012 + soft), 2.)) * (.5 + .5 * smoothstep(-.05, .14, q.y));
      float live = 1. - fill;
      // Neige retombée d'un côté du creux, de travers : le contour n'est plus un ovale fermé.
      float slump = 1. - .7 * smoothstep(.0, .06, dot(q, normalize(vec2(h2 - .5, h1 - .5)))) * h3;
      acc = max(acc, vec3(cav * live * slump, rim * live * (.4 + h3), cav * floorShape * live * slump * (.5 + .9 * fract(h3 * 3.7))));
    }
    // Au loin, les empreintes plus petites que le pixel deviennent une bande moyenne.
    float far = smoothstep(.015, .06, blur);
    float band = exp(-lat * lat / .05) * .85 * (1. - fill0);
    acc = mix(acc, vec3(band, 0., band), far);
    return acc;
  }
  // Traces animales : x = creux, z = profondeur.
  float sgPaw(vec2 d, vec2 r, float blur) { return 1. - smoothstep(-.004 - blur, .004 + blur, sgEllipse(d, r)); }
  vec3 sgFox(vec2 p, float blur) {
    // Renard : un seul fil d'empreintes en ligne droite (pose de la patte arrière dans l'avant).
    vec2 a = vec2(-4.8, 2.4), b = vec2(5.2, -12.5);
    vec2 ab = b - a, dir = normalize(ab);
    float len = length(ab), along = dot(p - a, dir), lat = dot(p - a, vec2(-dir.y, dir.x));
    if (abs(lat) > .12 + blur || along < -.1 || along > len) return vec3(0.);
    float stride = .32, k = floor(along / stride);
    float cav = 0.;
    for (int j = 0; j < 2; j++) {
      float kk = k + float(j), h = sgHash(vec2(kk, 41.));
      vec2 c = vec2((kk + (h - .5) * .15) * stride, (mod(kk, 2.) - .5) * .025);
      vec2 d = vec2(along, lat) - c;
      cav = max(cav, sgPaw(d.yx, vec2(.032, .04), blur));
    }
    float far = smoothstep(.04, .12, blur);
    cav = mix(cav * .5, exp(-lat * lat / .004) * .12, far);
    return vec3(cav, 0., cav * .6);
  }
  vec3 sgHare(vec2 p, float blur) {
    // Lièvre : groupes de quatre en Y (antérieures l'une derrière l'autre, postérieures
    // longues côte à côte devant), un groupe tous les 1,4 m.
    vec2 a = vec2(4.6, 3.), b = vec2(1.2, -10.5);
    vec2 ab = b - a, dir = normalize(ab), sd = vec2(-dir.y, dir.x);
    float len = length(ab);
    vec2 r = p - a;
    float along = dot(r, dir), lat = dot(r, sd);
    // Trajectoire un peu sinueuse.
    lat -= sin(along * .45) * .5;
    if (abs(lat) > .22 + blur || along < -.4 || along > len) return vec3(0.);
    float stride = 1.4, k = floor(along / stride + .5);
    float h = sgHash(vec2(k, 23.));
    vec2 g = vec2(along - (k + (h - .5) * .2) * stride, lat);
    float cav = 0.;
    cav = max(cav, sgPaw(vec2(g.y + .015, g.x + .2), vec2(.022, .03), blur));
    cav = max(cav, sgPaw(vec2(g.y - .01, g.x + .08), vec2(.022, .03), blur));
    cav = max(cav, sgPaw(vec2(g.y - .065, g.x - .14), vec2(.03, .075), blur));
    cav = max(cav, sgPaw(vec2(g.y + .065, g.x - .14), vec2(.03, .075), blur));
    float far = smoothstep(.04, .12, blur);
    cav = mix(cav * .55, exp(-lat * lat / .01) * .08, far);
    return vec3(cav, 0., cav * .7);
  }
  vec3 sgMarks(vec2 p, float blur) {
    if (sgTracks <= 0.) return vec3(0.);
    vec3 m = sgWalk(p, sgTrail, .75, 3.1, .05, .36, blur);
    vec3 old = sgWalk(p, sgOldTrail, .9, 8.4, .5, .38, blur * 1.5 + .012);
    m = max(m, old * vec3(1., .6, 1.));
    m = max(m, sgFox(p, blur));
    m = max(m, sgHare(p, blur));
    return m;
  }
  // Hauteur du micro-relief (mètres) ; detail : 0 au loin, 1 de près.
  // mask (sgMask, commun aux trois évaluations d'un pixel) : x plaques de rides, y zones de grumeaux. Là où
  // il est nul — plus de la moitié du sol — les bruits correspondants ne sont pas calculés.
  vec2 sgMask(vec2 p, float detail) {
    float ridges = smoothstep(.55, .92, sgNoise(p * .3 + 4.));
    return vec2(ridges > 0. ? ridges * sgNoise(p * 1.7 + 2.) : 0., detail > 0. ? smoothstep(.45, .75, sgNoise(p * 1.4)) : 0.);
  }
  float sgHeight(vec2 p, float detail, float blur, vec2 mask, out vec3 marks) {
    float h = (sgNoise(p * .55 + 9.) - .5) * .16 * (1. + (snowThickness - 1.) * .8); // congères douces, plus grosses à mesure que la neige s'accumule
    // Grandes ondulations couchées par le vent : pentes éclairées et versants bleus alternent.
    h += (sgNoise(vec2(p.x * .2 + p.y * .1, p.y * .34 - p.x * .08) + 3.) - .5) * .34;
    // Langues de neige soufflée : longue montée au vent, chute courte sous le vent, par endroits seulement.
    float drift = sgNoise(p * .23 + 17.);
    if (drift > .42) {
      float lee = fract(dot(p, vec2(.86, .51)) * .34 + sgNoise(p * .22 + 5.) * .5 + sgNoise(p * 1.1) * .12);
      h += (smoothstep(0., .62, lee) * (1. - smoothstep(.62, 1., lee)) - .4) * .065 * smoothstep(.42, .72, drift);
    }
    if (mask.x > .001) {
      vec2 wind = vec2(.86, .51);
      float along = dot(p, wind), across = dot(p, vec2(-wind.y, wind.x));
      float warp = sgNoise(p * .35) * 2.4 + sgNoise(p * 1.3) * .5;
      // Rides : crêtes asymétriques (pente douce au vent, abrupte sous le vent), amplitude irrégulière.
      float phase = fract(along * 1.3 + warp + across * .05 + sgNoise(p * 2.7) * .35);
      float ridge = smoothstep(0., .7, phase) * (1. - smoothstep(.7, 1., phase));
      // Plaques de rides discontinues : le vent ne sculpte pas toute la clairière.
      h += ridge * mask.x * .034;
    }
    if (detail > 0.) h += ((sgNoise(p * 9.0) - .5) * .006 + (sgNoise(p * 3.1) - .5) * .018) * detail; // grain de la croûte
    // Grumeaux : petits paquets tombés des branches et grains agglomérés, visibles de près.
    if (mask.y > .001) h += smoothstep(.34, .62, sgNoise(p * 19.) * sgNoise(p * 31. + 5.)) * .0045 * mask.y * detail;
    marks = sgMarks(p, blur);
    h += -marks.z * .085 + marks.y * .02;                  // creux, bourrelet
    return h;
  }
`;

// Piste par défaut : forêt de jour, cabane en (−3,2 ; −27) tournée de .38 rad à l'échelle .85 ;
// la porte (perron) tombe vers (−1,8 ; −24,5). La piste ancienne vient de la droite.
const FOREST_TRAIL = { from: [.55, 7.5], to: [-1.8, -24.5] };
const FOREST_OLD_TRAIL = { from: [3.4, 7.5], to: [-1.1, -24.2] };
// Perron de la cabane dans son repère (porte en x = .45, devant l'auvent).
const CABIN_DOOR = new THREE.Vector3(.45, 0, 3.3);

export function addSnowSurfaceDetail(material, { tracks = false, rise = true, trail = FOREST_TRAIL, oldTrail = FOREST_OLD_TRAIL,
  followCabin = 'life-distant-cabin' } = {}) {
  const sgTracks = { value: tracks ? 1 : 0 };
  const sgTrail = { value: new THREE.Vector4(...trail.from, ...trail.to) };
  const sgOldTrail = { value: new THREE.Vector4(...oldTrail.from, ...oldTrail.to) };
  // rise : le sol monte et descend avec l'accumulation (les éléments posés dessus le suivent). Faux pour
  // un sol qui porte des modèles fixes : seul l'aspect de la neige est appliqué.
  if (rise) material.userData.snowSurface = { tracks: sgTracks, trail: sgTrail, oldTrail: sgOldTrail };
  const previous = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const previousKey = Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey.call(material) : '';
  // Les pistes aboutissent à la porte de la cabane de la scène (nommée followCabin), même si
  // elle est déplacée dans l'éditeur ; sans cabane, les positions données restent en place.
  if (tracks && followCabin) {
    const previousRender = Object.hasOwn(material, 'onBeforeRender') ? material.onBeforeRender : null;
    const door = new THREE.Vector3();
    const offset = [oldTrail.to[0] - trail.to[0], oldTrail.to[1] - trail.to[1]];
    let cabin = null, wait = 0;
    material.onBeforeRender = function (renderer, scene, ...rest) {
      previousRender?.call(this, renderer, scene, ...rest);
      if (!cabin?.parent && wait-- <= 0) { cabin = scene.getObjectByName(followCabin) ?? null; wait = 120; }
      if (!cabin?.parent) return;
      door.copy(CABIN_DOOR); cabin.localToWorld(door);
      sgTrail.value.z = door.x; sgTrail.value.w = door.z;
      sgOldTrail.value.z = door.x + offset[0]; sgOldTrail.value.w = door.z + offset[1];
    };
  }
  material.onBeforeCompile = (shader, renderer) => {
    previous?.call(material, shader, renderer);
    Object.assign(shader.uniforms, { ...windUniforms, sgTracks, sgTrail, sgOldTrail, ...snowDepthUniforms, ...snowCoverUniforms, ...snowWetUniforms, snowThickness: snowDepthUniforms.snowThickness, snowEdges: snowDepthUniforms.snowEdges }, houseCutUniforms);
    // Sommet : la neige monte ou s'enfonce autour de l'épaisseur de référence (le sol commence bas,
    // rochers et troncs à demi enfouis, puis le manteau atteint son niveau). Surfaces horizontales seules.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float snowThickness, snowEdges;')
      .replace('#include <begin_vertex>', !rise ? '#include <begin_vertex>' : `#include <begin_vertex>
        {
          vec3 sgN = normalize(mat3(modelMatrix) * objectNormal);
          // Répartition en travers (weather.js) : > 0 congères sur les côtés et passage dégagé au centre.
          float sgSide = snowEdges * (smoothstep(1.5, 7., abs((modelMatrix * vec4(position, 1.)).x)) - .4) * 1.5;
          transformed += objectNormal * (snowThickness - 1. + sgSide) * .4 * smoothstep(.55, .9, sgN.y);
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float snowWet, windGust, windTravel;\n${HOUSE_CUT_PARS}\n${COMMON}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${HOUSE_CUT_FRAGMENT}`)
      .replace('#include <emissivemap_fragment>', `{
        vec2 sgP = vWorldPos.xz;
        // Taille du pixel au sol : le relief plus fin que l'écran s'éteint au lieu de crénelé.
        float sgPix = length(fwidth(sgP));
        float sgDetail = 1. - smoothstep(.015, .06, sgPix);
        float sgRelief = 1. - smoothstep(.06, .35, sgPix);
        float sgUp = smoothstep(.55, .9, normalize(vWorldNormal).y);
        float sgBlur = sgPix * .5;
        float e = .015;
        vec3 mk, mk1, mk2;
        vec2 mask = sgMask(sgP, sgDetail);
        float h0 = sgHeight(sgP, sgDetail, sgBlur, mask, mk);
        // Pente par différences finies : seulement là où le relief se voit encore (pas à l'horizon).
        vec2 grad = vec2(0.);
        if (sgRelief * sgUp > .004) {
          float hx = sgHeight(sgP + vec2(e, 0.), sgDetail, sgBlur, mask, mk1);
          float hz = sgHeight(sgP + vec2(0., e), sgDetail, sgBlur, mask, mk2);
          grad = vec2(hx - h0, hz - h0) / e * sgRelief * sgUp;
        }
        // De près, les grains eux-mêmes : grumeaux de quelques millimètres, pas une surface de plâtre.
        float sgNear = (1. - smoothstep(.0015, .006, sgPix)) * sgUp;
        float sgGrit = 0.;
        if (sgNear > .01) {
          vec2 g = sgP * 290., g2 = sgP * 105.;
          float a = sgNoise(g), b = sgNoise(g2);
          sgGrit = (a - .5) * .6 + (b - .5) * .4;
          grad += sgNear * (vec2(sgNoise(g + vec2(.6, 0.)) - a, sgNoise(g + vec2(0., .6)) - a) * .42
            + vec2(sgNoise(g2 + vec2(.6, 0.)) - b, sgNoise(g2 + vec2(0., .6)) - b) * .34);
        }
        normal = normalize(normal - (viewMatrix * vec4(grad.x, 0., grad.y, 0.)).xyz);
        // Croûte (sommets des rides, plaques au vent) un peu plus lisse et claire ;
        // creux et empreintes bleutés : la lumière y diffuse dans la neige avant de ressortir,
        // et le fond des empreintes, peu ouvert au ciel, est occulté. Le bourrelet de neige
        // repoussée, tassée et lisse, renvoie un peu plus de lumière.
        float crust = smoothstep(.45, .75, sgNoise(sgP * .23 + 2.)) * sgUp;
        float hollow = clamp(-h0 * 9., 0., 1.) * sgUp;
        float sgCav = mk.x * sgUp, sgDeep = mk.z * sgUp;
        diffuseColor.rgb *= mix(vec3(1.), vec3(.78, .87, 1.04), hollow * .7);
        diffuseColor.rgb *= 1. + clamp(h0 * 2.2, 0., .09) * sgUp; // crêtes balayées, plus claires
        diffuseColor.rgb *= mix(vec3(1.), vec3(.6, .74, .97), clamp(sgCav * .45 + sgDeep * .4, 0., 1.));
        diffuseColor.rgb *= 1. + mk.y * .1 * sgUp + sgGrit * .16 * sgNear;
        // Couche plus couvrante : plus blanche et plus lumineuse à mesure que la neige s'accumule ;
        // neutre à l'épaisseur de référence (1), plus terne au début.
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95, .97, 1.), clamp(snowThickness - 1., 0., 1.) * .55 * sgUp);
        diffuseColor.rgb *= 1. + (snowThickness - 1.) * .05 * sgUp;
        // Sol à faible couverture : neige fine et grise (sommets nus gris-bleu), blanc plein à 1.
        diffuseColor.rgb *= mix(vec3(1.), vec3(.84, .86, .9), (1. - snowCoverage) * sgUp);
        diffuseColor.rgb *= 1. + (crust - .5) * .07 + (sgNoise(sgP * 2.1) - .5) * .05 * sgDetail;
        roughnessFactor = clamp(roughnessFactor - crust * .18 + sgCav * .08 - mk.y * .1, .62, 1.); // plus lisse, une neige sèche luisait comme du verglas sous une lanterne
        // Poudrerie : voiles de grains que le vent fait courir au ras du sol. Ils s'étirent dans le lit du
        // vent, serpentent, passent par bouffées et adoucissent le relief qu'ils recouvrent.
        float sgBlow = smoothstep(.12, .8, abs(windGust)) * sgUp * (1. - snowWet) * (1. - smoothstep(.12, .6, sgPix));
        if (sgBlow > .003) {
          float puff = smoothstep(.42, .75, sgNoise(vec2(sgP.x * .16 - windTravel * .2, sgP.y * .3 + 5.)));
          if (puff > .003) {
            float bend = sgP.y * 1.9 + .8 * sgNoise(vec2(sgP.x * .5 - windTravel * .45, sgP.y * .5)) * 2.;
            float veil = sgNoise(vec2(sgP.x * .38 - windTravel * .85, bend)) * .62
              + sgNoise(vec2(sgP.x * .95 - windTravel * 1.7, bend * 2.7 + 3.)) * .38;
            veil = smoothstep(.45, .85, veil) * puff * sgBlow;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.75, 1.82, 1.94), veil * .6);
            normal = normalize(mix(normal, normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz), veil * .7));
          }
        }
        // Fonte : la neige gorgée d'eau grisonne et luit ; là où elle a disparu (creux d'abord),
        // la terre et l'herbe couchée apparaissent, sombres et mouillées, bordées de névé sale.
        if (snowWet > 0.) {
          diffuseColor.rgb *= mix(vec3(1.), vec3(.74, .77, .8), snowWet);
          roughnessFactor = mix(roughnessFactor, .42, snowWet * .8);
          float melted = 1. - clamp(snowThickness, 0., 1.);
          float field = sgNoise(sgP * .55 + 9.) * .6 + sgNoise(sgP * 1.9) * .28 + sgNoise(sgP * 7.) * .12;
          float level = mix(.1, .72, melted);
          float bare = (1. - smoothstep(level - .03, level + .03, field)) * sgUp;
          float slush = (1. - smoothstep(level, level + .12, field)) * sgUp * (1. - bare);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.55, .57, .58), slush * snowWet);
          vec3 soil = mix(vec3(.022, .017, .012), vec3(.07, .062, .03), smoothstep(.45, .8, sgNoise(sgP * 14.)))
            * (.7 + .6 * sgNoise(sgP * 37.));
          diffuseColor.rgb = mix(diffuseColor.rgb, soil, bare);
          roughnessFactor = mix(roughnessFactor, .55, bare);
        }
      }
      #include <emissivemap_fragment>`);
  };
  material.customProgramCacheKey = () => `${previousKey}|snow-surface${rise ? '' : '-fixed'}`;
  return material;
}

// Brume de vallée : voile bas entre la lisière et l'horizon (un seul quadrilatère).
// Plus dense au ras du sol, effilochée par un bruit lent, éclaircie du côté de la lune
// (diffusion vers l'avant). Elle suit la couleur et la densité du brouillard de la scène
// et disparaît quand le brouillard est coupé.
const mistVertex = /* glsl */`
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const mistFragment = /* glsl */`
  varying vec2 vUv;
  varying vec3 vWorld;
  uniform vec3 mistColor, moonDirection;
  uniform float time, amount;
  float mHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float mNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f);
    return mix(mix(mHash(i), mHash(i + vec2(1, 0)), u.x), mix(mHash(i + vec2(0, 1)), mHash(i + vec2(1, 1)), u.x), u.y);
  }
  void main() {
    vec2 p = vec2(vUv.x * 14. + time * .012, vUv.y * 2.2);
    float wisps = .55 * mNoise(p) + .3 * mNoise(p * 2.3 + 7.1 - time * .008) + .15 * mNoise(p * 5.1);
    float height = (1. - smoothstep(.05, .75, vUv.y)) * smoothstep(0., .06, vUv.y);
    float sides = smoothstep(0., .12, vUv.x) * (1. - smoothstep(.88, 1., vUv.x));
    float a = height * sides * mix(.55, 1.15, wisps) * amount;
    vec3 view = normalize(vWorld - cameraPosition);
    float glow = pow(max(0., dot(view, moonDirection)), 6.);
    vec3 color = mistColor * (1.18 + .9 * glow);
    gl_FragColor = vec4(color, clamp(a, 0., .75));
    #include <colorspace_fragment>
  }
`;

export function createValleyMist({ fog, time, moonDirection, width = 150, height = 16, z = -41 }) {
  const uniforms = {
    mistColor: { value: fog.color }, time, amount: { value: .65 },
    moonDirection: { value: moonDirection.clone().normalize() }
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: mistVertex, fragmentShader: mistFragment,
    transparent: true, depthWrite: false, fog: false
  });
  const mist = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mist.name = 'valley-mist';
  mist.position.set(0, height / 2 - 1.2, z);
  mist.userData.noAO = true;
  // Suit le réglage du brouillard (présence et densité) sans dépendre du moteur.
  const strength = { base: .65 };
  mist.onBeforeRender = (renderer, scene) => {
    uniforms.amount.value = scene.fog?.density ? strength.base * Math.min(2, scene.fog.density / .025) : 0;
  };
  return { mist, material, strength };
}
