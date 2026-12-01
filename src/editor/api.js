// Appels au serveur de l'éditeur (tools/editor-server.mjs).
const headers = { 'X-Winterlight-Editor': '1' };

async function call(method, path, body, extra = {}) {
  const response = await fetch(path, {
    method, headers: { ...headers, ...(body !== undefined && !(body instanceof Blob) ? { 'Content-Type': 'application/json' } : {}), ...extra },
    body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || `Erreur ${response.status}`);
    error.status = response.status; error.details = data.details;
    throw error;
  }
  return data;
}

export const api = {
  listScenes: () => call('GET', '/__editor/scenes'),
  readScene: id => call('GET', `/__editor/scenes/${id}?optional=1`),
  saveScene: data => call('PUT', `/__editor/scenes/${data.id}`, data),
  createScene: data => call('POST', `/__editor/scenes/${data.id}`, data),
  deleteScene: id => call('DELETE', `/__editor/scenes/${id}`),
  libraryAuth: () => call('GET', '/__editor/library/auth'),
  libraryRules: () => call('GET', '/__editor/library/rules'),
  propose: (id, body) => call('POST', `/__editor/library/propose/${encodeURIComponent(id)}`, body),
  listModels: () => call('GET', '/__editor/models'),
  uploadModel: file => call('POST', `/__editor/models?name=${encodeURIComponent(file.name)}`, file, { 'Content-Type': 'application/octet-stream' }),
  catalog: () => call('GET', '/__editor/catalog'),
  listTrees: () => call('GET', '/__editor/trees'),
  saveTree: data => call('PUT', `/__editor/trees/${data.id}`, data),
  createTree: data => call('POST', `/__editor/trees/${data.id}`, data),
  deleteTree: id => call('DELETE', `/__editor/trees/${id}`),
  listComponents: () => call('GET', '/__editor/components'),
  saveComponent: (family, data) => call('PUT', `/__editor/components/${family}/${data.id}`, data),
  createComponent: (family, data) => call('POST', `/__editor/components/${family}/${data.id}`, data),
  deleteComponent: (family, id) => call('DELETE', `/__editor/components/${family}/${id}`),
  // Précalcul : la réponse arrive au fil de l'eau ; onText reçoit chaque morceau de journal.
  // signal (AbortController) : annule ; le serveur arrête alors bake.mjs (Chromium, ffmpeg, images).
  async bake(id, onText, { signal } = {}) {
    const response = await fetch(`/__editor/bake/${id}`, { method: 'POST', headers, signal });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || `Erreur ${response.status}`);
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let log = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const text = decoder.decode(value, { stream: true });
      log += text; onText(text, log);
    }
    return log;
  },
  // État des boucles du catalogue (à jour / périmée / absente).
  bakeStatus: () => call('GET', '/__editor/bake-status'),
  // File de précalcul planifiée (tools/bake-queue.mjs) ; queueEvents : flux SSE de l'état complet.
  queue: () => call('GET', '/__editor/queue'),
  queueAdd: variant => call('POST', '/__editor/queue', { variant }),
  queueCancel: id => call('POST', `/__editor/queue/${encodeURIComponent(id)}/cancel`),
  queueRunNow: () => call('POST', '/__editor/queue/run-now'),
  queueSettings: patch => call('PUT', '/__editor/queue/settings', patch),
  queueEvents: onState => {
    const source = new EventSource('/__editor/queue/events');
    source.onmessage = event => { try { onState(JSON.parse(event.data)); } catch { /* message illisible ignoré */ } };
    return () => source.close();
  }
};
