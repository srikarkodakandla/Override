// Keyboard input state.
export const keys = Object.create(null);

// Edge-triggered "pressed this frame" set.
const pressedOnce = new Set();

const CODE_ALIASES = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'handbrake',
  ShiftLeft: 'fire', ShiftRight: 'fire',
  KeyC: 'camera',
  KeyM: 'mute',
  Escape: 'pause', KeyP: 'pause',
};

window.addEventListener('keydown', (e) => {
  const a = CODE_ALIASES[e.code];
  if (a) {
    if (!keys[a]) pressedOnce.add(a);
    keys[a] = true;
    if (a === 'handbrake' || a === 'up' || a === 'down') e.preventDefault();
  }
});

window.addEventListener('keyup', (e) => {
  const a = CODE_ALIASES[e.code];
  if (a) keys[a] = false;
});

// ---- touch / on-screen controls feed the same state ----
export function touchSet(name, down) {   // held buttons (steer / gas / brake / drift)
  if (down) { if (!keys[name]) pressedOnce.add(name); keys[name] = true; }
  else keys[name] = false;
}
export function touchTap(name) { pressedOnce.add(name); }   // tap buttons (fire / pause)

// Returns true once per physical press.
export function consumePress(name) {
  if (pressedOnce.has(name)) { pressedOnce.delete(name); return true; }
  return false;
}

export function clearPresses() { pressedOnce.clear(); }
