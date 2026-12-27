import { buildMimeMessage } from "./mime.ts";
import type { GmailSendResult, OutboundEmail, SendFailureCode } from "./types.ts";

export type GmailClient = {
  send(refreshToken: string, email: OutboundEmail): Promise<GmailSendResult>;
  exchangeCode(code: string, redirectUri: string): Promise<{
    refreshToken: string;
    email: string;
  }>;
};

export function classifyGmailError(status: number, body: string): GmailSendResult {
  const text = body.toLowerCase();
  let code: SendFailureCode = "unknown";
  let retryable = false;
  if (status === 401 || status === 403 || text.includes("invalid_grant")) {
    code = "gmail_auth";
  } else if (text.includes("mailbox full") || text.includes("quota")) {
    code = "mailbox_full";
  } else if (
    status === 400 &&
    (text.includes("invalid") || text.includes("recipient"))
  ) {
    code = "kindle_rejected";
  } else if (status === 413 || text.includes("too large")) {
    code = "too_large";
  } else if (status >= 500 || status === 429) {
    code = "temporary";
    retryable = true;
  }
  return { ok: false, retryable, code, detail: `Gmail HTTP ${status}` };
}

export function createGmailClient(opts: {
  clientId: string;
  clientSecret: string;
  fetchImpl?: typeof fetch;
}): GmailClient {
  const fetchImpl = opts.fetchImpl ?? fetch;

  async function refreshAccessToken(refreshToken: string): Promise<string> {
    const body = new URLSearchParams({
      client_id: opts.clientId,
      client_secret: opts.clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    });
    const response = await fetchImpl("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
    const json = (await response.json()) as { access_token?: string; error?: string };
    if (!response.ok || !json.access_token) {
      throw new Error(json.error ?? `token refresh failed: ${response.status}`);
    }
    return json.access_token;
  }

  return {
    async send(refreshToken, email) {
      try {
        const accessToken = await refreshAccessToken(refreshToken);
        const mime = buildMimeMessage(email);
        const response = await fetchImpl(
          "https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=media",
          {
            method: "POST",
            headers: {
              authorization: `Bearer ${accessToken}`,
              "content-type": "message/rfc822",
            },
            body: mime,
          },
        );
        const text = await response.text();
        if (!response.ok) return classifyGmailError(response.status, text);
        const json = JSON.parse(text) as { id?: string };
        if (!json.id) {
          return {
            ok: false,
            retryable: true,
            code: "temporary",
            detail: "Gmail accepted no message id",
          };
        }
        return { ok: true, id: json.id };
      } catch (error) {
        const detail = error instanceof Error ? error.message : "gmail send failed";
        if (detail.includes("invalid_grant")) {
          return { ok: false, retryable: false, code: "gmail_auth", detail };
        }
        return { ok: false, retryable: true, code: "temporary", detail };
      }
    },

    async exchangeCode(code, redirectUri) {
      const body = new URLSearchParams({
        client_id: opts.clientId,
        client_secret: opts.clientSecret,
        code,
        grant_type: "authorization_code",
        redirect_uri: redirectUri,
      });
      const tokenResponse = await fetchImpl("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body,
      });
      const tokenJson = (await tokenResponse.json()) as {
        refresh_token?: string;
        access_token?: string;
        error?: string;
      };
      if (!tokenResponse.ok || !tokenJson.access_token || !tokenJson.refresh_token) {
        throw new Error(tokenJson.error ?? "oauth exchange failed");
      }
      const profileResponse = await fetchImpl(
        "https://www.googleapis.com/oauth2/v2/userinfo",
        { headers: { authorization: `Bearer ${tokenJson.access_token}` } },
      );
      const profile = (await profileResponse.json()) as { email?: string };
      if (!profile.email) throw new Error("gmail address missing");
      return { refreshToken: tokenJson.refresh_token, email: profile.email };
    },
  };
}

export function gmailAuthUrl(opts: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", opts.clientId);
  url.searchParams.set("redirect_uri", opts.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set(
    "scope",
    "https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/userinfo.email",
  );
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("state", opts.state);
  return url.toString();
}
