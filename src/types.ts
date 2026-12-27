export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export const ALLOWED_EXTENSIONS = [
  "epub",
  "pdf",
  "doc",
  "docx",
  "txt",
  "rtf",
  "html",
  "htm",
  "jpeg",
  "jpg",
  "png",
  "gif",
  "bmp",
] as const;

export type AllowedExtension = (typeof ALLOWED_EXTENSIONS)[number];

export type BotRole = "manager" | "working";

export type Awaiting = "none" | "bot_token" | "kindle_address";

export type SetupStep = "need_bot" | "need_gmail" | "need_kindle" | "ready";

export type UserRecord = {
  telegramUserId: number;
  chatId: number;
  gmailAddress: string | null;
  gmailRefreshToken: string | null;
  kindleAddress: string | null;
  cumulativeBytes: number;
  cumulativeCount: number;
  remainingBaselineBytes: number | null;
  awaiting: Awaiting;
  botToken: string | null;
  botUsername: string | null;
  botWebhookSecret: string | null;
};

export type IncomingFile = {
  fileId: string;
  filename: string;
  sizeBytes: number | null;
  mimeType: string | null;
};

export type SentRecord = {
  id: string;
  telegramUserId: number;
  filename: string;
  sizeBytes: number;
  sentAt: string;
  status: "delivered" | "failed";
};

export type QueueItem = {
  id: string;
  telegramUserId: number;
  chatId: number;
  telegramFileId: string;
  filename: string;
  sizeBytes: number;
  mimeType: string | null;
  botRole: BotRole;
  status: "queued_space" | "retry";
  attempts: number;
  lastError: string | null;
  createdAt: string;
};

export type InstanceSettings = {
  managerToken: string | null;
  workingToken: string | null;
  managerUsername: string | null;
  workingUsername: string | null;
  managerWebhookSecret: string | null;
  workingWebhookSecret: string | null;
  googleClientId: string | null;
  googleClientSecret: string | null;
  encryptionKey: string;
  publicUrl: string | null;
  setupSecret: string | null;
};

export type TelegramChat = {
  id: number;
  type: string;
};

export type TelegramUser = {
  id: number;
  is_bot?: boolean;
  username?: string;
  first_name?: string;
};

export type TelegramDocument = {
  file_id: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
};

export type TelegramPhotoSize = {
  file_id: string;
  file_size?: number;
  width: number;
  height: number;
};

export type TelegramMessage = {
  message_id: number;
  chat: TelegramChat;
  from?: TelegramUser;
  text?: string;
  document?: TelegramDocument;
  photo?: TelegramPhotoSize[];
  managed_bot_created?: { bot: TelegramUser };
};

export type TelegramUpdate = {
  update_id: number;
  message?: TelegramMessage;
  managed_bot?: { user: TelegramUser; bot: TelegramUser };
};

export type SendFailureCode =
  | "mailbox_full"
  | "kindle_rejected"
  | "too_large"
  | "unsupported"
  | "gmail_auth"
  | "temporary"
  | "unknown";

export type GmailSendResult =
  | { ok: true; id: string }
  | { ok: false; retryable: boolean; code: SendFailureCode; detail: string };

export type OutboundEmail = {
  from: string;
  to: string;
  filename: string;
  mimeType: string;
  bytes: Uint8Array;
};
