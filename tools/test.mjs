import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { build } from 'esbuild';

process.chdir(resolve(import.meta.dirname, '..'));
const compiled = await build({
  stdin: {
    contents: ['game', 'math', 'geo_bake', 'graphics', 'synth']
      .map(s => "export * from './" + s + "'")
      .join('\n'),
    loader: 'ts',
    resolveDir: resolve('src'),
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
});
const {
  Game,
  ring,
  COUNT,
  STEP,
  BAND,
  ORBIT,
  HEIGHT,
  MAX_LEVEL,
  Governor,
  makeBank,
  RATE,
  cross,
  dot,
  sub,
  fracture,
  motor,
  panel,
  lathe,
  gem,
  distanceToCell,
} = await import(
  'data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].contents).toString('base64')
);
let assertions = 0;
function check(condition, msg) {
  assert.ok(condition, msg);
  assertions++;
}
function equal(left, right, msg) {
  assert.deepEqual(left, right, msg);
  assertions++;
}
function seconds(g, t, drive) {
  for (let i = 0; i < Math.round(t * 120); i++) {
    if (drive) drive(i);
    g.step(1 / 120);
  }
}

const entries = (await readdir('dist')).sort();
equal(entries, ['index.html', 'prism-core-3d.zip'], 'Distribution must only contain the deliverables');
const raw = await readFile('dist/index.html'),
  html = raw.toString();
const zip = (await stat('dist/prism-core-3d.zip')).size;
check(raw.length + zip <= 350000, 'Combined decimal KB budget');
check(
  !/<(?:script|img|audio|video|iframe|source)\b[^>]*\bsrc\s*=|@import\b|\b(?:fetch|XMLHttpRequest|WebSocket|importScripts)\s*\(/i.test(
    html,
  ),
  'Forbidden resource dependency',
);
const literals = html.match(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\x60[^\x60]*\x60/g) || [];
check(
  literals.every(s => !/[a-z0-9_-]+\.(?:png|mp3|hdr)\b/i.test(s)),
  'External media filename',
);
equal(html.match(/<script>/g)?.length, 1, 'One inline bundle');
const extracted = execFileSync('python3', [
  '-c',
  `import sys,zipfile
with zipfile.ZipFile("dist/prism-core-3d.zip") as z:
 assert z.namelist()==["index.html"] and not z.testzip()
 sys.stdout.buffer.write(z.read("index.html"))`,
]);
check(raw.equals(extracted), 'Archive contents');
console.log(
  'PASS offline package, SHA-256',
  createHash('sha256').update(raw).digest('hex'),
  raw.length,
  '+',
  zip,
  'bytes',
);

function validateMesh(m) {
  const packed = m.pack();
  equal(packed.data.byteLength, 32 * m.vertices.length, 'Vertex32 rows');
  equal(packed.idx.length, m.indices.length);
  equal(packed.lines.length, m.indices.length * 2);
  check(
    m.vertices.every(v => [...v.p, ...v.n, ...v.t, v.u, v.v].every(Number.isFinite)),
    'Finite geometry',
  );
  check(
    m.vertices.every(v => Math.abs(dot(v.n, v.n) - 1) < 0.001),
    'Unit normals',
  );
  check(
    m.indices.length > 0 &&
      m.indices.length % 3 === 0 &&
      m.indices.every(x => x >= 0 && x < m.vertices.length),
    'Valid indices',
  );
}
const sizes = [16, 32, 64].map(res => {
  const m = motor(res);
  validateMesh(m);
  return m.indices.length / 3;
});
check(sizes[0] < sizes[1] && sizes[1] < sizes[2], 'LOD order');
validateMesh(panel(ORBIT * STEP - 0.046, HEIGHT, BAND, 0.07, ORBIT, 7));
validateMesh(gem());
validateMesh(
  lathe([
    [0, 0],
    [2, 0],
    [2, 0.4],
    [0, 0.4],
  ]),
);
const parts = fracture();
equal(parts.length, 15, 'Fracture cell count');
let vol = 0;
for (const { mesh, center } of parts) {
  validateMesh(mesh);
  check(center.every(Number.isFinite));
  const v = mesh.vertices,
    idx = mesh.indices;
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = idx.slice(i, i + 3).map(k => v[k].p);
    const q = dot(a, cross(sub(b, a), sub(c, a))) / 6;
    vol += q;
  }
}
const expected = (ORBIT * STEP - 0.045) * HEIGHT * BAND;
check(Math.abs(vol / expected - 1) < 0.032, 'Cell partition conserves block volume');
equal(distanceToCell(ORBIT, 0, 0), 0);
check(distanceToCell(1, 0, 0) > 1);
check(distanceToCell(ORBIT, 0, STEP) > 0.4);
check(distanceToCell(ORBIT, 1.2, 0) > 0.8);
console.log('PASS Surface Nets', sizes, 'and Voronoi partition', vol.toFixed(4), 'of', expected.toFixed(4));
for (let i = 0; i < 35; i++) {
  const layer = ring(i);
  equal(layer.length, COUNT);
  equal(layer, ring(i));
  equal(new Set(layer.map(b => b.mat)).size, 5);
  check(layer.every(b => b.hp >= 1 && b.hp === b.maxHP));
}
const g = new Game();
g.cells = parts.map(p => p.center);
seconds(g, 2);
equal(g.depth, 0);
equal(g.coins, 0);
g.press();
equal(g.depth, 0.5);
equal(g.shards.length, 15);
equal(g.hits, 1);
check(g.coins > 0);
check(!g.purchase(2) && !g.purchase(-1));
g.release();
seconds(g, 2.5);
equal(g.combo, 1);
equal(g.chain, 0);
equal(g.shards.length, 0);
equal(g.sparks.length, 0);
const last = g.depth;
for (let j = 0; j < 10; j++) {
  g.press();
  g.release();
  seconds(g, 0.48);
}
check(g.depth > last + 2, 'Repeated taps find intact blocks');
const still = JSON.stringify(g);
g.paused = true;
g.press();
g.drag(1);
check(!g.purchase(0));
seconds(g, 1);
g.paused = false;
equal(JSON.stringify(g), still, 'Pause does not mutate simulation');
const hold = new Game(),
  active = new Game(),
  frantic = new Game();
for (const play of [hold, active, frantic]) play.press();
seconds(hold, 18);
seconds(frantic, 18, i => {
  if (i % 64 < 35) frantic.drag((Math.floor(i / 64) % 2 ? 1 : -1) * 0.16);
});
seconds(active, 18, i => {
  if (i % 3 === 0) active.drag(0.124);
});
check(frantic.depth > 15, 'Reverse-swipe regression');
check(active.depth > hold.depth * 1.3, 'Swinging beats passive hold');
const run = new Game(),
  awards = new Set(),
  events = new Set();
run.cells = parts.map(p => p.center);
run.onEvent = e => {
  events.add(e.type);
  if (e.type === 'break') check(e.value > 0 && e.value % run.combo === 0, 'Exact combo payout');
  if (e.type === 'zone') {
    equal(run.depth, e.value * 50);
    awards.add(run.colors.name);
  }
};
run.press();
let spent = 0,
  oldDepth = 0,
  peakDebris = 0,
  peakSparks = 0;
seconds(run, 66, i => {
  if (i % 3 === 0) run.drag(0.146);
  if (i % 120 === 0) {
    for (const k of [1, 0, 2, 3]) {
      const cost = run.price(k);
      if (run.purchase(k)) spent += cost;
    }
  }
  check(
    run.depth >= oldDepth && Number.isFinite(run.angle) && run.coins >= 0,
    'Monotone descent and finite angle',
  );
  oldDepth = run.depth;
  peakDebris = Math.max(peakDebris, run.shards.length);
  peakSparks = Math.max(peakSparks, run.sparks.length);
});
check(peakDebris < 350 && peakSparks < 480, 'Bounded debris');
check(
  run.levels.every(l => l === MAX_LEVEL),
  'Reachable upgrades',
);
for (let i = 0; i < 4; i++) check(!run.purchase(i), 'Upgrade cap');
equal(run.earned, spent + run.coins, 'Shard ledger');
for (const e of ['upgrade', 'break', 'zone', 'collapse', 'max', 'laser'])
  check(events.has(e), e + ' event');
equal(awards.size, 5, 'All biomes, including loop');
run.release();
seconds(run, 3);
equal(run.shards.length, 0);
console.log(
  'PASS holds, rapid reversal, steering, upgrades, laser, combo, economy, 5 zones. Peak shards/sparks',
  peakDebris,
  peakSparks,
);
const a = new Governor();
for (let i = 0; i < 59; i++) a.update(19, 1 / 60);
equal(a.scale, 1);
a.update(19, 1 / 60);
equal(a.scale, 0.92);
for (let i = 0; i < 500; i++) a.update(21, 1 / 60);
equal(a.scale, 0.5);
for (let i = 0; i < 179; i++) a.update(8, 1 / 60);
equal(a.scale, 0.5);
for (let i = 0; i < 2500; i++) a.update(8, 1 / 60);
equal(a.scale, 1);
console.log('PASS governor hysteresis, floor and recovery');
const { bank, ir } = makeBank();
equal(RATE, 48000);
const sounds = Object.values(bank).concat(ir);
for (const a of sounds) {
  const rms = Math.sqrt(a.reduce((x, y) => x + y * y, 0) / a.length);
  check(a.every(v => Number.isFinite(v) && Math.abs(v) <= 1.01) && rms > 0.001, 'Nonempty bounded PCM');
}
equal(new Set(sounds.map(a => createHash('sha256').update(a).digest('hex'))).size, sounds.length);
console.log('PASS distinct PCM buffers and stereo reverb at', RATE, 'Hz.');
console.log('PASS', assertions, 'assertions');
