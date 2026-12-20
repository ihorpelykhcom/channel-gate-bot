import { InlineKeyboard } from 'grammy';
import type { Context } from 'grammy';
import type { AppConfig } from '../../config/env.ts';
import { escapeHtml, formatTimestamp, paginate, safeEditOrReply } from '../../shared/utils.ts';
import type { GateRepository } from './types.ts';

const PAGE_SIZE = 6;

export function adminKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text('📢 Канали', 'gadm:channels:0')
    .text('🎁 Бонуси', 'gadm:rewards:0')
    .row()
    .text('➕ Канал', 'gadm:add_ch')
    .text('➕ Бонус', 'gadm:add_rw')
    .row()
    .text('📣 Розсилка', 'gadm:bc')
    .text('🔄 Оновити', 'gadm:overview');
}

export interface AdminViewsDeps {
  repository: GateRepository;
  config: AppConfig;
}

export function createAdminViews({ repository, config }: AdminViewsDeps) {
  async function renderAdminOverview(ctx: Context, edit = false): Promise<void> {
    const stats = await repository.getAnalytics();
    const nowFormatted = formatTimestamp(Math.floor(Date.now() / 1000), config.timeZone);
    const topLines = stats.topReferrers.length
      ? stats.topReferrers.map((r, i) => `${i + 1}. ${escapeHtml(r.display_name)} — <b>${r.refs}</b>`)
      : ['Поки немає рефералів.'];

    const text = [
      `🛠 <b>Адмін-панель · ${escapeHtml(config.brandName)}</b>`,
      `<i>Оновлено: ${escapeHtml(nowFormatted)} (${escapeHtml(config.timeZone)})</i>`,
      '',
      '<b>Воронка:</b>',
      `👤 Старт: <b>${stats.totalUsers}</b>`,
      `✅ Верифіковані: <b>${stats.verifiedUsers}</b> (${stats.conversionRate}%)`,
      `🎁 Отримали бонус: <b>${stats.claimedUsers}</b> (${stats.claimRate}% від вериф.)`,
      `📦 Усього видач бонусів: <b>${stats.totalClaims}</b>`,
      '',
      `📢 Канали: <b>${stats.activeChannels}/${stats.totalChannels}</b> активних`,
      `🎁 Бонуси: <b>${stats.activeRewards}/${stats.totalRewards}</b> активних`,
      '',
      '<b>Топ рефералів:</b>',
      ...topLines,
    ].join('\n');

    await safeEditOrReply(ctx, text, { parse_mode: 'HTML', reply_markup: adminKeyboard() }, { edit });
  }

  async function renderAdminChannels(ctx: Context, page = 0, edit = true): Promise<void> {
    const all = await repository.listAllChannels();
    const paged = paginate(all, page, PAGE_SIZE);
    const lines = paged.items.map(
      (c) =>
        `${c.active ? '🟢' : '⚪️'} <b>${escapeHtml(c.title)}</b>\n<code>${escapeHtml(c.chat_id)}</code>${c.invite_url ? ` · ${escapeHtml(c.invite_url)}` : ' · <i>без URL</i>'}`,
    );
    const keyboard = new InlineKeyboard();
    for (const c of paged.items) {
      keyboard
        .text(`${c.active ? '🟢' : '⚪️'} ${c.title.slice(0, 20)}`, `gadm:t_ch:${c.id}:${paged.page}`)
        .text('✏️', `gadm:ed_ch:${c.id}`)
        .text('🗑', `gadm:del_ch:${c.id}:${paged.page}`)
        .row();
    }
    if (paged.totalPages > 1) {
      if (paged.hasPrev) keyboard.text('←', `gadm:channels:${paged.page - 1}`);
      keyboard.text(`${paged.page + 1}/${paged.totalPages}`, 'gadm:noop');
      if (paged.hasNext) keyboard.text('→', `gadm:channels:${paged.page + 1}`);
      keyboard.row();
    }
    keyboard.text('➕ Додати канал', 'gadm:add_ch').text('← Панель', 'gadm:overview');

    await safeEditOrReply(
      ctx,
      `📢 <b>Обов’язкові канали</b> (${all.length})\n\n${lines.join('\n\n') || 'Каналів немає.'}`,
      { parse_mode: 'HTML', reply_markup: keyboard },
      { edit },
    );
  }

  async function renderAdminRewards(ctx: Context, page = 0, edit = true): Promise<void> {
    const all = await repository.listAllRewards();
    const paged = paginate(all, page, PAGE_SIZE);
    const lines = paged.items.map(
      (r) =>
        `${r.active ? '🟢' : '⚪️'} <b>${escapeHtml(r.title)}</b>${r.min_referrals ? ` (від ${r.min_referrals} друзів)` : ''}`,
    );
    const keyboard = new InlineKeyboard();
    for (const r of paged.items) {
      keyboard
        .text(`${r.active ? '🟢' : '⚪️'} ${r.title.slice(0, 24)}`, `gadm:t_rw:${r.id}:${paged.page}`)
        .text('🗑', `gadm:del_rw:${r.id}:${paged.page}`)
        .row();
    }
    if (paged.totalPages > 1) {
      if (paged.hasPrev) keyboard.text('←', `gadm:rewards:${paged.page - 1}`);
      keyboard.text(`${paged.page + 1}/${paged.totalPages}`, 'gadm:noop');
      if (paged.hasNext) keyboard.text('→', `gadm:rewards:${paged.page + 1}`);
      keyboard.row();
    }
    keyboard.text('➕ Додати бонус', 'gadm:add_rw').text('← Панель', 'gadm:overview');

    await safeEditOrReply(
      ctx,
      `🎁 <b>Бонуси</b> (${all.length})\n\n${lines.join('\n') || 'Бонусів немає.'}`,
      { parse_mode: 'HTML', reply_markup: keyboard },
      { edit },
    );
  }

  async function renderBroadcastPicker(ctx: Context): Promise<void> {
    const keyboard = new InlineKeyboard()
      .text('✅ Верифікованим', 'gadm:bc_seg:1')
      .text('⏳ Неверифікованим', 'gadm:bc_seg:0')
      .row()
      .text('← Панель', 'gadm:overview');
    await safeEditOrReply(
      ctx,
      '📣 <b>Сегментована розсилка</b>\n\nОберіть аудиторію (до 50 користувачів за один батч):',
      { parse_mode: 'HTML', reply_markup: keyboard },
      { edit: true },
    );
  }

  return {
    renderAdminOverview,
    renderAdminChannels,
    renderAdminRewards,
    renderBroadcastPicker,
  };
}
