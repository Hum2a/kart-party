# Release candidate checklist and 1.0 runbook

This is the repeatable path from a candidate commit on `main` to a tagged,
deployed Kart Party release and, if needed, back out safely. It turns the
[release candidate matrix](improvement-plan.md#release-candidate-matrix) into a
checklist with owners and commands.

**Releases and deploys are owner actions.** Only Humza (the repository owner)
approves a version, merges to `main`, runs the production deploy workflow,
publishes a GitHub release or asks an agent to do one of those things. Agents
may prepare branches, run the checks below, write release notes and open PRs;
they never tag, push a release, merge, deploy or publish on their own.

## 1. Candidate and freeze

- [ ] The candidate is a green commit on `main` with every required check
      passing (the `Checks` workflow runs typecheck, coverage, build, asset
      budgets and browser e2e).
- [ ] Choose the next version. Feature/fix candidates usually move the minor or
      patch version; a 1.0 release is `1.0.0` chosen by the owner.
- [ ] Feature freeze: only release-blocking fixes land on `main` from this
      point. Anything else waits for the next version.
- [ ] Confirm there are no unmerged or open PRs intended for this release. If a
      fix is still needed, open a PR, get checks green and let the owner merge
      it before continuing.
- [ ] Check the working tree is clean and `main` is up to date:
      `git fetch origin && git switch main && git pull --ff-only`.
- [ ] Confirm the repository has no database migrations or server secrets to
      rotate for this release; Kart Party is a static client plus one Worker and
      Durable Objects. If a change ever adds either, that becomes a separate
      owner-approved step before deploy.

## 2. Release candidate matrix

Run the automated gates on the candidate commit. The manual journeys are
evidence for the owner and testers; record a link or a short note in the PR or
issue when they are done. Do not mark a matrix row done from automated coverage
alone where it names a device or playtest.

| Area             | What to verify                                                                                                                                                                                | How / evidence                                                                                                                                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Race rules       | All eight courses, 50/100/150cc, supported lap counts, CPU easy/normal/hard, items off/classic/all, Grand Prix cups and time trial. Deterministic combinations covered.                       | `npm test` (game rulebook, tracks, items, CPU and protocol tests) plus focused manual feel/readability notes.                                                      |
| Party flow       | Two and eight players, private and listed rooms, full room, host departure, mid-race join, refresh reconnect, device suspension, lost connection near the finish, rematch and a complete cup. | `npm run test:worker` and `npm run test:e2e` (browser party flow against the local Worker) plus a manual two-device room rehearsal for the candidate.              |
| Devices & access | Desktop keyboard and gamepad, small Android phone, iPhone Safari, Android/iOS installed app, low graphics, lost WebGL, reduced motion, colour-blind settings, text zoom, keyboard-only menus. | `npm run test:e2e` covers mobile Chromium, axe accessibility and offline practice; physical devices and Safari are manual checks recorded by the owner/tester.     |
| Operations       | Worker cold start/restart, old and new protocol during an update, offline launch, asset and lifecycle smoke checks, typecheck, tests and production build.                                    | The commands in section 3; protocol tests in `packages/game` and Worker restore tests; service-worker upgrade e2e. Production smoke runs after an approved deploy. |
| Release metadata | Workspaces, `package-lock.json`, CHANGELOG and What's New agree on the version; release notes describe player-facing changes and any known issues.                                            | `npm run check:release` and `npm run release -- --notes <version>`.                                                                                                |

Known limits that stay manual: physical iPhone Safari and Android devices,
real network jitter near the finish, eight-player production-scale load, and
long playtest balance/feel. Note any open items in the release notes rather
than calling them passed.

## 3. Commands to run on the candidate

Run from the repository root with Node 24 (CI) or a local Node version that
satisfies `>= 22.12.0`:

```sh
npm ci
npm run format:check
npm audit --omit=dev --audit-level=high
npm run check:release
npm run typecheck
npm test
npm run build
npm run check:assets
npm run coverage
npm run test:e2e
```

The browser suite needs Chromium once: `npm exec -- playwright install chromium`.
If a command cannot run locally (for example a missing browser), say so in the
PR or release note; do not skip it silently or weaken a test.

Optional local smoke against the dev Worker (the same script the deploy
workflow runs; added by #20):

```sh
npm run dev
# in a second terminal
npm run smoke -- http://127.0.0.1:5180
```

## 4. Release notes and tagging (owner asked to release)

1. Add the version to `apps/web/src/releases/releases.json` and
   `CHANGELOG.md` if it is not already in the release PR. Keep the entries
   honest: describe what shipped for players and list any known issues.
2. Confirm the metadata and print the draft release body without creating or
   publishing anything:
   ```sh
   npm run check:release
   npm run release -- --notes 1.0.0   # use the candidate version
   ```
3. The owner then creates the release commit and annotated tag. For a local
   rehearsal or dry run, the owner can run the script with `--no-push` and
   inspect the commit/tag before pushing:
   ```sh
   npm run release -- minor --no-push   # or patch / major / exact x.y.z
   git show --stat --summary HEAD
   git tag --list 'v*'
   ```
   A real release pushes the branch and tag atomically when the owner runs
   without `--no-push`, or with `git push --atomic origin main v1.0.0`.
4. The owner creates a **draft** GitHub release from the printed notes:
   `npm run release -- --notes 1.0.0`, then paste those notes into
   `gh release create v1.0.0 --draft --title "Kart Party v1.0.0" --notes-file -`.
   Do not add `--latest` and do not publish the draft until the owner is
   ready; no npm package is published.
5. Only when the owner asks, trigger the manual `Deploy` workflow from `main`
   (`workflow_dispatch`) and approve the `production` environment. Do not run
   `npm run deploy` directly against production unless the owner explicitly
   asks.

## 5. After an approved deploy

- [ ] The workflow's smoke step passed:
      `node scripts/smoke.mjs https://kart.humza.website` (or
      `npm run smoke -- https://kart.humza.website`). It checks `/api/health`,
      the HTML shell, `robots.txt`, the manifest, creates one room and joins it
      over WebSocket with `hello`, without touching any existing room. The
      room it creates expires by the normal idle timeout.
- [ ] `/api/health` reports the expected production environment, version and
      commit prefix (or the version shown in the app matches the tag).
- [ ] Open the live site in a fresh profile, create a room, join it from a
      second tab/device, start a short race, refresh mid-race and confirm the
      result/rematch.
- [ ] Check the home screen, `/practice`, `/whats-new`, offline launch of
      practice/driving school and the installed app update prompt if applicable.
- [ ] Publish the GitHub release draft only if the owner asks, and comment on
      the tracking ticket/board with what shipped, the checks run and any open
      manual items.

## 6. Rollback and incident steps

No database schema is deployed by this app, so rollback is code and static
assets only. Rooms already stored in Durable Objects stay in place across a
Worker version change; do not delete or recreate the `KartRoom` or
`RoomDirectory` classes or migration tags.

**Before anything is live (checks or deploy failed):**

- If PR checks fail: fix the PR branch, push again and wait for a green run.
  Do not merge or tag. Close the release PR if the candidate is abandoned.
- If the manual deploy workflow fails before the new version serves traffic:
  the previous version remains live. Record the failing step in the release
  ticket, fix forward on a branch, and ask the owner before retrying.
- If a local `--no-push` release rehearsal created a commit or tag by mistake:
  confirm it was never pushed, then delete the local tag
  (`git tag -d vX.Y.Z`) and reset only that throwaway branch/commit. Never
  force-push `main` and never rewrite pushed history.

**If a deployed version is bad (owner decides and approves):**

1. **Fastest: roll back the Worker in Cloudflare.** The owner can use
   Workers & Pages → `kart-party` → Deployments → version history → rollback to
   a previous good version, or from a logged-in machine at the repo root:
   `npx wrangler deployments list` to find the previous good version id, then
   `npx wrangler rollback <previous-version-id> --name kart-party --message "Rollback to v0.2.0"`
   (check `npx wrangler rollback --help` before running). This changes the
   Worker version and its assets to the previous deployment; it does not
   delete Durable Object storage or rooms. Verify the shell, manifest and
   smoke checks after it completes.
2. **Or revert the change on `main`.** Open a revert PR for the offending
   commit (or `git revert <commit>` on a branch), run the commands in section 3,
   have the owner merge it and run the manual deploy workflow with approval.
   Do not force-push `main`, do not edit history, and do not deploy from a
   different branch than `main`.
3. **If the issue is a bad asset or stale service worker:** confirm the old
   version is serving `/api/health`, the HTML shell and `/sw.js` with the
   expected build; users may need one reload or a new tab for the installed app
   to pick up the rollback. Old tabs can finish a race; do not clear caches
   globally or bump the worker to force a destructive update.
4. **Verify and communicate:** rerun `node scripts/smoke.mjs
https://kart.humza.website`, check a manual practice race and a two-tab
   room, comment what happened and which version is live on the release ticket
   and board, and tell the owner. If a rollback worked, keep the incident note
   with the next release so the fix is not lost.

**Owner and contact table for this runbook:**

| Decision                                   | Approver                     |
| ------------------------------------------ | ---------------------------- |
| Version number and go/no-go for release    | Humza (repository owner)     |
| Merge to `main`                            | Humza                        |
| Production deploy workflow and approval    | Humza                        |
| Cloudflare rollback / re-deploy            | Humza                        |
| Publish or edit GitHub release draft       | Humza                        |
| Checks, release notes PR and evidence note | Any agent, approved by Humza |
