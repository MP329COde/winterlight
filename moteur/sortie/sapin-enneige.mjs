// Un sapin décoré que la photo montre chargé de neige, sans boules rouges : l'arbre de l'application reste vert,
// un conifère givré le rend mieux ; ses ampoules sont alors semées devant lui. Module pur.
import { compter } from './ampoules.mjs';
import { conifere } from './natifs.mjs';

export const NEIGE_MIN = .25;

export function sapinEnneige(o, d, { part, photo, masque }) {
  if (o.type !== 'sapin décoré' || !d.neige || d.rouge || !(part > NEIGE_MIN) || d.h > 9) return null;
  // Sans assez de points lumineux à semer, il resterait éteint : l'arbre de l'application garde les siens.
  if (!(compter(photo, masque)?.points >= 20)) return null;
  // Les conifères ont le pied nu ; un sapin enneigé touche le sol de ses branches. Son pied disparaît sous la neige.
  const sous = Math.round(d.h * 20) / 100, n = conifere({ l: d.l, h: d.h + sous, graine: d.graine, givre: true });
  return { ...n, monte: -sous };
}
