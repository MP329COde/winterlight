import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ffmpeg from 'ffmpeg-static';
import { concat, muxMp4 } from '../src/studio/mp4-mux.js';

// Flux Annex B (ffmpeg) → échantillons « avc » et avcC, comme les livre WebCodecs.
function toAvc(stream) {
  const starts = [];
  for (let i = 0; i + 2 < stream.length; i++) if (!stream[i] && !stream[i + 1] && stream[i + 2] === 1) { starts.push(i + 3); i += 2; }
  const nals = starts.map((start, n) => {
    let end = n + 1 < starts.length ? starts[n + 1] - 3 : stream.length;
    while (end > start && !stream[end - 1]) end--;
    return stream.subarray(start, end);
  });
  const sps = nals.find(nal => (nal[0] & 31) === 7), pps = nals.find(nal => (nal[0] & 31) === 8);
  const sized = (bytes, width) => { const out = new Uint8Array(width + bytes.length); for (let i = 0; i < width; i++) out[i] = bytes.length >>> (8 * (width - 1 - i)); out.set(bytes, width); return out; };
  const description = concat([Uint8Array.of(1, sps[1], sps[2], sps[3], 0xff, 0xe1), sized(sps, 2), Uint8Array.of(1), sized(pps, 2)]);
  const samples = nals.filter(nal => [1, 5].includes(nal[0] & 31)).map(nal => ({ data: sized(nal, 4), key: (nal[0] & 31) === 5 }));
  return { description, samples };
}

test('MP4 produit : lu en entier par ffmpeg, à la bonne cadence', { skip: !ffmpeg || !existsSync(ffmpeg) }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'wl-mux-'));
  try {
    const source = join(dir, 'in.h264'), out = join(dir, 'out.mp4');
    execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=128x72:rate=24', '-frames:v', '12',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-bf', '0', '-x264-params', 'slices=1', source]);
    const video = muxMp4({ width: 128, height: 72, fps: 24, ...toAvc(new Uint8Array(readFileSync(source))) });
    assert.equal(String.fromCharCode(...video.subarray(4, 8)), 'ftyp');
    writeFileSync(out, video);
    const lines = execFileSync(ffmpeg, ['-v', 'error', '-xerror', '-i', out, '-f', 'framecrc', '-']).toString()
      .split('\n').filter(line => line && !line.startsWith('#'));
    assert.equal(lines.length, 12);
    const original = execFileSync(ffmpeg, ['-v', 'error', '-i', source, '-f', 'framecrc', '-']).toString()
      .split('\n').filter(line => line && !line.startsWith('#'));
    assert.deepEqual(lines.map(line => line.split(',').at(-1)), original.map(line => line.split(',').at(-1)));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('MP4 sans image refusé', () => {
  assert.throws(() => muxMp4({ width: 2, height: 2, fps: 24, samples: [], description: Uint8Array.of(1) }), /vide/);
});
