# Backbiter

Backbiter is a mobile-first party game: answer privately, guess what the room thinks, then see who read everyone best.

## Run locally

1. Install Node.js 20.9 or later.
2. Copy `.env.example` to `.env.local`.
3. For local play, the app uses a process-local memory store when Redis credentials are absent. Rooms reset when the dev server restarts. For shared preview or production play, configure Upstash Redis and a long random `IP_HASH_SALT`.
4. Install dependencies and start the app:

   ```sh
   npm install
   npm run dev
   ```

Open `http://localhost:3000`. Use three separate browsers or devices to start a game. Ably is optional in development; without it, rooms refresh by polling.

## Environment

See `.env.example` and [docs/DEPLOY.md](docs/DEPLOY.md). Never commit real credentials. Production requires Upstash Redis credentials and `IP_HASH_SALT`. Ably enables live updates, chat events and private Name Alarm alerts; if it is unavailable, polling remains active.

## Project map

- `app/` — Next.js App Router pages and route handlers
- `components/` — responsive home, lobby, game and chat screens
- `lib/game/` — phase timing, scoring, awards, aliases and roast formatting
- `lib/server/` — room, chat, moderation and Name Alarm services
- `lib/store/` — Upstash and local development storage adapters
- `data/packs/`, `data/roasts/` — starter questions and game-safe roast lines
- `docs/PLAN.md` — original product and deployment plan

The local memory adapter is for a single development process. Vercel deployments must use Redis; each room key shares the room's absolute expiry.
