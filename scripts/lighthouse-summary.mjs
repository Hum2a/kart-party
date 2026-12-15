import { readdirSync, readFileSync } from "node:fs";

const directory = new URL("../.lighthouseci/", import.meta.url);
const files = readdirSync(directory)
  .filter((name) => name.startsWith("lhr-") && name.endsWith(".json"))
  .sort();
if (files.length === 0) {
  console.error("No Lighthouse result was written.");
  process.exit(1);
}

const lines = ["### Lighthouse", ""];
for (const file of files) {
  const report = JSON.parse(readFileSync(new URL(file, directory), "utf8"));
  const scores = ["performance", "accessibility", "best-practices", "seo"]
    .map((id) => {
      const score = report.categories[id]?.score;
      return `${id} ${score == null ? "n/a" : Math.round(score * 100)}`;
    })
    .join(", ");
  const robots = report.audits["robots-txt"]?.score;
  lines.push(
    `- ${report.configSettings?.formFactor ?? "unknown"}: ${scores}; robots-txt ${robots}`,
  );
}
lines.push("");
process.stdout.write(`${lines.join("\n")}\n`);
