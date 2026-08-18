// Client networking for OVERDRIVE multiplayer.
// Connects to the relay server, sends our car state ~15Hz, and surfaces
// join / leave / state / fire events for the game to render remote players.
export class Net {
  constructor() {
    this.ws = null;
    this.connected = false;
    this.id = null;
    this.url = '';
    // callbacks set by the game
    this.onJoin = null;   // (id, carIndex, name)
    this.onLeave = null;  // (id)
    this.onState = null;  // (id, s)
    this.onFire = null;   // (id, key)
    this.onStatus = null; // (text)
    this._sendAcc = 0;
  }

  connect(url, carIndex, name) {
    this.url = url;
    return new Promise((resolve, reject) => {
      let settled = false;
      try {
        this.ws = new WebSocket(url);
      } catch (e) { reject(e); return; }

      const timeout = setTimeout(() => {
        if (!settled) { settled = true; try { this.ws.close(); } catch (e) {} reject(new Error('timeout')); }
      }, 6000);

      this.ws.onopen = () => {
        clearTimeout(timeout);
        this.connected = true;
        this.send({ type: 'join', room: 'main', carIndex, name });
        if (this.onStatus) this.onStatus('CONNECTED');
        if (!settled) { settled = true; resolve(); }
      };
      this.ws.onerror = () => {
        if (this.onStatus) this.onStatus('CONNECTION FAILED');
        if (!settled) { settled = true; clearTimeout(timeout); reject(new Error('error')); }
      };
      this.ws.onclose = () => {
        this.connected = false;
        if (this.onStatus) this.onStatus('DISCONNECTED');
      };
      this.ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        this._onMsg(m);
      };
    });
  }

  _onMsg(m) {
    switch (m.type) {
      case 'welcome': this.id = m.id; break;
      case 'roster': (m.players || []).forEach((p) => this.onJoin && this.onJoin(p.id, p.carIndex, p.name)); break;
      case 'join': this.onJoin && this.onJoin(m.id, m.carIndex, m.name); break;
      case 'leave': this.onLeave && this.onLeave(m.id); break;
      case 'state': this.onState && this.onState(m.id, m.s); break;
      case 'fire': this.onFire && this.onFire(m.id, m.key); break;
    }
  }

  send(o) { if (this.ws && this.connected) { try { this.ws.send(JSON.stringify(o)); } catch (e) {} } }

  // throttled state broadcast (call every frame; sends ~15/sec)
  tick(dt, state) {
    if (!this.connected) return;
    this._sendAcc += dt;
    if (this._sendAcc >= 1 / 15) { this._sendAcc = 0; this.send({ type: 'state', s: state }); }
  }

  fire(key) { this.send({ type: 'fire', key }); }

  close() {
    this.connected = false;
    if (this.ws) { try { this.ws.close(); } catch (e) {} this.ws = null; }
  }
}
