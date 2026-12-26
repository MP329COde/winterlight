// Licences des modèles 3D en ligne, classées selon ce que Winterlight peut en faire. Module pur.
// Le projet est publié en PolyForm Noncommercial (avec autorisations commerciales possibles) et la
// bibliothèque partagée en CC BY ou CC0 : seuls le domaine public et les licences à simple attribution
// s'y intègrent. NC, ND et partage à l'identique imposent des conditions que le projet ne peut pas
// transmettre ; une licence absente ou inconnue n'autorise rien.

export const LICENSE_USAGES = {
  libre: { label: 'Libre (domaine public)', ok: true },
  attribution: { label: 'Auteur à citer', ok: true },
  restricted: { label: 'Licence incompatible', ok: false },
  unknown: { label: 'Licence non précisée', ok: false }
};

// Ordre important : les conditions bloquantes d'abord (« CC BY-NC » contient « CC BY »).
export function licenseUsage(text) {
  const value = ` ${String(text ?? '').toLowerCase().replace(/[^a-z0-9.]+/g, ' ')} `;
  if (/ (nc|nd|sa) | non ?commercial| no ?derivatives| share ?alike| (a|l)?gpl[ 0-9.]| editorial| all rights reserved| royalty free /.test(value)) return 'restricted';
  if (/ cc ?0[ 0-9.]| public domain| domaine public| unlicense | pdm /.test(value)) return 'libre';
  if (/ cc ?by | creative commons attribution| attribution | mit | apache | bsd | isc | zlib /.test(value)) return 'attribution';
  return 'unknown';
}

export const usableLicense = text => LICENSE_USAGES[licenseUsage(text)].ok;
