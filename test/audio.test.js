import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AudioEngine } from '../src/audio.js';

class Node {
  constructor() {
    this.gain = { value: 0, setTargetAtTime(value) { this.value = value; } };
    this.frequency = { value: 0 };
  }
  connect() {}
  disconnect() { this.disconnected = true; }
  start() { this.started = true; }
  stop() { this.stopped = true; }
}
class Context {
  constructor() { this.state = 'suspended'; this.sampleRate = 1000; this.currentTime = 0; this.destination = {}; }
  createGain() { return new Node(); }
  createBiquadFilter() { return new Node(); }
  createBufferSource() { return new Node(); }
  createBuffer(_, length) { return { getChannelData: () => new Float32Array(length) }; }
  async resume() { this.state = 'running'; }
  async suspend() { this.state = 'suspended'; }
  async close() { this.state = 'closed'; }
}

test('audio explicite, catégories indépendantes et suspension hors visibilité', async () => {
  const previousWindow = globalThis.window, previousDocument = globalThis.document;
  const document = new EventTarget(); document.hidden = false;
  globalThis.window = { AudioContext: Context }; globalThis.document = document;
  try {
    const audio = new AudioEngine();
    assert.equal(audio.context.state, 'suspended');
    assert.equal(audio.channels.size, 0);
    audio.setVolumes({ master: .3, fire: .2, wind: .7, forest: .4 });
    await audio.setChannel('fire', true);
    await audio.setChannel('wind', true);
    await audio.setChannel('forest', true);
    assert.equal(audio.master.gain.value, .3);
    assert.equal(audio.channels.get('fire').gain.gain.value, .2);
    assert.equal(audio.channels.get('wind').gain.gain.value, .7);
    assert.equal(audio.channels.get('forest').gain.gain.value, .4);
    document.hidden = true; document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(audio.context.state, 'suspended');
    document.hidden = false; document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(audio.context.state, 'running');
    const source = audio.channels.get('fire').source;
    await audio.setChannel('fire', false);
    assert.equal(source.stopped, true);
    assert.equal(audio.channels.size, 2);
    await audio.setChannel('wind', false);
    assert.equal(audio.context.state, 'running');
    const forest = audio.channels.get('forest').source;
    await audio.setChannel('forest', false);
    assert.equal(forest.stopped, true);
    assert.equal(audio.context.state, 'suspended');
    audio.dispose();
    assert.equal(audio.context.state, 'closed');
  } finally { globalThis.window = previousWindow; globalThis.document = previousDocument; }
});
