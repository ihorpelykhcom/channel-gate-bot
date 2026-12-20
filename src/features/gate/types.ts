export interface TelegramUserInput {
  id: number | string;
  username?: string;
  first_name?: string;
}

export interface ChannelSummary {
  id: number;
  chat_id: string;
  title: string;
  invite_url: string;
}

export interface ChannelRow extends ChannelSummary {
  active: number;
}

export interface ChannelCheckResult extends ChannelSummary {
  subscribed: boolean;
  checkError: boolean;
}

export interface SubscriptionCheckResult {
  allSubscribed: boolean;
  noChannelsConfigured?: boolean;
  channels: ChannelCheckResult[];
}

export interface RewardSummary {
  id: number;
  title: string;
  description: string;
  reward_url: string;
  min_referrals: number;
  reward_type?: string;
}

export interface RewardRow extends RewardSummary {
  active: number;
}

export interface LeaderboardEntry {
  display_name: string;
  refs: number;
}

export interface GateAnalytics {
  totalUsers: number;
  verifiedUsers: number;
  claimedUsers: number;
  conversionRate: number;
  claimRate: number;
  totalClaims: number;
  activeChannels: number;
  totalChannels: number;
  activeRewards: number;
  totalRewards: number;
  topReferrers: LeaderboardEntry[];
}

export interface AddChannelInput {
  chatId: string;
  title: string;
  inviteUrl?: string;
}

export interface AddRewardInput {
  title: string;
  description: string;
  rewardUrl?: string;
  minReferrals?: number;
  rewardType?: 'link' | 'text';
}

export interface GateRepository {
  upsertUser(user: TelegramUserInput, referredBy?: string | null): Promise<void>;
  setVerified(telegramId: number | string, verified: boolean): Promise<void>;
  getCheckCooldownRemaining(telegramId: number | string, cooldownSeconds: number): Promise<number>;
  touchLastChecked(telegramId: number | string): Promise<void>;
  countReferrals(telegramId: number | string): Promise<number>;
  listLeaderboard(limit?: number): Promise<LeaderboardEntry[]>;
  listClaimedRewardIds(telegramId: number | string): Promise<Set<number>>;
  listActiveChannels(): Promise<ChannelSummary[]>;
  listAllChannels(): Promise<ChannelRow[]>;
  getChannelById(id: number): Promise<ChannelRow | null>;
  updateChannelMeta(id: number, title: string, inviteUrl: string): Promise<boolean>;
  toggleChannel(id: number): Promise<boolean>;
  addChannel(input: AddChannelInput): Promise<void>;
  deleteChannel(id: number): Promise<boolean>;
  listActiveRewards(): Promise<RewardSummary[]>;
  listAllRewards(): Promise<RewardRow[]>;
  getRewardById(id: number): Promise<RewardRow | null>;
  addReward(input: AddRewardInput): Promise<void>;
  toggleReward(id: number): Promise<boolean>;
  deleteReward(id: number): Promise<boolean>;
  recordClaim(telegramId: number | string, rewardId: number): Promise<void>;
  listBroadcastUserIds(verified: boolean, limit?: number): Promise<string[]>;
  getAnalytics(): Promise<GateAnalytics>;
  getAdminStep(adminId: number | string): Promise<string | null>;
  setAdminStep(adminId: number | string, step: string | null): Promise<void>;
  tryRecordUpdate(updateId: number): Promise<boolean>;
}

export interface ChatMemberLike {
  status: string;
  is_member?: boolean;
}

export interface ChatDetailsLike {
  title?: string;
  username?: string;
  invite_link?: string;
}

export interface GateTelegramApi {
  getChat(chatId: string | number): Promise<ChatDetailsLike>;
  getChatMember(chatId: string | number, userId: number): Promise<ChatMemberLike>;
}

export interface GateService {
  checkUserSubscriptions(telegramId: number | string): Promise<SubscriptionCheckResult>;
}
