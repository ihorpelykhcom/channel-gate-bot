import { isSafeTelegramUrl } from '../../shared/utils.ts';
import type {
  ChannelCheckResult,
  ChannelSummary,
  ChatMemberLike,
  GateRepository,
  GateService,
  GateTelegramApi,
  SubscriptionCheckResult,
} from './types.ts';

const SUBSCRIBED_STATUSES = new Set(['member', 'administrator', 'creator']);
const CHAT_META_CACHE_TTL_MS = 5 * 60 * 1000;

interface CachedChatMeta {
  title: string;
  inviteUrl: string;
  expiresAt: number;
}

const chatMetaCache = new Map<string, CachedChatMeta>();

export function clearChatMetaCache(): void {
  chatMetaCache.clear();
}

export function isMemberSubscribed(chatMember: ChatMemberLike | null | undefined): boolean {
  if (!chatMember) return false;
  if (SUBSCRIBED_STATUSES.has(chatMember.status)) return true;
  return chatMember.status === 'restricted' && Boolean(chatMember.is_member);
}

export interface GateServiceDeps {
  repository: Pick<GateRepository, 'listActiveChannels' | 'setVerified'> &
    Partial<Pick<GateRepository, 'updateChannelMeta'>>;
  api: Pick<GateTelegramApi, 'getChatMember'> & Partial<Pick<GateTelegramApi, 'getChat'>>;
}

function getErrorText(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const err = error as { description?: unknown; message?: unknown };
    if (err.description) return String(err.description);
    if (err.message) return String(err.message);
  }
  return String(error);
}

export function createGateService({ repository, api }: GateServiceDeps): GateService {
  async function resolveChannelDetails(channel: ChannelSummary): Promise<ChannelSummary> {
    if (isSafeTelegramUrl(channel.invite_url) || !api.getChat) return channel;

    const now = Date.now();
    const cached = chatMetaCache.get(channel.chat_id);
    if (cached && cached.expiresAt > now) {
      return {
        ...channel,
        title: cached.title || channel.title,
        invite_url: cached.inviteUrl || channel.invite_url,
      };
    }

    try {
      const chat = await api.getChat(channel.chat_id);
      const title = chat.title || channel.title;
      const rawUrl = chat.username ? `https://t.me/${chat.username}` : chat.invite_link || '';
      const inviteUrl = isSafeTelegramUrl(rawUrl) ? rawUrl : '';
      chatMetaCache.set(channel.chat_id, {
        title,
        inviteUrl,
        expiresAt: now + CHAT_META_CACHE_TTL_MS,
      });
      if ((inviteUrl || (chat.title && chat.title !== channel.title)) && repository.updateChannelMeta) {
        await repository.updateChannelMeta(channel.id, title, inviteUrl);
      }
      return { ...channel, title, invite_url: inviteUrl };
    } catch {
      return channel;
    }
  }

  return {
    async checkUserSubscriptions(telegramId: number | string): Promise<SubscriptionCheckResult> {
      const rawChannels = await repository.listActiveChannels();
      if (!rawChannels.length) {
        return { allSubscribed: false, noChannelsConfigured: true, channels: [] };
      }

      const channels = await Promise.all(rawChannels.map(resolveChannelDetails));
      const statuses: ChannelCheckResult[] = await Promise.all(
        channels.map(async (channel) => {
          try {
            const member = await api.getChatMember(channel.chat_id, Number(telegramId));
            return { ...channel, subscribed: isMemberSubscribed(member), checkError: false };
          } catch (error: unknown) {
            const msg = getErrorText(error).toLowerCase();
            if (
              msg.includes('user not found') ||
              msg.includes('user_not_participant') ||
              msg.includes('participant_id_invalid')
            ) {
              return { ...channel, subscribed: false, checkError: false };
            }
            console.error(JSON.stringify({ event: 'channel_check_failed', chatId: channel.chat_id, error: String(error) }));
            return { ...channel, subscribed: false, checkError: true };
          }
        }),
      );

      const allSubscribed = statuses.every((item) => item.subscribed);
      await repository.setVerified(telegramId, allSubscribed);
      return { allSubscribed, channels: statuses };
    },
  };
}
