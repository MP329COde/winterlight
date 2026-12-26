// Fiche d'analyse d'une photo : ce que le rendu doit montrer, écrite avant de construire et relue à
// chaque vérification. Module pur.
const line = value => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 240);
const number = value => (Number.isFinite(Number(value)) ? Number(value) : null);

export function normalizeBrief(args = {}) {
  const elements = (Array.isArray(args.elements) ? args.elements : []).map(item => ({
    name: line(item?.name), zone: line(item?.zone), size: line(item?.size), orientation: line(item?.orientation), material: line(item?.material), source: line(item?.source)
  })).filter(item => item.name).slice(0, 80);
  if (elements.length < 8) throw new Error(`Analyse trop courte (${elements.length} élément(s)) : relis la photo zone par zone (fond, gauche, droite, premier plan, plafond, sol, dehors) et liste chaque élément avec sa place, sa taille, son orientation ou son inclinaison et sa matière.`);
  const camera = args.camera ?? {}, room = args.room ?? {};
  return {
    camera: { view_angle: number(camera.view_angle), camera_height: number(camera.camera_height), fov: number(camera.fov), note: line(camera.note) },
    room: { width: number(room.width), depth: number(room.depth), height: number(room.height), ...(['flat', 'gable'].includes(room.roof) ? { roof: room.roof } : {}), note: line(room.note) },
    light: line(args.light), elements
  };
}

export function briefText(brief) {
  const { camera, room } = brief;
  return ['# Rendu attendu', '',
    `Caméra : angle ${camera.view_angle ?? '?'}° (positif : regarde vers la droite), hauteur ${camera.camera_height ?? '?'} m, champ ${camera.fov ?? '?'}°. ${camera.note}`,
    `Pièce : ${room.width ?? '?'} × ${room.depth ?? '?'} × ${room.height ?? '?'} m. ${room.note}`,
    `Lumière : ${brief.light}`, '', '## Éléments',
    ...brief.elements.map((item, i) => `${i + 1}. **${item.name}** : ${[item.zone, item.size, item.orientation, item.material, item.source && `source : ${item.source}`].filter(Boolean).join(' ; ')}`)].join('\n');
}
