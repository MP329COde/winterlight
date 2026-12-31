// Écran d'attente tant que la vue ne peut pas encore dessiner (compilation des matières).
import './busy.css';
import { holdLoading, mountLoading } from './loading.js';

export function mountBusy(host, engine) {
  mountLoading(host, () => !engine()?.warming);
  let since = 0, done = null, pending = false;
  const timer = setInterval(async () => {
    const warming = !!engine()?.warming;
    since = warming ? since || performance.now() : 0;
    // Une compilation brève (retouche d'un objet) ne masque pas la vue.
    if (since && performance.now() - since > 300 && !done && !pending) { pending = true; done = await holdLoading(); pending = false; }
    else if (!warming && done) { done(); done = null; }
  }, 100);
  return () => { clearInterval(timer); done?.(); };
}
