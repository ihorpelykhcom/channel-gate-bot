# Channel Gate Bot

Multi-channel subscription gate Telegram bot with referral tracking, milestone rewards, leaderboard, and admin analytics on Cloudflare Workers + D1.

## Features

- Multi-channel subscription verification with `getChat` caching and per-user cooldown
- Referral program with cycle protection, progress bar, and top-10 leaderboard (`/top`)
- Automated bonus/reward delivery with claimed-status badges and URL validation
- Full in-bot Admin CRUD for channels and rewards (with delete confirmation and pagination)
- Funnel analytics (started -> verified -> claimed) and segmented admin broadcast
- Admin step TTL expiry, `/cancel`, private-chat guard, and `update_id` deduplication

## Tech Stack

- **Runtime:** Cloudflare Workers (`compatibilityDate: 2026-12-06`)
- **Language:** Strict TypeScript (`<= 200` lines per source module)
- **Bot Framework:** [grammY](https://grammy.dev/)
- **Database:** Cloudflare D1 (parameterized SQL)
- **Tests:** Node.js native test runner (`node --test`)
- **CI:** GitHub Actions (`.github/workflows/ci.yml`)

## Architecture

```text
src/
├── config
│   └── env.ts
├── features
│   └── gate
│       ├── adminHandlers.ts
│       ├── adminRepository.ts
│       ├── adminSteps.ts
│       ├── adminViews.ts
│       ├── handlers.ts
│       ├── repository.ts
│       ├── service.ts
│       ├── types.ts
│       └── views.ts
├── shared
│   └── utils.ts
└── index.ts
```

## Environment Variables & Secrets

Copy `.dev.vars.example` to `.dev.vars` for local development. **Never commit `.dev.vars` or real tokens.**

| Name | Type | Description |
|---|---|---|
| `BOT_TOKEN` | Secret | Required secret configured via Cloudflare Dashboard / `cf deploy --secrets-file` |
| `WEBHOOK_SECRET` | Secret | Required secret configured via Cloudflare Dashboard / `cf deploy --secrets-file` |
| `BOT_ID` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `PUBLIC_URL` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `BRAND_NAME` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `ADMIN_IDS` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |
| `TIME_ZONE` | Var | Environment variable (set in `cloudflare.config.ts` or Cloudflare Dashboard) |

## Quick Start

**Prerequisites:** Node.js >= 22.18 and a Cloudflare account.

```bash
npm install
cp .dev.vars.example .dev.vars
# Fill in your secrets in .dev.vars
npm run typecheck
npm test
npm run dev
```

## Database Migrations

Migrations are stored in `migrations/`:

- `migrations/4000_channel_gate.sql`
- `migrations/4001_gate_enhancements.sql`

Replace `YOUR_D1_DATABASE_ID` in `cloudflare.config.ts` and `package.json` (or configure the `DB` binding in the Cloudflare Dashboard), then run:

```bash
npm run db:migrate:local
npm run db:migrate:remote
```

## Deployment & Webhook

Deploy via Cloudflare Workers (Dashboard GitHub integration or CLI):

```bash
npx cf deploy --secrets-file .dev.vars
```

Register your Telegram webhook using **your own** deployed Worker URL:

```bash
curl -X POST "https://api.telegram.org/bot<BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url":"https://<YOUR_WORKER_DOMAIN>/webhook","secret_token":"<WEBHOOK_SECRET>"}'
```

Health check endpoint:

```text
GET https://<YOUR_WORKER_DOMAIN>/health
```

Returns `200 OK` with `{"ok": true, "botId": "...", "db": "ok", "timestamp": "..."}` (or `503` if D1 is unreachable).

## Testing

Unit tests (`tests/gate.test.ts`):

```bash
npm test
```

## License

[MIT](./LICENSE)
