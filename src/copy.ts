import { ALLOWED_EXTENSIONS, MAX_FILE_BYTES } from "./types.ts";

export const ALLOWED_TYPES_TEXT =
  "EPUB, PDF, DOC, DOCX, TXT, RTF, HTML, HTM, JPEG, JPG, PNG, GIF, BMP";

export const SIZE_LIMIT_TEXT = "20 MB";

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function fileRulesReminder(): string {
  return [
    `可以发送的文件类型：${ALLOWED_TYPES_TEXT}。`,
    `大小上限：${SIZE_LIMIT_TEXT}。`,
    "这是当前发送路径实际能收下的上限。",
  ].join("\n");
}

export function firstStartMessage(): string {
  return [
    "欢迎使用 Send to Kindle。",
    "设置完成后，把电子书文件发给我就行。我会用你自己的 Gmail，把文件作为附件发到你的 Kindle 邮箱。",
    "",
    fileRulesReminder(),
    "",
    "设置分三步，点下面的按钮即可：",
    "1. 创建或连接 Telegram 机器人",
    "2. 连接 Gmail",
    "3. 填写 Kindle 邮箱",
  ].join("\n");
}

export function setupFinishedMessage(): string {
  return [
    "设置完成。现在可以把文件发给我。",
    "",
    fileRulesReminder(),
  ].join("\n");
}

export function unsupportedFormatMessage(filename: string): string {
  return [
    `无法发送「${filename}」。这个文件类型不在支持列表里。`,
    fileRulesReminder(),
    "你可以改用支持的类型后重新发送。",
  ].join("\n");
}

export function tooLargeMessage(filename: string, sizeBytes: number): string {
  return [
    `无法发送「${filename}」。文件大小是 ${formatBytes(sizeBytes)}，超过了 ${SIZE_LIMIT_TEXT}。`,
    fileRulesReminder(),
    "你可以换成不超过上限的文件后重新发送。",
  ].join("\n");
}

export function noAttachmentMessage(): string {
  return [
    "这条消息里没有文件，所以没有发送邮件。",
    fileRulesReminder(),
    "请直接把文件发给我。",
  ].join("\n");
}

export function sentMessage(opts: {
  filename: string;
  sizeBytes: number;
  cumulativeBytes: number;
  cumulativeCount: number;
}): string {
  return [
    `已发送「${opts.filename}」。`,
    `这个文件大小：${formatBytes(opts.sizeBytes)}。`,
    `自上次清理以来，累计 ${opts.cumulativeCount} 个文件，共 ${formatBytes(opts.cumulativeBytes)}。`,
  ].join("\n");
}

export function queuedForSpaceMessage(opts: {
  filename: string;
  sizeBytes: number;
  remainingBytes: number;
}): string {
  return [
    `「${opts.filename}」大小是 ${formatBytes(opts.sizeBytes)}，按当前估算剩余空间 ${formatBytes(opts.remainingBytes)} 放不下。`,
    "文件已加入等待队列，没有发送。",
    "请在 Kindle 上删除一些书，然后发送「已清理」。清理后我会继续发送队列里的文件。",
  ].join("\n");
}

export function cleanedMessage(): string {
  return [
    "已收到「已清理」。累计计数已清零。",
    "如果你知道 Kindle 当前剩余空间，可以发送例如「剩余空间 800MB」。",
    "队列里等待空间的文件，我会接着尝试发送。",
  ].join("\n");
}

export function remainingSpaceSavedMessage(bytes: number): string {
  return `已记下剩余空间基线：${formatBytes(bytes)}。之后会按累计发送量估算是否放得下。`;
}

export function failedSendMessage(code: string, detail: string): string {
  const advice: Record<string, string> = {
    mailbox_full: "发件 Gmail 邮箱已满。请清理 Gmail 空间后重新发送。",
    kindle_rejected:
      "Kindle 邮箱被拒绝或地址不对。请核对 Kindle 邮箱，并确认这个 Gmail 已加入 Amazon 的已批准个人文档发件人列表，然后重新发送。",
    too_large: `附件过大。${fileRulesReminder()} 你可以重新发送。`,
    unsupported: `文件格式不支持。${fileRulesReminder()} 你可以重新发送。`,
    gmail_auth: "Gmail 授权已失效。请重新连接 Gmail，然后重新发送。",
    temporary: "服务或上游暂时失败，我会自动重试。你也可以稍后重新发送。",
    unknown: "发送失败。请稍后重新发送。",
  };
  return [`发送失败，文件没有记为已送达。`, advice[code] ?? advice.unknown, detail]
    .filter(Boolean)
    .join("\n");
}

export function retryingMessage(filename: string): string {
  return `「${filename}」这次没有发出去。服务或上游暂时失败，我会自动重试。发送成功前不会记为已送达。`;
}

export function kindlePrompt(gmailAddress: string | null): string {
  const sender = gmailAddress ?? "你刚刚连接的 Gmail";
  return [
    "请发送你的 Kindle 邮箱，例如 name@kindle.com。",
    `发送前，请把发件人 ${sender} 加到 Amazon 的已批准个人文档发件人列表。`,
    "打开 https://www.amazon.com/mycd ，进入 Preferences，再打开 Personal Document Settings，在 Approved Personal Document E-mail List 里添加这个 Gmail。",
    "说明见 https://www.amazon.com/gp/help/customer/display.html?nodeId=GX9XLEVV8G4DB28H 。",
  ].join("\n");
}

export function gmailConnectedMessage(gmailAddress: string): string {
  return `Gmail 已连接：${gmailAddress}。\n\n${kindlePrompt(gmailAddress)}`;
}

export function botReadyMessage(username: string | null): string {
  const name = username ? `@${username}` : "你的机器人";
  return `机器人已连接：${name}。下一步请连接 Gmail。`;
}

export function pasteTokenPrompt(): string {
  return "一键创建没有完成。请把 BotFather 发给你的 Telegram bot token 粘贴到这个对话里。token 只保存在你自己的服务中。";
}

export function needSetupMessage(step: string): string {
  return `还没完成设置。当前步骤：${step}。请先点按钮完成设置，再发送文件。`;
}

export function invalidKindleMessage(): string {
  return "这不像 Kindle 邮箱。请发送类似 name@kindle.com 或 name@free.kindle.com 的地址。";
}

export function assertCopyListsRequiredTypes(): void {
  for (const ext of ALLOWED_EXTENSIONS) {
    if (!ALLOWED_TYPES_TEXT.toLowerCase().includes(ext)) {
      throw new Error(`missing type ${ext}`);
    }
  }
  if (!fileRulesReminder().includes(SIZE_LIMIT_TEXT)) {
    throw new Error("missing size limit");
  }
  if (MAX_FILE_BYTES !== 20 * 1024 * 1024) {
    throw new Error("size limit drifted");
  }
}
