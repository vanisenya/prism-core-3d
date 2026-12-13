import { TAU, sin, cos, exp, min, max, clamp, random } from './math';
import type { Game, Event } from './game';

export const RATE = 48000;
const modes = [
  [561, 0.153, 1, 1.64, 2.33, 2.82, 3.96, 5.07, 6.41, 8.12],
  [1268, 0.39, 1, 1.61, 2.22, 2.81, 3.76, 4.55, 5.41, 6.23],
  [194, 0.51, 1, 1.43, 2.67, 3.61, 5.02, 6.44, 8.5, 10.76],
  [304, 0.185, 1, 1.25, 1.81, 2.31, 3.42, 5.06, 5.63, 7.45],
  [524, 0.36, 1, 1.498, 2, 2.505, 3.01, 4.04, 5.53, 7.05],
];
// A fracture has multiple arrivals. Each fragment excites shorter,
// higher resonances as it scatters, plus a filtered granular noise burst.
function scatter(pcm: Float32Array, material: number, noise: () => number) {
  const [count, center, span, life, hiss, gain] = [
    [16, 1170, 0.15, 0.061, 0.39, 0.38],
    [27, 2480, 0.275, 0.109, 0.435, 0.38],
    [9, 745, 0.24, 0.164, 0.25, 0.27],
    [19, 608, 0.17, 0.068, 0.51, 0.34],
    [14, 1318, 0.21, 0.113, 0.25, 0.26],
  ][material];
  const weight = material === 2 ? 0.83 : material === 4 ? 0.66 : 0.42;
  for (let i = 0; i < pcm.length; i++) pcm[i] *= weight;
  for (let j = 0; j < count; j++) {
    const progress = (j + noise()) / count;
    const start = Math.floor((0.001 + progress * progress * span) * RATE);
    const duration = life * (0.33 + noise());
    const freq = center * (0.62 + noise() * 1.52);
    const level = (0.4 + noise() * 0.73) * (1 - 0.63 * progress);
    let previous = 0,
      low = 0;
    for (let i = 0; i < Math.floor(RATE * 0.022) && start + i < pcm.length; i++) {
      const x = noise() - 0.5;
      low += 0.42 * (x - low);
      const grain = material === 3 ? low * 2.6 : x - previous * 0.61;
      pcm[start + i] += grain * hiss * level * exp(-i * 0.0063);
      previous = x;
    }
    for (let k = 0; k < 3; k++) {
      const hz = freq * (k === 0 ? 1 : k === 1 ? 1.552 + noise() * 0.38 : 2.31 + noise() * 0.64);
      const d = exp(-(4 + k * 1.67) / (RATE * duration));
      const a = 2 * cos((TAU * hz) / RATE) * d,
        b = d * d;
      let u = 0,
        v = (sin((TAU * hz) / RATE) * gain * level) / (1 + k * 0.84);
      for (let t = start; t < min(pcm.length, start + RATE * duration); t++) {
        const x = a * v - b * u;
        u = v;
        v = x;
        pcm[t] += x;
      }
    }
  }
}

// A noise-excited bank of second order resonators. Higher partials decay
// faster. The impact envelope and spectrum change on fracture.
export function impact(material: number, hard: boolean) {
  const [fund, decay, ...partials] = modes[material];
  const noise = random(54363 + material + (hard ? 221 : 0));
  const out = new Float32Array(Math.round(RATE * decay * 1.75));
  const excitation = Float32Array.from(
    { length: hard ? 112 : 191 },
    (_, i) => (noise() - 0.5) * exp(-i / 72),
  );
  partials.forEach((ratio, k) => {
    const hz = fund * ratio;
    const d = exp(-(3.7 + k * 0.81) / (RATE * decay));
    const a = 2 * cos((TAU * hz) / RATE) * d,
      b = d * d;
    let v = 0,
      u = 0;
    const scale = (hard ? 0.083 : 0.066) / (1 + k * (hard ? 0.37 : 0.83));
    const drive = sin((TAU * hz) / RATE);
    for (let i = 0; i < out.length; i++) {
      const x = a * v - b * u + (i < excitation.length ? excitation[i] * drive : 0);
      u = v;
      v = x;
      out[i] += x * scale;
    }
  });
  const string = new Float32Array(Math.floor(RATE / (fund * 0.52)));
  for (let i = 0; i < string.length; i++) string[i] = (noise() - 0.5) * 0.14;
  let peak = 0.001;
  const weight = [0.42, 0.23, 0.41, 0.62, 0.52][material];
  if (hard) scatter(out, material, noise);
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE,
      k = i % string.length;
    const ping = string[k];
    string[k] = 0.492 * (ping + string[(k + 1) % string.length]);
    const hit = sin(TAU * (t * 67 + 3.55 * (1 - exp(-t * 86)))) * exp(-t * 34);
    const grit = (noise() - 0.5) * exp(-t * (hard ? 124 : 211));
    out[i] =
      (out[i] + ping * exp(-t * 16) + hit * weight + grit * (hard ? 0.68 : 0.32)) *
      min(1, (out.length - i) / 250);
    peak = max(peak, Math.abs(out[i]));
  }
  for (let i = 0; i < out.length; i++) out[i] /= peak;
  return out;
}
function saw(p: number, step: number) {
  let x = 2 * p - 1;
  if (p < step) x -= ((2 - p / step) * p) / step - 1;
  else if (p > 1 - step) {
    const t = (p - 1) / step;
    x -= (t + 2) * t + 1;
  }
  return x;
}
export function synth(name: string) {
  const noise = random(72813);
  const duration = name === 'hat' ? 0.094 : name === 'kick' ? 0.34 : 0.58;
  const out = new Float32Array(Math.ceil(duration * RATE));
  let ic1 = 0,
    ic2 = 0,
    last = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE,
      a = TAU * t;
    let x = 0;
    if (name === 'bass') {
      const wave = saw((t * 55) % 1, 55 / RATE) * 0.6 + 0.44 * saw((t * 110.4) % 1, 110.4 / RATE);
      const g = Math.tan((Math.PI * (218 + 1620 * exp(-t * 19))) / RATE);
      const v = (ic1 + g * (wave - ic2)) / (1 + g * (g + 0.93));
      const w = ic2 + g * v;
      ic1 = 2 * v - ic1;
      ic2 = 2 * w - ic2;
      x = (0.67 * w + 0.43 * sin(a * 55)) * exp(-t * 5.6);
    } else if (name === 'arp') {
      x =
        sin(a * 440 + 1.37 * sin(a * 880.9) * exp(-t * 12)) * 0.48 * exp(-t * 9) +
        0.27 * sin(a * 661) * exp(-t * 16);
    } else if (name === 'kick') {
      x = 0.82 * sin(TAU * (49 * t + 2.22 * (1 - exp(-t * 47)))) * exp(-t * 13);
    } else if (name === 'hat') {
      const sample = noise() - 0.5;
      x = (sample - last) * exp(-t * 52);
      last = sample;
    } else if (name === 'laser') {
      x = (sin(TAU * (115 * t + 52 * (1 - exp(-t * 31)))) + 0.1 * (noise() - 0.5)) * exp(-t * 21);
    } else {
      x =
        sin(a * 71 + 2.72 * sin(a * 84) * exp(-t * 9)) * exp(-t * 9) * 0.76 +
        (noise() - 0.5) * exp(-t * 12) * 0.49;
    }
    out[i] = x * min(1, i / 74) * min(1, (out.length - i) / 510);
  }
  return out;
}
// Render a compact stereo impulse response from four coupled delays with a
// normalized Hadamard feedback matrix, then use the browser's convolution DSP.
export function room() {
  const delays = [1493, 1789, 2081, 2383].map(n => new Float32Array(n));
  const response = [new Float32Array(RATE * 0.72), new Float32Array(RATE * 0.72)];
  const state = [0, 0, 0, 0],
    v = [0, 0, 0, 0];
  const rand = random(71);
  for (let i = 0; i < response[0].length; i++) {
    for (let j = 0; j < 4; j++) {
      const d = delays[j];
      state[j] += (d[i % d.length] - state[j]) * 0.59;
    }
    const [a, b, c, d] = state;
    v[0] = a + b + c + d;
    v[1] = a - b + c - d;
    v[2] = a + b - c - d;
    v[3] = a - b - c + d;
    for (let j = 0; j < 4; j++) {
      const line = delays[j];
      line[i % line.length] = v[j] * 0.361 + (i < 176 ? (rand() - 0.5) * 0.31 : 0);
    }
    const fade = min(1, (response[0].length - i) / 750);
    response[0][i] = (a + c) * fade;
    response[1][i] = (b - d) * fade;
  }
  return response;
}
// Warm up the first hit and the downbeat before the less common sounds.
// An early gesture can request any of these directly, without waiting for
// the other 15 clips to finish synthesizing.
const keys = [
  'hit0',
  'kick',
  'bass',
  'arp',
  'hit1',
  'tap2',
  'hit2',
  'tap3',
  'hit3',
  'hit4',
  'hat',
  'rumble',
  'tap0',
  'tap1',
  'tap4',
  'laser',
];
function generate(name: string) {
  if (name.startsWith('hit') || name.startsWith('tap'))
    return impact(Number(name[3]), name.startsWith('hit'));
  return synth(name);
}
type Clip = Float32Array;
export type Bank = Record<string, Clip>;
export function makeBank() {
  const bank: Bank = {};
  for (const n of keys) bank[n] = generate(n);
  return { bank, ir: room() };
}
export class Synth {
  ctx?: AudioContext;
  master?: GainNode;
  output?: GainNode;
  music?: BiquadFilterNode;
  effects?: BiquadFilterNode;
  reverb?: GainNode;
  clips: Record<string, AudioBuffer> = {};
  voices: AudioBufferSourceNode[] = [];
  userMuted = false;
  hostMuted = false;
  adPlaying = false;
  tabHidden = false;
  paused = false;
  beat = 0;
  next = 0;
  energy = 0;
  samples: Bank = {};
  impulse?: Clip[];
  preparing = false;
  random = random(16901);
  failed = false;
  pending?: { event: Event; game: Game };
  prepare() {
    if (this.preparing) return;
    this.preparing = true;
    let i = 0;
    const next = () => {
      if (i === keys.length) return;
      const name = keys[i++];
      if (!this.clips[name]) this.samples[name] ??= generate(name);
      setTimeout(next, 6);
    };
    if (!this.ctx) this.impulse ??= room();
    next();
  }
  private buffer(name: string) {
    if (this.clips[name]) return this.clips[name];
    const pcm = this.samples[name] ?? generate(name);
    const b = (this.clips[name] = this.ctx!.createBuffer(1, pcm.length, RATE));
    b.getChannelData(0).set(pcm);
    delete this.samples[name];
    return b;
  }
  get silent() {
    return this.userMuted || this.hostMuted || this.adPlaying || this.tabHidden || this.paused;
  }
  unlock() {
    // Touch profiles can withhold activation until pointer-up. Queuing
    // only the latest contact prevents a long drag releasing a burst
    // of stacked sounds when the browser finally enables audio.
    if (this.failed || this.silent || navigator.userActivation?.hasBeenActive === false) return;
    try {
      if (!this.ctx) {
        const C =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!C) return;
        try {
          this.ctx = new C({ sampleRate: RATE, latencyHint: 'interactive' });
        } catch {
          this.ctx = new C();
        }
        const c = this.ctx;
        const ir = this.impulse ?? room();
        this.impulse = undefined;
        const bus = (this.master = c.createGain());
        const effects = (this.effects = c.createBiquadFilter());
        effects.type = 'highshelf';
        effects.frequency.value = 3250;
        effects.gain.value = -2.6;
        effects.connect(bus);
        const filter = (this.music = c.createBiquadFilter());
        filter.type = 'lowpass';
        filter.frequency.value = 1230;
        filter.Q.value = 0.62;
        filter.connect(bus);
        const verb = c.createConvolver(),
          buf = c.createBuffer(2, ir[0].length, RATE);
        for (let j = 0; j < 2; j++) buf.getChannelData(j).set(ir[j]);
        verb.normalize = false;
        verb.buffer = buf;
        const send = (this.reverb = c.createGain());
        send.gain.value = 0.18;
        send.connect(verb);
        verb.connect(bus);
        const limiter = c.createWaveShaper();
        limiter.curve = Float32Array.from(
          { length: 2049 },
          (_, i) => 0.89 * Math.tanh((i / 1024 - 1) * 1.52),
        );
        const out = (this.output = c.createGain());
        out.gain.value = this.silent ? 0 : 0.84;
        bus.connect(limiter).connect(out).connect(c.destination);
        this.next = c.currentTime + 0.032;
      }
      if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
      if (this.pending) {
        const { event, game } = this.pending;
        this.pending = undefined;
        this.event(event, game);
      }
    } catch {
      this.failed = true;
    }
  }
  gate() {
    if (this.silent) this.pending = undefined;
    const c = this.ctx;
    if (!c || !this.output) return;
    const t = c.currentTime;
    this.output.gain.cancelScheduledValues(t);
    this.output.gain.setTargetAtTime(this.silent ? 0 : 0.84, t, 0.006);
    if (this.silent) {
      for (const s of this.voices) s.stop(t + 0.032);
    } else {
      this.next = t + 0.04;
      if (c.state !== 'running') void c.resume().catch(() => {});
    }
  }
  private play(name: string, amp: number, rate = 1, delay = 0, music = false, pan = 0, wet = false) {
    const c = this.ctx;
    if (!c || !this.master || this.silent) return;
    const s = c.createBufferSource(),
      gain = c.createGain();
    s.buffer = this.buffer(name);
    s.playbackRate.value = rate;
    gain.gain.value = amp;
    s.connect(gain);
    let src: AudioNode = gain;
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      gain.connect(p);
      src = p;
    }
    src.connect(music ? this.music! : this.effects!);
    if (wet) src.connect(this.reverb!);
    if (this.voices.length >= 24) this.voices.shift()!.stop();
    this.voices.push(s);
    s.onended = () => {
      const i = this.voices.indexOf(s);
      if (i >= 0) this.voices.splice(i, 1);
      s.disconnect();
      gain.disconnect();
      src.disconnect();
    };
    s.start(c.currentTime + delay);
  }
  event(e: Event, g: Game) {
    if (this.silent) return;
    if (!this.ctx) {
      if (e.type === 'break' || e.type === 'impact') this.pending = { event: e, game: g };
      return;
    }
    const pan = sin(e.angle) * 0.58;
    if (e.type === 'break' || e.type === 'impact') {
      // The high shelf follows the hardness of the contact. Keep sustained
      // glass cascades under control even at maximum mass.
      this.effects?.gain.setTargetAtTime(
        -5.2 + clamp(e.force * 0.95, 0.6, 4.4),
        this.ctx.currentTime,
        0.014,
      );
      const density = clamp(1 - (this.voices.length - 6) * 0.02, 0.68, 1);
      const loud = clamp(0.21 + e.force * 0.039, 0.21, 0.37) * density;
      const rate = (0.86 + this.random() * 0.29) / (1 + g.levels[1] * 0.024);
      this.play((e.type === 'break' ? 'hit' : 'tap') + e.index, loud, rate, 0, false, pan, true);
      if (e.type === 'break') {
        if (this.random() < 0.56)
          this.play(
            'tap' + e.index,
            loud * 0.21,
            rate * (1.22 + this.random() * 0.59),
            0.054 + this.random() * 0.053,
            false,
            -pan,
            true,
          );
        if (e.index === 4) this.play('rumble', 0.27, 0.79);
      }
    } else if (e.type === 'laser') this.play('laser', 0.12, 1.06, 0, false, pan);
    else if (e.type === 'collapse') this.play('rumble', 0.29, 0.88);
    else {
      [1, 1.25, 1.5, 2].forEach((v, i) =>
        this.play('arp', 0.142, v * (e.type === 'upgrade' ? 1 : 0.75), i * 0.072, false, 0, true),
      );
    }
  }
  update(g: Game) {
    const c = this.ctx;
    if (!c || this.silent || !g.started || !this.music || c.state !== 'running') return;
    const t = c.currentTime;
    const target = clamp(0.08 + g.combo * 0.042 + Math.abs(g.omega) * 0.09 + (g.frenzy ? 0.23 : 0));
    if (this.next < t - 0.03) this.next = t + 0.01;
    while (this.next < t + 0.12) {
      this.energy += (target - this.energy) * 0.28;
      const off = max(0, this.next - t),
        k = this.beat % 16;
      const shift = [0, -4, -2, -5][Math.floor(this.beat / 32) % 4] + [0, 3, -2, 5, 2][g.zone % 5];
      const ratio = (semi: number) => 2 ** ((semi + shift) / 12);
      this.music.frequency.setTargetAtTime(540 + this.energy * 6200, t + off, 0.046);
      if (k % 4 === 0) this.play('kick', 0.211, 1, off, true);
      if ([0, 3, 6, 8, 11, 14].includes(k)) this.play('bass', 0.194, ratio(k === 14 ? 7 : 0), off, true);
      if (k % 4 === 2 || (this.energy > 0.62 && k % 2 === 1))
        this.play('hat', 0.04 + 0.034 * this.energy, 0.91 + this.random() * 0.18, off, true);
      if (k % 2 === 0 || this.energy > 0.72) {
        const pattern = [0, 7, 12, 15, 7, 3, 12, 10, 0, 7, 15, 19, 10, 7, 3, 12];
        this.play(
          'arp',
          0.048 + this.energy * 0.042,
          ratio(pattern[k] + (this.energy > 0.56 ? 0 : -12)),
          off,
          true,
          k % 4 ? 0.25 : -0.25,
          true,
        );
      }
      this.beat++;
      this.next += 15 / (106 + this.energy * 22);
    }
  }
}
