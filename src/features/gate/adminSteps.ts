import type { Bot, Context } from 'grammy';
import { escapeHtml, isSafeTelegramUrl } from '../../shared/utils.ts';
import { adminKeyboard } from './adminViews.ts';
import type { GateRepository } from './types.ts';

export const BROADCAST_BATCH_LIMIT = 50;

export interface AdminStepDeps {
  bot: Bot;
  repository: GateRepository;
  isAdmin: (ctx: Context) => boolean;
}

export function createAdminStepHandler({ bot, repository, isAdmin }: AdminStepDeps) {
  return async function handleAdminTextStep(ctx: Context, text: string): Promise<boolean> {
    if (!isAdmin(ctx) || !ctx.from) return false;
    const step = await repository.getAdminStep(ctx.from.id);
    if (!step) return false;

    if (step === 'add_channel') {
      const [chatId, title, inviteUrl = ''] = text.split('|').map((s) => s.trim());
      if (!/^-?\d+$/.test(chatId || '') || !title || (inviteUrl && !isSafeTelegramUrl(inviteUrl))) {
        await ctx.reply(
          'Невірний формат або URL (дозволено лише https:// або tg://).\n<code>-1001234567890 | Мій канал | https://t.me/+abc</code>',
          { parse_mode: 'HTML' },
        );
        return true;
      }
      await repository.addChannel({ chatId, title, inviteUrl });
      await repository.setAdminStep(ctx.from.id, null);
      await ctx.reply(`✅ Канал <b>${escapeHtml(title)}</b> додано!`, { parse_mode: 'HTML', reply_markup: adminKeyboard() });
      return true;
    }

    if (step.startsWith('edit_channel:')) {
      const id = Number(step.slice('edit_channel:'.length));
      const [title, inviteUrl = ''] = text.split('|').map((s) => s.trim());
      if (!title || (inviteUrl && !isSafeTelegramUrl(inviteUrl))) {
        await ctx.reply(
          'Невірний формат або URL (дозволено лише https:// або tg://).\n<code>Нова назва | https://t.me/...</code>',
          { parse_mode: 'HTML' },
        );
        return true;
      }
      const updated = await repository.updateChannelMeta(id, title, inviteUrl);
      await repository.setAdminStep(ctx.from.id, null);
      await ctx.reply(updated ? `✅ Канал <b>${escapeHtml(title)}</b> оновлено!` : 'Канал не знайдено.', {
        parse_mode: 'HTML',
        reply_markup: adminKeyboard(),
      });
      return true;
    }

    if (step === 'add_reward') {
      const [title, minRaw = '0', description = '', rewardUrl = ''] = text.split('|').map((s) => s.trim());
      const minReferrals = Number(minRaw);
      if (
        !title ||
        !description ||
        !Number.isInteger(minReferrals) ||
        minReferrals < 0 ||
        (rewardUrl && !isSafeTelegramUrl(rewardUrl))
      ) {
        await ctx.reply(
          'Невірний формат або URL (дозволено лише https:// або tg://).\n<code>Назва | 0 | Опис | https://...</code>',
          { parse_mode: 'HTML' },
        );
        return true;
      }
      await repository.addReward({ title, description, rewardUrl, minReferrals, rewardType: rewardUrl ? 'link' : 'text' });
      await repository.setAdminStep(ctx.from.id, null);
      await ctx.reply(`✅ Бонус <b>${escapeHtml(title)}</b> додано!`, { parse_mode: 'HTML', reply_markup: adminKeyboard() });
      return true;
    }

    if (step.startsWith('broadcast:')) {
      const verified = step === 'broadcast:1';
      await repository.setAdminStep(ctx.from.id, null);
      const userIds = await repository.listBroadcastUserIds(verified, BROADCAST_BATCH_LIMIT);
      let sent = 0;
      let failed = 0;
      for (const userId of userIds) {
        try {
          await bot.api.sendMessage(userId, text);
          sent += 1;
        } catch {
          failed += 1;
        }
      }
      await ctx.reply(
        `📣 Розсилку завершено.\nНадіслано: <b>${sent}</b>\nПомилок: <b>${failed}</b>\nУсього в батчі: <b>${userIds.length}</b>`,
        { parse_mode: 'HTML', reply_markup: adminKeyboard() },
      );
      return true;
    }

    return false;
  };
}
