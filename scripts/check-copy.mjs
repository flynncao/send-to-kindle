import { readFileSync } from "node:fs";

const copy = readFileSync(new URL("../src/copy.ts", import.meta.url), "utf8");
const required = [
  "EPUB, PDF, DOC, DOCX, TXT, RTF, HTML, HTM, JPEG, JPG, PNG, GIF, BMP",
  "20 MB",
  "已清理",
  "Approved Personal Document E-mail List",
];

const missing = required.filter((item) => !copy.includes(item));
if (missing.length > 0) {
  console.error("copy.ts is missing required reminder text:");
  for (const item of missing) console.error(`- ${item}`);
  process.exit(1);
}

if (copy.includes("50 MB") && !copy.includes("20 MB")) {
  console.error("copy.ts must state the 20 MB path limit");
  process.exit(1);
}

console.log("copy check passed");
