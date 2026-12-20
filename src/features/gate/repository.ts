import { createGateAdminRepository } from './adminRepository.ts';
import type { GateRepository, LeaderboardEntry, TelegramUserInput } from './types.ts';

interface CountRow {
  count: number;
}

interface StepRow {
  step: string | null;
  updated_at: number;
}

interface ReferrerRow {
  referred_by: string | null;
}

interface LastCheckedRow {
  last_checked_at: number | null;
}

interface RewardIdRow {
  reward_id: number;
}

interface RawLeaderboardRow {
  first_name: string | null;
  username: string | null;
  refs: number;
}

const ADMIN_SESSION_TTL_SECONDS = 30 * 60;

export function createGateRepository(db: D1Database): GateRepository {
  const adminRepo = createGateAdminRepository(db);

  async function resolveValidReferrer(userId: string, referredBy: string | null): Promise<string | null> {
    if (!referredBy) return null;
    const candidate = String(referredBy).trim();
    if (!/^\d+$/.test(candidate) || candidate === userId) return null;
    const row = await db
      .prepare('SELECT referred_by FROM gate_users WHERE telegram_id = ?')
      .bind(candidate)
      .first<ReferrerRow>();
    if (!row) return null;
    if (row.referred_by === userId) return null;
    return candidate;
  }

  return {
    ...adminRepo,

    async upsertUser(user: TelegramUserInput, referredBy: string | null = null): Promise<void> {
      const userId = String(user.id);
      const ref = await resolveValidReferrer(userId, referredBy);
      await db
        .prepare(`INSERT INTO gate_users(telegram_id, username, first_name, referred_by, updated_at)
          VALUES (?, ?, ?, ?, unixepoch())
          ON CONFLICT(telegram_id) DO UPDATE SET
            username = excluded.username,
            first_name = excluded.first_name,
            referred_by = COALESCE(gate_users.referred_by, excluded.referred_by),
            updated_at = unixepoch()`)
        .bind(userId, user.username ?? null, user.first_name ?? null, ref)
        .run();
    },

    async setVerified(telegramId: number | string, verified: boolean): Promise<void> {
      await db
        .prepare(`UPDATE gate_users
          SET is_verified = ?,
              verified_at = CASE WHEN ? = 1 THEN COALESCE(verified_at, unixepoch()) ELSE verified_at END,
              updated_at = unixepoch()
          WHERE telegram_id = ?`)
        .bind(verified ? 1 : 0, verified ? 1 : 0, String(telegramId))
        .run();
    },

    async getCheckCooldownRemaining(telegramId: number | string, cooldownSeconds: number): Promise<number> {
      const row = await db
        .prepare('SELECT last_checked_at FROM gate_users WHERE telegram_id = ?')
        .bind(String(telegramId))
        .first<LastCheckedRow>();
      if (!row?.last_checked_at) return 0;
      const now = Math.floor(Date.now() / 1000);
      return Math.max(0, cooldownSeconds - (now - row.last_checked_at));
    },

    async touchLastChecked(telegramId: number | string): Promise<void> {
      await db
        .prepare('UPDATE gate_users SET last_checked_at = unixepoch() WHERE telegram_id = ?')
        .bind(String(telegramId))
        .run();
    },

    async countReferrals(telegramId: number | string): Promise<number> {
      const row = await db
        .prepare('SELECT COUNT(*) AS count FROM gate_users WHERE referred_by = ? AND is_verified = 1')
        .bind(String(telegramId))
        .first<CountRow>();
      return row?.count ?? 0;
    },

    async listLeaderboard(limit = 10): Promise<LeaderboardEntry[]> {
      const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 25);
      const { results } = await db
        .prepare(`SELECT u.first_name, u.username, COUNT(r.telegram_id) AS refs
          FROM gate_users u
          JOIN gate_users r ON r.referred_by = u.telegram_id AND r.is_verified = 1
          GROUP BY u.telegram_id
          ORDER BY refs DESC, u.verified_at ASC
          LIMIT ?`)
        .bind(safeLimit)
        .all<RawLeaderboardRow>();
      return results.map((row) => ({
        display_name: row.username ? `@${row.username}` : row.first_name?.trim() || 'Учасник',
        refs: row.refs,
      }));
    },

    async listClaimedRewardIds(telegramId: number | string): Promise<Set<number>> {
      const { results } = await db
        .prepare('SELECT reward_id FROM gate_claims WHERE telegram_id = ?')
        .bind(String(telegramId))
        .all<RewardIdRow>();
      return new Set(results.map((r) => r.reward_id));
    },

    async recordClaim(telegramId: number | string, rewardId: number): Promise<void> {
      await db
        .prepare('INSERT OR IGNORE INTO gate_claims(telegram_id, reward_id) VALUES (?, ?)')
        .bind(String(telegramId), rewardId)
        .run();
    },

    async getAdminStep(adminId: number | string): Promise<string | null> {
      const row = await db
        .prepare('SELECT step, updated_at FROM gate_admin_sessions WHERE admin_telegram_id = ?')
        .bind(String(adminId))
        .first<StepRow>();
      if (!row?.step) return null;
      const now = Math.floor(Date.now() / 1000);
      if (now - row.updated_at > ADMIN_SESSION_TTL_SECONDS) {
        await db.prepare('DELETE FROM gate_admin_sessions WHERE admin_telegram_id = ?').bind(String(adminId)).run();
        return null;
      }
      return row.step;
    },

    async setAdminStep(adminId: number | string, step: string | null): Promise<void> {
      if (!step) {
        await db.prepare('DELETE FROM gate_admin_sessions WHERE admin_telegram_id = ?').bind(String(adminId)).run();
        return;
      }
      await db
        .prepare(`INSERT INTO gate_admin_sessions(admin_telegram_id, step, updated_at) VALUES (?, ?, unixepoch())
          ON CONFLICT(admin_telegram_id) DO UPDATE SET step = excluded.step, updated_at = unixepoch()`)
        .bind(String(adminId), step)
        .run();
    },

    async tryRecordUpdate(updateId: number): Promise<boolean> {
      const result = await db
        .prepare('INSERT OR IGNORE INTO gate_processed_updates(update_id, processed_at) VALUES (?, unixepoch())')
        .bind(updateId)
        .run();
      return (result.meta?.changes ?? 0) > 0;
    },
  };
}
