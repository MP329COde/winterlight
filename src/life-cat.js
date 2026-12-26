import * as THREE from 'three';
import { contactShadow } from './textile-decor.js';
import { beat } from './motion-fx.js';
import { blob, limb, patch, sculpt } from './sculpt.js';

// ── Chat roux endormi en boule ───────────────────────────────────────────────────────────
// Corps en croissant, tête tournée vers la pièce et posée sur une patte, oreilles dressées, yeux
// clos, queue tigrée ramenée devant jusqu'au museau. Peau modelée puis poils (sculpt.js).
// La respiration (≈ 3,5 s), une oreille qui frémit et le bout de la queue suivent le temps de vie.
// Repère : posé au sol en y = 0, tête vers +x (vers l'âtre), face vers +z (vers la pièce).

const SIDES = [-1, 1];
const COAT = '#b66a2a', DARK = '#7a3a15', CREAM = '#efdcc0';

// Partie articulée : pivot en `at` ; ses volumes restent décrits dans le repère du corps.
function joint(parent, at) {
  const pivot = new THREE.Group(), local = new THREE.Group();
  pivot.position.set(...at); local.position.set(...at).negate();
  pivot.add(local); parent.add(pivot);
  return { pivot, local };
}

// Bandes du pelage : arceaux sombres posés en travers du dos.
const stripes = Array.from({ length: 6 }, (_, i) => {
  const x = -.17 + i * .058, lift = .2 - .02 * Math.abs(i - 2);
  return patch([x, lift, -.05 - .02 * Math.sin(i)], [.011, .055, .13], DARK, .7);
});

// shells : finesse demandée par la qualité graphique (3 à 9) ; règle ici la densité du pelage.
export function createSleepingCat(time, { scale = 1, shells = 9 } = {}) {
  const group = new THREE.Group(); group.name = 'sleeping-cat';
  const model = new THREE.Group(); group.add(model);
  const density = .4 + .6 * Math.min(1, shells / 9), fur = (count, length, width, extra) => ({ count: Math.round(count * density), length, width, ...extra });

  const body = joint(model, [0, 0, 0]);
  const torso = sculpt(body.local, { parts: [blob([-.11, .1, -.015], [.13, .1, .115], COAT), blob([0, .095, -.065], [.14, .092, .1], COAT),
    blob([.11, .09, -.035], [.105, .088, .095], COAT), blob([-.13, .068, .065], [.095, .068, .07], COAT)],
  cell: .0085, blend: .055, mottle: .05, patches: [...stripes, patch([.12, .03, .04], [.09, .05, .07], CREAM, .5),
    patch([-.12, .1, .11], [.07, .012, .05], DARK, .8), patch([-.15, .07, .11], [.05, .01, .04], DARK, .8)],
  fur: fur(11000, .018, .0017, { flow: [-1, -.3, .1], lie: 3 }) });

  // Pattes avant repliées sous le menton.
  sculpt(model, { parts: [limb([.1, .045, .035], [.215, .022, .095], .032, .022, COAT), blob([.228, .02, .1], [.03, .02, .026], CREAM),
    limb([.1, .035, .08], [.175, .02, .128], .026, .019, COAT), blob([.186, .018, .132], [.026, .018, .022], CREAM),
    blob([-.05, .02, .12], [.04, .02, .026], CREAM)], cell: .0045, blend: .014, fur: fur(1800, .008, .0012, { flow: [1, -.1, .4], lie: 3 }) });

  const head = joint(model, [.17, .09, .04]);
  head.pivot.rotation.set(0, -.75, -.1);
  sculpt(head.local, { parts: [blob([.18, .098, .04], [.074, .064, .078], COAT), blob([.236, .075, .04], [.028, .024, .036], CREAM),
    ...SIDES.map(side => blob([.205, .073, .04 + side * .034], [.038, .03, .033], COAT))],
  cell: .0048, blend: .02, mottle: .05, patches: [patch([.245, .068, .04], [.038, .03, .044], CREAM, .5), patch([.215, .045, .04], [.04, .022, .05], CREAM, .5),
    ...[-1, 0, 1].map(i => patch([.215, .155, .04 + i * .022], [.045, .018, .0055], DARK, .7))],
  fur: fur(3600, .008, .0011, { flow: [-1, -.25, 0], lie: 3.2 }) });
  const ears = SIDES.map(side => {
    const ear = joint(head.local, [.17, .145, .04 + side * .042]);
    sculpt(ear.local, { parts: [limb([.17, .14, .04 + side * .042], [.168, .205, .04 + side * .064], .031, .004, COAT)], cell: .0032, blend: .006,
      patches: [patch([.19, .172, .04 + side * .05], [.018, .028, .014], '#dd9a8c', .35), patch([.166, .207, .04 + side * .064], [.016, .018, .016], DARK, .5)],
      fur: fur(350, .007, .0008, { flow: [0, 1, side * .35], lie: 3 }) });
    return ear.pivot;
  });
  // Yeux clos : deux arcs sombres en ∪, posés juste au-dessus du pelage ; truffe et moustaches.
  const lid = new THREE.MeshStandardMaterial({ color: 0x2a140c, roughness: .6 });
  for (const side of SIDES) {
    const points = [-1, -.5, 0, .5, 1].map(t => {
      const z = side * .032 + .015 * t, y = .012 + .006 * t * t;
      return new THREE.Vector3(.18 + .08 * Math.sqrt(Math.max(0, 1 - (y / .064) ** 2 - (z / .078) ** 2)) + .004, .098 + y, .04 + z);
    });
    head.local.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 14, .0026, 6), lid));
  }
  sculpt(head.local, { parts: [blob([.266, .083, .04], [.008, .007, .012], '#c9736c')], cell: .0022, surface: { roughness: .45 } });
  const whisker = new THREE.MeshStandardMaterial({ color: 0xf6efe2, roughness: .6 });
  for (const side of SIDES) for (let i = 0; i < 3; i++) {
    const hair = new THREE.Mesh(new THREE.CylinderGeometry(.00025, .0007, .075, 3), whisker);
    hair.position.set(.25, .07 + (i - 1) * .007, .04 + side * .062);
    hair.rotation.set(side * (Math.PI / 2 - .25), 0, (i - 1) * .22);
    head.local.add(hair);
  }

  // Queue : de la hanche, elle longe le devant et revient sous le museau, annelée.
  const path = [[-.21, .055, .0], [-.205, .038, .1], [-.11, .032, .158], [.02, .03, .172], [.13, .028, .175], [.22, .028, .155]];
  const radius = [.042, .039, .035, .031, .027, .02];
  const tailParts = path.slice(1).map((end, i) => limb(path[i], end, radius[i], radius[i + 1], COAT));
  const tail = joint(model, path[0]);
  sculpt(tail.local, { parts: tailParts.slice(0, 3), cell: .006, blend: .02,
    patches: [[-.207, .046, .05], [-.16, .036, .13], [-.06, .032, .165]].map(at => patch(at, [.018, .06, .045], DARK, .6)),
    fur: fur(2600, .02, .0015, { flow: [1, 0, 1], lie: 3 }) });
  const tip = joint(tail.local, path[3]);
  sculpt(tip.local, { parts: tailParts.slice(3), cell: .0055, blend: .02,
    patches: [patch([.08, .03, .175], [.016, .05, .05], DARK, .6), patch([.22, .028, .155], [.05, .045, .045], CREAM, .5)],
    fur: fur(1600, .018, .0014, { flow: [1, 0, -.2], lie: 3 }) });

  const shade = contactShadow(.62, .5, { kind: 'round', opacity: .55 });
  shade.position.set(0, .003, .03); group.add(shade);

  const pose = t => {
    // Inspiration un peu plus courte que l'expiration, pause en fin de souffle.
    const phase = (t / 3.5) % 1, step = (a, b) => { const k = Math.min(1, Math.max(0, (phase - a) / (b - a))); return k * k * (3 - 2 * k); };
    const breath = step(0, .38) * (1 - step(.42, .95));
    body.pivot.scale.set(1, 1 + .035 * breath, 1 + .012 * breath);
    head.pivot.position.y = .09 + .0025 * breath;
    ears[1].rotation.x = .28 * beat(t, 13.7, .5) * Math.sin(t * 40);
    tip.pivot.rotation.y = .14 * beat(t, 11, 2.4, 3) * Math.sin(t * 3);
  };
  torso.onBeforeRender = () => pose(time?.value ?? 0);
  group.userData.pose = pose;
  group.scale.setScalar(scale);
  return group;
}
