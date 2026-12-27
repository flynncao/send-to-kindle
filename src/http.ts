import {
  bootstrapFromEnv,
  handleGmailCallback,
  handleTelegramUpdate,
  registerBot,
  setupWriteAllowed,
  verifyWebhookSecret,
  type AppDeps,
  type BotContext,
} from "./app.ts";
import { gmailAuthUrl } from "./gmail.ts";
import { setupPage } from "./pages.ts";
import type { TelegramUpdate } from "./types.ts";

export type HttpEnv = {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  TELEGRAM_BOT_TOKEN?: string;
  SETUP_SECRET?: string;
};

async function readForm(request: Request): Promise<URLSearchParams> {
  return new URLSearchParams(await request.text());
}

function setupKeyFrom(request: Request, form?: URLSearchParams): string | null {
  const header = request.headers.get("X-Setup-Key");
  if (header) return header;
  const url = new URL(request.url);
  const query = url.searchParams.get("key");
  if (query) return query;
  return form?.get("setup_key")?.trim() || null;
}

export async function handleFetch(
  request: Request,
  deps: AppDeps,
  env: HttpEnv,
  waitUntil: (promise: Promise<unknown>) => void,
): Promise<Response> {
  const url = new URL(request.url);
  await bootstrapFromEnv(deps);

  if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/setup")) {
    const settings = await deps.store.getSettings();
    const setupComplete = Boolean(
      settings.managerToken &&
        (settings.googleClientId ?? env.GOOGLE_CLIENT_ID) &&
        (settings.googleClientSecret ?? env.GOOGLE_CLIENT_SECRET),
    );
    const html = setupPage({
      publicUrl: deps.publicUrl,
      managerReady: Boolean(settings.managerToken),
      googleReady: Boolean(
        (settings.googleClientId ?? env.GOOGLE_CLIENT_ID) &&
          (settings.googleClientSecret ?? env.GOOGLE_CLIENT_SECRET),
      ),
      managerUsername: settings.managerUsername,
      setupKeyVisible:
        !env.SETUP_SECRET && !setupComplete ? settings.setupSecret : null,
      setupLocked: setupComplete,
    });
    return new Response(html, {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }

  if (request.method === "POST" && url.pathname === "/setup/bot") {
    const form = await readForm(request);
    if (!(await setupWriteAllowed(deps, setupKeyFrom(request, form)))) {
      return new Response("unauthorized", { status: 401 });
    }
    const token = form.get("token")?.trim() ?? "";
    if (!token) return new Response("Missing token", { status: 400 });
    try {
      await registerBot(deps, "manager", token);
    } catch (error) {
      const message = error instanceof Error ? error.message : "bot setup failed";
      return new Response(message, { status: 400 });
    }
    return Response.redirect(`${deps.publicUrl}/setup`, 303);
  }

  if (request.method === "POST" && url.pathname === "/setup/google") {
    const form = await readForm(request);
    if (!(await setupWriteAllowed(deps, setupKeyFrom(request, form)))) {
      return new Response("unauthorized", { status: 401 });
    }
    const clientId = form.get("client_id")?.trim() ?? "";
    const clientSecret = form.get("client_secret")?.trim() ?? "";
    if (!clientId || !clientSecret) {
      return new Response("Missing Google OAuth client", { status: 400 });
    }
    await deps.store.saveSettings({
      googleClientId: clientId,
      googleClientSecret: clientSecret,
    });
    return Response.redirect(`${deps.publicUrl}/setup`, 303);
  }

  if (request.method === "GET" && url.pathname === "/oauth/gmail/start") {
    const userId = Number(url.searchParams.get("uid") ?? "");
    if (!userId) return new Response("Missing user", { status: 400 });
    const settings = await deps.store.getSettings();
    const clientId = settings.googleClientId ?? env.GOOGLE_CLIENT_ID;
    if (!clientId) return Response.redirect(`${deps.publicUrl}/setup`, 302);
    const state = crypto.randomUUID();
    await deps.store.saveOauthState(state, userId);
    return Response.redirect(
      gmailAuthUrl({
        clientId,
        redirectUri: `${deps.publicUrl}/oauth/gmail/callback`,
        state,
      }),
      302,
    );
  }

  if (request.method === "GET" && url.pathname === "/oauth/gmail/callback") {
    return handleGmailCallback(deps, url);
  }

  if (request.method === "POST" && url.pathname === "/telegram/manager") {
    const settings = await deps.store.getSettings();
    const provided = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
    if (!(await verifyWebhookSecret(provided, settings.managerWebhookSecret))) {
      return new Response("unauthorized", { status: 401 });
    }
    if (!settings.managerToken) return new Response("manager bot missing", { status: 503 });
    const bot: BotContext = {
      role: "manager",
      token: settings.managerToken,
      ownerUserId: null,
      botKey: "manager",
    };
    const update = (await request.json()) as TelegramUpdate;
    waitUntil(
      handleTelegramUpdate(deps, bot, update).catch((error) => {
        console.error(
          JSON.stringify({
            message: "telegram update failed",
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      }),
    );
    return new Response("ok");
  }

  const userWebhook = url.pathname.match(/^\/telegram\/user\/(\d+)$/);
  if (request.method === "POST" && userWebhook) {
    const ownerUserId = Number(userWebhook[1]);
    const user = await deps.store.getUser(ownerUserId);
    const provided = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
    if (!user?.botToken || !(await verifyWebhookSecret(provided, user.botWebhookSecret))) {
      return new Response("unauthorized", { status: 401 });
    }
    const bot: BotContext = {
      role: "working",
      token: user.botToken,
      ownerUserId,
      botKey: `user:${ownerUserId}`,
    };
    const update = (await request.json()) as TelegramUpdate;
    waitUntil(
      handleTelegramUpdate(deps, bot, update).catch((error) => {
        console.error(
          JSON.stringify({
            message: "telegram update failed",
            error: error instanceof Error ? error.message : String(error),
          }),
        );
      }),
    );
    return new Response("ok");
  }

  return new Response("Not found", { status: 404 });
}
