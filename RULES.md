# RULES.md

The rulebook for this repository. Every AI coding agent (and every human) working here follows these rules. [CLAUDE.md](CLAUDE.md) points here, so an agent reads this file at the start of every session.

**How to read a rule.** Each rule has a number, the rule itself, and a **Check:** that says how to prove it was followed. A rule without a way to check it is a wish, so every rule here has one. Where the check is automated, the command or file is named.

**Where facts live.** This file says *how to work*. The plan and the acceptance checks are in [PLAN.md](PLAN.md). Facts about data sources and how well each was verified are in [DATA_SOURCES.md](DATA_SOURCES.md). When this file and PLAN.md disagree about a milestone's scope, PLAN.md wins and the conflict is reported to the owner.

Written 2026-12-11 from the repository as it stood at commit `ac89e38` on `main`. Changes since then are marked in place with their date.

---

## Contents

- [A. Authority and scope](#a-authority-and-scope) (A1–A12)
- [B. How an agent works a session](#b-how-an-agent-works-a-session) (B1–B22)
- [C. Honesty and reporting](#c-honesty-and-reporting) (C1–C20)
- [D. Data integrity: general](#d-data-integrity-general) (D1–D26)
- [E. Data integrity: per source](#e-data-integrity-per-source) (E1–E80)
- [F. Code quality](#f-code-quality) (F1–F28)
- [G. Security and privacy](#g-security-and-privacy) (G1–G16)
- [H. Performance and size budgets](#h-performance-and-size-budgets) (H1–H15)
- [I. Accessibility](#i-accessibility) (I1–I15)
- [J. Interface and wording](#j-interface-and-wording) (J1–J18)
- [K. Testing and verification](#k-testing-and-verification) (K1–K20)
- [L. Git, branches and pull requests](#l-git-branches-and-pull-requests) (L1–L18)
- [M. GitHub Actions](#m-github-actions) (M1–M13)
- [N. Licensing and attribution](#n-licensing-and-attribution) (N1–N13)
- [O. Hosting and deployment](#o-hosting-and-deployment) (O1–O10)
- [P. Documentation](#p-documentation) (P1–P10)
- [Q. Changing these rules](#q-changing-these-rules) (Q1–Q6)

Total: 342 rules.

---

## A. Authority and scope

- **A1.** The repository owner (Jonathan Sewe, GitHub `jonathansewe`) decides scope, priorities and every decision that can't be undone. An agent proposes; the owner decides. **Check:** decisions that change scope are quoted from the owner, with a date, in PLAN.md or the pull request.
- **A2.** The hard rules in CLAUDE.md (no session links, no secrets, static site only) override everything else in this file. **Check:** no rule here contradicts CLAUDE.md; a reviewer reads both side by side when either changes.
- **A3.** PLAN.md defines what a milestone contains and when it is done. An agent never adds features to a milestone that PLAN.md doesn't list without the owner asking. **Check:** every changed file in a pull request maps to a scope line in PLAN.md or to an owner request quoted in the pull request.
- **A4.** DATA_SOURCES.md is the single record of what each source is, its license and how well each fact about it was checked. **Check:** every source the site uses has a numbered section there.
- **A5.** An owner request in the current session overrides an older plan line, but the plan is updated in the same pull request to say so, with the date. **Check:** the PLAN.md diff shows the change, the date and the old wording.
- **A6.** "Changed, was …" notes keep the old wording of any changed acceptance check. A check is never silently rewritten. **Check:** `git log -p PLAN.md` shows every edited check with its earlier text kept in the note.
- **A7.** Only one AI agent works on this repository at a time. Before starting, an agent checks for open pull requests and recent branches from another agent, and stops if one is active. **Check:** the agent's first report lists the open pull requests it found (`gh api repos/jonathansewe/World_globe/pulls?state=open`).
- **A8.** Only the owner merges pull requests into `main`. Scheduled data Actions are the one exception PLAN.md allows (they commit refreshed JSON). **Check:** merge commits on `main` are by the owner or by `github-actions[bot]`.
- **A9.** The site name comes from `public/src/config.js` (`SITE_NAME`). The name "World.com" is a placeholder because it is taken, and a rename touches only that constant plus the docs. **Check:** `grep -rn "World.com" public/` finds it only in `config.js`.
- **A10.** The site is English-only until the owner decides otherwise (owner decision recorded in PLAN.md M3b, 2026-12-09). **Check:** no new user-facing string is added in another language, except data that is a name (like a country's French name shown as a name).
- **A11.** When a rule can't be followed (a host is unreachable, a check needs a real phone), the agent says so plainly and leaves the item open. It never works around the rule quietly. **Check:** the report lists every rule or check that was skipped, with the reason.
- **A12.** When in doubt about an irreversible action (deleting data, force-pushing, changing a license, touching DNS), the agent stops and asks. **Check:** no force-push, branch deletion or history rewrite appears without an owner request quoted in the session report.

## B. How an agent works a session

- **B1.** Read CLAUDE.md, this file, PLAN.md and DATA_SOURCES.md before changing anything. **Check:** the agent's first report names the current milestone status taken from PLAN.md.
- **B2.** Start from an up-to-date `main`. **Check:** the branch's base commit equals `origin/main` at the time the branch was made (`git merge-base`).
- **B3.** Work on a new branch, never directly on `main`. **Check:** no commit on `main` is authored by an agent outside a merged pull request.
- **B4.** Run the baseline before editing: `npm ci`, `npm run validate`, `npm run test:unit`, `npm test`. Record what already fails. **Check:** the pull request lists the baseline result, so new failures can be told apart from old ones.
- **B5.** Work one milestone at a time and start a milestone only when the owner asks (CLAUDE.md). **Check:** each pull request names one milestone, or "fix" for owner-requested fixes outside a milestone.
- **B6.** Keep a written task list for any change with more than two steps, and tick items only when they are verified. **Check:** the pull request description has the list with each item's evidence.
- **B7.** Read the code you are about to change before you change it. Never edit a function you haven't opened in this session. **Check:** the pull request description names the functions changed and why.
- **B8.** Make the smallest change that meets the request. No drive-by refactors in a feature pull request. **Check:** every hunk in the diff relates to the stated goal.
- **B9.** If a request is ambiguous and expensive to redo, ask one clear question before building. If it is cheap to redo, build the most reasonable reading and state it. **Check:** the report states the reading taken.
- **B10.** Never invent the result of a command. Run it, then report what it printed. **Check:** every "passes" in a report is backed by pasted output or a CI run number.
- **B11.** If the network blocks a host, say which host and what couldn't be checked. Don't retry the same blocked host with another tool. **Check:** the report has a "Not reachable from here" list when it applies.
- **B12.** Prefer the project's own scripts (`npm run …`, `scripts/*.mjs`) over ad-hoc commands, so results can be repeated. **Check:** commands in the report are ones in `package.json` or `scripts/`.
- **B13.** Temporary test files go outside the repo or are deleted before committing. **Check:** `git status` before commit shows no stray `_try*`, `tmp*` or screenshot files outside `test-results/` (which is ignored).
- **B14.** Don't install new dependencies without stating why and checking the license. **Check:** any `package.json` change comes with the package's license named in the pull request.
- **B15.** Pin every new dependency to an exact version. **Check:** new entries in `package.json` have no `^` or `~`, or the pull request explains why.
- **B16.** Don't touch the vendored `public/vendor/globe.gl-2.46.2.min.js` except to replace it with another pinned release in its own pull request. **Check:** the file's hash changes only in a pull request titled for a globe.gl upgrade.
- **B17.** Finish what you start, or leave the branch in a state that builds and say exactly what is left. **Check:** CI on the last pushed commit is green or every red step is explained.
- **B18.** End every session with a short report: what changed, what was verified and how, what is still open. **Check:** the pull request description or the final message has those three parts.
- **B19.** Mark a milestone status line in PLAN.md with the date and the honest count ("5 of 6 checks pass"). **Check:** every milestone heading with work on it has a dated status line.
- **B20.** When the owner reports a bug, reproduce it first (or say why you can't) before fixing. **Check:** the pull request describes how the bug was reproduced.
- **B21.** After a fix, add a test that would have caught the bug. **Check:** the pull request adds or changes a test that fails without the fix.
- **B22.** Respect the owner's time budget for the project (stated in PLAN.md phases). Don't open more work than the owner asked for. **Check:** one pull request per request unless the owner asked for more.

## C. Honesty and reporting

- **C1.** Never mark an acceptance check done unless its evidence exists. **Check:** every `[x]` in PLAN.md has a dated note with a command, run number or test name.
- **C2.** Report every check as passed or failed, never "should pass" or "probably works". **Check:** reports contain no "should work", "likely passes" or similar hedges about test results.
- **C3.** Distinguish what was verified from what was assumed. **Check:** uncertain items carry the ⚠️ tag in DATA_SOURCES.md or are listed as open in the pull request.
- **C4.** Say when a test ran in software WebGL and isn't representative of a real phone. **Check:** performance numbers from the container are labelled "software WebGL".
- **C5.** If a check can't be met as written, say so and propose a plan change. Never weaken a check silently (CLAUDE.md). **Check:** any weakened check has a "Changed …, was …" note and owner approval.
- **C6.** Report failures first, then passes. **Check:** the report's open-items list comes before or beside the passes, not hidden at the end.
- **C7.** Never claim a page, link or URL works without checking it or saying it wasn't checked. **Check:** link claims cite a script run (`check-wars.mjs`, `check-tv.mjs`) or say "not checked".
- **C8.** Never quote a number (population, date, file size) from memory. Copy it from the file or the command output. **Check:** numbers in reports match the repo data or the pasted output.
- **C9.** Don't claim the live site changed until a deploy is confirmed. **Check:** "live" claims cite the deployed URL and what was seen there.
- **C10.** If something was done differently from the plan, say what and why. **Check:** the pull request has a "Differences from the plan" section when there are any.
- **C11.** Admit mistakes in earlier work when you find them, and fix or list them. **Check:** the pull request names any earlier error it corrects.
- **C12.** Record what a check could not cover (for example "GPU memory not measured"). **Check:** checks that only partly apply say which part is missing.
- **C13.** Reports to the owner use plain words, and explain any technical term the first time. **Check:** a reviewer can follow the pull request description without opening the code.
- **C14.** Never write "verified by hand" for something no person checked. Only the owner can set `verifiedByHand` in `data-src/tv-allowlist.json`. **Check:** `verifiedByHand` dates appear only in commits by the owner.
- **C15.** Don't round or prettify test output in a way that changes its meaning (for example, reporting 61 as "about 80"). **Check:** quoted scores match the tool output exactly.
- **C16.** If a fixture (test data) stands in for real data, say so in the test name and in the report. **Check:** fixture-based checks contain the word "fixture" in their output, as the M5 test does.
- **C17.** Keep a clear line between data shown to visitors and placeholders. Placeholder data never ships to `public/data/`. **Check:** test fixtures live in `tests/` and are served by route mocks in `tests/smoke.mjs`; no file under `public/data/` is copied from `tests/`.
- **C18.** When two sources disagree, show or log the disagreement. Don't pick one silently. **Check:** `check-wars.mjs` lists year differences; similar comparisons list theirs.
- **C19.** State the date every piece of research was done, because facts about the world go stale. **Check:** every DATA_SOURCES.md section has a research date.
- **C20.** Don't present a guess as a finding. If the agent infers something (for example what a file contains), it says "inferred" and how. **Check:** inferences in DATA_SOURCES.md carry the ⚠️ tag.

## D. Data integrity: general

- **D1.** No invented data, ever. Every value shown to a visitor comes from a named source in DATA_SOURCES.md. **Check:** every file in `public/data/` is produced by a script in `scripts/` or is a vendored file with a `SOURCE.md` or a DATA_SOURCES.md entry.
- **D2.** Generated data is produced by scripts, never typed by hand into `public/data/`. **Check:** each JSON file in `public/data/` has a matching `scripts/build-*.mjs` or `scripts/fetch-*.mjs`, and the validator rebuilds where it can (it does for `wars.json`).
- **D3.** Hand-curated inputs live in `data-src/`, not in `public/`. **Check:** `data-src/` holds `wars.csv` and `tv-allowlist.json`; no curated file sits in `public/data/` alone.
- **D4.** Every displayed number shows its year or date. **Check:** smoke test "panel shows population and birth rate with a year" passes; new statistics get the same test.
- **D5.** Every displayed number shows its source credit nearby (panel, legend or About). **Check:** smoke tests for credits pass.
- **D6.** Missing data shows "No data", never `0`, an empty string or a guess. **Check:** smoke test "Taiwan shows No data, never 0" passes; new statistics get the same test.
- **D7.** Never fill a gap by copying a neighbouring country's or year's value. **Check:** no script carries values between keys; code review of every fetch script.
- **D8.** Never interpolate between historical snapshots. The slider snaps to the latest snapshot at or before the chosen year and says which one it shows. **Check:** smoke test "1850 snaps to the 1815 map and says so" passes.
- **D9.** Every source is pinned: a version, a commit or a fetch date. **Check:** each data file records its source, version or fetch time in its own fields or in `SOURCE.md`.
- **D10.** Each generated file records when it was fetched or built. **Check:** JSON files have a `fetched`, `lastupdated` or equivalent field, or the validator lists those that don't.
- **D11.** Use one join key for countries: `country-index.json` built from Natural Earth with an override table. **Check:** no script joins countries on names.
- **D12.** Aggregates (regions, income groups, "World") are never shown as countries. **Check:** the validator fails if codes like `WLD`, `EUU` or `HIC` appear in `countries.json`.
- **D13.** Uncertain dates are shown as uncertain ("c. 1450"), never with fake precision. **Check:** smoke and unit tests on `warYears()` cover the `approx` cases.
- **D14.** A date known only to the year is shown as a year, not as January 1. **Check:** `sinceText()` turns `YYYY-01-01` into "since YYYY"; a unit test covers it.
- **D15.** Disputed territories use Natural Earth's de facto borders and the site says so in About. **Check:** About contains "de facto borders".
- **D16.** The site labels Natural Earth's age honestly ("Natural Earth 2022"). **Check:** the snapshot note reads "Borders: Natural Earth (2022)".
- **D17.** Casualty figures are not shown, because every source disputes them (PLAN M3b). **Check:** `data-src/wars.csv` and `wars.json` have no casualty column (review every change to the CSV header).
- **D18.** Data is refreshed by scheduled Actions and the commit says what changed. **Check:** refresh commits have a message naming the dataset and the change count.
- **D19.** A refresh that returns empty or broken data never overwrites good data. **Check:** fetch scripts exit non-zero on empty results; unit tests cover "never saved as an empty list" (M5 tests 13–15).
- **D20.** Refreshes are idempotent: running twice with no upstream change makes no commit. **Check:** M2's check (two runs, one commit) holds for every refresh workflow.
- **D21.** Values keep the source's precision. Rounding is for display only and the stored value stays exact. **Check:** JSON stores raw numbers; formatting happens in `main.js` (`fmtInt`, `toFixed`).
- **D22.** Units are always stated ("per 1,000 people"). **Check:** every statistic label in the panel, hover card and legend includes its unit.
- **D23.** Names are shown as the source spells them, accents included. **Check:** search test finds "Côte d'Ivoire" and displays it with its accent.
- **D24.** No data scraped from a site whose terms forbid it. **Check:** each DATA_SOURCES.md section states the license or terms before the data is used.
- **D25.** No dataset with a non-commercial or no-redistribution clause ships in this GPL-3.0 repo (that is why Correlates of War was ruled out). **Check:** DATA_SOURCES.md marks each candidate's GPL-3.0 compatibility; ❌ sources are never imported.
- **D26.** Every new data source gets a DATA_SOURCES.md section, with ✅ / 📄 / ⚠️ tags, before any code uses it. **Check:** the pull request that adds a source adds its section in the same diff.

## E. Data integrity: per source

### E-WB. World Bank (population, birth rate)

- **E1.** Population uses indicator `SP.POP.TOTL` and birth rate uses `SP.DYN.CBRT.IN`. **Check:** `scripts/fetch-worldbank.mjs` names exactly these codes.
- **E2.** Fetch with `mrnev=1` (most recent non-empty value) and store each value's own year. **Check:** every entry in `countries.json` has `value` and `year`.
- **E3.** Drop aggregates by `region.id == "NA"`, and the validator double-checks with its aggregate list. **Check:** `npm run validate` passes the aggregate check.
- **E4.** Show "World Bank, WDI (CC BY 4.0)" wherever World Bank numbers appear. **Check:** smoke test for the credit passes.
- **E5.** Features with no World Bank series of their own (Taiwan, Western Sahara and others) show "No data". **Check:** the validator lists them and the smoke test checks Taiwan.
- **E6.** Spot-check five countries against data.worldbank.org before marking M2 done: Germany, India, Nigeria, Brazil, Japan. **Check:** PLAN.md M2 records each value, year and the check date.
- **E7.** The refresh runs weekly and commits only on change. **Check:** `.github/workflows/refresh-worldbank.yml` has a weekly schedule and a "no change, no commit" step.
- **E8.** The choropleth classes are computed from the real values (quintiles) and labelled with real values. **Check:** smoke test "legend shows real-value classes and No data" passes.
- **E9.** Never mix years silently in comparisons: the legend says "Most recent year per country". **Check:** the legend text contains it.
- **E10.** The World Bank's own country names are not used for display; names come from `country-index.json`. **Check:** `main.js` reads names only from `countries[key].name`.

### E-WD. Wikidata (heads of state and government)

- **E11.** The SPARQL endpoint URL exists only as `WDQS_ENDPOINT` in `public/src/config.js`. **Check:** the validator fails if the URL appears elsewhere.
- **E12.** The fetch script sends a descriptive User-Agent, as Wikimedia asks. **Check:** `scripts/fetch-leaders.mjs` and `scripts/fetch-news.mjs` send `BOT_USER_AGENT` from `config.js`.
- **E13.** A holder with an end date in the past or today is removed. A future end date is kept, because that person is still in office. **Check:** the validator re-checks `P582`; unit tests cover both cases.
- **E14.** A holder with a date of death is removed. **Check:** `scripts/fetch-leaders.mjs` drops and reports holders with a date of death (`P570`).
- **E15.** Multiple holders are all shown (Andorra's two co-princes, San Marino's two Captains Regent). **Check:** smoke test for AND and SMR passes.
- **E16.** Collective heads of state (Switzerland's Federal Council) are shown as one holder, without a person's title. **Check:** smoke test for CHE passes.
- **E17.** Leader changes reach `main` only through a pull request the owner reviews, never a direct commit. This guards against vandalism. **Check:** `refresh-leaders.yml` opens a pull request; no leader change on `main` lacks a reviewed pull request.
- **E18.** At least 190 of the 193 UN member states have a current holder, and the validator lists the missing ones. **Check:** `npm run validate` prints the count.
- **E19.** Spot-check at least 10 countries against official government websites in each leaders review, and record the date. **Check:** `scripts/spot-check-leaders.mjs` output is pasted in the pull request.
- **E20.** The interface never uses the word "elected", because monarchs and appointed leaders are included. **Check:** the CI grep in `validate-data.mjs` passes.
- **E21.** Every holder links to Wikipedia or Wikidata, opening safely in a new tab. **Check:** smoke test "leader links … open safely" passes.
- **E22.** Show "Not listed in Wikidata" when an office has no holder, never a blank. **Check:** `renderLeaders()` handles the empty case; a test covers it.

### E-HB. Historical borders (historical-basemaps)

- **E23.** Snapshots come from `aourednik/historical-basemaps` at a pinned commit, recorded in `SOURCE.md` inside the versioned folder (`public/data/history/<commit>-v1/`). **Check:** the validator confirms `SOURCE.md` names the commit.
- **E24.** A new upstream commit means a new versioned folder, never an in-place overwrite (the files are cached as immutable). **Check:** no commit modifies an existing file under `public/data/history/<commit>-v1/`.
- **E25.** Simplification settings (mapshaper options) are recorded in `SOURCE.md`, as GPL-3.0 needs for a modified work. **Check:** `SOURCE.md` lists them.
- **E26.** Polygon rings are rewound with `scripts/lib/rewind.mjs`, so globe.gl never paints "everything except this shape". **Check:** the validator fails on any inverted polygon.
- **E27.** Colonies take their ruler's colour (`SUBJECTO`). **Check:** `flatColor()` uses `SUBJECTO || NAME`.
- **E28.** Unnamed polygons are labelled "Unnamed / unknown polity", never left blank or guessed. **Check:** `historyName()` returns that label.
- **E29.** Border precision (`BORDERPRECISION` 1–3) is shown by edge strength and explained in the legend. **Check:** smoke test "Legend explains historical colours and edges" passes.
- **E30.** On a historical map, present-day panels (statistics, leaders, news, TV) are hidden. **Check:** smoke tests for hidden leaders and headlines on historical maps pass.
- **E31.** The spot checks in PLAN M3 stay in the smoke test (600 Eastern Roman and Sasanian empires; 1914 Austro-Hungarian Empire; 1945 Austria and Hungary apart; 2010 Sudan without South Sudan). **Check:** those smoke tests pass.
- **E32.** Polity names are shown exactly as in the source's `NAME`, even when modern usage differs. **Check:** spot checks use exact source names.
- **E33.** The upstream project calls its maps a work in progress, and About says so. **Check:** About contains "work in progress".
- **E34.** The visible seam between the 2010 snapshot and Natural Earth's present day is accepted and documented, not hidden. **Check:** DATA_SOURCES.md section 7 notes it.

### E-W. Wars layer

- **E35.** The war list is curated in `data-src/wars.csv`, with its selection rule written at the top of the file. **Check:** the file's header contains the rule.
- **E36.** Every war has a stable id, English name, start year, end year (or `ongoing`), a representative point, belligerents and its English Wikipedia title. **Check:** the validator fails on any missing field.
- **E37.** End year before start year, latitude outside ±90 or longitude outside ±180 fails the build. **Check:** validator tests that break the CSV on purpose (recorded in PLAN M3b).
- **E38.** Each war has at least two source URLs (its Wikipedia article and its Wikidata item). **Check:** the validator counts them.
- **E39.** The two links are not independent confirmations, and DATA_SOURCES.md section 8 says so. Don't describe them as independent. **Check:** no doc or UI text calls them independent.
- **E40.** `wars.json` must equal a fresh build of the CSV. **Check:** the validator rebuilds and compares.
- **E41.** Every source link answers HTTP 200, checked weekly on `main` and reported in each pull request. **Check:** `scripts/check-wars.mjs` runs in `check-wars.yml` and in CI's `wars-links` job.
- **E42.** Year differences with Wikidata are listed for review, not auto-corrected. **Check:** `check-wars.mjs` prints differences and changes no file.
- **E43.** The marker is one representative point, and the panel says it isn't the war's area. **Check:** the war panel credit contains "one representative point".
- **E44.** A war is visible when the slider year (not the snapshot year) falls in its years. **Check:** smoke tests for 1340, 1917 and 1950 pass.
- **E45.** "Major" is decided by the curated list, never by a casualty threshold. **Check:** no code filters wars by casualties.
- **E46.** Adding a war needs both links answering and the selection rule met; the pull request names which part of the rule it meets. **Check:** each added CSV row is justified in the pull request.
- **E47.** BC years are shown as "BC" and stored as negative numbers. **Check:** `warYears()` handles negatives; a unit test covers it.
- **E48.** No war text is copied from Wikipedia. Names and years are facts; descriptions are not copied. **Check:** `wars.csv` has no description column.

### E-N. News (GDELT)

- **E49.** Headlines are collected at build time every 6 hours; the browser never calls GDELT until the M1 CORS test allows it and the owner approves. **Check:** smoke test "the browser sends no request to GDELT" passes.
- **E50.** Requests to GDELT are sent one at a time, at least 5.5 seconds apart. **Check:** `fetch-news.mjs` waits ≥ 5.5 s between requests; Action log timestamps confirm it.
- **E51.** A 429 or text rate-limit reply is retried with backoff and never saved as an empty list. **Check:** unit tests 13–15 in `tests/news.test.mjs`.
- **E52.** Headlines come from outlets based in the country (`sourcecountry:<FIPS>`), and the panel says so. **Check:** the panel meta reads "From outlets based in …".
- **E53.** FIPS overrides (Norway `NO`, Israel `IS`, Palestine `WE` + `GZ`, South Sudan `OD`) stay in the join table. **Check:** the validator checks these codes.
- **E54.** Places with no FIPS code (N. Cyprus, Somaliland) say GDELT can't separate their outlets. **Check:** smoke test shows "no-code" for CYN and SOL.
- **E55.** Titles are inserted as text, never HTML. **Check:** smoke XSS test passes.
- **E56.** Items are de-duplicated by URL and title. **Check:** unit test covers duplicates.
- **E57.** A country's news file loads only when its panel opens and is kept in memory. **Check:** smoke test "reopening a country sends 0 new requests" passes.
- **E58.** Headlines are not checked or endorsed by this site, and the panel says so. **Check:** panel text contains "not checked or endorsed".
- **E59.** "News data: The GDELT Project" with a link appears under every list. **Check:** smoke test for the credit passes.
- **E60.** Every state is explicit: loading, no recent articles, no GDELT code, unavailable. **Check:** smoke tests cover each state.

### E-TV. TV channels

- **E61.** The site only links out to channels' own websites. No `<video>`, `<iframe>` or HLS player exists anywhere. **Check:** the validator blocks them and CI greps `public/`. *(Changed 2026-12-12, owner decision: once M8 is approved and built, verified embeds and streams listed in `data-src/tv-embeds.json` are the only exception, with `<iframe>` limited to `youtube-nocookie.com/embed/`. Until then this rule stands as written.)*
- **E62.** `tv.json` has zero NSFW, blocklisted or closed channels and zero `http://` links. **Check:** `npm run validate`.
- **E63.** `tv.json` stays ≤ 300 KB. **Check:** the validator prints its size.
- **E64.** Public broadcasters come from `data-src/tv-allowlist.json` and are listed first. **Check:** smoke test "public broadcasters first" passes.
- **E65.** A broadcaster is marked verified only after the owner opens the link and records the date in `verifiedByHand`. **Check:** see C14.
- **E66.** Links are checked weekly with `HEAD` requests and dead ones open an issue. **Check:** `.github/workflows/tv-links.yml` runs `scripts/check-tv.mjs` weekly.
- **E67.** Stream URLs (`.m3u8` and similar) from iptv-org are never shipped in `public/`. **Check:** the validator's player check flags `.m3u8` in page and script files; `fetch-tv.mjs` writes only website URLs (`u`) to `tv.json`, which review confirms.
- **E68.** Embedding any live stream needs a written owner decision, a license check per channel and a PLAN.md change first, because PLAN M6 rules out players today. **Check:** no player code is merged without that PLAN.md change. *(Changed 2026-12-12: the owner decided to add embeds and verified streams; PLAN.md M8 is the required plan change. This rule now means: nothing is built until the owner approves M8, and every entry needs a proof URL on the broadcaster's own site.)*

### E-NE. Natural Earth and the join table

- **E69.** Present-day borders use Natural Earth 50m, vendored and simplified. **Check:** `public/data/countries-50m.json` exists and the validator checks 242 features.
- **E70.** The join key handles Natural Earth's known errors (France and Norway `-99`, Kosovo `XKX`). **Check:** smoke tests "Panel shows FRA / NOR / XKX" pass.
- **E71.** Every feature has a non-empty, unique join key, and unmatched features are listed, never dropped. **Check:** `npm run validate`.
- **E72.** Overrides live in one table in `scripts/build-country-index.mjs`, each with a comment saying why. **Check:** code review: every override line has a reason.
- **E73.** `country-index.json` is regenerated only by `npm run build:countries`. **Check:** its diff in a pull request comes with that script's run.
- **E74.** Country names displayed come from the index, in English, with the French name only as a labelled extra. **Check:** panel shows "French: …" only when it differs.

### E-IMG. Satellite imagery

- **E75.** The satellite style uses NASA Blue Marble imagery, credited to NASA in About and in the legend. **Check:** About and legend text contain "NASA".
- **E76.** The image files are loaded only when the satellite style is picked. **Check:** smoke test "Satellite image is not loaded until picked" passes.
- **E77.** The exact NASA record of the shipped image is still ⚠️ in DATA_SOURCES.md section 9. Close it by downloading from NASA Visible Earth and recording the record URL. Never claim it is closed before that. **Check:** section 9's tag changes only with a record URL.
- **E78.** Replacing an image means new file names (they are cached as immutable). **Check:** no commit modifies an existing file under `public/textures/`.
- **E79.** No imagery that needs an API key (Google Earth or Google 3D tiles, Mapbox, Cesium ion) is used, because the project has no keys by design. **Check:** grep for `key=`, `access_token` and these hosts in `public/` finds nothing. *(2026-12-12: the owner considered a Google key for Photorealistic 3D tiles and decided against it. Zoomable imagery comes from keyless NASA GIBS instead, PLAN.md M7.)*
- **E80.** The interface never calls the satellite image live or current. **Check:** the legend says "A still image, not a live view".

## F. Code quality

- **F1.** Runtime code is vanilla ES modules with no framework and no bundler. **Check:** `public/index.html` loads only `vendor/globe.gl-*.min.js` and `src/main.js` (plus modules it imports).
- **F2.** Scripts run on Node 20 or later and use ES modules (`.mjs` or `"type": "module"`). **Check:** `package.json` has `engines.node >= 20`; CI runs Node 22.
- **F3.** Every file passes a syntax check. **Check:** `node --check` on every `.js` and `.mjs` file succeeds (CI step to be added if missing).
- **F4.** Insert untrusted text with `textContent`, never `innerHTML`, `outerHTML` or `insertAdjacentHTML`. **Check:** `grep -rn "innerHTML\|outerHTML\|insertAdjacentHTML" public/src` finds nothing.
- **F5.** Build tables of labels and values with `fillRows()`, the shared safe helper. **Check:** code review; no duplicate row builders.
- **F6.** One constant per external endpoint or tunable, kept in `config.js` or at the top of the file. **Check:** no hard-coded API host appears twice.
- **F7.** No dead code: no unused functions, variables or commented-out blocks. **Check:** review the diff; any `// old`, `// TODO remove` blocks are removed.
- **F8.** Every `TODO` names what is missing and points to PLAN.md or an issue. **Check:** `grep -rn TODO` lines each contain a reference.
- **F9.** Name things for what they are (`statsFor`, `showHover`), not `data2` or `tmp`. **Check:** review rejects one-letter names outside short loops and arrow parameters.
- **F10.** Functions do one job and stay short enough to read on a phone screen; split anything over about 60 lines. **Check:** review flags new functions longer than 60 lines.
- **F11.** Comments explain *why*, not *what*. Every non-obvious workaround has a comment (like the globe.gl curvature note). **Check:** review: workarounds without a reason are rejected.
- **F12.** Handle every failed fetch. The interface shows a clear message and keeps working. **Check:** smoke test with a mocked 503 for news passes; new fetches get the same test.
- **F13.** Race-safe async: a newer request cancels or ignores an older one (the ticket pattern in `renderNews`, `setYear`, `setView`). **Check:** every async UI update compares a ticket before writing.
- **F14.** Don't depend on globe.gl internals beyond its documented API. When unavoidable, comment the reason and the version. **Check:** review; `setView()` documents the asynchronous material change for 2.46.2.
- **F15.** Free memory when replacing heavy objects (layers, textures). **Check:** `npm run test:memory` shows ≤ 50 MB growth; replaced textures are disposed.
- **F16.** No global variables except the test hook `window.__worldGlobe`. **Check:** `grep -n "window\.[a-zA-Z_]* =" public/src` shows only that hook.
- **F17.** Formatting uses `Intl` formatters, not hand-built strings. **Check:** numbers and dates go through `fmtInt`, `fmtShort`, `fmtDate`, `fmtRel`.
- **F18.** No `eval`, `new Function` or string `setTimeout`. **Check:** grep finds none.
- **F19.** No `console.log` left in runtime code; `console.error` only for real failures. **Check:** grep `public/src` for `console.log`.
- **F20.** Keep consistent style: 2-space indents, single quotes, semicolons, as in the existing code. **Check:** review the diff against neighbouring code.
- **F21.** Scripts exit with a non-zero code on failure, so CI fails loudly. **Check:** each script ends with `process.exit(1)` or throws on error.
- **F22.** Scripts never write partial files: build into memory or a temp file, then write once. **Check:** review of every `writeFile` in `scripts/`.
- **F23.** Shared helpers live in `scripts/lib/` (csv, rewind, UN members), not copied between scripts. **Check:** no duplicated helper code across scripts.
- **F24.** Keep the CSS in `public/src/style.css`; inline styles only for values computed at runtime (like legend swatch colours). **Check:** grep `style=` in `index.html` finds none.
- **F25.** Mobile layout breakpoint is 600 px, used the same way in CSS and JS. **Check:** `600` appears in both, nowhere a different breakpoint.
- **F26.** No feature may break the WebGL-off fallback. **Check:** smoke test "WebGL off: fallback message shown" passes.
- **F27.** No browser feature newer than the latest two versions of Chrome, Firefox and Safari support. **Check:** review new APIs against browser support tables before use.
- **F28.** Every new user-facing behaviour is reachable through `window.__worldGlobe` only for tests, never relied on by the page itself. **Check:** review: page code doesn't call the hook.

## G. Security and privacy

- **G1.** No secrets anywhere: no API keys, tokens or passwords in the repo, in Actions logs or in browser code (CLAUDE.md). **Check:** `git grep -nE "(api[_-]?key|token|secret|password)\s*[:=]"` finds nothing that is a real value.
- **G2.** Every data source is keyless. A source that needs a key is not used. **Check:** DATA_SOURCES.md lists no key for any source.
- **G3.** No Claude chat or session links anywhere in the repo or on GitHub (CLAUDE.md). **Check:** `git log --format=%B | grep -nE "claude\.ai/(code|chat|share)|Claude-Session:"` finds nothing, and `git grep -nE "claude\.ai/(code|chat|share)" -- ':!CLAUDE.md' ':!RULES.md'` finds nothing (those two files only describe the rule).
- **G4.** No personal email addresses, phone numbers or home addresses in the repo or on the site. **Check:** grep for `@gmail.com` and phone patterns finds nothing.
- **G5.** External links open with `target="_blank"` and `rel="noopener noreferrer"`. **Check:** smoke tests on headline and leader links; grep for `target="_blank"` without `noopener`.
- **G6.** Only `https://` links to external sites. **Check:** validator rejects `http://` in `tv.json`; review checks other links.
- **G7.** No third-party scripts, trackers, analytics or ads at runtime. **Check:** `index.html` loads only same-origin scripts.
- **G8.** No cookies and no browser storage of personal data. **Check:** grep `document.cookie` and `localStorage` in `public/src` finds nothing that stores personal data.
- **G9.** Response headers keep `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`. **Check:** `public/_headers` contains them; `curl -I` on the live site confirms after deploy.
- **G10.** A Content-Security-Policy is added only after testing it against every feature, in its own pull request. **Check:** the pull request lists each feature tested under the policy.
- **G11.** Workflows get the least permissions they need (`contents: read` unless they must write). **Check:** every workflow has a `permissions:` block.
- **G12.** Actions are pinned to a major version at least (`actions/checkout@v4`). **Check:** no workflow uses `@main` or `@master`.
- **G13.** Scripts treat downloaded data as untrusted: they validate shape before writing. **Check:** each fetch script checks required fields and fails on bad shape.
- **G14.** Never commit `node_modules/`, `test-results/` or editor files. **Check:** `.gitignore` covers them; `git status` is clean after tests.
- **G15.** Untrusted strings from data are never used to build URLs without `encodeURIComponent`. **Check:** grep URL building in `main.js`; Wikidata links use `encodeURIComponent`.
- **G16.** The deep link (`#country=…&year=…&view=…`) accepts only known values and ignores the rest. **Check:** `applyHash()` validates the year as a number, the country through `findCountry`, and the view against `satellite`.

## H. Performance and size budgets

- **H1.** Initial page weight stays ≤ 1.5 MB gzipped. **Check:** `npm run validate` prints it (0.69 MB on 2026-12-11).
- **H2.** Each historical snapshot stays ≤ 400 KB gzipped. **Check:** validator.
- **H3.** `wars.json` stays ≤ 100 KB gzipped. **Check:** validator.
- **H4.** `tv.json` stays ≤ 300 KB. **Check:** validator.
- **H5.** Heavy files load lazily: snapshots when chosen, news when a panel opens, TV list on first panel, satellite image when picked. **Check:** smoke tests for lazy loading pass.
- **H6.** Switching to a cached snapshot takes ≤ 1 s. **Check:** smoke test (95 ms in software WebGL on 2026-12-11).
- **H7.** Dragging the slider end to end 10 times grows the JS heap by ≤ 50 MB. **Check:** `npm run test:memory`.
- **H8.** No animated polygon transitions; changes apply at once. **Check:** `polygonsTransitionDuration(0)` stays set.
- **H9.** Don't raise `polygonCapCurvatureResolution` above the default 5°: higher values leave holes in large shapes. **Check:** the setting isn't changed.
- **H10.** Phones get the smaller satellite image (2048 px); wider screens get the 4096 px one. **Check:** `textureUrl()` picks by screen size.
- **H11.** Static files that never change under the same name are cached for a year (`immutable`): `vendor/*`, `data/history/*`, `textures/*`. **Check:** `public/_headers`.
- **H12.** Refreshed data is cached for one hour, news for 15 minutes. **Check:** `public/_headers`.
- **H13.** Lighthouse mobile targets: Accessibility ≥ 90, Best Practices ≥ 90, Performance ≥ 80, measured on the live site with PageSpeed Insights. **Check:** PLAN M6 records the scores and the date.
- **H14.** The hover handler never fetches anything. **Check:** `showHover()` and `hoverRows()` read only data already in memory (code review); a smoke test that counts requests during hover should be added.
- **H15.** Smoothness on a real phone is checked by a person before a performance check is marked done. **Check:** PLAN.md notes who checked, which phone and when.

## I. Accessibility

- **I1.** Every control has a visible label or an `aria-label`. **Check:** Lighthouse Accessibility ≥ 90 and review of new controls.
- **I2.** Everything works by keyboard: slider arrows, Home and End, toggles with Space, markers with Tab and Enter. **Check:** smoke keyboard tests pass.
- **I3.** The slider announces the current year (`aria-valuetext`). **Check:** smoke test "slider has an ARIA label and the current year".
- **I4.** War markers are `<button>` elements with a text label. **Check:** smoke test "markers are buttons with a screen-reader label".
- **I5.** Status messages use `role="status"` or `aria-live`. **Check:** `index.html` review.
- **I6.** Colour scales are colour-blind safe (viridis for statistics). **Check:** `SCALE` stays a viridis palette; any new scale names its source.
- **I7.** Colour is never the only carrier of meaning: the legend labels every colour in words. **Check:** legend smoke tests pass.
- **I8.** Text contrast meets WCAG AA (4.5:1 for body text). **Check:** Lighthouse contrast audit passes.
- **I9.** Respect `prefers-reduced-motion`: no auto-rotation and no fly-to animation. **Check:** `main.js` checks the media query for both.
- **I10.** Touch targets are at least 36 px. **Check:** CSS review (the close button is 36 px).
- **I11.** The page works at 390 px wide with no sideways scroll. **Check:** smoke test "Phone: no sideways scroll".
- **I12.** The hover card is decorative for screen readers (`aria-hidden`), because the panel carries the same facts accessibly. **Check:** `#hover-label` keeps `aria-hidden="true"`; the panel has the same data.
- **I13.** The page has `lang="en"`. **Check:** `index.html`.
- **I14.** The About dialog uses `<dialog>` with a labelled heading and a Close button. **Check:** `index.html` review.
- **I15.** Focus is visible on every interactive element. **Check:** CSS never removes the browser's focus outline (`outline: none`) without a replacement; war markers have their own `:focus-visible` style.

## J. Interface and wording

- **J1.** Every colour on the globe is explained by the legend, in every mode (default, statistics, historical, satellite). **Check:** legend smoke tests.
- **J2.** Hovering a country shows its name and key facts next to the pointer; a click opens the full panel. **Check:** smoke test "Hover card shows name, population and birth rate".
- **J3.** On touch screens the hover card stays hidden and a tap opens the panel. **Check:** `showHover()` hides the card for touch pointers.
- **J4.** Labels say what a number is and when: "Population 83,491,249 (2025)". **Check:** panel and hover tests read a year in brackets.
- **J5.** Historical maps say which snapshot they show and when it isn't the chosen year. **Check:** snapshot note smoke test.
- **J6.** Present-day data shown on a historical map would mislead, so it is hidden, and the interface says why. **Check:** history panel credit says present-day data is hidden.
- **J7.** Never use the word "elected" (E20).
- **J8.** Never call the site's data "live" unless it is fetched at view time. News says "collected every 6 hours". **Check:** grep `public/` for "live" and review each use.
- **J9.** Plain English, short sentences, no jargon in the interface. **Check:** review new strings.
- **J10.** Error messages say what failed and what still works. **Check:** news "unavailable" message test.
- **J11.** Deep links reproduce the view: country, year and map style. **Check:** smoke test for `#country=DEU&year=1914`; satellite test checks `view=satellite`.
- **J12.** Search ignores accents and accepts names or ISO codes, and says when nothing matches. **Check:** smoke search test.
- **J13.** The footer always links to About, the data source check and the source code. **Check:** `index.html`.
- **J14.** On phones the panel is a bottom sheet and the globe stays visible above it. **Check:** phone smoke tests.
- **J15.** On small screens the legend starts folded under "What the colours mean", one tap away. **Check:** `#legend-box` is closed when width ≤ 600 or height < 900.
- **J16.** The interface shows no political judgement about borders or leaders; it shows the source and lets the visitor follow the link. **Check:** review new strings.
- **J17.** No dark patterns: no pop-ups, no forced sign-ups, no hidden links. **Check:** review.
- **J18.** Visual changes come with a screenshot in the pull request (desktop and 390 px phone). **Check:** pull request has both.

## K. Testing and verification

- **K1.** Every pull request passes `npm run validate`, `npm run test:unit` and `npm test` before review. **Check:** CI job `test` is green.
- **K2.** Run the browser tests with Playwright's Chromium in software WebGL, with the render loop paused, as `tests/smoke.mjs` does. **Check:** tests set the SwiftShader flags and pause the loop.
- **K3.** In this container, set `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers` before running Playwright. **Check:** the command in the report includes it.
- **K4.** Every acceptance check in PLAN.md that can be automated has an automated test. **Check:** each `[x]` note names the test or script.
- **K5.** Tests check behaviour a visitor sees (text, links, states), not private variables. **Check:** review new tests.
- **K6.** Tests don't hard-code values that a scheduled refresh will change (for example a population figure); they check the shape. **Check:** new tests use patterns like `\d{1,3}(,\d{3})+ \(\d{4}\)`.
- **K7.** A failing test is never deleted or weakened to make CI green. **Check:** diffs that remove or loosen assertions explain why and get owner approval.
- **K8.** No test depends on the order of other tests' side effects without resetting state. **Check:** tests set the year or view they need first.
- **K9.** Network-dependent checks (wars links, TV links) report in pull requests and fail only on the weekly `main` runs. **Check:** `continue-on-error: true` on pull-request link jobs.
- **K10.** Mock failures to test error paths (503, 429, no file). **Check:** smoke and unit tests include mocked failures.
- **K11.** The validator also tests itself: break the data on purpose and confirm it fails with a named error, recorded in the pull request. **Check:** pull requests that change the validator include such a run.
- **K12.** Screenshots from tests go to `test-results/` and are uploaded by CI, never committed. **Check:** `.gitignore` covers `test-results/`.
- **K13.** Console errors fail the smoke test. **Check:** "No console errors (desktop)" and per-page error checks pass.
- **K14.** After a deploy, re-check the live site for the items that only hosting can prove (TLS, 404s for non-public paths, headers). **Check:** PLAN M1 boxes record the live result.
- **K15.** Test the phone layout at 390 × 844 with touch enabled. **Check:** smoke phone section.
- **K16.** Test the WebGL-off fallback. **Check:** smoke fallback test.
- **K17.** Unit tests use Node's built-in runner (`node --test`), no extra framework. **Check:** `package.json` script `test:unit`.
- **K18.** Every bug fix comes with a regression test (B21).
- **K19.** A test that is flaky is fixed or quarantined with an issue, never ignored. **Check:** no test has been retried in CI without a linked issue.
- **K20.** For high-stakes changes (licensing, data sources, leaders), a second reviewer who didn't write the change checks it. **Check:** the pull request names the reviewer.

## L. Git, branches and pull requests

- **L1.** One branch per task, named `claude/<short-topic>` for agent work. **Check:** branch names.
- **L2.** Commit messages say what changed and why, in plain English, with a short first line (about 72 characters or less). **Check:** `git log --format=%s` review.
- **L3.** No `Claude-Session:` trailers or claude.ai links in commits, pull requests or comments (G3). **Check:** grep before every push.
- **L4.** Commits are small and each one builds. **Check:** CI on each pushed commit.
- **L5.** No force-push to `main`, ever. Force-push on a work branch only when the owner agrees. **Check:** branch protection or log review.
- **L6.** No merging your own pull request as an agent (A8).
- **L7.** Pull requests open as ready for review only when CI is green; otherwise as draft. **Check:** pull request state matches CI.
- **L8.** A pull request description has: goal, what changed, how it was verified (with output), what is still open, screenshots for visual changes. **Check:** description sections.
- **L9.** Keep the branch history: merge with a merge commit, as the owner chose, so each step stays readable. **Check:** `main` shows merge commits for pull requests.
- **L10.** Don't delete a branch another session may still use. **Check:** branches are deleted only by the owner.
- **L11.** Don't commit generated test output, `node_modules` or large binaries not meant for the site. **Check:** pull request file list.
- **L12.** Binaries that ship on the site (images, vendored libraries) are listed in DATA_SOURCES.md with their origin and license. **Check:** every binary under `public/` has an entry.
- **L13.** Pull from `main` before pushing a long-lived branch, and resolve conflicts by reading both sides. **Check:** no merge conflict markers in the diff (`<<<<<<<`).
- **L14.** Push with `git -c push.negotiate=true push -u origin <branch>` from this shallow clone. **Check:** session report.
- **L15.** Open pull requests through the REST API (`gh api repos/jonathansewe/World_globe/pulls …`); GraphQL is blocked here. **Check:** session report.
- **L16.** Link the pull request to the PLAN.md milestone or the owner request it serves. **Check:** description.
- **L17.** Keep pull requests reviewable on a phone: aim for under about 600 changed lines of code, excluding generated data. **Check:** diff stat.
- **L18.** Never rewrite published history to hide a mistake; fix it with a new commit. **Check:** log review.

## M. GitHub Actions

- **M1.** Actions fetch data and commit JSON; nothing runs at visit time (static site only). **Check:** no workflow deploys a server.
- **M2.** Refresh workflows run only on `main` (schedule or manual), never on work-branch pushes. **Check:** each `refresh-*.yml` has `schedule` and `workflow_dispatch` only.
- **M3.** CI runs on every pull request and every push to `main`. **Check:** `ci.yml` triggers.
- **M4.** Workflows use `shell: bash`, which adds `-o pipefail`, so a failing command in a pipe fails the step. **Check:** `defaults.run.shell: bash` in each workflow. (On 2026-12-11 `refresh-worldbank.yml` doesn't set it yet: fix in the next workflow change.)
- **M5.** Every workflow sets `timeout-minutes`. **Check:** grep `timeout-minutes` in each job.
- **M6.** Leader changes open a pull request; other refreshes commit directly only when the data changed. **Check:** workflow steps.
- **M7.** Commits by Actions use a clear bot identity and message. **Check:** `git log --author=github-actions`.
- **M8.** A failing refresh fails loudly (red run), never commits partial data. **Check:** fetch scripts exit non-zero on error (F21, D19).
- **M9.** Count Cloudflare builds: refresh commits trigger deploys, and the free plan's build quota (📄 500 per month) must not be exceeded. **Check:** schedules add up to about 40 builds per month, as PLAN.md estimates; any new schedule updates that estimate.
- **M10.** No secrets in workflows; none are needed. **Check:** no `secrets.` references besides the default `GITHUB_TOKEN`.
- **M11.** Dead links are never silent: the TV link check opens an issue listing them, and the weekly wars check fails its run (red) so the owner sees it. **Check:** `tv-links.yml` has an issue step; `check-wars.yml` exits non-zero on a dead link.
- **M12.** Upload test screenshots as artifacts, even on failure. **Check:** `if: always()` on the upload step.
- **M13.** The repository setting "Allow GitHub Actions to create and approve pull requests" must be on for the leaders review path; the owner sets it. **Check:** PLAN M4 notes it.

## N. Licensing and attribution

- **N1.** The whole repository is GPL-3.0 (`LICENSE`), because the historical borders data is GPL-3.0. **Check:** `LICENSE` and `package.json` say GPL-3.0.
- **N2.** Third-party data keeps its own license and is credited as DATA_SOURCES.md lists. **Check:** About lists every source.
- **N3.** World Bank: "Source: World Bank, World Development Indicators (CC BY 4.0)" with a link. **Check:** About and panel.
- **N4.** GDELT: "News data: The GDELT Project" with a link. **Check:** About and news panel.
- **N5.** Historical borders: "© André Ourednik and contributors, GPL-3.0" with links to the repo and `SOURCE.md`. **Check:** About.
- **N6.** NASA imagery: NASA named wherever the satellite image is shown. **Check:** About and legend.
- **N7.** Wikidata, Natural Earth, iptv-org and globe.gl are credited as a courtesy. **Check:** About.
- **N8.** The About page links to `LICENSE` and to the source code. **Check:** smoke test.
- **N9.** No data under a license that adds restrictions GPL-3.0 forbids (non-commercial, no-derivatives). **Check:** D25.
- **N10.** Wikipedia (CC BY-SA 4.0) is linked, not copied. **Check:** E48.
- **N11.** The vendored globe.gl keeps its MIT license file next to it. **Check:** `public/vendor/globe.gl-LICENSE.txt` exists.
- **N12.** Any new dependency's license is checked for GPL-3.0 compatibility before use. **Check:** B14.
- **N13.** No logos or trademarks of broadcasters, news outlets or governments are copied onto the site. **Check:** no image files besides the satellite textures and the inline favicon.

## O. Hosting and deployment

- **O1.** Cloudflare Pages publishes only `public/`. **Check:** after deploy, `/scripts/`, `/tests/` and `/CLAUDE.md` return 404 on the live site.
- **O2.** Production is `https://world.jonathansewe.com`, deployed from `main` by Cloudflare's Git integration; there is no deploy workflow and no Cloudflare token in GitHub. **Check:** no deploy job in `.github/workflows/`.
- **O3.** Every pull request gets a Cloudflare preview URL; check visual changes there before merge when it exists. **Check:** pull request notes the preview URL.
- **O4.** The custom domain is added in the Cloudflare dashboard before the DNS record, to avoid a 522 error. **Check:** PLAN.md hosting notes.
- **O5.** `public/_headers` controls caching and security headers; overlapping rules are avoided because Cloudflare joins their values. **Check:** rules are listed file by file, as in the current file.
- **O6.** TLS must be valid on the live domain. **Check:** PLAN M1 box records it.
- **O7.** The site has no build step: what is in `public/` is what is served. **Check:** Cloudflare build command is empty.
- **O8.** Cloudflare free-plan limits (📄 20,000 files per deployment, 25 MiB per file) are confirmed from Cloudflare docs before M1 is marked done. **Check:** PLAN M1 box.
- **O9.** If Pages is deprecated, migrate to Workers static assets with a `wrangler.jsonc` pointing at `public/`, in its own pull request. **Check:** PLAN.md hosting note.
- **O10.** The portfolio site (jonathansewe.com) links to this project; its project card is updated in that repo, never from this one. **Check:** no file here edits the portfolio.

## P. Documentation

- **P1.** README.md explains how to run the site, the architecture and the licenses as they are today. **Check:** README matches `package.json` scripts and folders.
- **P2.** PLAN.md status lines are updated in the same pull request as the work. **Check:** pull requests that change behaviour touch PLAN.md when a check's status changes.
- **P3.** DATA_SOURCES.md tags (✅ / 📄 / ⚠️) are updated whenever something is verified (CLAUDE.md). **Check:** diff shows tag changes with dates.
- **P4.** Every vendored or downloaded file has its origin recorded: URL, date, version or hash. **Check:** `SOURCE.md` files and DATA_SOURCES.md entries.
- **P5.** Docs never contain session links, secrets or personal contact details (G3, G4).
- **P6.** Docs are written in plain English, define technical terms on first use, and avoid long paragraphs. **Check:** review.
- **P7.** "Known limitations" in README lists limits that are by design, so they aren't reported as bugs. **Check:** README section exists and is current.
- **P8.** Every script in `scripts/` starts with a comment saying what it does, its inputs, its outputs and how to run it. **Check:** first lines of each script.
- **P9.** Decisions with a date and a reason are recorded where they apply (PLAN.md notes). **Check:** each "Changed …" note has a date.
- **P10.** This file's rule count in the Contents section stays correct. **Check:** count the numbered rules when editing.

## Q. Changing these rules

- **Q1.** Only the owner approves changes to RULES.md. An agent may propose changes in a pull request. **Check:** RULES.md changes merge only through the owner.
- **Q2.** A rule is changed or removed with a note saying what it was and why it changed, like PLAN.md's "Changed …, was …" notes. **Check:** `git log -p RULES.md`.
- **Q3.** A new rule needs a **Check:**. **Check:** every numbered rule has one or points to another rule that does.
- **Q4.** Rule numbers are never reused. A removed rule keeps its number with "Removed (date): reason". **Check:** numbering has no silent gaps.
- **Q5.** When a rule names a file, script or test that is renamed, the rule is updated in the same pull request. **Check:** grep RULES.md for each renamed path.
- **Q6.** If following a rule would cause harm (for example publish wrong data), stop, follow the harm-avoiding path, and report the conflict so the rule can be fixed. **Check:** the report names the rule and the conflict.
