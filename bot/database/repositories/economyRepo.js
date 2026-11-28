import { getDb } from '../connection.js';

const DEFAULT_SHOP_ITEMS = [
  { key: 'wv_badge', name: 'Mountaineer Honor Badge', description: 'Commemorative WVRP community collector badge.', price: 1500, sellPrice: 750 },
  { key: 'coffee_thermos', name: 'State Trooper Thermos', description: 'Keeps patrol shifts warm in Appalachia.', price: 450, sellPrice: 200 },
  { key: 'scanner_radio', name: 'Appalachian Radio Scanner', description: 'Collectible emergency services scanner.', price: 2500, sellPrice: 1200 },
  { key: 'vip_plate', name: 'Custom WVRP Vanity Plate', description: 'Collector item for WVRP vehicle enthusiasts.', price: 5000, sellPrice: 2500 },
];

export const economyRepo = {
  getAccount(guildId, userId) {
    const db = getDb();
    let acc = db.prepare('SELECT * FROM economy_accounts WHERE guild_id = ? AND user_id = ?').get(guildId, userId);
    if (!acc) {
      db.prepare(`
        INSERT INTO economy_accounts (guild_id, user_id, cash, bank, updated_at) VALUES (?, ?, 0, 0, ?)
      `).run(guildId, userId, Date.now());
      acc = db.prepare('SELECT * FROM economy_accounts WHERE guild_id = ? AND user_id = ?').get(guildId, userId);
    }
    return acc;
  },

  adjustCash(guildId, userId, delta, type, description = null) {
    const db = getDb();
    const tx = db.transaction(() => {
      const acc = this.getAccount(guildId, userId);
      const nextCash = Math.max(0, acc.cash + delta);
      db.prepare('UPDATE economy_accounts SET cash = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?')
        .run(nextCash, Date.now(), guildId, userId);
      db.prepare(`
        INSERT INTO economy_transactions (guild_id, user_id, type, amount, balance_after, description, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(guildId, userId, type, delta, nextCash + acc.bank, description, Date.now());
      return this.getAccount(guildId, userId);
    });
    return tx();
  },

  setBalances(guildId, userId, cash, bank = null) {
    const db = getDb();
    const acc = this.getAccount(guildId, userId);
    const nextBank = bank !== null ? Math.max(0, bank) : acc.bank;
    const nextCash = Math.max(0, cash);
    db.prepare('UPDATE economy_accounts SET cash = ?, bank = ?, updated_at = ? WHERE guild_id = ? AND user_id = ?')
      .run(nextCash, nextBank, Date.now(), guildId, userId);
    return this.getAccount(guildId, userId);
  },

  transferCash(guildId, fromId, toId, amount) {
    const db = getDb();
    const tx = db.transaction(() => {
      const sender = this.getAccount(guildId, fromId);
      if (sender.cash < amount) return { ok: false, error: 'Insufficient cash on hand.' };
      this.getAccount(guildId, toId);
      db.prepare('UPDATE economy_accounts SET cash = cash - ?, updated_at = ? WHERE guild_id = ? AND user_id = ?')
        .run(amount, Date.now(), guildId, fromId);
      db.prepare('UPDATE economy_accounts SET cash = cash + ?, updated_at = ? WHERE guild_id = ? AND user_id = ?')
        .run(amount, Date.now(), guildId, toId);
      db.prepare('INSERT INTO economy_transactions (guild_id, user_id, type, amount, balance_after, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(guildId, fromId, 'pay_out', -amount, sender.cash - amount + sender.bank, `Paid <@${toId}>`, Date.now());
      const receiver = this.getAccount(guildId, toId);
      db.prepare('INSERT INTO economy_transactions (guild_id, user_id, type, amount, balance_after, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(guildId, toId, 'pay_in', amount, receiver.cash + receiver.bank, `Received from <@${fromId}>`, Date.now());
      return { ok: true, sender: this.getAccount(guildId, fromId), receiver };
    });
    return tx();
  },

  deposit(guildId, userId, amount) {
    const db = getDb();
    const tx = db.transaction(() => {
      const acc = this.getAccount(guildId, userId);
      const amt = amount === 'all' ? acc.cash : amount;
      if (amt <= 0 || acc.cash < amt) return { ok: false, error: 'Insufficient cash to deposit.' };
      db.prepare('UPDATE economy_accounts SET cash = cash - ?, bank = bank + ?, updated_at = ? WHERE guild_id = ? AND user_id = ?')
        .run(amt, amt, Date.now(), guildId, userId);
      return { ok: true, amount: amt, account: this.getAccount(guildId, userId) };
    });
    return tx();
  },

  withdraw(guildId, userId, amount) {
    const db = getDb();
    const tx = db.transaction(() => {
      const acc = this.getAccount(guildId, userId);
      const amt = amount === 'all' ? acc.bank : amount;
      if (amt <= 0 || acc.bank < amt) return { ok: false, error: 'Insufficient bank balance.' };
      db.prepare('UPDATE economy_accounts SET bank = bank - ?, cash = cash + ?, updated_at = ? WHERE guild_id = ? AND user_id = ?')
        .run(amt, amt, Date.now(), guildId, userId);
      return { ok: true, amount: amt, account: this.getAccount(guildId, userId) };
    });
    return tx();
  },

  updateCooldown(guildId, userId, column) {
    const allowed = new Set(['last_daily_at', 'last_work_at', 'last_rob_at', 'last_hack_at']);
    if (!allowed.has(column)) throw new Error('Invalid cooldown column');
    getDb().prepare(`UPDATE economy_accounts SET ${column} = ? WHERE guild_id = ? AND user_id = ?`).run(Date.now(), guildId, userId);
  },

  leaderboard(guildId, limit = 10) {
    return getDb().prepare(`
      SELECT user_id, cash, bank, (cash + bank) AS total
      FROM economy_accounts
      WHERE guild_id = ?
      ORDER BY total DESC
      LIMIT ?
    `).all(guildId, limit);
  },

  getShopItems(guildId) {
    const db = getDb();
    let items = db.prepare('SELECT * FROM shop_items WHERE guild_id = ? ORDER BY price ASC').all(guildId);
    if (items.length === 0) {
      const stmt = db.prepare(`
        INSERT INTO shop_items (guild_id, item_key, name, description, price, sell_price)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      const tx = db.transaction(() => {
        for (const it of DEFAULT_SHOP_ITEMS) {
          stmt.run(guildId, it.key, it.name, it.description, it.price, it.sellPrice);
        }
      });
      tx();
      items = db.prepare('SELECT * FROM shop_items WHERE guild_id = ? ORDER BY price ASC').all(guildId);
    }
    return items;
  },

  getInventory(guildId, userId) {
    return getDb().prepare(`
      SELECT ui.item_key, ui.quantity, si.name, si.sell_price, si.price
      FROM user_inventory ui
      LEFT JOIN shop_items si ON si.guild_id = ui.guild_id AND si.item_key = ui.item_key
      WHERE ui.guild_id = ? AND ui.user_id = ? AND ui.quantity > 0
    `).all(guildId, userId);
  },

  buyItem(guildId, userId, itemKey, qty = 1) {
    const db = getDb();
    const tx = db.transaction(() => {
      this.getShopItems(guildId);
      const item = db.prepare('SELECT * FROM shop_items WHERE guild_id = ? AND LOWER(item_key) = LOWER(?)').get(guildId, itemKey);
      if (!item) return { ok: false, error: 'Item not found in shop.' };
      const cost = item.price * qty;
      const acc = this.getAccount(guildId, userId);
      if (acc.cash < cost) return { ok: false, error: `You need $${cost.toLocaleString()} cash on hand.` };
      db.prepare('UPDATE economy_accounts SET cash = cash - ?, updated_at = ? WHERE guild_id = ? AND user_id = ?')
        .run(cost, Date.now(), guildId, userId);
      db.prepare(`
        INSERT INTO user_inventory (guild_id, user_id, item_key, quantity) VALUES (?, ?, ?, ?)
        ON CONFLICT(guild_id, user_id, item_key) DO UPDATE SET quantity = quantity + excluded.quantity
      `).run(guildId, userId, item.item_key, qty);
      return { ok: true, item, qty, cost, account: this.getAccount(guildId, userId) };
    });
    return tx();
  },

  sellItem(guildId, userId, itemKey, qty = 1) {
    const db = getDb();
    const tx = db.transaction(() => {
      const inv = db.prepare('SELECT * FROM user_inventory WHERE guild_id = ? AND user_id = ? AND LOWER(item_key) = LOWER(?)').get(guildId, userId, itemKey);
      if (!inv || inv.quantity < qty) return { ok: false, error: 'You do not own enough of that item.' };
      const item = db.prepare('SELECT * FROM shop_items WHERE guild_id = ? AND item_key = ?').get(guildId, inv.item_key);
      const payout = (item?.sell_price || 100) * qty;
      db.prepare('UPDATE user_inventory SET quantity = quantity - ? WHERE guild_id = ? AND user_id = ? AND item_key = ?')
        .run(qty, guildId, userId, inv.item_key);
      const account = this.adjustCash(guildId, userId, payout, 'sell', `Sold ${qty}x ${inv.item_key}`);
      return { ok: true, item, qty, payout, account };
    });
    return tx();
  },
};
