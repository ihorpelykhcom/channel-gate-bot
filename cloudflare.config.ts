import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'channel-gate-bot',
    entrypoint: './src/index.ts',
    compatibilityDate: '2026-12-06',
    observability: {
      enabled: true,
      traces: { enabled: true, headSamplingRate: 0.1 },
      logs: { enabled: true, invocationLogs: true },
    },
    env: {
      DB: bindings.d1({ name: 'salon-booking-db', id: 'YOUR_D1_DATABASE_ID' }),
      BOT_ID: bindings.text('your-bot-id'),
      PUBLIC_URL: bindings.text('https://bot.example.com'),
      BOT_TOKEN: bindings.secret(),
      WEBHOOK_SECRET: bindings.secret(),
      BRAND_NAME: bindings.text('AccessPass Hub'),
      ADMIN_IDS: bindings.text('YOUR_TELEGRAM_USER_ID'),
      TIME_ZONE: bindings.text('Europe/Kyiv'),
    },
  },
});
