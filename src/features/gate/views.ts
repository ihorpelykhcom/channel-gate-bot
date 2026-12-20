import { InlineKeyboard, Keyboard } from 'grammy';
import type { Context } from 'grammy';
import type { AppConfig } from '../../config/env.ts';
import { escapeHtml, isSafeTelegramUrl, safeEditOrReply } from '../../shared/utils.ts';
import type { GateRepository, GateService } from './types.ts';

export const MENU = Object.freeze({
  CHECK: '✅ Перевірити підписку',
  REWARDS: '🎁 Мої бонуси',
  REFERRAL: '👥 Запросити друзів',
  TOP: '🏆 Топ рефералів',
});

export function mainKeyboard(): Keyboard {
  return new Keyboard()
    .text(MENU.CHECK)
    .text(MENU.REWARDS)
    .row()
    .text(MENU.REFERRAL)
    .text(MENU.TOP)
    .resized();
}

export function formatReferralProgress(referrals: number, target: number, width = 5): string {
  const safeTarget = Math.max(1, Math.floor(target));
  const safeRefs = Math.max(0, Math.floor(referrals));
  const filled = Math.min(width, Math.round((safeRefs / safeTarget) * width));
  const bar = `${'█'.repeat(filled)}${'░'.repeat(width - filled)}`;
  return `[${bar}] ${safeRefs}/${safeTarget}`;
}

export interface GateViewsDeps {
  repository: GateRepository;
  gateService: GateService;
  config: AppConfig;
}

export function createGateViews({ repository, gateService, config }: GateViewsDeps) {
  async function showGateStatus(ctx: Context, { edit = false }: { edit?: boolean } = {}): Promise<void> {
    if (!ctx.from) return;
    const { allSubscribed, noChannelsConfigured, channels } = await gateService.checkUserSubscriptions(ctx.from.id);

    if (noChannelsConfigured) {
      await safeEditOrReply(
        ctx,
        'ℹ️ <b>Канали для перевірки ще не налаштовані.</b>\nСпробуйте пізніше або зверніться до адміністратора.',
        {
          parse_mode: 'HTML',
          reply_markup: new InlineKeyboard().text('🔄 Перевірити ще раз', 'gate:check'),
        },
        { edit },
      );
      return;
    }

    if (allSubscribed) {
      const [rewards, referrals, claimedIds] = await Promise.all([
        repository.listActiveRewards(),
        repository.countReferrals(ctx.from.id),
        repository.listClaimedRewardIds(ctx.from.id),
      ]);
      const nextLocked = rewards.find((r) => r.min_referrals > referrals);
      const keyboard = new InlineKeyboard();
      const lines = [
        '🎉 <b>Підписку на всі канали підтверджено!</b>',
        `Ваші запрошені друзі: <b>${referrals}</b>`,
      ];
      if (nextLocked) {
        lines.push(`Прогрес до «${escapeHtml(nextLocked.title)}»: <code>${formatReferralProgress(referrals, nextLocked.min_referrals)}</code>`);
      }
      lines.push('', '<b>Доступні бонуси:</b>');

      if (!rewards.length) {
        lines.push('Поки немає активних бонусів.');
      }
      for (const reward of rewards) {
        const unlocked = referrals >= reward.min_referrals;
        const claimed = claimedIds.has(reward.id);
        const icon = claimed ? '✅' : unlocked ? '🔓' : '🔒';
        const req = reward.min_referrals ? ` (потрібно ${reward.min_referrals} друзів)` : '';
        const badge = claimed ? ' · <i>Отримано</i>' : '';
        lines.push(`${icon} <b>${escapeHtml(reward.title)}</b>${req}${badge}`);
        if (unlocked) {
          const btnLabel = claimed ? `✅ Відкрити: ${reward.title.slice(0, 28)}` : `🎁 Отримати: ${reward.title.slice(0, 28)}`;
          keyboard.text(btnLabel, `gate:claim:${reward.id}`).row();
        }
      }
      keyboard.text('👥 Реферальне посилання', 'gate:ref').text('🏆 Топ', 'gate:top');
      await safeEditOrReply(ctx, lines.join('\n'), { parse_mode: 'HTML', reply_markup: keyboard }, { edit });
      return;
    }

    const lines = [
      `🔐 <b>Для доступу до бонусів ${escapeHtml(config.brandName)} підпишіться на всі канали:</b>`,
      '',
    ];
    const keyboard = new InlineKeyboard();

    for (const ch of channels) {
      const icon = ch.subscribed ? '✅' : ch.checkError ? '⚠️' : '❌';
      const hasValidUrl = isSafeTelegramUrl(ch.invite_url);
      let hint = '';
      if (ch.checkError) {
        hint = ' <i>(не вдалося перевірити — перевірте права бота)</i>';
      } else if (!ch.subscribed && !hasValidUrl) {
        hint = ' <i>(посилання ще не додано — зверніться до адміна)</i>';
      }
      lines.push(`${icon} <b>${escapeHtml(ch.title)}</b>${hint}`);
      if (!ch.subscribed && hasValidUrl) {
        keyboard.url(`📢 Підписатися: ${ch.title.slice(0, 28)}`, ch.invite_url).row();
      }
    }

    lines.push('', 'Після підписки натисніть кнопку нижче 👇');
    keyboard.text('🔄 Перевірити підписку', 'gate:check');

    await safeEditOrReply(ctx, lines.join('\n'), { parse_mode: 'HTML', reply_markup: keyboard }, { edit });
  }

  async function showReferral(ctx: Context, { edit = false }: { edit?: boolean } = {}): Promise<void> {
    if (!ctx.from) return;
    const count = await repository.countReferrals(ctx.from.id);
    const botUsername = ctx.me?.username || '';
    const refLink = botUsername ? `https://t.me/${botUsername}?start=ref_${ctx.from.id}` : 'Недоступно';
    const text = [
      '👥 <b>Реферальна програма</b>',
      '',
      `Запрошено підтверджених друзів: <b>${count}</b>`,
      '',
      'Поділіться своїм посиланням — коли друг підпишеться на всі канали, він зарахується вам і відкриє VIP-бонуси:',
      `<code>${escapeHtml(refLink)}</code>`,
    ].join('\n');
    await safeEditOrReply(
      ctx,
      text,
      {
        parse_mode: 'HTML',
        reply_markup: new InlineKeyboard().text('🎁 Бонуси', 'gate:check').text('🏆 Топ', 'gate:top'),
      },
      { edit },
    );
  }

  async function showLeaderboard(ctx: Context, { edit = false }: { edit?: boolean } = {}): Promise<void> {
    const entries = await repository.listLeaderboard(10);
    const lines = ['🏆 <b>Топ-10 рефералів</b>', ''];
    if (!entries.length) {
      lines.push('Поки немає підтверджених рефералів. Станьте першим! 🚀');
    } else {
      entries.forEach((entry, index) => {
        const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `${index + 1}.`;
        lines.push(`${medal} ${escapeHtml(entry.display_name)} — <b>${entry.refs}</b>`);
      });
    }
    await safeEditOrReply(
      ctx,
      lines.join('\n'),
      {
        parse_mode: 'HTML',
        reply_markup: new InlineKeyboard().text('👥 Моє посилання', 'gate:ref').text('🎁 Бонуси', 'gate:check'),
      },
      { edit },
    );
  }

  return {
    showGateStatus,
    showReferral,
    showLeaderboard,
  };
}
