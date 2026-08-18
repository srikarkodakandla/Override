# OVERDRIVE

A browser arcade racer inspired by **Blur (2010)** — real-world-style night city circuit,
arcade drift handling, signature-colour opponents, and power-up combat. Built with Three.js.

**Copyright-safe by design:** no licensed cars/tracks/brands. Power-ups are renamed,
cars use an Audi-*inspired* silhouette with a **custom chevron emblem** (not the four rings).

## Run

Static files only — serve the folder over HTTP (ES modules need a server, not `file://`):

```bash
cd overdrive
python -m http.server 8099
```

Then open http://localhost:8099

> Three.js loads from a CDN via the import map in `index.html`, so the first load needs internet.

## Controls

| Key | Action |
|-----|--------|
| **W / ↑** | throttle |
| **S / ↓** | brake / reverse |
| **A D / ← →** | steer |
| **SPACE** | handbrake (drift) |
| **SHIFT** | fire power-up (slot 1) |
| **C** | change camera (chase / far / bumper) |

## Power-ups (renamed from Blur's "mods")

| Name | Effect |
|------|--------|
| **SURGE** | speed boost |
| **SEEKER** | homing projectile (forward) |
| **BOLT** | strikes cars ahead of you |
| **PULSE** | radial shockwave push |
| **TRAP** | mine dropped behind you |
| **GUARD** | shield, blocks one hit |
| **MEND** | restores integrity |

Grab glowing pads to collect power-ups (hold up to 3). First to finish 3 laps wins.

## Structure

```
index.html        # HUD, menus, styles, import map, boot
src/game.js       # scene, bloom, camera, countdown, race loop, standings
src/track.js      # circuit spline, road, neon edges, city + roadside props
src/vehicle.js    # car model + arcade handling (drift, roll, boost)
src/ai.js         # opponent racing line + power-up usage
src/powerups.js   # pads, projectiles, mines, effects
src/hud.js        # HUD + minimap
src/input.js      # keyboard
```
