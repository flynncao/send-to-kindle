import {
  ALLOWED_EXTENSIONS,
  MAX_FILE_BYTES,
  type IncomingFile,
  type TelegramMessage,
} from "./types.ts";

const ALLOWED = new Set<string>(ALLOWED_EXTENSIONS);

export function extensionOf(filename: string): string {
  const base = filename.split("/").pop() ?? filename;
  const dot = base.lastIndexOf(".");
  if (dot < 0 || dot === base.length - 1) return "";
  return base.slice(dot + 1).toLowerCase();
}

export function isAllowedFilename(filename: string): boolean {
  return ALLOWED.has(extensionOf(filename));
}

export function mimeForFilename(filename: string): string {
  switch (extensionOf(filename)) {
    case "epub":
      return "application/epub+zip";
    case "pdf":
      return "application/pdf";
    case "doc":
      return "application/msword";
    case "docx":
      return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    case "txt":
      return "text/plain";
    case "rtf":
      return "application/rtf";
    case "html":
    case "htm":
      return "text/html";
    case "jpeg":
    case "jpg":
      return "image/jpeg";
    case "png":
      return "image/png";
    case "gif":
      return "image/gif";
    case "bmp":
      return "image/bmp";
    default:
      return "application/octet-stream";
  }
}

export function extractIncomingFile(message: TelegramMessage): IncomingFile | null {
  if (message.document) {
    const filename =
      message.document.file_name?.trim() ||
      `file.${guessExtFromMime(message.document.mime_type)}`;
    return {
      fileId: message.document.file_id,
      filename,
      sizeBytes: message.document.file_size ?? null,
      mimeType: message.document.mime_type ?? mimeForFilename(filename),
    };
  }
  if (message.photo && message.photo.length > 0) {
    const largest = message.photo[message.photo.length - 1];
    return {
      fileId: largest.file_id,
      filename: "photo.jpg",
      sizeBytes: largest.file_size ?? null,
      mimeType: "image/jpeg",
    };
  }
  return null;
}

function guessExtFromMime(mime: string | undefined): string {
  if (!mime) return "bin";
  if (mime === "application/pdf") return "pdf";
  if (mime === "application/epub+zip") return "epub";
  if (mime === "image/jpeg") return "jpg";
  if (mime === "image/png") return "png";
  if (mime === "image/gif") return "gif";
  if (mime === "image/bmp") return "bmp";
  if (mime === "text/plain") return "txt";
  if (mime === "text/html") return "html";
  return "bin";
}

export type FileCheck =
  | { ok: true; file: IncomingFile }
  | { ok: false; reason: "unsupported" | "too_large"; file: IncomingFile };

export function checkIncomingFile(file: IncomingFile): FileCheck {
  if (!isAllowedFilename(file.filename)) {
    return { ok: false, reason: "unsupported", file };
  }
  if (file.sizeBytes !== null && file.sizeBytes > MAX_FILE_BYTES) {
    return { ok: false, reason: "too_large", file };
  }
  return { ok: true, file };
}

export function isKindleAddress(value: string): boolean {
  return /^[A-Z0-9._%+-]+@(?:free\.)?kindle\.com$/i.test(value.trim());
}

export function parseRemainingSpace(text: string): number | null {
  const match = text
    .trim()
    .match(/^剩余空间\s*([0-9]+(?:\.[0-9]+)?)\s*(B|KB|MB|GB)$/i);
  if (!match) return null;
  const amount = Number(match[1]);
  const unit = match[2].toUpperCase();
  const factor =
    unit === "GB"
      ? 1024 * 1024 * 1024
      : unit === "MB"
        ? 1024 * 1024
        : unit === "KB"
          ? 1024
          : 1;
  return Math.round(amount * factor);
}

export function estimatedRemaining(
  baseline: number | null,
  cumulativeBytes: number,
): number | null {
  if (baseline === null) return null;
  return Math.max(0, baseline - cumulativeBytes);
}
