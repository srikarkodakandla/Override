import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

import { Track } from './track.js';
import { Vehicle } from './vehicle.js';
import { AIController } from './ai.js';
import { PowerManager } from './powerups.js';
import { HUD } from './hud.js';
import { Weather, WEATHER_KEYS } from './weather.js';
import { Audio } from './audio.js';
import { CARS, statBars } from './cars.js';
import { Net } from './net.js';
import { CAREER_EVENTS, CareerState, evalObjective, objProgress } from './career.js';
import { keys, consumePress, touchSet, touchTap } from './input.js';

const TOTAL_LAPS = 3;
const FIELD = 6;                          // racers per race
const GRID_SLOTS = [3, 0, 1, 2, 4, 5];    // racer index -> grid slot (player at 3)
const SHOWROOM = new THREE.Vector3(0, 0, -900);

const CAM_MODES = [
  { dist: 10, height: 4.6, look: 7 },   // chase
  { dist: 16, height: 7.5, look: 6 },   // far
  { dist: 1.2, height: 1.5, look: 20 }, // bumper-ish
];

class Game {
  constructor() {
    this._initRenderer();
    this._initScene();

    this.track = new Track(this.scene);
    this.power = new PowerManager(this.scene, this.track);
    this.hud = new HUD(this.track);
    this.hud.setLaps(TOTAL_LAPS);

    this.weather = new Weather(this.scene, this.renderer);
    this.weather.setRoad(this.track.roadMaterial);
    this.weatherKey = 'morning';               // bright daylight default
    this.hud.setWeather(this.weather.set(this.weatherKey));

    this.audio = new Audio();
    this.power.audio = this.audio;
    this._prevItems = 0;

    // multiplayer
    this.net = new Net();
    this.remotes = new Map();   // netId -> Vehicle
    this.online = false;
    this.paused = false;
    this._wireNet();

    // career
    this.career = new CareerState();
    this.careerMode = false;
    this.careerEvent = null;
    this.totalLaps = TOTAL_LAPS;
    this.careerStats = { landed: 0, pickups: 0, gotWrecked: false, fans: 0 };

    // one Vehicle per car in the roster (reused across races)
    this.vehicles = CARS.map((c) => new Vehicle(this.scene, c));
    this.controllers = [];
    this.selIndex = CARS.findIndex((c) => c.id === 'falcon');
    if (this.selIndex < 0) this.selIndex = 0;
    this.player = this.vehicles[this.selIndex];
    this.racers = [this.player, ...this.vehicles.filter((v) => v !== this.player).slice(0, FIELD - 1)];
    for (const v of this.vehicles) v.group.visible = this.racers.includes(v);
    this._buildShowroom();

    this.camMode = 0;
    this.camPos = new THREE.Vector3(0, 40, 60);
    this.started = false;
    this.finishedRace = false;
    this.finishOrder = [];
    this.clock = new THREE.Clock();
    this.rng = Math.random;

    // camera dynamics
    this.camRoll = 0;
    this.shake = 0;
    this._lastHit = 0;
    this.finishAng = 0;

    // cinematic title camera: a looping sequence of scripted shots
    this.menuShots = this._buildMenuShots();
    this.menuShotIndex = 0;
    this.menuShotT = 0;
    this.menuLook = null;

    // idle the field on the grid + run the cinematic menu flythrough
    this.menuMode = true;
    this.menuT = 0;
    this._resetGrid();

    this.isMobile = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
    this._wireUI();
    this._wireTouch();
    window.addEventListener('resize', () => this._resize());
    window.__game = this;

    document.getElementById('loading').classList.add('hidden');
    document.getElementById('menu').classList.remove('hidden');

    this.renderer.setAnimationLoop(() => this._frame());
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const touch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, touch ? 1.5 : 2));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.35;
    document.getElementById('app').appendChild(this.renderer.domElement);
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xbcd2e4);
    this.scene.fog = new THREE.FogExp2(0xbcd2e4, 0.00055);

    this.camera = new THREE.PerspectiveCamera(64, innerWidth / innerHeight, 0.5, 2000);
    this.camera.position.set(0, 40, 60);

    // image-based reflections (studio env) so metals/paint reflect realistically
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    // bright morning daylight (env now provides ambient fill, so direct lights are lower)
    this.scene.add(new THREE.HemisphereLight(0xcfe0f2, 0x6b6656, 0.7));
    this.scene.add(new THREE.AmbientLight(0xb8c6d6, 0.25));
    const sun = new THREE.DirectionalLight(0xfff2d8, 2.2);   // warm morning sun
    sun.position.set(180, 210, 140);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    const d = 520;
    sun.shadow.camera.left = -d; sun.shadow.camera.right = d;
    sun.shadow.camera.top = d; sun.shadow.camera.bottom = -d;
    sun.shadow.camera.far = 900;
    this.scene.add(sun);
    // soft sky bounce fill
    const fill = new THREE.DirectionalLight(0x9fb6d0, 0.5);
    fill.position.set(-160, 120, -140);
    this.scene.add(fill);

    // bloom composer (lighter for daylight)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.62, 0.6, 0.86);
    this.composer.addPass(this.bloom);

    // rear-view mirror: render backward view to a target, blit as a top-centre overlay
    this.mirrorTarget = new THREE.WebGLRenderTarget(640, 200);
    this.mirrorTarget.texture.wrapS = THREE.RepeatWrapping;
    this.mirrorTarget.texture.repeat.x = -1;    // horizontal flip = mirror
    this.mirrorTarget.texture.offset.x = 1;
    this.mirrorCam = new THREE.PerspectiveCamera(58, 640 / 200, 0.5, 1500);
    this.mirrorScene = new THREE.Scene();
    this.mirrorOverlayCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const mplane = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: this.mirrorTarget.texture })
    );
    mplane.position.set(0, 0.85, 0);
    mplane.scale.set(0.64, 0.24, 1);
    this.mirrorScene.add(mplane);
  }

  _renderMirror() {
    const p = this.player;
    const fwd = new THREE.Vector3(Math.sin(p.heading), 0, Math.cos(p.heading));
    this.mirrorCam.position.copy(p.group.position).addScaledVector(fwd, 0.2).add(new THREE.Vector3(0, 2.0, 0));
    this.mirrorCam.up.set(0, 1, 0);
    this.mirrorCam.lookAt(p.group.position.clone().addScaledVector(fwd, -28).add(new THREE.Vector3(0, 0.6, 0)));
    const r = this.renderer;
    r.setRenderTarget(this.mirrorTarget);
    r.clear();
    r.render(this.scene, this.mirrorCam);
    r.setRenderTarget(null);
    r.autoClear = false;
    r.clearDepth();
    r.render(this.mirrorScene, this.mirrorOverlayCam);
    r.autoClear = true;
  }

  // ---- multiplayer ----------------------------------------------------
  _wireNet() {
    this.net.onJoined = (code, youHost) => this._enterLobby(code, youHost);
    this.net.onJoinError = (reason) => { const el = document.getElementById('netStatus'); if (el) el.textContent = reason; this.net.close(); };
    this.net.onLobby = (data) => this._renderLobby(data);
    this.net.onStart = () => this._beginOnlineRace();
    this.net.onState = (id, s) => { const v = this.remotes.get(id); if (v) v.setNetTarget(s); };
    this.net.onFire = (id, key) => { const v = this.remotes.get(id); if (v) this.power.fire(v, key, this.racers); };
    this.net.onLeave = (id) => this._removeRemote(id);
  }

  // ---- lobby ----------------------------------------------------------
  _enterLobby(code, youHost) {
    this._lobbyCode = code;
    this._isHost = youHost;
    document.getElementById('online').classList.add('hidden');
    document.getElementById('lobby').classList.remove('hidden');
    document.getElementById('lobbyCode').textContent = code;
    document.getElementById('lobbyCarName').textContent = CARS[this.selIndex].name;
  }

  _renderLobby(data) {
    if (document.getElementById('lobby').classList.contains('hidden')) return;
    this._lobbyPlayers = data.players || [];
    this._isHost = data.youHost;
    document.getElementById('lobbyCode').textContent = data.code;
    const rows = this._lobbyPlayers.map((p) => {
      const c = CARS[((p.carIndex % CARS.length) + CARS.length) % CARS.length];
      const col = '#' + c.glow.toString(16).padStart(6, '0');
      return `<div class="lp"><span class="dot" style="color:${col}"></span>
        <span class="nm">${p.host ? '<span class="crown">★ </span>' : ''}${p.name}${p.id === this.net.id ? ' (you)' : ''}</span>
        <span class="car">${c.name}</span></div>`;
    }).join('');
    document.getElementById('lobbyPlayers').innerHTML = rows;
    // host sees START; others see the waiting note
    document.getElementById('lobbyStartBtn').style.display = data.youHost ? '' : 'none';
    document.getElementById('lobbyWait').style.display = data.youHost ? 'none' : '';
  }

  _leaveLobby() {
    this.net.close();
    this.online = false;
    for (const id of [...this.remotes.keys()]) this._removeRemote(id);
    document.getElementById('lobby').classList.add('hidden');
    document.getElementById('menu').classList.remove('hidden');
  }

  _beginOnlineRace() {
    document.getElementById('lobby').classList.add('hidden');
    // build remote cars from the lobby roster (everyone except me)
    for (const id of [...this.remotes.keys()]) this._removeRemote(id);
    for (const p of (this._lobbyPlayers || [])) {
      if (p.id !== this.net.id) this._createRemote(p.id, p.carIndex, p.name);
    }
    this.online = true;
    this._startRace();
  }

  _createRemote(id, carIndex, name) {
    if (this.remotes.has(id)) return;
    const def = Object.assign({}, CARS[((carIndex % CARS.length) + CARS.length) % CARS.length], { name: name || 'RACER' });
    const v = new Vehicle(this.scene, def);
    v.remote = true; v.netId = id;
    const slot = this.track.gridSlot(Math.min(5, this.racers.length));
    v.reset(slot.pos, slot.heading, slot.index);
    this.remotes.set(id, v);
    if (this.online && !this.racers.includes(v)) this.racers.push(v);
  }

  _removeRemote(id) {
    const v = this.remotes.get(id);
    if (!v) return;
    this.scene.remove(v.group);
    const i = this.racers.indexOf(v); if (i >= 0) this.racers.splice(i, 1);
    this.remotes.delete(id);
  }

  _openOnline() {
    document.getElementById('menu').classList.add('hidden');
    document.getElementById('online').classList.remove('hidden');
    const inp = document.getElementById('serverUrl');
    // deployed site → your Render server; local dev (http) → localhost
    if (inp && !inp.value) inp.value = (location.protocol === 'https:' ? 'wss://override-vlrm.onrender.com' : 'ws://localhost:8080');
    // players never see the address; add ?dev to the URL to reveal/change it
    const row = document.getElementById('serverRow');
    if (row) row.style.display = location.search.includes('dev') ? 'block' : 'none';
  }

  async _startOnline(mode) {
    this.audio.resume();
    if (this._connecting) return;
    const url = document.getElementById('serverUrl').value.trim();
    const name = (document.getElementById('playerName').value.trim() || 'YOU').slice(0, 16);
    const room = (document.getElementById('roomCode').value.trim() || '').toUpperCase();
    const password = document.getElementById('roomPass').value;
    const status = document.getElementById('netStatus');
    if (mode === 'join' && !room) { status.textContent = 'Enter a room code to join.'; return; }
    this.net._name = name;
    this.careerMode = false; this.totalLaps = TOTAL_LAPS;
    const cbtn = document.getElementById('createRoomBtn'), jbtn = document.getElementById('joinRoomBtn');
    this._connecting = true; if (cbtn) cbtn.disabled = true; if (jbtn) jbtn.disabled = true;
    const attempts = 7;   // covers the free-tier cold start (~40-60s) with auto-retry
    for (let i = 0; i < attempts; i++) {
      status.textContent = i === 0 ? (mode === 'create' ? 'CREATING ROOM…' : 'JOINING…')
        : 'SERVER WAKING UP… please wait (' + (i + 1) + '/' + attempts + ')';
      try {
        await this.net.connect(url, { mode, room, password, carIndex: this.selIndex, name });
        // socket is open — the join result now arrives via onJoined / onJoinError
        this._connecting = false; if (cbtn) cbtn.disabled = false; if (jbtn) jbtn.disabled = false;
        return;
      } catch (e) {
        if (i < attempts - 1) await new Promise((r) => setTimeout(r, 5000));
      }
    }
    status.textContent = 'COULD NOT REACH SERVER. Wait a moment and try again.';
    this._connecting = false; if (cbtn) cbtn.disabled = false; if (jbtn) jbtn.disabled = false;
  }

  _lobbyCar(delta) {
    const n = this.vehicles.length;
    this.selIndex = (this.selIndex + delta + n) % n;
    this.player = this.vehicles[this.selIndex];
    document.getElementById('lobbyCarName').textContent = CARS[this.selIndex].name;
    this.audio.pickup();
    if (this.net.connected) this.net.setCar(this.selIndex);
  }

  _wireUI() {
    document.getElementById('startBtn').onclick = () => {
      this.audio.resume();
      this.careerMode = false; this.online = false; this.totalLaps = TOTAL_LAPS;
      document.getElementById('menu').classList.add('hidden');
      this._openGarage();
    };
    document.getElementById('carPrev').onclick = () => this._selectCar(-1);
    document.getElementById('carNext').onclick = () => this._selectCar(1);
    document.getElementById('carRace').onclick = () => {
      this.audio.resume();
      document.getElementById('garage').classList.add('hidden');
      this._startRace();
    };
    document.getElementById('againBtn').onclick = () => {
      this.audio.resume();
      document.getElementById('end').classList.add('hidden');
      (this._afterResults || (() => this._openGarage()))();
    };
    // online + lobby
    document.getElementById('onlineBtn').onclick = () => this._openOnline();
    document.getElementById('createRoomBtn').onclick = () => this._startOnline('create');
    document.getElementById('joinRoomBtn').onclick = () => this._startOnline('join');
    document.getElementById('onlineBackBtn').onclick = () => {
      document.getElementById('online').classList.add('hidden');
      document.getElementById('menu').classList.remove('hidden');
    };
    document.getElementById('lobbyStartBtn').onclick = () => { if (this._isHost) this.net.start(); };
    document.getElementById('lobbyLeaveBtn').onclick = () => this._leaveLobby();
    document.getElementById('lobbyCarPrev').onclick = () => this._lobbyCar(-1);
    document.getElementById('lobbyCarNext').onclick = () => this._lobbyCar(1);
    // pause menu
    document.getElementById('resumeBtn').onclick = () => this._setPaused(false);
    document.getElementById('quitBtn').onclick = () => this._quitToMenu();
    // career
    document.getElementById('careerBtn').onclick = () => this._openCareer();
    document.getElementById('careerBackBtn').onclick = () => {
      document.getElementById('career').classList.add('hidden');
      document.getElementById('menu').classList.remove('hidden');
    };
  }

  // ---- career ---------------------------------------------------------
  _openCareer() {
    document.getElementById('menu').classList.add('hidden');
    document.getElementById('career').classList.remove('hidden');
    // pick the first not-yet-completed unlocked event, else last unlocked
    let sel = CAREER_EVENTS.find((e) => this.career.isUnlocked(e) && !this.career.eventComplete(e));
    if (!sel) sel = [...CAREER_EVENTS].reverse().find((e) => this.career.isUnlocked(e)) || CAREER_EVENTS[0];
    this._careerSel = sel.id;
    this._renderCareer();
  }

  _renderCareer() {
    document.getElementById('careerFans').textContent = this.career.totalFans;
    const list = document.getElementById('eventList');
    list.innerHTML = CAREER_EVENTS.map((e) => {
      const unlocked = this.career.isUnlocked(e);
      const done = this.career.eventComplete(e);
      const cls = 'event-card' + (e.id === this._careerSel ? ' sel' : '') + (!unlocked ? ' locked' : '') + (done ? ' done' : '');
      const sub = unlocked
        ? (done ? '<span class="ok">✔ COMPLETE</span>' : `${e.laps} LAPS · RIVAL ${e.boss}`)
        : `<span class="lock">🔒 ${e.unlock} FANS TO UNLOCK</span>`;
      return `<div class="${cls}" data-ev="${e.id}"><div class="ev-name">${e.name}</div><div class="ev-sub">${sub}</div></div>`;
    }).join('');
    list.querySelectorAll('.event-card').forEach((el) => {
      el.onclick = () => { this._careerSel = el.dataset.ev; this._renderCareer(); };
    });

    const ev = CAREER_EVENTS.find((e) => e.id === this._careerSel);
    const unlocked = this.career.isUnlocked(ev);
    document.getElementById('demands').innerHTML = `
      <div class="d-title">✦ ${ev.boss}'S DEMANDS</div>
      <div class="d-name">${ev.name}</div>
      <div class="d-boss">${ev.laps} LAPS · BOSS RIVAL <b>${ev.boss}</b></div>
      ${ev.objectives.map((o) => {
        const cone = this.career.objDone(ev.id, o.id);
        return `<div class="obj-row">
          <div class="obj-head"><span>${cone ? '<span class="done">✔ </span>' : ''}${o.desc}</span><span class="rew">+${o.reward}</span></div>
          <div class="obj-bar"><div class="obj-fill ${cone ? 'complete' : ''}" style="width:${cone ? 100 : 0}%"></div></div>
        </div>`;
      }).join('')}
      <button class="btn" id="careerRaceBtn" ${unlocked ? '' : 'disabled style="opacity:.4;pointer-events:none"'}>${unlocked ? 'RACE' : 'LOCKED'}</button>`;
    const rb = document.getElementById('careerRaceBtn');
    if (rb && unlocked) rb.onclick = () => { this.audio.resume(); document.getElementById('career').classList.add('hidden'); this._startCareerRace(ev); };
  }

  _startCareerRace(ev) {
    this.careerMode = true;
    this.careerEvent = ev;
    this.totalLaps = ev.laps;
    this.online = false;
    this.careerStats = { landed: 0, pickups: 0, gotWrecked: false, fans: 0 };
    this._openGarage();   // pick your car, then RACE starts the event
  }

  _wireTouch() {
    const bind = (id, name, hold) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (hold) {
        const down = (e) => {
          e.preventDefault();
          try { el.setPointerCapture(e.pointerId); } catch (_) {}  // hold until finger lifts, even if it drifts off
          touchSet(name, true); el.classList.add('on');
        };
        const up = (e) => { e.preventDefault(); touchSet(name, false); el.classList.remove('on'); };
        el.addEventListener('pointerdown', down);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', up);
        el.addEventListener('lostpointercapture', up);
      } else {
        el.addEventListener('pointerdown', (e) => {
          e.preventDefault(); touchTap(name); el.classList.add('on');
          setTimeout(() => el.classList.remove('on'), 120);
        });
      }
    };
    bind('tLeft', 'left', true);
    bind('tRight', 'right', true);
    bind('tGas', 'up', true);
    bind('tBrake', 'down', true);
    bind('tDrift', 'handbrake', true);
    bind('tFire', 'fire', false);
    bind('tPause', 'pause', false);
  }

  _setPaused(on) {
    if (!this.started || this.finishedRace) return;
    this.paused = on;
    document.getElementById('pause').classList.toggle('hidden', !on);
    if (on) this.audio.stopEngine();
  }

  _quitToMenu() {
    this.paused = false;
    document.getElementById('pause').classList.add('hidden');
    this.hud.hide();
    this.audio.stopEngine();
    if (this.online) { this.net.close(); this.online = false; for (const id of [...this.remotes.keys()]) this._removeRemote(id); }
    this.started = false; this.finishedRace = false;
    this.menuMode = true; this.menuShotIndex = 0; this.menuShotT = 0; this.menuLook = null;
    this._resetGrid();
    document.getElementById('menu').classList.remove('hidden');
  }

  _buildShowroom() {
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(6, 6.4, 0.4, 48),
      new THREE.MeshStandardMaterial({ color: 0x10182c, metalness: 0.6, roughness: 0.4, emissive: 0x0a1830, emissiveIntensity: 0.6 })
    );
    disc.position.copy(SHOWROOM); disc.position.y = -0.2; disc.receiveShadow = true;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(6.2, 0.12, 12, 64),
      new THREE.MeshBasicMaterial({ color: 0x17e0ff })
    );
    ring.rotation.x = Math.PI / 2; ring.position.copy(SHOWROOM); ring.position.y = 0.05;
    const key = new THREE.PointLight(0xbfe0ff, 7, 34); key.position.set(SHOWROOM.x + 7, 9, SHOWROOM.z + 7);
    const rim = new THREE.PointLight(0xff5bd0, 4, 30); rim.position.set(SHOWROOM.x - 8, 6, SHOWROOM.z - 6);
    this.scene.add(disc, ring, key, rim);
    this.showroomRing = ring;
  }

  // ---- garage / car select -------------------------------------------
  _openGarage() {
    this.menuMode = false;
    this.garageMode = true;
    this.garageT = 0;
    document.getElementById('garage').classList.remove('hidden');
    const wx = this.weather.label;
    const glyph = wx === 'RAIN' ? '☂' : wx === 'STORM' ? '⚡' : '◇';
    document.getElementById('garageWx').textContent = glyph + ' ' + wx;
    this._showOnlySelected();
    this._updateGarageCard();
  }

  _showOnlySelected() {
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      v.group.visible = i === this.selIndex;
    }
    const car = this.vehicles[this.selIndex];
    car.group.position.copy(SHOWROOM);
  }

  _selectCar(delta) {
    const n = this.vehicles.length;
    this.selIndex = (this.selIndex + delta + n) % n;
    this.player = this.vehicles[this.selIndex];
    this.audio.pickup();
    this._showOnlySelected();
    this._updateGarageCard();
  }

  _updateGarageCard() {
    const car = CARS[this.selIndex];
    document.getElementById('carClass').textContent = car.cls;
    document.getElementById('carName').textContent = car.name;
    const type = car.stats.grip >= 1.02 ? 'GRIPPY' : car.stats.grip < 0.93 ? 'DRIFTY' : 'BALANCED';
    const bars = statBars(car);
    const rows = Object.entries(bars).map(([k, v]) => {
      const pct = Math.round(Math.max(0.05, Math.min(1, v)) * 100);
      return `<div class="stat-row"><span class="lbl">${k}</span><div class="stat-bar"><div class="stat-fill" style="width:${pct}%"></div></div></div>`;
    }).join('');
    document.getElementById('carStats').innerHTML = `<div class="handling">${type}</div>` + rows;
  }

  _garageFrame(dt) {
    this.garageT += dt;
    const car = this.vehicles[this.selIndex];
    car.group.visible = true;
    car.group.position.copy(SHOWROOM);
    car.group.rotation.set(0, this.garageT * 0.5, 0);
    car.chassis.rotation.set(0, 0, 0);
    if (this.showroomRing) this.showroomRing.rotation.z += dt;

    const a = this.garageT * 0.28 + 0.5, R = 11.5;
    const camP = new THREE.Vector3(SHOWROOM.x + Math.sin(a) * R, 4.2, SHOWROOM.z + Math.cos(a) * R);
    this.camera.position.lerp(camP, Math.min(1, dt * 3));
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(SHOWROOM.x, 1.0, SHOWROOM.z);
    this.camera.fov += (42 - this.camera.fov) * Math.min(1, dt * 3);
    this.camera.updateProjectionMatrix();

    this.weather.update(dt, this.camera);
    this.composer.render();
  }

  _resetGrid() {
    for (let i = 0; i < this.racers.length; i++) {
      const slot = this.track.gridSlot(GRID_SLOTS[i]);
      this.racers[i].reset(slot.pos, slot.heading, slot.index);
    }
  }

  _startRace() {
    this.menuMode = false;
    this.garageMode = false;

    this.player = this.vehicles[this.selIndex];
    if (this.online) {
      // online: humans only — you plus the remote players from the lobby
      this.racers = [this.player, ...this.remotes.values()];
      this.controllers = [];
      for (const v of this.vehicles) v.group.visible = (v === this.player);
    } else {
      // single-player: player's car + FIELD-1 AI (shuffled)
      const others = this.vehicles.filter((v) => v !== this.player).sort(() => Math.random() - 0.5).slice(0, FIELD - 1);
      this.racers = [this.player, ...others];
      for (const v of this.vehicles) v.group.visible = this.racers.includes(v);
      this.controllers = others.map((v, i) => new AIController(v, this.track, i * 7 + 3));
      // career: crown one AI as the named boss rival
      this.bossRival = null;
      if (this.careerMode && this.careerEvent && others.length) {
        others[0].name = this.careerEvent.boss;
        this.bossRival = others[0];
      }
    }

    // laps for this race
    this.totalLaps = this.careerMode && this.careerEvent ? this.careerEvent.laps : TOTAL_LAPS;
    this.hud.setLaps(this.totalLaps);
    this.careerStats = { landed: 0, pickups: 0, gotWrecked: false, fans: 0 };

    this._resetGrid();
    for (const p of this.power.pads) { p.cooldown = 0; p.core.visible = true; p.ring.visible = true; }
    this.power.clearTransient();

    // pick a daytime setting for this race
    const pool = ['morning', 'morning', 'midday', 'golden'];
    this.weatherKey = pool[(Math.random() * pool.length) | 0];
    this.hud.setWeather(this.weather.set(this.weatherKey));

    this.audio.startEngine();
    this.audio.setRain(this.weather.def.rain);
    this._prevItems = 0;

    // fans + rival notification wiring
    this.fans = 0;
    this.hud.setFans(0);
    this.hud.setNext('—');
    this.power.player = this.player;
    this.power.onScore = (label, pts) => {
      this.fans += pts;
      this.careerStats.landed++;
      this.hud.setFans(this.fans);
      this.hud.event(label + ' HIT +' + pts);
    };
    this.power.onRival = (name, label, color) => this.hud.rival(name, label, '#' + color.toString(16).padStart(6, '0'));

    this.started = false;
    this.finishedRace = false;
    this.finishOrder = [];
    this.camRoll = 0; this.shake = 0; this._lastHit = this.player.hitPulse || 0;
    this._snapCamera();

    this.hud.show();
    // countdown
    const seq = ['3', '2', '1', 'GO!'];
    let i = 0;
    const step = () => {
      if (i < seq.length) {
        this.hud.msg(seq[i], 700);
        this.audio.countdown(seq[i]);
        if (seq[i] === 'GO!') this.started = true;
        i++;
        setTimeout(step, 800);
      }
    };
    step();
  }

  // ---- per-frame ------------------------------------------------------
  _frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    this._time = (this._time || 0) + dt;
    this.track.animateChevrons(this._time);

    if (this.menuMode) { this._menuFrame(dt); return; }
    if (this.garageMode) { this._garageFrame(dt); return; }

    if (consumePress('pause') && this.started && !this.finishedRace) this._setPaused(!this.paused);
    if (this.paused) { this.composer.render(); return; }   // freeze the world, keep drawing

    if (this.started && !this.finishedRace) this._input();

    // update controllers + racers (remotes are driven by the network)
    for (const c of this.controllers) c.update(dt, this.racers, this.power);
    if (!this.started) {
      for (const v of this.racers) if (!v.remote) v.setInput({ throttle: 0, brake: 0, steer: 0, handbrake: false });
    }
    for (const v of this.racers) {
      if (v.remote) v.netUpdate(dt, this.track, this.totalLaps);
      else v.update(dt, this.track, this.totalLaps);
    }
    if (this.online) {
      const p = this.player;
      this.net.tick(dt, { x: +p.group.position.x.toFixed(2), z: +p.group.position.z.toFixed(2), h: +p.heading.toFixed(3), vF: Math.round(p.speedForward), boost: p.boostTime > 0 });
    }

    this._separate();
    this.power.update(dt, this.racers, this.rng);
    for (const v of this.racers) {
      if (v.justWrecked) { v.justWrecked = false; this.power._wreck(v.group.position.clone()); if (v === this.player) this.careerStats.gotWrecked = true; }
      if (v.boostTime > 0) {
        v._trailT = (v._trailT || 0) + dt;
        if (v._trailT > 0.035) {
          v._trailT = 0;
          const back = new THREE.Vector3(-Math.sin(v.heading), 0, -Math.cos(v.heading));
          this.power._boostTrail(v.group.position.clone().addScaledVector(back, 2.6).setY(0.6), v.heading);
        }
      }
    }
    this._checkFinishes();

    const standings = this._standings();
    this._camera(dt);
    this.weather.update(dt, this.camera);

    // audio: engine note, thunder, pickups
    if (this.weather.justStruck) { this.weather.justStruck = false; this.audio.thunder(); }
    const pl = this.player;
    this.audio.setEngine(Math.abs(pl.speedForward) / pl.maxSpeed, pl.boostTime > 0, pl.input.throttle || 0);
    if (pl.items.length > this._prevItems) { this.audio.pickup(); this.fans += 2; this.hud.setFans(this.fans); this.careerStats.pickups++; }
    this._prevItems = pl.items.length;

    // sense-of-speed streaks at high speed
    if (this.started && pl.speedKmh > 130) {
      this._speedT = (this._speedT || 0) + dt;
      if (this._speedT > 0.04) {
        this._speedT = 0;
        const fwd = new THREE.Vector3(Math.sin(pl.heading), 0, Math.cos(pl.heading));
        const right = new THREE.Vector3(Math.cos(pl.heading), 0, -Math.sin(pl.heading));
        const p2 = pl.group.position.clone()
          .addScaledVector(fwd, 5 + Math.random() * 10)
          .addScaledVector(right, (Math.random() - 0.5) * 34)
          .setY(0.4 + Math.random() * 7);
        this.power._speedStreak(p2, pl.heading);
      }
    }

    // drift sparks off the rear wheels
    if (this.started && pl.input.handbrake && pl.speedKmh > 55) {
      this._driftSpark = (this._driftSpark || 0) + dt;
      if (this._driftSpark > 0.06) {
        this._driftSpark = 0;
        const back = new THREE.Vector3(-Math.sin(pl.heading), 0, -Math.cos(pl.heading));
        this.power._sparks(pl.group.position.clone().addScaledVector(back, 2.2), 0xffcf6b, 5);
      }
    }

    // HUD
    const pos = standings.indexOf(this.player) + 1;
    this.hud.update(this.player, pos, this.racers.length, this.totalLaps);
    this.hud.drawMini(this.track, this.racers, this.player);
    this.hud.setNext(pos <= 1 ? 'LEAD' : this._ordinal(pos - 1));

    this.composer.render();
    if (!this.finishedRace && !this.isMobile) this._renderMirror();   // skip extra pass on mobile
  }

  _buildMenuShots() {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    return [
      // 1) low truck past the lined-up grid
      { dur: 6, snap: 2.4, fov: 48, fn: (t, g) => {
        const p = g.player, h = p.heading;
        const fwd = V(Math.sin(h), 0, Math.cos(h));
        const side = V(Math.cos(h), 0, -Math.sin(h));
        const base = p.group.position;
        return {
          pos: base.clone().addScaledVector(side, 7).addScaledVector(fwd, -4 + t * 12).add(V(0, 2.2, 0)),
          look: base.clone().addScaledVector(fwd, 3).add(V(0, 1, 0)),
          roll: 0.03,
        };
      }},
      // 2) hero orbit around the player car
      { dur: 5, snap: 3, fov: 54, fn: (t, g) => {
        const p = g.player, a = t * Math.PI * 1.4 + 0.6, R = 8;
        return {
          pos: p.group.position.clone().add(V(Math.sin(a) * R, 3.2, Math.cos(a) * R)),
          look: p.group.position.clone().add(V(0, 1.1, 0)),
          roll: 0.05,
        };
      }},
      // 3) banking sweep along the circuit
      { dur: 7, snap: 2, fov: 66, fn: (t, g) => {
        const u = (0.15 + t * 0.17) % 1, c = g.track.curve;
        const pt = c.getPointAt(u), ah = c.getPointAt((u + 0.02) % 1);
        const dir = ah.clone().sub(pt).setY(0).normalize();
        const side = V(-dir.z, 0, dir.x);
        return {
          pos: pt.clone().addScaledVector(side, 7).addScaledVector(dir, -10).add(V(0, 6 + Math.sin(t * Math.PI * 2) * 1.6, 0)),
          look: ah.clone().add(V(0, 1.2, 0)),
          roll: Math.sin(t * Math.PI * 3) * 0.13,     // camera banks through the bends
        };
      }},
      // 4) skyline crane-down over the city
      { dur: 6, snap: 1.6, fov: 60, fn: (t) => {
        const a = t * 0.5 + 1;
        return { pos: V(Math.sin(a) * 430, 250 - t * 44, Math.cos(a) * 430), look: V(0, 12, 0), roll: 0 };
      }},
    ];
  }

  _menuFrame(dt) {
    this.menuShotT += dt;
    let shot = this.menuShots[this.menuShotIndex];
    if (this.menuShotT > shot.dur) {
      this.menuShotT = 0;
      this.menuShotIndex = (this.menuShotIndex + 1) % this.menuShots.length;
      shot = this.menuShots[this.menuShotIndex];
    }
    const st = shot.fn(this.menuShotT / shot.dur, this);
    this.camera.position.lerp(st.pos, Math.min(1, dt * (shot.snap || 2)));
    if (!this.menuLook) this.menuLook = st.look.clone();
    this.menuLook.lerp(st.look, Math.min(1, dt * 2.5));
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.menuLook);
    this.camera.rotateZ(st.roll || 0);
    this.camera.fov += ((shot.fov || 64) - this.camera.fov) * Math.min(1, dt * 3);
    this.camera.updateProjectionMatrix();

    this.weather.update(dt, this.camera);
    if (this.audio.ready) {
      this.audio.setRain(this.weather.def.rain);
      if (this.weather.justStruck) { this.weather.justStruck = false; this.audio.thunder(); }
    }
    this.power.update(dt, [], this.rng);   // idle pad spin
    this.composer.render();
  }

  _input() {
    const p = this.player;
    if (p.finished) { p.setInput({ throttle: 0, brake: 0.3, steer: 0, handbrake: false }); return; }
    const steer = (keys.left ? 1 : 0) - (keys.right ? 1 : 0);
    p.setInput({
      throttle: keys.up ? 1 : 0,
      brake: keys.down ? 1 : 0,
      steer,
      handbrake: !!keys.handbrake,
    });
    if (consumePress('fire')) {
      const key = p.useItem();
      if (key) { this.power.fire(p, key, this.racers); this.audio.fire(key); if (this.online) this.net.fire(key); }
    }
    if (consumePress('camera')) this.camMode = (this.camMode + 1) % CAM_MODES.length;
    if (consumePress('mute')) { const m = this.audio.toggleMute(); this.hud.msg(m ? 'MUTED' : 'SOUND ON', 900); }
  }

  // gentle car-car separation + bump
  _separate() {
    for (let i = 0; i < this.racers.length; i++) {
      for (let j = i + 1; j < this.racers.length; j++) {
        const a = this.racers[i], b = this.racers[j];
        const dx = b.group.position.x - a.group.position.x;
        const dz = b.group.position.z - a.group.position.z;
        const d = Math.hypot(dx, dz);
        const min = 3.4;
        if (d > 0.001 && d < min) {
          const nx = dx / d, nz = dz / d;
          const overlap = (min - d) / 2;
          a.group.position.x -= nx * overlap; a.group.position.z -= nz * overlap;
          b.group.position.x += nx * overlap; b.group.position.z += nz * overlap;
          // small bump impulse
          a.velocity.x -= nx * 4; a.velocity.z -= nz * 4;
          b.velocity.x += nx * 4; b.velocity.z += nz * 4;
          if (a === this.player || b === this.player) this.audio.bump();
        }
      }
    }
  }

  _checkFinishes() {
    for (const v of this.racers) {
      if (v.finished && !this.finishOrder.includes(v)) this.finishOrder.push(v);
    }
    if (this.player.finished && !this.finishedRace) {
      this.finishedRace = true;
      this.finishAng = 0;
      this.hud.msg('FINISH', 1600);
      setTimeout(() => this._showResults(), 2600);   // let the victory orbit play
    }
  }

  _ordinal(n) {
    const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  _standings() {
    return [...this.racers].sort((a, b) => {
      const af = this.finishOrder.indexOf(a), bf = this.finishOrder.indexOf(b);
      if (a.finished && b.finished) return af - bf;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.lapProgress - a.lapProgress;
    });
  }

  _showResults() {
    const standings = this._standings();
    const place = standings.indexOf(this.player) + 1;
    const suffix = [' st', 'nd', 'rd'][place - 1] || 'th';
    document.getElementById('endTitle').textContent =
      place === 1 ? 'VICTORY' : place + suffix + ' PLACE';
    const rows = standings.map((v, i) => {
      const me = v === this.player ? ' class="me"' : '';
      return `<div${me}>${i + 1}. ${v.name}</div>`;
    }).join('');

    let extra = '';
    if (this.careerMode && this.careerEvent) {
      const beatRival = this.bossRival ? (standings.indexOf(this.player) < standings.indexOf(this.bossRival)) : true;
      const stats = { position: place, landed: this.careerStats.landed, fans: this.fans, pickups: this.careerStats.pickups, gotWrecked: this.careerStats.gotWrecked, beatRival };
      let earned = 0;
      const objRows = this.careerEvent.objectives.map((o) => {
        const met = evalObjective(o, stats);
        const already = this.career.objDone(this.careerEvent.id, o.id);
        if (met && !already) earned += this.career.award(this.careerEvent.id, o.id, o.reward);
        const done = met || already;
        return `<div class="res-obj ${done ? 'done' : ''}">${done ? '✔' : '○'} ${o.desc}${done ? ` <b>+${o.reward}</b>` : ''}</div>`;
      }).join('');
      earned += this.fans;
      this.career.addFans(this.fans);
      extra = `<div class="res-career">
        <div class="rc-title">${this.careerEvent.boss}'S DEMANDS</div>
        ${objRows}
        <div class="rc-fans">+${earned} FANS &nbsp;·&nbsp; TOTAL ${this.career.totalFans} ❤</div>
      </div>`;
    }

    document.getElementById('results').innerHTML = extra + rows;
    // in career, the "RACE AGAIN" button returns to the career hub
    const again = document.getElementById('againBtn');
    if (again) again.textContent = this.careerMode ? 'CONTINUE' : 'RACE AGAIN';
    this._afterResults = this.careerMode ? () => this._openCareer() : () => this._openGarage();

    this.audio.stopEngine();
    this.audio.finish(place === 1);
    this.hud.hide();
    document.getElementById('end').classList.remove('hidden');
  }

  // ---- camera ---------------------------------------------------------
  _desiredCam(m) {
    const p = this.player;
    const fwd = new THREE.Vector3(Math.sin(p.heading), 0, Math.cos(p.heading));
    return p.group.position.clone().addScaledVector(fwd, -m.dist).add(new THREE.Vector3(0, m.height, 0));
  }

  _snapCamera() {
    const m = CAM_MODES[this.camMode];
    this.camPos.copy(this._desiredCam(m));
    this.camera.position.copy(this.camPos);
  }

  _camera(dt) {
    const p = this.player;

    // victory orbit once the player finishes
    if (this.finishedRace) {
      this.finishAng += dt * 0.4;
      const R = 11;
      const pos = new THREE.Vector3(
        p.group.position.x + Math.cos(this.finishAng) * R,
        5.2,
        p.group.position.z + Math.sin(this.finishAng) * R
      );
      this.camPos.lerp(pos, Math.min(1, dt * 3));
      this.camera.position.copy(this.camPos);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(p.group.position.x, 1.2, p.group.position.z);
      this.camera.fov += (54 - this.camera.fov) * Math.min(1, dt * 3);
      this.camera.updateProjectionMatrix();
      return;
    }

    const m = CAM_MODES[this.camMode];
    const fwd = new THREE.Vector3(Math.sin(p.heading), 0, Math.cos(p.heading));
    const right = new THREE.Vector3(Math.cos(p.heading), 0, -Math.sin(p.heading));
    const target = this._desiredCam(m);
    this.camPos.lerp(target, Math.min(1, dt * 6));

    // camera roll: bank into the corner (steering-led, drift-emphasised)
    const vR = p.velocity.dot(right);
    const speedFrac = Math.min(1, p.speedKmh / 120);
    const targetRoll = THREE.MathUtils.clamp(-p.input.steer * 0.14 * speedFrac - vR * 0.006, -0.3, 0.3);
    this.camRoll += (targetRoll - this.camRoll) * Math.min(1, dt * 6);

    // shake: kick on impact, hum under boost
    if ((p.hitPulse || 0) !== this._lastHit) { this.shake = 0.7; this._lastHit = p.hitPulse; this.audio.hit(); }
    this.shake = Math.max(0, this.shake - dt * 1.8);
    const amt = this.shake * 1.3 + (p.boostTime > 0 ? 0.05 : 0);
    const sx = (Math.random() - 0.5) * amt, sy = (Math.random() - 0.5) * amt;

    this.camera.position.copy(this.camPos);
    this.camera.position.x += sx; this.camera.position.y += sy;
    this.camera.up.set(0, 1, 0);
    const look = p.group.position.clone().addScaledVector(fwd, m.look).add(new THREE.Vector3(0, 1.2, 0));
    this.camera.lookAt(look);
    this.camera.rotateZ(this.camRoll + (Math.random() - 0.5) * amt * 0.12);

    const targetFov = 62 + Math.min(14, p.speedKmh / 18) + (p.boostTime > 0 ? 8 : 0);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 4);
    this.camera.updateProjectionMatrix();
  }

  _resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
    this.composer.setSize(innerWidth, innerHeight);
  }
}

new Game();
