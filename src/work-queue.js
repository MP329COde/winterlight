// File de tâches répartie sur plusieurs images. Chaque tâche est atomique (une génération de
// texture, une finition de cheminée…) : une passe exécute au moins une tâche, puis continue tant
// que le budget (ms) n'est pas écoulé. Module sans DOM : `now` est injectable pour les tests.
export class WorkQueue {
  constructor({ budget = 4, now = () => performance.now(), onError = () => {} } = {}) {
    this.budget = budget;
    this.now = now;
    this.onError = onError;
    this.tasks = [];
  }
  get size() { return this.tasks.length; }
  push(task) { this.tasks.push(task); }
  clear() { this.tasks.length = 0; }
  // Exécute les tâches dans le budget. Renvoie le nombre de tâches restantes.
  run() {
    const start = this.now();
    while (this.tasks.length) {
      const task = this.tasks.shift();
      try { task(); } catch (error) { this.onError(error); }
      if (this.now() - start >= this.budget) break;
    }
    return this.tasks.length;
  }
}

export function createWorkQueue(options) {
  return new WorkQueue(options);
}
