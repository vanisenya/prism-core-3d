import { Game } from './game';
import { fracture } from './geo_bake';
import { WebGLRenderer } from './rhi';
import { WebGPURenderer } from './webgpu';
import { classify, type Graphics } from './graphics';
import { makeWorld } from './scene';
import { setup, el, bytes } from './hud';
import { input, stored } from './host_adapter';
import { Synth } from './synth';

let canvas = document.querySelector('canvas')!;
const params = new URLSearchParams(location.search);
// A direct local file, compact screen or low-memory profile starts in
// WebGL2. Secure hosted desktops can use native WebGPU automatically.
const hostedDesktop = isSecureContext && /^https?:$/.test(location.protocol) && classify('').tier >= 2;
const preferGPU = !params.has('gl') && (params.has('gpu') || hostedDesktop);
let fallbackReason = '';
const sound = new Synth();
sound.userMuted = stored('mute') === '1';
const game = new Game();
let animation = 0,
  generation = 0;
let controller: ReturnType<typeof input> | undefined;
const fault = el('fault');
function failure(msg: string) {
  cancelAnimationFrame(animation);
  fault.hidden = false;
  fault.querySelector('p')!.textContent = msg;
  fault.querySelector('button')!.onclick = () => location.reload();
}
function init(useGPU = false, started = performance.now()) {
  const version = ++generation;
  const start = started;
  function recover(e: unknown) {
    if (version !== generation) return;
    if (!useGPU) {
      report(e);
      return;
    }
    fallbackReason = String(e);
    cancelAnimationFrame(animation);
    controller?.destroy();
    if (renderer instanceof WebGPURenderer) renderer.gpu?.destroy();
    delete document.body.dataset.ready;
    // A canvas cannot switch graphics APIs in place. Keep the world, HUD
    // state and Web Audio bus while replacing the drawing surface.
    const replacement = canvas.cloneNode(false) as HTMLCanvasElement;
    canvas.replaceWith(replacement);
    canvas = replacement;
    try {
      init(false, renderer.stats.boot ? performance.now() : start);
    } catch (error) {
      report(error);
    }
  }
  const renderer: Graphics = useGPU ? new WebGPURenderer(canvas, recover) : new WebGLRenderer(canvas);
  if (!useGPU) {
    canvas.addEventListener('webglcontextlost', lost, { once: true });
    canvas.addEventListener('webglcontextrestored', restored, { once: true });
  }
  // Attach input before yielding to the browser. Even a tap during the
  // asynchronous texture bake produces a fully simulated first impact.
  const cells = fracture();
  game.cells = cells.map(c => c.center);
  let projectHit: ReturnType<typeof makeWorld>['screen'] = () => [0.5, 0.45];
  function restart() {
    const { cells, onEvent } = game;
    Object.assign(game, new Game(), { cells, onEvent });
    sound.beat = 0;
    hud.refresh();
  }
  const hud = setup(game, renderer, (a, r, y) => projectHit(a, r, y));
  game.onEvent = e => {
    hud.event(e);
    sound.event(e, game);
  };
  const controls = (controller = input(canvas, game, sound, hud, restart));
  if (game.paused) hud.togglePause(true, Math.max(game.depth, Number(stored('best')) || 0));
  fault.hidden = true;
  function ready() {
    if (version !== generation) return;
    const world = makeWorld(renderer, game, cells);
    projectHit = world.screen;
    let last = performance.now(),
      windowStart = last,
      frames = 0,
      accum = 0;
    let first = true,
      parked = false;
    const s = renderer.stats;
    function tick() {
      try {
        step();
      } catch (e) {
        recover(e);
      }
    }
    function step() {
      if (version !== generation) return;
      const now = performance.now();
      const elapsed = (now - last) * 0.001;
      last = now;
      const freeze = document.hidden || sound.adPlaying || game.paused;
      const resized =
        canvas.clientWidth !== renderer.viewportW ||
        canvas.clientHeight !== renderer.viewportH ||
        devicePixelRatio !== renderer.lastDpr;
      if (!freeze || resized || first || !parked) {
        if (!freeze) {
          accum += Math.min(0.075, elapsed);
          while (accum >= 1 / 120) {
            game.step(1 / 120);
            accum -= 1 / 120;
          }
          sound.update(game);
        }
        renderer.render(world.paint(), elapsed);
        if (first) {
          first = false;
          void renderer
            .submitted()
            .then(() => {
              if (version !== generation) return;
              s.boot = performance.now() - start;
              document.body.dataset.ready = 'true';
              // Queue the second frame only after the first GPU submission.
              // This limits input lag when other applications saturate the GPU.
              windowStart = last = performance.now();
              animation = requestAnimationFrame(tick);
              setTimeout(() => sound.prepare(), 0);
            })
            .catch(recover);
          hud.refresh();
          return;
        }
        if (++frames >= 30) {
          s.fps = (frames * 1000) / (now - windowStart || 1);
          frames = 0;
          windowStart = now;
        }
        hud.refresh();
      } else {
        frames = 0;
        windowStart = now;
      }
      parked = freeze;
      animation = requestAnimationFrame(tick);
    }
    Object.assign(window, {
      prism: {
        inspect: () => ({
          ...s,
          backend: renderer.backend,
          fallbackReason,
          compile: renderer instanceof WebGPURenderer ? renderer.compileMs : 0,
          bytes,
          depth: game.depth,
          zone: game.zone,
          stage: game.stage,
          shards: game.shards.length,
          coins: game.coins,
          earned: game.earned,
          levels: game.levels.slice(),
          combo: game.combo,
          hits: game.hits,
          chain: game.chain,
          kinetic: game.kinetic,
          angle: game.angle,
          omega: game.omega,
          started: game.started,
          holding: game.holding,
          paused: game.paused,
          wire: renderer.wire,
          rate: sound.ctx?.sampleRate || 0,
          voices: sound.voices.length,
          audio: sound.ctx?.state || 'locked',
          muted: sound.silent,
          frame: renderer.frame,
        }),
        host: controls.host,
      },
    });
    tick();
  }
  void renderer.ready.then(ready).catch(recover);
}
function report(e: unknown) {
  console.error(e);
  failure('The 3D engine could not start. Enable WebGL2 and hardware acceleration, then retry.');
}
function lost(e: Event) {
  e.preventDefault();
  generation++;
  controller?.destroy();
  sound.paused = true;
  sound.gate();
  delete document.body.dataset.ready;
  failure('Graphics interrupted. Restoring the shaft…');
}
function restored() {
  sound.paused = game.paused;
  sound.gate();
  try {
    init();
  } catch (e) {
    report(e);
  }
}
try {
  init(preferGPU && !!navigator.gpu);
} catch (e) {
  report(e);
}
