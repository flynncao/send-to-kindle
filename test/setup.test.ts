import { describe, expect, it } from "vitest";
import { handleTelegramUpdate } from "../src/app.ts";
import { handleFetch } from "../src/http.ts";
import { BOTFATHER_ONE_CLICK_URL } from "../src/pages.ts";
import {
  allMarkups,
  createHarness,
  joinedText,
  startUpdate,
  textUpdate,
} from "./helpers.ts";

async function getSetup(
  harness: ReturnType<typeof createHarness>,
  path = "/setup",
) {
  return handleFetch(
    new Request(`https://example.test${path}`),
    harness.deps,
    {},
    () => {},
  );
}

async function postForm(
  harness: ReturnType<typeof createHarness>,
  path: string,
  fields: Record<string, string>,
) {
  return handleFetch(
    new Request(`https://example.test${path}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields),
    }),
    harness.deps,
    {},
    () => {},
  );
}

describe("setup page", () => {
  it("does not show or require a setup key", async () => {
    const harness = createHarness();
    harness.store.settings.managerToken = null;
    harness.store.settings.managerUsername = null;
    const page = await getSetup(harness);
    const html = await page.text();
    expect(html).not.toContain("设置密钥");
    expect(html).not.toContain("setup_key");
    expect(html).not.toContain("SETUP_SECRET");

    const google = await postForm(harness, "/setup/google", {
      client_id: "new-id",
      client_secret: "new-secret",
    });
    expect(google.status).toBe(303);
    expect(harness.store.settings.googleClientId).toBe("new-id");
    expect(harness.store.settings.googleClientSecret).toBe("new-secret");
  });

  it("offers one-click BotFather creation and hides token paste until failure", async () => {
    const harness = createHarness();
    harness.store.settings.managerToken = null;
    harness.store.settings.managerUsername = null;
    const first = await (await getSetup(harness)).text();
    expect(first).toContain("一键创建机器人");
    expect(first).toContain(BOTFATHER_ONE_CLICK_URL);
    expect(first).not.toContain('name="token"');

    const fallback = await (await getSetup(harness, "/setup?fallback=token")).text();
    expect(fallback).toContain('name="token"');
    expect(fallback).toContain("保存并连接机器人");
  });

  it("accepts a pasted token after one-click failure and continues setup", async () => {
    const harness = createHarness();
    harness.store.settings.managerToken = null;
    harness.store.settings.managerUsername = null;
    const response = await postForm(harness, "/setup/bot", {
      token: "pasted-bot-token",
    });
    expect(response.status).toBe(303);
    expect(harness.store.settings.managerToken).toBe("pasted-bot-token");
    expect(harness.store.settings.managerUsername).toBe("send_to_kindle_bot");
  });
});

describe("Telegram bot creation", () => {
  it("offers one-click creation on first start and hides token paste", async () => {
    const harness = createHarness();
    await harness.send(startUpdate(20));
    const raw = JSON.stringify(allMarkups(harness.telegramSent));
    expect(raw).toContain("request_managed_bot");
    expect(raw).toContain("https://t.me/BotFather");
    expect(raw).toContain("一键创建失败");
    expect(raw).not.toContain("粘贴 Telegram bot token");
    expect(joinedText(harness.telegramSent)).not.toContain("设置密钥");
  });

  it("shows token paste only after one-click failure and continues setup", async () => {
    const harness = createHarness();
    await harness.send(startUpdate(21));
    await harness.send(textUpdate("一键创建失败", 22));
    expect(joinedText(harness.telegramSent)).toContain("请把 BotFather 发给你的 Telegram bot token");

    await harness.send(textUpdate("pasted-user-token", 23));
    const user = await harness.store.getUser(42);
    expect(user?.botToken).toBe("pasted-user-token");
    expect(user?.awaiting).toBe("none");
    expect(joinedText(harness.telegramSent)).toContain("连接 Gmail");
  });
});

describe("per-user managed bots", () => {
  it("does not let a second user's managed bot replace the first user's bot", async () => {
    const harness = createHarness();
    const managerBot = {
      role: "manager" as const,
      token: "manager-token",
      ownerUserId: null,
      botKey: "manager",
    };

    await handleTelegramUpdate(harness.deps, managerBot, {
      update_id: 100,
      managed_bot: {
        user: { id: 42, first_name: "One" },
        bot: { id: 1001, is_bot: true, username: "one_bot" },
      },
    });
    await handleTelegramUpdate(harness.deps, managerBot, {
      update_id: 101,
      managed_bot: {
        user: { id: 99, first_name: "Two" },
        bot: { id: 1002, is_bot: true, username: "two_bot" },
      },
    });

    const first = await harness.store.getUser(42);
    const second = await harness.store.getUser(99);
    expect(first?.botToken).toBe("managed-1001");
    expect(second?.botToken).toBe("managed-1002");
    expect(harness.store.settings.managerToken).toBe("manager-token");
  });
});
