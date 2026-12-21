// Moteur audio : fichier musical de l'utilisateur ou musiques générées (libres de droits).
const PRESETS = {
  voyage: { label: 'Voyage (chill)', bpm: 84, wave: 'triangle', arp: true, chords: [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 65]] },
  epique: { label: 'Épique', bpm: 100, wave: 'sawtooth', arp: false, chords: [[45, 52, 57, 60], [41, 48, 53, 57], [48, 55, 60, 64], [43, 50, 55, 59]] },
  aventure: { label: 'Aventure (joyeux)', bpm: 116, wave: 'square', arp: true, chords: [[60, 64, 67, 72], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]] },
};
export const PRESET_LIST = Object.entries(PRESETS).map(([id, p]) => ({ id, label: p.label }));
const mtof = m => 440 * 2 ** ((m - 69) / 12);

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.mode = 'voyage'; // id de preset, 'file' ou 'none'
    this.volume = 0.7;
    this.timer = null;
  }

  init() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.dest = this.ctx.createMediaStreamDestination();
    this.master.connect(this.ctx.destination);
    this.master.connect(this.dest);
    this.el = new Audio();
    this.el.loop = true;
    this.el.crossOrigin = 'anonymous';
    this.ctx.createMediaElementSource(this.el).connect(this.master);
    this.synth = this.ctx.createGain();
    this.synth.connect(this.master);
  }

  get stream() { this.init(); return this.dest.stream; }

  setFile(file) {
    this.init();
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = URL.createObjectURL(file);
    this.el.src = this.url;
    this.mode = 'file';
  }

  setMode(mode) { this.mode = mode; }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  async start(offset = 0) {
    this.stop();
    if (this.mode === 'none') return;
    this.init();
    await this.ctx.resume();
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.setValueAtTime(this.volume, this.ctx.currentTime);
    if (this.mode === 'file') {
      if (this.el.duration) this.el.currentTime = offset % this.el.duration;
      this.el.play().catch(() => {});
    } else if (PRESETS[this.mode]) {
      this.playSynth(PRESETS[this.mode]);
    }
  }

  stop() {
    if (!this.ctx) return;
    this.el.pause();
    clearInterval(this.timer);
    this.timer = null;
  }

  fadeOut(sec) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value, t);
    this.master.gain.linearRampToValueAtTime(0.0001, t + sec);
  }

  playSynth(p) {
    const ctx = this.ctx;
    const beat = 60 / p.bpm;
    let next = ctx.currentTime + 0.05;
    let bar = 0;
    const schedule = () => {
      while (next < ctx.currentTime + 1.5) {
        const chord = p.chords[bar % p.chords.length];
        this.pad(chord, next, beat * 4, p.wave);
        if (p.arp) {
          for (let i = 0; i < 8; i++) this.pluck(mtof(chord[i % 4] + 12), next + i * beat / 2, beat * 0.45);
        }
        this.pluck(mtof(chord[0] - 12), next, beat * 1.8, 'sine', 0.25);
        next += beat * 4;
        bar++;
      }
    };
    schedule();
    this.timer = setInterval(schedule, 400);
  }

  pad(chord, t, dur, wave) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1400;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.09, t + dur * 0.25);
    g.gain.linearRampToValueAtTime(0.0001, t + dur * 1.05);
    f.connect(g); g.connect(this.synth);
    chord.forEach((m, i) => {
      const o = ctx.createOscillator();
      o.type = wave;
      o.frequency.value = mtof(m);
      o.detune.value = (i - 1.5) * 6;
      o.connect(f);
      o.start(t); o.stop(t + dur * 1.1);
    });
  }

  pluck(freq, t, dur, wave = 'triangle', vol = 0.12) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = wave;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.synth);
    o.start(t); o.stop(t + dur + 0.05);
  }
}
