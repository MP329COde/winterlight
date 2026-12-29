// État du document édité : historique (annuler/rétablir) et suivi des modifications.
export class History {
  constructor(limit = 120) { this.limit = limit; this.undoStack = []; this.redoStack = []; this.pending = null; this.group = null; this.at = 0; }
  reset() { this.undoStack = []; this.redoStack = []; this.pending = null; }
  // Une édition continue (glisser un curseur, déplacer la poignée) ne crée qu'une entrée.
  begin(snapshot) { if (this.pending === null) this.pending = snapshot; }
  // Vrai si l'édition a changé quelque chose (et a donc créé une entrée).
  end(current) {
    if (this.pending === null) return false;
    const changed = this.pending !== current;
    if (changed) {
      this.undoStack.push(this.pending);
      if (this.undoStack.length > this.limit) this.undoStack.shift();
      this.redoStack = [];
    }
    this.pending = null;
    return changed;
  }
  // Geste déjà fait (ateliers) : `previous` est l'état d'avant. Les retouches rapprochées d'un même réglage n'en font qu'un.
  record(previous, group = null, now = Date.now()) {
    const same = group !== null && group === this.group && now - this.at < 1200;
    this.group = group; this.at = now;
    if (same) return;
    this.undoStack.push(previous);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
  }
  undo(current) {
    this.group = null;
    if (!this.undoStack.length) return null;
    this.redoStack.push(current);
    return this.undoStack.pop();
  }
  redo(current) {
    this.group = null;
    if (!this.redoStack.length) return null;
    this.undoStack.push(current);
    return this.redoStack.pop();
  }
  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }
}
