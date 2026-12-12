# Operations notes

## Ably setup

- Keep `ABLY_API_KEY` on the server only. Never expose it with a `NEXT_PUBLIC_` variable.
- Disable channel persistence and message history for `bb:production:*`, `bb:preview:*` and `bb:development:*` channels in the Ably dashboard.
- Verify the API key grants server publish and token-request privileges. Browser token capabilities must remain subscribe-only.
- Keep the Ably application region close to the Vercel function and Redis regions.
- If Ably is down, the browser falls back to polling `/state` and `/chat`.

## Redis and room expiry

- Room keys are namespaced by Vercel environment.
- Every room write reapplies the same absolute expiry to the room keys. Alarm and rate-limit keys can have shorter expiry, never longer than the room.
- Run `npm run ttl-audit` after configuring Redis. Run it weekly against production using Vercel environment variables.
- Redis is the source of truth. Ably events carry prompts to refresh; they do not contain room history.

## Logging and incident response

- Do not log names, questions, answers, chat messages, or tokens. Publisher failures use one static event name.
- If Ably is down, games continue by polling. If Redis is down, the room APIs return an error; check the Upstash service and recent deployment before rolling back.
- Room data is temporary. Investigate service errors through static runtime error messages and provider metrics, not by copying room content into logs.
