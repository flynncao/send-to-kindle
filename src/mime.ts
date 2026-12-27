import type { OutboundEmail } from "./types.ts";

function encodeHeader(value: string): string {
  if (/^[\x20-\x7E]*$/.test(value)) return value;
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function chunkBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const encoded = btoa(binary);
  return encoded.replace(/(.{76})/g, "$1\r\n");
}

export function buildMimeMessage(email: OutboundEmail): string {
  const boundary = `kindle_${crypto.randomUUID().replace(/-/g, "")}`;
  const filename = email.filename.replace(/["\r\n]/g, "_");
  const body = [
    `From: ${email.from}`,
    `To: ${email.to}`,
    `Subject: ${encodeHeader(filename)}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 7bit",
    "",
    "Send to Kindle attachment.",
    "",
    `--${boundary}`,
    `Content-Type: ${email.mimeType}; name="${filename}"`,
    "Content-Transfer-Encoding: base64",
    `Content-Disposition: attachment; filename="${filename}"`,
    "",
    chunkBase64(email.bytes),
    `--${boundary}--`,
    "",
  ].join("\r\n");
  return body;
}

export function mimeHasAttachment(mime: string, filename: string, to: string): boolean {
  return (
    mime.includes(`To: ${to}`) &&
    mime.includes("Content-Disposition: attachment;") &&
    mime.includes(`filename="${filename}"`) &&
    mime.includes("Content-Transfer-Encoding: base64")
  );
}
