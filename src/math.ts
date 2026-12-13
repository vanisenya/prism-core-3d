export const TAU = Math.PI * 2;
export const { sin, cos, sqrt, atan2, abs, max, min, floor, PI, hypot, exp } = Math;
export const clamp = (x: number, low = 0, high = 1) => max(low, min(high, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
export const mod = (x: number, n: number) => ((x % n) + n) % n;
export const angleDelta = (a: number, b: number) => mod(a - b + PI, TAU) - PI;

export function random(seed: number) {
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
}
export function tint(a: number, b: number, t: number) {
  return (
    (mix(a >> 16, b >> 16, t) << 16) |
    (mix((a >> 8) & 255, (b >> 8) & 255, t) << 8) |
    mix(a & 255, b & 255, t)
  );
}
export type V = [number, number, number];
export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V, t: number): V => [a[0] * t, a[1] * t, a[2] * t];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: V): V => mul(a, 1 / (sqrt(dot(a, a)) || 1));
export const polar = (angle: number, r: number, y: number): V => [sin(angle) * r, y, cos(angle) * r];
export const perp = (n: V): V => unit(cross(abs(n[1]) < 0.94 ? [0, 1, 0] : [0, 0, 1], n));
export const average = (p: V[]): V => mul(p.reduce(add), 1 / p.length);

// Row-major 3x4 affine transforms stay in the instance layout all the way to GLSL.
export type Mat = number[];
export const id = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export function transform(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx): Mat {
  const a = cos(ry),
    b = sin(ry),
    c = cos(rx),
    d = sin(rx),
    e = cos(rz),
    f = sin(rz);
  return [
    (a * e + b * d * f) * sx,
    (b * d * e - a * f) * sy,
    b * c * sz,
    x,
    c * f * sx,
    c * e * sy,
    -d * sz,
    y,
    (a * d * f - b * e) * sx,
    (a * d * e + b * f) * sy,
    a * c * sz,
    z,
  ];
}
export function at(angle: number, r: number, y: number, sx = 1, sy = sx, sz = sx) {
  return transform(sin(angle) * r, y, cos(angle) * r, angle, 0, 0, sx, sy, sz);
}
export function compose(a: Mat, b: Mat): Mat {
  const m = Array<number>(12);
  for (let r = 0; r < 12; r += 4)
    for (let c = 0; c < 4; c++)
      m[r + c] = a[r] * b[c] + a[r + 1] * b[4 + c] + a[r + 2] * b[8 + c] + (c === 3 ? a[r + 3] : 0);
  return m;
}
export function point(m: Mat, p: V, w = 1): V {
  return [
    m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3] * w,
    m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7] * w,
    m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11] * w,
  ];
}

// Perspective and orthographic light projections use column-major uniforms.
export function camera(eye: V, target: V, span: number, aspect: number, offsetY = 0, ortho = false) {
  const z = unit(sub(eye, target)),
    x = unit(cross([0, 1, 0], z)),
    y = cross(z, x);
  const near = ortho ? 1 : 2,
    far = ortho ? 36 : 60;
  const sy = (2 / span) * (ortho ? 1 : hypot(...sub(eye, target))),
    sx = sy / aspect;
  const q = ortho ? -2 / (far - near) : -(far + near) / (far - near);
  const m = new Float32Array(16);
  for (let i = 0; i < 4; i++) {
    const h = i === 3 ? -dot(z, eye) : z[i];
    m[i * 4] = sx * (i === 3 ? -dot(x, eye) : x[i]);
    m[i * 4 + 1] = sy * (i === 3 ? -dot(y, eye) : y[i]) - h * offsetY;
    m[i * 4 + 2] = q * h + (i === 3 ? (ortho ? -(far + near) : -2 * far * near) / (far - near) : 0);
    m[i * 4 + 3] = ortho ? Number(i === 3) : -h;
  }
  return m;
}
export function project(m: Float32Array, x: number, y: number, z: number) {
  const d = m[3] * x + m[7] * y + m[11] * z + m[15];
  return [
    (1 + (m[0] * x + m[4] * y + m[8] * z + m[12]) / d) / 2,
    (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / d) / 2,
  ];
}
