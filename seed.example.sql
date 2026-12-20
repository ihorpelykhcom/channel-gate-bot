-- Ваші 3 канали для обов'язкової перевірки підписки (додайте реальні invite_url через /admin або SQL).
INSERT INTO gate_channels (id, chat_id, title, invite_url, active, sort_order) VALUES
  (1, '-1000000000000', 'Канал #1 · Основна спільнота', '', 1, 1),
  (2, '-1004468637125', 'Канал #2 · Новини та кейси', '', 1, 2),
  (3, '-1004350430615', 'Канал #3 · Закриті матеріали', '', 1, 3)
ON CONFLICT(chat_id) DO UPDATE SET
  title = excluded.title,
  active = excluded.active,
  sort_order = excluded.sort_order;

INSERT INTO gate_rewards (id, title, description, reward_url, min_referrals, active) VALUES
  (1, '🎁 Стартовий гайд по автоматизації бізнесу', 'Повний чекліст запуску Telegram-ботів та воронок продажів + готові шаблони.', 'https://t.me/your_channel', 0, 1),
  (2, '🔥 Промокод -20% на розробку бота', 'Ваш персональний промокод: LAUNCH20. Назвіть його менеджеру при замовленні.', 'https://t.me/your_channel', 0, 1),
  (3, '👑 VIP-бонус за 3 запрошених друзів', 'Доступ до закритої добірки 50+ промптів та архітектурних схем для ШІ-ботів.', 'https://t.me/your_channel', 3, 1)
ON CONFLICT(id) DO UPDATE SET
  title = excluded.title,
  description = excluded.description,
  reward_url = excluded.reward_url,
  min_referrals = excluded.min_referrals,
  active = excluded.active;
