// Client networking for OVERDRIVE multiplayer (rooms + lobby + host start).
export class Net {
  constructor() {
    this.ws = null;
    this.connected = false;
    this.id = null;
    this.url = '';
    this._name = 'YOU';
    this._sendAcc = 0;
    // callbacks set by the game
    this.onJoined = null;    // (code, youHost)
    this.onJoinError = null; // (reason)
    this.onLobby = null;     // ({code, players, youHost, started})
    this.onStart = null;     // ()
    this.onState = null;     // (id, s)
    this.onFire = null;      // (id, key)
    this.onLeave = null;     // (id)
    this.onStatus = null;    // (text)
  }

  // Opens the socket. `intent` = {mode:'create'|'join', room, password, carIndex, name}
  // Resolves once the socket is OPEN (the join result then arrives via onJoined/onJoinError).
  connect(url, intent) {
    this.url = url;
    this._intent = intent;
    return new Promise((resolve, reject) => {
      let settled = false;
      try { this.ws = new WebSocket(url); } catch (e) { reject(e); return; }

      const timeout = setTimeout(() => {
        if (!settled) { settled = true; try { this.ws.close(); } catch (e) {} reject(new Error('timeout')); }
      }, 9000);

      this.ws.onopen = () => {
        clearTimeout(timeout);
        this.connected = true;
        this.send({ type: intent.mode, room: intent.room, password: intent.password, carIndex: intent.carIndex, name: intent.name });
        if (this.onStatus) this.onStatus('CONNECTED');
        if (!settled) { settled = true; resolve(); }
      };
      this.ws.onerror = () => {
        if (this.onStatus) this.onStatus('CONNECTION FAILED');
        if (!settled) { settled = true; clearTimeout(timeout); reject(new Error('error')); }
      };
      this.ws.onclose = () => { this.connected = false; if (this.onStatus) this.onStatus('DISCONNECTED'); };
      this.ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } this._onMsg(m); };
    });
  }

  _onMsg(m) {
    switch (m.type) {
      case 'welcome': this.id = m.id; break;
      case 'joined': this.onJoined && this.onJoined(m.code, m.youHost); break;
      case 'joinError': this.onJoinError && this.onJoinError(m.reason); break;
      case 'lobby': this.onLobby && this.onLobby(m); break;
      case 'start': this.onStart && this.onStart(); break;
      case 'state': this.onState && this.onState(m.id, m.s); break;
      case 'fire': this.onFire && this.onFire(m.id, m.key); break;
      case 'leave': this.onLeave && this.onLeave(m.id); break;
    }
  }

  send(o) { if (this.ws && this.connected) { try { this.ws.send(JSON.stringify(o)); } catch (e) {} } }

  setCar(carIndex) { this.send({ type: 'car', carIndex }); }
  start() { this.send({ type: 'start' }); }
  fire(key) { this.send({ type: 'fire', key }); }

  // throttled state broadcast (~15/sec)
  tick(dt, state) {
    if (!this.connected) return;
    this._sendAcc += dt;
    if (this._sendAcc >= 1 / 15) { this._sendAcc = 0; this.send({ type: 'state', s: state }); }
  }

  close() {
    this.connected = false;
    if (this.ws) { try { this.ws.close(); } catch (e) {} this.ws = null; }
  }
}
