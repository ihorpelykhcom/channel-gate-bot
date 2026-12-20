import type { Context } from 'grammy';

const HTML_ESCAPE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export const TELEGRAM_MAX_MESSAGE_LENGTH = 4096;

export async function constantTimeEqual(expected: unknown, received: unknown): Promise<boolean> {
  const encoder = new TextEncoder();
  const [expectedHash, receivedHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(String(expected ?? ''))),
    crypto.subtle.digest('SHA-256', encoder.encode(String(received ?? ''))),
  ]);
  const left = new Uint8Array(expectedHash);
  const right = new Uint8Array(receivedHash);
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index] ^ right[index];
  }
  return difference === 0;
}

export function escapeHtml(value: unknown): string {
  return String(value).replace(/[&<>"']/g, (character) => HTML_ESCAPE_MAP[character] ?? character);
}

export function isSafeTelegramUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return Boolean(parsed.hostname);
    if (parsed.protocol === 'tg:') return Boolean(parsed.hostname || parsed.pathname || parsed.search);
    return false;
  } catch {
    return false;
  }
}

export function truncateTelegramText(text: string, maxLength = TELEGRAM_MAX_MESSAGE_LENGTH): string {
  if (text.length <= maxLength) return text;
  if (maxLength <= 1) return text.slice(0, maxLength);
  return `${text.slice(0, maxLength - 1).trimEnd()}…`;
}

export interface PageResult<T> {
  items: T[];
  page: number;
  totalPages: number;
  hasPrev: boolean;
  hasNext: boolean;
}

export function paginate<T>(items: readonly T[], requestedPage: number, pageSize: number): PageResult<T> {
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(items.length / safeSize));
  const page = Math.min(Math.max(0, Math.floor(requestedPage || 0)), totalPages - 1);
  const start = page * safeSize;
  return {
    items: items.slice(start, start + safeSize),
    page,
    totalPages,
    hasPrev: page > 0,
    hasNext: page < totalPages - 1,
  };
}

export function formatTimestamp(epochSeconds: number, timeZone: string): string {
  const date = new Date(epochSeconds * 1000);
  try {
    return new Intl.DateTimeFormat('uk-UA', {
      timeZone,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat('uk-UA', {
      timeZone: 'UTC',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }
}

type ReplyOptions = Parameters<Context['reply']>[1];
type EditOptions = Parameters<Context['editMessageText']>[1];
type AnswerCallbackOptions = Parameters<Context['answerCallbackQuery']>[0];

function getErrorText(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const err = error as { description?: unknown; message?: unknown };
    if (err.description) return String(err.description);
    if (err.message) return String(err.message);
  }
  return String(error);
}

export async function safeEditOrReply(
  ctx: Context,
  text: string,
  options: ReplyOptions = {},
  { edit = true }: { edit?: boolean } = {},
): Promise<unknown> {
  const safeText = truncateTelegramText(text);
  if (edit && ctx.callbackQuery?.message) {
    try {
      return await ctx.editMessageText(safeText, options as EditOptions);
    } catch (error: unknown) {
      const msg = getErrorText(error);
      if (msg.includes('message is not modified')) return ctx.callbackQuery.message;
      if (!msg.includes("message can't be edited") && !msg.includes('message to edit not found')) {
        throw error;
      }
    }
  }
  return ctx.reply(safeText, options);
}

export async function safeAnswerCallback(ctx: Context, options?: AnswerCallbackOptions): Promise<void> {
  if (!ctx.callbackQuery) return;
  try {
    await ctx.answerCallbackQuery(options);
  } catch {
    // Ignore expired callback queries.
  }
}
