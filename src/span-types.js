// Réglages utiles selon le style des ponts, clôtures et portails : l'inspecteur masque le reste.
// Clôture tracée à la main : ses points remplacent la forme et les dimensions.
const drawn = p => (p.points?.length ?? 0) > 1;
const ONLY = {
  bridge: { arches: p => p.style === 'stone', stoneColor: p => ['stone', 'iron', 'logs'].includes(p.style), roofColor: p => p.style === 'covered',
    paint: p => ['covered', 'iron', 'japanese'].includes(p.style) || !(p.railing === 'none' || p.style === 'stone' && ['auto', 'parapet'].includes(p.railing)),
    railing: p => p.style !== 'covered' },
  wirefence: { layout: p => !drawn(p), length: p => !drawn(p), opening: p => !drawn(p),
    depth: p => !drawn(p) && (p.layout === 'corner' || p.layout === 'enclosure'), curve: p => !drawn(p) && p.layout === 'curve',
    strands: p => ['strands', 'barbed', 'electric'].includes(p.style), sag: p => ['strands', 'barbed', 'electric', 'cord'].includes(p.style),
    wireColor: p => !['electric'].includes(p.style) },
  gate: { pillarColor: p => p.pillar !== 'none' }
};
export const spanParamActs = (type, params, key) => ONLY[type]?.[key]?.(params) ?? true;
