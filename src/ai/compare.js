// Comparaison pure entre une photo de référence et un rendu.
// Module ES sans dépendance et sans DOM : même code dans le navigateur et sous Node.
//
// Les deux images sont ramenées sur une grille commune de 320x180 (plus proche voisin),
// puis comparées : luminosité globale, dominante chaude, écarts par cellule,
// concordance des contours, score 0..100 et carte de chaleur (rouge = plus clair,
// bleu = plus sombre).

const GRID_W = 320;
const GRID_H = 180;
const EDGE_THRESHOLD = 30; // gradient de luminance (échelle 0..255) considéré comme fort
const EPS = 1e-6;

function luminance(r, g, b) {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Échantillonne une image { data, width, height } sur la grille commune.
function sample(img) {
  const { data, width, height } = img;
  const n = GRID_W * GRID_H;
  const R = new Float64Array(n);
  const G = new Float64Array(n);
  const B = new Float64Array(n);
  for (let gy = 0; gy < GRID_H; gy++) {
    const sy = Math.min(height - 1, Math.floor(((gy + 0.5) * height) / GRID_H));
    for (let gx = 0; gx < GRID_W; gx++) {
      const sx = Math.min(width - 1, Math.floor(((gx + 0.5) * width) / GRID_W));
      const s = (sy * width + sx) * 4;
      const i = gy * GRID_W + gx;
      R[i] = data[s];
      G[i] = data[s + 1];
      B[i] = data[s + 2];
    }
  }
  const Y = new Float64Array(n);
  for (let i = 0; i < n; i++) Y[i] = luminance(R[i], G[i], B[i]);
  return { R, G, B, Y };
}

// Masque des contours forts : gradient central de la luminance dépassant le seuil.
function edgeMask(Y) {
  const m = new Uint8Array(GRID_W * GRID_H);
  for (let y = 0; y < GRID_H; y++) {
    const yu = Math.max(y - 1, 0);
    const yd = Math.min(y + 1, GRID_H - 1);
    for (let x = 0; x < GRID_W; x++) {
      const xl = Math.max(x - 1, 0);
      const xr = Math.min(x + 1, GRID_W - 1);
      const gx = Y[y * GRID_W + xr] - Y[y * GRID_W + xl];
      const gy = Y[yd * GRID_W + x] - Y[yu * GRID_W + x];
      m[y * GRID_W + x] = Math.hypot(gx, gy) > EDGE_THRESHOLD ? 1 : 0;
    }
  }
  return m;
}

export function compare(photo, render, { cols = 8, rows = 5 } = {}) {
  cols = Math.max(1, Math.floor(cols));
  rows = Math.max(1, Math.floor(rows));

  const P = sample(photo);
  const Q = sample(render);
  const n = GRID_W * GRID_H;
  const edgesP = edgeMask(P.Y);
  const edgesQ = edgeMask(Q.Y);

  // Globaux : luminosité et dominante chaude (R - B).
  let sumYp = 0;
  let sumYq = 0;
  let sumRBp = 0;
  let sumRBq = 0;
  for (let i = 0; i < n; i++) {
    sumYp += P.Y[i];
    sumYq += Q.Y[i];
    sumRBp += P.R[i] - P.B[i];
    sumRBq += Q.R[i] - Q.B[i];
  }
  const meanYp = sumYp / n;
  const meanYq = sumYq / n;
  const light = (meanYq + EPS) / (meanYp + EPS);
  const warmth = sumRBq / n - sumRBp / n;

  // Cellules.
  const cells = [];
  let colorSum = 0;
  let edgesSum = 0;
  for (let row = 0; row < rows; row++) {
    const y0 = Math.floor((row * GRID_H) / rows);
    const y1 = Math.floor(((row + 1) * GRID_H) / rows);
    for (let col = 0; col < cols; col++) {
      const x0 = Math.floor((col * GRID_W) / cols);
      const x1 = Math.floor(((col + 1) * GRID_W) / cols);
      let count = 0;
      let yp = 0;
      let yq = 0;
      let rp = 0;
      let gp = 0;
      let bp = 0;
      let rq = 0;
      let gq = 0;
      let bq = 0;
      let inter = 0;
      let union = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = y * GRID_W + x;
          count++;
          yp += P.Y[i];
          yq += Q.Y[i];
          rp += P.R[i];
          gp += P.G[i];
          bp += P.B[i];
          rq += Q.R[i];
          gq += Q.G[i];
          bq += Q.B[i];
          const a = edgesP[i];
          const b = edgesQ[i];
          if (a && b) inter++;
          if (a || b) union++;
        }
      }
      const c = Math.max(count, 1);
      const dr = rq / c - rp / c;
      const dg = gq / c - gp / c;
      const db = bq / c - bp / c;
      const color = Math.hypot(dr, dg, db);
      const edges = union === 0 ? 1 : inter / union;
      colorSum += color;
      edgesSum += edges;
      cells.push({
        col,
        row,
        lum: yq / c - yp / c,
        color,
        edges,
      });
    }
  }
  const cellCount = cols * rows;
  const meanColor = colorSum / cellCount;
  const meanEdges = edgesSum / cellCount;
  const raw = 100 - meanColor * 0.5 - (1 - meanEdges) * 40;
  const score = Math.round(Math.min(100, Math.max(0, raw)));

  // Carte de chaleur : rouge si le rendu est plus clair, bleu s'il est plus sombre.
  const heatData = new Uint8ClampedArray(n * 4);
  for (let i = 0; i < n; i++) {
    const d = Q.Y[i] - P.Y[i];
    const o = i * 4;
    if (d > 0) {
      heatData[o] = 255;
      heatData[o + 1] = 0;
      heatData[o + 2] = 0;
    } else if (d < 0) {
      heatData[o] = 0;
      heatData[o + 1] = 0;
      heatData[o + 2] = 255;
    }
    heatData[o + 3] = Math.round(Math.min(255, Math.abs(d)));
  }

  return {
    score,
    light,
    warmth,
    cells,
    heat: { data: heatData, width: GRID_W, height: GRID_H },
  };
}
