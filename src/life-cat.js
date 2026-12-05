import * as THREE from 'three';
import { contactShadow } from './textile-decor.js';

// ── Chat endormi en boule ────────────────────────────────────────────────────────────────
// Silhouette simple mais lisible : corps en haricot (ellipsoïde courbé autour du centre), tête
// posée sur les pattes avant, oreilles, queue enroulée autour du corps. Pelage tigré gris (bandes
// en travers du dos, ventre et poitrail plus clairs) avec un voile de « sheen » pour le duvet.
// La respiration (≈ 3,5 s) gonfle le flanc et soulève à peine la tête ; de loin en loin, une
// oreille frémit. Tout se passe dans le shader de sommets : aucun calcul par image côté CPU.
// Repère : posé au sol en y = 0, tête vers −x, dos vers +z.
const PART = { body: 0, head: 1, ear: 2, tail: 3 };

function withAttributes(geometry, part, spine = null) {
  const n = geometry.attributes.position.count;
  geometry.setAttribute('catPart', new THREE.BufferAttribute(new Float32Array(n).fill(part), 1));
  geometry.setAttribute('catSpine', new THREE.BufferAttribute(spine ?? new Float32Array(n), 1));
  return geometry;
}

// Ellipsoïde courbé : s ∈ [−1, 1] le long de l'échine, enroulé sur un cercle de rayon R.
function bodyGeometry() {
  const geometry = new THREE.SphereGeometry(1, 40, 24);
  const p = geometry.attributes.position, spine = new Float32Array(p.count);
  const a = .2, b = .12, c = .125, R = .17;
  // Épaules (s ≈ −.45) et hanches (s ≈ .55) marquées : bosses de largeur et de hauteur.
  const bump = (s, c0, w) => Math.exp(-Math.pow((s - c0) / w, 2));
  for (let i = 0; i < p.count; i++) {
    const s = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const hip = 1 + .1 * s + .13 * bump(s, .55, .3) + .1 * bump(s, -.45, .28);
    const up = 1 + .1 * bump(s, .55, .3) + .08 * bump(s, -.45, .28);
    let ly = y * b * up, lz = z * c * hip;
    ly = Math.max(ly, -b * .62) + b * .62; // ventre aplati au sol
    const theta = s * a / R;
    const r = R + lz;
    p.setXYZ(i, Math.sin(theta) * r, ly, R - Math.cos(theta) * r);
    spine[i] = s;
  }
  // La courbure inverse l'axe z (symétrie) : on retourne l'ordre des triangles pour garder les
  // normales vers l'extérieur.
  const index = geometry.index.array;
  for (let i = 0; i < index.length; i += 3) { const t = index[i + 1]; index[i + 1] = index[i + 2]; index[i + 2] = t; }
  geometry.computeVertexNormals();
  return withAttributes(geometry, PART.body, spine);
}

function tailGeometry() {
  // Queue épaisse à la base, enroulée autour du flanc puis remontée jusqu'au museau.
  const points = [[.25, .06, .07], [.28, .05, -.05], [.2, .04, -.15], [.02, .035, -.19], [-.14, .034, -.17], [-.25, .032, -.1], [-.31, .03, -.03]]
    .map(v => new THREE.Vector3(...v));
  const curve = new THREE.CatmullRomCurve3(points);
  const tubular = 48, radial = 10;
  const geometry = new THREE.TubeGeometry(curve, tubular, .034, radial, false);
  const p = geometry.attributes.position, center = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular, taper = 1 - .62 * t * t;
    curve.getPointAt(t, center);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      v.fromBufferAttribute(p, k).sub(center).multiplyScalar(taper);
      v.y *= .85;
      p.setXYZ(k, center.x + v.x, Math.max(0, center.y + v.y), center.z + v.z);
    }
  }
  geometry.computeVertexNormals();
  const spine = new Float32Array(p.count);
  for (let k = 0; k < p.count; k++) spine[k] = 1 + Math.floor(k / (radial + 1)) / tubular; // 1 → 2 le long de la queue
  return withAttributes(geometry, PART.tail, spine);
}

function headGeometry() {
  // Crâne rond et large (joues), légèrement aplati en hauteur.
  const head = new THREE.SphereGeometry(.076, 32, 20);
  head.scale(1.02, .9, 1.14);
  // Museau court, légèrement saillant vers l'avant (−x) et le bas.
  const p = head.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    if (x < -.02) { p.setX(i, x * (1 + .3 * Math.max(0, .4 - y / .07))); }
  }
  head.computeVertexNormals();
  return withAttributes(head, PART.head);
}

// Oreille triangulaire à base large, sommet légèrement arrondi (cône à section ovale aplatie).
function earGeometry(side) {
  const ear = new THREE.ConeGeometry(.04, .066, 12, 3);
  ear.scale(1, 1, .42);
  ear.rotateZ(.2); ear.rotateX(side * .42);
  ear.translate(-.004, .07, side * .05);
  return withAttributes(ear, PART.ear);
}

// Intérieur de l'oreille, rose plus clair, non fourré.
function earInnerGeometry(side) {
  const inner = new THREE.ConeGeometry(.024, .042, 12, 2);
  inner.scale(1, 1, .3);
  inner.rotateZ(.2); inner.rotateX(side * .42);
  inner.translate(-.004, .067, side * .058);
  return inner;
}

export function createSleepingCat(time, { scale = 1, shells: shellCount = 9 } = {}) {
  const group = new THREE.Group();
  group.name = 'sleeping-cat';
  // Fourrure : la peau (couche 0) puis FUR_SHELLS coques gonflées le long de la normale, dont les
  // poils sont découpés par un motif de mèches (discard) : volume et bord duveteux à la lumière du feu.
  // Chaque coque redessine tout le chat (5 pièces) : en qualité basse, trois suffisent à garder un bord duveteux.
  const FUR_SHELLS = Math.max(1, shellCount), FUR_LENGTH = .011;
  const makeMaterial = shell => {
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xa8683a, roughness: .9, sheen: .6, sheenRoughness: .6, sheenColor: 0x7a5a40
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.catTime = time;
    shader.uniforms.catShell = { value: shell };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float catTime, catShell;
        attribute float catPart, catSpine;
        varying float vCatPart, vCatSpine;
        varying vec3 vCatLocal;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vCatPart = catPart; vCatSpine = catSpine; vCatLocal = position;
        // Poils plus longs sur le dos, ras sur le museau et les oreilles, couchés vers l'arrière.
        float furLength = ${FUR_LENGTH} * (catPart > 1.5 && catPart < 2.5 ? .25 : catPart > .5 && catPart < 1.5 ? .55 : 1.) * catShell;
        transformed += normal * furLength + vec3(.25, -.35, 0.) * furLength * catShell;
        {
          // Respiration : inspiration un peu plus courte que l'expiration, pause en fin de souffle.
          float ph = fract(catTime / 3.5);
          float breath = smoothstep(0., .38, ph) * (1. - smoothstep(.42, .95, ph));
          if (catPart < .5) {
            float flank = smoothstep(-.9, .1, catSpine) * (1. - smoothstep(.6, 1., catSpine)) * smoothstep(.01, .08, position.y);
            transformed += normal * breath * .0065 * flank;
          } else if (catPart < 2.5) {
            transformed.y += breath * .0025;
            if (catPart > 1.5) {
              // Frémissement d'oreille, rare et bref.
              float tw = fract(catTime / 13.7);
              float flick = sin(tw * 6.2832 * 40.) * (1. - smoothstep(0., .02, tw));
              transformed.z += flick * .012 * smoothstep(.045, .085, position.y);
            }
          } else {
            // Le bout de la queue ondule à peine.
            float tip = smoothstep(1.6, 2., catSpine);
            transformed.x += tip * .006 * sin(catTime * .9);
          }
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float catShell;
        varying float vCatPart, vCatSpine;
        varying vec3 vCatLocal;
        float catHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float catNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(catHash(i), catHash(i + vec2(1, 0)), f.x), mix(catHash(i + vec2(0, 1)), catHash(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          // Tigré : bandes sombres en travers de l'échine, irrégulières ; dessous et poitrail crème.
          float along = vCatPart < .5 ? vCatSpine * 9. : vCatPart > 2.5 ? vCatSpine * 14. : vCatLocal.x * 40.;
          float n = catNoise(vCatLocal.xz * 38.) * .9 + catNoise(vCatLocal.xy * 90.) * .3;
          float stripe = smoothstep(.62, .8, sin(along * 3.1416 + n * 2.2) * .5 + .5);
          float top = smoothstep(.03, .09, vCatLocal.y + (vCatPart > .5 ? .05 : 0.));
          vec3 fur = diffuseColor.rgb * (.85 + .3 * catNoise(vCatLocal.xz * 160.));
          fur = mix(fur, fur * vec3(.6, .48, .4), stripe * top * (vCatPart > 1.5 && vCatPart < 2.5 ? 0. : 1.));
          float belly = (1. - top) * (vCatPart < .5 ? 1. : 0.) + (vCatPart > .5 && vCatPart < 1.5 ? smoothstep(-.02, -.06, vCatLocal.x) * smoothstep(.0, -.03, vCatLocal.y) : 0.);
          fur = mix(fur, vec3(.78, .66, .52), belly * .6);
          
          // Mèches : chaque cellule fine porte un poil plus ou moins long ; les coques hautes ne gardent
          // que les plus longs (pointes claires, base plus sombre : occlusion dans l'épaisseur).
          if (catShell > 0.) {
            vec2 cell = vCatLocal.xz * 620. + vCatLocal.y * 310.;
            float strand = catHash(floor(cell)) * .75 + catNoise(vCatLocal.xz * 70.) * .25;
            if (strand < catShell * .95) discard;
          }
          fur *= .62 + .38 * catShell + .1 * smoothstep(.7, 1., catShell);
          diffuseColor.rgb = fur;
        }`);
  };
  material.customProgramCacheKey = () => 'wl-sleeping-cat';
  return material;
  };
  const material = makeMaterial(0);
  const shells = Array.from({ length: FUR_SHELLS }, (_, i) => makeMaterial((i + 1) / FUR_SHELLS));
  const furred = (geometry, parent) => {
    const mesh = new THREE.Mesh(geometry, material); mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh);
    // Coques : sans ombre portée (la peau la porte), dessinées après la peau.
    shells.forEach((shellMaterial, i) => { const layer = new THREE.Mesh(geometry, shellMaterial); layer.receiveShadow = true; layer.renderOrder = i + 1; mesh.add(layer); });
    return mesh;
  };
  const add = (geometry, x = 0, y = 0, z = 0) => {
    const mesh = furred(geometry, group);
    mesh.position.set(x, y, z); return mesh;
  };
  add(bodyGeometry());
  add(tailGeometry());
  // Tête posée à l'avant de la boule, un peu tournée vers le centre, menton sur les pattes.
  const head = new THREE.Group();
  head.position.set(-.2, .095, .08); head.rotation.set(.1, -.6, -.08);
  group.add(head);
  for (const geometry of [headGeometry(), earGeometry(1), earGeometry(-1)]) furred(geometry, head);
  // Intérieur des oreilles (rose plus clair), nez rose, yeux fermés : pièces lisses, hors pelage.
  const pinkMaterial = new THREE.MeshStandardMaterial({ color: 0xe9a4a0, roughness: .75 });
  for (const side of [1, -1]) head.add(new THREE.Mesh(earInnerGeometry(side), pinkMaterial));
  const nose = new THREE.Mesh(new THREE.SphereGeometry(.011, 12, 8).scale(.7, .8, 1.1), pinkMaterial);
  nose.position.set(-.091, -.006, 0); head.add(nose);
  // Fente des yeux fermés : arc sombre (∪) posé sur la surface du crâne, légèrement en retrait.
  const eyeMaterial = new THREE.MeshStandardMaterial({ color: 0x2a1812, roughness: .6 });
  const ellipsoidX = (y, z) => .0775 * Math.sqrt(Math.max(0, 1 - Math.pow(y / .0684, 2) - Math.pow(z / .0866, 2)));
  for (const side of [1, -1]) {
    const z0 = side * .036, pts = [];
    for (let t = -1; t <= 1.001; t += .25) {
      const z = z0 + side * .013 * t, y = .019 + .005 * t * t;
      pts.push(new THREE.Vector3(-ellipsoidX(y, z) - .002, y, z));
    }
    const eye = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, .0032, 6, false), eyeMaterial);
    head.add(eye);
  }
  // Pattes avant repliées sous le menton.
  const paw = withAttributes(new THREE.SphereGeometry(.028, 12, 8).scale(1.6, .7, 1), PART.head);
  for (const dz of [.035, .085]) add(paw, -.2, .016, dz);
  const shade = contactShadow(.62, .5, { kind: 'round', opacity: .55 });
  shade.position.set(0, .003, -.02); group.add(shade);
  group.scale.setScalar(scale);
  return group;
}
