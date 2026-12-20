import type {
  AddChannelInput,
  AddRewardInput,
  ChannelRow,
  ChannelSummary,
  GateAnalytics,
  RewardRow,
  RewardSummary,
} from './types.ts';

interface IdRow {
  telegram_id: string;
}

interface CountRow {
  count: number;
}

interface RawLeaderboardRow {
  first_name: string | null;
  username: string | null;
  refs: number;
}

export function createGateAdminRepository(db: D1Database) {
  return {
    async listActiveChannels(): Promise<ChannelSummary[]> {
      const { results } = await db
        .prepare('SELECT id, chat_id, title, invite_url FROM gate_channels WHERE active = 1 ORDER BY sort_order, id')
        .all<ChannelSummary>();
      return results;
    },

    async listAllChannels(): Promise<ChannelRow[]> {
      const { results } = await db
        .prepare('SELECT id, chat_id, title, invite_url, active FROM gate_channels ORDER BY active DESC, sort_order, id')
        .all<ChannelRow>();
      return results;
    },

    async getChannelById(id: number): Promise<ChannelRow | null> {
      const row = await db
        .prepare('SELECT id, chat_id, title, invite_url, active FROM gate_channels WHERE id = ?')
        .bind(id)
        .first<ChannelRow>();
      return row ?? null;
    },

    async updateChannelMeta(id: number, title: string, inviteUrl: string): Promise<boolean> {
      const result = await db
        .prepare('UPDATE gate_channels SET title = COALESCE(?, title), invite_url = COALESCE(?, invite_url) WHERE id = ?')
        .bind(title || null, inviteUrl || null, id)
        .run();
      return (result.meta?.changes ?? 0) > 0;
    },

    async toggleChannel(id: number): Promise<boolean> {
      const result = await db
        .prepare('UPDATE gate_channels SET active = CASE WHEN active = 1 THEN 0 ELSE 1 END WHERE id = ?')
        .bind(id)
        .run();
      return (result.meta?.changes ?? 0) > 0;
    },

    async addChannel({ chatId, title, inviteUrl = '' }: AddChannelInput): Promise<void> {
      await db
        .prepare(`INSERT INTO gate_channels(chat_id, title, invite_url, active)
          VALUES (?, ?, ?, 1)
          ON CONFLICT(chat_id) DO UPDATE SET title = excluded.title, invite_url = excluded.invite_url, active = 1`)
        .bind(String(chatId), title, inviteUrl)
        .run();
    },

    async deleteChannel(id: number): Promise<boolean> {
      const result = await db.prepare('DELETE FROM gate_channels WHERE id = ?').bind(id).run();
      return (result.meta?.changes ?? 0) > 0;
    },

    async listActiveRewards(): Promise<RewardSummary[]> {
      const { results } = await db
        .prepare(
          'SELECT id, title, description, reward_url, min_referrals, reward_type FROM gate_rewards WHERE active = 1 ORDER BY min_referrals, id',
        )
        .all<RewardSummary>();
      return results;
    },

    async listAllRewards(): Promise<RewardRow[]> {
      const { results } = await db
        .prepare(
          'SELECT id, title, description, reward_url, min_referrals, reward_type, active FROM gate_rewards ORDER BY active DESC, min_referrals, id',
        )
        .all<RewardRow>();
      return results;
    },

    async getRewardById(id: number): Promise<RewardRow | null> {
      const row = await db
        .prepare(
          'SELECT id, title, description, reward_url, min_referrals, reward_type, active FROM gate_rewards WHERE id = ?',
        )
        .bind(id)
        .first<RewardRow>();
      return row ?? null;
    },

    async addReward({ title, description, rewardUrl = '', minReferrals = 0, rewardType = 'link' }: AddRewardInput): Promise<void> {
      await db
        .prepare(
          `INSERT INTO gate_rewards(title, description, reward_url, min_referrals, reward_type, active)
           VALUES (?, ?, ?, ?, ?, 1)`,
        )
        .bind(title, description, rewardUrl, Math.max(0, Math.floor(minReferrals)), rewardType)
        .run();
    },

    async toggleReward(id: number): Promise<boolean> {
      const result = await db
        .prepare('UPDATE gate_rewards SET active = CASE WHEN active = 1 THEN 0 ELSE 1 END WHERE id = ?')
        .bind(id)
        .run();
      return (result.meta?.changes ?? 0) > 0;
    },

    async deleteReward(id: number): Promise<boolean> {
      const [, deleteResult] = await db.batch([
        db.prepare('DELETE FROM gate_claims WHERE reward_id = ?').bind(id),
        db.prepare('DELETE FROM gate_rewards WHERE id = ?').bind(id),
      ]);
      return (deleteResult.meta?.changes ?? 0) > 0;
    },

    async listBroadcastUserIds(verified: boolean, limit = 50): Promise<string[]> {
      const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 100);
      const { results } = await db
        .prepare('SELECT telegram_id FROM gate_users WHERE is_verified = ? ORDER BY updated_at DESC LIMIT ?')
        .bind(verified ? 1 : 0, safeLimit)
        .all<IdRow>();
      return results.map((row) => row.telegram_id);
    },

    async getAnalytics(): Promise<GateAnalytics> {
      const [usersRes, verifiedRes, claimedUsersRes, claimsRes, activeChRes, totalChRes, activeRwRes, totalRwRes, topRefRes] =
        await db.batch([
          db.prepare('SELECT COUNT(*) AS count FROM gate_users'),
          db.prepare('SELECT COUNT(*) AS count FROM gate_users WHERE is_verified = 1'),
          db.prepare('SELECT COUNT(DISTINCT telegram_id) AS count FROM gate_claims'),
          db.prepare('SELECT COUNT(*) AS count FROM gate_claims'),
          db.prepare('SELECT COUNT(*) AS count FROM gate_channels WHERE active = 1'),
          db.prepare('SELECT COUNT(*) AS count FROM gate_channels'),
          db.prepare('SELECT COUNT(*) AS count FROM gate_rewards WHERE active = 1'),
          db.prepare('SELECT COUNT(*) AS count FROM gate_rewards'),
          db.prepare(`SELECT u.first_name, u.username, COUNT(r.telegram_id) AS refs
            FROM gate_users u
            JOIN gate_users r ON r.referred_by = u.telegram_id AND r.is_verified = 1
            GROUP BY u.telegram_id ORDER BY refs DESC LIMIT 5`),
        ]);
      const totalUsers = (usersRes.results[0] as CountRow | undefined)?.count ?? 0;
      const verifiedUsers = (verifiedRes.results[0] as CountRow | undefined)?.count ?? 0;
      const claimedUsers = (claimedUsersRes.results[0] as CountRow | undefined)?.count ?? 0;
      const totalClaims = (claimsRes.results[0] as CountRow | undefined)?.count ?? 0;
      const activeChannels = (activeChRes.results[0] as CountRow | undefined)?.count ?? 0;
      const totalChannels = (totalChRes.results[0] as CountRow | undefined)?.count ?? 0;
      const activeRewards = (activeRwRes.results[0] as CountRow | undefined)?.count ?? 0;
      const totalRewards = (totalRwRes.results[0] as CountRow | undefined)?.count ?? 0;
      const topReferrers = (topRefRes.results as RawLeaderboardRow[]).map((row) => ({
        display_name: row.username ? `@${row.username}` : row.first_name?.trim() || 'Учасник',
        refs: row.refs,
      }));
      return {
        totalUsers,
        verifiedUsers,
        claimedUsers,
        conversionRate: totalUsers ? Math.round((verifiedUsers / totalUsers) * 100) : 0,
        claimRate: verifiedUsers ? Math.round((claimedUsers / verifiedUsers) * 100) : 0,
        totalClaims,
        activeChannels,
        totalChannels,
        activeRewards,
        totalRewards,
        topReferrers,
      };
    },
  };
}
