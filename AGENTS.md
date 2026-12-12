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
