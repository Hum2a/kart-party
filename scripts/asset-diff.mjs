import { readFileSync } from "node:fs";

const [headPath, mainPath] = process.argv.slice(2);
const head = JSON.parse(readFileSync(headPath, "utf8"));
const main = JSON.parse(readFileSync(mainPath, "utf8"));
const kib = (bytes) => `${(bytes / 1024).toFixed(1)} KiB`;
const delta = (next, previous) => {
  const difference = next - previous;
  const sign = difference > 0 ? "+" : "";
  return `${sign}${kib(difference)}`;
};

const lines = [
  "### Bundle budgets",
  "",
  "| | This pull request | main | Difference | Ceiling |",
  "| :-- | --: | --: | --: | --: |",
  `| Initial JavaScript | ${kib(head.initialBytes)} | ${kib(main.initialBytes)} | ${delta(head.initialBytes, main.initialBytes)} | ${kib(head.initialBudget)} |`,
  `| Largest chunk | ${kib(head.largestBytes)} (${head.largestFile}) | ${kib(main.largestBytes)} (${main.largestFile}) | ${delta(head.largestBytes, main.largestBytes)} | ${kib(head.chunkBudget)} |`,
  "",
  "Ceilings fail the job. A difference by itself does not.",
  "",
];
process.stdout.write(lines.join("\n"));
