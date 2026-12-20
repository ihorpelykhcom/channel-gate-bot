import { InlineKeyboard } from 'grammy';
import type { Bot, Context } from 'grammy';
import type { AppConfig } from '../../config/env.ts';
import { escapeHtml, safeAnswerCallback, safeEditOrReply } from '../../shared/utils.ts';
import { BROADCAST_BATCH_LIMIT, createAdminStepHandler } from './adminSteps.ts';
import { createAdminViews } from './adminViews.ts';
import type { GateRepository } from './types.ts';

export interface AdminHandlerDeps {
  repository: GateRepository;
  config: AppConfig;
}

export function registerAdminHandlers(bot: Bot, { repository, config }: AdminHandlerDeps) {
  const isAdmin = (ctx: Context): boolean => config.adminIds.has(String(ctx.from?.id));
  const views = createAdminViews({ repository, config });
  const handleAdminTextStep = createAdminStepHandler({ bot, repository, isAdmin });

  bot.command('admin', async (ctx) => {
    if (!isAdmin(ctx)) {
      await ctx.reply('Команда доступна лише адміністратору.');
      return;
    }
    await views.renderAdminOverview(ctx, false);
  });

  bot.callbackQuery('gadm:noop', async (ctx) => {
    await safeAnswerCallback(ctx);
  });

  bot.callbackQuery('gadm:overview', async (ctx) => {
    if (!isAdmin(ctx) || !ctx.from) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    await repository.setAdminStep(ctx.from.id, null);
    await safeAnswerCallback(ctx);
    await views.renderAdminOverview(ctx, true);
  });

  bot.callbackQuery(/^gadm:channels(?::(\d+))?$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    await safeAnswerCallback(ctx);
    await views.renderAdminChannels(ctx, Number(ctx.match[1] ?? 0), true);
  });

  bot.callbackQuery(/^gadm:t_ch:(\d+)(?::(\d+))?$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    const updated = await repository.toggleChannel(Number(ctx.match[1]));
    await safeAnswerCallback(ctx, { text: updated ? 'Статус каналу оновлено.' : 'Канал не знайдено.' });
    await views.renderAdminChannels(ctx, Number(ctx.match[2] ?? 0), true);
  });

  bot.callbackQuery(/^gadm:del_ch:(\d+)(?::(\d+))?$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    const id = Number(ctx.match[1]);
    const page = Number(ctx.match[2] ?? 0);
    const channel = await repository.getChannelById(id);
    if (!channel) return safeAnswerCallback(ctx, { text: 'Канал не знайдено.' });
    await safeAnswerCallback(ctx);
    const kb = new InlineKeyboard()
      .text('🗑 Так, видалити', `gadm:del_ch_ok:${id}:${page}`)
      .text('← Назад', `gadm:channels:${page}`);
    await safeEditOrReply(
      ctx,
      `Видалити канал <b>${escapeHtml(channel.title)}</b> (<code>${escapeHtml(channel.chat_id)}</code>)?`,
      { parse_mode: 'HTML', reply_markup: kb },
      { edit: true },
    );
  });

  bot.callbackQuery(/^gadm:del_ch_ok:(\d+)(?::(\d+))?$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    const deleted = await repository.deleteChannel(Number(ctx.match[1]));
    await safeAnswerCallback(ctx, { text: deleted ? 'Канал видалено.' : 'Канал не знайдено.' });
    await views.renderAdminChannels(ctx, Number(ctx.match[2] ?? 0), true);
  });

  bot.callbackQuery('gadm:add_ch', async (ctx) => {
    if (!isAdmin(ctx) || !ctx.from) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    await repository.setAdminStep(ctx.from.id, 'add_channel');
    await safeAnswerCallback(ctx);
    await safeEditOrReply(
      ctx,
      '➕ Надішліть дані каналу (або /cancel):\n<code>-1001234567890 | Назва каналу | https://t.me/+invite</code>',
      { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('❌ Скасувати', 'gadm:overview') },
      { edit: true },
    );
  });

  bot.callbackQuery(/^gadm:ed_ch:(\d+)$/, async (ctx) => {
    if (!isAdmin(ctx) || !ctx.from) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    const channel = await repository.getChannelById(Number(ctx.match[1]));
    if (!channel) return safeAnswerCallback(ctx, { text: 'Канал не знайдено.' });
    await repository.setAdminStep(ctx.from.id, `edit_channel:${channel.id}`);
    await safeAnswerCallback(ctx);
    await safeEditOrReply(
      ctx,
      `✏️ Редагування <b>${escapeHtml(channel.title)}</b>.\nНадішліть (або /cancel):\n<code>Нова назва | https://t.me/+invite</code>`,
      { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('❌ Скасувати', 'gadm:channels:0') },
      { edit: true },
    );
  });

  bot.callbackQuery(/^gadm:rewards(?::(\d+))?$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    await safeAnswerCallback(ctx);
    await views.renderAdminRewards(ctx, Number(ctx.match[1] ?? 0), true);
  });

  bot.callbackQuery(/^gadm:t_rw:(\d+)(?::(\d+))?$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    const updated = await repository.toggleReward(Number(ctx.match[1]));
    await safeAnswerCallback(ctx, { text: updated ? 'Статус бонусу оновлено.' : 'Бонус не знайдено.' });
    await views.renderAdminRewards(ctx, Number(ctx.match[2] ?? 0), true);
  });

  bot.callbackQuery(/^gadm:del_rw:(\d+)(?::(\d+))?$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    const id = Number(ctx.match[1]);
    const page = Number(ctx.match[2] ?? 0);
    const reward = await repository.getRewardById(id);
    if (!reward) return safeAnswerCallback(ctx, { text: 'Бонус не знайдено.' });
    await safeAnswerCallback(ctx);
    const kb = new InlineKeyboard()
      .text('🗑 Так, видалити', `gadm:del_rw_ok:${id}:${page}`)
      .text('← Назад', `gadm:rewards:${page}`);
    await safeEditOrReply(
      ctx,
      `Видалити бонус <b>${escapeHtml(reward.title)}</b> та його записи видачі?`,
      { parse_mode: 'HTML', reply_markup: kb },
      { edit: true },
    );
  });

  bot.callbackQuery(/^gadm:del_rw_ok:(\d+)(?::(\d+))?$/, async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    const deleted = await repository.deleteReward(Number(ctx.match[1]));
    await safeAnswerCallback(ctx, { text: deleted ? 'Бонус видалено.' : 'Бонус не знайдено.' });
    await views.renderAdminRewards(ctx, Number(ctx.match[2] ?? 0), true);
  });

  bot.callbackQuery('gadm:add_rw', async (ctx) => {
    if (!isAdmin(ctx) || !ctx.from) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    await repository.setAdminStep(ctx.from.id, 'add_reward');
    await safeAnswerCallback(ctx);
    await safeEditOrReply(
      ctx,
      '➕ Надішліть бонус (URL необов’язковий, або /cancel):\n<code>Назва | мін_реф | Опис | https://...</code>',
      { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('❌ Скасувати', 'gadm:overview') },
      { edit: true },
    );
  });

  bot.callbackQuery('gadm:bc', async (ctx) => {
    if (!isAdmin(ctx)) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    await safeAnswerCallback(ctx);
    await views.renderBroadcastPicker(ctx);
  });

  bot.callbackQuery(/^gadm:bc_seg:([01])$/, async (ctx) => {
    if (!isAdmin(ctx) || !ctx.from) return safeAnswerCallback(ctx, { text: 'Немає доступу.' });
    const seg = ctx.match[1];
    await repository.setAdminStep(ctx.from.id, `broadcast:${seg}`);
    await safeAnswerCallback(ctx);
    await safeEditOrReply(
      ctx,
      `📣 Надішліть текст розсилки для <b>${seg === '1' ? 'верифікованих' : 'неверифікованих'}</b> користувачів (до ${BROADCAST_BATCH_LIMIT}, або /cancel):`,
      { parse_mode: 'HTML', reply_markup: new InlineKeyboard().text('❌ Скасувати', 'gadm:overview') },
      { edit: true },
    );
  });

  return { isAdmin, handleAdminTextStep };
}
