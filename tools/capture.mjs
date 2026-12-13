// Record only the isolated headless game tab. The game has no recording code.
import { headroom, launch, tmp, root } from './browser.mjs';
import { mkdtemp, writeFile, rm, mkdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const publish = process.argv.includes('--publish');
const seconds = process.argv.includes('--probe') ? 4 : 18;
const dir = await mkdtemp(join(tmp, 'capture-'));
const dest = join(publish ? join(root, 'qa') : tmp, 'prism-core-3d.mp4');
await mkdir(join(root, 'qa'), { recursive: true });
await headroom();
const b = await launch();
const frames = [],
  writes = [],
  errors = [];
try {
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const cdp = await p.context().newCDPSession(p);
  p.on('pageerror', e => errors.push(String(e)));
  p.on('console', m => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await p.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (...args) {
      if (args[0] === this.context.destination) {
        const send = this.context.createMediaStreamDestination();
        connect.call(this, send);
        const capture = new MediaRecorder(send.stream, {
          mimeType: 'audio/webm;codecs=opus',
          audioBitsPerSecond: 192000,
        });
        const parts = [];
        capture.ondataavailable = e => parts.push(e.data);
        window.recordingStart = Date.now();
        capture.start();
        window.finishRecording = () =>
          new Promise(resolve => {
            capture.onstop = async () => {
              const reader = new FileReader();
              reader.onload = () =>
                resolve({ start: window.recordingStart, stream: reader.result.split(',')[1] });
              reader.readAsDataURL(new Blob(parts, { type: 'audio/webm' }));
            };
            capture.stop();
          });
      }
      return connect.apply(this, args);
    };
  });
  const gl = process.argv.includes('--gl');
  await p.goto('http://127.0.0.1:8797/' + (gl ? '?gl' : ''));
  await p.waitForFunction(() => document.body.dataset.ready === 'true');
  await p.waitForTimeout(450);
  cdp.on('Page.screencastFrame', e => {
    void cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {});
    const ts = e.metadata.timestamp * 1000;
    if (frames.length && ts - frames.at(-1).ts < 12) return;
    const file = 'f' + String(frames.length).padStart(5, '0') + '.jpg';
    frames.push({ file, ts });
    writes.push(writeFile(join(dir, file), Buffer.from(e.data, 'base64')));
  });
  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 93,
    maxWidth: 1920,
    maxHeight: 1080,
    everyNthFrame: 1,
  });
  const start = Date.now();
  const at = async time => {
    const remaining = start + time * 1000 - Date.now();
    if (remaining > 0) await p.waitForTimeout(remaining);
  };
  await at(0.7);
  await p.mouse.move(360, 530);
  await p.mouse.down();
  for (let k = 1; k <= 30; k++) {
    await at(0.79 + k * 0.023);
    await p.mouse.move(360 + k * 31, 530 + Math.sin(k * 0.19) * 36);
  }
  await at(1.58);
  await p.mouse.up();
  await at(1.85);
  await p.locator('[data-up="0"]').click();
  await at(2.21);
  await p.keyboard.down('ArrowRight');
  if (seconds > 4) {
    await at(3.55);
    await p.locator('[data-up="1"]').click();
    await at(4.88);
    await p.locator('[data-up="2"]').click();
    await at(6.31);
    await p.locator('[data-up="3"]').click();
    await at(8.63);
    await p.keyboard.up('ArrowRight');
    await p.keyboard.down('ArrowLeft');
    await at(10.67);
    await p.locator('#dev').click();
    await at(12.53);
    await p.locator('#wire').click();
    await at(14.28);
    await p.locator('#wire').click();
    await at(14.91);
    await p.locator('#dev').click();
    await at(15.38);
    await p.keyboard.up('ArrowLeft');
    await p.keyboard.down('ArrowRight');
    await at(17.54);
    await p.keyboard.up('ArrowRight');
  }
  await at(seconds + 0.15);
  await cdp.send('Page.stopScreencast');
  const audio = await p.evaluate(() => window.finishRecording());
  await Promise.all(writes);
  const duration = frames.at(-1).ts - frames[0].ts;
  const offset = Math.round(audio.start - frames[0].ts);
  const s = await p.evaluate(() => window.prism.inspect());
  console.log(
    'Live view',
    frames.length,
    'captures,',
    Math.round(duration),
    'ms,',
    Math.round((frames.length * 1000) / duration),
    'frames/s, sound onset',
    offset,
    'ms, depth',
    s.depth,
  );
  assert.deepEqual(errors, []);
  if (gl) assert.equal(s.backend, 'WebGL2');
  console.log('Renderer', s.backend);
  assert(duration >= seconds * 1000 - 230 && offset > 0 && offset < 2000);
  assert(seconds === 4 || (s.levels.every(l => l > 0) && s.depth > 50));
  await writeFile(join(dir, 'track.webm'), Buffer.from(audio.stream, 'base64'));
  const txt = frames
    .map(({ ts, file }, i) => {
      const end = frames[i + 1]?.ts || ts + 34;
      return 'file ' + file + '\noption framerate 1000\nduration ' + ((end - ts) / 1000).toFixed(6);
    })
    .join('\n');
  await writeFile(join(dir, 'frames.txt'), txt);
  await b.close();
  execFileSync(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      'frames.txt',
      '-i',
      'track.webm',
      '-af',
      'adelay=' + offset + ':all=1,apad,afade=t=out:st=' + (seconds - 0.3) + ':d=0.3',
      '-vf',
      'fps=60,format=yuv420p',
      '-t',
      String(seconds),
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-crf',
      '20',
      '-maxrate',
      '9M',
      '-bufsize',
      '14M',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '48000',
      '-movflags',
      '+faststart',
      dest,
    ],
    { cwd: dir, timeout: 180000, stdio: 'inherit' },
  );
  const probe = JSON.parse(
    execFileSync('ffprobe', ['-loglevel', 'error', '-show_streams', '-of', 'json', dest]).toString(),
  );
  const [v, a] = probe.streams;
  assert.equal(v.width, 1920);
  assert.equal(v.height, 1080);
  assert.equal(Number(v.nb_frames), seconds * 60);
  assert.equal(Number(a.sample_rate), 48000);
  console.log(dest, (await stat(dest)).size, 'bytes', v.nb_frames, 'frames', a.channels, 'audio channels');
} finally {
  await b.close();
  await rm(dir, { force: true, recursive: true });
}
