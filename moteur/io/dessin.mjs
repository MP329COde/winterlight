// Dessin minimal sur image RGB (3 octets par pixel), sans dépendance.
// Une image est { data: Uint8Array, width, height }.

const borner = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);

// Dégradé vertical du haut vers le bas.
export function creerImage(width, height, haut = [0, 0, 0], bas = haut) {
  const data = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    const t = height > 1 ? y / (height - 1) : 0;
    const couleur = [0, 1, 2].map((c) => Math.round(haut[c] + (bas[c] - haut[c]) * t));
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3;
      data[i] = couleur[0];
      data[i + 1] = couleur[1];
      data[i + 2] = couleur[2];
    }
  }
  return { data, width, height };
}

// Copie de l'image, chaque canal multiplié par clarte.
export function copier(image, { clarte = 1 } = {}) {
  const data = new Uint8Array(image.data.length);
  for (let i = 0; i < data.length; i++) {
    data[i] = borner(Math.round(image.data[i] * clarte));
  }
  return { data, width: image.width, height: image.height };
}

// Mélange une couleur dans un pixel avec une couverture entre 0 et 1.
function melanger(image, x, y, couleur, couverture) {
  const a = borner(couverture * 255) / 255;
  if (a <= 0) return;
  const i = (y * image.width + x) * 3;
  for (let c = 0; c < 3; c++) {
    image.data[i + c] = Math.round(image.data[i + c] * (1 - a) + couleur[c] * a);
  }
}

// Découpe un segment au rectangle [xmin,xmax]x[ymin,ymax] (Liang-Barsky).
// Renvoie les nouveaux points, ou null si le segment est entièrement dehors.
function decouper(x0, y0, x1, y1, xmin, ymin, xmax, ymax) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const p = [-dx, dx, -dy, dy];
  const q = [x0 - xmin, xmax - x0, y0 - ymin, ymax - y0];
  let t0 = 0;
  let t1 = 1;
  for (let k = 0; k < 4; k++) {
    if (p[k] === 0) {
      if (q[k] < 0) return null;
    } else {
      const r = q[k] / p[k];
      if (p[k] < 0) {
        if (r > t1) return null;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return null;
        if (r < t1) t1 = r;
      }
    }
  }
  return [x0 + t0 * dx, y0 + t0 * dy, x0 + t1 * dx, y0 + t1 * dy];
}

// Segment anticrénelé. Ne parcourt que les pixels proches de la ligne,
// en suivant l'axe dominant.
export function trait(image, [x0, y0], [x1, y1], couleur, { epaisseur = 1.5, opacite = 1 } = {}) {
  if (![x0, y0, x1, y1, epaisseur].every(Number.isFinite)) return image;
  const { width, height } = image;
  const r = epaisseur / 2;
  const marge = r + 2;
  const coupe = decouper(x0, y0, x1, y1, -marge, -marge, width + marge, height + marge);
  if (!coupe) return image;
  const [ax, ay, bx, by] = coupe;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;

  // Couverture : distance du centre du pixel au segment.
  const pixel = (x, y) => {
    const px = x + 0.5;
    const py = y + 0.5;
    const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len2));
    const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    const couverture = Math.min(1, Math.max(0, 0.5 + r - d)) * opacite;
    if (couverture > 0) melanger(image, x, y, couleur, couverture);
  };

  if (dx * dx >= dy * dy) {
    const pente = dx === 0 ? 0 : dy / dx;
    const demi = (r + 1) * Math.sqrt(1 + pente * pente);
    const xa = Math.max(0, Math.floor(Math.min(ax, bx) - r - 1));
    const xb = Math.min(width - 1, Math.ceil(Math.max(ax, bx) + r + 1));
    for (let x = xa; x <= xb; x++) {
      const yc = ay + (x + 0.5 - ax) * pente;
      const ya = Math.max(0, Math.floor(yc - demi));
      const yb = Math.min(height - 1, Math.ceil(yc + demi));
      for (let y = ya; y <= yb; y++) pixel(x, y);
    }
  } else {
    const pente = dx / dy;
    const demi = (r + 1) * Math.sqrt(1 + pente * pente);
    const ya = Math.max(0, Math.floor(Math.min(ay, by) - r - 1));
    const yb = Math.min(height - 1, Math.ceil(Math.max(ay, by) + r + 1));
    for (let y = ya; y <= yb; y++) {
      const xc = ax + (y + 0.5 - ay) * pente;
      const xa = Math.max(0, Math.floor(xc - demi));
      const xb = Math.min(width - 1, Math.ceil(xc + demi));
      for (let x = xa; x <= xb; x++) pixel(x, y);
    }
  }
  return image;
}

// Polygone plein, règle pair-impair, par lignes de balayage (concaves acceptés).
export function polygone(image, points, couleur, { opacite = 1 } = {}) {
  const pts = points.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (pts.length < 3) return image;
  const { width, height } = image;
  for (let y = 0; y < height; y++) {
    const yc = y + 0.5;
    const xs = [];
    for (let k = 0; k < pts.length; k++) {
      const [xi, yi] = pts[k];
      const [xj, yj] = pts[(k + 1) % pts.length];
      if ((yi <= yc && yc < yj) || (yj <= yc && yc < yi)) {
        xs.push(xi + ((yc - yi) * (xj - xi)) / (yj - yi));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      // Centres de pixels x + 0.5 compris entre xs[k] et xs[k+1].
      const xa = Math.max(0, Math.ceil(xs[k] - 0.5));
      const xb = Math.min(width - 1, Math.floor(xs[k + 1] - 0.5));
      for (let x = xa; x <= xb; x++) melanger(image, x, y, couleur, opacite);
    }
  }
  return image;
}

// Disque plein anticrénelé.
export function disque(image, [x, y], rayon, couleur, { opacite = 1 } = {}) {
  if (![x, y, rayon].every(Number.isFinite) || rayon <= 0) return image;
  const { width, height } = image;
  const ya = Math.max(0, Math.floor(y - rayon - 1));
  const yb = Math.min(height - 1, Math.ceil(y + rayon + 1));
  const xa = Math.max(0, Math.floor(x - rayon - 1));
  const xb = Math.min(width - 1, Math.ceil(x + rayon + 1));
  for (let py = ya; py <= yb; py++) {
    for (let px = xa; px <= xb; px++) {
      const d = Math.hypot(px + 0.5 - x, py + 0.5 - y);
      const couverture = Math.min(1, Math.max(0, 0.5 + rayon - d)) * opacite;
      if (couverture > 0) melanger(image, px, py, couleur, couverture);
    }
  }
  return image;
}

// Deux images de même hauteur, l'une à côté de l'autre.
export function coteACote(a, b) {
  if (a.height !== b.height) {
    throw new Error(`coteACote : hauteurs différentes (${a.height} et ${b.height})`);
  }
  const width = a.width + b.width;
  const data = new Uint8Array(width * a.height * 3);
  const ligneA = a.width * 3;
  const ligneB = b.width * 3;
  for (let y = 0; y < a.height; y++) {
    const base = y * width * 3;
    data.set(a.data.subarray(y * ligneA, (y + 1) * ligneA), base);
    data.set(b.data.subarray(y * ligneB, (y + 1) * ligneB), base + ligneA);
  }
  return { data, width, height: a.height };
}
