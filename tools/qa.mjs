import { headroom, launch, root, tmp } from './browser.mjs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { devices } from 'playwright-core';

const online = 'http://127.0.0.1:8797/';
const local = pathToFileURL(join(root, 'dist/index.html')).href;
const raw = await readFile(join(root, 'dist/index.html'));
const zip = await readFile(join(root, 'dist/prism-core-3d.zip'));
const sha = b => createHash('sha256').update(b).digest('hex');
const destination = process.argv.includes('--publish') ? join(root, 'qa') : join(tmp, 'qa');
await mkdir(destination, { recursive: true });
const trials = [],
  issues = [];
const cases = [
  { id: 'desktop', w: 1440, h: 900, mode: 'play' },
  { id: 'mobile', w: 390, h: 844, touch: true, dpr: 3, mode: 'touch' },
  { id: 'landscape', w: 800, h: 450, touch: true, dpr: 2, mode: 'touch' },
  { id: 'offline', w: 1280, h: 800, url: local, mode: 'play' },
  { id: 'first-input', w: 390, h: 844, touch: true, dpr: 3, slow: 4, mode: 'early' },
  { id: 'governor', w: 1024, h: 576, dpr: 2, mode: 'scale' },
  { id: 'chromebook', w: 1280, h: 720, slow: 4, mode: 'perf' },
  { id: '4k', w: 3840, h: 2160, mode: 'perf' },
  { id: 'webkit-phone', w: 390, h: 844, touch: true, dpr: 3, webkit: true, url: local, mode: 'tap' },
  { id: 'webkit-landscape', w: 800, h: 450, touch: true, dpr: 2, webkit: true, mode: 'tap' },
  { id: 'webkit-mac', w: 1440, h: 900, webkit: true, mode: 'play' },
  { id: 'lifecycle', w: 1200, h: 760, mode: 'lifecycle' },
  { id: 'zones', w: 1440, h: 900, mode: 'zones' },
  { id: 'layout', w: 390, h: 844, mode: 'layout' },
  { id: 'fallback', w: 1024, h: 768, url: online + '?gpu', mode: 'fallback' },
  { id: 'gpu-decline', w: 1216, h: 720, url: online, mode: 'decline' },
  { id: 'gpu-desktop', w: 1440, h: 900, url: online, mode: 'play', gpu: true },
  { id: 'gpu-webkit-mac', w: 1440, h: 900, webkit: true, url: online, mode: 'play', gpu: true },
  { id: 'gpu-mobile', w: 390, h: 844, touch: true, dpr: 3, mode: 'touch', gpu: true },
  { id: 'gpu-landscape', w: 800, h: 450, touch: true, dpr: 2, mode: 'touch', gpu: true },
  { id: 'gpu-chromebook', w: 1280, h: 720, slow: 4, mode: 'perf', gpu: true },
  { id: 'gpu-4k', w: 3840, h: 2160, url: online, mode: 'perf', gpu: true },
  { id: 'gpu-webkit', w: 390, h: 844, touch: true, dpr: 3, webkit: true, mode: 'tap', gpu: true },
  { id: 'gpu-loss', w: 1280, h: 720, url: online, mode: 'gpu-loss', gpu: true },
];
const plan = process.argv.slice(2).filter(x => !x.startsWith('--'));
const profiles = cases.filter(x => !plan.length || plan.includes(x.id));
assert(profiles.length > 0, 'Unknown QA case');
const state = p => p.evaluate(() => window.prism.inspect());
const waitFor = (p, key, value, timeout = 4800) =>
  p.waitForFunction(([key, value]) => window.prism.inspect()[key] >= value, [key, value], { timeout });
const capture = (p, name) =>
  p.screenshot({ path: join(destination, name + '.jpg'), quality: 96, type: 'jpeg' });
const num = x => Math.round(x * 100) / 100;
async function checkLayout(p) {
  const mistakes = await p.evaluate(() => {
    const q = s => document.querySelector(s);
    const rect = s => q(s).getBoundingClientRect();
    const boxes = ['#brand', '#dev', '#status', '#combo', '#toolbar', '#rack'];
    if (!q('#readout').hidden) boxes.push('#readout');
    const problems = [];
    const hits = (a, b) =>
      Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1 &&
      Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1;
    for (const [i, k] of boxes.entries()) {
      const r = rect(k);
      if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5)
        problems.push(k + ' clipped');
      for (const l of boxes.slice(i + 1)) if (hits(r, rect(l))) problems.push(k + ' collides with ' + l);
    }
    for (const k of ['#depth', '#zone'])
      for (const l of ['#dev', '#brand', '#combo', '#toolbar']) {
        if (hits(rect(k), rect(l))) problems.push(k + ' text collides with ' + l);
      }
    for (const b of document.querySelectorAll('.up')) {
      const r = b.getBoundingClientRect(),
        name = b.querySelector('.name').getBoundingClientRect();
      if (r.height < 43 || name.right > r.right || name.left < r.left)
        problems.push(b.innerText + ' overflow');
      const plus = b.querySelector('.plus').getBoundingClientRect();
      const lv = b.querySelector('.tier').getBoundingClientRect();
      if (hits(lv, plus)) problems.push('Price/level overlap ' + b.innerText);
      if (document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('button') !== b)
        problems.push('Blocked ' + b.innerText);
    }
    return problems;
  });
  assert.deepEqual(mistakes, [], 'HUD placement');
}
// Exercise the real HUD with values wider than a short run can earn.
// This test is isolated from gameplay and time measurements.
async function longRunLayout(p) {
  const sizes = [
    [320, 568],
    [360, 760],
    [375, 667],
    [390, 844],
    [414, 896],
    [430, 932],
    [480, 320],
    [568, 320],
    [667, 375],
    [734, 390],
    [768, 1024],
    [800, 450],
    [844, 390],
    [844, 710],
    [1040, 630],
    [1180, 650],
    [1280, 720],
    [1366, 768],
    [1440, 900],
    [1920, 1080],
    [3840, 2160],
  ];
  await p.evaluate(() => {
    const q = s => document.querySelector(s);
    q('#money').textContent = '988.9k';
    for (const e of document.querySelectorAll('.cost')) e.textContent = '5,982';
    q('#depth').classList.add('long');
    q('#depth svg').setAttribute('viewBox', '0 0 55.9 14.24');
    q('#zone').innerHTML = '<strong>157</strong><b>/</b>Event Horizon';
  });
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    try {
      await checkLayout(p);
      await p.evaluate(() => document.querySelector('#dev').click());
      await checkLayout(p);
      await p.evaluate(() => document.querySelector('#dev').click());
    } catch (e) {
      throw Error(width + 'x' + height + ' ' + e);
    }
  }
  return sizes.length * 2;
}
async function frames(p, ms) {
  const result = await p.evaluate(
    ms =>
      new Promise(resolve => {
        let first, prior, firstFrame;
        const times = [];
        function run(t) {
          first ??= t;
          firstFrame ??= window.prism.inspect().frame;
          if (prior !== undefined) times.push(t - prior);
          prior = t;
          if (t - first < ms) {
            requestAnimationFrame(run);
            return;
          }
          const sorted = [...times].sort((a, b) => a - b);
          const read = q => sorted[Math.floor(q * (sorted.length - 1))];
          const state = window.prism.inspect();
          const count = state.frame - firstFrame;
          resolve({
            fps: (count * 1000) / (t - first),
            count,
            callbacks: times.length,
            span: t - first,
            p50: read(0.5),
            p95: read(0.95),
            p99: read(0.99),
            worst: read(1),
            gpu: state.gpu,
            draws: state.calls,
            triangles: state.triangles,
            scale: state.scale,
            depth: state.depth,
          });
        }
        requestAnimationFrame(run);
      }),
    ms,
  );
  return Object.fromEntries(Object.entries(result).map(([k, v]) => [k, num(v)]));
}
async function touchPlay(p, cdp, profile, stats) {
  const { w, h, id } = profile;
  const send = (type, x) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: x == null ? [] : [{ x: Math.round(x * w), y: Math.round(0.5 * h), id: 1 }],
    });
  await send('touchStart', 0.19);
  await waitFor(p, 'hits', 1);
  await p.waitForTimeout(95);
  const early = await state(p);
  assert(early.holding && early.shards > 0, 'Live touch contact');
  for (let k = 1; k <= 15; k++) {
    await send('touchMove', 0.19 + k * 0.038);
    await p.waitForTimeout(31);
  }
  await p.waitForTimeout(124);
  const forward = await state(p);
  assert(forward.angle > early.angle + 0.59, 'Touch right');
  await capture(p, id + '-action');
  for (let k = 1; k <= 17; k++) {
    await send('touchMove', 0.76 - k * 0.035);
    await p.waitForTimeout(32);
  }
  await p.waitForTimeout(65);
  const reverse = await state(p);
  assert(reverse.omega < -0.2, 'Touch left');
  await send('touchEnd');
  assert.equal((await state(p)).holding, false);
  await p.locator('.up').first().tap();
  await p.waitForFunction(() => window.prism.inspect().levels[0] > 0);
  const s = await state(p);
  stats.touch = { hits: s.hits, depth: s.depth, spinLevel: s.levels[0], rate: s.rate };
  assert.equal(s.rate, 48000);
  await send('touchStart', 0.5);
  await send('touchCancel');
  assert.equal((await state(p)).holding, false);
  await p.locator('#dev').tap();
  await checkLayout(p);
  await p.locator('#wire').tap();
  await p.waitForTimeout(330);
  assert((await state(p)).lines > 0);
  if (id === 'mobile') await capture(p, 'mobile-wireframe');
  await p.locator('#wire').tap();
  await p.locator('#dev').tap();
  await p.locator('#pause').tap();
  assert((await state(p)).paused);
  await p.locator('#resume').tap();
  assert(!(await state(p)).paused);
  await p.setViewportSize({ width: h, height: w });
  await p.waitForTimeout(200);
  await checkLayout(p);
}
async function audioLevel(p) {
  return p.evaluate(() => {
    const node = window.probe;
    if (!node) return 0;
    const a = new Float32Array(node.fftSize);
    node.getFloatTimeDomainData(a);
    return Math.sqrt(a.reduce((sum, n) => sum + n * n, 0) / a.length);
  });
}
async function play(p, profile, stats) {
  const { w, h, id } = profile;
  await p.mouse.move(0.27 * w, 0.47 * h);
  const start = Date.now();
  await p.mouse.down();
  await waitFor(p, 'hits', 1);
  const contact = await state(p);
  stats.pressToHitMs = Date.now() - start;
  assert(contact.depth > 0 && contact.shards > 0);
  await p.mouse.move(w * 0.72, 0.47 * h, { steps: 17 });
  await p.waitForTimeout(447);
  const active = await state(p);
  assert(active.angle > contact.angle + 0.51 && active.hits > 2, 'Mouse drag');
  if (id === 'desktop') await capture(p, 'desktop-action');
  await p.waitForTimeout(190);
  await p.mouse.up();
  assert(!(await state(p)).holding);
  await p.waitForFunction(() => window.prism.inspect().audio === 'running', null, { timeout: 2500 });
  const s = await state(p);
  assert(s.hits > 3 && s.rate === 48000 && s.voices > 0, 'Sound and shatters');
  await p.waitForTimeout(90);
  stats.audioRms = await audioLevel(p);
  assert(stats.audioRms > 1e-5, 'Nonzero master signal');
  await p.locator('#sound').click();
  await p.waitForTimeout(220);
  assert((await state(p)).muted);
  const muted = await audioLevel(p);
  assert(muted < 1e-4, 'Muted RMS ' + muted);
  await p.locator('#sound').click();
  assert(!(await state(p)).muted);
  await p.keyboard.down('ArrowRight');
  await waitFor(p, 'coins', 115, 8200);
  await p.keyboard.up('ArrowRight');
  for (let i = 0; i < 4; i++) await p.locator('[data-up="' + i + '"]').click();
  const upgraded = await state(p);
  assert.deepEqual(upgraded.levels, [1, 1, 1, 1]);
  assert.equal(upgraded.earned - upgraded.coins, 92);
  stats.levels = upgraded.levels;
  if (id === 'desktop') await p.waitForTimeout(1050);
  await p.locator('#dev').click();
  assert(await p.locator('#readout').isVisible());
  assert.equal(await p.locator('#metric0').textContent(), (raw.length / 1000).toFixed(1) + ' KB');
  await p.locator('#wire').click();
  await p.waitForTimeout(310);
  const wired = await state(p);
  assert(wired.wire && wired.lines > 1000 && upgraded.lines === 0, 'Wireframe changes mesh primitive');
  assert.equal(await p.locator('#label5').textContent(), 'Lines');
  assert.equal(await p.locator('#label8').textContent(), 'Triangles');
  const numLines = Number((await p.locator('#metric5').textContent()).replaceAll(',', ''));
  assert(numLines > 1000, 'Visible edge count');
  if (id === 'desktop') {
    assert.equal(numLines, wired.lines, 'Stable scene line count');
    await capture(p, 'wireframe');
  }
  await p.locator('#wire').click();
  await p.waitForTimeout(330);
  assert(!(await state(p)).wire);
  assert.equal(await p.locator('#label5').textContent(), 'Triangles');
  assert.equal(await p.locator('#label8').textContent(), 'Graphics');
  if (id === 'desktop') await capture(p, 'dev-hud');
  await p.locator('#dev').click();
  await p.locator('#pause').click();
  const paused = await state(p);
  assert(paused.paused && paused.muted);
  await p.waitForTimeout(180);
  assert.equal((await state(p)).angle, paused.angle);
  await p.locator('#resume').click();
  assert(!(await state(p)).paused);
  await p.keyboard.press('Escape');
  await p.locator('#restart').click();
  const reset = await state(p);
  assert(reset.depth === 0 && reset.coins === 0 && !reset.started && reset.levels.every(x => x === 0));
  await checkLayout(p);
}

async function exercise(profile) {
  const {
    id,
    w,
    h,
    dpr = 1,
    slow,
    mode,
    webkit,
    touch,
    gpu = false,
    url = gpu ? online + '?gpu' : touch || slow ? online : online + '?gl',
  } = profile;
  const ambientGPU = await headroom();
  const browser = await launch(
    webkit ? 'webkit' : 'chromium',
    slow ? ['--disable-gpu-shader-disk-cache'] : [],
  );
  const resource = [],
    errors = [],
    warnings = [];
  let p;
  try {
    const ctx = await browser.newContext({
      viewport: { width: w, height: h },
      deviceScaleFactor: dpr,
      hasTouch: !!touch,
      isMobile: !!touch,
      ...(webkit && touch ? { userAgent: devices['iPhone 14'].userAgent } : {}),
      serviceWorkers: 'block',
    });
    p = await ctx.newPage();
    p.setDefaultTimeout(4500);
    p.on('request', r => resource.push(r.url()));
    p.on('pageerror', e => errors.push(String(e).slice(0, 320)));
    p.on('console', m => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 320));
      if (m.type() === 'warning') warnings.push(m.text().slice(0, 320));
    });
    const cdp = webkit ? null : await ctx.newCDPSession(p);
    if (slow) await cdp.send('Emulation.setCPUThrottlingRate', { rate: slow });
    await p.addInitScript(
      ({ slow, mode }) => {
        if (mode === 'early') {
          document.addEventListener(
            'pointerdown',
            e => {
              window.firstPress = {
                beforeFrame: !document.body.dataset.ready,
                at: performance.now(),
                trusted: e.isTrusted,
              };
            },
            { capture: true, once: true },
          );
        }
        // Synthetic overload is used only to exercise viewport hysteresis.
        // Timed profiles always use the real timer implementation.
        if (mode === 'scale') {
          const gl = WebGL2RenderingContext.prototype;
          const query = gl.getQueryParameter,
            allocate = gl.texStorage2D;
          window.targetMs = 24;
          window.allocations = 0;
          gl.getQueryParameter = function (q, k) {
            return k === this.QUERY_RESULT ? window.targetMs * 1e6 : query.call(this, q, k);
          };
          gl.texStorage2D = function (...args) {
            window.allocations++;
            return allocate.apply(this, args);
          };
        }
        if (mode === 'decline')
          Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => null } });
        if (typeof GPUAdapter !== 'undefined') {
          const request = GPUAdapter.prototype.requestDevice;
          GPUAdapter.prototype.requestDevice = async function (...args) {
            const device = await request.apply(this, args);
            device.addEventListener('uncapturederror', e => console.error(e.error.message));
            if (mode === 'gpu-loss') window.loseDevice = () => device.destroy();
            return device;
          };
        }
        if (slow) {
          Object.defineProperty(navigator, 'deviceMemory', { get: () => 4, configurable: true });
          Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 4, configurable: true });
        }
        if (mode === 'fallback') {
          Object.defineProperty(navigator, 'gpu', { value: undefined });
          const native = WebGL2RenderingContext.prototype.getExtension;
          WebGL2RenderingContext.prototype.getExtension = function (key) {
            if (/color_buffer_(half_)?float|disjoint_timer/.test(key)) return null;
            return native.call(this, key);
          };
        }
        const nativeConnect = AudioNode.prototype.connect;
        AudioNode.prototype.connect = function (...args) {
          if (args[0] === this.context.destination) {
            const meter = (window.probe = this.context.createAnalyser());
            meter.fftSize = 4096;
            nativeConnect.call(this, meter);
          }
          return nativeConnect.apply(this, args);
        };
      },
      { slow, mode },
    );
    await p.goto(url, { waitUntil: 'load' });
    if (mode === 'early') await p.touchscreen.tap(w * 0.52, h * 0.48);
    await p.waitForFunction(() => document.body.dataset.ready === 'true', null, { timeout: 9000 });
    const readyMs = await p.evaluate(() => performance.now());
    const startup = await state(p);
    const stats = {
      id,
      ambientGPU,
      engine: (webkit ? 'WebKit ' : 'Chromium ') + browser.version(),
      source: url === local ? 'file' : 'http',
      selector: new URL(url).search || 'automatic',
      css: [w, h],
      dpr,
      backend: startup.backend,
      output: [startup.width, startup.height],
      pipelineMs: num(startup.compile),
      bootMs: num(startup.boot),
      bakeMs: num(startup.bake),
      readyMs: num(readyMs),
      tier: startup.tier,
      samples: startup.samples,
      hdr: startup.hdr,
      scale: num(startup.scale),
      bytes: startup.bytes,
    };
    await checkLayout(p);
    assert.equal(
      startup.backend,
      gpu ? 'WebGPU' : 'WebGL2',
      startup.fallbackReason || 'Unexpected renderer',
    );
    if (mode === 'decline') assert.match(startup.fallbackReason, /WebGPU adapter unavailable/);
    else assert.equal(startup.fallbackReason, '');
    assert.equal(startup.bytes, raw.length);
    if (mode === 'early') {
      stats.press = await p.evaluate(() => window.firstPress);
      assert(
        stats.press.trusted && stats.press.at < 1500 && startup.started && startup.hits >= 1,
        'Immediate tap produced a hit',
      );
      await p.waitForFunction(() => window.prism.inspect().audio === 'running');
      assert.equal((await state(p)).rate, 48000);
    } else {
      assert.equal(startup.audio, 'locked');
      assert.equal(startup.depth, 0);
    }
    assert(startup.calls > 10 && startup.triangles > 1000);
    assert(startup.boot < 1500 && readyMs < 1500, 'Time to first frame');
    assert(
      startup.bake > 0 && startup.bake < 300,
      'Expected GPU bake under 300 ms. Measured ' + startup.bake,
    );
    await p.waitForTimeout(430);
    if (['desktop', 'mobile', 'landscape', '4k', 'gpu-desktop'].includes(id)) await capture(p, id);
    if (mode === 'play') await play(p, profile, stats);
    if (mode === 'touch') await touchPlay(p, cdp, profile, stats);
    if (mode === 'tap') {
      await p.touchscreen.tap(w * 0.42, h * 0.56);
      await waitFor(p, 'hits', 1);
      await p.waitForTimeout(250);
      const s = await state(p);
      stats.tap = { depth: s.depth, rate: s.rate, audio: s.audio };
      assert(s.depth > 0 && s.rate === 48000 && s.audio === 'running', 'WebKit touch and sound');
      await p.locator('#sound').tap();
      assert((await state(p)).muted);
      await p.locator('#sound').tap();
      assert(!(await state(p)).muted);
      await p.locator('#dev').tap();
      await p.locator('#wire').tap();
      assert((await state(p)).wire);
      await p.locator('#wire').tap();
      await p.locator('#dev').tap();
    }
    if (mode === 'scale') {
      assert.deepEqual(stats.output, [2048, 1152]);
      const start = await p.evaluate(() => window.allocations);
      await p.waitForFunction(() => window.prism.inspect().scale <= 0.51, null, { timeout: 11000 });
      stats.low = (await state(p)).scale;
      await p.mouse.click(w * 0.4, h * 0.53);
      assert((await state(p)).shards > 0, 'Downscaled interaction');
      await p.evaluate(() => {
        window.targetMs = 5;
      });
      await p.waitForFunction(() => window.prism.inspect().scale > 0.54, null, { timeout: 8000 });
      stats.rebound = (await state(p)).scale;
      assert.equal(
        await p.evaluate(() => window.allocations),
        start,
        'Fixed storage survived dynamic resolution changes',
      );
      stats.allocationsDuringPlay = 0;
    }
    if (mode === 'perf') {
      if (slow) {
        assert.equal(startup.tier, 0);
        stats.cpuRate = slow;
        stats.memoryHintGB = 4;
      } else {
        assert.deepEqual(stats.output, [3840, 2160]);
        assert.equal(startup.scale, 1);
      }
      await p.keyboard.down('ArrowRight');
      await p.waitForTimeout(1000);
      stats.performance = await frames(p, 5400);
      assert(
        stats.performance.depth > 5 && stats.performance.count > 0,
        'Active gameplay during benchmark',
      );
      assert.equal(
        stats.performance.count,
        stats.performance.callbacks,
        'Gameplay rendered every sampled frame',
      );
      await p.keyboard.up('ArrowRight');
      if (slow) assert(stats.performance.fps >= 60, 'Proxy below 60 FPS');
    }
    if (mode === 'zones') {
      await p.keyboard.down('ArrowRight');
      for (let i = 1; i <= 4; i++) {
        await waitFor(p, 'depth', 50 * i, 28000);
        await p.waitForTimeout(370);
        const s = await state(p);
        assert.equal(s.zone, i);
        for (const k of [1, 2, 3, 4]) await p.keyboard.press(String(k));
        await p.waitForTimeout(1020);
        await capture(p, 'zone-' + i);
        await checkLayout(p);
      }
      await p.keyboard.up('ArrowRight');
      stats.descended = (await state(p)).depth;
    }
    if (mode === 'lifecycle') {
      await p.keyboard.down('ArrowRight');
      await p.waitForTimeout(440);
      await p.keyboard.up('ArrowRight');
      await p.evaluate(() => window.prism.host(true, false));
      assert((await state(p)).muted);
      await p.evaluate(() => window.prism.host(false, true));
      const pre = await state(p);
      assert(pre.muted);
      await p.keyboard.press('1');
      await p.keyboard.press('p');
      assert.deepEqual((await state(p)).levels, pre.levels);
      assert.equal((await state(p)).paused, false);
      await p.waitForTimeout(180);
      assert.equal((await state(p)).angle, pre.angle);
      await p.evaluate(() => window.prism.host(false, false));
      assert(!(await state(p)).muted);
      await p.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await p.waitForTimeout(110);
      const hidden = await state(p);
      assert(hidden.muted);
      await p.waitForTimeout(140);
      assert.equal((await state(p)).frame, hidden.frame, 'Hidden page parked');
      await p.evaluate(() => {
        delete document.hidden;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      assert(!(await state(p)).muted);
      stats.visibilityGate = true;
      await p.evaluate(() => {
        const gl = document.querySelector('canvas').getContext('webgl2');
        const ext = gl.getExtension('WEBGL_lose_context');
        ext.loseContext();
        setTimeout(() => ext.restoreContext(), 350);
      });
      await p.waitForFunction(() => !document.body.dataset.ready);
      await p.waitForFunction(() => document.body.dataset.ready === 'true', null, { timeout: 6000 });
      const restored = await state(p);
      assert(restored.depth >= pre.depth && !restored.holding, 'Lost state on context recovery');
      stats.restored = true;
      for (const [width, height] of [
        [320, 568],
        [375, 667],
        [667, 375],
        [768, 1024],
        [844, 390],
        [1180, 650],
        [1920, 1080],
      ]) {
        await p.setViewportSize({ width, height });
        await p.waitForTimeout(180);
        await checkLayout(p);
      }
      stats.resizes = 7;
    }
    if (mode === 'fallback') {
      assert(!startup.hdr);
      await p.mouse.click(w / 2, h / 2);
      const s = await state(p);
      assert(s.started && s.depth > 0);
    }
    if (mode === 'gpu-loss') {
      await p.keyboard.down('ArrowRight');
      await waitFor(p, 'coins', 18);
      await p.keyboard.up('ArrowRight');
      await p.keyboard.press('1');
      const before = await state(p);
      assert.equal(before.levels[0], 1);
      await p.evaluate(() => window.loseDevice());
      await p.waitForFunction(
        () => window.prism.inspect().backend === 'WebGL2' && document.body.dataset.ready === 'true',
      );
      const after = await state(p);
      assert.deepEqual(after.levels, before.levels);
      assert(after.depth >= before.depth && after.fallbackReason);
      await p.keyboard.down('ArrowRight');
      await waitFor(p, 'hits', after.hits + 2);
      await p.keyboard.up('ArrowRight');
      stats.recovered = 'WebGL2';
    }
    if (mode === 'layout') stats.layoutProbes = await longRunLayout(p);
    const latest = await state(p);
    if (mode !== 'gpu-loss') assert.equal(latest.backend, startup.backend, 'Unexpected graphics fallback');
    if (latest.backend === 'WebGL2') {
      stats.glError = await p.evaluate(() =>
        document.querySelector('canvas').getContext('webgl2').getError(),
      );
      assert.equal(stats.glError, 0, 'WebGL error');
    }
    assert.equal(resource.length, 1, 'Unexpected network activity');
    assert.equal(resource[0], url);
    stats.subrequests = resource.length - 1;
    stats.errors = errors;
    stats.warnings = warnings;
    assert.deepEqual(errors, [], 'Console and page errors');
    assert.deepEqual(warnings, [], 'Browser warnings');
    trials.push(stats);
    console.log('PASS', id, JSON.stringify(stats));
  } catch (e) {
    const problem = { id, errors, warnings, failure: String(e).slice(0, 690) };
    if (p) {
      problem.snapshot = await state(p).catch(() => null);
      await capture(p, 'failure-' + id).catch(() => {});
    }
    issues.push(problem);
    console.error('FAIL', JSON.stringify(problem));
  } finally {
    await browser.close();
  }
}
for (const profile of profiles) await exercise(profile);
const report = {
  htmlBytes: raw.length,
  zipBytes: zip.length,
  htmlSha256: sha(raw),
  zipSha256: sha(zip),
  trials,
  issues,
};
await writeFile(join(destination, 'results.json'), JSON.stringify(report, null, 2) + '\n');
if (issues.length) {
  console.error('Issues:', issues.length);
  process.exitCode = 1;
} else console.log('Verified', trials.length, 'profiles');
