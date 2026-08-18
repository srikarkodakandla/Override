import { POWER } from './powerups.js';

export class HUD {
  constructor(track) {
    this.el = {
      hud: document.getElementById('hud'),
      posNum: document.getElementById('posNum'),
      fieldNum: document.getElementById('fieldNum'),
      lapNum: document.getElementById('lapNum'),
      lapTot: document.getElementById('lapTot'),
      speed: document.getElementById('speedNum'),
      hpFill: document.getElementById('hpFill'),
      slots: document.getElementById('slots'),
      nextAt: document.getElementById('nextAt'),
      fans: document.getElementById('fansNum'),
      eventPop: document.getElementById('eventPop'),
      rival: document.getElementById('rivalBanner'),
      rvName: document.getElementById('rvName'),
      rvAct: document.getElementById('rvAct'),
      boost: [...document.querySelectorAll('#boostBar i')],
      msg: document.getElementById('msg'),
    };
    this.slotEls = [];
    for (let i = 0; i < 3; i++) {
      const d = document.createElement('div');
      d.className = 'slot';
      d.innerHTML = '<div class="icon"></div><div class="name"></div>';
      this.el.slots.appendChild(d);
      this.slotEls.push(d);
    }
    this.mini = document.getElementById('miniCanvas');
    this.mctx = this.mini.getContext('2d');
    this._miniBounds(track);
  }

  show() { this.el.hud.classList.remove('hidden'); }
  hide() { this.el.hud.classList.add('hidden'); }

  setLaps(total) { this.el.lapTot.textContent = total; }

  update(player, position, fieldSize, totalLaps) {
    this.el.posNum.textContent = position;
    this.el.fieldNum.textContent = fieldSize;
    this.el.lapNum.textContent = Math.min(player.lap + 1, totalLaps);
    this.el.speed.textContent = player.speedKmh;
    this.el.hpFill.style.width = (player.health / player.maxHealth * 100) + '%';
    // boost segments reflect remaining boost time
    const segs = Math.round((player.boostTime / 2.2) * this.el.boost.length);
    for (let i = 0; i < this.el.boost.length; i++) this.el.boost[i].classList.toggle('on', i < segs);

    for (let i = 0; i < 3; i++) {
      const el = this.slotEls[i];
      const key = player.items[i];
      if (key) {
        const def = POWER[key];
        el.classList.add('filled');
        el.classList.toggle('primary', i === 0);
        el.style.setProperty('--pc', '#' + def.color.toString(16).padStart(6, '0'));
        el.querySelector('.icon').textContent = def.icon;
        el.querySelector('.name').textContent = def.label;
      } else {
        el.classList.remove('filled', 'primary');
        el.querySelector('.icon').textContent = '';
        el.querySelector('.name').textContent = '';
      }
    }
  }

  msg(text, holdMs = 0) {
    const el = this.el.msg;
    el.textContent = text;
    el.style.opacity = '1';
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');  // restart pop
    if (holdMs > 0) setTimeout(() => (el.style.opacity = '0'), holdMs);
  }
  clearMsg() { this.el.msg.style.opacity = '0'; }

  setWeather(label) {
    const glyph = label === 'GOLDEN' ? '🌅' : '☀';
    const wx = document.getElementById('wxChip'); if (wx) wx.textContent = glyph + ' ' + label;
    const wh = document.getElementById('wxHud'); if (wh) wh.textContent = glyph + ' ' + label;
  }

  setFans(n) { this.el.fans.textContent = n; }

  setNext(text) { this.el.nextAt.textContent = text || '—'; }

  // centre event popup, e.g. "SEEKER HIT +15"
  event(text) {
    const el = this.el.eventPop;
    el.textContent = text;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  }

  // bottom-left rival action banner
  rival(name, action, color) {
    const el = this.el.rival;
    this.el.rvName.textContent = name;
    this.el.rvName.style.color = color || '#fff';
    this.el.rvAct.textContent = action;
    el.classList.remove('hidden');
    el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    clearTimeout(this._rivalT);
    this._rivalT = setTimeout(() => el.classList.add('hidden'), 2400);
  }

  _miniBounds(track) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < track.sampleCount; i++) {
      const s = track.sampleAt(i);
      minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
      minZ = Math.min(minZ, s.z); maxZ = Math.max(maxZ, s.z);
    }
    const pad = 20;
    this.mb = { minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
  }

  _mp(x, z) {
    const b = this.mb, W = this.mini.width, H = this.mini.height;
    return [((x - b.minX) / (b.maxX - b.minX)) * W, ((z - b.minZ) / (b.maxZ - b.minZ)) * H];
  }

  drawMini(track, vehicles, player) {
    const ctx = this.mctx, W = this.mini.width, H = this.mini.height;
    ctx.clearRect(0, 0, W, H);
    // track path
    ctx.beginPath();
    for (let i = 0; i <= track.sampleCount; i += 6) {
      const s = track.sampleAt(i);
      const [x, y] = this._mp(s.x, s.z);
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(23,224,255,0.55)';
    ctx.lineWidth = 5; ctx.stroke();

    for (const v of vehicles) {
      const [x, y] = this._mp(v.group.position.x, v.group.position.z);
      ctx.beginPath();
      ctx.arc(x, y, v === player ? 5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = v === player ? '#ffffff' : '#' + v.glowColor.toString(16).padStart(6, '0');
      ctx.fill();
      if (v === player) { ctx.lineWidth = 2; ctx.strokeStyle = '#17e0ff'; ctx.stroke(); }
    }
  }
}
