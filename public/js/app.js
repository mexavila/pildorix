// Pildorix — application controller: menus, modes (solo / local 2P / online),
// keyboard input and the game loop. Rules live in engine/, drawing in render.js.

import { GameSession } from './engine/GameSession.js';
import { MAX_LEVEL, COLS, ROWS, virusCountForLevel, clampViruses } from './engine/constants.js';
import { countViruses, sabotageCount } from './engine/rules.js';
import { randomSeed } from './engine/rng.js';
import { drawBoard, drawNext, setupCanvas } from './render.js';
import { Audio as SoundBox, trackForLevel } from './audio.js';
import { Net } from './net.js';
import { createGestures, stickDirection } from './gestures.js';
import nipplejs from '../vendor/nipplejs.mjs';

const $ = (id) => document.getElementById(id);
const sound = new SoundBox();

const PAD = 8;
const CELL = { solo: 30, duo: 24 };
const DAS = 170; // ms before auto-repeat starts
const ARR = 45; // ms between auto-repeat moves
const SOFT_REPEAT = 40;
const LOCAL_TARGET = 2; // best of three
const EMPTY_GRID = new Array(COLS * ROWS).fill(0);
const EMPTY_VIEW = { grid: EMPTY_GRID, active: null, clearing: [], particles: [], floaters: [], flash: 0 };

const KEYS = {
  p1: { left: ['ArrowLeft'], right: ['ArrowRight'], down: ['ArrowDown'], cw: ['ArrowUp', 'KeyX'], ccw: ['KeyZ'], drop: ['Space'] },
  p2: { left: ['KeyA'], right: ['KeyD'], down: ['KeyS'], cw: ['KeyE'], ccw: ['KeyQ'], drop: ['KeyF'] },
};

const settings = { level: 0, speed: 'med' };
const roomConfig = { level: 0, viruses: 4 };

const newOnline = () => ({
  role: null, // 'host' | 'guest'
  code: null,
  wins: { host: 0, guest: 0 },
  remote: null, // latest state received from the rival
});

const game = {
  mode: null, // 'solo' | 'local' | 'online'
  phase: 'idle', // idle | count | run | paused | wait | over
  level: 0, // 0-based level shown in the HUD
  carry: 0, // solo: points carried between levels
  wins: { p1: 0, p2: 0 }, // local duel
  online: newOnline(),
  netTimer: 0,
};

function playerDom(id) {
  return {
    wrap: $(`wrap-${id}`),
    canvas: $(`board-${id}`),
    next: $(`next-${id}`),
    banner: $(`banner-${id}`),
    score: $(`score-${id}`),
    virus: $(`virus-${id}`),
    level: $(`level-${id}`),
    chain: $(`chain-${id}`),
    name: $(`name-${id}`),
    panel: $(`panel-${id}`),
    ctx: null,
    nctx: null,
    W: 0,
    H: 0,
    cell: 0,
    bannerT: 0,
  };
}

const P1 = { id: 'p1', keys: KEYS.p1, dom: playerDom('p1'), s: null, held: {}, rep: {}, done: false };
const P2 = { id: 'p2', keys: KEYS.p2, dom: playerDom('p2'), s: null, held: {}, rep: {}, done: false };
const ALL = [P1, P2];

const screens = { menu: $('screen-menu'), online: $('screen-online'), game: $('screen-game') };

// ------------------------------------------------------------ helpers
function show(name) {
  for (const k of Object.keys(screens)) screens[k].classList.toggle('active', k === name);
  window.scrollTo(0, 0);
}

function newSession(level, speed, seed, viruses = null) {
  return new GameSession({ level, speed, seed, viruses }).start();
}

function activePlayers() {
  if (game.mode === 'local') return ALL;
  if (game.mode) return [P1];
  return [];
}

function set(el, value) {
  const v = String(value);
  if (el.textContent !== v) el.textContent = v;
}

function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('show'), 2200);
}

function overlay({ title, text = '', buttons = [], count = false }) {
  $('overlay').classList.remove('hidden');
  const h = $('overlay-title');
  h.textContent = title;
  h.classList.toggle('count', count);
  $('overlay-text').textContent = text;
  const actions = $('overlay-actions');
  actions.replaceChildren();
  for (const b of buttons) {
    const el = document.createElement('button');
    el.className = `btn${b.primary ? ' primary' : ''}`;
    el.textContent = b.label;
    el.addEventListener('click', () => {
      sound.unlock();
      sound.sfx('menu');
      b.onClick();
    });
    actions.append(el);
  }
}

function hideOverlay() {
  $('overlay').classList.add('hidden');
}

function banner(p, text) {
  const el = p.dom.banner;
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(p.dom.bannerT);
  p.dom.bannerT = setTimeout(() => el.classList.remove('show'), 900);
}

function setStatus(text, isErr = false, code = null) {
  const el = $('online-status');
  el.replaceChildren(document.createTextNode(text));
  if (code) {
    const span = document.createElement('span');
    span.className = 'room-code';
    span.textContent = code;
    el.append(' ', span);
  }
  el.style.color = isErr ? 'var(--red)' : '';
}

// -------- lobby (room panel) --------
function showRoomPanel({ code, role, opponent = null, waiting = true, ready = false, level = null, viruses = null }) {
  $('online-forms').classList.add('hidden');
  $('room-panel').classList.remove('hidden');
  $('room-code-big').textContent = code || '----';
  $('room-role').textContent = role === 'host' ? 'Sala creada · comparte el código' : 'Te has unido a la sala';
  $('room-config').textContent = describeConfig(level, viruses);
  $('room-wait').textContent = opponent
    ? `Rival: ${opponent}. Pulsad ambos «¡Listo!» para empezar.`
    : waiting
      ? 'Esperando a que se una el rival…'
      : '';
  $('btn-ready').classList.toggle('hidden', !opponent);
  $('btn-ready').disabled = ready;
  $('btn-ready').textContent = ready ? 'Esperando al rival…' : '¡Listo! Empezar';
}

function describeConfig(level, viruses) {
  if (level === null || level === undefined) return '';
  const lv = Math.max(0, Math.min(MAX_LEVEL, Math.floor(Number(level) || 0)));
  const n = clampViruses(viruses) ?? virusCountForLevel(lv);
  return `Nivel ${lv + 1} · ${n} virus iniciales`;
}

function resetRoomPanel() {
  $('online-forms').classList.remove('hidden');
  $('room-panel').classList.add('hidden');
  $('btn-ready').disabled = false;
  $('btn-ready').classList.remove('hidden');
}

function copyRoomCode() {
  const code = $('room-code-big').textContent.trim();
  const done = () => toast('Código copiado: ' + code);
  const fallback = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = code;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.append(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      done();
    } catch {
      toast('Copia el código: ' + code);
    }
  };
  if (navigator.clipboard && window.isSecureContext) {
    navigator.clipboard.writeText(code).then(done, fallback);
  } else {
    fallback();
  }
}

function sendReady() {
  const btn = $('btn-ready');
  if (!game.online.code || btn.disabled) return;
  btn.disabled = true;
  btn.textContent = 'Esperando al rival…';
  net.send({ t: 'ready' });
}

// ------------------------------------------------------------ layout
// -------- touch detection --------
const TOUCH_QUERY = '(pointer: coarse)';
const touchMq = window.matchMedia ? window.matchMedia(TOUCH_QUERY) : null;
let touchMode = touchMq ? touchMq.matches : false;

function applyTouchMode() {
  document.body.classList.toggle('touch-mode', touchMode);
  if (screens.game.classList.contains('active') && game.mode) layout(game.mode !== 'solo');
}

// The board shrinks to fit the space left by HUD, panels and the touch pad.
function cellFor(duo) {
  const base = duo ? CELL.duo : CELL.solo;
  if (!touchMode) return base;
  const innerW = window.innerWidth;
  const innerH = window.innerHeight;
  const landscape = innerW > innerH;
  const wrapPad = 14; // .board-wrap padding (12) + border (2) on each axis
  const gap = 8;
  const h = (el) =>
    el && !el.classList.contains('hidden') && getComputedStyle(el).display !== 'none'
      ? el.getBoundingClientRect().height
      : 0;
  const cs = getComputedStyle(screens.game);
  const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
  // In landscape the player panels sit on the sides, so they cost width, not height.
  const sidePanels = landscape;
  const hudH = h(screens.game.querySelector('.hud-top'));
  const deckH = h($('touch-deck'));
  const roundsH = h($('rounds-bar'));
  const panelH = h($('panel-p1'));
  const gaps = (duo && !sidePanels ? 3 : 2) * gap + 10;
  const usedH = padY + hudH + deckH + roundsH + (sidePanels ? 0 : panelH * (duo ? 2 : 1)) + gaps;
  const availH = Math.max(120, innerH - usedH);

  let availW;
  const sides = duo && sidePanels ? 2 : sidePanels ? 1 : 0;
  if (sides) {
    const sideW = 150; // .player-panel width in the landscape touch layout
    const nGaps = duo ? 3 : 2;
    availW = (innerW - 20 - sideW * sides - gap * nGaps) / (duo ? 2 : 1) - wrapPad - PAD * 2;
  } else if (duo) {
    availW = (innerW - 20 - gap) / 2 - wrapPad - PAD * 2;
  } else {
    availW = innerW - 20 - wrapPad - PAD * 2;
  }
  const fitW = Math.floor(Math.max(40, availW) / COLS);
  const fitH = Math.floor(availH / ROWS);
  return Math.max(10, Math.min(base, fitW, fitH));
}

function layout(duo) {
  const cell = cellFor(duo);
  const W = COLS * cell + PAD * 2;
  const H = ROWS * cell + PAD * 2;
  for (const p of ALL) {
    const d = p.dom;
    d.cell = cell;
    d.W = W;
    d.H = H;
    d.ctx = setupCanvas(d.canvas, W, H);
    d.nctx = setupCanvas(d.next, 96, 96);
  }
  repositionSticks();
}

function enterGame(mode) {
  const duo = mode !== 'solo';
  game.mode = mode;
  game.phase = 'idle';
  $('panel-p2').classList.toggle('hidden', !duo);
  $('wrap-p2').classList.toggle('hidden', !duo);
  $('touch-p2').classList.toggle('hidden', !duo);
  document.body.classList.toggle('duo', duo);
  $('btn-pause').classList.toggle('hidden', mode === 'online');
  const title = { solo: 'Un jugador', local: '2 jugadores · mismo teclado', online: 'Online' }[mode];
  $('mode-title').textContent = mode === 'online' ? `Online · Sala ${game.online.code}` : title;
  P1.dom.name.textContent = 'Tú';
  P2.dom.name.textContent = mode === 'local' ? 'Jugador 2' : 'Rival';
  if (mode === 'local') P1.dom.name.textContent = 'Jugador 1';
  updateRounds();
  show('game');
  // Layout after the screen is visible: the touch cell size is measured from the DOM.
  layout(duo);
}

function updateRounds() {
  const bar = $('rounds-bar');
  bar.classList.toggle('hidden', game.mode !== 'local' && game.mode !== 'online');
  if (game.mode === 'local') {
    $('rounds-p1').textContent = game.wins.p1;
    $('rounds-p2').textContent = game.wins.p2;
  } else if (game.mode === 'online') {
    const o = game.online;
    const mine = o.role === 'guest' ? o.wins.guest : o.wins.host;
    const theirs = o.role === 'guest' ? o.wins.host : o.wins.guest;
    $('rounds-p1').textContent = mine;
    $('rounds-p2').textContent = theirs;
  }
}

// ------------------------------------------------------------ flow
function countdown() {
  game.phase = 'count';
  const steps = ['3', '2', '1', '¡Ya!'];
  let i = 0;
  const next = () => {
    if (game.phase !== 'count') return;
    if (i < steps.length) {
      overlay({ title: steps[i], count: true });
      sound.sfx(i < 3 ? 'count' : 'go');
      i++;
      setTimeout(next, 620);
    } else {
      hideOverlay();
      game.phase = 'run';
    }
  };
  next();
}

function startSolo(levelIdx, keepScore) {
  sound.unlock();
  game.level = levelIdx;
  if (!keepScore) game.carry = 0;
  enterGame('solo');
  P1.s = newSession(levelIdx, settings.speed, randomSeed());
  P1.done = false;
  P1.held = {};
  P1.rep = {};
  P2.s = null;
  $('mode-title').textContent = `Un jugador · Nivel ${levelIdx + 1}`;
  sound.setTrack(trackForLevel(levelIdx));
  countdown();
}

function startLocal() {
  sound.unlock();
  game.level = settings.level;
  game.wins = { p1: 0, p2: 0 };
  enterGame('local');
  newRoundLocal();
  sound.setTrack(trackForLevel(settings.level));
  countdown();
}

function newRoundLocal() {
  // Both bottles share a seed, so the pill and virus layout is identical.
  const seed = randomSeed();
  for (const p of ALL) {
    p.s = newSession(settings.level, settings.speed, seed);
    p.done = false;
    p.held = {};
    p.rep = {};
  }
}

function startOnlineRound(msg) {
  sound.unlock();
  const o = game.online;
  o.wins = msg.wins;
  o.remote = null;
  game.level = msg.level;
  game.carry = 0;
  enterGame('online');
  P1.s = newSession(msg.level, msg.speed, msg.seed, msg.viruses);
  P1.done = false;
  P1.held = {};
  P1.rep = {};
  P2.s = null;
  $('mode-title').textContent = `Online · Sala ${o.code} · Ronda ${msg.round}`;
  sound.setTrack(trackForLevel(msg.level));
  countdown();
}

function togglePause() {
  if (game.mode === 'online' || !game.mode) return;
  if (game.phase === 'run') {
    game.phase = 'paused';
    overlay({
      title: 'Pausa',
      text: 'Tómate un respiro. La botella espera.',
      buttons: [
        { label: 'Continuar', primary: true, onClick: togglePause },
        { label: 'Menú', onClick: backToMenu },
      ],
    });
  } else if (game.phase === 'paused') {
    game.phase = 'run';
    hideOverlay();
  }
}

function finishSolo(won) {
  game.phase = 'over';
  const total = game.carry + P1.s.score;
  if (won) {
    game.carry = total;
    if (game.level >= MAX_LEVEL) {
      overlay({
        title: '¡Campeón de Pildorix!',
        text: `Limpiaste los ${MAX_LEVEL + 1} niveles con ${total} puntos.`,
        buttons: [
          { label: 'Volver a jugar', primary: true, onClick: () => startSolo(0, false) },
          { label: 'Menú', onClick: backToMenu },
        ],
      });
    } else {
      overlay({
        title: `Nivel ${game.level + 1} superado`,
        text: `Puntos: ${total}`,
        buttons: [
          { label: 'Siguiente nivel', primary: true, onClick: () => startSolo(game.level + 1, true) },
          { label: 'Menú', onClick: backToMenu },
        ],
      });
    }
  } else {
    overlay({
      title: 'Fin de la partida',
      text: `Puntos: ${total}. Los gérmenes ganaron esta vez.`,
      buttons: [
        { label: 'Reintentar', primary: true, onClick: () => startSolo(game.level, false) },
        { label: 'Menú', onClick: backToMenu },
      ],
    });
  }
}

function finishLocal(p, won) {
  const winner = won ? p : p === P1 ? P2 : P1;
  game.phase = 'over';
  game.wins[winner.id]++;
  updateRounds();
  const w = game.wins;
  const who = winner === P1 ? 'Jugador 1' : 'Jugador 2';
  if (w[winner.id] >= LOCAL_TARGET) {
    overlay({
      title: `${who} gana el duelo`,
      text: `Marcador ${w.p1} – ${w.p2}`,
      buttons: [
        {
          label: 'Revancha',
          primary: true,
          onClick: () => {
            game.wins = { p1: 0, p2: 0 };
            updateRounds();
            newRoundLocal();
            countdown();
          },
        },
        { label: 'Menú', onClick: backToMenu },
      ],
    });
  } else {
    overlay({
      title: `Ronda para ${who}`,
      text: `Marcador ${w.p1} – ${w.p2}`,
      buttons: [
        {
          label: 'Siguiente ronda',
          primary: true,
          onClick: () => {
            newRoundLocal();
            countdown();
          },
        },
      ],
    });
  }
}

function onFinish(p) {
  p.done = true;
  const won = p.s.won;
  if (game.mode === 'solo') return finishSolo(won);
  if (game.mode === 'local') return finishLocal(p, won);
  // Online: report to the server, which decides the round and sends round_over.
  game.phase = 'wait';
  net.send({ t: 'finish', won });
  toast(won ? 'Botella limpia. Esperando al rival…' : 'Sin espacio. Esperando resultado…');
}

function onRoundOver(msg) {
  // Ignore a repeated/late round result once the round has already been closed.
  if (game.mode !== 'online' || (game.phase !== 'run' && game.phase !== 'wait')) return;
  const o = game.online;
  o.wins = msg.wins;
  game.phase = 'over';
  updateRounds();
  const mine = o.role === 'guest' ? msg.wins.guest : msg.wins.host;
  const theirs = o.role === 'guest' ? msg.wins.host : msg.wins.guest;
  const waitForRival = (title, text) =>
    overlay({
      title,
      text,
      buttons: [{ label: 'Salir', onClick: backToMenu }],
    });
  if (msg.matchOver) {
    overlay({
      title: msg.youWon ? '¡Ganaste el duelo!' : 'Duelo perdido',
      text: `Marcador ${mine} – ${theirs}`,
      buttons: [
        {
          label: 'Revancha',
          primary: true,
          onClick: () => {
            net.send({ t: 'ready' });
            waitForRival('Revancha propuesta', 'Cuando tu rival acepte, empieza la nueva partida.');
          },
        },
        { label: 'Salir', onClick: backToMenu },
      ],
    });
  } else {
    overlay({
      title: msg.youWon ? '¡Ronda para ti!' : 'Ronda perdida',
      text: `Marcador ${mine} – ${theirs}`,
      buttons: [
        {
          label: '¡Listo! Siguiente ronda',
          primary: true,
          onClick: () => {
            net.send({ t: 'ready' });
            waitForRival('Esperando al rival…', 'La siguiente ronda empieza cuando ambos estéis listos.');
          },
        },
        { label: 'Salir', onClick: backToMenu },
      ],
    });
  }
}

function onOpponentLeft() {
  game.phase = 'over';
  overlay({
    title: 'Rival desconectado',
    text: 'La sala se ha cerrado.',
    buttons: [{ label: 'Menú', primary: true, onClick: backToMenu }],
  });
}

function backToMenu() {
  game.phase = 'idle';
  game.mode = null;
  for (const p of ALL) {
    p.s = null;
    p.held = {};
    p.rep = {};
  }
  hideOverlay();
  if (net.ws) {
    net.send({ t: 'leave' });
    net.close();
  }
  game.online = newOnline();
  resetRoomPanel();
  sound.setTrack('menu');
  show('menu');
}

// ------------------------------------------------------------ input
function actionOf(p, code) {
  for (const [act, codes] of Object.entries(p.keys)) if (codes.includes(code)) return act;
  return null;
}

function doMove(p, act) {
  const s = p.s;
  if (!s) return;
  if (act === 'left') s.moveLeft();
  else if (act === 'right') s.moveRight();
  else if (act === 'down') s.softDrop();
}

function pressAction(p, act) {
  if (!p.s || game.phase !== 'run') return;
  if (act === 'left' || act === 'right' || act === 'down') {
    p.held[act] = true;
    doMove(p, act);
    p.rep[act] = act === 'down' ? SOFT_REPEAT : DAS;
  } else if (act === 'cw') p.s.rotate(1);
  else if (act === 'ccw') p.s.rotate(-1);
  else if (act === 'drop') p.s.hardDrop();
}

function tickInput(p, dt) {
  for (const act of ['left', 'right', 'down']) {
    if (!p.held[act]) continue;
    p.rep[act] -= dt;
    let guard = 0;
    while (p.rep[act] <= 0 && guard++ < 8) {
      doMove(p, act);
      p.rep[act] += act === 'down' ? SOFT_REPEAT : ARR;
    }
  }
}

window.addEventListener('keydown', (e) => {
  if (!screens.game.classList.contains('active')) return;
  if (e.code === 'Escape') {
    e.preventDefault();
    if (game.mode) backToMenu();
    return;
  }
  if (e.code === 'KeyP') return togglePause();
  if (e.code === 'KeyM') {
    const cb = $('music');
    cb.checked = !cb.checked;
    sound.setMusic(cb.checked);
    return;
  }
  for (const p of activePlayers()) {
    const act = actionOf(p, e.code);
    if (!act) continue;
    e.preventDefault();
    if (!e.repeat) pressAction(p, act);
  }
});

window.addEventListener('keyup', (e) => {
  for (const p of ALL) {
    const act = actionOf(p, e.code);
    if (act) p.held[act] = false;
  }
});

// ----------- touch controls
// Two virtual joysticks per player (nipplejs): one for movement (left/right,
// down = soft drop) and one for rotation (left = ccw, right = cw, down = hard drop).
const STICK_SIZE = 64;
const STICK_THRESHOLD = 0.45; // push fraction (0..1) before a direction counts
const STICK_COLOR = {
  move: {
    front: 'radial-gradient(circle at 35% 30%, #7bf5cf, #2ee6a6 55%, #0f8f6b)',
    back: 'radial-gradient(circle, rgba(46,230,166,0.22), rgba(46,230,166,0.06) 70%)',
  },
  rotate: {
    front: 'radial-gradient(circle at 35% 30%, #b9a6ff, #7c5cff 55%, #3a2f9c)',
    back: 'radial-gradient(circle, rgba(124,92,255,0.26), rgba(124,92,255,0.07) 70%)',
  },
};
const sticks = []; // { player, kind, manager, dir }

// Clear the direction state of a stick. The movement stick also releases the
// held actions so auto-repeat (DAS/ARR) stops.
function releaseStick(p, kind, s) {
  s.dir = null;
  if (kind !== 'move') return;
  for (const act of ['left', 'right', 'down']) {
    p.held[act] = false;
    p.rep[act] = 0;
  }
}

function applyStickDir(p, kind, s, dir) {
  s.dir = dir;
  if (kind === 'move') {
    if (dir === 'left' || dir === 'right' || dir === 'down') pressAction(p, dir);
  } else if (kind === 'rotate') {
    if (dir === 'left') pressAction(p, 'ccw');
    else if (dir === 'right') pressAction(p, 'cw');
    else if (dir === 'down') pressAction(p, 'drop');
  }
}

function bindTouchPads() {
  document.querySelectorAll('.touch-pad').forEach((pad) => {
    const p = pad.id === 'touch-p2' ? P2 : P1;
    pad.querySelectorAll('.touch-stick').forEach((zone) => {
      const kind = zone.classList.contains('rotate') ? 'rotate' : 'move';
      const manager = nipplejs.create({
        zone,
        mode: 'static',
        position: { left: '50%', top: '50%' },
        size: STICK_SIZE,
        threshold: STICK_THRESHOLD,
        color: STICK_COLOR[kind],
        restOpacity: 0.7,
        fadeTime: 120,
      });
      const s = { player: p, kind, manager, dir: null };
      sticks.push(s);
      manager.on('start', () => sound.unlock());
      manager.on('move', (evt) => {
        const v = evt.data.vector;
        const dir = stickDirection(v.x, v.y, STICK_THRESHOLD);
        if (dir === s.dir) return;
        releaseStick(p, kind, s);
        if (dir) applyStickDir(p, kind, s, dir);
      });
      manager.on('end', () => releaseStick(p, kind, s));
    });
  });
}

function repositionSticks() {
  for (const s of sticks) s.manager.reposition();
}

// Swipe/tap gestures directly on the bottle.
function bindBoardGestures() {
  for (const p of ALL) {
    const canvas = p.dom.canvas;
    const g = createGestures({ step: () => Math.max(12, p.dom.cell || CELL.solo) });
    const run = (actions) => {
      if (!actions.length) return;
      sound.unlock();
      for (const act of actions) {
        if (act === 'rotate') pressAction(p, 'cw');
        else pressAction(p, act);
      }
    };
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // pointer capture is optional
      }
      g.down(e.clientX, e.clientY, e.timeStamp);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!g.active) return;
      e.preventDefault();
      run(g.move(e.clientX, e.clientY, e.timeStamp));
    });
    const finish = (e) => {
      if (!g.active) return;
      run(g.up(e.clientX, e.clientY, e.timeStamp));
    };
    canvas.addEventListener('pointerup', finish);
    canvas.addEventListener('pointercancel', () => g.cancel());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}

// Media query changes (rotating a tablet, DevTools device toggle).
if (touchMq) {
  const onChange = (e) => {
    touchMode = e.matches;
    applyTouchMode();
  };
  if (touchMq.addEventListener) touchMq.addEventListener('change', onChange);
  else if (touchMq.addListener) touchMq.addListener(onChange);
}
window.addEventListener('resize', () => {
  if (screens.game.classList.contains('active') && game.mode) layout(game.mode !== 'solo');
});
// Any real touch always switches the on-screen pad on.
window.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch' && !touchMode) {
    touchMode = true;
    applyTouchMode();
  }
}, { passive: true });

document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.phase === 'run') togglePause();
});

// ------------------------------------------------------------ events & loop
function processEvents(p) {
  for (const e of p.s.drainEvents()) {
    switch (e.type) {
      case 'move':
        sound.sfx('move');
        break;
      case 'rotate':
        sound.sfx('rotate');
        break;
      case 'lock':
        sound.sfx('drop');
        break;
      case 'clear':
        if (e.chain > 1) {
          sound.sfx('chain');
          banner(p, `CADENA ×${e.chain}`);
        } else {
          sound.sfx(e.viruses > 0 ? 'virus' : 'clear');
        }
        if (e.viruses > 0) {
          // Multijugador: solo un combo de 2+ virus a la vez envía virus al rival.
          // 2 eliminados -> 1 enviado, 3 -> 2, etc.
          const sendCount = sabotageCount(e.viruses);
          if (sendCount > 0) {
            if (game.mode === 'online' && p === P1) {
              net.send({ t: 'event', kind: 'clear', count: e.count, chain: e.chain, sendVirus: sendCount });
            } else if (game.mode === 'local') {
              const other = p === P1 ? P2 : P1;
              if (other.s && !other.done) {
                const sent = other.s.spawnRandomVirus(sendCount);
                if (sent > 0) {
                  sound.sfx('virus');
           toast(`¡${sent} virus enviado${sent > 1 ? 's' : ''} a ${other === P1 ? 'Jugador 1' : 'Jugador 2'}!`);
                }
              }
            }
          }
        }
        break;
      case 'win':
        sound.sfx('win');
        break;
      case 'gameover':
        sound.sfx('lose');
        break;
      case 'speedup':
        banner(p, '¡MÁS RÁPIDO!');
        sound.sfx('count');
        toast('La velocidad ha subido: las píldoras caen más rápido');
        break;
      default:
        break;
    }
  }
}

function step(dt) {
  for (const p of activePlayers()) {
    if (!p.s || game.phase !== 'run') break;
    tickInput(p, dt);
    p.s.update(dt);
    processEvents(p);
  }
  for (const p of activePlayers()) {
    if (game.phase !== 'run') break;
    if (p.s && p.s.finished && !p.done) onFinish(p);
  }
  if (game.mode === 'online' && P1.s && game.phase === 'run') {
    game.netTimer += dt;
    if (game.netTimer >= 100) {
      game.netTimer = 0;
      const s = P1.s;
      net.send({
        t: 'state',
        grid: s.grid,
        active: s.active,
        score: s.score,
        virusesLeft: countViruses(s.grid),
        state: s.state,
        next: s.nextPill,
      });
    }
  }
}

function viewOf(s) {
  return {
    grid: s.grid,
    active: s.active,
    clearing: s.state === 'clearing' ? s.clearCells.map((c) => c.i) : [],
    particles: s.particles,
    floaters: s.floaters,
    flash: s.flash,
  };
}

function paint(p, view, t) {
  const d = p.dom;
  if (!d.ctx || d.wrap.classList.contains('hidden')) return;
  drawBoard(d.ctx, d.W, d.H, view, { cell: d.cell, pad: PAD, t });
}

function hud(p, { score, virus, chain, next }) {
  const d = p.dom;
  set(d.score, score);
  set(d.virus, virus);
  set(d.level, game.level + 1);
  set(d.chain, chain);
  if (d.nctx && !d.wrap.classList.contains('hidden')) drawNext(d.nctx, next);
}

function render(now) {
  const s1 = P1.s;
  paint(P1, s1 ? viewOf(s1) : EMPTY_VIEW, now);
  if (s1) {
    hud(P1, {
      score: game.carry + s1.score,
      virus: countViruses(s1.grid),
      chain: s1.chain,
      next: s1.nextPill,
    });
  }

  if (game.mode === 'local') {
    const s2 = P2.s;
    paint(P2, s2 ? viewOf(s2) : EMPTY_VIEW, now);
    if (s2) {
      hud(P2, { score: s2.score, virus: countViruses(s2.grid), chain: s2.chain, next: s2.nextPill });
    }
  } else if (game.mode === 'online') {
    const r = game.online.remote;
    const view = r
      ? { grid: r.grid, active: r.active, clearing: [], particles: [], floaters: [], flash: 0 }
      : EMPTY_VIEW;
    paint(P2, view, now);
    if (r) hud(P2, { score: r.score, virus: r.virusesLeft, chain: 0, next: r.next });
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(100, now - last);
  last = now;
  if (game.phase === 'run') step(dt);
  render(now);
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------ online
const net = new Net(onNet, () => {
  if (game.mode === 'online' && game.phase !== 'idle') {
    game.phase = 'over';
    overlay({
      title: 'Conexión perdida',
      text: 'Se cerró la conexión con el servidor.',
      buttons: [{ label: 'Menú', primary: true, onClick: backToMenu }],
    });
  }
});

function onNet(msg) {
  const o = game.online;
  switch (msg.t) {
    case 'room_created':
      o.role = 'host';
      o.code = msg.code;
      setStatus('');
      showRoomPanel({ code: msg.code, role: 'host', opponent: o.opponent, waiting: true, level: roomConfig.level, viruses: roomConfig.viruses });
      break;
    case 'lobby':
      o.role = msg.you;
      o.code = msg.code;
      o.target = msg.target;
      if (msg.opponent) o.opponent = msg.opponent;
      setStatus('');
      showRoomPanel({ code: msg.code, role: msg.you, opponent: msg.opponent || null, waiting: true, level: msg.level, viruses: msg.viruses });
      toast(msg.opponent ? `${msg.opponent} está en la sala` : 'Sala lista');
      break;
    case 'config':
      showRoomPanel({ code: o.code, role: o.role, opponent: o.opponent, waiting: true, level: msg.level, viruses: msg.viruses });
      break;
    case 'ready_state': {
      const myReady = o.role === 'guest' ? msg.guestReady : msg.hostReady;
      const btn = $('btn-ready');
      btn.disabled = myReady;
      btn.textContent = myReady ? 'Esperando al rival…' : '¡Listo! Empezar';
      if (myReady && !(msg.hostReady && msg.guestReady)) {
        $('room-wait').textContent = 'Tú ya estás listo. Esperando al rival…';
      } else if (msg.hostReady || msg.guestReady) {
        $('room-wait').textContent = 'El rival está listo. Pulsa «¡Listo!» tú también.';
      }
      break;
    }
    case 'round_start':
      startOnlineRound({ ...msg, level: msg.level });
      break;
    case 'state':
      o.remote = msg;
      break;
    case 'event': {
      if (msg.chain > 1) toast(`Rival: cadena ×${msg.chain}`);
      const sendCount = Number(msg.sendVirus) || 0;
      if (sendCount > 0 && P1.s && !P1.done && game.phase === 'run') {
        const spawned = P1.s.spawnRandomVirus(sendCount);
        if (spawned > 0) {
          sound.sfx('virus');
          toast(`¡Tu rival te ha enviado ${spawned} virus!`);
        }
      }
      break;
    }
    case 'round_over':
      onRoundOver(msg);
      break;
    case 'rematch_request':
      toast('Tu rival quiere la revancha');
      break;
    case 'opponent_left':
      if (game.mode === 'online') onOpponentLeft();
      else {
        o.opponent = null;
        o.ready = false;
        showRoomPanel({ code: o.code, role: o.role, opponent: null, waiting: true });
        toast('El rival ha salido de la sala');
      }
      break;
    case 'error':
      setStatus(msg.message, true);
      break;
    default:
      break;
  }
}

async function onlineAction(msg) {
  const name = $('player-name').value.trim().slice(0, 16) || 'Jugador';
  try {
    await net.connect(name);
    net.send(msg);
  } catch (err) {
    setStatus(err.message, true);
  }
}

// ------------------------------------------------------------ wiring
function bindUi() {
  document.querySelectorAll('[data-action]').forEach((btn) =>
    btn.addEventListener('click', () => {
      sound.unlock();
      sound.sfx('menu');
      const a = btn.dataset.action;
      if (a === 'solo') startSolo(settings.level, false);
      else if (a === 'local') startLocal();
      else if (a === 'online') {
        setStatus('');
        show('online');
      } else if (a === 'back') {
        net.close();
        show('menu');
      }
    })
  );

  $('level').addEventListener('input', (e) => {
    settings.level = Number(e.target.value);
    $('level-out').textContent = settings.level + 1;
  });

  // Room creation: difficulty (level) and starting virus count, linked by default.
  const syncRoomConfig = () => {
    $('room-level-out').textContent = `Nivel ${roomConfig.level + 1}`;
    $('room-viruses-out').textContent = roomConfig.viruses;
  };
  $('room-level').addEventListener('input', (e) => {
    roomConfig.level = Number(e.target.value);
    roomConfig.viruses = virusCountForLevel(roomConfig.level);
    $('room-viruses').value = roomConfig.viruses;
    syncRoomConfig();
  });
  $('room-viruses').addEventListener('input', (e) => {
    roomConfig.viruses = Number(e.target.value);
    $('room-viruses-out').textContent = roomConfig.viruses;
  });
  syncRoomConfig();

  document.querySelectorAll('#speed-seg button').forEach((b) =>
    b.addEventListener('click', () => {
      settings.speed = b.dataset.speed;
      document.querySelectorAll('#speed-seg button').forEach((x) => x.classList.toggle('on', x === b));
      sound.unlock();
      sound.sfx('menu');
    })
  );

  $('music').addEventListener('change', (e) => {
    sound.unlock();
    sound.setMusic(e.target.checked);
  });
  $('sfx').addEventListener('change', (e) => sound.setSfx(e.target.checked));

  $('btn-pause').addEventListener('click', togglePause);
  $('btn-menu').addEventListener('click', backToMenu);

  bindTouchPads();
  bindBoardGestures();

  $('btn-create').addEventListener('click', () =>
    onlineAction({
      t: 'create',
      level: roomConfig.level,
      speed: settings.speed,
      viruses: roomConfig.viruses,
      target: Number($('rounds').value),
    })
  );
  const joinRoom = () => {
    const code = $('room-code').value.trim().toUpperCase();
    if (code.length !== 4) {
      setStatus('El código tiene 4 letras.', true);
      return;
    }
    setStatus('Conectando con la sala…');
    onlineAction({ t: 'join', code });
  };
  $('btn-join').addEventListener('click', joinRoom);
  $('room-code').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      joinRoom();
    }
  });
  $('btn-copy').addEventListener('click', copyRoomCode);
  $('btn-ready').addEventListener('click', sendReady);
  $('room-code').addEventListener('input', (e) => {
    e.target.value = e.target.value.toUpperCase();
  });
}

bindUi();
applyTouchMode();
show('menu');
requestAnimationFrame(frame);

// Read-only QA hook: lets the browser test inspect the live session.
window.pildorix = {
  state: () => ({
    phase: game.phase,
    mode: game.mode,
    viruses: P1.s ? countViruses(P1.s.grid) : null,
    session: P1.s ? { state: P1.s.state, active: P1.s.active, fallTimer: P1.s.fallTimer, interval: P1.s.fallIntervalMs, score: P1.s.score } : null,
  }),
  /** QA: send a protocol message on the current connection. */
  send: (msg) => net.send(msg),
};
