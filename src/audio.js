export const CHANNELS = ['fire', 'wind', 'forest', 'clock', 'music'];

export class AudioEngine {
  constructor(onError = () => {}) {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) throw new Error('Audio non disponible sur cet appareil.');
    this.context = new Context();
    this.master = this.context.createGain();
    this.master.connect(this.context.destination);
    this.channels = new Map();
    this.starting = 0;
    this.volumes = { master: .5, fire: .5, wind: .5, forest: .5, clock: .4, music: .4 };
    // Enregistrements (src/recorded-sounds.js) : { canal: adresse }. Vide : sons synthétiques.
    this.recordings = {};
    this.onError = onError;
    this.onVisibility = () => {
      if (document.hidden) this.context.suspend().catch(onError);
      else if (this.channels.size) this.context.resume().catch(onError);
    };
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  setVolumes(volumes) {
    this.volumes = volumes;
    this.master.gain.setTargetAtTime(volumes.master, this.context.currentTime, .03);
    for (const [name, channel] of this.channels) {
      channel.gain.gain.setTargetAtTime(volumes[name] ?? .5, this.context.currentTime, .03);
    }
  }

  async setChannel(name, enabled) {
    if (!CHANNELS.includes(name)) throw new Error('Ambiance inconnue.');
    if (!enabled) {
      const channel = this.channels.get(name);
      if (channel) {
        channel.source.stop(); channel.source.disconnect(); channel.filter.disconnect(); channel.gain.disconnect();
        this.channels.delete(name);
      }
      if (!this.channels.size && !this.starting) await this.context.suspend();
      return;
    }
    if (this.channels.has(name)) return;
    this.starting++;
    try {
      await this.context.resume();
      if (document.hidden || this.context.state !== 'running') throw new Error('Le système a suspendu le son.');
      const url = this.recordings[name];
      if (!url && name === 'music') throw new Error('Aucune musique choisie.');
      const buffer = url ? await this.load(url) : this.synthesize(name);
      const source = this.context.createBufferSource();
      const filter = this.context.createBiquadFilter();
      const gain = this.context.createGain();
      source.buffer = buffer; source.loop = true;
      filter.type = 'lowpass';
      filter.frequency.value = url || name === 'clock' ? 16000 : name === 'fire' ? 3500 : name === 'wind' ? 650 : 2200;
      gain.gain.value = this.volumes[name] ?? .5;
      source.connect(filter); filter.connect(gain); gain.connect(this.master);
      try { source.start(); }
      catch (error) { source.disconnect(); filter.disconnect(); gain.disconnect(); throw error; }
      this.channels.set(name, { source, filter, gain });
    } catch (error) {
      if (!this.channels.size && this.starting === 1) await this.context.suspend();
      throw error;
    } finally { this.starting--; }
  }

  async load(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Enregistrement introuvable.');
    return this.context.decodeAudioData(await response.arrayBuffer());
  }

  synthesize(name) {
    const buffer = this.context.createBuffer(1, this.context.sampleRate*(name === 'clock' ? 2 : 6), this.context.sampleRate);
    const samples = buffer.getChannelData(0);
    let crackle = 0, chirp = 0, phase = 0;
    const chirpDecay = Math.exp(-8/this.context.sampleRate);
    for (let i=0; i<samples.length; i++) {
      const noise = Math.random()*2-1;
      if (name === 'fire') {
        if (Math.random() < 5/this.context.sampleRate) crackle = .3+Math.random()*.7;
        crackle *= .997;
        samples[i] = noise*(.035+crackle*.5);
      } else if (name === 'clock') {
        // Tic puis tac, une fois par seconde : deux impulsions brèves de hauteurs différentes.
        const t = i/this.context.sampleRate, since = t % 1;
        samples[i] = since < .03 ? Math.sin(since*Math.PI*2*(t < 1 ? 2100 : 1600))*Math.exp(-since*220)*.6 : 0;
      } else if (name === 'wind') {
        samples[i] = noise*.13*(.7+.3*Math.sin(i/this.context.sampleRate*.45));
      } else {
        if (Math.random() < .5/this.context.sampleRate) chirp = 1;
        chirp *= chirpDecay;
        phase += Math.PI*2*(900+500*chirp)/this.context.sampleRate;
        samples[i] = noise*.012 + Math.sin(phase)*chirp*.045;
      }
    }
    return buffer;
  }

  dispose() {
    document.removeEventListener('visibilitychange', this.onVisibility);
    for (const channel of this.channels.values()) {
      channel.source.stop(); channel.source.disconnect(); channel.filter.disconnect(); channel.gain.disconnect();
    }
    this.channels.clear();
    this.master.disconnect();
    this.context.close().catch(this.onError);
  }
}
