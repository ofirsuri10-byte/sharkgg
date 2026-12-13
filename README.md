# SharkGG

Play-money poker club. Mobile-first lobby and tables, with a server-authoritative hold'em and Omaha engine.

```bash
npm install
npm test
npm run build
QA_TOOLS=1 npm start
```

Open `http://127.0.0.1:3001`. On a phone the app is full screen. On a desktop it sits in a 390×844 frame.

`QA_TOOLS=1` is only for local screenshots (`/?shot=preflop`, `turn`, `plo5`, `showdown`). It stays off when the app is published.

Chips are integers (cents). There is no real-money cashier.

## Split deploy

Same-origin mode (Grok Build, or `npm start` after `npm run build`) needs no extra URLs. The web build is copied to `public/`.

Vercel frontend, root directory `apps/web`:

- Build command: `npm run build`
- Output directory: `dist`
- Set `VITE_API_URL` to the Render service URL. `VITE_SOCKET_URL` is optional and defaults to that same URL.

Render backend, from `render.yaml`:

- Build command: `npm ci && npm run build`
- Start command: `npm start`
- Health check: `/api/health`
- Set `CORS_ORIGIN` to the Vercel origin (comma-separated; `https://*.vercel.app` is allowed).
- `PORT` is set by Render. `DATABASE_URL` comes from the Blueprint database.
