import type { Game } from './game';
import type { Synth } from './synth';
import type { setup } from './hud';
import { clamp, TAU, max, min } from './math';
import { el } from './hud';

export function stored(key: string, value?: string) {
  try {
    const k = 'prism.core.' + key;
    if (value != null) localStorage.setItem(k, value);
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
export function input(
  canvas: HTMLCanvasElement,
  g: Game,
  sound: Synth,
  hud: ReturnType<typeof setup>,
  restart: () => void,
) {
  const handlers = new AbortController(),
    signal = handlers.signal;
  let pointer = -1,
    x = 0,
    y = 0,
    vertical = 1;
  let best = Number(stored('best')) || 0;
  function release() {
    if (pointer >= 0 && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
    pointer = -1;
    g.release();
  }
  function remember() {
    if (g.depth > best) {
      best = g.depth;
      stored('best', String(best));
    }
  }
  function pause(value: boolean) {
    release();
    remember();
    g.paused = value;
    sound.paused = value;
    sound.gate();
    hud.togglePause(value, best);
  }
  function mute() {
    sound.userMuted = !sound.userMuted;
    stored('mute', sound.userMuted ? '1' : '0');
    hud.muted(sound.userMuted);
    if (!sound.userMuted) sound.unlock();
    sound.gate();
  }
  sound.tabHidden = document.hidden;
  hud.muted(sound.userMuted);
  el('pause').onclick = () => pause(true);
  el('resume').onclick = () => pause(false);
  el('restart').onclick = () => {
    pause(false);
    restart();
  };
  for (const event of ['pointerdown', 'pointerup', 'touchend'] as const)
    window.addEventListener(event, () => sound.unlock(), { signal, capture: true });
  canvas.addEventListener(
    'pointerdown',
    e => {
      if (g.paused || pointer >= 0 || e.button !== 0 || sound.adPlaying) return;
      e.preventDefault();
      x = e.clientX;
      y = e.clientY;
      pointer = e.pointerId;
      vertical = g.dir;
      canvas.setPointerCapture(pointer);
      g.press();
    },
    { signal },
  );
  canvas.addEventListener(
    'pointermove',
    e => {
      if (e.pointerId !== pointer || g.paused) return;
      const dx = e.clientX - x,
        dy = e.clientY - y;
      x = e.clientX;
      y = e.clientY;
      const width = max(220, min(canvas.clientWidth, canvas.clientHeight * 1.12));
      // Relative swipes leave the drill visible even when the pointer starts
      // beside the ring. A downward stroke can continue the last swing.
      const swipe = Math.abs(dx) >= Math.abs(dy) * 0.43 ? dx : dx + dy * 0.61 * vertical;
      g.drag(clamp((swipe * TAU) / (width * 0.82), -2.45, 2.45));
    },
    { signal },
  );
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    canvas.addEventListener(
      type,
      e => {
        if (e.pointerId === pointer) release();
      },
      { signal },
    );
  canvas.addEventListener('contextmenu', e => e.preventDefault(), { signal });
  el('sound').onclick = mute;
  function direction(code: string) {
    return ['ArrowLeft', 'KeyA'].includes(code) ? -1 : ['ArrowRight', 'KeyD'].includes(code) ? 1 : 0;
  }
  window.addEventListener(
    'keydown',
    e => {
      if (e.metaKey || e.ctrlKey || e.altKey || sound.adPlaying) return;
      sound.unlock();
      if (e.repeat) return;
      if (e.code === 'Escape' || e.code === 'KeyP') {
        pause(!g.paused);
        return;
      }
      if (e.code === 'KeyM') {
        mute();
        return;
      }
      if (g.paused) return;
      const d = direction(e.code);
      if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return;
      if (d || e.code === 'Space') {
        e.preventDefault();
        if (pointer < 0) {
          g.press();
          g.key = d;
          if (d) g.dir = d;
        }
      } else if (/^Digit[1-4]$/.test(e.code)) hud.buy(Number(e.code.slice(5)) - 1);
    },
    { signal },
  );
  window.addEventListener(
    'keyup',
    e => {
      if (pointer < 0 && ((direction(e.code) === g.key && g.key !== 0) || e.code === 'Space')) release();
    },
    { signal },
  );
  document.addEventListener(
    'visibilitychange',
    () => {
      sound.tabHidden = document.hidden;
      if (document.hidden) {
        release();
        remember();
      }
      sound.gate();
    },
    { signal },
  );
  window.addEventListener(
    'pagehide',
    () => {
      sound.tabHidden = true;
      sound.gate();
      release();
      remember();
    },
    { signal },
  );
  window.addEventListener(
    'pageshow',
    () => {
      sound.tabHidden = document.hidden;
      sound.gate();
    },
    { signal },
  );
  window.addEventListener('blur', release, { signal });
  function host(muted: boolean, ad: boolean) {
    sound.hostMuted = muted;
    sound.adPlaying = ad;
    el('ui').inert = g.paused || ad;
    el('pausePanel').inert = ad;
    if (ad) release();
    sound.gate();
  }
  host(sound.hostMuted, sound.adPlaying);
  return {
    destroy: () => {
      release();
      handlers.abort();
    },
    host,
  };
}
