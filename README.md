# Channel Gate Bot (`channel-gate-bot`)

Multi-channel subscription gate, bonus delivery, and referral Telegram bot built with strict TypeScript, grammY, Cloudflare Workers, and D1.

## Features
- Multi-channel membership verification via Telegram Bot API (`getChatMember`)
- Referral tracking (`?start=ref_<id>`) unlocking tiered rewards
- Admin panel (`/admin`) for analytics, toggling channels/rewards, and adding channels
- Persisted in shared Cloudflare D1 (`gate_*` tables)

## Scripts
- `npm run typecheck` — run strict TypeScript check (`tsc --noEmit`)
- `npm test` — run unit tests natively (`node --test tests/*.test.ts`)
- `npm run dev` — start local Cloudflare Worker dev server (`cf dev`)
- `npm run deploy` — deploy Worker (`cf deploy`)
- `npm run db:migrate:local` / `npm run db:migrate:remote` — apply D1 migrations
