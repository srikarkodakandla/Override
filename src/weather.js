import * as THREE from 'three';

// Daytime presets — dry roads, no rain/lightning (bright morning look).
const TYPES = {
  morning: { label: 'MORNING', fog: 0.00055, rain: 0, lightning: 0, roadRough: 0.62, roadColor: 0x4c515c, exposure: 1.12, sky: 0xbcd2e4 },
  midday:  { label: 'MIDDAY',  fog: 0.00040, rain: 0, lightning: 0, roadRough: 0.66, roadColor: 0x585d68, exposure: 1.05, sky: 0xd2e2f0 },
  golden:  { label: 'GOLDEN',  fog: 0.00070, rain: 0, lightning: 0, roadRough: 0.54, roadColor: 0x544a40, exposure: 1.16, sky: 0xe6bd94 },
};

export const WEATHER_KEYS = Object.keys(TYPES);

export class Weather {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.type = 'clear';
    this.def = TYPES.clear;
    this.flash = 0;
    this.strikeIn = 5;

    // even lightning flash for the whole scene
    this.stormLight = new THREE.AmbientLight(0xcfe0ff, 0);
    scene.add(this.stormLight);

    this._buildRain();
    this.rain.visible = false;
  }

  _buildRain() {
    this.N = 8000;
    const N = this.N;
    this.dropX = new Float32Array(N);
    this.dropY = new Float32Array(N);
    this.dropZ = new Float32Array(N);
    this.spd = new Float32Array(N);
    this.area = 55; this.H = 55; this.len = 2.6;
    for (let i = 0; i < N; i++) {
      this.dropX[i] = (Math.random() - 0.5) * 2 * this.area;
      this.dropZ[i] = (Math.random() - 0.5) * 2 * this.area;
      this.dropY[i] = Math.random() * this.H;
      this.spd[i] = 72 + Math.random() * 46;
    }
    this.rainPos = new Float32Array(N * 2 * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rainGeo = geo;
    this.rainMat = new THREE.LineBasicMaterial({ color: 0xd2e2ff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending });
    this.rain = new THREE.LineSegments(geo, this.rainMat);
    this.rain.frustumCulled = false;
    this.scene.add(this.rain);
  }

  setRoad(mat) {
    this.roadMat = mat;
  }

  set(type) {
    const d = TYPES[type] || TYPES.clear;
    this.type = type; this.def = d;
    this.scene.fog.density = d.fog;
    if (this.scene.background) this.scene.background.setHex(d.sky);
    this.rain.visible = d.rain > 0;
    this.rainMat.opacity = 0.18 + d.rain * 0.32;
    if (this.renderer) this.renderer.toneMappingExposure = d.exposure;
    if (this.roadMat) {
      this.roadMat.roughness = d.roadRough;
      this.roadMat.color.setHex(d.roadColor);
      this.roadMat.metalness = 0.15;   // dry asphalt
    }
    this.strikeIn = 2 + Math.random() * 4;
    return d.label;
  }

  update(dt, camera) {
    if (this.def.rain > 0 && this.rain.visible) {
      const N = this.N;
      const cx = camera.position.x, cz = camera.position.z, cy = camera.position.y;
      const slant = 2.5;
      for (let i = 0; i < N; i++) {
        this.dropY[i] -= this.spd[i] * dt;
        if (this.dropY[i] < cy - 14) {
          this.dropY[i] = cy + this.H;
          this.dropX[i] = (Math.random() - 0.5) * 2 * this.area;
          this.dropZ[i] = (Math.random() - 0.5) * 2 * this.area;
        }
        const x = cx + this.dropX[i], z = cz + this.dropZ[i], y = this.dropY[i];
        const t = i * 6;
        this.rainPos[t] = x + slant; this.rainPos[t + 1] = y + this.len; this.rainPos[t + 2] = z;
        this.rainPos[t + 3] = x;     this.rainPos[t + 4] = y;             this.rainPos[t + 5] = z;
      }
      this.rainGeo.attributes.position.needsUpdate = true;
    }

    if (this.def.lightning > 0) {
      this.strikeIn -= dt;
      if (this.strikeIn <= 0) {
        this.flash = 1;
        this.justStruck = true;   // consumed by the audio layer for thunder
        this.strikeIn = (1 / this.def.lightning) * (0.4 + Math.random() * 1.2);
      }
    }
    if (this.flash > 0) {
      this.flash -= dt * 3.2;
      const f = Math.max(0, this.flash);
      this.stormLight.intensity = f * f * 3.2;
    } else {
      this.stormLight.intensity = 0;
    }
  }

  get label() { return this.def.label; }
}
