// Décomposition d'une photo sans aucun modèle : taches de couleur qui désignent les vitres éclairées, les
// ampoules et la neige. Des indices, pas des certitudes : une lampe chaude ressemble à une petite vitre.
export function blobs(mask, width, height, minArea = 4) {
  const seen = new Uint8Array(mask.length), found = [];
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    const stack = [start];
    let area = 0, x0 = width, y0 = height, x1 = 0, y1 = 0;
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop(), x = i % width, y = (i - x) / width;
      area++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const j of [x > 0 && i - 1, x < width - 1 && i + 1, y > 0 && i - width, y < height - 1 && i + width]) if (j !== false && mask[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
    }
    if (area >= minArea) found.push({ area, box: [x0, y0, x1 + 1, y1 + 1] });
  }
  return found.sort((a, b) => b.area - a.area);
}

// rgb : 3 octets par pixel. Cadres en 0..1000.
export function decompose({ data, width, height }) {
  const size = width * height, warm = new Uint8Array(size), spark = new Uint8Array(size), snow = new Uint8Array(size);
  for (let i = 0; i < size; i++) {
    const r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2], light = (r + g + b) / 3;
    warm[i] = r > 150 && g > 90 && r - b > 55 && g - b > 20 ? 1 : 0;
    spark[i] = r > 235 && g > 195 && b < 215 && light > 205 ? 1 : 0;
    snow[i] = light > 135 && b >= r && b - r < 60 ? 1 : 0;
  }
  const to = ([x0, y0, x1, y1]) => [x0 / width, y0 / height, x1 / width, y1 / height].map(v => Math.round(v * 1000));
  const scale = size / 1e6;
  // Vitre : tache chaude assez grande et plutôt pleine.
  const windows = blobs(warm, width, height, 250 * scale).filter(({ area, box: [x0, y0, x1, y1] }) => area / ((x1 - x0) * (y1 - y0)) > .45 && (x1 - x0) > width * .008 && (y1 - y0) > height * .025).slice(0, 30).map(item => to(item.box));
  // Ampoule : petit point très clair et chaud.
  const lights = blobs(spark, width, height, 3 * scale).filter(item => item.area < 90 * scale).map(({ box: [x0, y0, x1, y1] }) => [Math.round((x0 + x1) / 2 / width * 1000), Math.round((y0 + y1) / 2 / height * 1000)]).slice(0, 300);
  const snowy = blobs(snow, width, height, 900 * scale).slice(0, 12).map(item => to(item.box));
  return { windows, lights, snow: snowy };
}
