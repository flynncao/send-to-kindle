function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function setupPage(opts: {
  publicUrl: string;
  managerReady: boolean;
  googleReady: boolean;
  managerUsername: string | null;
  setupKeyVisible: string | null;
  setupLocked: boolean;
}): string {
  const botStatus = opts.managerReady
    ? `已连接${opts.managerUsername ? ` @${escapeHtml(opts.managerUsername)}` : ""}`
    : "尚未连接";
  const googleStatus = opts.googleReady ? "已保存" : "尚未保存";
  const keyField = opts.setupKeyVisible
    ? `<input type="hidden" name="setup_key" value="${escapeHtml(opts.setupKeyVisible)}">`
    : `<label>设置密钥
        <input name="setup_key" autocomplete="off" required>
      </label>`;
  const keyNotice = opts.setupKeyVisible
    ? `<p>这是本次部署的设置密钥。请保存，之后改配置时需要它。设置完成前，先打开这个页面的人可以完成首次配置，所以部署后请立刻打开本页。</p>
       <p>设置密钥：<code>${escapeHtml(opts.setupKeyVisible)}</code></p>`
    : `<p>改配置需要设置密钥。部署时如果填写了 SETUP_SECRET，就用那个值。</p>`;

  const botCard = opts.managerReady
    ? `<div class="card">
    <h2>Telegram 管理机器人</h2>
    <p>状态：${botStatus}</p>
    <p>用户在 Telegram 里点按钮创建自己的机器人，不必再复制 token。</p>
  </div>`
    : `<div class="card">
    <h2>还差一步：Telegram 管理机器人</h2>
    <p>状态：${botStatus}</p>
    <p>Telegram 不能在没有 BotFather 的情况下创建第一个机器人。这一步每个部署只做一次。</p>
    <ol>
      <li>打开 BotFather，发送 /newbot，按提示创建。</li>
      <li>把 BotFather 给出的 token 贴到下面。</li>
    </ol>
    <p><a class="button" href="https://t.me/BotFather">打开 BotFather</a></p>
    <form method="post" action="/setup/bot">
      ${keyField}
      <label>BotFather token
        <input name="token" autocomplete="off" required>
      </label>
      <button type="submit">保存并连接机器人</button>
    </form>
  </div>`;

  const googleCard = opts.googleReady
    ? `<div class="card">
    <h2>Gmail 授权</h2>
    <p>状态：${googleStatus}</p>
    <p>用户在 Telegram 里只需点“连接 Gmail”。</p>
  </div>`
    : `<div class="card">
    <h2>还差一步：Gmail 授权客户端</h2>
    <p>状态：${googleStatus}</p>
    <p>Google 要求每个回调地址单独登记，而且客户端密钥不能放进公开仓库。这个 Worker 的地址是部署后才生成的，所以这一步不能预先做成一键。</p>
    <ol>
      <li>打开 Google Cloud 凭据页，创建 OAuth 客户端，类型选 Web。</li>
      <li>把下面这个地址加到已授权的重定向 URI。</li>
      <li>启用 Gmail API。</li>
      <li>把客户端 ID 和密钥贴到下面。</li>
    </ol>
    <p><code>${opts.publicUrl}/oauth/gmail/callback</code></p>
    <p><a class="button" href="https://console.cloud.google.com/apis/credentials">打开 Google Cloud 凭据页</a></p>
    <form method="post" action="/setup/google">
      ${keyField}
      <label>Client ID
        <input name="client_id" required>
      </label>
      <label>Client secret
        <input name="client_secret" required>
      </label>
      <button type="submit">保存 Gmail 授权配置</button>
    </form>
  </div>`;

  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Send to Kindle 设置</title>
  <style>
    body { font-family: sans-serif; max-width: 42rem; margin: 2rem auto; padding: 0 1rem; line-height: 1.5; }
    label { display: block; margin-top: 1rem; }
    input { width: 100%; padding: 0.5rem; }
    button, .button { display: inline-block; margin-top: 0.75rem; padding: 0.5rem 0.8rem; }
    .card { border: 1px solid #ccc; padding: 1rem; margin: 1rem 0; }
  </style>
</head>
<body>
  <h1>Send to Kindle</h1>
  <p>部署完成后，只处理下面还没完成的平台步骤。之后的三步设置在 Telegram 私聊里用按钮完成。</p>
  <p>服务地址：<code>${opts.publicUrl}</code></p>
  ${opts.setupLocked ? "" : keyNotice}
  ${botCard}
  ${googleCard}
  <div class="card">
    <h2>打开 Telegram</h2>
    <p>管理机器人连上后，打开它并发送 /start。按按钮完成：创建机器人、连接 Gmail、填写 Kindle 邮箱。</p>
    ${
      opts.managerUsername
        ? `<p><a class="button" href="https://t.me/${escapeHtml(opts.managerUsername)}">打开 Telegram 机器人</a></p>`
        : ""
    }
  </div>
</body>
</html>`;
}
