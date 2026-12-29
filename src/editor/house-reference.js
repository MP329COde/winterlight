// Photos de référence de l'atelier Maison : redressement d'une façade par ses quatre coins, couleurs relevées.
// Sans IA : la photo redressée sert de calque sous la façade à dessiner.

export const loadImage = src => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error('Image illisible.'));
  image.src = src;
});

// JPEG réduit à max pixels : pour l'affichage et l'envoi à l'IA.
export async function readPhoto(file, max = 1400) {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url), scale = Math.min(1, max / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return { name: file.name, url: canvas.toDataURL('image/jpeg', .88), canvas };
  } finally { URL.revokeObjectURL(url); }
}

// Carré unité → quadrilatère (bas gauche, bas droit, haut droit, haut gauche).
function homography([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (dx3 * dy2 - dx2 * dy3) / det, h = (dx1 * dy3 - dx3 * dy1) / det;
  return (u, v) => {
    const w = g * u + h * v + 1;
    return [((x1 - x0 + g * x1) * u + (x3 - x0 + h * x3) * v + x0) / w, ((y1 - y0 + g * y1) * u + (y3 - y0 + h * y3) * v + y0) / w];
  };
}

// Façade vue de face : quad en pixels de la photo ; ratio = largeur / hauteur du mur. Le calque déborde
// d'une marge (toit, côtés) : bounds donne son étendue en fractions du mur.
export function rectify(source, quad, ratio, width = 640) {
  const bounds = { u0: -.15, u1: 1.15, v0: 0, v1: 1.6 };
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = Math.round(width / ratio * (bounds.v1 - bounds.v0) / (bounds.u1 - bounds.u0));
  const context = canvas.getContext('2d'), out = context.createImageData(canvas.width, canvas.height);
  const pixels = source.getContext('2d').getImageData(0, 0, source.width, source.height);
  const at = homography(quad);
  for (let y = 0; y < canvas.height; y++) {
    const v = bounds.v1 - (y + .5) / canvas.height * (bounds.v1 - bounds.v0);
    for (let x = 0; x < canvas.width; x++) {
      const u = bounds.u0 + (x + .5) / canvas.width * (bounds.u1 - bounds.u0);
      const [sx, sy] = at(u, v), px = Math.round(sx), py = Math.round(sy);
      if (px < 0 || py < 0 || px >= source.width || py >= source.height) continue;
      const from = (py * source.width + px) * 4, to = (y * canvas.width + x) * 4;
      out.data.set(pixels.data.subarray(from, from + 4), to);
    }
  }
  context.putImageData(out, 0, 0);
  return { canvas, bounds };
}

// Couleur moyenne autour d'un point, au format #rrggbb.
export function colorAt(source, x, y, radius = 4) {
  const left = Math.max(0, Math.round(x) - radius), top = Math.max(0, Math.round(y) - radius);
  const size = radius * 2 + 1;
  const { data } = source.getContext('2d').getImageData(left, top, Math.min(size, source.width - left), Math.min(size, source.height - top));
  const sum = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 3; k++) sum[k] += data[i + k];
  return `#${sum.map(v => Math.round(v / (data.length / 4)).toString(16).padStart(2, '0')).join('')}`;
}
