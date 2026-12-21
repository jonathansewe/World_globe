# Atlas maintenance and release checks

Review copy · 2026-12-21. This guide covers the combined atlas candidate from #50–54. Read the state of each draft on GitHub before using this checklist. A draft can depend on another unmerged draft.

## 1. Record the target before testing

Start in a clean checkout. Note the UTC time, branch, full commit, tree, intended base and environment. Record any differences. Never assume that a green result on a parent covers a child or a combined tree.

```sh
date -u
git status --short --branch
git rev-parse HEAD HEAD^{tree}
git ls-remote --heads origin main
```

Use the actual PR number for `pr`. These REST calls read existing evidence. They do not trigger jobs.

```sh
repo=repos/jonathansewe/World_globe
pr=REPLACE_WITH_CANDIDATE_NUMBER
gh api "$repo/pulls/$pr" --jq '[.state,.draft,.head.ref,.head.sha,.base.ref,.base.sha,.mergeable]'
sha=$(gh api "$repo/pulls/$pr" --jq '.head.sha')
gh api "$repo/commits/$sha/check-runs?per_page=100" --jq '.check_runs[] | [.head_sha,.name,.status,.conclusion,.details_url,.output.annotations_count]'
gh api "$repo/actions/runs?head_sha=$sha" --jq '.workflow_runs[] | [.id,.head_sha,.event,.conclusion]'
```

Check the PR review and required checks in GitHub too. A missing, pending, stale or failed required result leaves release open. Recheck after any change to the head or target base. Keep account-specific diagnostic links out of public handoffs.

## 2. Reproduce locally

Use Node 22 as in CI, Python 3, the lockfile and Playwright Chromium. Install dependencies once (`npm ci`, `npx playwright install chromium`) in the disposable checkout if needed. Point PLAYWRIGHT_BROWSERS_PATH at the installed browser cache when using a custom path. From the repo root run sequentially, stopping at the first failure.

```sh
node scripts/smoke-atlas.mjs
npm run validate
npm run test:unit
npm test
```

The first command opens a transient loopback server and reads the homepage, renderer, modules, styles, country map and index, 1914 border map and history index, topic and lesson catalogs, optional teacher page, published news index and one declared file. It reports the run start and published failure count. It never calls the news provider. A successful sample cannot certify every link or every locality. Validation checks the full checkout. Browser tests save local evidence under test-results/.

For a manual check use `npm run serve` and open http://localhost:8000/ in a fresh browser.

1. Search for DEU. Check the outlet location, dated news status and credit. Close the panel using Escape. Verify focus and keyboard control.
2. Open Layers and select River levels. Step from 2022 to 2023 to 2024. Expect 19.59 m, 15.14 m and then no reading or marker. Reopen Layers on a phone. Copy the 2023 view and load it in a new tab.
3. Open Classroom, advance a reading and close it. If the teacher link is present, check the three source URLs and print preview on A4 and Letter. No remote media should start.
4. Check a narrow screen, a desktop and WebGL disabled. For physical phone acceptance record device, OS, browser, touch and rotation behavior, responsiveness over time, thermal symptoms and any context loss.

For separate local diagnostics run `npm run test:memory` (ten slider sweeps, 50 MiB JS heap budget) and `node tests/atlas-session.mjs` (five minutes after warm-up). The latter keeps SwiftShader rendering at an emulated 390 × 844 with reduced motion. It exercises topic and year changes and Classroom. Inspect post-GC JS heap, document, listener and node trends. Compare runs on the same machine with other heavy jobs stopped. A short stable trace cannot establish GPU memory use, device heat, battery life or phone frame rate.

### Scheduled refresh and source correction

- Inspect the latest scheduled run under Actions and the last change to the affected file with `git log -1 -- public/data/news/index.json` or the appropriate file path. Distinguish the start of the collection from a locality’s successful check and the latest attempt. Do not use the release smoke to trigger a refresh.
- When carrying the atlas onto a newer main, retain that revision’s generated country files and metadata. In a disposable integration checkout, `node scripts/recount-news.mjs` recalculates only usable counts offline. Compare metadata and file bytes with the input, run the validator, and require a clean second recount. Do not overwrite refreshed World Bank indicators.
- For an editorial correction, open the institutional record. Verify the place, units, time window, missing periods and reuse terms. Record the reason and date in DATA_SOURCES.md. Edit the relevant input in data-src/, regenerate with `node scripts/build-topics.mjs` or `node scripts/build-lessons.mjs`, and inspect the resulting diff. Check both an included and excluded year and the visible credit. Keep a broken source marked open until verified or replaced.
- On a new candidate, run the local sequence above. For a non-destructive rollback rehearsal, use a second disposable checkout at the selected known-good revision. Check its own entry point and compare the proposed inverse against that revision while protecting any newer generated data. No production write is part of this check.

## 3. Triage without changing production

| Observation | Next read-only check |
|---|---|
| HOST or load failure | Record HTTP status, TLS, MIME, redirects and path. HTML returned for JavaScript may indicate a fallback route. Check the serving root and asset directory against public/. |
| VERSION | Compare the checkout with the actual published revision. Inspect cache age and any transformations. A draft compared with main normally differs. |
| DATA or stale news | Check the named file, timestamps, latest scheduled job and validator. Inspect the sample and index from the same revision. News may be cached for 15 minutes, catalogs for an hour. A failed attempt can leave a valid older file. A newer emptyAt wins over that file. Legacy fetched can be just the run start. A wholly failed collection publishes nothing. Never start a collection to diagnose a display issue. |
| CI failed | Find the first failed step for that SHA. Reproduce its exact command and versions locally. Inspect nonblocking link-check output separately. Fix and test the smallest change before another build. |
| Workers preview failed | Save the build ID, SHA, branch and UTC interval. Obtain the first error and preceding lines from authorized logs, including stage, working directory, build and preview commands, runtime and asset path. Successful main builds and local tests cannot establish why previews failed. |
| Interactive failure with good files | Check the console, WebGL availability, failed requests and stored shared URL in a clean tab. Compare with the browser smoke and a known good revision. |

Only when the checkout is expected to match production, `node scripts/smoke-atlas.mjs --public` sends anonymous GETs to SITE_URL. Only the teacher page may redirect once to the exact same-origin /teacher path. It compares sampled static bytes and checks scheduled data separately. All other redirects fail closed. For an existing hosted preview open the actual URL reported for its SHA. Check the same visitor paths and security/cache headers. Confirm non-public paths such as /CLAUDE.md return 404. Do not infer a live release from local files.

## 4. Reviewed rollback path — documentation only

1. If unmerged, leave the draft open and blocked. Establish the last known good published revision and first bad one from deployment evidence before considering a production change.
2. For an already shipped regression, inspect the commit, parents and diff with `git show --no-patch --pretty=raw` and `git diff` on the relevant SHAs. Separate later scheduled data updates from the faulty change. Identify dependents and evaluate them newest first.
3. With separate owner authorization, prepare a focused inverse patch on a new branch from current main. For an ordinary commit use its inverse. For a merge verify the mainline parent before choosing a revert parent. For data errors isolate the affected records and preserve newer valid files, timestamps and credits. Stop if parentage, dependencies or data validity are unclear. Never reset shared history or overwrite main.
4. Review the diff and run the local sequence. Require a dedicated revert PR, exact-head CI, green preview, independent review, current base and owner authorization. No manual deployment, settings change or protection bypass.
5. After an authorized normal pipeline completes, verify the resulting revision, repeat the public checks and record UTC time, symptoms, evidence and residual risk. If verification fails, keep the incident open.
