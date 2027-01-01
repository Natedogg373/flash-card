# Spanish Flashcard App

A mobile-native and web flashcard app for learning Spanish, built with React Native, Expo, and a lightweight Node.js + SQLite sync server.

## Features

- **Manual Flashcard Creation**: Type English or Spanish words to look up translations from the bundled dictionary
- **Reversible Study Mode**: Study EN→ES (production) and ES→EN (recognition) separately
- **Spaced Repetition**: Leitner-style intervals (1d → 3d → 7d → 14d → 30d); missed cards reset to 1 day
- **Missed-card requeue**: Wrong answers come back 3–5 cards later in the same session
- **Mastery that does not promote 1/1**: Mastered requires 5+ recent attempts at ≥90% or an explicit **Mark Known**
- **Due Today / Weakest 20** one-tap study sessions
- **Offline Spanish audio**: `expo-speech` on native, Web Speech API on web
- **Example sentences** on the card back
- **SQLite sync server** so homework HTML pages can POST cards directly

## Tech Stack

- **React Native** with **Expo** (~54)
- **TypeScript**
- **Expo Router**
- **AsyncStorage** (offline cache) + optional REST sync
- **Node.js `node:sqlite`** backend
- **Coolify-ready Dockerfile** serving the Expo web export on port 3004

## Local development

```bash
npm install
npm start          # Expo
npm run server     # API + static host on :3004
npm test           # unit + server + Playwright overflow/tap-target layout checks
```

The server stores SQLite at `$DATA_DIR/flashcards.db`, falling back to `./data/flashcards.db` when `/data` is not writable.

## API

When `BASE_PATH` is set (e.g. `/cards`), every route below is also served under that prefix (`/cards/health`, `/cards/api/state`, …). `GET /health` remains at the container root for Coolify.

| Route | Purpose |
| --- | --- |
| `GET /health` | `{ ok, cards, piles }` (public, Coolify healthcheck) |
| `GET /api/state` | `{ piles, flashcards, stats }` |
| `POST /api/piles` | Create/update a pile `{ name, category? }` |
| `POST /api/cards/upsert` | Upsert by Spanish word (reverse-looks up English if omitted) |
| `POST /api/cards/bulk-upsert` | `{ cards: [...] }` for homework / study-guide queues |
| `POST /api/cards/:id/attempt` | `{ success, direction }` + spaced-repetition update |
| `PATCH /api/cards/:id` | Update markedKnown, examples, pile, etc. |
| `DELETE /api/cards/:id` | Delete a card |

Set `FLASHCARD_API_TOKEN` to require `Authorization: Bearer <token>` or `X-API-Token` on `/api/*`. Leave it unset on a private Tailscale host.

The app does **not** set cookies. Session storage is client-side AsyncStorage plus SQLite on the server.

## Path prefix (`BASE_PATH`)

The Node server reads **`BASE_PATH` at runtime** (trailing slashes stripped). Default is empty, so `http://host:3004/` keeps working until cutover.

| Mode | Env | App URL | API | Health |
| --- | --- | --- | --- | --- |
| Root (today) | unset / empty | `/` | `/api/*` | `GET /health` |
| Prefixed | `BASE_PATH=/cards` | `/cards/` | `/cards/api/*` | `GET /health` **and** `GET /cards/health` |

The Expo web bundle is built with a placeholder `experiments.baseUrl` (`/__FLASH_BASE__`). The server rewrites that placeholder, injects `window.__BASE_PATH__` (and a `<base href>` when prefixed), and prefixes asset URLs so one Docker image works in both modes. Client API calls use `window.__BASE_PATH__`.

Deep links such as `/cards/progress` SPA-fallback to `index.html`. Redirects (`/cards` → `/cards/`) are prefixed and, when present, use `X-Forwarded-Proto` + `X-Forwarded-Host`. The server never redirects to a bare `/`.

**Proxy notes** (e.g. Tailscale / Caddy in front of Coolify):

- Pass the prefix through unchanged (`/cards/...` arrives at this process as `/cards/...`).
- Send `X-Forwarded-Prefix`, `X-Forwarded-Proto`, and `X-Forwarded-Host`.
- Route `/` to the portfolio on the same origin; this app only owns `/cards`.
- Coolify container healthcheck should keep using `GET /health` (the Dockerfile `HEALTHCHECK` already does). A proxy-level check can use `GET /cards/health`.

## Docker / Coolify

```bash
docker build -t flash-card .
docker run -p 3004:3004 -e BASE_PATH=/cards -v flashcard-data:/data flash-card
```

- Listens on **3004**
- Persistent volume: **`/data`**
- Runtime env: **`BASE_PATH=/cards`** (omit or leave empty to serve at `/`)
- Healthcheck: `GET /health` (always). Also `GET $BASE_PATH/health` when prefixed.
- Serves the Expo web app at `/` or `$BASE_PATH/`
