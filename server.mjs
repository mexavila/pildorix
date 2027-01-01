// Minimal RFC 6455 WebSocket server + static file server. Zero dependencies.
// Run with: node server.mjs  (PORT env optional, default 3000)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 3000);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};

// ------------
// Static HTTP server
// ------------
const server = http.createServer((req, res) => {
  try {
    const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    // Block path traversal
    const full = path.resolve(PUBLIC_DIR, rel);
    if (!full.startsWith(PUBLIC_DIR)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    let stat = null;
    try {
      stat = fs.statSync(full);
    } catch {
      stat = null;
    }
    let file = full;
    if (stat && stat.isDirectory()) {
      file = path.join(full, 'index.html');
      stat = fs.existsSync(file) ? fs.statSync(file) : null;
    }
    if (!stat) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('404 — No encontrado');
      return;
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(file).pipe(res);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain' }).end('Error interno');
  }
});

// ------------
// WebSocket implementation (text frames only, fragmentation-safe)
// ------------
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const clients = new Set(); // { socket, send, room, id, name }

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  socket.setNoDelay(true);

  let buffer = Buffer.alloc(0);
  let fragmented = [];
  const client = {
    socket,
    id: crypto.randomBytes(6).toString('hex'),
    room: null,
    name: 'Jugador',
    send(payload) {
      if (socket.destroyed) return;
      const data = Buffer.from(typeof payload === 'string' ? payload : JSON.stringify(payload), 'utf8');
      const header = frameHeader(0x1, data.length);
      socket.write(Buffer.concat([header, data]));
    },
    sendRaw(opcode, data) {
      if (socket.destroyed) return;
      socket.write(Buffer.concat([frameHeader(opcode, data.length), data]));
    },
  };
  clients.add(client);

  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    let frame;
    while ((frame = parseFrame(buffer))) {
      buffer = buffer.subarray(frame.consumed);
      handleFrame(client, frame, fragmented);
    }
  });
  const cleanup = () => {
    clients.delete(client);
    leaveRoom(client);
  };
  socket.on('close', cleanup);
  socket.on('error', cleanup);
});

function frameHeader(opcode, len) {
  const out = [];
  out.push(0x80 | opcode);
  if (len < 126) {
    out.push(len);
  } else if (len < 65536) {
    out.push(126, (len >> 8) & 0xff, len & 0xff);
  } else {
    out.push(127);
    const b = Buffer.alloc(8);
    b.writeBigUInt64BE(BigInt(len));
    out.push(...b);
  }
  return Buffer.from(out);
}

function parseFrame(buf) {
  if (buf.length < 2) return null;
  const b0 = buf[0];
  const b1 = buf[1];
  const fin = (b0 & 0x80) !== 0;
  const opcode = b0 & 0x0f;
  const masked = (b1 & 0x80) !== 0;
  let len = b1 & 0x7f;
  let offset = 2;
  if (len === 126) {
    if (buf.length < 4) return null;
    len = buf.readUInt16BE(2);
    offset = 4;
  } else if (len === 127) {
    if (buf.length < 10) return null;
    const hi = buf.readUInt32BE(2);
    const lo = buf.readUInt32BE(6);
    len = hi * 4294967296 + lo;
    offset = 10;
  }
  const maskLen = masked ? 4 : 0;
  if (buf.length < offset + maskLen + len) return null;
  let payload = buf.subarray(offset + maskLen, offset + maskLen + len);
  if (masked) {
    const mask = buf.subarray(offset, offset + 4);
    const unmasked = Buffer.alloc(len);
    for (let i = 0; i < len; i++) unmasked[i] = payload[i] ^ mask[i % 4];
    payload = unmasked;
  }
  return { fin, opcode, payload, consumed: offset + maskLen + len };
}

function handleFrame(client, frame, fragmented) {
  // Control frames
  if (frame.opcode === 0x8) {
    client.sendRaw(0x8, Buffer.alloc(0));
    client.socket.end();
    return;
  }
  if (frame.opcode === 0x9) {
    client.sendRaw(0xa, frame.payload);
    return;
  }
  if (frame.opcode === 0xa) return; // pong

  const isText = frame.opcode === 0x1 || frame.opcode === 0x0;
  if (!isText) return;

  if (frame.opcode === 0x1) fragmented.length = 0;
  fragmented.push(frame.payload);
  if (!frame.fin) return;

  const text = Buffer.concat(fragmented).toString('utf8');
  fragmented.length = 0;
  let msg;
  try {
    msg = JSON.parse(text);
  } catch {
    return;
  }
  handleMessage(client, msg);
}

// -------------------
// Rooms & game protocol
// ------------
/** room = { code, host: client, guest: client|null, config, seed, rounds: {host,guest}, started } */
const rooms = new Map();

function makeCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = '';
    for (let i = 0; i < 4; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  } while (rooms.has(code));
  return code;
}

function send(client, msg) {
  client.send(msg);
}

function leaveRoom(client) {
  const room = client.room;
  if (!room) return;
  client.room = null;
  const other = room.host === client ? room.guest : room.host;
  if (other) {
    other.room = null;
    send(other, { t: 'opponent_left' });
  }
  if (room.roundTimer) clearTimeout(room.roundTimer);
  rooms.delete(room.code);
}

function roundReset(room) {
  const seed = Math.floor(Math.random() * 0xffffffff) >>> 0;
  room.seed = seed;
  room.roundOver = false;
  room.phase = 'playing';
  room.ready = new Set();
  const start = {
    t: 'round_start',
    seed,
    level: room.config.level,
    viruses: room.config.viruses,
    speed: room.config.speed,
    round: room.round || 1,
    wins: { host: room.wins?.host || 0, guest: room.wins?.guest || 0 },
    target: room.target || 2,
  };
  send(room.host, { ...start });
  send(room.guest, { ...start });
}

function startMatch(room) {
  room.wins = { host: 0, guest: 0 };
  room.round = 1;
  room.roundOver = false;
  roundReset(room);
}

/** Both players pressed "¡Listo!": start the next round or a new match. */
function tryReady(room) {
  if (!room.guest) return;
  if (room.ready.size < 2) return;
  room.ready = new Set();
  if (room.phase === 'lobby' || room.phase === 'matchover') startMatch(room);
  else if (room.phase === 'roundover') roundReset(room);
}

function handleMessage(client, msg) {
  if (!client || !msg || typeof msg !== 'object') return;
  const type = msg.t;

  if (type === 'ping') {
    send(client, { t: 'pong' });
    return;
  }

  if (type === 'hello') {
    if (typeof msg.name === 'string') client.name = msg.name.slice(0, 16) || 'Jugador';
    send(client, { t: 'hello_ok', id: client.id });
    return;
  }

  // ---------- lobby actions
  if (type === 'create') {
    if (client.room) leaveRoom(client);
    const code = makeCode();
    const room = {
      code,
      host: client,
      guest: null,
      config: {
        level: clampLevel(msg.level),
        viruses: clampViruses(msg.viruses),
        speed: ['low', 'med', 'high'].includes(msg.speed) ? msg.speed : 'med',
      },
      target: [1, 2, 3].includes(msg.target) ? msg.target : 2,
      wins: { host: 0, guest: 0 },
      round: 0,
      phase: 'lobby',
      ready: new Set(),
      roundOver: false,
    };
    client.room = room;
    rooms.set(code, room);
    send(client, { t: 'room_created', code, you: 'host' });
    return;
  }

  if (type === 'join') {
    if (client.room) leaveRoom(client);
    const code = String(msg.code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) {
      send(client, { t: 'error', message: 'Sala no encontrada. Revisa el código.' });
      return;
    }
    if (room.guest) {
      send(client, { t: 'error', message: 'La sala ya está llena.' });
      return;
    }
    room.guest = client;
    client.room = room;
    room.phase = 'lobby';
    room.ready = new Set();
    const info = {
      t: 'lobby',
      code,
      target: room.target,
      level: room.config.level,
      viruses: room.config.viruses,
      speed: room.config.speed,
    };
    send(room.host, { ...info, you: 'host', opponent: client.name });
    send(room.guest, { ...info, you: 'guest', opponent: room.host.name });
    return;
  }

  if (type === 'leave') {
    leaveRoom(client);
    return;
  }

  // "¡Listo!" (or rematch): both players must be ready before a round starts.
  if (type === 'ready' || type === 'rematch') {
    const room = client.room;
    if (!room || !room.guest || room.phase === 'playing') return;
    room.ready.add(client);
    const state = {
      t: 'ready_state',
      hostReady: room.ready.has(room.host),
      guestReady: room.ready.has(room.guest),
    };
    send(room.host, state);
    send(room.guest, state);
    tryReady(room);
    return;
  }

  if (type === 'update_config') {
    const room = client.room;
    if (!room || room.host !== client || !room.guest) return;
    room.config.level = clampLevel(msg.level);
    room.config.viruses = clampViruses(msg.viruses);
    room.config.speed = ['low', 'med', 'high'].includes(msg.speed) ? msg.speed : 'med';
    send(room.guest, {
      t: 'config',
      level: room.config.level,
      viruses: room.config.viruses,
      speed: room.config.speed,
    });
    return;
  }

  if (type === 'restart') {
    const room = client.room;
    if (!room || !room.guest) return;
    startMatch(room);
    return;
  }

  // ---------- gameplay sync
  if (type === 'state' || type === 'finish' || type === 'event') {
    const room = client.room;
    if (!room || !room.guest || room.phase !== 'playing') return;
    const other = room.host === client ? room.guest : room.host;
    if (!other) return;
    if (type === 'state') {
      send(other, {
        t: 'state',
        grid: msg.grid,
        active: msg.active,
        score: msg.score,
        virusesLeft: msg.virusesLeft,
        state: msg.state,
        next: msg.next,
      });
      return;
    }
    if (type === 'event') {
      const sendVirus = Math.max(0, Math.min(40, Number(msg.sendVirus) || 0));
      send(other, {
        t: 'event',
        kind: msg.kind,
        count: msg.count,
        chain: msg.chain,
        sendVirus,
      });
      return;
    }
    if (type === 'finish') {
      // Only the first finish of the round counts; late finishes (the other
      // bottle filling at the same time) must not award a second point.
      if (room.roundOver) return;
      room.roundOver = true;
      const youWin = msg.won === true;
      const winner = youWin ? (client === room.host ? 'host' : 'guest') : client === room.host ? 'guest' : 'host';
      room.wins[winner] = (room.wins[winner] || 0) + 1;
      const matchOver = room.wins[winner] >= room.target;
      const payload = {
        t: 'round_over',
        winner,
        wins: { host: room.wins.host, guest: room.wins.guest },
        target: room.target,
        matchOver,
        round: room.round,
      };
      send(room.host, { ...payload, youWon: winner === 'host' });
      send(room.guest, { ...payload, youWon: winner === 'guest' });
      if (matchOver) {
        room.phase = 'matchover';
        room.ready = new Set();
        room.started = false;
        room.rematchVotes = new Set();
      } else {
        room.round += 1;
        room.roundOver = false;
        room.phase = 'roundover';
        room.ready = new Set();
      }
    }
  }
}

function clampLevel(v) {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(20, n));
}

/** Explicit starting virus count; null means "use the level curve". */
function clampViruses(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return null;
  return Math.max(1, Math.min(84, n));
}

// Heartbeat to drop dead connections.
setInterval(() => {
  for (const c of clients) {
    if (c.socket.destroyed) {
      clients.delete(c);
      leaveRoom(c);
    }
  }
}, 5000);

server.listen(PORT, () => {
  console.log(`Pildorix → http://localhost:${PORT}`);
});
