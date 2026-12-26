// Conteneur MP4 minimal pour une piste H.264 (échantillons « avc », préfixés par leur longueur, tels que
// les produit WebCodecs). « moov » précède « mdat » : la lecture commence sans chercher la fin du fichier.

const ascii = text => Uint8Array.from(text, c => c.charCodeAt(0));
const u16 = (...values) => { const out = new Uint8Array(values.length * 2), view = new DataView(out.buffer); values.forEach((v, i) => view.setUint16(i * 2, v)); return out; };
const u32 = (...values) => { const out = new Uint8Array(values.length * 4), view = new DataView(out.buffer); values.forEach((v, i) => view.setUint32(i * 4, v >>> 0)); return out; };

export function concat(parts) {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { out.set(part, offset); offset += part.length; }
  return out;
}
const box = (type, ...parts) => { const body = concat(parts); return concat([u32(body.length + 8), ascii(type), body]); };
const full = (type, version, flags, ...parts) => box(type, u32((version << 24) | flags), ...parts);
const matrix = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

/**
 * @param samples [{ data: Uint8Array, key: boolean, order: rang d'affichage }] dans l'ordre de décodage
 * @param description enregistrement avcC (decoderConfig.description)
 */
export function muxMp4({ width, height, fps, description, samples }) {
  if (!samples?.length || !description?.length) throw new Error('Vidéo vide.');
  const delta = 1000, timescale = Math.round(fps * delta), count = samples.length, duration = count * delta;
  const offsets = samples.map((sample, i) => ((sample.order ?? i) - i) * delta);
  const reordered = offsets.some(value => value !== 0);
  const keys = samples.flatMap((sample, i) => sample.key ? [i + 1] : []);
  const ftyp = box('ftyp', ascii('isom'), u32(0x200), ascii('isomiso2avc1mp41'));
  const avc1 = box('avc1', new Uint8Array(6), u16(1), new Uint8Array(16), u16(width, height), u32(0x480000, 0x480000, 0),
    u16(1), new Uint8Array(32), u16(24, 0xffff), box('avcC', description), box('colr', ascii('nclx'), u16(1, 1, 1), new Uint8Array(1)));
  const moov = chunkOffset => box('moov',
    full('mvhd', 0, 0, u32(0, 0, timescale, duration, 0x10000), u16(0x100, 0), u32(0, 0), matrix, u32(0, 0, 0, 0, 0, 0), u32(2)),
    box('trak',
      full('tkhd', 0, 3, u32(0, 0, 1, 0, duration, 0, 0), u16(0, 0, 0, 0), matrix, u32(width * 0x10000, height * 0x10000)),
      box('mdia',
        full('mdhd', 0, 0, u32(0, 0, timescale, duration), u16(0x55c4, 0)),
        full('hdlr', 0, 0, u32(0), ascii('vide'), u32(0, 0, 0), ascii('Winterlight\0')),
        box('minf',
          full('vmhd', 0, 1, u16(0, 0, 0, 0)),
          box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          box('stbl',
            full('stsd', 0, 0, u32(1), avc1),
            full('stts', 0, 0, u32(1, count, delta)),
            full('stss', 0, 0, u32(keys.length, ...keys)),
            ...(reordered ? [full('ctts', 1, 0, u32(count, ...offsets.flatMap(offset => [1, offset])))] : []),
            full('stsc', 0, 0, u32(1, 1, count, 1)),
            full('stsz', 0, 0, u32(0, count, ...samples.map(sample => sample.data.length))),
            full('stco', 0, 0, u32(1, chunkOffset)))))));
  const header = moov(0);
  const data = concat(samples.map(sample => sample.data));
  return concat([ftyp, moov(ftyp.length + header.length + 8), u32(data.length + 8), ascii('mdat'), data]);
}
