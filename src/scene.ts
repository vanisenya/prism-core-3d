import {
  TAU,
  cos,
  sin,
  transform,
  at,
  compose,
  polar,
  clamp,
  tint,
  ease,
  mix,
  max,
  abs,
  hypot,
  random,
  camera,
  sub,
  unit,
  cross,
  project,
} from './math';
import type { Mat, V } from './math';
import {
  ORBIT,
  HEIGHT,
  STEP,
  COUNT,
  BAND,
  Mesh,
  billboard,
  cable,
  panel,
  band,
  lathe,
  gem,
  repeat,
  blade,
  rim,
  fracture,
  motor,
  disk,
  sphere,
} from './geo_bake';
import { Material } from './pbr_bake';
import { zones, segment, turn } from './game';
import type { Game } from './game';
import type { Graphics, Frame } from './graphics';

const rgb = (c: number): V => [(c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
const nickel = 0xc3dae7,
  blueSteel = 0x617fa4,
  iron = 0x334561,
  black = 0x192237;
const amber = 0xff880c,
  gold = 0xffb324,
  fire = 0xff4609;
function dye(mat: number, zone: number) {
  const z = zones[zone % zones.length];
  return [z.rock, z.glass, 0x9eb6d1, z.obsidian, z.flare, iron][mat];
}
function stretch(from: V, to: V, width: number) {
  const d = sub(to, from),
    l = hypot(...d),
    n = unit(d);
  const b = unit(cross(n, abs(n[1]) < 0.97 ? [0, 1, 0] : [1, 0, 0])),
    a = cross(b, n);
  const matrix: Mat = [];
  for (let i = 0; i < 3; i++) matrix.push(width * a[i], d[i], width * b[i], from[i] + n[i] * l * 0.5);
  return matrix;
}
function trail(r: number, start: number, length: number, w: number, steps: number) {
  const m = new Mesh();
  for (let i = 0; i <= steps; i++) {
    const a = start - (i * length) / steps,
      h = w * (1 - i / (steps + 1));
    const t: V = [cos(a), 0, -sin(a)];
    for (const s of [-1, 1]) m.vert(polar(a, r + h * s, 0), [0, 1, 0], i / steps, s * 0.5 + 0.5, t);
    const q = i * 2;
    if (i) m.quad(q - 2, q - 1, q + 1, q);
  }
  return m;
}

export function makeWorld(renderer: Graphics, g: Game, cells: ReturnType<typeof fracture>) {
  const high = renderer.device.tier > 1;
  const low = renderer.device.tier === 0;
  const mesh = (m: Mesh, shadow = true) => renderer.mesh(m, shadow);
  const circle = high ? 128 : 80;
  const box = mesh(panel(1, 1, 1, 0), false);
  const star = mesh(gem(4), false);
  const chunk = mesh(panel(ORBIT * STEP - 0.046, HEIGHT, BAND, 0.07, ORBIT, high ? 7 : 4));
  const inset = mesh(panel(ORBIT * STEP - 0.042, HEIGHT * 0.94, BAND, 0.045, ORBIT, 3), false);
  const crown = mesh(band(2.73, 3.25, 0.392, 0.414, 0.008, 9, STEP * 0.53), false);
  const track = mesh(band(2.42, 2.48, 0.391, 0.413, 0.005, 9, STEP * 0.68), false);
  const bar = mesh(band(2.345, 2.374, -0.277, -0.232, 0.005, 7, STEP * 0.81), false);
  const pad = mesh(panel(0.36, 0.038, 0.185, 0.015), false);
  const latch = mesh(panel(0.094, 0.04, 0.128, 0.012), false);
  const blink = mesh(panel(0.18, 0.044, 0.032, 0.009), false);
  const backing = mesh(band(2.31, 3.84, -1.56, -1.05, 0.06, circle), false);
  const socket = mesh(band(2.52, 3.58, -1.08, -1.012, 0.02, 8, STEP * 0.93), false);
  const hoop = mesh(rim(1, 0.0065, circle, 6), false);
  const thin = mesh(rim(1, 0.0031, circle, 5), false);
  const conduit = mesh(band(0.97, 1, -0.022, 0.022, 0.008, circle), false);
  const tunnel = mesh(band(0.965, 1, -0.28, 0.0, 0.009, circle), false);
  const lightStrip = mesh(band(0.978, 1, -0.004, 0.004, 0, 12, TAU / 13.5), false);
  const bevel = mesh(repeat(panel(0.116, 0.15, 0.38, 0.015), 96, 4.065, -0.065), false);
  const frame = mesh(panel((4.51 * TAU) / 28 - 0.086, 0.53, 0.61, 0.045, 4.51, 3), false);
  const wall = mesh(panel((5.68 * TAU) / 32 - 0.1, 1.91, 1.52, 0.087, 5.68, 4), false);
  const rib = mesh(panel(0.14, 1.82, 0.38, 0.028), false);
  const vent = mesh(repeat(panel(0.054, 0.08, 0.32, 0.008), 7, 4.51, 0.205, 0.38, -0.061, 0.142), false);
  const bolt = mesh(band(0.023, 0.061, -0.01, 0.025, 0.008, 8), false);
  const strut = mesh(panel(0.62, 0.42, 3.52, 0.069), false);
  const cliff = mesh(panel(1.7, 4.35, 1.86, 0.089), false);
  const rail = mesh(panel(0.085, 0.09, 2.38, 0.016), false);
  const fan = mesh(repeat(panel(0.058, 0.14, 0.48, 0.013), 48, 1.73, 0, 0.29), false);
  const plasma = mesh(disk(1.45), false);
  const pipeline: V[] = [
    [-0.78, 0.25, 4.73],
    [-0.29, 0.83, 5.04],
    [0.08, 0.38, 5.31],
    [0.29, 0.34, 5.54],
    [0.56, 0.24, 5.84],
    [0.38, 0.66, 6.22],
    [0.51, 0.72, 6.62],
  ];
  const hoses = mesh(repeat(cable(pipeline, 0.077), 12, 0, 0), false);
  const fiber = mesh(repeat(cable(pipeline, 0.016, 12, 5), 12, 0, 0), false);
  const loop = mesh(
    cable(
      [
        [-1.29, -1.78, 0],
        [-1.29, -1.42, 0.82],
        [-0.8, -1.19, 1.19],
        [0, -1.34, 1.19],
        [0.78, -1.47, 1.19],
        [1.13, -1.76, 0.76],
        [1.03, -1.96, 0],
        [1, -2.19, -0.61],
        [0.62, -2.44, -0.88],
        [0, -2.58, -0.88],
      ],
      0.016,
      12,
      5,
    ),
    false,
  );
  const flue = mesh(band(0.19, 0.33, -0.14, 0.18, 0.025, 16), false);
  const crystal = mesh(gem(5), false);
  const petal = mesh(
    blade(
      [
        [-0.35, 0.09],
        [-0.22, -0.72],
        [0.08, -1.02],
        [0.27, -0.26],
        [0.25, 0.51],
        [0, 1.16],
      ],
      0.138,
      0.062,
    ),
    false,
  );
  const spiral = mesh(trail(1, 0, TAU * 0.65, 0.04, 58), false);
  const jewel = mesh(gem(), false);
  const chips = cells.map(c => mesh(c.mesh, !low));

  const motorLo = mesh(motor(16));
  const motorMd = mesh(motor(32));
  const motorHi = high ? mesh(motor(64)) : motorMd;
  const nose = mesh(
    lathe(
      [
        [0, -0.82],
        [0.16, -0.64],
        [0.15, -0.57],
        [0.31, -0.49],
        [0.3, -0.43],
        [0.44, -0.37],
        [0.42, -0.295],
        [0.53, -0.26],
        [0.53, -0.1],
        [0, -0.1],
      ],
      44,
    ),
  );
  const hub = mesh(
    lathe(
      [
        [0, -0.28],
        [0.55, -0.28],
        [0.63, -0.21],
        [0.67, -0.14],
        [0.67, -0.075],
        [0.59, -0.025],
        [0.59, 0.087],
        [0.64, 0.112],
        [0.635, 0.2],
        [0.57, 0.26],
        [0.45, 0.26],
        [0.38, 0.34],
        [0.324, 0.34],
        [0.31, 0.31],
        [0, 0.31],
      ],
      56,
    ),
  );
  const armor = mesh(repeat(band(0.44, 0.63, 0.21, 0.303, 0.023, 9, TAU / 6 - 0.106), 6, 0, 0));
  const luminous = mesh(repeat(band(0.51, 0.573, 0.304, 0.318, 0.004, 9, 0.72), 6, 0, 0), false);
  const screws = mesh(repeat(band(0.009, 0.045, 0.3, 0.33, 0.005, 7), 6, 0.544, 0, 0, 0.39));
  const guard = mesh(rim(0.78, 0.026, 80, 7), false);
  const guardLine = mesh(rim(0.78, 0.011, 80, 6), false);
  const ring = mesh(rim(1, 0.035, 64, 7), false);
  const chamber = mesh(band(0.225, 0.342, 0.291, 0.391, 0.026, 48));
  const core = mesh(sphere(0.238, 13));
  const halo = mesh(rim(0.255, 0.017, 44, 7), false);
  const lens = mesh(band(0.104, 0.16, 0.538, 0.563, 0.009, 32), false);
  const cap = mesh(disk(0.102, 32), false);
  const blades = mesh(
    repeat(
      blade(
        [
          [0.27, 0.4],
          [0.69, 0.27],
          [1.055, 0.47],
          [0.53, 0.82],
          [-0.17, 0.91],
          [-0.47, 0.84],
          [0.18, 0.635],
        ],
        0.078,
        0.042,
      ),
      3,
      0,
      0,
    ),
  );
  const razors = mesh(
    repeat(
      blade(
        [
          [-0.47, 0.84],
          [-0.19, 0.932],
          [0.57, 0.85],
          [1.105, 0.473],
          [0.52, 0.72],
          [-0.18, 0.84],
        ],
        0.041,
        0.023,
      ),
      3,
      0,
      0.026,
    ),
    false,
  );
  const fins = mesh(
    repeat(
      blade(
        [
          [-0.04, 0.65],
          [0.34, 0.47],
          [0.68, 0.445],
          [0.79, 0.5],
          [0.42, 0.68],
          [0.04, 0.762],
        ],
        0.023,
        0.014,
      ),
      3,
      0,
      0.078,
    ),
    false,
  );
  const fieldArc = mesh(trail(1, 0, 1.52, 0.023, 27), false);
  const sweep = mesh(repeat(trail(1.12, 0.99, 1.72, 0.024, 20), 3, 0, 0), false);
  const fin = mesh(panel(0.066, 0.098, 0.25, 0.025), false);
  const randomSeed = random(13309);
  const motes = Array.from({ length: low ? 93 : 208 }, () => [
    randomSeed() * TAU,
    randomSeed(),
    randomSeed(),
    randomSeed(),
    randomSeed(),
  ]);
  const flares = mesh(billboard(), false);
  flares.additive = true;
  function shine(p: V, r: number, color: number, power: number, style = 8, height = r, angle = 0) {
    flares.add(transform(...p, 0, -1.02, angle, r, height, 1), color, 0, power, style, g.time * 6);
  }
  let vp = new Float32Array(16);
  function buildDrill(p: V) {
    const { angle, spin, lean, drive, flash, frenzy } = g;
    const hover = 0.1 * sin(g.time * 2.4);
    const size = 0.96 + 0.016 * g.levels[1];
    const m = transform(...p, angle * 0.52, 0.223 + hover - 0.12 * lean, -0.16 - 0.25 * lean, size);
    const local = (dy: number, rot = 0, s = 1, rx = 0, rz = 0) =>
      compose(m, transform(0, dy, 0, rot, rx, rz, s));
    const hot = frenzy ? 0xff3c6d : fire,
      ion = frenzy ? 0xff72db : 0xff9916;
    const s = project(vp, p[0], p[1], p[2]),
      e = project(vp, p[0] + 1, p[1], p[2]);
    const pixelRadius = (e[0] - s[0]) * renderer.stats.width * renderer.stats.scale;
    const motorMesh = pixelRadius > 102 ? motorHi : pixelRadius > 48 ? motorMd : motorLo;
    nose.add(local(-0.09, spin), nickel);
    for (let j = 0; j < 3; j++) ring.add(local(-0.702 + j * 0.124, spin, 0.176 + j * 0.137), hot, 2, 4, 3);
    hub.add(m, 0x242839);
    motorMesh.add(local(0.03, -spin * 0.38, 0.57), amber);
    armor.add(local(0.05, -spin * 0.24), 0xfa6b14);
    luminous.add(local(0.05, -spin * 0.24), 0xffd888, 2, 2.34, 3);
    screws.add(local(0.05, -spin * 0.24), black);
    chamber.add(local(0.03), nickel);
    core.add(local(0.372), 0xff420d, 4, 0.55, 4);
    halo.add(local(0.442), ion, 2, 2.2, 3);
    lens.add(local(0.058), nickel, 2, 0.18);
    cap.add(local(0.63), 0xfffede, 2, 6.4, 3);
    for (let i = 0; i < 3; i++) {
      const tilt = (i === 0 ? 1 : -1) * (0.43 + 0.09 * sin(g.time * 3));
      const ringMat = local(
        -0.005,
        spin * (i === 0 ? 0.44 : -0.34),
        i === 2 ? 1.13 : 1,
        tilt,
        0.1 * cos(spin * 0.56),
      );
      if (i < 2) guard.add(ringMat, i ? gold : nickel);
      guardLine.add(
        compose(ringMat, transform(0, 0.023, 0)),
        i === 1 ? hot : ion,
        2,
        i === 2 ? 1.1 : 3.2,
        3,
      );
    }
    const rotor = local(-0.058, spin, 1, 0.07 * sin(spin * 0.76));
    blades.add(rotor, 0x465372);
    razors.add(rotor, ion, 4, 1.44 + drive);
    fins.add(rotor, amber, 2, 0.12);
    sweep.add(local(-0.035, spin, 1, 0.07 * sin(spin * 0.76)), hot, 2, 1.7 + drive * 1.6, 3);
    for (let j = 0; j < 3; j++)
      fin.add(compose(rotor, at((j * TAU) / 3 + 0.55, 0.57, 0.119)), 0xffefa6, 2, 2.3, 3);
    ring.add(local(-0.14, spin, 0.648), hot, 2, 2.6 + flash * 1.5, 3);
    ring.add(local(-0.213, spin, 0.607), nickel);
    const rotorCenter: V = [p[0] + m[1] * 0.66, p[1] + m[5] * 0.66, p[2] + m[9] * 0.66];
    shine(rotorCenter, 0.77, 0xff8131, 0.72 + flash * 0.2, 9, 0.52, 0.17);
    shine([p[0], p[1] - 0.31, p[2]], 1.54, hot, 0.17 + drive * 0.21);
    if (flash > 0.03) {
      shine([p[0], 0.53, p[2]], 1.82, amber, flash * 0.85);
      const shock = 1.81 - flash * 0.77;
      flares.add(
        transform(p[0], 0.57, p[2], angle, -Math.PI * 0.5, 0, shock, shock, 1),
        ion,
        0,
        flash * 1.3,
        11,
        spin,
      );
    }
    for (let j = 0; j < 3; j++) {
      const a = spin + angle * 0.52 + (j * TAU) / 3 + 1.13;
      const x = sin(a) * 1.095 * size,
        y = cos(a) * 1.095 * size;
      shine([p[0] + x, p[1] - 0.15 - 0.26 * y, p[2] + y], 0.54, ion, 0.61 + drive * 0.29, 9, 0.29, -a);
    }
    if (g.beam > 0) {
      const dest = polar(g.beamAngle, ORBIT, 0.4);
      const amount = g.beam / 0.145;
      const diameter = (0.041 + 0.004 * g.levels[2]) * Math.sqrt(amount);
      box.add(stretch(p, dest, diameter), 0xff1250, 2, 6.1, 3);
      jewel.add(transform(...dest, spin, 0, 0.32, 0.14), 0xff184c, 4, 2.1);
      shine(dest, 1.41, 0xff184c, amount * 0.63);
      shine(dest, 1.04, 0xffbebe, amount * 2.1, 9, 0.62, spin * 0.3);
    }
  }

  function buildShaft() {
    const { time, colors: z } = g;
    const spin = 0.017 * sin(time * 0.26);
    // The upper frame stays stationary as the rings below rotate into reach.
    for (let i = 0; i < 32; i++) {
      const a = (i * TAU) / 32 + spin;
      wall.add(at(a, 0, -0.72), i % 4 === 0 ? 0x273450 : 0x172946, 5, 0, 5);
      rib.add(at(a + 0.096, 4.99, -0.68), blueSteel, 2);
      box.add(at(a, 5.56, 0.25, 0.028, 0.027, 1.33), i % 4 ? z.edge : z.accent, 2, i % 4 ? 0.45 : 1.3, 3);
      box.add(at(a, 5.1, 0.26, 0.37, 0.027, 0.035), z.accent, 2, i % 4 ? 0.09 : 1.4, 3);
      if (!(i % 2)) {
        strut.add(at(a, 7.32, 0.247), i % 4 ? iron : 0x41516c, 2);
        rail.add(at(a + 0.02, 7.41, 0.473), black, 5);
        rail.add(at(a - 0.02, 7.41, 0.473), z.edge, 2, 0.62, 3);
      }
      cliff.add(at(a + 0.08, 7.53, -1.14), i % 2 === 0 ? black : 0x152035, 5);
      if (high || i % 2 === 0) {
        cliff.add(at(a - 0.025, 9.52, -0.7, 1.31, 1.25, 1.15), 0x0e1c33, 5);
        cliff.add(at(a + 0.05, 12, -0.38, 1.5, 1.74, 1.45), black, 5);
      }
    }
    tunnel.add(at(0, 0, 0.04, 4.93), 0x263858, 5);
    conduit.add(at(0, 0, 0.205, 4.919), iron);
    hoop.add(at(0, 0, 0.309, 4.84), z.edge, 2, 1.27, 3);
    for (let i = 0; i < 28; i++) {
      const a = (i * TAU) / 28 + 0.045;
      frame.add(at(a, 0, -0.06), i % 7 === 0 ? 0x49617c : 0x283956, 2);
      if (i % 2 === 0) {
        vent.add(at(a, 0, 0.012), 0x111725, 5);
        for (const side of [-1, 1]) bolt.add(at(a + 0.085 * side, 4.53, 0.209), blueSteel, 2);
      } else {
        for (let j = -2; j <= 2; j++) {
          const s = a + j * 0.026;
          box.add(
            at(s, 4.5, 0.215, 0.053, 0.018, 0.22),
            j === 0 ? z.accent : z.edge,
            2,
            j === 0 ? 2 : 0.44,
            3,
          );
        }
      }
    }
    bevel.add(at(0, 0, 0), 0x394967);
    backing.add(at(0, 0, 0), 0x192130, 5);
    tunnel.add(at(0, 0, -0.1, 3.98), 0x2d3954, 5);
    tunnel.add(at(0, 0, -0.85, 4.32), 0x1a2747, 5);
    conduit.add(at(0, 0, 0.13, 3.984), nickel);
    hoop.add(at(0, 0, 0.213, 3.88), z.accent, 2, 2.27, 3);
    thin.add(at(0, 0, 0.219, 3.947), 0x83faff, 2, 1.68, 3);
    conduit.add(at(0, 0, 0.029, 4.27), 0x425579);
    thin.add(at(0, 0, 0.13, 4.19), z.edge, 2, 1.62, 3);
    for (let j = 0; j < 9; j++) {
      const a = (j * TAU) / 9;
      lightStrip.add(at(a + 0.047 * time, 0, 0.164, 4.21), z.accent, 2, 0.94, 3);
      lightStrip.add(at(a - 0.026 * time, 0, 0.434, 5.38), z.edge, 2, 0.27, 3);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8 + 0.19 + time * 0.052;
      const pulse = 0.75 + 0.25 * sin(i * 7 + time * 2.3);
      shine(polar(a, 3.916, 0.33), 1.18, z.accent, pulse * 0.175);
      shine(polar(a, 4.262, 0.24), 0.64, z.accent, pulse * 0.84, 9, 0.17, a);
      shine(polar(a - 0.22, 5.19, 0.55), 1.86, z.edge, pulse * 0.095);
    }
    for (let i = 0; i < COUNT; i++) {
      const a = segment(i, g.stage);
      socket.add(at(a, 0, 0), 0x21354f, 5);
      box.add(at(a, 3.05, -0.988, 0.48, 0.024, 0.052), z.edge, 2, 0.52, 3);
    }
    for (let j = 0; j < 3; j++) {
      const r = 2.47 + j * 0.59;
      hoop.add(at(0, 0, -0.94, r), j === 1 ? z.edge : z.accent, 2, j === 1 ? 0.68 : 1.6, 3);
    }
  }
  function biome() {
    const { time, colors: z } = g;
    const biome = g.zone % zones.length;
    const travel = 0.09 * g.time;
    const roll = g.transition ? Math.sin((Math.PI * g.transition) / 0.56) : 0;
    const sweep = 1 + 0.065 * roll;
    const offset = (g.stage % 5) * 0.017;
    for (let i = 0; i < 3; i++) {
      const a = (TAU * i) / 3 + time * (0.28 + 0.064 * biome);
      loop.add(
        transform(0, -0.12, -0.52, a, 0, 0, sweep, 1, sweep),
        i === 1 ? z.accent : z.edge,
        2,
        1.06,
        3,
      );
    }
    // Route metal tubing and fiber optics into the sump. Their attachment
    // points stay in the same frame as the clamps on the stationary wall.
    const drift = 0.017 * sin(time * 0.26);
    hoses.add(at(drift + 0.22, 0, 0), 0x30405e);
    fiber.add(at(drift + 0.22, 0, 0.08), z.edge, 2, 0.67, 3);
    if (g.zoneTime > 1.34) {
      const phase = (2.3 - g.zoneTime) / 0.96;
      const radius = 1.07 + 5.57 * ease(phase);
      const energy = Math.sin(phase * Math.PI);
      hoop.add(at(0, 0, 0.47, radius), z.accent, 2, energy * 2.7, 3);
      for (let k = 0; k < 16; k++) shine(polar((k * TAU) / 16, radius, 0.48), 1.4, z.accent, 0.17 * energy);
    }
    if (biome === 0) return;
    const rise = ease(1 - g.zoneTime / 2.3);
    for (let i = 0; i < 16; i++) {
      const a = (i * TAU) / 16 + drift,
        c = i % 2 ? z.flare : z.accent;
      const t = time + i * 7.113;
      if (biome === 1) {
        const r = 5.36 + 0.22 * (i % 2);
        const base = polar(a, r, 0.34);
        flue.add(at(a, r, 0.35), i % 2 ? 0x813a36 : 0x643341);
        ring.add(at(a, r, 0.537, 0.21), z.flare, 2, 2.05, 3);
        const fireSize = (0.31 + 0.11 * sin(t * 4.27) + 0.065 * sin(t * 7.7)) * rise;
        shine([base[0], 0.56, base[2]], 0.93, z.accent, 0.52 * rise);
        shine([base[0], 0.68, base[2]], 0.47, z.flare, 0.65 * rise, 9, 0.24, a);
        for (let j = 0; j < 3; j++) {
          const q = (time * 0.93 + i * 0.374 + j / 3) % 1;
          star.add(
            transform(
              base[0] + 0.145 * sin(t * 5 + q * 3),
              0.62 + fireSize * (q + 0.23) * 2.68,
              base[2] + q * 0.14,
              a,
              0.24,
              0.16,
              0.044 * (1 - q) + 0.008,
              fireSize * (1 - q) * 0.36 + 0.001,
              0.026,
            ),
            j === 1 ? z.flare : z.accent,
            2,
            2.32,
            3,
          );
        }
      } else if (biome === 2) {
        for (let j = -1; j <= 1; j++) {
          const p = polar(a + 0.043 * j, 5.41 + 0.34 * abs(j), 0.42);
          const height = 0.09 + rise * (0.62 + 0.18 * cos(t * 1.3) - 0.24 * abs(j));
          crystal.add(
            transform(...p, a, 0.55 + 0.12 * j, 0.46 * j, 0.158, height, 0.177),
            j ? z.glass : z.accent,
            1,
            j ? 0.19 : 0.37,
          );
          if (!j) shine(p, 1.35, z.accent, 0.245 * rise);
        }
      } else if (biome === 3) {
        for (let d = 0; d < 2; d++) {
          const th = a + offset + (d ? travel : -travel * 0.68);
          const p = polar(th, d ? 6.29 : 5.43, 0.68 + 0.14 * cos(time * 1.3 + i));
          petal.add(
            transform(
              ...p,
              th + (d ? 0.43 : -0.41),
              0.2 + 0.09 * sin(t * 3),
              0.42 * sin(t),
              0.88,
              1,
              0.22 + rise * 0.59,
            ),
            d ? z.obsidian : z.glass,
            d ? 3 : 2,
            d ? 0.21 : 0.064,
          );
          if (!d) shine(p, 1.49, z.accent, 0.144 * rise);
        }
      } else {
        const angle = a + travel * 0.69;
        const p = polar(angle, 5.68 + sin(t * 0.75) * 0.28, 0.75 + 0.22 * cos(t * 1.3));
        const m = transform(...p, angle + time * 0.48, 0.67 + sin(t) * 0.34, 0.56, 0.36);
        guard.add(m, nickel, 2);
        guardLine.add(compose(m, transform(0, 0.024, 0)), c, 2, 2.78, 3);
        crystal.add(compose(m, transform(0, 0, 0, time, 0.2, 0, 0.35, 0.67, 0.35)), c, 1, 0.81);
        shine(p, 1.06, c, 0.19 * rise);
        if (i % 2 === 0) {
          const q = polar(
            angle + TAU / 16,
            5.68 + sin((t + 7.113) * 0.75) * 0.28,
            0.75 + 0.22 * cos((t + 7.113) * 1.3),
          );
          box.add(stretch(p, q, 0.018), z.accent, 2, 1.68, 3);
        }
      }
    }
  }
  function buildStrata() {
    const z = g.colors;
    const shift = g.transition ? ease(1 - g.transition / 0.56) : 0;
    const spin = 0.095 * sin(g.time * 0.44) * (1 - shift);
    for (let layer = 0; layer < 4; layer++) {
      const step = max(0, layer - shift);
      const sy = [1, 0.73, 0.54, 0.415][layer],
        s = mix(sy, layer ? [1, 1, 0.73, 0.54][layer] : 1, shift);
      const y = -step * 0.89,
        offset = -step * 0.235;
      const base = transform(
        0,
        y,
        offset,
        turn(g.stage + layer) + (layer === 0 ? 0 : spin * (layer % 2 ? 1 : -1)),
        0,
        0,
        s,
        1,
        s,
      );
      for (let i = 0; i < COUNT; i++) {
        const a = i * STEP;
        const block = layer === 0 ? g.blocks[i] : g.next[i];
        if (block.hp <= 0) continue;
        const mat = layer <= 1 ? block.mat : layer === 2 ? (i % 5 ? 2 : 1) : i % 3 ? 3 : 2;
        const hot = layer === 0 ? block.heat : 0;
        const natural = dye(mat, g.zone);
        const dyeColor =
          layer === 0
            ? natural
            : tint(natural, layer > 1 ? 0x13233e : 0x12274c, clamp(step * 0.5, 0, 0.87));
        const color = hot ? tint(dyeColor, z.flare, hot * 0.45) : dyeColor;
        const matrix = compose(base, at(a, 0, -block.hit * 0.136));
        (layer === 0 || (layer === 1 && shift > 0.1) ? chunk : inset).add(
          matrix,
          color,
          mat,
          (mat === Material.Plasma ? 0.13 : 0) + hot * 0.64,
          layer < 2 ? 1 : 7,
          1 - block.hp / block.maxHP,
        );
        if (layer === 0) {
          const light = mat === Material.Plasma ? z.flare : mat === Material.Obsidian ? 0xbd59ff : z.accent;
          bar.add(matrix, light, 2, 2.1, 3);
          track.add(
            matrix,
            mat === Material.Porcelain ? nickel : light,
            2,
            mat === Material.Porcelain ? 0.13 : 0.95,
          );
          pad.add(compose(matrix, at(0, 3.447, 0.383)), iron, 2);
          blink.add(compose(matrix, at(0, 3.447, 0.39)), light, 2, 1.67, 3);
          if (mat === Material.Titanium || mat === Material.Obsidian) {
            for (const sign of [-1, 1]) latch.add(compose(matrix, at(0.098 * sign, 2.59, 0.391)), nickel);
          }
          if (mat === Material.Plasma) {
            const center = polar(segment(i, g.stage), 3.03, 0.95);
            shine(center, 1.2, z.flare, 0.38);
            shine(center, 0.63, 0xffeca1, 1.1, 9, 0.47, 0.24);
            crown.add(matrix, amber, 2, 0.17);
            jewel.add(
              compose(matrix, transform(0, 0.665, 3.03, g.time * 1.47, 0, 0.16, 0.23, 0.27, 0.23)),
              0xffbe16,
              4,
              0.97,
              6,
            );
          }
        } else if (layer === 1) {
          bar.add(matrix, z.edge, 2, 1.25, 3);
          if (mat === Material.Titanium) track.add(matrix, z.accent, 2, 0.71, 3);
        }
      }
    }
    for (let i = 0; i < 3; i++) {
      const r = [2.287, 1.65, 1.22][i],
        y = -0.43 - i * 0.89,
        zp = -0.235 * i;
      const glow = i === 2 ? z.flare : i === 1 ? z.edge : z.accent;
      thin.add(transform(0, y, zp, 0, 0, 0, r), glow, 2, 1.6, 3);
      conduit.add(transform(0, y - 0.094, zp, 0, 0, 0, r), nickel);
      hoop.add(transform(0, y - 0.178, zp, 0, 0, 0, r * 0.98), glow, 2, 1.8, 3);
      for (let k = 0; k < 8; k++) {
        lightStrip.add(
          transform(0, y - 0.15, zp, (k * TAU) / 8 + g.time * (i % 2 ? 0.32 : -0.24), 0, 0, r * 0.97),
          glow,
          2,
          0.94,
          3,
        );
      }
    }
    fan.add(transform(0, -2.67, -0.63, g.time * 0.42, 0, 0, 0.715), blueSteel);
    plasma.add(transform(0, -3.04, -0.87, -g.time * 0.27), 0xffffff, 2, 0, 2);
    shine([0, -2.75, -0.67], 2.12, z.flare, 0.42);
    shine([0, -2.32, -0.38], 1.47, 0xffbc45, 0.56, 9, 0.59, 0.16);
    // Three violet arcs contract into the melt at the same time as the
    // fragments. Their cadence follows the installed magnet strength.
    if (g.levels[3] && g.shards.length) {
      const speed = 0.83 + 0.052 * g.levels[3];
      for (let j = 0; j < 3; j++) {
        const t = (g.time * speed + j / 3) % 1;
        const r = 2.18 - t * 1.57;
        const y = -0.05 - t * 1.94;
        const a = g.time * 2.37 + (j * TAU) / 3;
        const strength = Math.sin(t * Math.PI) * clamp(g.shards.length / 38);
        fieldArc.add(transform(0, y, -t * 0.52, a, 0, 0, r, 1, r), 0xb174ff, 2, strength * 2.62, 3);
        const tip = polar(a + 1.52, r, y);
        tip[2] -= t * 0.52;
        shine(tip, 0.51, 0xc490ff, 1.52 * strength, 9, 0.51, a);
      }
    }
    for (let i = 0; i < 22; i++) {
      const t = (g.time * 0.34 + i * 0.095) % 1,
        r = 1.26 * (1 - t) + 0.32,
        a = g.time * 1.76 + i * 2.39996;
      const p = polar(a, r, -1.05 - t * 1.81);
      p[2] -= 0.6;
      shine(p, 0.056 + (i % 4) * 0.027, i % 2 ? z.accent : z.flare, 2.15, 9, 0.11);
    }
    for (let k = 0; k < 7; k++) {
      const r = 0.68 + k * 0.062;
      spiral.add(
        transform(0, -3.01 + k * 0.106, -0.88 + k * 0.025, g.time * (0.97 + k * 0.08) + k * 2.68, 0, 0, r),
        k % 2 ? z.flare : z.accent,
        2,
        0.75 + k * 0.14,
        3,
      );
    }
  }
  function debris() {
    const { time, colors: z } = g;
    for (const [angle, distance, t, ph, extra] of motes) {
      const down = t < 0.38;
      const r = down ? 1.82 - distance * 1.41 : 3.61 + 4.1 * distance;
      const a = angle + time * (down ? 0.88 + ph * 0.42 : 0.026 + ph * 0.075);
      const y = down
        ? 0.44 - ((t * 10 + time * (0.26 + extra * 0.47)) % 3.3)
        : -0.23 + ((t * 7 + time * (0.23 + ph * 0.28)) % 3.65);
      const s = (down ? 0.018 : 0.026) * (0.26 + ph) * (0.7 + 0.27 * sin(time * 3 + angle));
      const p = polar(a, r, y);
      if (down) p[2] -= 0.51;
      if (!low && extra > 0.55) {
        const c = extra > 0.73 ? z.flare : z.accent;
        shine(p, 0.051 + ph * 0.16, c, ph * 0.82 + 0.15, 9, 0.05 + ph * 0.2, ph * TAU);
      }
      star.add(
        transform(...p, a, time * 0.66, 0.33, s, s * (extra + 0.69), s),
        extra > 0.73 ? z.flare : extra > 0.39 ? z.accent : z.edge,
        2,
        down ? 1.55 : 1.15,
        3,
      );
    }
    for (const s of g.shards) {
      const color = dye(s.mat, s.zone);
      chips[s.part].add(
        transform(s.x, s.y, s.z, s.ay, s.ax, s.az, s.size),
        color,
        s.mat,
        0.23 * clamp(1 - s.life * 3),
      );
    }
    for (const p of g.sparks) {
      const n = p.life / p.max,
        size = 0.012 + 0.008 * n;
      if (!low || p.type === 0)
        shine(
          [p.x, p.y, p.z],
          0.17 + 0.11 * n,
          p.type === 2 ? z.accent : amber,
          0.62 * n,
          9,
          0.18 * n + 0.03,
          p.vx,
        );
      const trail = 0.024 * n;
      box.add(
        stretch([p.x, p.y, p.z], [p.x + p.vx * trail, p.y + p.vy * trail, p.z + p.vz * trail], size * n),
        [0xff610e, 0xffd677, z.accent, 0xfffabb][p.type],
        2,
        4 * n + 0.43,
        3,
      );
    }
  }
  let follow = 0,
    focus = 0,
    lastTime = 0;
  function paint(): Frame {
    renderer.resize();
    renderer.clear();
    const aspect = renderer.stats.width / renderer.stats.height;
    const span = max(10.02, 8.82 / aspect);
    const portrait = clamp((1 - aspect) * 2.1);
    const shake = g.shake * 0.046;
    const k = g.time;
    const tilt = 0.549 + 0.032 * portrait + 0.014 * sin(k * 0.7) + 0.014 * g.lean;
    const dist = 11.65 + portrait * 1.66;
    const eye: V = [
      0.15 * sin(k * 0.29) + g.lean * 0.34 + shake * sin(k * 127),
      cos(tilt) * dist,
      dist * sin(tilt),
    ];
    const dive = g.transition ? sin((Math.PI * g.transition) / 0.56) : 0;
    const target: V = [shake * cos(k * 108), -0.21 - 0.23 * dive + shake * sin(k * 131), -0.075];
    // Ease the view away from the depth display on the far side. A wider
    // field also keeps the near blades above the upgrade buttons.
    const dt = clamp(k - lastTime, 0, 0.08);
    lastTime = k;
    const near = cos(g.angle);
    const strength = (1 - portrait) * clamp((aspect - 1.03) * 2.2) * Number(g.started);
    focus = mix(focus, strength, 1 - Math.exp(-dt * 3.1));
    follow = mix(follow, near * strength, 1 - Math.exp(-dt * 5.2));
    const height = 0.072 + portrait * 0.02 + follow * 0.062 - focus * 0.026;
    vp = camera(eye, target, span * (1 + 0.065 * focus - 0.026 * g.shake - 0.039 * dive), aspect, height);
    const drill = g.position;
    buildDrill(drill);
    buildStrata();
    buildShaft();
    biome();
    debris();
    return {
      eye,
      vp,
      drill,
      accent: rgb(g.colors.accent),
      flare: rgb(g.colors.flare),
      time: g.time,
      flash: g.flash,
    };
  }
  const screen = (angle: number, r = ORBIT, y = 1) => project(vp, ...polar(angle, r, y));
  return { paint, screen };
}
