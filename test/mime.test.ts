import { describe, expect, it } from "vitest";
import { buildMimeMessage, mimeHasAttachment } from "../src/mime.ts";

describe("outbound MIME", () => {
  it("puts the file in the message as an attachment", () => {
    const mime = buildMimeMessage({
      from: "reader@gmail.com",
      to: "reader@kindle.com",
      filename: "story.epub",
      mimeType: "application/epub+zip",
      bytes: new TextEncoder().encode("epub-bytes"),
    });
    expect(mimeHasAttachment(mime, "story.epub", "reader@kindle.com")).toBe(true);
    expect(mime).toContain("From: reader@gmail.com");
    expect(mime).not.toContain("http://");
    expect(mime).not.toContain("https://");
  });
});
