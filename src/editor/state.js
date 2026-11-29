// État du document édité : historique (annuler/rétablir) et suivi des modifications.
export class History {
  constructor(limit = 120) { this.limit = limit; this.undoStack = []; this.redoStack = []; this.pending = null; }
  reset() { this.undoStack = []; this.redoStack = []; this.pending = null; }
  // Une édition continue (glisser un curseur, déplacer la poignée) ne crée qu'une entrée.
  begin(snapshot) { if (this.pending === null) this.pending = snapshot; }
  end(current) {
    if (this.pending === null) return;
    if (this.pending !== current) {
      this.undoStack.push(this.pending);
      if (this.undoStack.length > this.limit) this.undoStack.shift();
      this.redoStack = [];
    }
    this.pending = null;
  }
  undo(current) {
    if (!this.undoStack.length) return null;
    this.redoStack.push(current);
    return this.undoStack.pop();
  }
  redo(current) {
    if (!this.redoStack.length) return null;
    this.undoStack.push(current);
    return this.redoStack.pop();
  }
  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }
}
