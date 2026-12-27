# Send to Kindle

Send ebook files from a Telegram private chat to a Kindle address. The bot downloads the file and emails it as a Gmail attachment from the user's own Gmail.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/flynncao/send-to-kindle)

## What you need

- A Cloudflare account on the Workers Free plan
- A Telegram account that can use BotFather
- A Gmail account
- A Kindle Send to Kindle email address

## Deploy

1. Use the Deploy to Cloudflare button. It forks this repository and deploys the Worker.
2. If the deploy form asks for `TELEGRAM_BOT_TOKEN`, `GOOGLE_CLIENT_ID`, and `GOOGLE_CLIENT_SECRET`, fill them in when you already have them.
3. Open the Worker URL.

D1 is provisioned with the Worker. Local run is a fallback: `npm install`, then `npm run dev`.

This deployment is for the person who deploys it. After deploy, open the setup page and create the bot.

## Bot creation

The setup page offers one-click bot creation through BotFather. Telegram users can also create a bot with the Managed Bots button.

If one-click creation fails, open the fallback on the setup page, or send `一键创建失败` in Telegram, then paste the Telegram bot token.

## Gmail authorization

Google OAuth still needs a web client whose redirect URI matches this Worker URL. The client secret cannot live in a public repository. If those values were not entered during deploy, the setup page shows that step, the Google Cloud link, and the exact redirect URI.

## Telegram setup

Open the bot and send `/start`. Finish setup with the buttons:

1. Create a bot with the one-click BotFather or Managed Bots button. If that fails, paste the Telegram bot token.
2. Tap **连接 Gmail** and approve Gmail send access.
3. Send the Kindle address. Add the connected Gmail address to Amazon's Approved Personal Document E-mail List in Manage Your Content and Devices, under Preferences, then Personal Document Settings.

After setup, send a file. The bot replies with the file size and the cumulative size and count since the last cleanup.

## File rules

Allowed types: EPUB, PDF, DOC, DOCX, TXT, RTF, HTML, HTM, JPEG, JPG, PNG, GIF, BMP.

Size limit: 20 MB. That is the limit this path can accept. Telegram Bot API downloads stop at 20 MB. Gmail attachments stop at 25 MB. Kindle email allows 50 MB.

If a file is the wrong type or larger than 20 MB, the bot repeats the allowed types and the 20 MB limit, and says the file can be sent again.

A message with no file does not send email.

## Space tracking

Each successful send stores the filename, size, and time. Send `已清理` to reset the cumulative counter.

If you send a remaining-space baseline, for example `剩余空间 800MB`, and the estimated remaining space cannot fit the next file, the bot queues the file and asks you to delete books. After `已清理`, it tries the queue again.

If no baseline exists, the bot still sends the file and reports cumulative usage. It does not reject a file because it is a comic, a book, or a PDF.

## Failures

Temporary service or upstream failures are retried by the Worker.

If you can fix the problem, the bot says what happened, what to do, and that you can send again. Examples: sender mailbox full, Kindle address rejected, attachment too large, unsupported format.

A failed send is not recorded as delivered. The reply says the send failed.

## Checks

```bash
npm install
npm run check
npx wrangler deploy --dry-run
```

These checks cover reminder copy, file acceptance, Gmail attachment construction, cumulative counts, cleanup, missing attachments, failed sends, one-click bot creation, and the paste-token fallback. They do not send mail through a live Gmail account or a Kindle device.

## License

MIT
