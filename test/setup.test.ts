import { describe, expect, it } from "vitest";
import { handleTelegramUpdate } from "../src/app.ts";
import { handleFetch } from "../src/http.ts";
import { createHarness } from "./helpers.ts";

async function postForm(
  harness: ReturnType<typeof createHarness>,
  path: string,
  fields: Record<string, string>,
) {
  const body = new URLSearchParams(fields);
  return handleFetch(
    new Request(`https://example.test${path}`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    }),
    harness.deps,
    {},
    () => {},
  );
}

describe("setup write protection", () => {
  it("rejects unauthenticated bot and Google setup writes", async () => {
    const harness = createHarness();
    harness.store.settings.managerToken = "original-manager";
    harness.store.settings.googleClientSecret = "original-google";

    const botResponse = await postForm(harness, "/setup/bot", {
      token: "attacker-bot-token",
    });
    const googleResponse = await postForm(harness, "/setup/google", {
      client_id: "attacker-id",
      client_secret: "attacker-secret",
    });

    expect(botResponse.status).toBe(401);
    expect(googleResponse.status).toBe(401);
    expect(harness.store.settings.managerToken).toBe("original-manager");
    expect(harness.store.settings.googleClientSecret).toBe("original-google");
  });

  it("rejects a wrong setup key and keeps the stored secrets", async () => {
    const harness = createHarness();
    harness.store.settings.managerToken = "original-manager";
    harness.store.settings.googleClientSecret = "original-google";

    const botResponse = await postForm(harness, "/setup/bot", {
      setup_key: "wrong-key",
      token: "attacker-bot-token",
    });
    const googleResponse = await postForm(harness, "/setup/google", {
      setup_key: "wrong-key",
      client_id: "attacker-id",
      client_secret: "attacker-secret",
    });

    expect(botResponse.status).toBe(401);
    expect(googleResponse.status).toBe(401);
    expect(harness.store.settings.managerToken).toBe("original-manager");
    expect(harness.store.settings.googleClientSecret).toBe("original-google");
  });

  it("accepts a matching setup key for Google setup writes", async () => {
    const harness = createHarness();
    const response = await postForm(harness, "/setup/google", {
      setup_key: "setup-secret",
      client_id: "new-id",
      client_secret: "new-secret",
    });
    expect(response.status).toBe(303);
    expect(harness.store.settings.googleClientId).toBe("new-id");
    expect(harness.store.settings.googleClientSecret).toBe("new-secret");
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
