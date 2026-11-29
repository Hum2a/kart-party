import { readFileSync, readdirSync } from "node:fs";
import { gzipSync } from "node:zlib";

const client = new URL("../apps/web/dist/client/", import.meta.url);
const assets = new URL("assets/", client);
const shell = readFileSync(new URL("index.html", client), "utf8");
const entryFiles = new Set(
  [...shell.matchAll(/(?:src|href)="\/assets\/([^"]+\.js)"/g)].map(
    ([, filename]) => filename,
  ),
);
if (entryFiles.size === 0)
  throw new Error("No JavaScript found in the built app shell.");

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

console.log(`Initial JavaScript: ${kib(initialBytes)} gzip`);
console.log(`Largest JavaScript chunk: ${largest.file}, ${kib(largest.bytes)} gzip`);
if (initialBytes > 190 * 1024 || largest.bytes > 215 * 1024) {
  console.error("JavaScript exceeds the 190 KiB initial or 215 KiB chunk gzip budget.");
  process.exitCode = 1;
}
