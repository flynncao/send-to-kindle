import { handleGmailCallback, handleTelegramUpdate, registerBot, retryQueued, verifyWebhookSecret, type AppDeps } from "./app.ts";
import { createD1Store, ensureSchema } from "./d1-store.ts";
import { createGmailClient, gmailAuthUrl } from "./gmail.ts";
import { setupPage } from "./pages.ts";
import { createTelegramClient } from "./telegram.ts";
import type { BotRole, TelegramUpdate } from "./types.ts";

type WorkerEnv = Env & {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
};

function publicUrlFrom(request: Request): string {
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

async function depsFor(request: Request, env: WorkerEnv): Promise<AppDeps> {
  await ensureSchema(env.DB);
  const store = createD1Store(env.DB);
  const publicUrl = publicUrlFrom(request);
  await store.saveSettings({ publicUrl });
  return {
    store,
    telegram: createTelegramClient(),
    gmailFor: (clientId, clientSecret) =>
      createGmailClient({ clientId, clientSecret }),
    now: () => new Date(),
    publicUrl,
    envGoogleClientId: env.GOOGLE_CLIENT_ID,
    envGoogleClientSecret: env.GOOGLE_CLIENT_SECRET,
  };
}

async function readForm(request: Request): Promise<URLSearchParams> {
  const text = await request.text();
  return new URLSearchParams(text);
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const deps = await depsFor(request, env);

    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/setup")) {
      const settings = await deps.store.getSettings();
      const html = setupPage({
        publicUrl: deps.publicUrl,
        managerReady: Boolean(settings.managerToken),
        googleReady: Boolean(
          (settings.googleClientId ?? env.GOOGLE_CLIENT_ID) &&
            (settings.googleClientSecret ?? env.GOOGLE_CLIENT_SECRET),
        ),
        managerUsername: settings.managerUsername,
      });
      return new Response(html, {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }

    if (request.method === "POST" && url.pathname === "/setup/bot") {
      const form = await readForm(request);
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

    if (
      request.method === "POST" &&
      (url.pathname === "/telegram/manager" || url.pathname === "/telegram/working")
    ) {
      const role: BotRole =
        url.pathname === "/telegram/manager" ? "manager" : "working";
      const settings = await deps.store.getSettings();
      const expected =
        role === "manager"
          ? settings.managerWebhookSecret
          : settings.workingWebhookSecret;
      const provided = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
      if (!(await verifyWebhookSecret(provided, expected))) {
        return new Response("unauthorized", { status: 401 });
      }
      const update = (await request.json()) as TelegramUpdate;
      ctx.waitUntil(
        handleTelegramUpdate(deps, role, update).catch((error) => {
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
  },

  async scheduled(
    _controller: ScheduledController,
    env: WorkerEnv,
    ctx: ExecutionContext,
  ): Promise<void> {
    await ensureSchema(env.DB);
    const store = createD1Store(env.DB);
    const settings = await store.getSettings();
    const deps: AppDeps = {
      store,
      telegram: createTelegramClient(),
      gmailFor: (clientId, clientSecret) =>
        createGmailClient({ clientId, clientSecret }),
      now: () => new Date(),
      publicUrl: settings.publicUrl ?? "https://localhost",
      envGoogleClientId: env.GOOGLE_CLIENT_ID,
      envGoogleClientSecret: env.GOOGLE_CLIENT_SECRET,
    };
    ctx.waitUntil(retryQueued(deps));
  },
} satisfies ExportedHandler<WorkerEnv>;
