// Mesures d’une image pour régler la lumière d’après une photo (sans DOM).

const clamp = (value, min, max) => Math.max(min, Math.min(max, Math.round(value * 100) / 100));

// Luminosité moyenne (0 à 1) et chaleur (rouge contre bleu, -1 à 1) de pixels RGBA.
export function imageStats(data) {
  let red = 0, green = 0, blue = 0;
  const count = data.length / 4 || 1;
  for (let i = 0; i < data.length; i += 4) { red += data[i]; green += data[i + 1]; blue += data[i + 2]; }
  return { light: (.2126 * red + .7152 * green + .0722 * blue) / count / 255, warmth: (red - blue) / (red + blue || 1) };
}

// Un pas vers la photo : on relance pour affiner.
export function autoLight(photo, render, { exposure = 1, roomLightTint = 0 } = {}) {
  const ratio = (photo.light + .02) / (render.light + .02);
  return { exposure: clamp(exposure * ratio ** .6, .3, 2.5), roomLightTint: clamp(roomLightTint + (photo.warmth - render.warmth) * 1.2, -1, 1) };
}
