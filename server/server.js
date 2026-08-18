// OVERDRIVE — realtime multiplayer relay server (WebSocket).
// Each client is authoritative over its own car; the server relays state,
// power-up fires, and join/leave to everyone else in the same room.
const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;

// A tiny HTTP server so hosts (Render/Railway/Fly) get a health check + can
// share the port; the WebSocket upgrades on the same server.
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('OVERDRIVE multiplayer server is running.\n');
});

const wss = new WebSocketServer({ server });

let nextId = 1;
const meta = new Map();   // ws -> { id, room, carIndex, name }

function roomPeers(room, except) {
  const out = [];
  for (const ws of wss.clients) {
    const m = meta.get(ws);
    if (m && m.room === room && ws !== except && ws.readyState === 1) out.push(ws);
  }
  return out;
}

function sendTo(ws, obj) { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); }
function broadcast(room, except, obj) {
  const s = JSON.stringify(obj);
  for (const ws of roomPeers(room, except)) ws.send(s);
}

wss.on('connection', (ws) => {
  const id = nextId++;
  meta.set(ws, { id, room: 'lobby', carIndex: 0, name: 'Player' });
  sendTo(ws, { type: 'welcome', id });

  ws.on('message', (data) => {
    let m; try { m = JSON.parse(data); } catch { return; }
    const c = meta.get(ws);
    if (!c) return;

    switch (m.type) {
      case 'join': {
        c.room = (m.room || 'lobby').slice(0, 24);
        c.carIndex = m.carIndex | 0;
        c.name = String(m.name || ('P' + id)).slice(0, 16);
        // hand the newcomer the current roster of the room
        const roster = roomPeers(c.room, ws).map((w) => {
          const mm = meta.get(w);
          return { id: mm.id, carIndex: mm.carIndex, name: mm.name };
        });
        sendTo(ws, { type: 'roster', players: roster });
        broadcast(c.room, ws, { type: 'join', id: c.id, carIndex: c.carIndex, name: c.name });
        break;
      }
      case 'state':
        // relay this car's transform to the room (unreliable-ish, high freq)
        broadcast(c.room, ws, { type: 'state', id: c.id, s: m.s });
        break;
      case 'fire':
        broadcast(c.room, ws, { type: 'fire', id: c.id, key: m.key });
        break;
      case 'ping':
        sendTo(ws, { type: 'pong', t: m.t });
        break;
    }
  });

  ws.on('close', () => {
    const c = meta.get(ws);
    meta.delete(ws);
    if (c) broadcast(c.room, null, { type: 'leave', id: c.id });
  });
});

server.listen(PORT, () => console.log('OVERDRIVE multiplayer server listening on :' + PORT));
