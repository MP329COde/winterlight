// Cadencement des images sur la synchronisation verticale de l'écran.
//
// Le plafond d'images par seconde est atteint en ne rendant qu'une synchronisation sur k,
// k étant fixe pour un écran donné : 30 i/s sur un écran 120 Hz = une image toutes les
// quatre synchronisations, toujours au même rythme. Le pas de temps est arrondi au
// multiple de la période d'affichage : le mouvement avance d'autant à chaque image
// présentée, sans le tremblement d'un dt mesuré au milliseconde près (gigue de rAF).

const DEFAULT_VSYNC = 1000 / 60;
const HISTORY = 32;

// Nombre de synchronisations par image rendue : la cadence régulière la plus proche du
// plafond (60 i/s sur un écran 144 Hz → une image toutes les deux synchronisations, 72 i/s,
// plutôt qu'une alternance 2/3 qui saccade).
export function vsyncsPerFrame(fps, vsync) {
  return Math.max(1, Math.round(1000 / Math.max(1, fps) / vsync));
}

const REFRESH_RATES = [24, 30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 180, 240, 360];
// Ramène une période mesurée à la fréquence d'affichage usuelle la plus proche (±4 %).
export function snapVsync(period) {
  const hz = 1000 / period;
  const nearest = REFRESH_RATES.reduce((best, rate) => Math.abs(rate - hz) < Math.abs(best - hz) ? rate : best);
  return Math.abs(nearest - hz) / nearest < .04 ? 1000 / nearest : period;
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
    this.due = 0;
  }

  // Période d'affichage estimée : médiane des écarts récents entre callbacks rAF (insensible
  // à un callback retardé par une longue tâche), ramenée à une fréquence usuelle.
  // Recalculée toutes les 16 mesures, sans allocation dans la boucle de rendu.
  get vsync() { return this.estimate; }
  measure(delta) {
    this.deltas[this.count++ % HISTORY] = delta;
    if (this.count < 8 || this.count % 16 !== 8) return;
    const n = Math.min(this.count, HISTORY);
    this.sorted.set(this.deltas.subarray(0, n));
    const sorted = this.sorted.subarray(0, n).sort();
    this.estimate = snapVsync(sorted[n >> 1]);
  }

  // Cadence réellement visée, utile à l'adaptation de qualité.
  targetFps(fps) { return 1000 / (vsyncsPerFrame(fps, this.vsync) * this.vsync); }

  // À appeler à chaque callback rAF. Renvoie le pas de temps (s) si une image doit être
  // rendue maintenant, sinon 0.
  frame(now, fps) {
    if (this.previous) {
      const delta = now - this.previous;
      if (delta > 2 && delta < 60) this.measure(delta);
    }
    this.previous = now;
    const vsync = this.vsync;
    const period = vsyncsPerFrame(fps, vsync) * vsync;
    if (!this.presented) {
      this.presented = now; this.due = now + period;
      return period / 1000;
    }
    // Une demi-synchronisation de marge absorbe la gigue des horodatages rAF.
    if (now < this.due - vsync * .5) return 0;
    const steps = Math.max(1, Math.round((now - this.presented) / vsync));
    this.presented = now;
    this.due += period;
    // Images perdues (onglet masqué, longue tâche) : on se recale au lieu de rattraper en rafale.
    if (this.due < now - vsync * .5) this.due = now + period;
    return Math.min(steps * vsync, 100) / 1000;
  }
}
