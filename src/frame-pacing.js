// Cadencement des images sur la synchronisation verticale de l'écran.
//
// Le plafond d'images par seconde est atteint en ne rendant qu'une synchronisation sur k,
// k étant fixe pour un écran donné : 30 i/s sur un écran 120 Hz = une image toutes les
// quatre synchronisations, toujours au même rythme. Le pas de temps est arrondi au
// multiple de la période d'affichage : le mouvement avance d'autant à chaque image
// présentée, sans le tremblement d'un dt mesuré au milliseconde près (gigue de rAF).

const DEFAULT_VSYNC = 1000 / 60;
const HISTORY = 64;

// Nombre de synchronisations par image rendue : la cadence régulière la plus proche du
// plafond (60 i/s sur un écran 144 Hz → une image toutes les deux synchronisations, 72 i/s,
// plutôt qu'une alternance 2/3 qui saccade). À égale distance, la cadence la plus haute l'emporte :
// 30 i/s demandées sur 75 Hz donnent 37,5 et non 25.
export function vsyncsPerFrame(fps, vsync) {
  return Math.max(1, Math.ceil(1000 / Math.max(1, fps) / vsync - .5 - 1e-6));
}

const REFRESH_RATES = [24, 30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 240, 360];
// Ramène une période mesurée à la fréquence d'affichage usuelle la plus proche (±5 %).
export function snapVsync(period) {
  const hz = 1000 / period;
  const nearest = REFRESH_RATES.reduce((best, rate) => Math.abs(rate - hz) < Math.abs(best - hz) ? rate : best);
  return Math.abs(nearest - hz) / nearest < .05 ? 1000 / nearest : period;
}

export class FramePacer {
  constructor() {
    this.deltas = new Float64Array(HISTORY); this.sorted = new Float64Array(HISTORY);
    this.count = 0; this.estimate = DEFAULT_VSYNC;
    this.reset();
  }

  reset() {
    this.previous = 0;
    this.presented = 0;
    this.grid = 0;
  }

  // Période d'affichage estimée : moyenne centrale des écarts récents entre callbacks rAF (insensible
  // à un callback retardé par une longue tâche), ramenée à une fréquence usuelle.
  // Recalculée toutes les 16 mesures, sans allocation dans la boucle de rendu.
  get vsync() { return this.estimate; }
  measure(delta) {
    this.deltas[this.count++ % HISTORY] = delta;
    if (this.count < 8 || this.count % 16 !== 8) return;
    const n = Math.min(this.count, HISTORY);
    this.sorted.set(this.deltas.subarray(0, n));
    const sorted = this.sorted.subarray(0, n).sort();
    // Moyenne de la moitié centrale : aussi robuste que la médiane, bien moins bruitée.
    let sum = 0;
    for (let i = n >> 2; i < n - (n >> 2); i++) sum += sorted[i];
    this.estimate = snapVsync(sum / (n - 2 * (n >> 2)));
  }

  // Cadence réellement visée, utile à l'adaptation de qualité.
  targetFps(fps) { return 1000 / (vsyncsPerFrame(fps, this.vsync) * this.vsync); }

  // À appeler à chaque callback rAF. Renvoie le pas de temps (s) si une image doit être
  // rendue maintenant, sinon 0.
  //
  // Les horodatages rAF peuvent trembler de plusieurs millisecondes (fenêtre composée, écran
  // ProMotion) : comparés à une échéance fixe, un rappel un peu en avance était sauté et l'image
  // attendait une synchronisation de plus (25 ms au lieu de 16,7 à 60 i/s sur 120 Hz).
  // On compte donc les synchronisations écoulées depuis la dernière image, mesurées depuis
  // une horloge de référence calée sur la grille d'affichage (filtrée, insensible à la gigue).
  frame(now, fps) {
    if (this.previous) {
      const delta = now - this.previous;
      if (delta > 2 && delta < 60) this.measure(delta);
    }
    this.previous = now;
    const vsync = this.vsync;
    const k = vsyncsPerFrame(fps, vsync);
    if (!this.presented) {
      this.grid = this.presented = now;
      return k * vsync / 1000;
    }
    // Grille d'affichage : chaque rappel rAF corrige un peu sa phase (moyenne de la gigue).
    const slot = this.grid + Math.round((now - this.grid) / vsync) * vsync;
    this.grid = slot + (now - slot) * .05;
    const steps = Math.round((this.grid - this.presented) / vsync);
    if (steps < k) return 0;
    this.presented = this.grid;
    // Images perdues (onglet masqué, longue tâche) : on se recale au lieu de rattraper en rafale.
    return Math.min(steps * vsync, 100) / 1000;
  }
}
