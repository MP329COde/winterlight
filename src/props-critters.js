// Petits animaux de jardin (élément « yarddecor ») : peau modelée et pelage (sculpt.js), museau vers +x.
import { pivot, beat } from './motion-fx.js';
import { blob, eye, limb, patch, sculpt } from './sculpt.js';

const SIDES = [-1, 1];

function squirrelModel(group) {
  const red = '#a4502a', cream = '#ead9bf', dark = '#6e2f17';
  const parts = [blob([-.03, .15, 0], [.11, .12, .085], red), limb([.02, .19, 0], [.08, .28, 0], .065, .05, red), blob([.11, .31, 0], [.07, .062, .058], red),
    blob([.165, .295, 0], [.035, .03, .032], red)];
  for (const side of SIDES) parts.push(blob([-.06, .08, side * .07], [.085, .07, .035], red), limb([-.08, .022, side * .08], [.06, .016, side * .075], .022, .015, red),
    limb([.06, .22, side * .05], [.15, .2, side * .022], .024, .013, red), limb([.09, .36, side * .032], [.08, .42, side * .044], .024, .007, red),
    limb([.08, .42, side * .044], [.075, .46, side * .048], .007, .001, dark));
  sculpt(group, { parts, cell: .007, blend: .028, mottle: .08, patches: [patch([.09, .17, 0], [.05, .1, .055], cream, .5), patch([.18, .28, 0], [.03, .025, .035], cream, .5)],
    fur: { count: 7000, length: .016, width: .0014, flow: [-1, -.4, 0], lie: 2.8 } });
  // Queue en panache, relevée le long du dos puis recourbée.
  sculpt(group, { parts: [limb([-.12, .08, 0], [-.22, .17, 0], .04, .07, red), limb([-.22, .17, 0], [-.21, .32, 0], .07, .078, red),
    limb([-.21, .32, 0], [-.13, .42, 0], .078, .062, red), limb([-.13, .42, 0], [-.06, .42, 0], .062, .025, red)],
  cell: .009, blend: .03, mottle: .12, fur: { count: 6000, length: .055, width: .0018, flow: [.1, 1, 0], lie: 2.2 } });
  sculpt(group, { parts: [blob([.198, .298, 0], [.009, .008, .011], '#2a1a14')], cell: .0025 });
  for (const side of SIDES) eye(group, .15, .328, side * .044, .012);
  // La noisette tenue à deux pattes.
  sculpt(group, { parts: [blob([.168, .2, 0], [.028, .032, .028], '#b9824a'), blob([.168, .228, 0], [.024, .012, .024], '#6b4426')], cell: .0035, blend: .006, mottle: .2 });
}

function hedgehogModel(group) {
  const spine = '#6b5138', tip = '#d9c7a4', face = '#b99a74';
  // Dos en piquants : peau sombre hérissée de brins longs et raides à pointes claires.
  sculpt(group, { parts: [blob([-.03, .1, 0], [.17, .11, .125], spine)], cell: .009, mottle: .3,
    fur: { count: 3800, length: .06, width: .0024, flow: [-1, .1, 0], lie: 1.1, gloss: .55 } });
  sculpt(group, { parts: [blob([-.03, .108, 0], [.168, .11, .124], spine)], cell: .012, mottle: .2,
    patches: [patch([-.03, .2, 0], [.2, .08, .2], '#8a7052', .8)], fur: { count: 1500, length: .068, width: .0012, flow: [-1, .2, 0], lie: 1 } });
  const parts = [blob([.11, .085, 0], [.085, .07, .075], face), limb([.14, .085, 0], [.235, .065, 0], .045, .013, face)];
  for (const side of SIDES) parts.push(blob([.11, .14, side * .058], [.018, .026, .02], face), limb([.09, .05, side * .065], [.125, .012, side * .078], .024, .014, face),
    limb([-.09, .05, side * .08], [-.075, .012, side * .095], .026, .015, face));
  sculpt(group, { parts, cell: .006, blend: .022, patches: [patch([.19, .05, 0], [.07, .035, .05], tip, .6)],
    fur: { count: 2200, length: .012, width: .001, flow: [-1, -.2, 0], lie: 3 } });
  sculpt(group, { parts: [blob([.242, .067, 0], .0135, '#140e0c')], cell: .003, surface: { roughness: .3 } });
  for (const side of SIDES) eye(group, .165, .11, side * .052, .0105);
}

function fawnModel(group) {
  const coat = '#a9693a', cream = '#e8d6b8', leg = '#7d4a29';
  const parts = [blob([.14, .5, 0], [.15, .14, .105], coat), blob([-.04, .49, 0], [.21, .12, .1], coat), blob([-.19, .51, 0], [.13, .135, .105], coat),
    limb([.2, .55, 0], [.33, .78, 0], .075, .045, coat)];
  for (const side of SIDES) {
    const z = side * .07;
    parts.push(limb([.17, .48, z], [.19, .27, z], .046, .022, coat), limb([.19, .27, z], [.2, .04, z], .019, .015, leg),
      limb([-.19, .5, z], [-.15, .32, z], .07, .03, coat), limb([-.15, .32, z], [-.23, .2, z], .028, .018, coat), limb([-.23, .2, z], [-.2, .04, z], .017, .015, leg),
      blob([.208, .022, z], [.028, .022, .022], '#241812'), blob([-.192, .022, z], [.028, .022, .022], '#241812'));
  }
  // Taches claires du pelage de faon, en deux rangs le long du dos.
  const spots = Array.from({ length: 30 }, (_, i) => {
    const x = -.27 + (i % 10) * .05 + (i % 3) * .012, row = Math.floor(i / 10);
    return SIDES.map(side => patch([x, .6 - row * .035 + (i % 2) * .012, side * (.072 + row * .018)], [.014, .012, .035], cream, .4));
  }).flat();
  sculpt(group, { parts, cell: .009, blend: .045, patches: [patch([0, .39, 0], [.24, .05, .08], cream, .5), patch([-.32, .53, 0], [.05, .09, .08], cream, .4), ...spots],
    fur: { count: 9000, length: .018, width: .0016, flow: [-1, -.4, 0], lie: 3.2 } });
  const head = [blob([.37, .83, 0], [.075, .068, .062], coat), limb([.39, .815, 0], [.49, .77, 0], .045, .024, coat), limb([.31, .76, 0], [.36, .83, 0], .05, .045, coat)];
  for (const side of SIDES) head.push(limb([.34, .87, side * .045], [.31, .93, side * .11], .028, .034, coat), limb([.31, .93, side * .11], [.29, .97, side * .14], .034, .004, coat));
  sculpt(group, { parts: head, cell: .0065, blend: .022, patches: [patch([.47, .765, 0], [.045, .03, .045], cream, .5), patch([.502, .772, 0], [.02, .022, .028], '#1c1310', .3),
    ...SIDES.map(side => patch([.315, .935, side * .108], [.022, .04, .022], '#d9a797', .5))], fur: { count: 3000, length: .01, width: .001, flow: [-1, -.3, 0], lie: 3 } });
  for (const side of SIDES) eye(group, .425, .845, side * .05, .015);
}

function titModel(group) {
  const back = '#6c7f4a', belly = '#e8c53c', blue = '#3b5570', black = '#141416', white = '#f2f0e8';
  sculpt(group, { parts: [blob([-.01, .15, 0], [.095, .082, .078], back), blob([.04, .16, 0], [.07, .075, .072], back), limb([-.07, .155, 0], [-.2, .185, 0], .03, .009, blue)],
    cell: .0055, blend: .028, mottle: .12, patches: [patch([.07, .12, 0], [.07, .08, .085], belly, .3), patch([.11, .13, 0], [.02, .08, .016], black, .3),
      ...SIDES.map(side => patch([-.04, .165, side * .072], [.075, .04, .02], blue, .3)), patch([-.035, .185, 0], [.02, .01, .09], white, .4)],
    fur: { count: 3800, length: .016, width: .0018, flow: [-1, -.35, 0], lie: 3.4 } });
  sculpt(group, { parts: [blob([.085, .24, 0], [.06, .056, .056], black)], cell: .0045, mottle: .06, patches: SIDES.map(side => patch([.095, .224, side * .048], [.036, .025, .022], white, .2)),
    fur: { count: 1400, length: .009, width: .0012, flow: [-1, -.2, 0], lie: 3.4 } });
  sculpt(group, { parts: [limb([.138, .236, 0], [.172, .228, 0], .011, .002, '#2b2723')], cell: .0025, blend: .006, surface: { roughness: .3 } });
  for (const side of SIDES) eye(group, .122, .25, side * .04, .0095);
  const legs = [];
  for (const side of SIDES) {
    legs.push(limb([0, .085, side * .028], [.012, .007, side * .032], .0065, .005, '#4c4744'));
    for (const toe of [-.018, 0, .018]) legs.push(limb([.012, .007, side * .032], [.045, .004, side * .032 + toe], .0042, .0022, '#4c4744'));
  }
  sculpt(group, { parts: legs, cell: .002, blend: .005 });
}

// Respiration commune, et un sursaut propre à chaque animal.
export const CRITTER_GESTURES = {
  squirrel(group, items) {
    const body = pivot(group, [0, 0, 0], items);
    return time => { body.scale.y = 1 + .015 * Math.sin(time * 2.6); body.rotation.y = .25 * Math.sin(time * .41) ** 3; body.rotation.z = .07 * beat(time, 8, 1.2) * Math.sin(time * 17); };
  },
  hedgehog(group, items) {
    const body = pivot(group, [0, 0, 0], items);
    return time => { body.scale.y = 1 + .022 * Math.sin(time * 2.1); body.position.x = .018 * beat(time, 11, 3) * Math.sin(time * 6); };
  },
  fawn(group, items) {
    const body = pivot(group, [0, 0, 0], items);
    return time => { body.rotation.y = .12 * Math.sin(time * .33) ** 3; body.scale.y = 1 + .006 * Math.sin(time * 1.8); };
  },
  tit(group, items) {
    const body = pivot(group, [0, 0, 0], items);
    return time => {
      const hop = beat(time, 6, .35) + beat(time, 6, .35, -.45);
      body.position.y = .05 * hop; body.rotation.y = .7 * beat(time, 9, 1.6) - .5 * beat(time, 13, 1.6, 4); body.scale.y = 1 + .02 * Math.sin(time * 3.4);
    };
  }
};

export const CRITTER_ITEMS = {
  squirrel: ['Écureuil à la noisette', ({ group }) => squirrelModel(group)],
  hedgehog: ['Hérisson', ({ group }) => hedgehogModel(group)],
  fawn: ['Faon', ({ group }) => fawnModel(group)],
  tit: ['Mésange charbonnière', ({ group }) => titModel(group)]
};
