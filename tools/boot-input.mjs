import { headroom, launch } from './browser.mjs';
import assert from 'node:assert/strict';
for (const backend of ['WebGL2', 'WebGPU']) {
  await headroom();
  const b = await launch();
  try {
    const p = await b.newPage({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
    });
    const issues = [];
    p.on('console', m => {
      if (['warning', 'error'].includes(m.type())) issues.push(m.text().slice(0, 130));
    });
    p.on('pageerror', e => issues.push(e.message));
    await p.addInitScript(() => {
      // Hold off the GPU completion signal to force a real tap into the boot gap.
      const gl = WebGL2RenderingContext.prototype;
      const wait = gl.clientWaitSync;
      gl.clientWaitSync = function (...args) {
        return window.canFinish ? wait.apply(this, args) : this.TIMEOUT_EXPIRED;
      };
      if (typeof GPUQueue === 'undefined') return;
      const submit = GPUQueue.prototype.onSubmittedWorkDone;
      GPUQueue.prototype.onSubmittedWorkDone = async function () {
        await submit.call(this);
        if (!window.canFinish) await new Promise(done => (window.go = done));
      };
      document.addEventListener(
        'pointerdown',
        e => (window.tapped = e.isTrusted && e.pointerType === 'touch' && !document.body.dataset.ready),
        { once: true, capture: true },
      );
    });
    await p.goto('http://127.0.0.1:8797/' + (backend === 'WebGPU' ? '?gpu' : ''));
    await p.touchscreen.tap(180, 420);
    await p.evaluate(() => {
      window.canFinish = true;
      window.go?.();
    });
    await p.waitForFunction(
      () => document.body.dataset.ready === 'true' && window.prism.inspect().audio === 'running',
      null,
      { timeout: 6000 },
    );
    const v = await p.evaluate(() => {
      const s = window.prism.inspect();
      return {
        backend: s.backend,
        tappedBeforeReady: window.tapped,
        hits: s.hits,
        shards: s.shards,
        depth: s.depth,
        hz: s.rate,
      };
    });
    console.log(v, issues);
    assert(
      v.backend === backend &&
        v.tappedBeforeReady &&
        v.hits === 1 &&
        v.depth === 0.5 &&
        v.shards === 15 &&
        v.hz === 48000,
    );
    assert.deepEqual(issues, []);
  } finally {
    await b.close();
  }
}
