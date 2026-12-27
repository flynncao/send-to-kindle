import type { BotRole } from "./types.ts";

export type TelegramClient = {
  sendMessage(
    token: string,
    chatId: number,
    text: string,
    markup?: unknown,
  ): Promise<void>;
  getFileBytes(
    token: string,
    fileId: string,
  ): Promise<{ bytes: Uint8Array; size: number }>;
  getMe(token: string): Promise<{ id: number; username: string | null }>;
  setWebhook(token: string, url: string, secret: string): Promise<void>;
  enableManagedBots(token: string): Promise<void>;
  getManagedBotToken(managerToken: string, botUserId: number): Promise<string>;
};

type TelegramApiResponse<T> = { ok: boolean; result?: T; description?: string };

export function createTelegramClient(fetchImpl: typeof fetch = fetch): TelegramClient {
  async function call<T>(
    token: string,
    method: string,
    body?: unknown,
  ): Promise<T> {
    const response = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await response.json()) as TelegramApiResponse<T>;
    if (!json.ok || json.result === undefined) {
      throw new Error(json.description ?? `${method} failed`);
    }
    return json.result;
  }

  return {
    async sendMessage(token, chatId, text, markup) {
      await call(token, "sendMessage", {
        chat_id: chatId,
        text,
        reply_markup: markup,
      });
    },

    async getFileBytes(token, fileId) {
      const file = await call<{ file_path?: string; file_size?: number }>(
        token,
        "getFile",
        { file_id: fileId },
      );
      if (!file.file_path) throw new Error("telegram file path missing");
      const response = await fetchImpl(
        `https://api.telegram.org/file/bot${token}/${file.file_path}`,
      );
      if (!response.ok) {
        throw new Error(`telegram download failed: ${response.status}`);
      }
      const buffer = new Uint8Array(await response.arrayBuffer());
      return { bytes: buffer, size: file.file_size ?? buffer.byteLength };
    },

    async getMe(token) {
      const me = await call<{ id: number; username?: string }>(token, "getMe");
      return { id: me.id, username: me.username ?? null };
    },

    async setWebhook(token, url, secret) {
      await call(token, "setWebhook", {
        url,
        secret_token: secret,
        allowed_updates: ["message", "managed_bot"],
      });
    },

    async enableManagedBots(token) {
      try {
        await call(token, "setMySettings", { can_manage_bots: true });
      } catch {
        // Older Bot API hosts may not support setMySettings. BotFather remains the fallback.
      }
    },

    async getManagedBotToken(managerToken, botUserId) {
      return call<string>(managerToken, "getManagedBotToken", {
        user_id: botUserId,
      });
    },
  };
}

export function webhookPath(role: BotRole, telegramUserId?: number): string {
  if (role === "manager") return "/telegram/manager";
  if (!telegramUserId) throw new Error("user bot webhook needs a telegram user id");
  return `/telegram/user/${telegramUserId}`;
}
