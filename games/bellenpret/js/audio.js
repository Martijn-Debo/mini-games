// Alle geluiden worden met Web Audio gemaakt (behalve de dierengeluiden: korte mp3'tjes).
// De AudioContext start pas na de eerste klik/tik (autoplay-regels van browsers).

const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
const ANIMAL_FILES = {
  cow: 'cow1', pig: 'pig1', cat: 'cat2', dog: 'dog1', frog: 'frog1',
  monkey: 'monkey1', lion: 'lion1', chicken: 'chicken3', elephant: 'elephant1',
};

let ac = null, master, sfx, musicBus, noiseBuf;
const animalBufs = {};
let volume = 0.8, musicOn = true;
let musicTimer = 0, musicWorld = null, nextNoteT = 0, step = 0, melodyIdx = 4;

const midi = n => 440 * 2 ** ((n - 69) / 12);

export const Sound = {
  get ready() { return !!ac && ac.state === 'running'; },

  unlock() {
    if (!ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = new AC({ latencyHint: 'interactive' });
      master = ac.createGain();
      const comp = ac.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4;
      master.connect(comp).connect(ac.destination);
      sfx = ac.createGain(); sfx.connect(master);
      musicBus = ac.createGain(); musicBus.gain.value = musicOn ? 0.55 : 0; musicBus.connect(master);
      this.setVolume(volume);
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      for (const [k, f] of Object.entries(ANIMAL_FILES)) {
        fetch(`geluiden/${f}.mp3`).then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b))
          .then(buf => { animalBufs[k] = buf; }).catch(() => {});
      }
      if (musicWorld) this.music(musicWorld);
    }
    if (ac.state === 'suspended') ac.resume();
  },

  suspend(on) { if (ac) on ? ac.suspend() : ac.resume(); },

  setVolume(v) {
    volume = v;
    if (master) master.gain.setTargetAtTime(v * v, ac.currentTime, 0.05);
  },

  setMusic(on) {
    musicOn = on;
    if (musicBus) musicBus.gain.setTargetAtTime(on ? 0.55 : 0, ac.currentTime, 0.3);
  },

  // ---------- effecten ----------
  pop(n = 0) {
    if (!ac) return;
    const t = ac.currentTime;
    const f = midi(72 + PENTA[n % PENTA.length]) * (0.98 + Math.random() * 0.04);
    tone({ t, type: 'sine', f0: f * 1.7, f1: f * 0.6, dur: 0.13, gain: 0.32, glide: 0.09 });
    tone({ t, type: 'sine', f0: f * 2, f1: f * 2, dur: 0.18, gain: 0.08, attack: 0.01 });
    noise({ t, dur: 0.05, gain: 0.16, freq: Math.min(8000, f * 5), q: 1.2 });
  },

  mini() {
    if (!ac) return;
    const t = ac.currentTime;
    const f = midi(88 + PENTA[(Math.random() * 6) | 0]);
    tone({ t, type: 'sine', f0: f, f1: f * 0.7, dur: 0.08, gain: 0.14, glide: 0.06 });
  },

  boing(k = 0) {
    if (!ac) return;
    const t = ac.currentTime;
    const f = 150 * (1 + k * 0.3);
    const o = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter();
    o.type = 'triangle'; lp.type = 'lowpass'; lp.frequency.value = 1800;
    o.frequency.setValueAtTime(f, t);
    o.frequency.linearRampToValueAtTime(f * 1.9, t + 0.07);
    o.frequency.exponentialRampToValueAtTime(f * 0.8, t + 0.4);
    const lfo = ac.createOscillator(), lg = ac.createGain();
    lfo.frequency.value = 14; lg.gain.value = f * 0.08;
    lfo.connect(lg).connect(o.frequency);
    env(g.gain, t, 0.01, 0.42, 0.34);
    o.connect(lp).connect(g).connect(sfx);
    o.start(t); lfo.start(t); o.stop(t + 0.45); lfo.stop(t + 0.45);
  },

  bigPop() {
    if (!ac) return;
    const t = ac.currentTime;
    tone({ t, type: 'sine', f0: 320, f1: 70, dur: 0.3, gain: 0.45, glide: 0.25 });
    noise({ t, dur: 0.18, gain: 0.25, freq: 1200, q: 0.7 });
    arp(t + 0.05, [72, 76, 79, 84], 0.06, 'triangle', 0.1);
  },

  sparkle() {
    if (!ac) return;
    const t = ac.currentTime;
    arp(t, [79, 83, 86, 88, 91, 95, 98], 0.045, 'triangle', 0.1);
    arp(t + 0.02, [91, 95, 98, 100], 0.07, 'sine', 0.05);
  },

  golden() {
    if (!ac) return;
    const t = ac.currentTime;
    [88, 84, 91, 96, 100].forEach((n, i) => bell(t + i * 0.08, midi(n), 0.12, 1.2));
    noise({ t, dur: 0.6, gain: 0.05, freq: 7000, q: 0.5, attack: 0.15 });
  },

  split() {
    if (!ac) return;
    const t = ac.currentTime;
    tone({ t, type: 'sine', f0: 420, f1: 820, dur: 0.1, gain: 0.22, glide: 0.08 });
    tone({ t: t + 0.09, type: 'sine', f0: 560, f1: 1100, dur: 0.1, gain: 0.2, glide: 0.08 });
    tone({ t: t + 0.18, type: 'sine', f0: 700, f1: 1400, dur: 0.12, gain: 0.18, glide: 0.08 });
  },

  touch(slot = 0) {
    if (!ac) return;
    const t = ac.currentTime;
    bell(t, midi(slot ? 79 : 76), 0.12, 0.8);
  },

  coop() {
    if (!ac) return;
    const t = ac.currentTime;
    [60, 64, 67, 72, 76].forEach(n => tone({ t, type: 'triangle', f0: midi(n), f1: midi(n), dur: 1.6, gain: 0.07, attack: 0.02 }));
    arp(t + 0.05, [72, 76, 79, 84, 88, 91, 96], 0.07, 'sine', 0.12);
    noise({ t, dur: 0.8, gain: 0.08, freq: 3000, q: 0.4, attack: 0.1 });
    tone({ t, type: 'sine', f0: 260, f1: 60, dur: 0.35, gain: 0.4, glide: 0.3 });
  },

  join() {
    if (!ac) return;
    const t = ac.currentTime;
    bell(t, midi(76), 0.1, 0.9);
    bell(t + 0.12, midi(83), 0.1, 1.2);
  },

  animal(name) {
    if (!ac) return;
    const buf = animalBufs[name];
    if (!buf) { this.sparkle(); return; }
    const t = ac.currentTime + 0.08;
    const src = ac.createBufferSource(), g = ac.createGain();
    src.buffer = buf;
    g.gain.setValueAtTime(0.75, t);
    g.gain.setValueAtTime(0.75, t + 1.8);
    g.gain.linearRampToValueAtTime(0, t + 2.3);
    src.connect(g).connect(sfx);
    src.start(t); src.stop(t + 2.4);
    tone({ t: ac.currentTime, type: 'sine', f0: 500, f1: 1200, dur: 0.12, gain: 0.12, glide: 0.1 });
  },

  fanfare() {
    if (!ac) return;
    const t = ac.currentTime + 0.05;
    const mel = [[67, 0, 0.14], [72, 0.15, 0.14], [76, 0.3, 0.14], [79, 0.45, 0.36], [76, 0.85, 0.14], [79, 1.0, 0.9]];
    for (const [n, dt, d] of mel) {
      tone({ t: t + dt, type: 'square', f0: midi(n), f1: midi(n), dur: d, gain: 0.05, attack: 0.01, lp: 2400 });
      tone({ t: t + dt, type: 'triangle', f0: midi(n), f1: midi(n), dur: d + 0.1, gain: 0.12, attack: 0.01 });
    }
    [48, 55, 60, 64].forEach(n => tone({ t: t + 1.0, type: 'triangle', f0: midi(n), f1: midi(n), dur: 1.2, gain: 0.07, attack: 0.03 }));
    arp(t + 1.0, [84, 88, 91, 96, 100, 103], 0.06, 'sine', 0.07);
    noise({ t: t + 1.0, dur: 1.0, gain: 0.06, freq: 6000, q: 0.4, attack: 0.05 });
  },

  // ---------- muziek ----------
  // Rustig, vrolijk loopje per wereld: een zacht marimba-achtig melodietje en een bas.
  music(world) {
    musicWorld = world;
    if (!ac) return;
    if (!musicTimer) {
      nextNoteT = ac.currentTime + 0.2;
      musicTimer = setInterval(scheduleMusic, 100);
    }
  },
};

function scheduleMusic() {
  if (!ac || !musicWorld || ac.state !== 'running') return;
  const { root, scale, bpm } = musicWorld;
  const eighth = 60 / bpm / 2;
  while (nextNoteT < ac.currentTime + 0.35) {
    const t = nextNoteT;
    const inBar = step % 8;
    if (inBar === 0) {
      const chordRoot = [0, 5, 3, 4][Math.floor(step / 8) % 4];
      const bass = root - 12 + scale[chordRoot % scale.length];
      pluck(t, midi(bass), 0.09, 1.2, 'sine');
    }
    if (inBar === 4) pluck(t, midi(root - 12 + scale[0] + 12), 0.03, 0.5, 'sine');
    // melodie: rustige random-walk over de toonladder, met veel rust
    if (Math.random() < (inBar % 2 === 0 ? 0.6 : 0.22)) {
      melodyIdx = Math.max(0, Math.min(scale.length * 2 - 1, melodyIdx + [-2, -1, -1, 1, 1, 2][(Math.random() * 6) | 0]));
      const n = root + scale[melodyIdx % scale.length] + 12 * Math.floor(melodyIdx / scale.length);
      pluck(t, midi(n), 0.045, 0.6, 'triangle');
    }
    nextNoteT += eighth;
    step++;
  }
}

// ---------- bouwstenen ----------
function env(param, t, attack, dur, peak) {
  param.setValueAtTime(0.0001, t);
  param.exponentialRampToValueAtTime(peak, t + attack);
  param.exponentialRampToValueAtTime(0.0001, t + dur);
}

function tone({ t, type, f0, f1, dur, gain, attack = 0.004, glide = dur, lp = 0 }) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + glide);
  env(g.gain, t, attack, dur, gain);
  let node = o;
  if (lp) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; o.connect(f); node = f; }
  node.connect(g).connect(sfx);
  o.start(t); o.stop(t + dur + 0.05);
}

function noise({ t, dur, gain, freq, q, attack = 0.002 }) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  env(g.gain, t, attack, dur, gain);
  s.connect(f).connect(g).connect(sfx);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}

function arp(t, notes, gap, type, gain) {
  notes.forEach((n, i) => tone({ t: t + i * gap, type, f0: midi(n), f1: midi(n), dur: 0.28, gain, attack: 0.005 }));
}

// Belletje via FM: draaggolf + modulator met teruglopende diepte
function bell(t, f, gain, dur) {
  const c = ac.createOscillator(), m = ac.createOscillator(), mg = ac.createGain(), g = ac.createGain();
  c.frequency.value = f; m.frequency.value = f * 3.5;
  mg.gain.setValueAtTime(f * 2, t); mg.gain.exponentialRampToValueAtTime(1, t + dur);
  m.connect(mg).connect(c.frequency);
  env(g.gain, t, 0.003, dur, gain);
  c.connect(g).connect(sfx);
  c.start(t); m.start(t); c.stop(t + dur + 0.05); m.stop(t + dur + 0.05);
}

function pluck(t, f, gain, dur, type) {
  const o = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter();
  o.type = type; o.frequency.value = f;
  lp.type = 'lowpass'; lp.frequency.setValueAtTime(f * 6, t); lp.frequency.exponentialRampToValueAtTime(f * 1.5, t + dur);
  env(g.gain, t, 0.006, dur, gain);
  o.connect(lp).connect(g).connect(musicBus);
  o.start(t); o.stop(t + dur + 0.05);
}
