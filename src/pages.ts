export function setupPage(opts: {
  publicUrl: string;
  managerReady: boolean;
  googleReady: boolean;
  managerUsername: string | null;
}): string {
  const botStatus = opts.managerReady
    ? `已连接${opts.managerUsername ? ` @${opts.managerUsername}` : ""}`
    : "尚未连接";
  const googleStatus = opts.googleReady ? "已保存" : "尚未保存";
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
  <p>部署完成后，在这个页面做一次准备。之后的三步设置在 Telegram 私聊里用按钮完成。</p>
  <p>服务地址：<code>${opts.publicUrl}</code></p>

  <div class="card">
    <h2>1. 准备 Telegram 机器人</h2>
    <p>状态：${botStatus}</p>
    <p>打开 BotFather 创建一个机器人。把 token 贴在下面。服务会打开 Managed Bots。之后你可以在 Telegram 里一键创建自己的发送机器人，不必再复制 token。</p>
    <p><a class="button" href="https://t.me/BotFather">打开 BotFather</a></p>
    <form method="post" action="/setup/bot">
      <label>BotFather token
        <input name="token" autocomplete="off" required>
      </label>
      <button type="submit">保存并连接机器人</button>
    </form>
  </div>

  <div class="card">
    <h2>2. 准备 Gmail 授权</h2>
    <p>状态：${googleStatus}</p>
    <p>在 Google Cloud 创建 OAuth 客户端。应用类型选 Web。把下面这个地址加到已授权的重定向 URI：</p>
    <p><code>${opts.publicUrl}/oauth/gmail/callback</code></p>
    <p>启用 Gmail API。然后把客户端 ID 和密钥贴在这里。用户在 Telegram 里只需点“连接 Gmail”。</p>
    <p><a class="button" href="https://console.cloud.google.com/apis/credentials">打开 Google Cloud 凭据页</a></p>
    <form method="post" action="/setup/google">
      <label>Client ID
        <input name="client_id" required>
      </label>
      <label>Client secret
        <input name="client_secret" required>
      </label>
      <button type="submit">保存 Gmail 授权配置</button>
    </form>
  </div>

  <div class="card">
    <h2>3. 打开 Telegram</h2>
    <p>机器人连上后，打开它并发送 /start。按按钮完成：创建机器人、连接 Gmail、填写 Kindle 邮箱。</p>
    ${
      opts.managerUsername
        ? `<p><a class="button" href="https://t.me/${opts.managerUsername}">打开 Telegram 机器人</a></p>`
        : ""
    }
  </div>
</body>
</html>`;
}
