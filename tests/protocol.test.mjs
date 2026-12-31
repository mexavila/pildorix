// Integration test: two real WebSocket clients against the running server.
// Start the server first (node server.mjs) or let the test start it on a spare port.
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
    inbox.push(msg);
    for (let i = waiters.length - 1; i >= 0; i--) {
      if (waiters[i].type === msg.t) {
        waiters[i].resolve(msg);
        waiters.splice(i, 1);
      }
    }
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
          const hit = inbox.find((m) => m.t === type);
          if (hit) return resolve(hit);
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

  test.before(async () => {
    await startServer();
  });
  test.after(() => server && server.kill());

  test('create, join, round start and round over flow', async () => {
    const host = client();
    const guest = client();
    await host.open;
    await guest.open;

    host.send({ t: 'create', level: 2, speed: 'med', target: 2 });
    const created = await host.next('room_created');
    assert.match(created.code, /^[A-Z2-9]{4}$/);

    guest.send({ t: 'join', code: created.code.toLowerCase() });
    const joined = await guest.next('room_joined');
    assert.equal(joined.you, 'guest');

    const hostStart = await host.next('round_start');
    const guestStart = await guest.next('round_start');
    assert.equal(hostStart.seed, guestStart.seed, 'both players must share the same seed');
    assert.equal(hostStart.level, 2);

    // host loses the round -> guest wins
    host.send({ t: 'finish', won: false });
    const hostOver = await host.next('round_over');
    const guestOver = await guest.next('round_over');
    assert.equal(hostOver.winner, 'guest');
    assert.equal(guestOver.youWon, true);
    assert.equal(hostOver.youWon, false);
    assert.equal(hostOver.wins.guest, 1);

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
    await b.next('room_joined');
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
    await g.next('room_joined');
    await h.next('round_start');
    g.send({ t: 'leave' });
    const left = await h.next('opponent_left');
    assert.equal(left.t, 'opponent_left');
    h.close();
    g.close();
  });
