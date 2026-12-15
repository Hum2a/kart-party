import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

const args = process.argv.slice(2);
const json = args.includes("--json");
const sizesOnly = args.includes("--sizes-only");
const distFlag = args.indexOf("--dist");
const client =
  distFlag === -1
    ? new URL("../apps/web/dist/client/", import.meta.url)
    : new URL(pathToFileURL(resolve(args[distFlag + 1])).href + "/");
const assets = new URL("assets/", client);
const shell = readFileSync(new URL("index.html", client), "utf8");
const entryFiles = new Set(
  [...shell.matchAll(/(?:src|href)="\/assets\/([^"]+\.js)"/g)].map(
    ([, filename]) => filename,
  ),
);
if (entryFiles.size === 0)
  throw new Error("No JavaScript found in the built app shell.");

const publicPages = ["/", "/practice", "/play", "/school", "/settings", "/whats-new"];
const crawlerErrors = [];
if (!sizesOnly) {
  const robots = readFileSync(new URL("robots.txt", client), "utf8");
  const sitemap = readFileSync(new URL("sitemap.xml", client), "utf8");
  if (!robots.startsWith("User-agent:"))
    crawlerErrors.push("dist/client/robots.txt is not a robots file.");
  if (/<!doctype html/i.test(robots) || /<!doctype html/i.test(sitemap))
    crawlerErrors.push("robots.txt or sitemap.xml is the app shell.");
  for (const page of publicPages) {
    const loc = `https://kart.humza.website${page}`;
    if (!sitemap.includes(`<loc>${loc}</loc>`))
      crawlerErrors.push(`sitemap.xml is missing ${loc}`);
  }
}

const sizes = readdirSync(assets)
  .filter((file) => file.endsWith(".js"))
  .map((file) => ({
    file,
    bytes: gzipSync(readFileSync(new URL(file, assets))).length,
  }));
const initialBytes = sizes
  .filter(({ file }) => entryFiles.has(file))
  .reduce((sum, { bytes }) => sum + bytes, 0);
const largest = sizes.reduce((a, b) => (a.bytes >= b.bytes ? a : b));
const kib = (bytes) => `${(bytes / 1024).toFixed(1)} KiB`;
const report = {
  initialBytes,
  largestBytes: largest.bytes,
  largestFile: largest.file,
  initialBudget: 180 * 1024,
  chunkBudget: 195 * 1024,
};

if (json) {
  process.stdout.write(`${JSON.stringify(report)}\n`);
} else {
  console.log(`Initial JavaScript: ${kib(initialBytes)} gzip`);
  console.log(`Largest JavaScript chunk: ${largest.file}, ${kib(largest.bytes)} gzip`);
}

if (
  crawlerErrors.length > 0 ||
  initialBytes > report.initialBudget ||
  largest.bytes > report.chunkBudget
) {
  for (const error of crawlerErrors) console.error(error);
  if (initialBytes > report.initialBudget || largest.bytes > report.chunkBudget) {
    console.error(
      "JavaScript exceeds the 180 KiB initial or 195 KiB chunk gzip budget.",
    );
  }
  process.exitCode = 1;
}
