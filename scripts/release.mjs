// Check release metadata, or publish a version commit and its annotated tag.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const notesPath = "apps/web/src/releases/releases.json";
const lockPath = "package-lock.json";
const workspacePaths = ["", "apps/web", "apps/worker", "packages/game"];
const dependencyFields = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
];
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const readJson = (path) => JSON.parse(readFileSync(new URL(path, root), "utf8"));
const writeJson = (path, value) =>
  writeFileSync(new URL(path, root), `${JSON.stringify(value, null, 2)}\n`);

function fail(message) {
  console.error(message);
  process.exit(1);
}

function changelogSection(version) {
  const changelog = readFileSync(new URL("CHANGELOG.md", root), "utf8");
  const heading = `## [${version}]`;
  const start = changelog.indexOf(heading);
  if (start < 0) fail(`CHANGELOG.md has no section for ${version}.`);
  const rest = changelog.slice(start);
  const next = rest.slice(heading.length).search(/\n## \[/);
  return (next < 0 ? rest : rest.slice(0, heading.length + next)).trim();
}

function git(args, { optional = false } = {}) {
  const result = spawnSync("git", args, { cwd: fileURLToPath(root), encoding: "utf8" });
  if (result.error) fail(result.error.message);
  if (result.status !== 0 && !optional) fail(result.stderr || result.stdout);
  return result.status === 0 ? result.stdout.trim() : undefined;
}

function compareVersions(a, b) {
  const left = a.split(".").map(BigInt);
  const right = b.split(".").map(BigInt);
  for (let index = 0; index < left.length; index++) {
    if (left[index] > right[index]) return 1;
    if (left[index] < right[index]) return -1;
  }
  return 0;
}

function nextVersion(current, bump) {
  if (versionPattern.test(bump)) return bump;
  const [major, minor, patch] = current.split(".").map(BigInt);
  if (bump === "major") return `${major + 1n}.0.0`;
  if (bump === "minor") return `${major}.${minor + 1n}.0`;
  if (bump === "patch") return `${major}.${minor}.${patch + 1n}`;
  fail("Usage: npm run release -- major|minor|patch|x.y.z [--no-push]");
}

function validateNotes(releases, version) {
  if (!Array.isArray(releases) || releases[0]?.version !== version)
    fail(`The first release note in ${notesPath} must be for v${version}.`);
  const hasText = (value) => typeof value === "string" && value.trim().length > 0;
  let previous;
  for (const entry of releases) {
    if (
      !entry ||
      !versionPattern.test(entry.version) ||
      (previous && compareVersions(previous, entry.version) <= 0)
    )
      fail("Release notes must have unique versions in descending order.");
    if (entry.date !== undefined) {
      const date = new Date(entry.date);
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(entry.date) ||
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== entry.date
      )
        fail(`Release v${entry.version} has an invalid date.`);
    }
    if (
      !hasText(entry.title) ||
      !hasText(entry.summary) ||
      !Array.isArray(entry.changes) ||
      entry.changes.length === 0 ||
      entry.changes.some(
        (group) =>
          !hasText(group?.title) ||
          !Array.isArray(group.items) ||
          group.items.length === 0 ||
          !group.items.every(hasText),
      )
    )
      fail(`Release v${entry.version} needs a title, summary and change groups.`);
    previous = entry.version;
  }
}

const packages = workspacePaths.map((workspace) => {
  const manifestPath = workspace ? `${workspace}/package.json` : "package.json";
  return { workspace, manifestPath, manifest: readJson(manifestPath) };
});
const current = packages[0].manifest.version;
if (!versionPattern.test(current)) fail("The game version must use major.minor.patch.");
const lock = readJson(lockPath);
const notes = readJson(notesPath);
const names = new Set(packages.map(({ manifest }) => manifest.name));

function alignVersions(version, write) {
  if (!write && lock.version !== version) fail(`Expected v${version} in ${lockPath}.`);
  lock.version = version;
  for (const { workspace, manifestPath, manifest } of packages) {
    const locked = lock.packages?.[workspace];
    if (!locked || locked.name !== manifest.name)
      fail(`Missing lockfile entry for ${manifestPath}.`);
    if (!write && (manifest.version !== version || locked.version !== version))
      fail(`Expected v${version} in ${manifestPath} and its lockfile entry.`);
    manifest.version = locked.version = version;
    for (const field of dependencyFields) {
      for (const name of Object.keys(manifest[field] ?? {})) {
        if (!names.has(name)) continue;
        if (locked[field]?.[name] === undefined)
          fail(`Missing ${name} from the lockfile entry for ${manifestPath}.`);
        if (
          !write &&
          (manifest[field][name] !== version || locked[field][name] !== version)
        )
          fail(
            `Expected ${name} at v${version} in ${manifestPath} and its lockfile entry.`,
          );
        manifest[field][name] = locked[field][name] = version;
      }
    }
  }
}

const [bump, option, ...extra] = process.argv.slice(2);
if (bump === "--notes") {
  if (!option || extra.length || !versionPattern.test(option))
    fail("Usage: npm run release -- --notes x.y.z");
  const notesBody = changelogSection(option);
  console.log(`Kart Party v${option}`);
  console.log("");
  console.log(notesBody);
  console.log("");
  console.log("Draft command, not executed:");
  console.log(
    `gh release create v${option} --draft --title ${JSON.stringify(`Kart Party v${option}`)} --notes-file -`,
  );
  console.log("Pipe the notes above into that command when the owner wants a draft.");
  console.log("Do not add --latest, and do not publish the draft or an npm package.");
} else if (bump === "--check" && !option) {
  validateNotes(notes, current);
  alignVersions(current, false);
  console.log(`Release v${current} matches the workspaces, lockfile and What’s New.`);
} else {
  if (!bump || extra.length || (option && option !== "--no-push"))
    fail("Usage: npm run release -- major|minor|patch|x.y.z [--no-push]");
  const next = nextVersion(current, bump);
  if (compareVersions(next, current) <= 0) fail("A release must increase the version.");
  if (
    git([
      "status",
      "--porcelain",
      "--untracked-files=all",
      "--",
      ".",
      `:(exclude)${notesPath}`,
    ])
  )
    fail(`Commit other changes before releasing. Only ${notesPath} may be edited.`);
  const tag = `v${next}`;
  if (
    git(["show-ref", "--verify", "--quiet", `refs/tags/${tag}`], { optional: true }) !==
    undefined
  )
    fail(`Tag ${tag} already exists.`);
  const branch = git(["symbolic-ref", "--short", "HEAD"]);
  validateNotes(notes, next);
  if (notes[1]?.version !== current)
    fail(`Keep the notes for v${current} after the new release.`);
  alignVersions(current, false);
  alignVersions(next, true);
  for (const { manifestPath, manifest } of packages) writeJson(manifestPath, manifest);
  writeJson(lockPath, lock);
  git([
    "add",
    "--",
    ...packages.map(({ manifestPath }) => manifestPath),
    lockPath,
    notesPath,
  ]);
  git(["commit", "-m", `Release ${tag}`]);
  git(["tag", "-a", tag, "-m", `Release ${tag}`]);
  if (option !== "--no-push")
    git(["push", "--atomic", "origin", `refs/heads/${branch}`, `refs/tags/${tag}`]);
  console.log(
    option === "--no-push"
      ? `Created local release ${tag}.`
      : `Pushed ${tag} and ${branch}.`,
  );
}
