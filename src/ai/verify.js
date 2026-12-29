// Contrôle après action et coût d'une scène (module pur, sans rendu).
const GROUNDED = new Set(['tree', 'conifer', 'gift', 'snowman', 'sled', 'logpile']);
const LIGHTS = new Set(['light', 'candle', 'lantern', 'stringlights', 'tree']);

// L'élément est-il devant la caméra et dans son champ (avec une marge) ?
export function inFrame(position, camera, aspect = 16 / 9) {
  if (!camera?.position || !camera?.target) return true;
  const sub = (a, b) => a.map((value, i) => value - b[i]), dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
  const unit = v => { const length = Math.hypot(...v) || 1; return v.map(value => value / length); };
  const forward = unit(sub(camera.target, camera.position)), right = unit([-forward[2], 0, forward[0]]);
  const up = [right[1] * forward[2] - right[2] * forward[1], right[2] * forward[0] - right[0] * forward[2], right[0] * forward[1] - right[1] * forward[0]];
  const to = sub(position, camera.position), depth = dot(to, forward);
  if (depth <= 0) return false;
  const half = Math.tan((camera.fov ?? 40) * Math.PI / 360) * depth * 1.15;
  return Math.abs(dot(to, up)) <= half + .5 && Math.abs(dot(to, right)) <= half * aspect + .5;
}

export function verifyElements(doc, ids) {
  const warnings = [];
  for (const element of doc.elements.filter(item => ids.includes(item.id))) {
    if (element.hidden) warnings.push(`${element.id} est masqué`);
    if (element.position[1] < -.3) warnings.push(`${element.id} est sous le sol`);
    if (GROUNDED.has(element.type) && element.position[1] > 2.5) warnings.push(`${element.id} flotte peut-être (y = ${element.position[1]})`);
    if (!inFrame(element.position, doc.camera)) warnings.push(`${element.id} est hors du cadre de la caméra`);
  }
  return warnings.length ? `À vérifier : ${warnings.join(' ; ')}.` : '';
}

export function sceneBudget(doc) {
  const shown = doc.elements.filter(element => !element.hidden);
  const lights = shown.filter(element => LIGHTS.has(element.type)).length;
  const shadows = shown.filter(element => element.type === 'light' && element.params.castShadow).length;
  const level = shown.length > 150 || lights > 24 || shadows > 3 ? 'lourd' : shown.length > 80 || lights > 12 || shadows > 1 ? 'moyen' : 'léger';
  const advice = [shadows > 1 && 'garder une seule lumière avec ombre', lights > 12 && 'réduire le nombre de sources', shown.length > 150 && 'retirer des éléments'].filter(Boolean);
  return `${shown.length} éléments, ${lights} sources de lumière, ${shadows} avec ombre : scène ${level}.${advice.length ? ` Conseil : ${advice.join(', ')}.` : ''}`;
}
