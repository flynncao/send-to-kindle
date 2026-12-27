import { handleTelegramUpdate, type AppDeps, type BotContext } from "../src/app.ts";
import { MemoryStore } from "../src/memory-store.ts";
import type { GmailClient } from "../src/gmail.ts";
import type { TelegramClient } from "../src/telegram.ts";
import { buildMimeMessage } from "../src/mime.ts";
import type { GmailSendResult, OutboundEmail, TelegramUpdate } from "../src/types.ts";

export type SentTelegram = {
  token: string;
  chatId: number;
  text: string;
  markup?: unknown;
};

export function createHarness(opts?: {
  downloadSize?: number;
  downloadBytes?: Uint8Array;
  gmailResult?: GmailSendResult;
}) {
  const store = new MemoryStore();
  store.settings.managerToken = "manager-token";
  store.settings.workingToken = "working-token";
  store.settings.managerUsername = "setup_manager_bot";
  store.settings.workingUsername = "send_to_kindle_bot";
  store.settings.googleClientId = "google-client";
  store.settings.googleClientSecret = "google-secret";

  const telegramSent: SentTelegram[] = [];
  const emails: Array<OutboundEmail & { mime: string }> = [];
  const downloads: string[] = [];

  const telegram: TelegramClient = {
    async sendMessage(token, chatId, text, markup) {
      telegramSent.push({ token, chatId, text, markup });
    },
    async getFileBytes(_token, fileId) {
      downloads.push(fileId);
      const bytes = opts?.downloadBytes ?? new TextEncoder().encode("ebook-bytes");
      return { bytes, size: opts?.downloadSize ?? bytes.byteLength };
    },
    async getMe() {
      return { id: 1, username: "send_to_kindle_bot" };
    },
    async setWebhook() {},
    async enableManagedBots() {},
    async getManagedBotToken(_managerToken, botUserId) {
      return `managed-${botUserId}`;
    },
  };

  const gmail: GmailClient = {
    async send(_refresh, email) {
      emails.push({ ...email, mime: buildMimeMessage(email) });
      return opts?.gmailResult ?? { ok: true, id: "gmail-1" };
    },
    async exchangeCode() {
      return { refreshToken: "refresh", email: "reader@gmail.com" };
    },
  };

  const deps: AppDeps = {
    store,
    telegram,
    gmailFor: () => gmail,
    now: () => new Date("2026-12-27T00:00:00.000Z"),
    publicUrl: "https://example.test",
  };

  async function readyUser() {
    await store.upsertUser({
      telegramUserId: 42,
      chatId: 42,
      gmailAddress: "reader@gmail.com",
      gmailRefreshToken: "refresh",
      kindleAddress: "reader@kindle.com",
      cumulativeBytes: 0,
      cumulativeCount: 0,
      remainingBaselineBytes: null,
      awaiting: "none",
      botToken: "working-token",
      botUsername: "send_to_kindle_bot",
      botWebhookSecret: "user-secret",
    });
  }

  const bot: BotContext = {
    role: "working",
    token: "working-token",
    ownerUserId: 42,
    botKey: "user:42",
  };

  async function send(update: TelegramUpdate) {
    await handleTelegramUpdate(deps, bot, update);
  }

  return { store, deps, telegramSent, emails, downloads, readyUser, send, bot };
}

export function startUpdate(updateId = 1): TelegramUpdate {
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      chat: { id: 42, type: "private" },
      from: { id: 42, first_name: "Reader" },
      text: "/start",
    },
  };
}

export function textUpdate(text: string, updateId: number): TelegramUpdate {
  return {
    update_id: updateId,
    message: {
      message_id: updateId,
      chat: { id: 42, type: "private" },
      from: { id: 42, first_name: "Reader" },
      text,
    },
  };
}

export function documentUpdate(opts: {
  updateId: number;
  filename: string;
  size: number;
  fileId?: string;
}): TelegramUpdate {
  return {
    update_id: opts.updateId,
    message: {
      message_id: opts.updateId,
      chat: { id: 42, type: "private" },
      from: { id: 42, first_name: "Reader" },
      document: {
        file_id: opts.fileId ?? `file-${opts.updateId}`,
        file_name: opts.filename,
        file_size: opts.size,
      },
    },
  };
}

export function joinedText(messages: SentTelegram[]): string {
  return messages.map((item) => item.text).join("\n");
}

export function allMarkups(messages: SentTelegram[]): unknown[] {
  return messages.map((item) => item.markup).filter(Boolean);
}
