// Integration test: real WebSocket clients against a server on a spare port.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3917;
const URL_WS = `ws://localhost:${PORT}/ws`;

let server;

function startServer() {
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, [path.join(here, '..', 'server.mjs')], {
      env: { ...process.env, PORT: String(PORT) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    server.stdout.on('data', (d) => {
      if (String(d).includes('Pildorix')) resolve();
    });
    server.on('error', reject);
    setTimeout(() => reject(new Error('server did not start')), 4000);
  });
}

function client() {
  const ws = new WebSocket(URL_WS);
  const inbox = [];
  const waiters = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    let delivered = false;
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].type === msg.t) {
        waiters[i].resolve(msg);
        waiters.splice(i, 1);
        delivered = true;
        break;
      }
    }
    if (!delivered) inbox.push(msg);
  };
  const open = new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = () => rej(new Error('ws error'));
  });
  return {
    ws,
    open,
    send: (o) => ws.send(JSON.stringify(o)),
    next: (type, ms = 2000) =>
      new Promise((resolve, reject) => {
        const idx = inbox.findIndex((m) => m.t === type);
        if (idx !== -1) return resolve(inbox.splice(idx, 1)[0]);
        const timer = setTimeout(() => reject(new Error(`timeout waiting for ${type}`)), ms);
        waiters.push({
          type,
          resolve: (m) => {
            clearTimeout(timer);
            resolve(m);
          },
        });
      }),
    close: () => ws.close(),
  };
}

/** Host creates a room, guest joins, both press ready, returns the pair. */
async function startedPair(level = 0, target = 2) {
  const host = client();
  const guest = client();
  await Promise.all([host.open, guest.open]);
  host.send({ t: 'create', level, speed: 'med', target });
  const created = await host.next('room_created');
  guest.send({ t: 'join', code: created.code });
  await guest.next('lobby');
  await host.next('lobby');
  host.send({ t: 'ready' });
  guest.send({ t: 'ready' });
  const hostStart = await host.next('round_start');
  const guestStart = await guest.next('round_start');
  return { host, guest, code: created.code, hostStart, guestStart };
}

test.before(async () => {
  await startServer();
});
test.after(() => server && server.kill());

test('join puts both players in the lobby and only both ready starts the round', async () => {
  const host = client();
  const guest = client();
  await Promise.all([host.open, guest.open]);

  host.send({ t: 'create', level: 2, speed: 'med', target: 2 });
  const created = await host.next('room_created');
  assert.match(created.code, /^[A-Z2-9]{4}$/);

  guest.send({ t: 'join', code: created.code.toLowerCase() });
  const guestLobby = await guest.next('lobby');
  const hostLobby = await host.next('lobby');
  assert.equal(guestLobby.you, 'guest');
  assert.equal(hostLobby.you, 'host');
  assert.equal(hostLobby.opponent, 'Jugador');

  // Only the host is ready: no round may start yet.
  host.send({ t: 'ready' });
  const state1 = await guest.next('ready_state');
  assert.equal(state1.hostReady, true);
  assert.equal(state1.guestReady, false);

  // Guest presses ready: the round starts for both with the same seed.
  guest.send({ t: 'ready' });
  const hostStart = await host.next('round_start');
  const guestStart = await guest.next('round_start');
  assert.equal(hostStart.seed, guestStart.seed, 'both players must share the same seed');
  assert.equal(hostStart.level, 2);

  host.close();
  guest.close();
});

test('round over flow: someone who loses by filling the bottle loses the round', async () => {
  const { host, guest } = await startedPair(0, 2);

  host.send({ t: 'finish', won: false });
  const hostOver = await host.next('round_over');
  const guestOver = await guest.next('round_over');
  assert.equal(hostOver.winner, 'guest');
  assert.equal(guestOver.youWon, true);
  assert.equal(hostOver.youWon, false);
  assert.equal(hostOver.wins.guest, 1);
  assert.equal(hostOver.matchOver, false);

  // Next round requires both to press ready again.
  host.send({ t: 'ready' });
  const state = await guest.next('ready_state');
  assert.equal(state.hostReady, true);
  assert.equal(state.guestReady, false);
  guest.send({ t: 'ready' });
  const hostNext = await host.next('round_start');
  await guest.next('round_start');
  assert.equal(hostNext.round, 2);

  host.close();
  guest.close();
});

test('invalid room codes are rejected and full rooms refuse a third player', async () => {
  const a = client();
  const b = client();
  const c = client();
  await Promise.all([a.open, b.open, c.open]);

  b.send({ t: 'join', code: 'ZZZZ' });
  const err = await b.next('error');
  assert.match(err.message, /no encontrada/i);

  a.send({ t: 'create', level: 0, speed: 'low', target: 1 });
  const room = await a.next('room_created');
  b.send({ t: 'join', code: room.code });
  await b.next('lobby');
  c.send({ t: 'join', code: room.code });
  const full = await c.next('error');
  assert.match(full.message, /llena/i);

  a.close();
  b.close();
  c.close();
});

test('leaving a room notifies the rival', async () => {
  const h = client();
  const g = client();
  await Promise.all([h.open, g.open]);
  h.send({ t: 'create', level: 0, speed: 'med', target: 1 });
  const room = await h.next('room_created');
  g.send({ t: 'join', code: room.code });
  await g.next('lobby');
  await h.next('lobby');
  g.send({ t: 'leave' });
  const left = await h.next('opponent_left');
  assert.equal(left.t, 'opponent_left');
  h.close();
  g.close();
});

test('a late finish from the loser does not award a second point', async () => {
  const { host, guest } = await startedPair(0, 2);
  host.send({ t: 'finish', won: true });
  const first = await host.next('round_over');
  const guestFirst = await guest.next('round_over');
  assert.equal(first.wins.host, 1);
  assert.equal(guestFirst.wins.host, 1);
  guest.send({ t: 'finish', won: false });
  await new Promise((r) => setTimeout(r, 200));
  const extra = await host.next('round_over', 300).catch(() => null);
  assert.equal(extra, null, 'late finish must be ignored');
  const guestExtra = await guest.next('round_over', 50).catch(() => null);
  assert.equal(guestExtra, null, 'guest must not receive a second round_over');
  host.close();
  guest.close();
});

test('virus destruction event is forwarded with the sabotage count', async () => {
  const { host, guest } = await startedPair(0, 1);
  host.send({ t: 'event', kind: 'clear', count: 4, chain: 1, sendVirus: 2 });
  const ev = await guest.next('event');
  assert.equal(ev.kind, 'clear');
  assert.equal(ev.sendVirus, 2);
  host.close();
  guest.close();
});

test('room creator configures difficulty and starting viruses; both players get them', async () => {
  const host = client();
  const guest = client();
  await Promise.all([host.open, guest.open]);

  host.send({ t: 'create', level: 7, viruses: 30, speed: 'high', target: 2 });
  const created = await host.next('room_created');
  guest.send({ t: 'join', code: created.code });
  const guestLobby = await guest.next('lobby');
  const hostLobby = await host.next('lobby');
  assert.equal(guestLobby.level, 7);
  assert.equal(guestLobby.viruses, 30);
  assert.equal(hostLobby.level, 7);
  assert.equal(hostLobby.viruses, 30);

  host.send({ t: 'ready' });
  guest.send({ t: 'ready' });
  const hostStart = await host.next('round_start');
  const guestStart = await guest.next('round_start');
  assert.equal(hostStart.level, 7);
  assert.equal(hostStart.viruses, 30);
  assert.equal(guestStart.level, 7);
  assert.equal(guestStart.viruses, 30);
  assert.equal(hostStart.seed, guestStart.seed);

  host.close();
  guest.close();
});

test('virus count is clamped by the server and omitted count falls back to the level curve', async () => {
  const host = client();
  const guest = client();
  await Promise.all([host.open, guest.open]);

  host.send({ t: 'create', level: 0, viruses: 500, speed: 'med', target: 1 });
  const created = await host.next('room_created');
  guest.send({ t: 'join', code: created.code });
  const lobby = await guest.next('lobby');
  assert.equal(lobby.viruses, 84);
  host.close();
  guest.close();

  const h2 = client();
  const g2 = client();
  await Promise.all([h2.open, g2.open]);
  h2.send({ t: 'create', level: 3, speed: 'med', target: 1 });
  const room = await h2.next('room_created');
  g2.send({ t: 'join', code: room.code });
  const lobby2 = await g2.next('lobby');
  assert.equal(lobby2.viruses, null, 'no explicit count: clients use the level curve');
  h2.send({ t: 'ready' });
  g2.send({ t: 'ready' });
  const start = await g2.next('round_start');
  assert.equal(start.level, 3);
  assert.equal(start.viruses, null);
  h2.close();
  g2.close();
});
