import test from 'node:test';
import assert from 'node:assert/strict';
import { clearChatMetaCache, createGateService, isMemberSubscribed } from '../src/features/gate/service.ts';
import { formatReferralProgress } from '../src/features/gate/views.ts';
import { formatTimestamp, isSafeTelegramUrl, paginate, truncateTelegramText } from '../src/shared/utils.ts';

test('isMemberSubscribed handles all Telegram chat member statuses', () => {
  assert.equal(isMemberSubscribed({ status: 'member' }), true);
  assert.equal(isMemberSubscribed({ status: 'administrator' }), true);
  assert.equal(isMemberSubscribed({ status: 'creator' }), true);
  assert.equal(isMemberSubscribed({ status: 'restricted', is_member: true }), true);
  assert.equal(isMemberSubscribed({ status: 'restricted', is_member: false }), false);
  assert.equal(isMemberSubscribed({ status: 'left' }), false);
  assert.equal(isMemberSubscribed({ status: 'kicked' }), false);
});

test('checkUserSubscriptions requires membership in all active channels', async () => {
  let verifiedState: boolean | null = null;
  const repository = {
    listActiveChannels: async () => [
      { id: 1, chat_id: '-1001', title: 'Ch1', invite_url: 'https://t.me/ch1' },
      { id: 2, chat_id: '-1002', title: 'Ch2', invite_url: 'https://t.me/ch2' },
    ],
    setVerified: async (_id: number | string, v: boolean) => {
      verifiedState = v;
    },
  };
  const api = {
    getChatMember: async (chatId: string | number) => ({ status: chatId === '-1001' ? 'member' : 'left' }),
  };

  const service = createGateService({ repository, api });
  const result = await service.checkUserSubscriptions('123');
  assert.equal(result.allSubscribed, false);
  assert.equal(verifiedState, false);
  assert.equal(result.channels[0].subscribed, true);
  assert.equal(result.channels[1].subscribed, false);
});

test('checkUserSubscriptions does not auto-verify when zero active channels', async () => {
  let verifiedCalled = false;
  const repository = {
    listActiveChannels: async () => [],
    setVerified: async () => {
      verifiedCalled = true;
    },
  };
  const api = {
    getChatMember: async () => ({ status: 'member' }),
  };

  const service = createGateService({ repository, api });
  const result = await service.checkUserSubscriptions('123');
  assert.equal(result.allSubscribed, false);
  assert.equal(result.noChannelsConfigured, true);
  assert.equal(result.channels.length, 0);
  assert.equal(verifiedCalled, false);
});

test('checkUserSubscriptions caches getChat metadata briefly', async () => {
  clearChatMetaCache();
  let getChatCalls = 0;
  const repository = {
    listActiveChannels: async () => [{ id: 1, chat_id: '-1009', title: 'Old', invite_url: '' }],
    setVerified: async () => {},
  };
  const api = {
    getChat: async () => {
      getChatCalls += 1;
      return { title: 'Cached Title', username: 'cached_channel' };
    },
    getChatMember: async () => ({ status: 'left' }),
  };

  const service = createGateService({ repository, api });
  const first = await service.checkUserSubscriptions('123');
  const second = await service.checkUserSubscriptions('456');
  assert.equal(getChatCalls, 1);
  assert.equal(first.channels[0].invite_url, 'https://t.me/cached_channel');
  assert.equal(second.channels[0].title, 'Cached Title');
});

test('isSafeTelegramUrl allows only valid https:// and tg:// URLs', () => {
  assert.equal(isSafeTelegramUrl('https://t.me/my_channel'), true);
  assert.equal(isSafeTelegramUrl('https://t.me/+AbCdEf123'), true);
  assert.equal(isSafeTelegramUrl('tg://resolve?domain=my_channel'), true);
  assert.equal(isSafeTelegramUrl('http://t.me/my_channel'), false);
  assert.equal(isSafeTelegramUrl('javascript:alert(1)'), false);
  assert.equal(isSafeTelegramUrl('data:text/html,<script>'), false);
  assert.equal(isSafeTelegramUrl('https://t.me/bad url'), false);
  assert.equal(isSafeTelegramUrl('not-a-url'), false);
  assert.equal(isSafeTelegramUrl(''), false);
  assert.equal(isSafeTelegramUrl(null), false);
});

test('formatReferralProgress renders bounded bar and ratio', () => {
  assert.equal(formatReferralProgress(0, 3, 5), '[░░░░░] 0/3');
  assert.equal(formatReferralProgress(2, 3, 5), '[███░░] 2/3');
  assert.equal(formatReferralProgress(5, 3, 5), '[█████] 5/3');
  assert.equal(formatReferralProgress(-2, 0, 5), '[░░░░░] 0/1');
});

test('paginate clamps page bounds and slices items cleanly', () => {
  const items = [1, 2, 3, 4, 5, 6, 7];
  const p0 = paginate(items, 0, 3);
  assert.deepEqual(p0.items, [1, 2, 3]);
  assert.equal(p0.totalPages, 3);
  assert.equal(p0.hasPrev, false);
  assert.equal(p0.hasNext, true);

  const p2 = paginate(items, 99, 3);
  assert.deepEqual(p2.items, [7]);
  assert.equal(p2.page, 2);
  assert.equal(p2.hasPrev, true);
  assert.equal(p2.hasNext, false);

  const empty = paginate([], 0, 5);
  assert.deepEqual(empty.items, []);
  assert.equal(empty.totalPages, 1);
});

test('truncateTelegramText enforces max length with ellipsis', () => {
  assert.equal(truncateTelegramText('hello', 10), 'hello');
  const long = 'a'.repeat(5000);
  const truncated = truncateTelegramText(long, 4096);
  assert.equal(truncated.length, 4096);
  assert.equal(truncated.endsWith('…'), true);
});

test('formatTimestamp formats with given timezone and falls back safely', () => {
  const valid = formatTimestamp(1735689600, 'Europe/Kyiv');
  assert.ok(valid.includes('2025'));
  const fallback = formatTimestamp(1735689600, 'Invalid/Timezone_Name');
  assert.ok(fallback.includes('2025'));
});
