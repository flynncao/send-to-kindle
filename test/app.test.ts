import { describe, expect, it } from "vitest";
import { ALLOWED_TYPES_TEXT, SIZE_LIMIT_TEXT } from "../src/copy.ts";
import {
  allMarkups,
  createHarness,
  documentUpdate,
  joinedText,
  startUpdate,
  textUpdate,
} from "./helpers.ts";

function markupHasBotCreation(markups: unknown[]): boolean {
  const raw = JSON.stringify(markups);
  return (
    raw.includes("request_managed_bot") &&
    raw.includes("https://t.me/BotFather") &&
    raw.includes("https://t.me/newbot/")
  );
}

function markupHasGmailConnect(markups: unknown[]): boolean {
  return JSON.stringify(markups).includes("连接 Gmail");
}

describe("Send to Kindle bot", () => {
  it("states allowed formats and 20 MB on first start", async () => {
    const harness = createHarness();
    await harness.send(startUpdate());
    const text = joinedText(harness.telegramSent);
    expect(text).toContain(ALLOWED_TYPES_TEXT);
    expect(text).toContain(SIZE_LIMIT_TEXT);
    expect(text).toContain("EPUB");
    expect(text).toContain("PDF");
    expect(text).toContain("DOCX");
    expect(text).toContain("HTML");
    expect(text).toContain("JPEG");
  });

  it("repeats allowed formats and size for an unsupported file", async () => {
    const harness = createHarness();
    await harness.readyUser();
    await harness.send(
      documentUpdate({ updateId: 2, filename: "notes.zip", size: 1200 }),
    );
    const text = joinedText(harness.telegramSent);
    expect(text).toContain(ALLOWED_TYPES_TEXT);
    expect(text).toContain(SIZE_LIMIT_TEXT);
    expect(text).toContain("重新发送");
    expect(text).not.toBe("接收失败");
    expect(harness.emails).toHaveLength(0);
  });

  it("repeats the 20 MB rule for an oversized file", async () => {
    const harness = createHarness();
    await harness.readyUser();
    await harness.send(
      documentUpdate({
        updateId: 3,
        filename: "book.pdf",
        size: 20 * 1024 * 1024 + 1,
      }),
    );
    const text = joinedText(harness.telegramSent);
    expect(text).toContain(SIZE_LIMIT_TEXT);
    expect(text).toContain(ALLOWED_TYPES_TEXT);
    expect(text).toContain("重新发送");
    expect(harness.emails).toHaveLength(0);
  });

  it("sends EPUB and PDF as Gmail attachments to the Kindle address", async () => {
    const harness = createHarness({
      downloadBytes: new TextEncoder().encode("payload"),
      downloadSize: 7,
    });
    await harness.readyUser();
    await harness.send(
      documentUpdate({ updateId: 4, filename: "story.epub", size: 7 }),
    );
    await harness.send(
      documentUpdate({ updateId: 5, filename: "manual.pdf", size: 7 }),
    );
    expect(harness.emails).toHaveLength(2);
    expect(harness.emails[0]?.to).toBe("reader@kindle.com");
    expect(harness.emails[0]?.filename).toBe("story.epub");
    expect(harness.emails[0]?.from).toBe("reader@gmail.com");
    expect(harness.emails[0]?.mime).toContain("Content-Disposition: attachment;");
    expect(harness.emails[0]?.mime).toContain('filename="story.epub"');
    expect(harness.emails[0]?.mime).toContain("To: reader@kindle.com");
    expect(harness.emails[1]?.filename).toBe("manual.pdf");
    expect(harness.emails[1]?.mime).toContain('filename="manual.pdf"');
    expect(harness.emails[1]?.mime).toContain("To: reader@kindle.com");
    expect(joinedText(harness.telegramSent)).toContain("已发送");
  });

  it("increases cumulative size after a second successful send", async () => {
    const harness = createHarness({ downloadSize: 100, downloadBytes: new Uint8Array(100) });
    await harness.readyUser();
    await harness.send(
      documentUpdate({ updateId: 6, filename: "one.epub", size: 100 }),
    );
    await harness.send(
      documentUpdate({ updateId: 7, filename: "two.pdf", size: 100 }),
    );
    const user = await harness.store.getUser(42);
    expect(user?.cumulativeCount).toBe(2);
    expect(user?.cumulativeBytes).toBe(200);
    expect(joinedText(harness.telegramSent)).toContain("累计 2 个文件");
  });

  it("resets the cumulative counter when the user sends 已清理", async () => {
    const harness = createHarness({ downloadSize: 50, downloadBytes: new Uint8Array(50) });
    await harness.readyUser();
    await harness.send(
      documentUpdate({ updateId: 8, filename: "one.txt", size: 50 }),
    );
    await harness.send(textUpdate("已清理", 9));
    const user = await harness.store.getUser(42);
    expect(user?.cumulativeBytes).toBe(0);
    expect(user?.cumulativeCount).toBe(0);
    expect(joinedText(harness.telegramSent)).toContain("累计计数已清零");
  });

  it("does not send email when the message has no attachment", async () => {
    const harness = createHarness();
    await harness.readyUser();
    await harness.send(textUpdate("hello", 10));
    expect(harness.emails).toHaveLength(0);
    expect(joinedText(harness.telegramSent)).toContain("没有文件");
    expect(joinedText(harness.telegramSent)).toContain(SIZE_LIMIT_TEXT);
  });

  it("does not record a failed send as delivered and tells the user it failed", async () => {
    const harness = createHarness({
      downloadSize: 12,
      downloadBytes: new Uint8Array(12),
      gmailResult: {
        ok: false,
        retryable: false,
        code: "mailbox_full",
        detail: "Gmail HTTP 403",
      },
    });
    await harness.readyUser();
    await harness.send(
      documentUpdate({ updateId: 11, filename: "book.epub", size: 12 }),
    );
    const delivered = await harness.store.listDelivered(42);
    const user = await harness.store.getUser(42);
    expect(delivered).toHaveLength(0);
    expect(user?.cumulativeCount).toBe(0);
    expect(harness.store.sent.some((row) => row.status === "failed")).toBe(true);
    const text = joinedText(harness.telegramSent);
    expect(text).toContain("发送失败");
    expect(text).toContain("没有记为已送达");
    expect(text).not.toContain("已发送「book.epub」");
  });

  it("reaches bot creation and Gmail connect from Telegram buttons", async () => {
    const harness = createHarness();
    await harness.send(startUpdate(12));
    const markups = allMarkups(harness.telegramSent);
    expect(markupHasBotCreation(markups)).toBe(true);
    expect(markupHasGmailConnect(markups)).toBe(true);
    expect(JSON.stringify(markups)).not.toContain("粘贴 Telegram bot token");
  });
});
