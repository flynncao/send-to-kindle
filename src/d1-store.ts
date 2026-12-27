import { decryptSecret, encryptSecret, generateEncryptionKey } from "./crypto.ts";
import type { Store } from "./store.ts";
import type {
  InstanceSettings,
  QueueItem,
  SentRecord,
  UserRecord,
} from "./types.ts";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  telegram_user_id INTEGER PRIMARY KEY,
  chat_id INTEGER NOT NULL,
  gmail_address TEXT,
  gmail_refresh_token_enc TEXT,
  kindle_address TEXT,
  cumulative_bytes INTEGER NOT NULL DEFAULT 0,
  cumulative_count INTEGER NOT NULL DEFAULT 0,
  remaining_baseline_bytes INTEGER,
  awaiting TEXT NOT NULL DEFAULT 'none',
  bot_token_enc TEXT,
  bot_username TEXT,
  bot_webhook_secret_enc TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sent_records (
  id TEXT PRIMARY KEY,
  telegram_user_id INTEGER NOT NULL,
  filename TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  sent_at TEXT NOT NULL,
  status TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS queue (
  id TEXT PRIMARY KEY,
  telegram_user_id INTEGER NOT NULL,
  chat_id INTEGER NOT NULL,
  telegram_file_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  mime_type TEXT,
  bot_role TEXT NOT NULL,
  status TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS processed_updates (
  bot_role TEXT NOT NULL,
  update_id INTEGER NOT NULL,
  processed_at TEXT NOT NULL,
  PRIMARY KEY (bot_role, update_id)
);
CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  telegram_user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
`;

type UserRow = {
  telegram_user_id: number;
  chat_id: number;
  gmail_address: string | null;
  gmail_refresh_token_enc: string | null;
  kindle_address: string | null;
  cumulative_bytes: number;
  cumulative_count: number;
  remaining_baseline_bytes: number | null;
  awaiting: UserRecord["awaiting"];
  bot_token_enc: string | null;
  bot_username: string | null;
  bot_webhook_secret_enc: string | null;
};

export async function ensureSchema(db: D1Database): Promise<void> {
  for (const statement of SCHEMA.split(";").map((part) => part.trim()).filter(Boolean)) {
    await db.prepare(statement).run();
  }
  for (const statement of [
    "ALTER TABLE users ADD COLUMN bot_token_enc TEXT",
    "ALTER TABLE users ADD COLUMN bot_username TEXT",
    "ALTER TABLE users ADD COLUMN bot_webhook_secret_enc TEXT",
  ]) {
    try {
      await db.prepare(statement).run();
    } catch {
      // Column already exists on databases created from the current schema.
    }
  }
}

export function createD1Store(db: D1Database): Store {
  async function getSetting(key: string): Promise<string | null> {
    const row = await db
      .prepare("SELECT value FROM settings WHERE key = ?")
      .bind(key)
      .first<{ value: string }>();
    return row?.value ?? null;
  }

  async function setSetting(key: string, value: string | null): Promise<void> {
    if (value === null) {
      await db.prepare("DELETE FROM settings WHERE key = ?").bind(key).run();
      return;
    }
    await db
      .prepare(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .bind(key, value)
      .run();
  }

  async function encryptionKey(): Promise<string> {
    const existing = await getSetting("encryption_key");
    if (existing) return existing;
    const created = generateEncryptionKey();
    await setSetting("encryption_key", created);
    return created;
  }

  async function readSecret(key: string): Promise<string | null> {
    const packed = await getSetting(key);
    if (!packed) return null;
    return decryptSecret(await encryptionKey(), packed);
  }

  async function writeSecret(key: string, value: string | null): Promise<void> {
    if (value === null) {
      await setSetting(key, null);
      return;
    }
    await setSetting(key, await encryptSecret(await encryptionKey(), value));
  }

  async function readSettings(): Promise<InstanceSettings> {
    return {
      managerToken: await readSecret("manager_token"),
      workingToken: await readSecret("working_token"),
      managerUsername: await getSetting("manager_username"),
      workingUsername: await getSetting("working_username"),
      managerWebhookSecret: await readSecret("manager_webhook_secret"),
      workingWebhookSecret: await readSecret("working_webhook_secret"),
      googleClientId: (await getSetting("google_client_id")) ?? null,
      googleClientSecret: await readSecret("google_client_secret"),
      encryptionKey: await encryptionKey(),
      publicUrl: await getSetting("public_url"),
      setupSecret: await readSecret("setup_secret"),
    };
  }

  return {
    getSettings: readSettings,

    async saveSettings(patch) {
      if (patch.managerToken !== undefined) await writeSecret("manager_token", patch.managerToken);
      if (patch.workingToken !== undefined) await writeSecret("working_token", patch.workingToken);
      if (patch.managerUsername !== undefined) await setSetting("manager_username", patch.managerUsername);
      if (patch.workingUsername !== undefined) await setSetting("working_username", patch.workingUsername);
      if (patch.managerWebhookSecret !== undefined) {
        await writeSecret("manager_webhook_secret", patch.managerWebhookSecret);
      }
      if (patch.workingWebhookSecret !== undefined) {
        await writeSecret("working_webhook_secret", patch.workingWebhookSecret);
      }
      if (patch.googleClientId !== undefined) await setSetting("google_client_id", patch.googleClientId);
      if (patch.googleClientSecret !== undefined) {
        await writeSecret("google_client_secret", patch.googleClientSecret);
      }
      if (patch.publicUrl !== undefined) await setSetting("public_url", patch.publicUrl);
      if (patch.setupSecret !== undefined) await writeSecret("setup_secret", patch.setupSecret);
      return readSettings();
    },

    async getUser(telegramUserId) {
      const row = await db
        .prepare("SELECT * FROM users WHERE telegram_user_id = ?")
        .bind(telegramUserId)
        .first<UserRow>();
      if (!row) return null;
      return {
        telegramUserId: row.telegram_user_id,
        chatId: row.chat_id,
        gmailAddress: row.gmail_address,
        gmailRefreshToken: row.gmail_refresh_token_enc
          ? await decryptSecret(await encryptionKey(), row.gmail_refresh_token_enc)
          : null,
        kindleAddress: row.kindle_address,
        cumulativeBytes: row.cumulative_bytes,
        cumulativeCount: row.cumulative_count,
        remainingBaselineBytes: row.remaining_baseline_bytes,
        awaiting: row.awaiting,
        botToken: row.bot_token_enc
          ? await decryptSecret(await encryptionKey(), row.bot_token_enc)
          : null,
        botUsername: row.bot_username,
        botWebhookSecret: row.bot_webhook_secret_enc
          ? await decryptSecret(await encryptionKey(), row.bot_webhook_secret_enc)
          : null,
      };
    },

    async upsertUser(user) {
      const enc = user.gmailRefreshToken
        ? await encryptSecret(await encryptionKey(), user.gmailRefreshToken)
        : null;
      const botEnc = user.botToken
        ? await encryptSecret(await encryptionKey(), user.botToken)
        : null;
      const botSecretEnc = user.botWebhookSecret
        ? await encryptSecret(await encryptionKey(), user.botWebhookSecret)
        : null;
      await db
        .prepare(
          `INSERT INTO users (
            telegram_user_id, chat_id, gmail_address, gmail_refresh_token_enc, kindle_address,
            cumulative_bytes, cumulative_count, remaining_baseline_bytes, awaiting,
            bot_token_enc, bot_username, bot_webhook_secret_enc, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(telegram_user_id) DO UPDATE SET
            chat_id = excluded.chat_id,
            gmail_address = excluded.gmail_address,
            gmail_refresh_token_enc = excluded.gmail_refresh_token_enc,
            kindle_address = excluded.kindle_address,
            cumulative_bytes = excluded.cumulative_bytes,
            cumulative_count = excluded.cumulative_count,
            remaining_baseline_bytes = excluded.remaining_baseline_bytes,
            awaiting = excluded.awaiting,
            bot_token_enc = excluded.bot_token_enc,
            bot_username = excluded.bot_username,
            bot_webhook_secret_enc = excluded.bot_webhook_secret_enc`,
        )
        .bind(
          user.telegramUserId,
          user.chatId,
          user.gmailAddress,
          enc,
          user.kindleAddress,
          user.cumulativeBytes,
          user.cumulativeCount,
          user.remainingBaselineBytes,
          user.awaiting,
          botEnc,
          user.botUsername,
          botSecretEnc,
          new Date().toISOString(),
        )
        .run();
    },

    async markUpdateProcessed(botKey: string, updateId: number) {
      const result = await db
        .prepare(
          "INSERT OR IGNORE INTO processed_updates (bot_role, update_id, processed_at) VALUES (?, ?, ?)",
        )
        .bind(botKey, updateId, new Date().toISOString())
        .run();
      return (result.meta.changes ?? 0) > 0;
    },

    async addSentRecord(record: SentRecord) {
      await db
        .prepare(
          "INSERT INTO sent_records (id, telegram_user_id, filename, size_bytes, sent_at, status) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(
          record.id,
          record.telegramUserId,
          record.filename,
          record.sizeBytes,
          record.sentAt,
          record.status,
        )
        .run();
    },

    async listDelivered(telegramUserId: number) {
      const result = await db
        .prepare(
          "SELECT id, telegram_user_id, filename, size_bytes, sent_at, status FROM sent_records WHERE telegram_user_id = ? AND status = 'delivered'",
        )
        .bind(telegramUserId)
        .all<SentRecord & { telegram_user_id: number; size_bytes: number; sent_at: string }>();
      return (result.results ?? []).map((row) => ({
        id: row.id,
        telegramUserId: row.telegram_user_id,
        filename: row.filename,
        sizeBytes: row.size_bytes,
        sentAt: row.sent_at,
        status: "delivered" as const,
      }));
    },

    async enqueue(item: QueueItem) {
      await db
        .prepare(
          `INSERT INTO queue (
            id, telegram_user_id, chat_id, telegram_file_id, filename, size_bytes, mime_type,
            bot_role, status, attempts, last_error, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          item.id,
          item.telegramUserId,
          item.chatId,
          item.telegramFileId,
          item.filename,
          item.sizeBytes,
          item.mimeType,
          item.botRole,
          item.status,
          item.attempts,
          item.lastError,
          item.createdAt,
        )
        .run();
    },

    async listQueue(status) {
      const query = status
        ? db.prepare("SELECT * FROM queue WHERE status = ? ORDER BY created_at").bind(status)
        : db.prepare("SELECT * FROM queue ORDER BY created_at");
      const result = await query.all<Record<string, unknown>>();
      return (result.results ?? []).map(rowToQueue);
    },

    async updateQueue(item: QueueItem) {
      await db
        .prepare(
          "UPDATE queue SET status = ?, attempts = ?, last_error = ? WHERE id = ?",
        )
        .bind(item.status, item.attempts, item.lastError, item.id)
        .run();
    },

    async removeQueue(id: string) {
      await db.prepare("DELETE FROM queue WHERE id = ?").bind(id).run();
    },

    async saveOauthState(state: string, telegramUserId: number) {
      await db
        .prepare(
          "INSERT INTO oauth_states (state, telegram_user_id, created_at) VALUES (?, ?, ?)",
        )
        .bind(state, telegramUserId, new Date().toISOString())
        .run();
    },

    async takeOauthState(state: string) {
      const row = await db
        .prepare("SELECT telegram_user_id FROM oauth_states WHERE state = ?")
        .bind(state)
        .first<{ telegram_user_id: number }>();
      await db.prepare("DELETE FROM oauth_states WHERE state = ?").bind(state).run();
      return row?.telegram_user_id ?? null;
    },
  };
}

function rowToQueue(row: Record<string, unknown>): QueueItem {
  return {
    id: String(row.id),
    telegramUserId: Number(row.telegram_user_id),
    chatId: Number(row.chat_id),
    telegramFileId: String(row.telegram_file_id),
    filename: String(row.filename),
    sizeBytes: Number(row.size_bytes),
    mimeType: row.mime_type === null ? null : String(row.mime_type),
    botRole: row.bot_role === "manager" ? "manager" : "working",
    status: row.status === "queued_space" ? "queued_space" : "retry",
    attempts: Number(row.attempts),
    lastError: row.last_error === null ? null : String(row.last_error),
    createdAt: String(row.created_at),
  };
}
