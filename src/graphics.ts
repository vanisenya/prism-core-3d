import { min, max, clamp, camera } from './math';
import type { Mat, V } from './math';
import type { Mesh } from './geo_bake';

export type Frame = {
  eye: V;
  vp: Float32Array;
  drill: V;
  accent: V;
  flare: V;
  time: number;
  flash: number;
};
export type Stats = {
  calls: number;
  triangles: number;
  lines: number;
  fps: number;
  boot: number;
  bake: number;
  gpu: number;
  width: number;
  height: number;
  scale: number;
  tier: number;
  samples: number;
  hdr: boolean;
};
export class Governor {
  scale = 1;
  slow = 0;
  fast = 0;
  count = 0;
  ema = 0;
  ceiling = 1;
  update(ms: number, seconds: number) {
    if (ms <= 0 || ms >= 150) return;
    this.ema = this.ema ? this.ema * 0.9 + ms * 0.1 : ms;
    this.fast = this.ema < 11.5 ? this.fast + seconds : 0;
    if (++this.count % 30) return;
    this.slow = this.ema > 15.2 ? this.slow + 1 : 0;
    if (this.slow >= 2) {
      this.scale = max(0.5, this.scale - 0.08);
      this.slow = 0;
      this.fast = 0;
    } else if (this.fast >= 3) {
      this.scale = min(this.ceiling, this.scale + 0.05);
      this.fast = 0;
    }
  }
}

export function classify(device: string) {
  const mobile =
    /iPhone|iPod|iPad|Mobile|Android/i.test(navigator.userAgent) ||
    matchMedia('(pointer:coarse)').matches ||
    min(innerWidth, innerHeight) < 560 ||
    (navigator.maxTouchPoints > 0 && /Macintosh/i.test(navigator.userAgent));
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory || 8;
  const tier =
    memory <= 4 || /SwiftShader|llvmpipe|UHD Graphics 6|Intel.*N100/i.test(device)
      ? 0
      : mobile
        ? 1
        : /Apple|NVIDIA|Radeon RX|AMD Radeon Pro/i.test(device)
          ? 3
          : 2;
  return { tier, mobile, apple: /Apple|Metal/i.test(device) };
}

// Both APIs consume the same 64-byte instance records. The first three
// rows form an affine transform, followed by tint, material and animation.
export class Instances {
  floats!: Float32Array;
  words!: Uint32Array;
  bytes!: Uint8Array;
  count = 0;
  elements = 0;
  capacity = 0;
  additive = false;
  constructor(public shadow = true) {}
  grow(cap: number) {
    const data = new ArrayBuffer(cap * 64),
      b = new Uint8Array(data);
    if (this.bytes) b.set(this.bytes);
    this.bytes = b;
    this.floats = new Float32Array(data);
    this.words = new Uint32Array(data);
    this.capacity = cap;
  }
  add(m: Mat, rgb: number, mat = 2, glow = 0, style = 0, fx = 0) {
    if (this.count >= this.capacity) this.grow(max(4, this.capacity * 2));
    const i = this.count++ * 16;
    this.floats.set(m, i);
    this.words[i + 12] = 0xff000000 | ((rgb & 255) << 16) | (rgb & 65280) | (rgb >> 16);
    this.words[i + 13] = mat | (style << 16);
    this.floats[i + 14] = glow;
    this.floats[i + 15] = fx;
  }
  tally(wire: boolean, stats: Stats) {
    stats.calls++;
    if (wire) stats.lines += this.elements * this.count;
    else stats.triangles += (this.elements * this.count) / 3;
  }
}
export abstract class Graphics {
  abstract backend: string;
  abstract ready: Promise<void>;
  abstract submitted(): Promise<void>;
  abstract render(f: Frame, seconds: number): void;
  abstract mesh(mesh: Mesh, shadow?: boolean): Instances;
  abstract allocate(width: number, height: number): void;
  device!: ReturnType<typeof classify>;
  stats: Stats = {
    calls: 0,
    triangles: 0,
    lines: 0,
    fps: 0,
    bake: 0,
    boot: 0,
    gpu: 0,
    width: 0,
    height: 0,
    scale: 1,
    tier: 0,
    samples: 1,
    hdr: true,
  };
  batches: Instances[] = [];
  governor = new Governor();
  light = camera([-7.2, 14.1, 5.4], [0, 0, 0], 10.5, 1, 0, true);
  shadowSize = 1024;
  wire = false;
  glow = 0.46;
  frame = 0;
  lastDpr = 0;
  viewportW = 0;
  viewportH = 0;
  constructor(public canvas: HTMLCanvasElement) {}
  identify(name: string) {
    this.device = classify(name);
    this.stats.tier = this.device.tier;
    this.shadowSize = this.device.tier === 3 ? 2048 : 1024;
  }
  resize() {
    const tier = this.device.tier;
    const innerW = max(1, this.canvas.clientWidth),
      innerH = max(1, this.canvas.clientHeight);
    if (this.lastDpr === devicePixelRatio && innerW === this.viewportW && innerH === this.viewportH) return;
    this.viewportW = innerW;
    this.viewportH = innerH;
    this.lastDpr = devicePixelRatio;
    const cap = this.device.mobile ? 2 : 3;
    const ratio = min(
      devicePixelRatio,
      cap,
      Math.sqrt(8294400 / (innerW * innerH)),
      4096 / max(innerW, innerH),
    );
    const w = (this.canvas.width = max(2, Math.round(innerW * ratio)));
    const h = (this.canvas.height = max(2, Math.round(innerH * ratio)));
    this.stats.width = w;
    this.stats.height = h;
    const budget = [1280 * 720, 1920 * 1080, 2560 * 1600, 3840 * 2160][tier];
    const scale = min(1, Math.sqrt(budget / (w * h)));
    const W = Math.ceil(w * scale),
      H = Math.ceil(h * scale);
    this.allocate(W, H);
  }
  clear() {
    for (const b of this.batches) b.count = 0;
  }
  startFrame(seconds: number) {
    const { stats } = this;
    if (this.frame > 30) {
      // A synchronized 60 Hz callback is not a 16.7 ms GPU overrun.
      const ms = stats.gpu || (seconds < 0.018 ? min(10.9, seconds * 650) : seconds * 1000);
      this.governor.update(ms, clamp(seconds, 0, 0.06));
    }
    this.frame++;
    stats.calls = stats.triangles = stats.lines = 0;
  }
}
