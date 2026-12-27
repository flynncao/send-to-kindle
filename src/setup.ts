import type { BotRole, SetupStep, UserRecord } from "./types.ts";

export function currentSetupStep(
  user: UserRecord | null,
  workingBotReady: boolean,
): SetupStep {
  if (!workingBotReady) return "need_bot";
  if (!user?.gmailRefreshToken || !user.gmailAddress) return "need_gmail";
  if (!user.kindleAddress) return "need_kindle";
  return "ready";
}

export function stepLabel(step: SetupStep): string {
  switch (step) {
    case "need_bot":
      return "创建或连接 Telegram 机器人";
    case "need_gmail":
      return "连接 Gmail";
    case "need_kindle":
      return "填写 Kindle 邮箱";
    case "ready":
      return "已完成";
  }
}

export type ReplyMarkup = {
  keyboard?: Array<Array<Record<string, unknown>>>;
  inline_keyboard?: Array<Array<Record<string, unknown>>>;
  resize_keyboard?: boolean;
  one_time_keyboard?: boolean;
};

export function setupKeyboard(opts: {
  step: SetupStep;
  botRole?: BotRole;
  managerUsername: string | null;
  gmailConnectUrl: string | null;
  showTokenFallback?: boolean;
}): { reply?: ReplyMarkup; inline?: ReplyMarkup } {
  const inlineRows: Array<Array<Record<string, unknown>>> = [];
  const replyRows: Array<Array<Record<string, unknown>>> = [];

  replyRows.push([
    {
      text: "创建我的机器人",
      request_managed_bot: {
        request_id: 1,
        suggested_name: "Send to Kindle",
        suggested_username: "send_to_kindle_bot",
      },
    },
  ]);
  replyRows.push([{ text: "一键创建失败" }]);
  if (opts.showTokenFallback) {
    replyRows.push([{ text: "粘贴 Telegram bot token" }]);
  }
  inlineRows.push([
    { text: "打开 BotFather", url: "https://t.me/BotFather?start=newbot" },
  ]);
  inlineRows.push([
    {
      text: "一键创建机器人",
      url: opts.managerUsername
        ? `https://t.me/newbot/${opts.managerUsername}/send_to_kindle_bot?name=Send+to+Kindle`
        : "https://t.me/BotFather?start=newbot",
    },
  ]);

  if (opts.gmailConnectUrl) {
    inlineRows.push([{ text: "连接 Gmail", url: opts.gmailConnectUrl }]);
  }

  if (opts.step === "need_kindle") {
    inlineRows.push([
      {
        text: "打开 Amazon 个人文档设置",
        url: "https://www.amazon.com/mycd",
      },
    ]);
  }

  return {
    reply:
      replyRows.length > 0
        ? { keyboard: replyRows, resize_keyboard: true }
        : undefined,
    inline:
      inlineRows.length > 0 ? { inline_keyboard: inlineRows } : undefined,
  };
}

export function keyboardHasBotCreation(markup: {
  reply?: ReplyMarkup;
  inline?: ReplyMarkup;
}): boolean {
  const replyButtons = markup.reply?.keyboard?.flat() ?? [];
  const inlineButtons = markup.inline?.inline_keyboard?.flat() ?? [];
  const hasRequest = replyButtons.some((button) => "request_managed_bot" in button);
  const hasBotFather = inlineButtons.some(
    (button) =>
      typeof button.url === "string" && button.url.startsWith("https://t.me/BotFather"),
  );
  const hasNewbot = inlineButtons.some(
    (button) =>
      typeof button.url === "string" && button.url.startsWith("https://t.me/newbot/"),
  );
  return hasRequest && hasBotFather && hasNewbot;
}

export function keyboardHasGmailConnect(markup: {
  inline?: ReplyMarkup;
}): boolean {
  const inlineButtons = markup.inline?.inline_keyboard?.flat() ?? [];
  return inlineButtons.some((button) => button.text === "连接 Gmail");
}
