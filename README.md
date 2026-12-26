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
npm test
```

The server stores SQLite at `$DATA_DIR/flashcards.db`, falling back to `./data/flashcards.db` when `/data` is not writable.

## API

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

## Docker / Coolify

```bash
docker build -t flash-card .
docker run -p 3004:3004 -v flashcard-data:/data flash-card
```

- Listens on **3004**
- Persistent volume: **`/data`**
- Healthcheck: `GET /health`
- Serves the Expo web app at `/`
