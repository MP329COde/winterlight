import { smoothNoise } from './lighting.js';

// ── Vent commun à toute la scène ─────────────────────────────────────────────────────────
// Le réglage « wind » (-1 à 1) donne la direction et la force moyenne. L'air réel n'est jamais
// constant : une houle lente, des rafales franches mais espacées et un frémissement rapide.
// Neige, arbres, flammes, braises, fumée et tissus lisent la même valeur au même instant.
// Déterministe (le précalcul rejoue le même vent) ; sans vent réglé, l'air reste immobile.
export const WIND_LIMIT = 1.6;

export function windAt(time, base = 0) {
  if (!base) return 0;
  const swell = smoothNoise(time * .09);
  const gust = Math.max(0, smoothNoise(time * .31 + 53)) ** 2;
  const flutter = smoothNoise(time * 1.7 + 11);
  const strength = Math.max(.2, .85 + .3 * swell + 1.2 * gust + .1 * flutter);
  return Math.max(-WIND_LIMIT, Math.min(WIND_LIMIT, base * strength));
}

// Inertie d'un volume d'air (panache de fumée) : rejoint le vent avec une constante de temps,
// quelle que soit la fréquence d'affichage.
export function followWind(current, target, dt, seconds = 2.5) {
  return current + (target - current) * (1 - Math.exp(-Math.max(0, dt) / seconds));
}

// Partagé par les matériaux de panache (même principe que snowDepthUniforms).
// windTravel : chemin parcouru par l'air au ras du sol (m, signé). Tout motif que le vent déplace le lit :
// « temps × vent » décalerait le motif entier d'un coup à chaque changement de rafale.
export const windUniforms = { windGust: { value: 0 }, windTravel: { value: 0 } };

// Repli très espacé : au-delà, les flottants de la carte graphique perdraient le détail du motif.
export const TRAVEL_WRAP = 4096;
export function advanceTravel(travel, gust, dt) {
  return (travel + (gust + .35 * Math.sign(gust)) * dt) % TRAVEL_WRAP;
}
