# Deploying OVERDRIVE

OVERDRIVE has two parts you deploy separately:

1. **The game (static site)** — the `index.html` + `src/` + assets. Any static host works.
2. **The multiplayer server** — the small Node.js WebSocket relay in `server/`. Needed only for online play; single-player works from the static site alone.

---

## 1. Host the game (static)

The game is plain static files (it pulls Three.js from a CDN). Deploy the project
folder to any static host:

- **Netlify / Vercel / Cloudflare Pages / GitHub Pages** — drag-drop the folder or connect the repo. No build step.
- Or any web server (`nginx`, `python -m http.server`, etc.).

It's also an installable **PWA** (manifest + service worker), so players can "Install app"
from the browser and it runs fullscreen and works offline in single-player.

> Serve over **HTTPS** in production. Browsers require it for the service worker, and a
> page served over `https://` can only reach a **`wss://`** (secure) multiplayer server.

## 2. Host the multiplayer server

The relay is one file with one dependency (`ws`). Deploy `server/` to any Node host:

- **Render / Railway / Fly.io / a small VPS** — point it at the `server/` folder.
- Start command: `npm install && npm start` (it reads `PORT` from the environment).

Locally:
```bash
cd server
npm install
npm start        # listens on ws://localhost:8080
```

## 3. Connect them

In the game, click **PLAY ONLINE**, enter your name and the server address:

- Local test: `ws://localhost:8080`
- Deployed: `wss://your-server-host` (must be `wss://` if the game is on `https://`)

Everyone who connects to the **same server** joins room `main` and races together in real time.

---

## App stores (optional)

Browsers won't list a URL in an app store directly, but you can wrap the PWA into a store build:

- **Google Play** — use [PWABuilder](https://www.pwabuilder.com/) (or Bubblewrap) to generate a signed Android TWA from the deployed HTTPS URL.
- **iOS / App Store** — wrap with Capacitor/Cordova (Apple doesn't accept bare PWAs).
- **Microsoft Store** — PWABuilder generates a package directly.

All of these need the game hosted at a public **HTTPS** URL first (step 1).

## Notes / limits

- This first multiplayer version is a **shared-world relay**: each client is authoritative
  over its own car and the server relays positions + power-up fires. It's peer-trusted
  (fine for friends), not anti-cheat hardened.
- Positions/laps are tracked per client. A dedicated authoritative race host is a later upgrade.
