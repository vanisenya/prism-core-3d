import { upgrades, MAX_LEVEL, INTERVAL } from './game';
import type { Game, Event } from './game';
import type { Graphics } from './graphics';
import * as icons from './icons';
import { lettering, frost, honey, aqua } from './type';

declare const BUILD_BYTES: number;
export const bytes = BUILD_BYTES;
const cash = (v: number) =>
  v >= 1e6
    ? (v / 1e6).toFixed(1) + 'M'
    : v > 9999
      ? (v / 1000).toFixed(1) + 'k'
      : v.toLocaleString('en-US');
const names = [
  'Single HTML',
  'GPU bake',
  'Boot',
  'FPS',
  'Draw calls',
  'Triangles',
  'Resolution',
  'Render scale',
  'Graphics',
];
const buttons = upgrades
  .map(
    (label, i) => `
  <button type="button" class="up" data-up="${i}" aria-keyshortcuts="${i + 1}">
    <span class="sigil">${icons.upgradeIcons[i]}</span>
    <span class="details"><span class="name">${label}</span>
      <span class="price">${icons.gemIcon}<span class="cost"></span><span class="tier"></span></span>
    </span><span class="plus" aria-hidden="true">+</span>
  </button>`,
  )
  .join('');
export const el = (id: string) => document.getElementById(id)!;
const key = (id: string) => el(id) as HTMLButtonElement;
function pop(node: HTMLElement) {
  node.classList.remove('pop');
  node.classList.add('pop');
  setTimeout(() => node.classList.remove('pop'), 140);
}
export function setup(g: Game, r: Graphics, screen: (a: number, rad?: number, y?: number) => number[]) {
  const ui = el('ui');
  ui.innerHTML = `
    <div id="brand" role="img" aria-label="Prism Core 3D">${icons.prism}${lettering('PRISM', 'word1', frost)}${lettering('CORE', 'word2', aqua)}${lettering('3D', 'word3', aqua)}</div>
    <button id="dev" aria-expanded="false" aria-controls="readout">${icons.codeIcon} DEV HUD</button>
    <section id="readout" hidden>
      <header>PRISM / ${r.backend.toUpperCase()}</header>
      ${names.map((name, i) => '<div class="pair"><span id="label' + i + '">' + name + '</span><output id="metric' + i + '"></output></div>').join('')}
      <button type="button" id="wire" aria-pressed="false">Wireframe <span>OFF</span></button>
    </section>
    <div id="status">
      <div id="depthLabel">${icons.chevron} DEPTH</div>
      <div id="depth"></div>
      <div id="zone"></div>
      <div id="progress"><i></i></div>
    </div>
    <div id="toolbar">
      <div id="wallet">${icons.gemIcon}<span id="money">0</span></div>
      <button type="button" class="circle" id="sound" aria-keyshortcuts="M"></button>
      <button type="button" class="circle" id="pause" aria-label="Pause game" aria-keyshortcuts="Escape">${icons.pauseIcon}</button>
    </div>
    <div id="combo">
      <div id="comboTitle">${icons.bolt}COMBO</div>
      <div id="mult"></div><div id="comboBar"><i></i></div>
    </div>
    <div id="gainLayer"></div>
    <div id="announcer"><div id="message" role="status"></div></div>
    <div id="hint">${icons.gesture}<span>Drag to steer</span><i></i><small>Hold to drill</small></div>
    <div id="rack" role="group" aria-label="Upgrade drill">${buttons}</div>
  `;
  const pause = document.createElement('div');
  pause.id = 'pausePanel';
  pause.hidden = true;
  pause.innerHTML = `<article role="dialog" aria-modal="true" aria-labelledby="pauseTitle"><h1 id="pauseTitle">Paused</h1>
    <div id="pauseInfo"></div>
    <p>Swipe for harder hits and extra shards.<br>Gold cores set off a chain reaction.<br>Crack 16 blocks to clear a ring.</p>
    <button id="resume">Resume</button><button id="restart">Restart run</button></article>`;
  document.getElementById('pausePanel')?.remove();
  document.body.append(pause);
  const cards = Array.from(document.querySelectorAll<HTMLButtonElement>('.up'));
  let prevLevels = '',
    prevDepth = -1,
    prevCoins = -1,
    prevCombo = -1,
    prevZone = -1,
    lastStats = -1e4;
  const depth = el('depth'),
    combo = el('combo'),
    mult = el('mult'),
    hint = el('hint');
  const streak = el('comboBar').firstElementChild as HTMLElement;
  const progress = el('progress').firstElementChild as HTMLElement;
  const readout = el('readout'),
    wire = key('wire'),
    dev = key('dev');
  const gains = el('gainLayer'),
    msg = el('message');
  let importance = 0,
    expires = 0;
  function notice(title: string, sub: string, hold = 1.15, priority = 0) {
    if (performance.now() < expires && priority < importance) return;
    importance = priority;
    expires = performance.now() + hold * 800;
    msg.innerHTML = '<small>' + sub + '</small>' + title;
    msg.classList.remove('show');
    void msg.offsetWidth;
    msg.style.setProperty('--hold', hold + 's');
    msg.classList.add('show');
  }
  function event(e: Event) {
    const { type, index, value, angle } = e;
    if (type === 'break') {
      // Drift inside the orbit, clear of the cutting path and the edge of the screen.
      const [x, y] = screen(angle, 1.84, 0.43);
      const now = performance.now();
      const last = gains.lastElementChild as HTMLElement | null;
      if (last && now - Number(last.dataset.born) < 112) {
        const sum = Number(last.dataset.sum) + value;
        last.dataset.sum = String(sum);
        last.innerHTML = icons.gemIcon + '+' + sum;
        return;
      }
      const popup = document.createElement('div');
      popup.dataset.born = String(now);
      popup.dataset.sum = String(value);
      popup.className = 'credit';
      popup.setAttribute('aria-hidden', 'true');
      popup.style.cssText = 'left:' + x * 100 + '%;top:' + y * 100 + '%';
      popup.innerHTML = icons.gemIcon + '+' + value;
      popup.onanimationend = () => popup.remove();
      gains.append(popup);
      if (gains.childElementCount > 3) gains.firstElementChild?.remove();
      if (index === 4) notice('Plasma burst', 'Chain reaction', 0.89);
    }
    if (type === 'upgrade') {
      pop(cards[index]);
      const effect = ['Faster swings', 'Heavier hits', 'Auto fire', '+' + value * 18 + '% shards'][index];
      notice(upgrades[index], 'Lv ' + value + ' / ' + effect, 1.02, 3);
    }
    if (type === 'max') notice('Overdrive', g.chain + '-hit streak', 1.32, 1);
    if (type === 'zone')
      notice(
        g.colors.name,
        'Biome ' + String(value + 1).padStart(2, '0') + '  /  ' + g.depth + ' m',
        2.1,
        2,
      );
  }
  function refresh() {
    if (prevDepth > 0 && !g.started) {
      msg.classList.remove('show');
      gains.replaceChildren();
      expires = 0;
    }
    if (prevZone !== g.zone) {
      prevZone = g.zone;
      el('zone').innerHTML =
        '<strong>' + String(g.zone + 1).padStart(2, '0') + '</strong><b>/</b>' + g.colors.name;
      document.documentElement.style.setProperty(
        '--cold',
        '#' + g.colors.accent.toString(16).padStart(6, '0'),
      );
    }
    if (prevDepth !== g.depth) {
      prevDepth = g.depth;
      depth.innerHTML =
        lettering(String(Math.floor(prevDepth)), 'num', frost) +
        lettering(prevDepth % 1 ? '.5' : '.0', 'decimal', frost).replace(
          '<svg ',
          '<svg class="fraction" ',
        ) +
        '<span class="unit">m</span>';
      depth.classList.toggle('long', prevDepth >= 1000);
      depth.setAttribute('aria-label', prevDepth + ' meters');
      progress.style.transform = 'scaleX(' + Math.max(0.05, (g.depth % INTERVAL) / INTERVAL) + ')';
    }
    if (prevCoins !== g.coins || prevLevels !== g.levels.join('')) {
      prevLevels = g.levels.join('');
      if (prevCoins >= 0 && g.coins > prevCoins) pop(el('wallet'));
      prevCoins = g.coins;
      el('money').textContent = cash(g.coins);
      el('wallet').setAttribute('aria-label', g.coins + ' shards');
      for (const [i, c] of cards.entries()) {
        const l = g.levels[i],
          done = l === MAX_LEVEL,
          ok = !done && g.coins >= g.price(i);
        c.classList.toggle('buy', ok);
        c.setAttribute('aria-disabled', String(!ok));
        c.querySelector('.cost')!.textContent = done ? 'MAX' : cash(g.price(i));
        c.querySelector('.tier')!.textContent = 'Lv ' + l;
        c.querySelector('.plus')!.textContent = done ? '✓' : '+';
        c.setAttribute(
          'aria-label',
          upgrades[i] + ', level ' + l + (done ? ', maximum' : ', costs ' + g.price(i) + ' shards'),
        );
      }
    }
    if (prevCombo !== g.combo) {
      prevCombo = g.combo;
      mult.innerHTML = lettering('X' + g.combo, 'multi', honey);
      mult.setAttribute('aria-label', 'Times ' + g.combo);
      pop(mult);
    }
    streak.style.transform = 'scaleX(' + (g.frenzy ? g.frenzy / 2.85 : g.comboTime / 1.78) + ')';
    combo.classList.toggle('hot', g.frenzy > 0);
    hint.classList.toggle('gone', g.started);
    if (!readout.hidden && performance.now() - lastStats > 250) {
      const s = r.stats;
      const values = [
        (bytes / 1000).toFixed(1) + ' KB',
        s.bake ? Math.round(s.bake) + ' ms' : '...',
        s.boot ? Math.round(s.boot) + ' ms' : '...',
        s.fps.toFixed(1),
        s.calls,
        (r.wire ? s.lines : s.triangles).toLocaleString('en-US'),
        s.width + ' × ' + s.height,
        Math.round(s.scale * 100) + '%',
        r.wire ? s.triangles.toLocaleString('en-US') : (s.hdr ? 'HDR' : 'RGB') + ' / T' + s.tier,
      ];
      values.forEach((v, i) => (el('metric' + i).textContent = String(v)));
      lastStats = performance.now();
    }
  }
  function muted(on: boolean) {
    const b = key('sound');
    b.innerHTML = on ? icons.soundOff : icons.soundOn;
    b.setAttribute('aria-label', on ? 'Unmute sound' : 'Mute sound');
    b.setAttribute('aria-pressed', String(on));
  }
  function togglePause(on: boolean, best: number) {
    pause.hidden = !on;
    ui.inert = on;
    if (on) {
      el('pauseInfo').textContent = g.depth + ' m  /  Best ' + best + ' m';
      key('resume').focus({ preventScroll: true });
    } else key('pause').blur();
  }
  dev.onclick = () => {
    readout.hidden = !readout.hidden;
    dev.setAttribute('aria-expanded', String(!readout.hidden));
    lastStats = -1e4;
    refresh();
  };
  wire.onclick = () => {
    r.wire = !r.wire;
    // Lines are the visible primitive. The depth and shadow passes still
    // submit real triangles, so retain that count in the extended HUD.
    el('label5').textContent = r.wire ? 'Lines' : names[5];
    el('label8').textContent = r.wire ? names[5] : names[8];
    lastStats = -1e4;
    wire.setAttribute('aria-pressed', String(r.wire));
    wire.querySelector('span')!.textContent = r.wire ? 'ON' : 'OFF';
  };
  const buy = (i: number) => {
    if (g.levels[i] === MAX_LEVEL) return;
    if (!g.purchase(i) && !g.paused) notice(g.price(i) - g.coins + ' more shards', upgrades[i], 0.92, 3);
    refresh();
  };
  cards.forEach((c, i) => (c.onclick = () => buy(i)));
  refresh();
  return { refresh, event, muted, togglePause, buy, notice };
}
