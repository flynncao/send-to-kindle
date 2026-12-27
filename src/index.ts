import { retryQueued, type AppDeps } from "./app.ts";
import { createD1Store, ensureSchema } from "./d1-store.ts";
import { createGmailClient } from "./gmail.ts";
import { handleFetch, type HttpEnv } from "./http.ts";
import { createTelegramClient } from "./telegram.ts";

type WorkerEnv = Env & HttpEnv;

function publicUrlFrom(request: Request): string {
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

async function depsFor(
  publicUrl: string,
  env: WorkerEnv,
): Promise<AppDeps> {
  await ensureSchema(env.DB);
  const store = createD1Store(env.DB);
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
    envTelegramBotToken: env.TELEGRAM_BOT_TOKEN,
    envSetupSecret: env.SETUP_SECRET,
  };
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
    const deps = await depsFor(publicUrlFrom(request), env);
    return handleFetch(request, deps, env, (promise) => {
      ctx.waitUntil(promise);
    });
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
      envTelegramBotToken: env.TELEGRAM_BOT_TOKEN,
      envSetupSecret: env.SETUP_SECRET,
    };
    ctx.waitUntil(retryQueued(deps));
  },
} satisfies ExportedHandler<WorkerEnv>;
