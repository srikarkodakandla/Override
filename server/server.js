// OVERDRIVE — realtime multiplayer relay server with rooms, passwords, a host,
// and host-controlled race start. Each client is authoritative over its own car;
// the server relays lobby state, car choices, the start signal, positions and fires.
const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('OVERDRIVE multiplayer server is running.\n');
});

const wss = new WebSocketServer({ server });

let nextId = 1;
const meta = new Map();   // ws  -> { id, room, name, carIndex }
const rooms = new Map();  // code -> { password, hostId, started }

function sendTo(ws, o) { if (ws.readyState === 1) ws.send(JSON.stringify(o)); }
function peers(room, except) {
  const out = [];
  for (const ws of wss.clients) {
    const m = meta.get(ws);
    if (m && m.room === room && ws !== except && ws.readyState === 1) out.push(ws);
  }
  return out;
}
function broadcast(room, o, except) { const s = JSON.stringify(o); for (const ws of peers(room, except)) ws.send(s); }

function roster(room) {
  const r = rooms.get(room), list = [];
  for (const ws of wss.clients) {
    const m = meta.get(ws);
    if (m && m.room === room) list.push({ id: m.id, name: m.name, carIndex: m.carIndex, host: !!(r && r.hostId === m.id) });
  }
  return list;
}
function sendLobby(room) {
  const r = rooms.get(room); if (!r) return;
  const list = roster(room);
  for (const ws of wss.clients) {
    const m = meta.get(ws);
    if (m && m.room === room) sendTo(ws, { type: 'lobby', code: room, started: r.started, players: list, youHost: r.hostId === m.id });
  }
}
function genCode() {
  const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = ''; for (let i = 0; i < 5; i++) s += c[Math.floor(Math.random() * c.length)];
  return rooms.has(s) ? genCode() : s;
}

wss.on('connection', (ws) => {
  const id = nextId++;
  meta.set(ws, { id, room: null, name: 'Player', carIndex: 0 });
  sendTo(ws, { type: 'welcome', id });

  ws.on('message', (data) => {
    let m; try { m = JSON.parse(data); } catch { return; }
    const c = meta.get(ws); if (!c) return;

    switch (m.type) {
      case 'create': {
        let code = (m.room || '').trim().toUpperCase().slice(0, 8) || genCode();
        if (rooms.has(code)) { sendTo(ws, { type: 'joinError', reason: 'Room code already taken — pick another.' }); return; }
        rooms.set(code, { password: String(m.password || ''), hostId: id, started: false });
        c.room = code; c.name = String(m.name || ('P' + id)).slice(0, 16); c.carIndex = m.carIndex | 0;
        sendTo(ws, { type: 'joined', code, youHost: true });
        sendLobby(code);
        break;
      }
      case 'join': {
        const code = (m.room || '').trim().toUpperCase();
        const r = rooms.get(code);
        if (!r) { sendTo(ws, { type: 'joinError', reason: 'Room not found — check the code.' }); return; }
        if (r.password && r.password !== String(m.password || '')) { sendTo(ws, { type: 'joinError', reason: 'Wrong password.' }); return; }
        if (r.started) { sendTo(ws, { type: 'joinError', reason: 'That race has already started.' }); return; }
        c.room = code; c.name = String(m.name || ('P' + id)).slice(0, 16); c.carIndex = m.carIndex | 0;
        sendTo(ws, { type: 'joined', code, youHost: false });
        sendLobby(code);
        break;
      }
      case 'car':
        c.carIndex = m.carIndex | 0;
        if (c.room) sendLobby(c.room);
        break;
      case 'start': {
        const r = rooms.get(c.room);
        if (r && r.hostId === c.id) { r.started = true; broadcast(c.room, { type: 'start' }, null); }
        break;
      }
      case 'state':
        if (c.room) broadcast(c.room, { type: 'state', id: c.id, s: m.s }, ws);
        break;
      case 'fire':
        if (c.room) broadcast(c.room, { type: 'fire', id: c.id, key: m.key }, ws);
        break;
    }
  });

  ws.on('close', () => {
    const c = meta.get(ws);
    meta.delete(ws);
    if (c && c.room) {
      broadcast(c.room, { type: 'leave', id: c.id }, null);
      const r = rooms.get(c.room);
      if (r) {
        const remaining = peers(c.room, null);
        if (remaining.length === 0) rooms.delete(c.room);
        else { if (r.hostId === c.id) r.hostId = meta.get(remaining[0]).id; sendLobby(c.room); }
      }
    }
  });
});

server.listen(PORT, () => console.log('OVERDRIVE multiplayer server listening on :' + PORT));
