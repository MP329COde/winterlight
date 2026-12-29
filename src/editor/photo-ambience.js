// « Ambiance d'après une photo » : l'exposition, la température de couleur et la saturation suivent la photo,
// et une lumière est posée là où elle en montre. Les éléments déjà placés ne bougent pas ; « Annuler » revient.
import { ELEMENT_TYPES } from '../scene-data.js';

const W = 64, H = 36;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round = v => Math.round(v * 100) / 100;

// pixels : RGBA d'une réduction W×H. Rend les réglages et les foyers de lumière (u, v de 0 à 1).
export function analyse(pixels, width = W, height = H) {
  const count = width * height, level = new Float32Array(count);
  let sum = 0, red = 0, green = 0, blue = 0, chroma = 0;
  for (let i = 0; i < count; i++) {
    const [r, g, b] = [pixels[i * 4] / 255, pixels[i * 4 + 1] / 255, pixels[i * 4 + 2] / 255];
    level[i] = .2126 * r + .7152 * g + .0722 * b;
    sum += level[i]; red += r; green += g; blue += b; chroma += Math.max(r, g, b) - Math.min(r, g, b);
  }
  const mean = sum / count;
  const settings = {
    exposure: round(clamp(.65 + mean * 1.5, .6, 1.8)),
    colorTemperature: round(clamp((red - blue) / Math.max(.01, red + green + blue) * 2.4, -.8, .8)),
    saturation: round(clamp(.75 + chroma / count * 1.2, .7, 1.3))
  };
  // Foyers : les points nettement plus clairs que l'ensemble, éloignés les uns des autres.
  const threshold = Math.max(.62, mean + .3), lights = [];
  const order = [...level.keys()].filter(i => level[i] >= threshold).sort((a, b) => level[b] - level[a]);
  for (const i of order) {
    const u = (i % width + .5) / width, v = (Math.floor(i / width) + .5) / height;
    if (lights.some(light => Math.hypot(light.u - u, (light.v - v) * height / width) < .14)) continue;
    const hex = k => pixels[i * 4 + k].toString(16).padStart(2, '0');
    lights.push({ u, v, color: `#${hex(0)}${hex(1)}${hex(2)}`, strength: round(level[i] - mean) });
    if (lights.length === 4) break;
  }
  return { settings, lights };
}

export async function ambienceFromPhoto(ed, file) {
  const bitmap = await createImageBitmap(file);
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(bitmap, 0, 0, W, H);
  bitmap.close();
  const { settings, lights } = analyse(context.getImageData(0, 0, W, H).data);
  const rect = ed.viewport.canvas.getBoundingClientRect(), ids = new Set(ed.doc.elements.map(item => item.id));
  const added = lights.map((light, i) => {
    let id = `lumiere-photo-${i + 1}`;
    for (let n = 2; ids.has(id); n++) id = `lumiere-photo-${i + 1}-${n}`;
    ids.add(id);
    const at = ed.viewport.pointAt({ clientX: rect.left + light.u * rect.width, clientY: rect.top + light.v * rect.height });
    return { id, type: 'light', name: `Lumière de la photo ${i + 1}`, position: at, rotation: [0, 0, 0], scale: [1, 1, 1],
      params: { ...ELEMENT_TYPES.light.defaults, color: light.color, intensity: round(3 + light.strength * 12), distance: 6 } };
  });
  if (!ed.mutate(doc => { doc.settings = { ...doc.settings, ...settings }; doc.elements.push(...added); }, 'settings')) return null;
  for (const element of added) ed.viewport.overlay.setElement(ed.doc.elements.find(item => item.id === element.id));
  ed.viewport.apply(ed.settingsFor(ed.doc), ed.doc);
  return added.length;
}
