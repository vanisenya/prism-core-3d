// Compare the same frozen simulation across the two renderers. Timing and
// gameplay checks use tools/qa.mjs with live time and an untouched compositor.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { headroom, launch, root, tmp } from './browser.mjs';

const tests = [
  [1440, 900, 1],
  [390, 844, 2],
  [800, 450, 2],
];
const report = {
  htmlSha256: createHash('sha256')
    .update(await readFile(join(root, 'dist/index.html')))
    .digest('hex'),
  pairs: [],
};
const dir = join(tmp, 'parity');
await mkdir(dir, { recursive: true });
await headroom();
const browser = await launch();
try {
  for (const [width, height, dpr] of tests) {
    const images = [];
    for (const backend of ['WebGL2', 'WebGPU']) {
      const p = await browser.newPage({
        viewport: { width, height },
        deviceScaleFactor: dpr,
        hasTouch: dpr > 1,
        isMobile: dpr > 1,
      });
      const errors = [];
      p.on('pageerror', e => errors.push(e.message));
      p.on('console', m => {
        if (['warning', 'error'].includes(m.type())) errors.push(m.text());
      });
      await p.addInitScript(() => {
        performance.now = () => 1000;
      });
      await p.goto('http://127.0.0.1:8797/' + (backend === 'WebGPU' ? '?gpu' : '?gl'));
      await p.waitForFunction(() => document.body.dataset.ready === 'true', null, { timeout: 8000 });
      await p.addStyleTag({ content: '#ui{display:none}' });
      const s = await p.evaluate(() => window.prism.inspect());
      assert.equal(s.backend, backend);
      assert(!s.fallbackReason && s.calls > 60 && s.triangles > 100000);
      const path = join(dir, backend + '-' + width + '.jpg');
      const jpeg = await p.screenshot({ path, type: 'jpeg', quality: 100 });
      assert(jpeg.length > 150000, 'Check for a blank screen');
      images.push(path);
      assert.deepEqual(errors, []);
      await p.close();
    }
    const probe = spawnSync(
      'ffmpeg',
      ['-hide_banner', '-i', images[0], '-i', images[1], '-filter_complex', 'ssim', '-f', 'null', '-'],
      { encoding: 'utf8' },
    );
    if (probe.status !== 0) throw Error(String(probe.error || probe.stderr));
    const ssim = Number(probe.stderr.match(/All:([\d.]+)/)?.[1]);
    console.log(width, height, 'DPR', dpr, 'SSIM', ssim);
    assert(ssim >= 0.95, 'Renderer parity');
    report.pairs.push({ css: [width, height], dpr, ssim });
  }
} finally {
  await browser.close();
}
const dest = process.argv.includes('--publish') ? join(root, 'qa') : dir;
await mkdir(dest, { recursive: true });
await writeFile(join(dest, 'parity.json'), JSON.stringify(report, null, 2) + '\n');
