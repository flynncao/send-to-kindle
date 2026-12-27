import {
  botReadyMessage,
  cleanedMessage,
  failedSendMessage,
  firstStartMessage,
  gmailConnectedMessage,
  invalidKindleMessage,
  kindlePrompt,
  needSetupMessage,
  noAttachmentMessage,
  pasteTokenPrompt,
  queuedForSpaceMessage,
  remainingSpaceSavedMessage,
  retryingMessage,
  sentMessage,
  setupFinishedMessage,
  tooLargeMessage,
  unsupportedFormatMessage,
} from "./copy.ts";
import { generateSecret, timingSafeEqual } from "./crypto.ts";
import {
  checkIncomingFile,
  estimatedRemaining,
  extractIncomingFile,
  isKindleAddress,
  mimeForFilename,
  parseRemainingSpace,
} from "./files.ts";
import { gmailAuthUrl, type GmailClient } from "./gmail.ts";
import { setupKeyboard, currentSetupStep, stepLabel } from "./setup.ts";
import type { Store } from "./store.ts";
import { webhookPath, type TelegramClient } from "./telegram.ts";
import {
  MAX_FILE_BYTES,
  type BotRole,
  type IncomingFile,
  type TelegramUpdate,
  type UserRecord,
} from "./types.ts";

export type AppDeps = {
  store: Store;
  telegram: TelegramClient;
  gmailFor: (clientId: string, clientSecret: string) => GmailClient;
  now: () => Date;
  publicUrl: string;
  envGoogleClientId?: string;
  envGoogleClientSecret?: string;
  envTelegramBotToken?: string;
  envSetupSecret?: string;
};

export type BotContext = {
  role: BotRole;
  token: string;
  ownerUserId: number | null;
  botKey: string;
};

export type ReplyLog = {
  chatId: number;
  text: string;
  markup?: unknown;
};

function newUser(telegramUserId: number, chatId: number): UserRecord {
  return {
    telegramUserId,
    chatId,
    gmailAddress: null,
    gmailRefreshToken: null,
    kindleAddress: null,
    cumulativeBytes: 0,
    cumulativeCount: 0,
    remainingBaselineBytes: null,
    awaiting: "none",
    botToken: null,
    botUsername: null,
    botWebhookSecret: null,
  };
}

async function googleCreds(deps: AppDeps) {
  const settings = await deps.store.getSettings();
  return {
    clientId: settings.googleClientId ?? deps.envGoogleClientId ?? null,
    clientSecret: settings.googleClientSecret ?? deps.envGoogleClientSecret ?? null,
  };
}

async function reply(
  deps: AppDeps,
  token: string,
  chatId: number,
  text: string,
  markup?: unknown,
): Promise<void> {
  await deps.telegram.sendMessage(token, chatId, text, markup);
}

export async function ensureSetupSecret(deps: AppDeps): Promise<string> {
  const settings = await deps.store.getSettings();
  if (deps.envSetupSecret) {
    if (settings.setupSecret !== deps.envSetupSecret) {
      await deps.store.saveSettings({ setupSecret: deps.envSetupSecret });
    }
    return deps.envSetupSecret;
  }
  if (settings.setupSecret) return settings.setupSecret;
  const created = generateSecret();
  await deps.store.saveSettings({ setupSecret: created });
  return created;
}

export async function setupWriteAllowed(
  deps: AppDeps,
  provided: string | null,
): Promise<boolean> {
  const expected = await ensureSetupSecret(deps);
  if (!provided) return false;
  return timingSafeEqual(provided, expected);
}

async function ensureWebhookSecrets(deps: AppDeps) {
  const settings = await deps.store.getSettings();
  const patch: Record<string, string> = {};
  if (!settings.managerWebhookSecret) patch.managerWebhookSecret = generateSecret();
  if (!settings.workingWebhookSecret) patch.workingWebhookSecret = generateSecret();
  if (!settings.publicUrl) patch.publicUrl = deps.publicUrl;
  if (Object.keys(patch).length > 0) await deps.store.saveSettings(patch);
  return deps.store.getSettings();
}

export async function registerBot(
  deps: AppDeps,
  role: BotRole,
  token: string,
): Promise<{ username: string | null }> {
  const me = await deps.telegram.getMe(token);
  const settings = await ensureWebhookSecrets(deps);
  const secret =
    role === "manager"
      ? settings.managerWebhookSecret
      : settings.workingWebhookSecret;
  if (!secret) throw new Error("webhook secret missing");
  const publicUrl = settings.publicUrl ?? deps.publicUrl;
  await deps.telegram.setWebhook(token, `${publicUrl}${webhookPath(role)}`, secret);
  if (role !== "manager") {
    throw new Error("registerBot is only for the manager bot");
  }
  await deps.telegram.enableManagedBots(token);
  await deps.store.saveSettings({
    managerToken: token,
    managerUsername: me.username,
  });
  return { username: me.username };
}

export async function registerUserBot(
  deps: AppDeps,
  telegramUserId: number,
  token: string,
): Promise<{ username: string | null }> {
  const me = await deps.telegram.getMe(token);
  const user =
    (await deps.store.getUser(telegramUserId)) ?? newUser(telegramUserId, telegramUserId);
  const secret = user.botWebhookSecret ?? generateSecret();
  const settings = await deps.store.getSettings();
  const publicUrl = settings.publicUrl ?? deps.publicUrl;
  await deps.telegram.setWebhook(
    token,
    `${publicUrl}${webhookPath("working", telegramUserId)}`,
    secret,
  );
  user.botToken = token;
  user.botUsername = me.username;
  user.botWebhookSecret = secret;
  await deps.store.upsertUser(user);
  return { username: me.username };
}

export async function bootstrapFromEnv(deps: AppDeps): Promise<void> {
  await ensureSetupSecret(deps);
  const settings = await deps.store.getSettings();
  const patch: {
    googleClientId?: string;
    googleClientSecret?: string;
  } = {};
  if (!settings.googleClientId && deps.envGoogleClientId) {
    patch.googleClientId = deps.envGoogleClientId;
  }
  if (!settings.googleClientSecret && deps.envGoogleClientSecret) {
    patch.googleClientSecret = deps.envGoogleClientSecret;
  }
  if (Object.keys(patch).length > 0) await deps.store.saveSettings(patch);
  if (!settings.managerToken && deps.envTelegramBotToken) {
    await registerBot(deps, "manager", deps.envTelegramBotToken);
  }
}

async function gmailConnectUrl(
  deps: AppDeps,
  telegramUserId: number,
): Promise<string | null> {
  const creds = await googleCreds(deps);
  if (!creds.clientId) return `${deps.publicUrl}/setup`;
  const state = generateSecret();
  await deps.store.saveOauthState(state, telegramUserId);
  return gmailAuthUrl({
    clientId: creds.clientId,
    redirectUri: `${deps.publicUrl}/oauth/gmail/callback`,
    state,
  });
}

async function sendSetup(
  deps: AppDeps,
  bot: BotContext,
  user: UserRecord,
  intro: string,
): Promise<void> {
  const settings = await deps.store.getSettings();
  const workingBotReady = Boolean(user.botToken ?? settings.managerToken);
  const step = currentSetupStep(user, workingBotReady);
  const connectUrl = await gmailConnectUrl(deps, user.telegramUserId);
  const keyboard = setupKeyboard({
    step,
    botRole: bot.role,
    managerUsername: settings.managerUsername,
    gmailConnectUrl:
      connectUrl ??
      (step === "need_gmail" ? null : `${deps.publicUrl}/oauth/gmail/start`),
  });
  if (keyboard.reply) {
    await reply(deps, bot.token, user.chatId, intro, keyboard.reply);
  }
  if (keyboard.inline) {
    await reply(
      deps,
      bot.token,
      user.chatId,
      step === "ready" ? setupFinishedMessage() : `请继续：${stepLabel(step)}`,
      keyboard.inline,
    );
  } else if (!keyboard.reply) {
    await reply(deps, bot.token, user.chatId, intro);
  }
}

async function tokenForUser(deps: AppDeps, user: UserRecord): Promise<string | null> {
  if (user.botToken) return user.botToken;
  const settings = await deps.store.getSettings();
  return settings.managerToken;
}

async function deliverFile(
  deps: AppDeps,
  user: UserRecord,
  file: IncomingFile,
): Promise<void> {
  const token = await tokenForUser(deps, user);
  if (!token || !user.gmailRefreshToken || !user.gmailAddress || !user.kindleAddress) {
    if (token) {
      await reply(deps, token, user.chatId, needSetupMessage("连接 Gmail 和 Kindle 邮箱"));
    }
    return;
  }

  const remaining = estimatedRemaining(
    user.remainingBaselineBytes,
    user.cumulativeBytes,
  );
  const knownSize = file.sizeBytes ?? 0;
  if (remaining !== null && knownSize > 0 && remaining < knownSize) {
    await deps.store.enqueue({
      id: crypto.randomUUID(),
      telegramUserId: user.telegramUserId,
      chatId: user.chatId,
      telegramFileId: file.fileId,
      filename: file.filename,
      sizeBytes: knownSize,
      mimeType: file.mimeType,
      botRole: user.botToken ? "working" : "manager",
      status: "queued_space",
      attempts: 0,
      lastError: null,
      createdAt: deps.now().toISOString(),
    });
    await reply(
      deps,
      token,
      user.chatId,
      queuedForSpaceMessage({
        filename: file.filename,
        sizeBytes: knownSize,
        remainingBytes: remaining,
      }),
    );
    return;
  }

  let bytes: Uint8Array;
  let size: number;
  try {
    const downloaded = await deps.telegram.getFileBytes(token, file.fileId);
    bytes = downloaded.bytes;
    size = downloaded.size;
  } catch (error) {
    const detail = error instanceof Error ? error.message : "download failed";
    await deps.store.enqueue({
      id: crypto.randomUUID(),
      telegramUserId: user.telegramUserId,
      chatId: user.chatId,
      telegramFileId: file.fileId,
      filename: file.filename,
      sizeBytes: file.sizeBytes ?? 0,
      mimeType: file.mimeType,
      botRole: user.botToken ? "working" : "manager",
      status: "retry",
      attempts: 1,
      lastError: detail,
      createdAt: deps.now().toISOString(),
    });
    await reply(deps, token, user.chatId, retryingMessage(file.filename));
    return;
  }

  if (size > MAX_FILE_BYTES) {
    await reply(deps, token, user.chatId, tooLargeMessage(file.filename, size));
    return;
  }

  if (remaining !== null && remaining < size) {
    await deps.store.enqueue({
      id: crypto.randomUUID(),
      telegramUserId: user.telegramUserId,
      chatId: user.chatId,
      telegramFileId: file.fileId,
      filename: file.filename,
      sizeBytes: size,
      mimeType: file.mimeType,
      botRole: user.botToken ? "working" : "manager",
      status: "queued_space",
      attempts: 0,
      lastError: null,
      createdAt: deps.now().toISOString(),
    });
    await reply(
      deps,
      token,
      user.chatId,
      queuedForSpaceMessage({
        filename: file.filename,
        sizeBytes: size,
        remainingBytes: remaining,
      }),
    );
    return;
  }

  const creds = await googleCreds(deps);
  if (!creds.clientId || !creds.clientSecret) {
    await reply(
      deps,
      token,
      user.chatId,
      failedSendMessage("gmail_auth", "服务还没有配置 Google OAuth。请打开设置页完成。"),
    );
    return;
  }

  const gmail = deps.gmailFor(creds.clientId, creds.clientSecret);
  const result = await gmail.send(user.gmailRefreshToken, {
    from: user.gmailAddress,
    to: user.kindleAddress,
    filename: file.filename,
    mimeType: file.mimeType ?? mimeForFilename(file.filename),
    bytes,
  });

  if (!result.ok) {
    await deps.store.addSentRecord({
      id: crypto.randomUUID(),
      telegramUserId: user.telegramUserId,
      filename: file.filename,
      sizeBytes: size,
      sentAt: deps.now().toISOString(),
      status: "failed",
    });
    if (result.retryable) {
      await deps.store.enqueue({
        id: crypto.randomUUID(),
        telegramUserId: user.telegramUserId,
        chatId: user.chatId,
        telegramFileId: file.fileId,
        filename: file.filename,
        sizeBytes: size,
        mimeType: file.mimeType,
        botRole: user.botToken ? "working" : "manager",
        status: "retry",
        attempts: 1,
        lastError: result.detail,
        createdAt: deps.now().toISOString(),
      });
      await reply(deps, token, user.chatId, retryingMessage(file.filename));
      return;
    }
    await reply(
      deps,
      token,
      user.chatId,
      failedSendMessage(result.code, result.detail),
    );
    return;
  }

  user.cumulativeBytes += size;
  user.cumulativeCount += 1;
  await deps.store.upsertUser(user);
  await deps.store.addSentRecord({
    id: crypto.randomUUID(),
    telegramUserId: user.telegramUserId,
    filename: file.filename,
    sizeBytes: size,
    sentAt: deps.now().toISOString(),
    status: "delivered",
  });
  await reply(
    deps,
    token,
    user.chatId,
    sentMessage({
      filename: file.filename,
      sizeBytes: size,
      cumulativeBytes: user.cumulativeBytes,
      cumulativeCount: user.cumulativeCount,
    }),
  );
}

async function drainQueue(deps: AppDeps, user: UserRecord): Promise<void> {
  const items = (await deps.store.listQueue()).filter(
    (item) => item.telegramUserId === user.telegramUserId,
  );
  for (const item of items) {
    const latest = (await deps.store.getUser(user.telegramUserId)) ?? user;
    if (item.status === "queued_space") {
      const remaining = estimatedRemaining(
        latest.remainingBaselineBytes,
        latest.cumulativeBytes,
      );
      if (remaining !== null && remaining < item.sizeBytes) continue;
    }
    await deps.store.removeQueue(item.id);
    await deliverFile(deps, latest, {
      fileId: item.telegramFileId,
      filename: item.filename,
      sizeBytes: item.sizeBytes,
      mimeType: item.mimeType,
    });
  }
}

export async function retryQueued(deps: AppDeps): Promise<void> {
  const items = await deps.store.listQueue("retry");
  for (const item of items) {
    if (item.attempts >= 8) continue;
    const user = await deps.store.getUser(item.telegramUserId);
    if (!user) continue;
    await deps.store.removeQueue(item.id);
    await deliverFile(deps, user, {
      fileId: item.telegramFileId,
      filename: item.filename,
      sizeBytes: item.sizeBytes,
      mimeType: item.mimeType,
    });
  }
}

async function handleManagedBot(
  deps: AppDeps,
  bot: BotContext,
  botUserId: number,
  creatorId: number,
): Promise<void> {
  const settings = await deps.store.getSettings();
  if (!settings.managerToken) return;
  const token = await deps.telegram.getManagedBotToken(
    settings.managerToken,
    botUserId,
  );
  const { username } = await registerUserBot(deps, creatorId, token);
  const open = username ? `https://t.me/${username}` : "新机器人";
  await reply(
    deps,
    bot.token,
    creatorId,
    `${botReadyMessage(username)}\n请打开 ${open} ，继续连接 Gmail。`,
  );
}

export async function handleTelegramUpdate(
  deps: AppDeps,
  bot: BotContext,
  update: TelegramUpdate,
): Promise<void> {
  const fresh = await deps.store.markUpdateProcessed(bot.botKey, update.update_id);
  if (!fresh) return;

  if (update.managed_bot?.bot.id) {
    await handleManagedBot(
      deps,
      bot,
      update.managed_bot.bot.id,
      update.managed_bot.user.id,
    );
    return;
  }

  const message = update.message;
  if (!message || message.chat.type !== "private" || !message.from) return;
  if (bot.ownerUserId !== null && message.from.id !== bot.ownerUserId) return;

  if (message.managed_bot_created?.bot.id) {
    await handleManagedBot(
      deps,
      bot,
      message.managed_bot_created.bot.id,
      message.from.id,
    );
    return;
  }

  let user =
    (await deps.store.getUser(message.from.id)) ??
    newUser(message.from.id, message.chat.id);
  user.chatId = message.chat.id;
  await deps.store.upsertUser(user);

  const settings = await deps.store.getSettings();
  const workingBotReady = Boolean(user.botToken ?? settings.managerToken);
  const step = currentSetupStep(user, workingBotReady);
  const text = message.text?.trim() ?? "";

  if (text === "/start" || text === "开始") {
    user.awaiting = "none";
    await deps.store.upsertUser(user);
    await sendSetup(deps, bot, user, firstStartMessage());
    if (step === "ready") {
      await reply(deps, bot.token, user.chatId, setupFinishedMessage());
    }
    return;
  }

  if (text === "粘贴已有 BotFather token") {
    user.awaiting = "bot_token";
    await deps.store.upsertUser(user);
    await reply(deps, bot.token, user.chatId, pasteTokenPrompt(), {
      inline_keyboard: [[{ text: "打开 BotFather", url: "https://t.me/BotFather" }]],
    });
    return;
  }

  if (user.awaiting === "bot_token" && text) {
    try {
      await registerUserBot(deps, user.telegramUserId, text);
      user = (await deps.store.getUser(user.telegramUserId)) ?? user;
      user.awaiting = "none";
      await deps.store.upsertUser(user);
      await sendSetup(deps, bot, user, botReadyMessage(user.botUsername));
    } catch {
      await reply(
        deps,
        bot.token,
        user.chatId,
        "这个 token 无法使用。请检查后重新粘贴，或点按钮打开 BotFather。",
      );
    }
    return;
  }

  if (text === "已清理") {
    user.cumulativeBytes = 0;
    user.cumulativeCount = 0;
    await deps.store.upsertUser(user);
    await reply(deps, bot.token, user.chatId, cleanedMessage());
    await drainQueue(deps, user);
    return;
  }

  const remaining = parseRemainingSpace(text);
  if (remaining !== null) {
    user.remainingBaselineBytes = remaining;
    await deps.store.upsertUser(user);
    await reply(deps, bot.token, user.chatId, remainingSpaceSavedMessage(remaining));
    return;
  }

  const file = extractIncomingFile(message);
  if (!file) {
    if (step === "need_kindle" && text) {
      if (!isKindleAddress(text)) {
        await reply(deps, bot.token, user.chatId, invalidKindleMessage());
        return;
      }
      user.kindleAddress = text.trim().toLowerCase();
      user.awaiting = "none";
      await deps.store.upsertUser(user);
      await reply(deps, bot.token, user.chatId, setupFinishedMessage());
      return;
    }
    if (step !== "ready") {
      await sendSetup(deps, bot, user, needSetupMessage(stepLabel(step)));
      return;
    }
    await reply(deps, bot.token, user.chatId, noAttachmentMessage());
    return;
  }

  if (step !== "ready") {
    await sendSetup(deps, bot, user, needSetupMessage(stepLabel(step)));
    return;
  }

  const checked = checkIncomingFile(file);
  if (!checked.ok && checked.reason === "unsupported") {
    await reply(
      deps,
      bot.token,
      user.chatId,
      unsupportedFormatMessage(file.filename),
    );
    return;
  }
  if (!checked.ok && checked.reason === "too_large") {
    await reply(
      deps,
      bot.token,
      user.chatId,
      tooLargeMessage(file.filename, file.sizeBytes ?? 0),
    );
    return;
  }

  await deliverFile(deps, user, file);
}

export async function handleGmailCallback(
  deps: AppDeps,
  url: URL,
): Promise<Response> {
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) {
    return new Response("Missing OAuth code.", { status: 400 });
  }
  const userId = await deps.store.takeOauthState(state);
  if (!userId) return new Response("OAuth state is invalid.", { status: 400 });
  const creds = await googleCreds(deps);
  if (!creds.clientId || !creds.clientSecret) {
    return new Response("Google OAuth is not configured.", { status: 500 });
  }
  const gmail = deps.gmailFor(creds.clientId, creds.clientSecret);
  const exchanged = await gmail.exchangeCode(
    code,
    `${deps.publicUrl}/oauth/gmail/callback`,
  );
  const user = await deps.store.getUser(userId);
  if (!user) return new Response("Unknown user.", { status: 400 });
  user.gmailAddress = exchanged.email;
  user.gmailRefreshToken = exchanged.refreshToken;
  await deps.store.upsertUser(user);
  const token = await tokenForUser(deps, user);
  if (token) {
    await reply(deps, token, user.chatId, gmailConnectedMessage(exchanged.email), {
      inline_keyboard: [
        [{ text: "打开 Amazon 个人文档设置", url: "https://www.amazon.com/mycd" }],
      ],
    });
    await reply(deps, token, user.chatId, kindlePrompt(exchanged.email));
  }
  return new Response(
    "Gmail connected. Return to Telegram and enter your Kindle address.",
    { headers: { "content-type": "text/plain; charset=utf-8" } },
  );
}

export async function verifyWebhookSecret(
  provided: string | null,
  expected: string | null,
): Promise<boolean> {
  if (!provided || !expected) return false;
  return timingSafeEqual(provided, expected);
}
