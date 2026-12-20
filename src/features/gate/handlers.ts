import { InlineKeyboard } from 'grammy';
import type { Bot } from 'grammy';
import type { AppConfig } from '../../config/env.ts';
import { escapeHtml, isSafeTelegramUrl, safeAnswerCallback, safeEditOrReply } from '../../shared/utils.ts';
import { registerAdminHandlers } from './adminHandlers.ts';
import type { GateRepository, GateService } from './types.ts';
import { createGateViews, mainKeyboard, MENU } from './views.ts';

const CHECK_COOLDOWN_SECONDS = 4;

export interface GateHandlerDeps {
  repository: GateRepository;
  gateService: GateService;
  config: AppConfig;
}

export function registerGateHandlers(bot: Bot, { repository, gateService, config }: GateHandlerDeps): void {
  const views = createGateViews({ repository, gateService, config });

  bot.use(async (ctx, next) => {
    if (ctx.chat && ctx.chat.type !== 'private') return;
    await next();
  });

  const { isAdmin, handleAdminTextStep } = registerAdminHandlers(bot, { repository, config });

  bot.command('cancel', async (ctx) => {
    if (isAdmin(ctx) && ctx.from) {
      await repository.setAdminStep(ctx.from.id, null);
      await ctx.reply('Дію скасовано.', { reply_markup: mainKeyboard() });
      return;
    }
    await ctx.reply('Немає активної дії для скасування.', { reply_markup: mainKeyboard() });
  });

  bot.command('start', async (ctx) => {
    if (!ctx.from) return;
    const refMatch = String(ctx.match || '').match(/^ref_(\d+)$/);
    await repository.upsertUser(ctx.from, refMatch ? refMatch[1] : null);
    await ctx.reply(`👋 Вітаємо у <b>${escapeHtml(config.brandName)}</b>!`, {
      parse_mode: 'HTML',
      reply_markup: mainKeyboard(),
    });
    await views.showGateStatus(ctx, { edit: false });
  });

  bot.command('top', async (ctx) => {
    if (!ctx.from) return;
    await repository.upsertUser(ctx.from);
    await views.showLeaderboard(ctx, { edit: false });
  });

  bot.hears([MENU.CHECK, MENU.REWARDS], async (ctx) => {
    if (!ctx.from) return;
    await repository.upsertUser(ctx.from);
    if (ctx.message?.text === MENU.CHECK) {
      const wait = await repository.getCheckCooldownRemaining(ctx.from.id, CHECK_COOLDOWN_SECONDS);
      if (wait > 0) {
        await ctx.reply(`⏳ Зачекайте ${wait} с перед повторною перевіркою.`);
        return;
      }
      await repository.touchLastChecked(ctx.from.id);
    }
    await views.showGateStatus(ctx, { edit: false });
  });

  bot.hears(MENU.REFERRAL, async (ctx) => {
    if (!ctx.from) return;
    await repository.upsertUser(ctx.from);
    await views.showReferral(ctx, { edit: false });
  });

  bot.hears(MENU.TOP, async (ctx) => {
    if (!ctx.from) return;
    await repository.upsertUser(ctx.from);
    await views.showLeaderboard(ctx, { edit: false });
  });

  bot.callbackQuery('gate:check', async (ctx) => {
    if (!ctx.from) return;
    const wait = await repository.getCheckCooldownRemaining(ctx.from.id, CHECK_COOLDOWN_SECONDS);
    if (wait > 0) {
      await safeAnswerCallback(ctx, { text: `Зачекайте ${wait} с перед повторною перевіркою.` });
      return;
    }
    await safeAnswerCallback(ctx, { text: 'Перевіряю підписку...' });
    await repository.touchLastChecked(ctx.from.id);
    await views.showGateStatus(ctx, { edit: true });
  });

  bot.callbackQuery('gate:ref', async (ctx) => {
    await safeAnswerCallback(ctx);
    await views.showReferral(ctx, { edit: true });
  });

  bot.callbackQuery('gate:top', async (ctx) => {
    await safeAnswerCallback(ctx);
    await views.showLeaderboard(ctx, { edit: true });
  });

  bot.callbackQuery(/^gate:claim:(\d+)$/, async (ctx) => {
    if (!ctx.from) return;
    await safeAnswerCallback(ctx, { text: 'Перевіряю доступ...' });
    const { allSubscribed, noChannelsConfigured } = await gateService.checkUserSubscriptions(ctx.from.id);
    if (noChannelsConfigured || !allSubscribed) {
      await views.showGateStatus(ctx, { edit: true });
      return;
    }

    const rewardId = Number(ctx.match[1]);
    const [rewards, referrals] = await Promise.all([
      repository.listActiveRewards(),
      repository.countReferrals(ctx.from.id),
    ]);
    const reward = rewards.find((r) => r.id === rewardId);
    if (!reward || referrals < reward.min_referrals) {
      await safeEditOrReply(
        ctx,
        '🔒 Цей бонус поки недоступний. Перевірте умови отримання.',
        { reply_markup: new InlineKeyboard().text('← До бонусів', 'gate:check') },
        { edit: true },
      );
      return;
    }

    await repository.recordClaim(ctx.from.id, reward.id);
    const hasSafeUrl = isSafeTelegramUrl(reward.reward_url);
    const keyboard = hasSafeUrl
      ? new InlineKeyboard().url('🔗 Відкрити матеріал', reward.reward_url).row().text('← До бонусів', 'gate:check')
      : new InlineKeyboard().text('← До бонусів', 'gate:check');

    const hint = reward.reward_url && !hasSafeUrl ? '\n\n<i>Посилання на матеріал тимчасово недоступне.</i>' : '';
    await safeEditOrReply(
      ctx,
      `🎁 <b>${escapeHtml(reward.title)}</b>\n\n${escapeHtml(reward.description)}${hint}`,
      { parse_mode: 'HTML', reply_markup: keyboard },
      { edit: true },
    );
  });

  bot.on('message:text', async (ctx) => {
    if (await handleAdminTextStep(ctx, ctx.message.text)) return;
    await ctx.reply('Скористайтеся кнопками меню 👇', { reply_markup: mainKeyboard() });
  });
}
