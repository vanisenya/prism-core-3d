import {
  TAU,
  PI,
  abs,
  cos,
  sin,
  hypot,
  mix,
  clamp,
  min,
  max,
  random,
  add,
  sub,
  mul,
  dot,
  cross,
  unit,
  polar,
  perp,
  average,
  point,
  transform,
} from './math';
import type { V, Mat } from './math';

export const COUNT = 20;
export const STEP = TAU / COUNT;
export const ORBIT = 3.02;
export const HEIGHT = 0.78;
export const BAND = 1.31;

type Vertex = { p: V; n: V; t: V; u: number; v: number; ao: number };
export class Mesh {
  vertices: Vertex[] = [];
  indices: number[] = [];
  vert(p: V, n: V, u = 0, v = 0, t = perp(n), ao = 1) {
    return this.vertices.push({ p, n, t, u, v, ao }) - 1;
  }
  tri(a: number, b: number, c: number, normal?: V) {
    const v = this.vertices,
      p = v[a].p;
    const n = cross(sub(v[b].p, p), sub(v[c].p, p));
    if (dot(n, n) < 1e-17) return;
    if (dot(n, normal || v[a].n) < 0) this.indices.push(a, c, b);
    else this.indices.push(a, b, c);
  }
  quad(a: number, b: number, c: number, d: number) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  face(ps: V[], n: V, uvScale = 1) {
    const t = perp(n),
      b = cross(n, t);
    const base = this.vertices.length;
    for (const p of ps) this.vert(p, n, 0.5 + dot(p, t) * uvScale, 0.5 + dot(p, b) * uvScale, t);
    for (let i = 2; i < ps.length; i++) this.tri(base, base + i - 1, base + i);
    return this;
  }
  append(o: Mesh, m: Mat) {
    const offset = this.vertices.length;
    const inv = m.slice();
    for (let k = 0; k < 3; k++) {
      const len = m[k] ** 2 + m[4 + k] ** 2 + m[8 + k] ** 2;
      for (let j = k; j < 12; j += 4) inv[j] /= len || 1;
    }
    for (const v of o.vertices)
      this.vert(point(m, v.p), unit(point(inv, v.n, 0)), v.u, v.v, unit(point(m, v.t, 0)), v.ao);
    for (const i of o.indices) this.indices.push(i + offset);
    return this;
  }
  // Vertex32. Packed normal + cavity, tangent + handedness, UV.
  pack() {
    const data = new ArrayBuffer(this.vertices.length * 32),
      fp = new Float32Array(data),
      sn = new Int16Array(data),
      un = new Uint16Array(data);
    const short = (x: number) => Math.round(clamp(x, -1, 1) * 32767);
    this.vertices.forEach(({ p, n, t, u, v, ao }, i) => {
      const j = i * 16;
      fp.set(p, i * 8);
      for (let k = 0; k < 3; k++) {
        sn[j + 6 + k] = short(n[k]);
        sn[j + 10 + k] = short(t[k]);
      }
      sn[j + 9] = short(ao);
      sn[j + 13] = 32767;
      un[j + 14] = Math.round(clamp(u) * 65535);
      un[j + 15] = Math.round(clamp(v) * 65535);
    });
    if (this.vertices.length > 65535) throw Error('16-bit mesh overflow');
    const idx = new Uint16Array(this.indices);
    const lines = new Uint16Array(idx.length * 2);
    for (let i = 0; i < idx.length; i += 3) {
      lines[2 * i] = lines[2 * i + 5] = idx[i];
      lines[2 * i + 1] = lines[2 * i + 2] = idx[i + 1];
      lines[2 * i + 3] = lines[2 * i + 4] = idx[i + 2];
    }
    return { data, idx, lines };
  }
}

type Profile = [number, number][];
// Profiles run from the inner floor, up the outside, back down through the bore.
export function lathe(profile: Profile, sides = 72, arc = TAU, smooth = false): Mesh {
  const m = new Mesh(),
    len = profile.length;
  for (let i = 0; i < len - 1; i++) {
    const normal = (k: number): [number, number] => {
      const a = profile[k],
        b = profile[k + 1];
      return [b[1] - a[1], a[0] - b[0]];
    };
    const base = m.vertices.length;
    for (let s = 0; s <= sides; s++) {
      const f = s / sides,
        a = (f - 0.5) * arc;
      for (let j = 0; j < 2; j++) {
        const [r, y] = profile[i + j];
        let [nx, ny] = normal(i);
        if (smooth) {
          const [px, py] = normal((i + (j ? 1 : len - 2)) % (len - 1));
          nx += px;
          ny += py;
        }
        m.vert(polar(a, r, y), unit(polar(a, nx, ny)), f, (i + j) / (len - 1), [cos(a), 0, -sin(a)]);
      }
      if (s) {
        const q = base + (s - 1) * 2;
        m.quad(q, q + 2, q + 3, q + 1);
      }
    }
  }
  return m;
}
export function rim(r: number, tube: number, sides = 96, steps = 8, arc = TAU) {
  return lathe(
    Array.from({ length: steps + 1 }, (_, i) => [
      r + cos((TAU * i) / steps) * tube,
      sin((TAU * i) / steps) * tube,
    ]),
    sides,
    arc,
    true,
  );
}
export function band(ri: number, ro: number, y1: number, y2: number, bevel = 0, sides = 72, arc = TAU) {
  const b = min((ro - ri) * 0.48, (y2 - y1) * 0.48, bevel);
  return lathe(
    b
      ? [
          [ri + b, y1],
          [ro - b, y1],
          [ro, y1 + b],
          [ro, y2 - b],
          [ro - b, y2],
          [ri + b, y2],
          [ri, y2 - b],
          [ri, y1 + b],
          [ri + b, y1],
        ]
      : [
          [ri, y1],
          [ro, y1],
          [ro, y2],
          [ri, y2],
          [ri, y1],
        ],
    sides,
    arc,
  );
}

// Swept, beveled solid. At radius zero it produces a Cartesian panel. With
// radius > 0, develop the panel around the shaft and keep tangents continuous.
export function panel(w: number, h: number, d: number, b: number, r = 0, slices = 1): Mesh {
  const m = new Mesh();
  const map = (x: number, y: number, z: number): V => (r ? polar(x / r, r + z, y) : [x, y, z]);
  const rot = (x: number, n: V): V =>
    r ? [n[0] * cos(x / r) + n[2] * sin(x / r), n[1], n[2] * cos(x / r) - n[0] * sin(x / r)] : n;
  const profile: Profile = b
    ? [
        [b, -h / 2],
        [b * 0.26, -h / 2 + b * 0.32],
        [0, -h / 2 + b],
        [0, h / 2 - b],
        [b * 0.26, h / 2 - b * 0.32],
        [b, h / 2],
      ]
    : [
        [0, -h / 2],
        [0, h / 2],
      ];
  const contour = (off: number) => {
    const x = w / 2 - off,
      z = d / 2 - off,
      c = min(b * 0.68, x * 0.4, z * 0.4);
    const ar: Profile = [];
    for (let j = 0; j < 2; j++) {
      const sign = j ? -1 : 1;
      for (let i = 0; i <= slices; i++) ar.push([sign * mix(c - x, x - c, i / slices), -sign * z]);
      if (c) ar.push([sign * x, sign * (c - z)], [sign * x, sign * (z - c)]);
    }
    return ar;
  };
  for (let j = 1; j < profile.length; j++) {
    const [off1, y1] = profile[j - 1],
      [off2, y2] = profile[j];
    const a = contour(off1),
      c = contour(off2);
    for (let i = 0; i < a.length; i++) {
      const k = (i + 1) % a.length,
        dx = a[k][0] - a[i][0],
        dz = a[k][1] - a[i][1];
      const n = unit([dz * (y2 - y1), hypot(dx, dz) * (off2 - off1), -dx * (y2 - y1)]);
      const start = m.vertices.length;
      for (const [p, y, u] of [
        [a[i], y1, 0],
        [a[k], y1, 1],
        [c[k], y2, 1],
        [c[i], y2, 0],
      ] as const) {
        const [x, z] = p;
        m.vert(
          map(x, y, z),
          rot(x, n),
          (i + u) / a.length,
          y / h + 0.5,
          rot(x, unit([dx, 0, dz])),
          0.78 + 0.22 * (y / h + 0.5),
        );
      }
      m.quad(start, start + 1, start + 2, start + 3);
    }
  }
  for (const dir of [-1, 1]) {
    const ring = contour(b),
      n: V = [0, dir, 0];
    const v = (x: number, z: number) =>
      m.vert(map(x, (dir * h) / 2, z), n, x / w + 0.5, z / d + 0.5, rot(x, [1, 0, 0]));
    const mid = v(0, 0),
      start = m.vertices.length;
    for (const [x, z] of ring) v(x, z);
    for (let i = 0; i < ring.length; i++) m.tri(mid, start + i, start + ((i + 1) % ring.length));
  }
  return m;
}

// Follow the in-plane normal of a convex contour to cut a reflective chamfer.
export function blade(poly: Profile, h: number, b: number) {
  const m = new Mesh(),
    ctr = average(poly.map(([x, z]) => [x, 0, z]));
  const pts = (height: number, shrink: number) =>
    poly.map(([x, z]): V => [mix(x, ctr[0], shrink), height, mix(z, ctr[2], shrink)]);
  const top = pts(h, 0.17),
    mid = pts(h - b, 0),
    low = pts(-h + b, 0),
    bot = pts(-h, 0.17);
  m.face(top, [0, 1, 0]);
  m.face(bot, [0, -1, 0]);
  for (let i = 0; i < poly.length; i++) {
    const k = (i + 1) % poly.length;
    for (const [a, c] of [
      [top, mid],
      [mid, low],
      [low, bot],
    ]) {
      let n = unit(cross(sub(a[k], a[i]), sub(c[i], a[i])));
      if (dot(n, sub(a[i], ctr)) < 0) n = mul(n, -1);
      m.face([a[i], a[k], c[k], c[i]], n);
    }
  }
  return m;
}

// Surface Nets with edge interpolation and two gradient projection steps.
// Three sample densities share the same CSG field and only run during startup.
export function motor(res: number) {
  const m = new Mesh(),
    side = res + 1,
    pitch = side * side,
    length = side ** 3,
    h = 2.3 / res;
  const sdf = (x: number, y: number, z: number) => {
    const r = sqrt2(x, z);
    const u = abs(y) - 0.37,
      v = r - 0.86 + 0.065 * y;
    const cyl = min(max(u, v), 0) + sqrt2(max(u, 0), max(v, 0)) - 0.09;
    const groove = 0.082 - sqrt2(r - 0.942, y + 0.015);
    const hole = 0.468 - r;
    const a = Math.atan2(x, z),
      k = TAU / 8,
      da = a - Math.round(a / k) * k;
    const cut = 0.118 - sqrt2(cos(da) * r - 0.785, sin(da) * r);
    return max(cyl, groove, hole, cut);
  };
  function sqrt2(a: number, b: number) {
    return Math.sqrt(a * a + b * b);
  }
  const grad = (x: number, y: number, z: number): V => {
    const e = 0.001;
    return unit([
      sdf(x + e, y, z) - sdf(x - e, y, z),
      sdf(x, y + e, z) - sdf(x, y - e, z),
      sdf(x, y, z + e) - sdf(x, y, z - e),
    ]);
  };
  const f = new Float32Array(length),
    ids = new Int32Array(length).fill(-1);
  const stride = [1, side, pitch],
    offset = [0, 1, side, side + 1, pitch, pitch + 1, pitch + side, pitch + side + 1];
  const coord = (i: number) => i * h - 1.15;
  for (let z = 0; z < side; z++)
    for (let y = 0; y < side; y++)
      for (let x = 0; x < side; x++) f[z * pitch + y * side + x] = sdf(coord(x), coord(y), coord(z));
  for (let z = 0; z < res; z++)
    for (let y = 0; y < res; y++)
      for (let x = 0; x < res; x++) {
        const index = x + y * side + z * pitch;
        let mask = 0;
        for (let j = 0; j < 8; j++) if (f[index + offset[j]] < 0) mask |= 1 << j;
        if (!mask || mask === 255) continue;
        let sx = 0,
          sy = 0,
          sz = 0,
          count = 0;
        for (let j = 0; j < 8; j++)
          for (let axis = 0; axis < 3; axis++) {
            const bit = 1 << axis,
              k = j | bit;
            if (j === k || !(((mask >> j) ^ (mask >> k)) & 1)) continue;
            const a = f[index + offset[j]],
              b = f[index + offset[k]],
              t = a / (a - b);
            sx += (j & 1) + (axis === 0 ? t : 0);
            sy += ((j >> 1) & 1) + (axis === 1 ? t : 0);
            sz += (j >> 2) + (axis === 2 ? t : 0);
            count++;
          }
        let p: V = [coord(x + sx / count), coord(y + sy / count), coord(z + sz / count)];
        for (let j = 0; j < 2; j++) p = sub(p, mul(grad(...p), clamp(sdf(...p), -h * 0.45, h * 0.45)));
        const a = (ids[index] = m.vert(p, grad(...p), p[0] * 0.48 + 0.5, p[2] * 0.48 + 0.5));
        for (let j = 0; j < 3; j++) {
          if (!((mask ^ (mask >> (1 << j))) & 1)) continue;
          const k = stride[(j + 1) % 3],
            l = stride[(j + 2) % 3];
          const b = ids[index - k],
            c = ids[index - k - l],
            d = ids[index - l];
          if (min(b, c, d) >= 0) m.quad(a, b, c, d);
        }
      }
  return m;
}

export type Piece = { mesh: Mesh; center: V };
// Exact convex cells formed by clipping a block against its Voronoi bisectors.
// Each cell gets new cut faces, its own center of mass and a curved outer skin.
export function fracture(seed = 7127) {
  const w = ORBIT * STEP - 0.045,
    h = HEIGHT,
    d = BAND,
    rand = random(seed);
  const box: V[] = [];
  for (let i = 0; i < 8; i++)
    box.push([(i & 1 ? 1 : -1) * w * 0.5, (i & 2 ? 1 : -1) * h * 0.5, (i & 4 ? 1 : -1) * d * 0.5]);
  const seeds: V[] = Array.from({ length: 15 }, () => [
    (rand() - 0.5) * w,
    (rand() - 0.5) * h,
    (rand() - 0.5) * d,
  ]);
  return seeds.map(p => {
    let faces = [
      [0, 1, 3, 2],
      [4, 5, 7, 6],
      [0, 1, 5, 4],
      [2, 3, 7, 6],
      [0, 2, 6, 4],
      [1, 3, 7, 5],
    ].map(f => f.map(i => box[i]));
    for (const q of seeds) {
      if (q === p) continue;
      const n = unit(sub(q, p)),
        b = dot(mul(add(p, q), 0.5), n);
      const cap: V[] = [];
      faces = faces
        .map(poly => {
          const clipped: V[] = [];
          for (let i = 0; i < poly.length; i++) {
            const a = poly[i],
              c = poly[(i + 1) % poly.length],
              u = dot(a, n) - b,
              v = dot(c, n) - b;
            if (u <= 0) clipped.push(a);
            if (u > 0 !== v > 0) {
              const hit = add(a, mul(sub(c, a), u / (u - v)));
              clipped.push(hit);
              if (!cap.some(o => dot(sub(o, hit), sub(o, hit)) < 1e-11)) cap.push(hit);
            }
          }
          return clipped;
        })
        .filter(f => f.length >= 3);
      if (cap.length > 2) {
        const center = average(cap),
          t = perp(n),
          s = cross(n, t);
        const arg = (o: V) => Math.atan2(dot(sub(o, center), s), dot(sub(o, center), t));
        faces.push(cap.sort((a, b) => arg(a) - arg(b)));
      }
    }
    const mesh = new Mesh();
    const curved = faces.map(ps =>
      ps.map(v => sub(polar(v[0] / ORBIT, ORBIT + v[2], v[1]), [0, 0, ORBIT])),
    );
    const center = average(curved.flat());
    for (const face of curved) {
      const points = face.map(v => sub(v, center));
      let n = unit(cross(sub(points[1], points[0]), sub(points[2], points[0])));
      if (dot(n, points[0]) < 0) n = mul(n, -1);
      mesh.face(points, n);
    }
    return { mesh, center };
  });
}

export function gem(sides = 6) {
  const m = new Mesh();
  for (let i = 0; i < sides; i++) {
    const a = (TAU * i) / sides,
      b = a + TAU / sides;
    const base = polar(a, 1, 0.06),
      next = polar(b, 1, 0.06);
    for (const s of [-1, 1]) {
      const tri: V[] = [base, next, [0, s > 0 ? 1.35 : -1.5, 0]];
      let n = unit(cross(sub(next, base), sub(tri[2], base)));
      if (dot(n, base) < 0) n = mul(n, -1);
      m.face(tri, n, 0.3);
    }
  }
  return m;
}
export function repeat(
  mesh: Mesh,
  count: number,
  r: number,
  y: number,
  rotation = 0,
  start = 0,
  arc = TAU,
) {
  const m = new Mesh();
  for (let i = 0; i < count; i++) {
    const a = start + (arc * i) / count;
    m.append(mesh, transform(sin(a) * r, y, cos(a) * r, a + rotation));
  }
  return m;
}
export function billboard() {
  const m = new Mesh(),
    n: V = [0, 0, 1];
  for (const [x, y] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ])
    m.vert([x, y, 0], n, x * 0.5 + 0.5, y * 0.5 + 0.5, [1, 0, 0]);
  m.quad(0, 1, 2, 3);
  return m;
}
export function disk(r: number, steps = 80) {
  const m = new Mesh(),
    c = m.vert([0, 0, 0], [0, 1, 0], 0.5, 0.5);
  for (let i = 0; i <= steps; i++) {
    const a = (i * TAU) / steps;
    const v = m.vert(polar(a, r, 0), [0, 1, 0], 0.5 + 0.5 * sin(a), 0.5 + 0.5 * cos(a));
    if (i) m.tri(c, v - 1, v);
  }
  return m;
}
export function sphere(r: number, steps = 14) {
  return lathe(
    Array.from({ length: steps + 1 }, (_, i) => {
      const a = PI * (i / steps - 0.5);
      return [cos(a) * r, sin(a) * r];
    }),
    steps * 2,
    TAU,
    true,
  );
}

// Cubic sweep with a parallel-transport frame. Projecting the previous
// normal into the next tangent plane avoids flips at inflection points.
export function cable(path: V[], radius: number, steps = 12, sides = 7) {
  const mesh = new Mesh();
  let axis: V = [0, 1, 0],
    row = 0;
  for (let i = 0; i + 3 < path.length; i += 3) {
    const p = path.slice(i, i + 4);
    for (let j = i ? 1 : 0; j <= steps; j++, row++) {
      const t = j / steps,
        s = 1 - t;
      const mid = add(
        add(mul(p[0], s * s * s), mul(p[1], 3 * s * s * t)),
        add(mul(p[2], 3 * s * t * t), mul(p[3], t * t * t)),
      );
      const tangent = unit(
        add(mul(sub(p[1], p[0]), s * s), add(mul(sub(p[2], p[1]), 2 * s * t), mul(sub(p[3], p[2]), t * t))),
      );
      if (abs(dot(axis, tangent)) > 0.999) axis = perp(tangent);
      const ortho = unit(cross(tangent, axis));
      axis = unit(cross(ortho, tangent));
      for (let k = 0; k <= sides; k++) {
        const angle = (TAU * k) / sides,
          n = add(mul(axis, cos(angle)), mul(ortho, sin(angle)));
        const a = mesh.vert(
          add(mid, mul(n, radius)),
          n,
          (i + 3 * t) / (path.length - 1),
          k / sides,
          tangent,
        );
        const b = a - sides - 1;
        if (row && k) mesh.quad(b - 1, b, a, a - 1);
      }
    }
  }
  return mesh;
}
