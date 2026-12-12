# Backbiter: Complete Plan, Development to Deployment (with Codex prompts)

> Version 1.0 · 12 Dec 2026 · Live address: https://backbiter.vercel.app
> Copy this file into your repo as `docs/PLAN.md`. Every Codex prompt below points to its section numbers.

---

## 0. How to use this file

1. Do the pre-flight in section 5 (accounts, tools, empty repo).
2. Put this file at `docs/PLAN.md` and create `AGENTS.md` from Appendix A.
3. Work through the milestones in section 7 in order. For each one:
   - create a git branch (`m3-realtime`),
   - paste the Codex prompt,
   - read the diff, run the verify commands, fix anything Codex got wrong,
   - merge only when the acceptance criteria pass.
4. Ship in three releases (section 7.0) so you can test with real friends early.

Time estimates assume part-time work with Codex writing first drafts and you reviewing.

---

## 1. Product summary

**Backbiter** is a mobile-first party-game site for friends, office teams, college groups and families. Everyone joins from their phone with a room code. No app, no signup.

### Decisions already made

| Topic | Decision |
|---|---|
| Name and address | Backbiter, `backbiter.vercel.app` |
| Core game | **Read the Room**: everyone answers secretly, then guesses how the group answered |
| Anonymous questions | Anyone can drop questions into "the hat"; the author is never stored |
| Anonymous chat | Random aliases ("Purple Panda"); chat modes OFF, SMART or ALWAYS |
| Backbiter mode | **Name Alarm**: call out who you think an alias is; the accused gets a siren, reaction time is a clue, the caught or wrong player gets a roast |
| Game length | 20 to 30 minutes; number of questions depends on player count |
| Data life | Every question, answer, chat message and score is deleted 60 minutes after the room is created |
| Accounts | None. Nickname + room code. Player token kept in the browser |
| Anonymity level | Hidden from other players. The server knows which alias belongs to which player (needed for accusations and moderation). The privacy page must say so |
| Players per room | 3 to 30 |
| Default tone | Kind Mode ON, roast level Friendly |

### One-minute flow

Create room → players join → lobby (anyone adds questions, chat) → host starts →
repeat per question: **Answer → Guess → Reveal → Leaderboard** → final awards → room wiped at 60:00.

---

## 2. Architecture and stack

| Part | Choice | Why |
|---|---|---|
| App + API | Next.js (App Router) + TypeScript strict | One project, deploys to Vercel with a git push |
| Styling | Tailwind CSS | Fast, mobile-first |
| Database | Upstash Redis (via Vercel Marketplace) | Fast, and key expiry does the one-hour deletion |
| Live updates | Ably (subscribe-only for browsers) | Vercel functions cannot hold WebSocket connections |
| Validation | Zod | One schema for runtime checks and types |
| Rate limiting | `@upstash/ratelimit` | Works with Upstash Redis |
| Profanity filter | `leo-profanity` + small custom list | Kind Mode |
| IDs | `nanoid` | Short unique ids |
| QR code | `qrcode.react` | Lobby join QR |
| Tests | Vitest (unit + integration), Playwright (end to end), `tsx` scripts | |
| CI/CD | GitHub Actions + Vercel Git integration | PR = preview, `main` = production |

### Principles (Codex must follow these; they are repeated in `AGENTS.md`)

1. **The server is the single source of truth.** Phones never trust each other.
2. **Ably is a megaphone, not a database.** It only sends nudges ("phase changed"). Browsers can subscribe but never publish. No message history or persistence.
3. **Redis is the only store.** Every key is given the same absolute expiry (`EXPIREAT`) as its room.
4. **No server timers.** Deadlines live in Redis. Any phone may call `/advance` after the deadline; a lock makes sure the transition happens once.
5. **Secrets stay secret.** The state endpoint redacts by phase; answers and guesses are revealed only when due.
6. **Never log user content.** No questions, answers, chat text, nicknames in logs.
7. **Game rules are pure functions** in `lib/game/*`, no I/O, fully unit-tested.

---

## 3. Specification

### 3.1 Phases and timing

```
LOBBY → ANSWER(q) → GUESS(q) → REVEAL(q) → BOARD(q) → ANSWER(q+1) → ... → ENDED
```

| Phase | Default length | Ends early when |
|---|---|---|
| ANSWER | 20 s | every active player has answered |
| GUESS | 15 s | every active player has guessed |
| REVEAL | 10 s + 1.5 s per player (max 40 s) | never (time-based) |
| BOARD | 8 s | never |

- Durations are constants in `lib/game/phase.ts`. A dev-only `DEV_FAST=1` shortens them to 3 s and must be ignored in production builds.
- Host can force-skip a phase.
- **Active player** = seen (`lastSeen`) in the last 45 s.
- **Host transfer:** if the host is inactive for 45 s, the oldest-joined active player becomes host.
- **Late joiners:** allowed in LOBBY and BOARD. They start with 0 points and do not score for missed questions.
- **ENDED:** shows awards. Host may press "Play 5 more" (rematch) only if the remaining room time is at least the estimated time for 5 more questions.
- **Expiry:** at `expiresAt` Redis removes everything. A request for a missing room returns `404 { error: "room_gone" }` and the UI shows the "Room wiped" screen.
- Show a banner at 5 minutes left and 1 minute left.

### 3.2 Redis keys

`ns` = `bb:{env}` where `env` is `production`, `preview` or `development` (from `VERCEL_ENV`, default `development`). Only `lib/keys.ts` may build keys.

| Key | Type | Content |
|---|---|---|
| `{ns}:room:{code}:claim` | string | set with NX when creating, to avoid code collisions |
| `{ns}:room:{code}` | hash | `phase, qIndex, phaseEndsAt, expiresAt, hostId, totalQuestions, startedAt, options(JSON)` |
| `{ns}:room:{code}:players` | hash | `playerId → JSON {nickname, alias, color, secretHash, score, stats, joinedAt, lastSeen, noRoast}` |
| `{ns}:room:{code}:questions` | hash | `qid → JSON {text, type, options?, unit?, source: "player"/"pack"}` (**never an author**) |
| `{ns}:room:{code}:hat` | list | unused question ids |
| `{ns}:room:{code}:order` | list | question ids in play order |
| `{ns}:room:{code}:answers:{qid}` | hash | `playerId → {value, ms}` |
| `{ns}:room:{code}:guesses:{qid}` | hash | `playerId → {value, ms}` |
| `{ns}:room:{code}:chat` | list | last 200 messages (JSON: id, alias, color, text, ts, replyTo?) |
| `{ns}:room:{code}:chatreact:{msgId}` | hash | `emoji → count` |
| `{ns}:room:{code}:muted` | set | muted aliases |
| `{ns}:room:{code}:reports:{msgId}` | set | hashed reporter ids |
| `{ns}:room:{code}:alarm:{playerId}` | string | alarm timestamp, TTL 60 s (never beyond `expiresAt`) |
| `{ns}:room:{code}:accuse:{accId}` | hash | pending/resolved accusation |
| `{ns}:room:{code}:lock:{qIndex}:{phase}` | string | `SET NX EX 10`, makes `/advance` run once |
| `{ns}:rl:*` | misc | rate limiter keys, TTL at most 1 hour, identifiers are salted hashes |

`expiresAt` = room creation time + `ROOM_TTL_SECONDS` (default 3600). **Every write goes through `expireAll()`**, which calls `EXPIREAT` with the same absolute time, so the whole room disappears at one instant.

### 3.3 API

All room routes need headers `x-player-id` and `x-player-secret` (except create/join which return them). The server stores only a SHA-256 hash of the secret and compares in constant time.

| Method and path | Who | What |
|---|---|---|
| `POST /api/rooms` | anyone | create room; body: nickname, options (targetMinutes 20/30, packs, kindMode, chatMode, nameAlarm, roastLevel) |
| `POST /api/rooms/[code]/join` | anyone | join with nickname |
| `GET /api/rooms/[code]/state` | player | phase-aware view of the room (includes `serverNow`) |
| `POST /api/rooms/[code]/questions` | player | add a question (LOBBY/BOARD), max 3 per player |
| `DELETE /api/rooms/[code]/questions/[qid]` | host | delete a question |
| `POST /api/rooms/[code]/start` | host | build the hat, start question 1 (needs 3+ players) |
| `POST /api/rooms/[code]/answer` | player | `{qid, value}` |
| `POST /api/rooms/[code]/guess` | player | `{qid, value}` |
| `POST /api/rooms/[code]/advance` | player | `{expectedPhase, expectedQIndex, force?}` idempotent |
| `POST /api/rooms/[code]/rematch` | host | add 5 questions after ENDED |
| `POST /api/rooms/[code]/kick` | host | remove a player |
| `GET/POST /api/rooms/[code]/chat` | player | history (last 50) / send |
| `DELETE /api/rooms/[code]/chat/[id]` | host | delete a message |
| `POST /api/rooms/[code]/chat/mute` | host | mute an alias |
| `POST /api/rooms/[code]/chat/report` | player | report a message |
| `POST /api/rooms/[code]/chat/react` | player | emoji reaction |
| `POST /api/rooms/[code]/accuse` | player | Name Alarm accusation |
| `POST /api/rooms/[code]/accuse/resolve` | player | resolve after the suspense delay (idempotent) |
| `GET /api/ably/token` | player | subscribe-only Ably token |
| `GET /api/health` | anyone | `{ok: true}` |

### 3.4 Realtime (Ably)

- Public channel: `{ns}:room:{code}`. Private channel per player: `{ns}:player:{code}:{playerId}`.
- Token capability: **subscribe only** on those two channels. `clientId` = `playerId`. Browsers cannot publish.
- Channel persistence/history is **off** (otherwise the "deleted after one hour" promise would be false).

| Event | Channel | Payload |
|---|---|---|
| `phase` | room | `{phase, qIndex, endsAt}` |
| `players` | room | `{count}` (clients refetch state) |
| `counts` | room | `{answered, guessed}` |
| `chat` / `chat_deleted` | room | message / id |
| `reaction` | room | `{msgId, emoji, count}` |
| `accusation` | room | accuser alias, guessed nickname, status |
| `roast` | room | outcome + roast text |
| `tell` | room | `{alias, ms}` |
| `ended` | room | `{}` |
| `alarm` | player (private) | `{accId}` |

Clients refetch `/state` when they get `phase`, `players` or `counts`. Fallback: if Ably is disconnected for more than 5 s, poll `/state` every 3 s.

### 3.5 Question types and scoring

| Type | Player answers | Player guesses | Points |
|---|---|---|---|
| YES_NO | yes / no | which side the group majority picked | 100 if correct (a tie counts both sides as correct) |
| A_B | option A / B | majority option | same |
| SLIDER (0 to 100, unit label) | a number | the group average | `max(0, 100 - abs(guess - average))`, rounded |

Optional speed bonus: up to +20 for guessing in the first half of the time (single constant, easy to remove).

Player stats kept for awards: `correctGuesses, totalGuesses, minorityCount, majorityCount, avgDistanceFromGroup, accusationsCorrect, accusationsWrong, survived, bestTellMs`.

**Awards**
- Mind Reader: best guess accuracy (needs 5+ guesses).
- Lone Wolf: most minority picks.
- Open Book: most majority picks.
- Mystery Box: biggest average distance from the group on sliders.
- Chemistry score: total correct guesses divided by total guesses, as a percentage.
- Backbiter mode adds: Poker Face (most survived), Leaky Tap (fastest tell), Sherlock (most correct accusations), Wrong Number (most wrong accusations).

### 3.6 Number of questions

```
roundSeconds = (20 + 15 + min(10 + 1.5 * players, 40) + 8) * 1.5   // 1.5 = real-world slack
questions    = clamp(floor(targetMinutes * 60 / roundSeconds), 6, 25)
```

Rough results: 5 players at 30 min ≈ 20 questions, 10 players ≈ 17, 20 players ≈ 14. Tune after playtests.

### 3.7 Chat rules

- Alias + color assigned at join (unique in the room); never shown with nicknames.
- 200 characters max, 1 message per 2 s per player, Kind Mode filter, last 200 messages kept.
- Modes: OFF; ALWAYS; SMART (locked during ANSWER and GUESS). **Enforced on the server.**
- Muted aliases are rejected. Host can delete messages. 3 different reporters hide a message for everyone until the host reviews it.
- Message JSON never contains `playerId` or nickname.
- "Add to the hat" turns a chat message into a question (counts toward the player's 3-question limit).

### 3.8 Backbiter mode (Name Alarm and roasts)

Active only when `nameAlarm = true` and chat is not OFF.

1. A player taps **Call out**, picks an alias and the person they think it is.
2. The server stores the accusation with `resolveAt = now + 8 s` and publishes `accusation` to the room.
3. The accused person's phone gets a private `alarm` (siren overlay, "YOUR NAME WAS JUST CALLED. STAY CALM.", vibration if supported). `alarmAt` is stored.
4. **Tell:** if any alias owned by the accused posts a chat message within 3 s of `alarmAt`, the server publishes `tell {alias, ms}` for everyone.
5. After `resolveAt`, any phone calls `/accuse/resolve` (locked, idempotent). The server checks the alias owner:
   - **Correct:** accuser +100, the caught player is roasted.
   - **Wrong:** accuser −50 (score never below 0) and is roasted; the named person gets +50 (survived).
6. Limits: no self-accusation, no repeat of the same alias + person, a player already caught cannot be accused again, 3 accusations per player per 10 minutes.
7. Players can switch **no roasts for me**; they get a cheerful line instead.

**Roast rules (also section 3.9):** about in-game behavior only (reaction time, wrong guesses, confidence, typos). Levels: Friendly, Medium, Savage. No profanity at Friendly or Medium. Placeholders: `{name}`, `{ms}`, `{accuser}`.

Examples:
- Caught: "{name} replied in {ms} ms. Even their Wi-Fi isn't that fast. Busted."
- Wrong accuser: "{accuser} accused with 100% confidence and 0% evidence. Bold."
- Survivor: "{name} survived the Name Alarm without blinking. Legend."

**Stretch power-ups** (separate flag `powerups`): Stall (next message delayed 5 to 15 s), Fake typing indicator, Identity swap (secretly swap aliases with another player).

### 3.9 Safety rules

1. Never store who wrote a question. Never log user content.
2. Kind Mode is ON by default; the filter runs on nicknames, questions, chat.
3. Roasts and starter packs must never touch appearance, religion, politics, caste, sexuality, health, salary, relationship status, background or any protected trait.
4. Limits: 30 players, 30 questions, 200 chat messages, 3 rooms per IP per hour.
5. Every route: Zod validation → auth → rate limit → phase check → `expireAll`.
6. IPs are used only as salted hashes with short TTL, for rate limiting.
7. Terms state a minimum age (suggest 13+; check local rules).

---

## 4. Repository structure

```
backbiter/
  AGENTS.md
  docs/            PLAN.md  OPS.md  DEPLOY.md  TESTING.md  QA-LOG.md
  app/
    page.tsx                         home: create / join
    join/[code]/page.tsx
    room/[code]/page.tsx             renders the screen for the current phase
    privacy/page.tsx  terms/page.tsx
    opengraph-image.tsx
    api/health/route.ts
    api/ably/token/route.ts
    api/rooms/route.ts
    api/rooms/[code]/{join,state,start,questions,answer,guess,advance,rematch,kick,chat,accuse}/route.ts
  components/      lobby/  game/  chat/  backbiter/  ui/
  hooks/           useRoom.ts  useCountdown.ts  useChat.ts
  lib/
    types.ts  schemas.ts  keys.ts  env.ts  packs.ts
    game/          code.ts phase.ts count.ts scoring.ts awards.ts alias.ts roast.ts
    store/         types.ts memory.ts upstash.ts ttl.ts index.ts
    server/        auth.ts rooms.ts ratelimit.ts log.ts
    realtime/      events.ts publish.ts client.ts
    moderation/    filter.ts
  data/            packs/  roasts/  words/
  scripts/         simulate.ts  ttl-audit.ts
  tests/           (Vitest)        e2e/ (Playwright)
  .github/workflows/ci.yml
```

---

## 5. Pre-flight (do this before Milestone M0)

**Accounts**
- GitHub (repo `backbiter`, private is fine)
- Vercel (connect to GitHub)
- Upstash Redis (create from the Vercel Marketplace inside your Vercel project)
- Ably (free account; copy the API key)
- OpenAI Codex access (CLI, IDE extension or cloud, whichever you use)

**Local tools**
- Node.js 20 LTS, npm, git
- A code editor
- Two or three real phones for testing

**Name check:** create the Vercel project named exactly `backbiter` first. If the name is taken, pick another and update this file.

---

## 6. Working with Codex

**Rules of thumb**
- One milestone per branch, one prompt per milestone. Small prompts beat giant ones.
- For risky milestones (M5, M10) add this line at the top of the prompt: *"Before coding, list the files you will create and any assumptions, then wait for my reply."*
- Always make Codex run the verify commands and report failures honestly.
- Do not let Codex edit `docs/PLAN.md` unless you ask; it is the spec.
- Never paste real API keys into a prompt. Keys live in `.env.local` and Vercel only.
- Review every diff, especially: auth checks, expiry on keys, anything that logs, and anything that returns data to the client.

**Prompt template**

```text
Read AGENTS.md and docs/PLAN.md (sections: <list>).
Milestone <id>: <name>.
Task: <what to build, file by file>
Constraints: <what not to do>
Acceptance: <observable results>
Verify: run <commands>; report anything that fails and what you changed.
```

---

## 7. Milestones

### 7.0 Release plan

| Release | Milestones | Who tests |
|---|---|---|
| **R1: Core game** | M0 to M7, minimal M9, M11, M12 | you + 3 friends, then a small group |
| **R2: Anonymous chat** | M8 | friends and college group |
| **R3: Backbiter mode** | M10 | everyone, after chat is stable |

| ID | Milestone | Estimate |
|---|---|---|
| M0 | Bootstrap | 0.5 day |
| M1 | Core domain (pure logic, store) | 2 days |
| M2 | Rooms API | 2 days |
| M3 | Realtime | 1.5 days |
| M4 | Question box and hat | 1.5 days |
| M5 | Game loop API | 3 days |
| M6 | Home and lobby UI | 2.5 days |
| M7 | Game screens | 3.5 days |
| M8 | Anonymous chat | 3 days |
| M9 | Safety, privacy, hardening | 2 days |
| M10 | Backbiter mode | 4 days |
| M11 | QA and load testing | 3 days |
| M12 | Production readiness and launch | 2 days |

About 30 working days in total. Part-time that is roughly 6 weeks; full-time with Codex doing first drafts, roughly 3 to 4 weeks.

---

### M0: Bootstrap

**Goal:** an empty but deployable project with CI.
**Acceptance:** lint, typecheck, test and build pass; blank app deployed on Vercel; `/api/health` works.

```text
You are building "Backbiter", a mobile-first multiplayer party game. Read docs/PLAN.md fully before starting; it is the spec.

Milestone M0 - bootstrap.
1. Make sure this repo is a Next.js App Router + TypeScript (strict) + Tailwind project. If it is not initialised yet, initialise it in the current folder.
2. Install: @upstash/redis @upstash/ratelimit ably zod nanoid leo-profanity qrcode.react. Dev: vitest tsx @playwright/test.
3. Create AGENTS.md by copying Appendix A of docs/PLAN.md verbatim.
4. package.json scripts: "typecheck": "tsc --noEmit", "test": "vitest run --passWithNoTests", "lint" (ESLint as configured by the Next.js template), "sim": "tsx scripts/simulate.ts", "ttl-audit": "tsx scripts/ttl-audit.ts".
5. Create .env.example with the variables from section 9.3 (no real values). Make sure real .env files are git-ignored.
6. Add GET /api/health returning { ok: true }.
7. Add .github/workflows/ci.yml: on push and pull_request run install, lint, typecheck, test, build with Node 20.
8. Replace the default home page with a minimal "Backbiter" placeholder.
Constraints: no game logic yet, no secrets in code, only the dependencies listed.
Verify: npm run lint && npm run typecheck && npm run test && npm run build. Report anything that fails and what you changed.
```

---

### M1: Core domain (pure logic and store)

**Goal:** all rules exist as tested pure functions, and a store abstraction lets tests run without Redis.
**Acceptance:** unit tests pass; nothing in `lib/game` does I/O.

```text
Read AGENTS.md and docs/PLAN.md (sections 2, 3.1, 3.2, 3.5, 3.6, 3.7, 3.8, 9.3).
Milestone M1 - core domain. No HTTP, no UI.
Create:
- lib/schemas.ts: zod schemas and inferred types for Room, RoomOptions, Player, Question, Phase, Answer, Guess, ChatMessage, Accusation. lib/types.ts re-exports them.
- lib/keys.ts: the ONLY place that builds Redis keys, using the prefix bb:{env}: and the key table in section 3.2.
- lib/store/types.ts: a Store interface with only what we use (get, set, setnx, hset, hsetnx, hget, hgetall, lpush, ltrim, lrange, sadd, sismember, incr, expireat, ttl, del, scan). lib/store/memory.ts: in-memory implementation with an injectable fake clock and real expireat behaviour. lib/store/upstash.ts: @upstash/redis implementation. lib/store/index.ts: getStore() chooses Upstash or memory (memory only in tests).
- lib/store/ttl.ts: expireAll(store, keys, expiresAtSeconds).
- lib/game/code.ts: room code generator, 4 letters from ABCDEFGHJKLMNPQRSTUVWXYZ, collision-safe through setnx on the claim key.
- lib/game/phase.ts: pure nextPhase(), phaseDurationSeconds(players), shouldAdvanceEarly().
- lib/game/count.ts: estimateRoundSeconds() and questionCount() exactly as in section 3.6.
- lib/game/scoring.ts: scoreGuess() per question type (section 3.5), plus majority() and average() helpers.
- lib/game/awards.ts: computeAwards() and chemistryScore().
- lib/game/alias.ts: unique alias + colour generator (40 adjectives x 40 animals, family-friendly).
- lib/moderation/filter.ts: wrapper over leo-profanity with Kind Mode on/off and an extra word list file data/words/extra.json (start small, leave a TODO for the owner to extend, include Hinglish terms later).
Write Vitest tests for every pure function, including ties, 3 players, 30 players, slider extremes, empty answers, and the memory store's expiry.
Constraints: no `any`, no I/O in lib/game, no console.log.
Verify: npm run typecheck && npm run test; report test count.
```

---

### M2: Rooms API

**Goal:** create, join and read state safely.
**Acceptance:** integration tests pass; state is redacted by phase; expired rooms return `room_gone`.

```text
Read AGENTS.md and docs/PLAN.md (sections 3.1, 3.2, 3.3, 3.9).
Milestone M2 - rooms API.
Implement route handlers (follow the installed Next.js version's route-handler conventions; in newer versions `params` is a Promise):
- POST /api/rooms, POST /api/rooms/[code]/join, GET /api/rooms/[code]/state.
- lib/server/auth.ts: read x-player-id and x-player-secret; store only a SHA-256 hash of the secret; constant-time compare; return 401 uniformly.
- lib/server/rooms.ts: createRoom, joinRoom, getStateView(code, playerId). The state view must do PHASE-AWARE REDACTION: no other player's answers, guesses or alias owners before they are due. Include serverNow for clock sync, touch lastSeen, and apply the host-transfer rule from section 3.1.
- Limits: 3 to 30 players, nickname 1 to 20 chars, unique within the room, trimmed, Kind Mode filter if enabled.
- lib/server/ratelimit.ts: @upstash/ratelimit behind an interface (tests bypass it). Create 5/min/IP, join 20/min/IP, state 120/min/player. Hash IPs with IP_HASH_SALT before using them as keys.
- Every key written goes through expireAll with the room's expiresAt (creation time + ROOM_TTL_SECONDS, default 3600).
- Missing or expired room returns 404 { error: "room_gone" }.
Tests (MemoryStore, call handlers directly): create, join x3, redaction, expiry (advance the fake clock past expiresAt and expect room_gone), host transfer.
Do not touch Ably or UI yet.
Verify: npm run typecheck && npm run test.
```

---

### M3: Realtime

**Goal:** phones stay in sync through Ably, with a polling fallback.
**Acceptance:** subscribe-only tokens; fallback works when Ably is down.

```text
Read AGENTS.md and docs/PLAN.md (sections 3.1, 3.4, 9.3).
Milestone M3 - realtime.
- lib/realtime/events.ts: zod schemas for every event in section 3.4.
- lib/realtime/publish.ts: server-side publish helper using Ably REST and ABLY_API_KEY. A publish failure must never fail the request (log only a static event name).
- GET /api/ably/token: requires player auth; returns a token request with clientId = playerId and SUBSCRIBE-ONLY capability for the room channel and that player's private channel. No publish capability for browsers.
- lib/realtime/client.ts and hooks/useRoom.ts: fetch /state on load, subscribe, refetch /state (debounced 300 ms) on phase | players | counts events, send a heartbeat fetch every 20 s, switch to 3 s polling if Ably has been disconnected for more than 5 s, and return to push when it reconnects. Respect ABLY_DISABLED=1 for tests.
- hooks/useCountdown.ts: uses the serverNow offset from /state, ticks every 250 ms, calls onZero once, and adds a random 0 to 800 ms jitter before the caller hits /advance.
- Never rely on Ably history or persistence anywhere.
- docs/OPS.md: list the exact Ably dashboard settings I must verify (channel persistence/history OFF for our namespaces).
Tests: event schema validation and the clock-offset logic.
Verify: npm run typecheck && npm run test.
```

---

### M4: Question box and hat

**Goal:** anonymous questions and starter packs.
**Acceptance:** nothing stored or returned can reveal who wrote a question.

```text
Read AGENTS.md and docs/PLAN.md (sections 3.2, 3.3, 3.5, 3.6, 3.9).
Milestone M4 - question box and hat.
- data/packs/{office,college,friends,family}.json: 20 questions each, types YES_NO, A_B and SLIDER (0 to 100 with a unit label). Rules: nothing about religion, politics, caste, sexuality, health, salary or relationship status, nothing that could seriously embarrass or out someone. Office pack must be fully work-safe; friends pack may be cheeky but never sexual. Max 100 characters each. lib/packs.ts loads and zod-validates them, with a test that validates every pack.
- POST /api/rooms/[code]/questions: allowed in LOBBY and BOARD, max 3 per player (a counter only; NEVER store the author), 140 characters, Kind Mode filter, rate limit. DELETE /api/rooms/[code]/questions/[qid]: host only. The host's question list shows text only, never authors.
- POST /api/rooms/[code]/start: host only, needs 3+ players. Build the hat: player questions first (shuffled), then pack questions (shuffled) until questionCount(targetMinutes, players) is reached. Store order, set phase ANSWER for question 0 with phaseEndsAt, publish 'phase'.
- Add a test that proves no stored key and no API response can reveal a question's author.
Verify: npm run typecheck && npm run test.
```

---

### M5: Game loop API

**Goal:** the full game works through the API, with bots.
**Acceptance:** a simulated 5-player game finishes; 20 parallel `/advance` calls cause exactly one transition.

```text
(Optional first line: Before coding, list the files you will create and any assumptions, then wait for my reply.)
Read AGENTS.md and docs/PLAN.md (sections 3.1, 3.3, 3.4, 3.5).
Milestone M5 - game loop.
- POST /answer and /guess: validate against the current phase and question; one submission per player per question (HSETNX); store response time in ms; publish 'counts'.
- POST /advance {expectedPhase, expectedQIndex, force?}: idempotent. Allowed when the deadline passed, or the early-advance condition holds, or the caller is the host with force=true. Take the lock key (SET NX EX 10), re-read state inside the lock, transition, write the new phaseEndsAt, publish 'phase'. Stale or duplicate calls return 200 with the current phase and change nothing.
- REVEAL: compute the group result, per-player correctness and points, update scores and stats.
- BOARD: top 5 plus the caller's rank.
- ENDED: awards and chemistry score (section 3.5). POST /rematch (host, adds 5 questions if enough time remains per section 3.1).
- The state view exposes reveal data ONLY in REVEAL, BOARD and ENDED, and only for the question being revealed.
Tests with MemoryStore: full game with 5 scripted bots including one that never answers, double submits, 20 parallel /advance calls producing exactly one transition, and a disconnected host.
Also write scripts/simulate.ts: plays a full game against a running server (BASE_URL env) with N bots and prints per-phase timings.
Verify: npm run typecheck && npm run test.
```

---

### M6: Home and lobby UI

**Goal:** people can create, join and wait in a lobby.
**Acceptance:** two browser contexts create and join, and see each other.

```text
Read AGENTS.md and docs/PLAN.md (sections 1, 3.3, 3.9).
Milestone M6 - UI shell and lobby. Mobile-first (360 px wide), Tailwind only, no component library.
- app/page.tsx: Create room and Join with code. Create has an options sheet: target length 20/30, packs, Kind Mode (on by default), chat mode, Name Alarm toggle, roast level.
- app/join/[code]/page.tsx and app/room/[code]/page.tsx (renders by phase; game screens are placeholders for now).
- Lobby: player chips (nicknames), large room code, QR code (qrcode.react), copy link, Web Share API button, question box with "2 of 3 left", host controls (start, delete question; list shows text only), "Waiting for the host" state.
- Also: "Room wiped" screen ("This room was wiped. Nothing is kept."), connection banner, 5-minutes-left banner, error toasts.
- Dark theme by default, one accent colour, 44 px minimum tap targets, prefers-reduced-motion respected, visible focus rings, aria-live for status changes.
- Store playerId and secret in localStorage under a per-room key and auto-rejoin on refresh.
Verify: add a Playwright test where two contexts create and join a room and both see two players; run it plus npm run typecheck && npm run lint.
```

---

### M7: Game screens

**Goal:** the whole game is playable on phones.
**Acceptance:** Playwright plays a 3-question game with 4 players.

```text
Read AGENTS.md and docs/PLAN.md (sections 3.1, 3.5).
Milestone M7 - game screens.
Build ANSWER, GUESS, REVEAL, BOARD and ENDED screens:
- Big thumb-friendly controls: YES/NO buttons, A/B cards, slider with live value. Countdown ring. "X of N answered" counter. Locked state after submitting.
- REVEAL: drumroll (1.5 s) then the group result bar, who guessed right, points popping in.
- BOARD: leaderboard (top 5 plus my rank).
- ENDED: awards cards, chemistry score, "Play 5 more" for the host, "Share result card" made on the client with html-to-image or canvas (nothing stored on the server, only what is already on screen).
- Sound is OFF by default with a header toggle; haptics on reveal if supported.
- Never show other players' answers early, not even optimistically.
- Accessibility: everything reachable by keyboard; colour is never the only signal.
Verify: a Playwright test with 4 contexts playing a full 3-question game against the real API using DEV_FAST=1 (that flag must be ignored in production builds). Run it plus typecheck and lint.
```

---

### M8: Anonymous chat (Release R2)

**Goal:** chat that respects the game's secrets.
**Acceptance:** SMART mode locks are enforced by the server; no response or event reveals who sent a message.

```text
Read AGENTS.md and docs/PLAN.md (sections 3.4, 3.7, 3.9).
Milestone M8 - anonymous chat.
API: POST/GET /chat (history = last 50), DELETE /chat/[id] (host), POST /chat/mute (host, by alias), POST /chat/report, POST /chat/react.
Rules: 200 characters; 1 message per 2 s per player; Kind Mode filter; chat mode OFF | SMART | ALWAYS enforced SERVER-SIDE (SMART is locked during ANSWER and GUESS); muted aliases rejected; list capped at 200 with LTRIM; every key through expireAll; message JSON contains alias, color, text, ts, optional replyTo and NEVER playerId or nickname; 3 distinct reporters hide a message for everyone until the host reviews it.
Realtime: publish 'chat', 'chat_deleted' and 'reaction' on the room channel.
UI: bottom-sheet chat drawer with an unread badge, replies, 6 fixed emoji reactions, long-press "Add to the hat" (uses the questions API and counts toward the player's 3), host moderation menu, per-user "Hide chat", and system lines when chat is locked ("Chat is locked while answers are secret").
Tests: SMART lock, mute, rate limit, report threshold, and a schema test proving no identity fields appear in any chat response or event.
Verify: npm run typecheck && npm run test && npm run lint.
```

---

### M9: Safety, privacy, hardening

**Goal:** no route skips validation, rate limits or expiry; the privacy promise is checkable.
**Acceptance:** audit tests and `ttl-audit` pass.

```text
Read AGENTS.md and docs/PLAN.md (sections 3.9, 9.3, 10.2).
Milestone M9 - safety, privacy, hardening.
1. Audit every route handler for: zod validation, auth, rate limit, phase check, expireAll. Add a test that FAILS if any route file under app/api lacks a rate-limit call (allow-list only /api/health).
2. Security headers in next.config: Content-Security-Policy (self plus the Ably connect domains only; document any unavoidable 'unsafe-inline' needed by Next.js), X-Content-Type-Options, Referrer-Policy no-referrer, frame-ancestors none, Permissions-Policy.
3. Logging policy: ESLint rule that allows only console.error with a string literal; lib/server/log.ts accepts only static event names plus numeric fields. Add a test that scans lib/ and app/ for template-string logging.
4. Pages: /privacy and /terms using the copy in section 10.2; robots noindex for /room/* and /join/*; a small "Report abuse" info block with an email placeholder.
5. scripts/ttl-audit.ts: SCAN {ns}:room:* and {ns}:rl:*, fail if any key has no TTL or a TTL beyond expiresAt + 5 s.
6. Enforce the abuse limits in section 3.9 (30 players, 30 questions, 200 messages, 3 rooms per IP per hour).
Verify: npm run typecheck && npm run test && npm run lint. Explain how to run ttl-audit against a real database.
```

---

### M10: Backbiter mode (Release R3)

**Goal:** Name Alarm, tells and roasts.
**Acceptance:** only the accused gets the alarm; outcomes and scores follow section 3.8.

```text
(Optional first line: Before coding, list the files you will create and any assumptions, then wait for my reply.)
Read AGENTS.md and docs/PLAN.md (sections 3.4, 3.7, 3.8, 3.9). Active only when the room option nameAlarm is true.
Milestone M10 - Backbiter mode.
- POST /accuse {alias, guessedPlayerId}: apply the limits in 3.8, store the accusation with resolveAt = now + 8 s, publish 'accusation' on the room channel, and publish a PRIVATE 'alarm' to the guessed player's own channel; store alarmAt under the alarm key (TTL 60 s, never beyond expiresAt).
- In the chat POST handler: if the sender has an active alarm and now - alarmAt < 3000 ms, publish 'tell' {alias, ms} on the room channel and update stats.
- POST /accuse/resolve: idempotent and locked; after resolveAt the server checks the alias owner, applies points (+100 correct, -50 wrong with a floor of 0, +50 survived), updates stats and publishes 'roast'.
- lib/game/roast.ts and data/roasts/{friendly,medium,savage}.json: 15 lines per level for each outcome (caught, wrongAccuser, survivor, tell). Follow the roast rules in 3.8 and 3.9 strictly: in-game behaviour only, no profanity at friendly and medium, placeholders {name} {ms} {accuser}. Players with noRoast=true get a cheerful line instead. Unit-test that every template renders and passes the Kind filter at friendly and medium.
- UI: "Call out" in chat (pick alias, pick person), siren overlay with vibration on the accused's phone, roast card modal for the room, tell banner, and the awards Poker Face, Leaky Tap, Sherlock and Wrong Number on the final screen. "No roasts for me" switch in the lobby.
- Stretch (separate commit, behind a `powerups` flag): Stall, Fake typing, Identity swap per section 3.8.
Tests: all outcomes and scoring, alarm privacy (only the target's private channel receives 'alarm'), tell window, limits, resolve idempotency.
Verify: npm run typecheck && npm run test && npm run lint.
```

---

### M11: QA and hardening

**Goal:** prove it works with 30 players and bad networks.
**Acceptance:** simulation and Playwright pass; `QA-LOG.md` lists every bug found and fixed.

```text
Read AGENTS.md and docs/PLAN.md (sections 3, 8, 9).
Milestone M11 - QA.
1. Extend scripts/simulate.ts with options --players 30 --target 30 --chat --alarm, random bot delays and 10% drop-outs. Assert: the game finishes, scores add up, no key lacks a TTL (run the ttl-audit logic at the end).
2. Playwright suite (3 desktop + 2 mobile-emulated contexts): create/join/refresh-and-rejoin, a full game, chat locks in SMART mode, host leaves (host transfer), expired room screen (use ROOM_TTL_SECONDS=20 in the test env).
3. Resilience: with ABLY_DISABLED=1 prove the polling fallback completes a full game.
4. docs/TESTING.md: the manual device checklist (iOS Safari, Android Chrome, a low-end phone, throttled network, dark and light mode, screen-reader smoke test).
5. Fix every bug you find and record each one in docs/QA-LOG.md (what, cause, fix).
Verify: npm run sim -- --players 30 against a local server, npx playwright test, and the full CI commands.
```

---

### M12: Production readiness and launch

**Goal:** deploy, verify and soft-launch.
**Acceptance:** section 10.1 checklist is fully ticked.

```text
Read AGENTS.md and docs/PLAN.md (sections 9 and 10).
Milestone M12 - production readiness.
- app/opengraph-image.tsx (using next/og), favicon, manifest.webmanifest (name Backbiter, display standalone, theme colour).
- lib/env.ts: zod validation of environment variables at startup; fail fast with a clear message, never print values.
- Wire the key prefix and the Ably channel prefix to VERCEL_ENV (production | preview | development) so preview deployments can never touch production rooms.
- Confirm the security headers from M9 in a production build.
- docs/DEPLOY.md: click-by-click Vercel steps from section 9 adapted to the final code, including rollback.
- Make sure the 5-minute and 1-minute warnings and the final "wiped" screen exist.
- Run the whole CI locally and fix anything that fails.
Verify: npm run lint && npm run typecheck && npm run test && npm run build.
```

---

## 8. Testing strategy

| Level | Tool | What |
|---|---|---|
| Unit | Vitest | scoring, phases, question count, awards, roast templates, filters |
| Integration | Vitest + MemoryStore | every API route, redaction, locks, expiry, rate limits |
| End to end | Playwright | multi-context games, chat locks, host transfer, expiry screen |
| Simulation | `scripts/simulate.ts` | 30 bots, drop-outs, timings |
| Data hygiene | `scripts/ttl-audit.ts` | no key without TTL, none outliving the room |
| Manual | real phones | iOS Safari, Android Chrome, slow network, glare and dark mode |

Privacy tests worth keeping forever: "no question author anywhere", "no identity in chat payloads", "no secret before its phase", "no alarm on the public channel".

---

## 9. Deployment

### 9.1 Environments

| Environment | Trigger | Redis prefix | Notes |
|---|---|---|---|
| Development | local | `bb:development:` | `.env.local` |
| Preview | every PR/branch | `bb:preview:` | can use `ROOM_TTL_SECONDS=120` for quick expiry tests |
| Production | merge to `main` | `bb:production:` | `ROOM_TTL_SECONDS=3600` |

### 9.2 Step by step

1. Push the repo to GitHub.
2. Vercel: **Add New → Project**, import the repo, name it exactly `backbiter` (gives `backbiter.vercel.app` if free).
3. In the project: **Storage / Marketplace → Upstash Redis**, create a database and connect it. Check which environment variable names it adds (see 9.3). Choose the Upstash region closest to your Function Region.
4. Project **Settings → Functions**: set the Function Region close to your users (for India, Mumbai) and keep it near the Redis region.
5. Create an Ably app (free). Copy the API key into `ABLY_API_KEY`. In the Ably dashboard make sure channel persistence/history is **off** for your channels.
6. Add all environment variables (9.3) for Production and Preview.
7. **Settings → Git:** production branch `main`. In GitHub, protect `main` and require the CI check.
8. Deploy. Open `/api/health`.
9. Smoke test with 2 phones, then run `BASE_URL=https://backbiter.vercel.app npm run sim -- --players 8`.
10. TTL proof: on a preview deployment with `ROOM_TTL_SECONDS=120`, create a room, wait 2 minutes, confirm "Room wiped", then run `npm run ttl-audit` with env pulled by `vercel env pull .env.local`. It must report zero leftover keys.
11. Optional: attach a custom domain in **Settings → Domains** later; keep the vercel.app address working.

### 9.3 Environment variables

| Variable | Where | Notes |
|---|---|---|
| `UPSTASH_REDIS_REST_URL` | server | if the Marketplace integration names it `KV_REST_API_URL`, accept that as a fallback in `lib/store/upstash.ts` |
| `UPSTASH_REDIS_REST_TOKEN` | server | fallback `KV_REST_API_TOKEN` |
| `ABLY_API_KEY` | server only | never exposed to the browser |
| `ROOM_TTL_SECONDS` | server | `3600` in production |
| `IP_HASH_SALT` | server | long random string; used to hash IPs for rate limiting |
| `DEV_FAST` | dev only | shortens phases; ignored in production builds |
| `ABLY_DISABLED` | tests only | forces the polling fallback |

Never commit real values. `.env.example` lists names only.

### 9.4 CI/CD flow

Pull request → GitHub Actions (lint, typecheck, test, build) + Vercel Preview URL → review → merge to `main` → Vercel production deploy.

### 9.5 Rollback

Vercel project **Deployments**: pick the last good deployment and promote it back to production (Instant Rollback / redeploy). Rooms are short-lived, so a rollback only affects games in progress.

### 9.6 Costs and limits

Check the **current** free-tier limits of Vercel, Upstash and Ably against your biggest expected group before launch, and set usage alerts in each dashboard. A 30-minute, 30-player game with push updates uses far fewer requests than polling, which is why Ably is in the design.

---

## 10. Launch

### 10.1 Checklist

- [ ] CI green on `main`; production deploy healthy
- [ ] Ably persistence/history confirmed OFF
- [ ] TTL proof done on preview; `ttl-audit` clean
- [ ] 30-bot simulation passes against the deployed site
- [ ] Tested on real iPhone and Android phones, on mobile data
- [ ] Host-leaves and refresh-rejoin tested
- [ ] Kind Mode, rate limits and report/delete/mute tested by hand
- [ ] Privacy and Terms pages published and accurate (edit 10.2 to match reality)
- [ ] `noindex` on room pages; Open Graph image looks right in WhatsApp
- [ ] Usage alerts set in Vercel, Upstash and Ably
- [ ] Soft launch with 10 friends, then one office or college group, then wider

### 10.2 Privacy and Terms copy (edit before publishing)

- Rooms last 60 minutes. When time is up, every question, answer, chat message and score in the room is permanently deleted.
- There are no accounts. Your nickname and your anonymous alias exist only inside the room.
- Other players cannot see who wrote a question or a message. To keep rooms safe and to run the Name Alarm game, our server knows which alias belongs to which player while the room exists. This is never shown to other players and is deleted with the room.
- We use your IP address only in short-lived, salted-and-hashed form to stop abuse. Our hosting providers (Vercel, Upstash, Ably) may keep standard technical request logs under their own policies.
- We do not sell data. (If you add analytics or ads later, update this.)
- Be kind. Hosts can delete messages and mute aliases. Abusive content may be reported.
- Minimum age: 13+ (check the rules that apply where you operate).
- This is a starting draft, not legal advice; check the privacy rules for your users' countries before a public launch.

---

## 11. Operations

- **Watch:** Vercel runtime logs for errors (they contain no user content by design), Upstash command and memory graphs, Ably connections and message counts.
- **Weekly:** run `ttl-audit` against production.
- **Incident basics:** if Ably is down, the polling fallback keeps games running; if Redis is down, rooms cannot work, so show a friendly "try again" page and roll back if a deploy caused it.
- **Moderation:** keep a visible Report path and answer abuse emails quickly.

---

## 12. Risks

| Risk | Mitigation |
|---|---|
| Abuse in anonymous chat and questions | Kind Mode, rate limits, host tools, report threshold, short room life |
| Roasts hurting people (especially at work) | Friendly default, in-game behavior only, opt-out, host sets the level |
| Privacy promise broken by a leak (logs, Ably history, key without TTL) | no-content logging rule, Ably persistence off, `ttl-audit`, tests for identity leaks |
| Free-tier limits hit by a viral night | usage alerts, push (not polling), per-IP room limits |
| Host disappears | host transfer after 45 s |
| Phones with bad networks | polling fallback, rejoin from localStorage, clock sync from `serverNow` |
| Codex drifts from the spec | small prompts, section references, review every diff, tests as the safety net |
| Name or domain taken | create the Vercel project first; fall back to another name or a custom domain |

---

## 13. After v1

- **v2:** Spotlight mode ("How well do you know Priya?"), more packs (including Hinglish), pick-a-person questions, result cards.
- **v3:** Daily Question team link (needs a longer room life, so the privacy copy must change), AI-generated question packs, Bluff mode, power-ups.
- **Growth:** short demo video, share-to-WhatsApp result card, a "host kit" page for offices and colleges.

---

## Appendix A: AGENTS.md (copy to the repo root)

```markdown
# AGENTS.md - Backbiter

Project: Backbiter, a mobile-first multiplayer party game (Next.js App Router, TypeScript strict, Tailwind, Upstash Redis, Ably). The spec is docs/PLAN.md. Read the relevant sections before coding. Do not edit docs/PLAN.md unless asked.

## Commands
- npm run lint | npm run typecheck | npm run test | npm run build
- npm run sim (bot game against a running server) | npm run ttl-audit

## Non-negotiable rules
1. Server is the source of truth. Never trust the client.
2. All Redis keys are built ONLY in lib/keys.ts. Every write goes through expireAll() so every key expires at the room's expiresAt.
3. Ably: browsers are subscribe-only. No history or persistence. Events are nudges, not data stores.
4. Never log user content (questions, answers, chat, nicknames). Only console.error with a string literal, or lib/server/log.ts.
5. Never store or return who wrote a question or a chat message to other players.
6. Phase-aware redaction: secrets are returned only when due.
7. Every API route: zod validation -> auth -> rate limit -> phase check -> expireAll.
8. Game rules live in lib/game/* as pure functions with unit tests. No I/O there.
9. TypeScript strict, no `any`. Follow the installed Next.js version's route-handler conventions.
10. Mobile-first UI (360px), 44px tap targets, respects prefers-reduced-motion, accessible by keyboard.
11. Roast and question content: in-game behaviour only; never appearance, religion, politics, caste, sexuality, health, salary, relationships or protected traits.
12. Do not add dependencies without saying why. Never put secrets in code or prompts.

## Working style
- Small, reviewable commits per milestone. Run lint, typecheck and tests before finishing and report failures honestly.
- If the spec is unclear or two sections conflict, say so and ask instead of guessing.
```

---

## Appendix B: Handy follow-up prompts

**Bug fix**
```text
Bug: <what happens>. Expected: <what should happen>. Steps: <steps>.
Read AGENTS.md and the relevant sections of docs/PLAN.md. First write a failing test that reproduces it, then fix it with the smallest change, then run lint, typecheck and tests.
```

**Security and privacy review**
```text
Review the diff on this branch against AGENTS.md rules 1 to 7. List every violation (missing expireAll, logging of content, identity fields in responses, missing rate limit, unredacted secrets) with file and line. Do not fix yet; report first.
```

**Add tests**
```text
Add missing tests for <module>. Cover edge cases: empty input, maximum sizes, ties, expired room, duplicate submissions, concurrent calls. Do not change production code unless a test reveals a bug; if so, explain it first.
```

**Explain before change**
```text
Explain how <feature> currently works in this repo (files, data flow, Redis keys, events) in under 20 lines. Then propose the smallest change to achieve <goal>. Wait for my approval before editing.
```
