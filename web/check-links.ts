// Every link in the built pages must be a real address. Run it after `pnpm build`.
import { globSync, readFileSync } from "node:fs";

const pages = globSync(".next/server/app/**/*.html");
const broken = pages.flatMap((page) =>
  [...readFileSync(page, "utf8").matchAll(/<a\b[^>]*?href="([^"]*)"/g)]
    .filter(([, href]) => !/^(https:\/\/\S+|\/\S*|#\S+)$/.test(href))
    .map(([, href]) => `${page}: ${href.slice(0, 90)}`),
);
if (!pages.length) throw new Error("No built pages found. Run pnpm build first.");
if (broken.length) throw new Error(`Broken links:\n${broken.join("\n")}`);
console.log(`Links are sound in ${pages.length} built pages.`);
