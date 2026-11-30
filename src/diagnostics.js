const levels = {
  startup: 'info',
  'scene-changed': 'info',
  'render-start-failed': 'error',
  'render-update-failed': 'error',
  'render-context-lost': 'error',
  'storage-failed': 'error',
  'wallpaper-failed': 'error',
  'audio-failed': 'error',
  'backup-invalid': 'warning',
  'autostart-failed': 'error',
  'screensaver-failed': 'error',
  'preview-released': 'info',
  'update-failed': 'warning'
};
const limit = 100;
const key = 'winterlight.diagnostics.v1';

export class Diagnostics {
  constructor(storage) {
    this.storage = storage;
    try {
      const saved = JSON.parse(storage.getItem(key));
      this.events = Array.isArray(saved) ? saved.filter(event =>
        event && typeof event === 'object' &&
        typeof event.time === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(event.time) &&
        Object.hasOwn(levels, event.code) && event.level === levels[event.code]
      ).slice(-limit).map(({ time, code, level }) => ({ time, code, level })) : [];
    } catch { this.events = []; }
  }

  record(code) {
    if (!Object.hasOwn(levels, code)) return;
    this.events.push({ time: new Date().toISOString(), code, level: levels[code] });
    if (this.events.length > limit) this.events.shift();
    try { this.storage.setItem(key, JSON.stringify(this.events)); } catch {}
  }

  clear() {
    this.events = [];
    try { this.storage.removeItem(key); return true; } catch { return false; }
  }

  export() {
    return JSON.stringify({ format: 'winterlight-diagnostics', version: 1, events: this.events }, null, 2);
  }
}
