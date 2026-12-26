// Décodage et encodage d'images via le binaire ffmpeg (jamais de shell).
import { spawn } from 'node:child_process';
import { access, rename, unlink } from 'node:fs/promises';
import { constants } from 'node:fs';

// Binaire ffmpeg : variable d'environnement, puis ffmpeg-static, puis 'ffmpeg' du PATH.
async function cheminFfmpeg() {
  if (process.env.MOTEUR_FFMPEG) return process.env.MOTEUR_FFMPEG;
  try {
    const mod = await import('ffmpeg-static');
    if (mod.default) return mod.default;
  } catch {
    // paquet absent : on passe au suivant
  }
  return 'ffmpeg';
}

// Lance ffmpeg avec des arguments et une entrée optionnelle, renvoie stdout et stderr.
function lancer(args, entree = null) {
  return new Promise(async (resolve, reject) => {
    const bin = await cheminFfmpeg();
    const p = spawn(bin, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const sortie = [];
    const erreurs = [];
    p.stdout.on('data', (c) => sortie.push(c));
    p.stderr.on('data', (c) => erreurs.push(c));
    p.stdin.on('error', () => {}); // EPIPE si ffmpeg quitte tôt : le code de sortie suffit
    p.on('error', (e) => {
      if (e.code === 'ENOENT') {
        reject(new Error(`ffmpeg introuvable (${bin}). Installez ffmpeg ou définissez MOTEUR_FFMPEG.`));
      } else {
        reject(e);
      }
    });
    p.on('close', (code) => {
      resolve({
        code,
        stdout: Buffer.concat(sortie),
        stderr: Buffer.concat(erreurs).toString('utf8'),
      });
    });
    if (entree) p.stdin.end(entree);
    else p.stdin.end();
  });
}

// Lit l'en-tête P6 : renvoie largeur, hauteur et offset des pixels.
function lireEntetePpm(buf) {
  let i = 0;
  const jeton = () => {
    while (i < buf.length) {
      const c = buf[i];
      if (c === 0x23) { // '#' : commentaire jusqu'à la fin de ligne
        while (i < buf.length && buf[i] !== 0x0a) i++;
      } else if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) {
        i++;
      } else break;
    }
    const debut = i;
    while (i < buf.length && !(buf[i] === 0x20 || buf[i] === 0x09 || buf[i] === 0x0a || buf[i] === 0x0d)) i++;
    return buf.toString('ascii', debut, i);
  };
  const magique = jeton();
  if (magique !== 'P6') throw new Error('Image illisible : en-tête PPM inattendu.');
  const width = parseInt(jeton(), 10);
  const height = parseInt(jeton(), 10);
  const max = parseInt(jeton(), 10);
  i++; // un seul caractère blanc avant les pixels
  if (!(width > 0 && height > 0) || max !== 255) {
    throw new Error('Image illisible : dimensions ou profondeur invalides.');
  }
  return { width, height, offset: i };
}

// Décode une image en RGB 8 bits. largeurMax réduit sans jamais agrandir.
export async function lireImage(chemin, { largeurMax } = {}) {
  try {
    await access(chemin, constants.R_OK);
  } catch {
    throw new Error(`Fichier image introuvable ou illisible : ${chemin}`);
  }
  const args = ['-v', 'error', '-i', chemin];
  if (largeurMax) {
    args.push('-vf', `scale='min(${Math.floor(largeurMax)},iw)':-2:flags=area`);
  }
  args.push('-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'ppm', '-pix_fmt', 'rgb24', 'pipe:1');
  const { code, stdout, stderr } = await lancer(args);
  if (code !== 0 || stdout.length === 0) {
    throw new Error('Image illisible : le fichier est abîmé ou son format n’est pas reconnu.', { cause: stderr.trim() });
  }
  const { width, height, offset } = lireEntetePpm(stdout);
  const taille = width * height * 3;
  if (stdout.length - offset < taille) {
    throw new Error(`Image illisible : données pixels incomplètes (${chemin}).`);
  }
  const data = new Uint8Array(stdout.buffer, stdout.byteOffset + offset, taille);
  return { data: new Uint8Array(data), width, height };
}

// Encode en JPEG (RGB ou RGBA), écriture atomique via fichier temporaire.
export async function ecrireJpeg(chemin, { data, width, height }, qualite = 90) {
  const pixels = width * height;
  let canaux;
  if (data.length === pixels * 4) canaux = 4;
  else if (data.length === pixels * 3) canaux = 3;
  else throw new Error('ecrireJpeg : taille des pixels incohérente avec width et height.');

  const entree = canaux === 4 ? 'rgba' : 'rgb24';
  // qualité 1..100 vers -q:v 31..2 (plus petit = meilleur)
  const q = Math.min(100, Math.max(1, Math.round(qualite)));
  const qv = Math.round(31 - ((q - 1) * 29) / 99);
  const tmp = `${chemin}.${process.pid}.tmp.jpg`;
  const args = [
    '-v', 'error', '-y',
    '-f', 'rawvideo', '-pix_fmt', entree, '-s', `${width}x${height}`, '-i', 'pipe:0',
    '-frames:v', '1', '-c:v', 'mjpeg', '-q:v', String(qv),
    tmp,
  ];
  const brut = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  const { code, stderr } = await lancer(args, brut);
  if (code !== 0) {
    await unlink(tmp).catch(() => {});
    throw new Error(`Encodage JPEG échoué : ${chemin}${stderr ? ` (${stderr.trim()})` : ''}`);
  }
  await rename(tmp, chemin);
}

// Copie de travail sans perte. Tous les outils la lisent : mêmes pixels, même taille et même sens que le moteur, quels que soient le format et l'orientation d'origine.
export async function ecrirePng(chemin, { data, width, height }) {
  const tmp = `${chemin}.${process.pid}.tmp.png`, { code, stderr } = await lancer(['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width}x${height}`, '-i', 'pipe:0', '-frames:v', '1', '-c:v', 'png', tmp], Buffer.from(data.buffer, data.byteOffset, data.byteLength));
  if (code !== 0) { await unlink(tmp).catch(() => {}); throw new Error(`Copie de travail impossible : ${chemin}${stderr ? ` (${stderr.trim()})` : ''}`); }
  await rename(tmp, chemin);
}

// JPEG en mémoire, réduit si besoin pour que son grand côté ne dépasse pas coteMax, ou agrandi jusqu'à coteMin : un petit morceau se lit mieux agrandi.
export async function encoderJpeg({ data, width, height }, { qualite = 88, coteMax = 0, coteMin = 0 } = {}) {
  const qv = Math.round(31 - (Math.min(100, Math.max(1, qualite)) - 1) * 29 / 99), grand = Math.max(width, height), k = coteMax && grand > coteMax ? coteMax / grand : grand < coteMin ? coteMin / grand : 1;
  const args = ['-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${width}x${height}`, '-i', 'pipe:0', ...(k !== 1 ? ['-vf', `scale=${Math.max(2, Math.round(width * k))}:${Math.max(2, Math.round(height * k))}:flags=${k < 1 ? 'area' : 'lanczos'}`] : []), '-frames:v', '1', '-c:v', 'mjpeg', '-q:v', String(qv), '-f', 'image2pipe', 'pipe:1'];
  const { code, stdout, stderr } = await lancer(args, Buffer.from(data.buffer, data.byteOffset, data.byteLength));
  if (code !== 0 || !stdout.length) throw new Error(`Encodage JPEG échoué${stderr ? ` (${stderr.trim()})` : ''}`);
  return stdout;
}

// Luminance 0..255 à partir de RGB ou RGBA.
export function gris(image) {
  const { data, width, height } = image;
  const pixels = width * height;
  const canaux = data.length === pixels * 4 ? 4 : 3;
  const out = new Float32Array(pixels);
  for (let p = 0, k = 0; p < pixels; p++, k += canaux) {
    out[p] = 0.299 * data[k] + 0.587 * data[k + 1] + 0.114 * data[k + 2];
  }
  return { data: out, width, height };
}
