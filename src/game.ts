import { COUNT, STEP, ORBIT, BAND, HEIGHT } from './geo_bake';
import {
  sin,
  cos,
  abs,
  atan2,
  max,
  min,
  hypot,
  clamp,
  mix,
  exp,
  mod,
  random,
  TAU,
  angleDelta,
} from './math';
import type { V } from './math';
import { Material } from './pbr_bake';

export const upgrades = ['Spin Speed', 'Impact Mass', 'Thermal Laser', 'Gravity Magnet'];
const costs = [12, 18, 38, 24];
export const MAX_LEVEL = 8;
export const STRATUM = 10;
export const INTERVAL = 50;
export const zones = [
  {
    name: 'Glacial Rift',
    accent: 0x12dcff,
    edge: 0x506aff,
    flare: 0xff8125,
    glass: 0x149bdc,
    obsidian: 0x401c77,
    rock: 0xd9efff,
  },
  {
    name: 'Solar Forge',
    accent: 0xff561e,
    edge: 0xff1462,
    flare: 0xffcb39,
    glass: 0xff5226,
    obsidian: 0x531636,
    rock: 0xffd6a7,
  },
  {
    name: 'Ion Garden',
    accent: 0x31ffc3,
    edge: 0x08ad87,
    flare: 0xe6ff42,
    glass: 0x08bf9a,
    obsidian: 0x214755,
    rock: 0xc1ffe1,
  },
  {
    name: 'Void Bloom',
    accent: 0xbc49ff,
    edge: 0x5930ff,
    flare: 0xff4996,
    glass: 0xbd39fa,
    obsidian: 0x361959,
    rock: 0xf4e0ff,
  },
  {
    name: 'Event Horizon',
    accent: 0xff3c89,
    edge: 0xb73dff,
    flare: 0x2affff,
    glass: 0xec308a,
    obsidian: 0x26135e,
    rock: 0xffe0ff,
  },
];

export type Block = { mat: Material; hp: number; maxHP: number; heat: number; hit: number };
export type Shard = {
  part: number;
  mat: Material;
  zone: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ax: number;
  ay: number;
  az: number;
  spin: number;
  size: number;
};
export type Spark = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  type: number;
};
export type Event = {
  type: 'break' | 'impact' | 'collapse' | 'zone' | 'upgrade' | 'max' | 'laser';
  index: number;
  value: number;
  force: number;
  angle: number;
};
export const turn = (stage: number) => stage * STEP * 0.43;
export const segment = (i: number, stage: number) => i * STEP + turn(stage);
export function ring(stage: number): Block[] {
  const rand = random(975321 + stage * 1679);
  const layout = [0, 1, 0, 1, 2, 3, 0, 1, 1, 0, 2, 3, 1, 0, 4, 2, 3, 1, 0, 1];
  if (stage)
    for (let i = COUNT - 1; i; i--) {
      const k = Math.floor(rand() * (i + 1));
      [layout[i], layout[k]] = [layout[k], layout[i]];
    }
  return layout.map((mat, i) => {
    const toughness = mat === 2 || mat === 3;
    const hp =
      1 + (toughness ? 0.64 : 0) + min(5, stage * 0.16) * (toughness ? 1 : 0.69) + (i % 3 === 1 ? 0.06 : 0);
    return { mat, hp, maxHP: hp, heat: 0, hit: 0 };
  });
}

// Closest point on the annular prism of the selected angular cell. The
// angular index is analytic, independent of the render LOD and triangle count.
export function distanceToCell(radius: number, y: number, da: number) {
  const d = max(0, abs(da) - STEP * 0.5 + 0.007);
  const r = clamp(radius * cos(d), ORBIT - BAND / 2, ORBIT + BAND / 2);
  return hypot(radius * sin(d), radius * cos(d) - r, max(0, abs(y) - HEIGHT / 2));
}
export class Game {
  readonly random = random(0x12abc);
  time = 0;
  activeTime = 0;
  stage = 0;
  cleared = 0;
  coins = 0;
  earned = 0;
  hits = 0;
  bestChain = 0;
  levels = [0, 0, 0, 0];
  blocks = ring(0);
  next = ring(1);
  angle = STEP * 2;
  omega = 0;
  target = this.angle;
  dir = 1;
  spin = 0;
  holding = false;
  started = false;
  paused = false;
  key = 0;
  idle = 0;
  steerTime = 0;
  drive = 0;
  lean = 0;
  dry = 0;
  radial = 0;
  radialSpeed = 0;
  seekTime = 0;
  seekAngle = 0;
  chain = 0;
  comboTime = 0;
  frenzy = 0;
  charge = 0;
  kinetic = 0;
  shake = 0;
  plunge = 0;
  flash = 0;
  freeze = 0;
  recovery = 0;
  transition = 0;
  laser = 0;
  beam = 0;
  beamAngle = 0;
  zoneTime = 0;
  shards: Shard[] = [];
  sparks: Spark[] = [];
  cells: V[] = [];
  onEvent: (e: Event) => void = () => {};
  get depth() {
    return this.stage * STRATUM + this.cleared * (STRATUM / COUNT);
  }
  get zone() {
    return Math.floor(this.depth / INTERVAL);
  }
  get colors() {
    return zones[this.zone % zones.length];
  }
  get combo() {
    return min(5, 1 + Math.floor(this.chain / 5));
  }
  get speed() {
    return 4.95 + 0.46 * this.levels[0] + (this.frenzy > 0 ? 1.8 : 0);
  }
  get power() {
    return 1.13 + 0.51 * this.levels[1] + abs(this.omega) * 0.31 + (this.frenzy > 0 ? 1.5 : 0);
  }
  get position(): V {
    const y =
      1.03 + 0.055 * sin(this.time * 2.8) - 0.35 * this.plunge + 0.09 * sin(this.time * 13) * this.drive;
    const r = ORBIT + this.radial + 0.028 * sin(this.time * 2.15);
    return [sin(this.angle) * r, y, cos(this.angle) * r];
  }
  price(i: number) {
    return Math.ceil(costs[i] * Math.pow(2.08, this.levels[i]));
  }
  purchase(i: number) {
    if (
      this.paused ||
      i < 0 ||
      i > 3 ||
      !Number.isInteger(i) ||
      this.levels[i] >= MAX_LEVEL ||
      this.coins < this.price(i)
    )
      return false;
    this.coins -= this.price(i);
    this.levels[i]++;
    if (i === 2) this.laser = 0;
    this.onEvent({ type: 'upgrade', index: i, value: this.levels[i], angle: this.angle, force: 1 });
    return true;
  }
  press() {
    if (this.paused) return;
    this.holding = this.started = true;
    this.idle = this.steerTime = 0;
    this.target = this.angle;
    if (this.recovery <= 0 && this.transition <= 0) {
      this.strike();
      if (!this.recovery) this.seek(0.33);
    }
  }
  drag(delta: number) {
    if (!this.holding || this.paused || !Number.isFinite(delta)) return;
    const limit = 2.7;
    this.target = this.angle + clamp(this.target - this.angle + delta, -limit, limit);
    if (abs(delta) > 0.003) {
      this.dir = Math.sign(delta);
      this.steerTime = 0;
      // A deliberate new swipe takes precedence over tap assistance.
      if (this.dry < 0.47 && abs(this.target - this.angle) > 0.11) this.seekTime = 0;
    }
  }
  release() {
    this.holding = false;
    this.key = 0;
    this.idle = 0;
  }
  private seek(seconds: number) {
    let nearest = Infinity;
    for (let i = 0; i < COUNT; i++) {
      if (this.blocks[i].hp <= 0) continue;
      const gap = angleDelta(segment(i, this.stage), this.angle);
      const cost = abs(gap) + (gap * this.dir < 0 ? 0.24 : 0);
      if (cost < nearest) {
        nearest = cost;
        this.seekAngle = this.angle + gap;
      }
    }
    if (nearest < Infinity) this.seekTime = seconds;
  }
  private strike() {
    const idx = mod(Math.round((this.angle - turn(this.stage)) / STEP), COUNT);
    const b = this.blocks[idx];
    if (b.hp <= 0) return;
    const [x, y, z] = this.position;
    const da = angleDelta(this.angle, segment(idx, this.stage));
    if (distanceToCell(hypot(x, z), y - 0.57, da) > 0.34) return;
    this.damage(idx, this.power);
    this.recovery = max(0.038, 0.116 / (1 + this.levels[0] * 0.21 + abs(this.omega) * 0.21));
  }
  private damage(index: number, power: number, laser = false, chainBlast = false) {
    const b = this.blocks[index];
    if (!b || b.hp <= 0 || this.transition > 0) return;
    if (!chainBlast && !laser) {
      this.dry = 0;
      if (this.seekTime > 0) {
        this.target = this.angle;
        this.seekTime = 0;
      }
    }
    b.hp = max(0, b.hp - power);
    b.heat = 1;
    b.hit = 1;
    const a = segment(index, this.stage),
      broken = b.hp <= 0;
    if (!laser && !chainBlast) {
      this.plunge = 1;
      this.flash = 1;
      this.radialSpeed -= 0.96 / (1 + this.levels[1] * 0.087);
      this.shake = min(1, this.shake + (broken ? 0.72 : 0.32));
      this.freeze = broken ? 0.018 : 0.01;
    }
    this.burst(index, broken, clamp(power * 0.5, 0.6, 1.6));
    if (!broken) {
      this.onEvent({ type: 'impact', index: b.mat, force: power, angle: a, value: 0 });
      return;
    }
    this.chain++;
    this.hits++;
    this.comboTime = 1.78;
    this.bestChain = max(this.bestChain, this.chain);
    const swing = abs(this.omega) > 2.74 && !chainBlast && !laser;
    if (swing) this.kinetic++;
    if (this.frenzy <= 0) this.charge += b.mat === Material.Plasma ? 4 : swing ? 2 : 1;
    if (this.charge >= 20 && this.frenzy <= 0) {
      this.frenzy = 2.85;
      this.charge = 0;
      this.onEvent({ type: 'max', index: 0, value: 0, angle: a, force: 1 });
    }
    this.cleared++;
    const base = [3, 4, 6, 7, 14][b.mat] + Math.floor(this.stage * 0.17) + (swing ? 2 : 0);
    const gain = Math.round(base * (1 + this.levels[3] * 0.18)) * this.combo;
    this.coins += gain;
    this.earned += gain;
    this.onEvent({ type: 'break', index: b.mat, force: power, value: gain, angle: a });
    if (this.cleared >= 16) {
      this.transition = 0.56;
      this.shake = 1;
      this.seekTime = 0;
      this.dry = 0;
      for (let i = 0; i < COUNT; i++)
        if (this.blocks[i].hp > 0) {
          this.burst(i, true, 0.52);
          this.blocks[i].hp = 0;
          this.coins += 2 * this.combo;
          this.earned += 2 * this.combo;
        }
      this.onEvent({ type: 'collapse', index: this.stage, value: STRATUM, angle: a, force: 1 });
    } else if (b.mat === Material.Plasma && !chainBlast) {
      this.shake = 1;
      this.flash = 1.25;
      for (const offset of [-1, 1, -2, 2])
        this.damage(mod(index + offset, COUNT), this.power * 1.5, false, true);
    }
  }
  private burst(i: number, broken: boolean, energy: number) {
    const random = this.random,
      a = segment(i, this.stage),
      ca = cos(a),
      sa = sin(a);
    const mat = this.blocks[i].mat;
    if (broken)
      for (let j = 0; j < this.cells.length; j++) {
        const [dx, y, dz] = this.cells[j];
        const r = ORBIT + dz,
          x = sa * r + ca * dx,
          z = ca * r - sa * dx;
        const side = (dx * 4 + (random() - 0.5) * 3 + this.omega * 0.33) * energy;
        const speed = (dz * 3 + (random() - 0.5) * 2.3 - 1.1) * energy;
        this.shards.push({
          part: j,
          mat,
          zone: this.zone,
          x,
          y,
          z,
          vx: ca * side + sa * speed,
          vy: (1.64 + random() * 3.38 + y * 1.52) * Math.sqrt(energy),
          vz: -sa * side + ca * speed,
          life: 0,
          ax: 0,
          ay: a,
          az: 0,
          spin: (random() - 0.5) * 23,
          size: 0.97,
        });
      }
    for (let j = 0; j < (broken ? 22 : 9); j++) {
      const life = 0.26 + random() * 0.55;
      const angle = a + (random() - 0.5) * TAU,
        impulse = (1.5 + random() * 5.4) * energy;
      this.sparks.push({
        x: sa * ORBIT,
        y: 0.41,
        z: ca * ORBIT,
        vx: sin(angle) * impulse,
        vy: random() * 5 + 0.5,
        vz: cos(angle) * impulse,
        life,
        max: life,
        type: j % 4,
      });
    }
  }
  private debris(dt: number) {
    const { shards, sparks } = this;
    let n = 0;
    for (let i = max(0, shards.length - 235); i < shards.length; i++) {
      const s = shards[i];
      s.life += dt;
      const r = hypot(s.x, s.z) || 0.01;
      const pull = (13.8 + this.levels[3] * 1.86) * clamp((s.life - 0.083) * 5);
      // Compress the trajectory into a contracting helix as it cools.
      if (s.life > 0.51 && s.y < 0.6) {
        s.vx *= exp(-3.6 * dt);
        s.vz *= exp(-3.6 * dt);
      }
      const drag = exp(-1.5 * dt);
      s.vx = s.vx * drag + ((-s.x + s.z * 0.48) * pull * dt) / r;
      s.vz = s.vz * drag + ((-s.z - s.x * 0.48) * pull * dt) / r;
      s.vy -= dt * (13.4 + this.levels[3] * 0.52);
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      s.y += s.vy * dt;
      if (r > 3.86) {
        const vn = (s.x * s.vx + s.z * s.vz) / r;
        if (vn > 0) {
          s.vx -= (1.52 * vn * s.x) / r;
          s.vz -= (1.52 * vn * s.z) / r;
        }
      }
      if (s.y < 0.32 && s.vy < 0 && r > 2.28 && s.life > 0.22) {
        const a = atan2(s.x, s.z),
          idx = mod(Math.round((a - turn(this.stage)) / STEP), COUNT);
        if (this.blocks[idx].hp > 0 && s.y > 0.15) {
          s.vy *= -0.28;
          s.vx -= s.x * 1.6;
          s.vz -= s.z * 1.6;
          s.y = 0.34;
        }
      }
      s.ax += s.spin * dt;
      s.ay += dt * (3 + s.spin * 0.53);
      s.az += dt * (s.spin * 0.39 - 2);
      // Hot fragments lose volume as they shed sparks and fall into the melt.
      const cooling = 1 - 0.54 * clamp(s.life * 1.72);
      s.size = 0.97 * cooling * clamp((1.18 - s.life) * 2.5) * clamp((s.y + 3.35) * 0.64);
      if (s.size > 0.018) shards[n++] = s;
    }
    shards.length = n;
    n = 0;
    for (let i = max(0, sparks.length - 310); i < sparks.length; i++) {
      const p = sparks[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= 10 * dt;
      p.y += p.vy * dt;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      sparks[n++] = p;
    }
    sparks.length = n;
  }
  step(dt: number) {
    if (this.paused || dt <= 0) return;
    this.time += dt;
    if (this.started) this.activeTime += dt;
    this.shake *= exp(-dt * 13);
    this.plunge *= exp(-dt * 15);
    this.flash *= exp(-dt * 18);
    this.recovery = max(0, this.recovery - dt);
    this.idle += dt;
    this.steerTime += dt;
    if (this.holding && !this.transition) this.dry += dt;
    else this.dry = 0;
    this.seekTime = max(0, this.seekTime - dt);
    if (this.dry > 0.68 && !this.seekTime) this.seek(0.56);
    this.zoneTime = max(0, this.zoneTime - dt);
    this.beam = max(0, this.beam - dt);
    this.laser = max(0, this.laser - dt);
    this.frenzy = max(0, this.frenzy - dt);
    this.comboTime = max(0, this.comboTime - dt);
    if (!this.comboTime) {
      this.chain = 0;
      this.charge = 0;
    }
    this.drive = mix(this.drive, this.holding ? 1 : 0, 1 - exp(-dt * 7));
    this.spin +=
      dt *
      (2.42 + this.drive * (10 + this.levels[0] * 2.2) + abs(this.omega) * 1.28 + (this.frenzy ? 8 : 0));
    if (this.freeze > 0) {
      this.freeze -= dt;
      dt *= 0.36;
    }
    this.debris(dt);
    if (this.transition > 0) {
      this.transition = max(0, this.transition - dt);
      if (!this.transition) {
        const old = this.zone;
        this.stage++;
        this.cleared = 0;
        this.blocks = this.next;
        this.next = ring(this.stage + 1);
        if (this.zone > old) {
          this.zoneTime = 2.3;
          this.onEvent({ type: 'zone', value: this.zone, index: 0, force: 1, angle: this.angle });
        }
      }
    }
    for (const b of this.blocks) {
      b.hit *= exp(-dt * 18);
      b.heat *= exp(-dt * 6);
    }
    if (this.holding || this.seekTime > 0) {
      if (this.seekTime > 0) this.target = this.seekAngle;
      else if (this.key) this.target = this.angle + this.key * 0.7;
      else if (this.steerTime > 0.19)
        this.target += this.dir * dt * (1.22 + 0.14 * this.levels[0] + (this.frenzy ? 0.54 : 0));
      const goal = clamp((this.target - this.angle) * 10, -this.speed, this.speed);
      const inertia = 1 + 0.054 * this.levels[1];
      this.omega = mix(this.omega, goal, 1 - exp((-dt * 13) / inertia));
    } else this.omega *= exp(-dt * 4.45);
    // A radially sprung pendulum. Impacts drive the bob inward and angular
    // momentum stretches the arm. The cutter remains over the annulus.
    const stretch = clamp(this.omega * this.omega * 0.008, 0, 0.245);
    this.radialSpeed += ((stretch - this.radial) * 88 - this.radialSpeed * 8.9) * dt;
    this.radial = clamp(this.radial + this.radialSpeed * dt, -0.21, 0.255);
    this.angle += this.omega * dt;
    this.lean = mix(this.lean, this.omega / this.speed, 1 - exp(-dt * 9));
    if (
      this.transition <= 0 &&
      (this.holding || this.seekTime > 0 || (this.started && this.idle < 0.55 && abs(this.omega) > 0.36))
    ) {
      if (!this.recovery) this.strike();
      if (this.levels[2] > 0 && !this.laser && !this.transition) {
        const idx = Math.round((this.angle - turn(this.stage)) / STEP);
        for (let k = 2; k <= COUNT; k++) {
          const i = mod(idx + k * this.dir, COUNT);
          if (this.blocks[i].hp > 0) {
            this.beamAngle = segment(i, this.stage);
            this.beam = 0.145;
            this.damage(i, this.levels[2] * 1.44, true);
            this.laser = 1 / (1.14 + this.levels[2] * 0.65);
            this.onEvent({ type: 'laser', value: 0, index: i, force: 1, angle: this.beamAngle });
            break;
          }
        }
      }
    }
  }
}
