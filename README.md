# Send to Kindle

Send ebook files from a Telegram private chat to a Kindle address. The bot downloads the file and emails it as a Gmail attachment from the user's own Gmail.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/flynncao/send-to-kindle)

## What you need

- A Cloudflare account on the Workers Free plan
- A Telegram account
- A Gmail account
- A Kindle Send to Kindle email address

## Deploy

1. Fork this repository, or use the Deploy to Cloudflare button. The button forks the repository and deploys the Worker.
2. Wait for the Worker URL, then open it.
3. On the setup page, create a Telegram bot in BotFather and paste that token once. The Worker stores the token and turns on Managed Bots.
4. On the same page, create a Google OAuth web client, add the redirect URI shown on the page, and save the client ID and secret.

D1 is provisioned with the Worker. The setup page keeps the bot token and Google client secret in that database. You do not need to paste those values into Wrangler for the normal path.

Local run is a fallback: `npm install`, copy `.dev.vars.example` to `.dev.vars` if you want, then `npm run dev`.

## Telegram setup

Open the bot and send `/start`. Finish setup with the buttons:

1. Create a bot with the Managed Bots button, or paste an existing BotFather token. The BotFather button opens BotFather.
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

These checks cover reminder copy, file acceptance, Gmail attachment construction, cumulative counts, cleanup, missing attachments, failed sends, and setup buttons. They do not send mail through a live Gmail account or a Kindle device.

## License

MIT
