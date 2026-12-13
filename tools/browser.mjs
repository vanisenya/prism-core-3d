import { chromium, webkit } from 'playwright-core';
import { readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

export const root = resolve(import.meta.dirname, '..');
export const tmp = resolve(root, '.tmp');
mkdirSync(tmp, { recursive: true });
process.env.TMPDIR = tmp;
const dir =
  process.env.PLAYWRIGHT_BROWSERS_PATH ||
  join(homedir(), process.platform === 'darwin' ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright');
function findBrowser(safari) {
  if (!existsSync(dir)) return undefined;
  const suffix = safari
    ? 'pw_run.sh'
    : process.platform === 'darwin'
      ? 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'
      : 'chrome-linux64/chrome';
  return readdirSync(dir)
    .filter(n => n.startsWith(safari ? 'webkit-' : 'chromium-'))
    .sort()
    .reverse()
    .map(n => join(dir, n, suffix))
    .find(n => existsSync(n));
}
export function launch(engine = 'chromium', args = []) {
  const safari = engine === 'webkit';
  const executablePath = (safari ? process.env.WEBKIT : process.env.CHROMIUM) || findBrowser(safari);
  return (safari ? webkit : chromium).launch({
    executablePath,
    headless: true,
    args: safari
      ? []
      : [
          '--enable-gpu',
          '--use-angle=' + (process.platform === 'darwin' ? 'metal' : 'default'),
          '--ignore-gpu-blocklist',
          '--disable-background-timer-throttling',
          '--disable-renderer-backgrounding',
          ...args,
        ],
    timeout: 18000,
  });
}

// Optional macOS benchmark isolation. Sample the machine BEFORE launching
// a fresh test process. No in-flight sample or failed test is discarded.
export async function headroom() {
  if (process.platform !== 'darwin' || !process.argv.includes('--isolate')) return;
  const start = Date.now();
  let warned = false;
  while (true) {
    let load;
    try {
      const counters = execFileSync('ioreg', ['-r', '-c', 'AGXAccelerator', '-d', '1'], {
        encoding: 'utf8',
        timeout: 2500,
      });
      const field = counters.match(/"Device Utilization %"=(\d+)/);
      if (!field) return;
      load = Number(field[1]);
    } catch {
      return;
    }
    if (load < 60 || Date.now() - start > 90000) return { load, waitedMs: Date.now() - start };
    if (!warned) console.log('Waiting for GPU headroom, utilization', load + '%');
    warned = true;
    await delay(2000);
  }
}
