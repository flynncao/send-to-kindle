import type {
  BotRole,
  InstanceSettings,
  QueueItem,
  SentRecord,
  UserRecord,
} from "./types.ts";

export type Store = {
  getSettings(): Promise<InstanceSettings>;
  saveSettings(patch: Partial<InstanceSettings>): Promise<InstanceSettings>;
  getUser(telegramUserId: number): Promise<UserRecord | null>;
  upsertUser(user: UserRecord): Promise<void>;
  markUpdateProcessed(botRole: BotRole, updateId: number): Promise<boolean>;
  addSentRecord(record: SentRecord): Promise<void>;
  listDelivered(telegramUserId: number): Promise<SentRecord[]>;
  enqueue(item: QueueItem): Promise<void>;
  listQueue(status?: QueueItem["status"]): Promise<QueueItem[]>;
  updateQueue(item: QueueItem): Promise<void>;
  removeQueue(id: string): Promise<void>;
  saveOauthState(state: string, telegramUserId: number): Promise<void>;
  takeOauthState(state: string): Promise<number | null>;
};
