# Deploy to Vercel

## Before connecting production

- Create a GitHub repository and push this project.
- Create a Vercel project connected to the repository.
- Provision Upstash Redis through Vercel Marketplace.
- Create an Ably app. Disable channel persistence and history.
- Generate a random `IP_HASH_SALT` with at least 32 characters.

## Environment variables

Set these for Preview and Production in Vercel Project Settings → Environment Variables:

| Variable | Required | Notes |
| --- | --- | --- |
| `UPSTASH_REDIS_REST_URL` | Yes | `KV_REST_API_URL` is also accepted as a fallback. |
| `UPSTASH_REDIS_REST_TOKEN` | Yes | `KV_REST_API_TOKEN` is also accepted as a fallback. |
| `IP_HASH_SALT` | Yes | Long random value; never reuse a public value. |
| `ROOM_TTL_SECONDS` | No | Defaults to 3600. Preview can use a shorter value for expiry checks. |
| `ABLY_API_KEY` | Recommended | Server only. Polling is used when Ably is not configured. |

Do not use the same Redis database for production and preview unless you understand the environment key prefixes. The app uses `bb:production`, `bb:preview` and `bb:development` namespaces.

## Launch steps

1. Set the production branch to `main` and require the GitHub CI check before merge.
2. Deploy a Preview build and open `/api/health`.
3. Create a room on Preview and verify create, join, questions, answer, guess, reveal and room expiry across separate browsers.
4. Run `npm run ttl-audit` with Preview environment variables.
5. Verify Ably channel history and persistence are off. Confirm clients can subscribe but cannot publish.
6. Deploy to Production, open `/api/health`, then play a short game on two or more phones.
7. Replace the contact placeholder on `/privacy` and `/terms` before inviting the public.

## Rollback

In Vercel → Deployments, promote the last known good deployment. Existing rooms are short-lived and may be interrupted by a rollback.

The `backbiter.vercel.app` address requires a Vercel account and an available project name. This workspace cannot claim or deploy that address by itself.
