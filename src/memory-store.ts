import { generateEncryptionKey } from "./crypto.ts";
import type { Store } from "./store.ts";
import type {
  InstanceSettings,
  QueueItem,
  SentRecord,
  UserRecord,
} from "./types.ts";

export class MemoryStore implements Store {
  settings: InstanceSettings = {
    managerToken: null,
    workingToken: null,
    managerUsername: null,
    workingUsername: null,
    managerWebhookSecret: null,
    workingWebhookSecret: null,
    googleClientId: null,
    googleClientSecret: null,
    encryptionKey: generateEncryptionKey(),
    publicUrl: "https://example.test",
    setupSecret: "setup-secret",
  };
  users = new Map<number, UserRecord>();
  updates = new Set<string>();
  sent: SentRecord[] = [];
  queue: QueueItem[] = [];
  oauth = new Map<string, number>();

  async getSettings(): Promise<InstanceSettings> {
    return { ...this.settings };
  }

  async saveSettings(patch: Partial<InstanceSettings>): Promise<InstanceSettings> {
    this.settings = { ...this.settings, ...patch };
    return this.getSettings();
  }

  async getUser(telegramUserId: number): Promise<UserRecord | null> {
    const user = this.users.get(telegramUserId);
    return user ? { ...user } : null;
  }

  async upsertUser(user: UserRecord): Promise<void> {
    this.users.set(user.telegramUserId, { ...user });
  }

  async markUpdateProcessed(botKey: string, updateId: number): Promise<boolean> {
    const key = `${botKey}:${updateId}`;
    if (this.updates.has(key)) return false;
    this.updates.add(key);
    return true;
  }

  async addSentRecord(record: SentRecord): Promise<void> {
    this.sent.push({ ...record });
  }

  async listDelivered(telegramUserId: number): Promise<SentRecord[]> {
    return this.sent.filter(
      (row) => row.telegramUserId === telegramUserId && row.status === "delivered",
    );
  }

  async enqueue(item: QueueItem): Promise<void> {
    this.queue.push({ ...item });
  }

  async listQueue(status?: QueueItem["status"]): Promise<QueueItem[]> {
    return this.queue
      .filter((item) => (status ? item.status === status : true))
      .map((item) => ({ ...item }));
  }

  async updateQueue(item: QueueItem): Promise<void> {
    this.queue = this.queue.map((row) => (row.id === item.id ? { ...item } : row));
  }

  async removeQueue(id: string): Promise<void> {
    this.queue = this.queue.filter((row) => row.id !== id);
  }

  async saveOauthState(state: string, telegramUserId: number): Promise<void> {
    this.oauth.set(state, telegramUserId);
  }

  async takeOauthState(state: string): Promise<number | null> {
    const userId = this.oauth.get(state) ?? null;
    this.oauth.delete(state);
    return userId;
  }
}
