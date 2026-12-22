## Renderer review • 2026-12-22

Implementation `b2140864417e587597b163a1a2e2ac06f8b78155` on #56 `923d2c4c26e8138dfba94050769f35008bf97f2d`. CPU profiling found the longest startup callback in polygon construction and a larger resize stall opening a country on mobile. Draw both faces of the transparent country materials together. The first phone map retains 242 features and 711 meshes in 2,135 draws, down from 3,557.

Three paired Chromium 156 SwiftShader runs at 412 × 823, 1.75 DPR, 4 Mbps and 120 ms latency tapped Libya on the first frame with visible land. Median time from touch dispatch to the first frame with the panel title fell from 9.724 to 5.920 s. First visible land was effectively unchanged at 7.821 versus 7.779 s. Three separate Lighthouse 13.9.1 mobile runs per revision had the same Performance median of 63. Startup blocking time rose from 7.190 to 7.298 s. No physical phone result.

Local `node scripts/smoke-atlas.mjs`, `npm ci --offline`, `npm run validate` (242 features), `npm run test:unit` (70) and `npm test` (99) passed. Next review the exact head, preview, real-device GPU and resize behavior. Performance remains below the target of 80. No deployment.

## Mobile startup review • 2026-12-21

Stacked on #55 at `942f6a810ad8722f5e2362267a25c81522377c73`. Implementation `f5b3be06381cebe2ae0dfc02af4ce8dd4cc7803b` overlaps map requests with the renderer, starts Layers closed on phones and reuses one WebGL 2 context. No data changes. The first browser run paused before a marker appeared, reproduced twice in three trials. Test fix `7d59065866f1ee077754463489e8c84de7729dd9` waits for visibility before pausing. Local `node scripts/smoke-atlas.mjs`, `npm ci --offline`, `npm run validate` (242 features, 0.73 MB), `npm run test:unit` (70) and `npm test` (98) passed. See startup.png in the screenshots artifact.

At the root, three fresh mobile Lighthouse 13.9.1 runs per version scored 25, 14, 25 on #55 and 64, 64, 64 here. Chromium 156 used SwiftShader with simulated mobile throttling and an uncompressed loopback server. Median first paint improved from 11.76 to 0.91 s. Total blocking time remained high at 7.39 s. In four alternating pairs at 4 Mbps, the first observed complex map draw was slower (7.52 to 8.15 s). A second rotating test recorded a full-size oriented globe sooner (10.03 to 7.93 s, three runs each). First-draw gains are inconclusive.

Next check exact-head CI and preview, then profile the renderer and map construction on a compressed hosted build and physical phones. M6 Performance remains 16 points short locally. Independent review and live verification remain open.

## Combined review • 2026-12-21

Implementation `973cf7092685e38977f43aecb87e0c12df218fc1` includes #50–54 on main `305538f7a08379e01d6e5ec03e14d3f2d5072f94`. Kept the World Bank refresh and all 219 locality files as published. The offline HTTPS recount corrected nine counts, preserving freshness, empty intervals and all 21 failures for the 15:20:42 UTC index. A second recount was clean. The Stockholm case study links to the 1972 UN Yearbook, p. 319.

Main passed validation and 49 unit tests. Its browser run passed 86/87 because Italy's missing-file test could reuse a cached fixture. The combined candidate installs the route before sampling. Checked keyboard entry, dismissal and focus with Layers, phone rotation, and the missing-renderer regression. Local `npm ci --offline`, `npm run validate` (242 features), `npm run test:unit` (70), `npm test` (96), `node scripts/smoke-atlas.mjs`, the 17-place check and `git apply --reverse --check --cached` passed. No inverse patch was applied.

Next use docs/ATLAS-MAINTENANCE.md to check the final PR head, base and independent review. Public requests stopped at the network proxy. A hosted preview and physical iPhone and Android tests remain open. For a failed preview obtain the first error, phase, root, commands and asset directory from authorized build logs.

# Atlas review • 2026-12-16

Base 5ea096e on main. Only open PR was the automated #38, reviewed separately. No active builder found. Ordered work list: foundation, wars, news, guide, time, Earth, people, deep time, classroom, release. Each section records the implementation commit before this log update.

Baseline: npm ci failed writing the home cache, npm ci --cache /tmp/atlas-npm passed (224 packages). npm run validate passed (0.69 MB). npm run test:unit passed 49/49. PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers npm test could not launch because the directory is missing. Browser runs below use PLAYWRIGHT_BROWSERS_PATH=/tmp/atlas-pw with system Chromium at Playwright's expected executable path, software WebGL. Phone checks emulate touch in Chromium. No hardware or Safari measurements.

### 01 Frame the interactive globe with search, layers and time · 2e7c2eb15ef03366c4f8fb73ee2b5ea11325b827

npm run validate passed (0.70 MB). npm run test:unit passed 49. node tests/atlas.mjs http://localhost:8765/ passed at 1280 × 800 and 390 × 844, including keyboard dismissal and touch input. See atlas-1280.png and atlas-390.png in test-results and CI artifacts. Full npm test and Cloudflare checks pending. Next review the exclusions in #38.

### Batch 1 keyboard review • ba7beccd2ad8b0599d3bc80c253d06690bf9fa17

2026-12-16. With Layers closed and Search focused, the new checkEscape test failed on f07c278 because Escape moved focus to the closed summary. The handler now changes focus only after an actual dismissal. The focused Playwright check at / passed at 1280 × 800 and 390 × 844 after the fix, including search clearing, a second control, the native About dialog and open Layers. Chromium used software WebGL and emulated phone dimensions. node --check, npm run validate (0.70 MB) and npm run test:unit (49) passed. The old Workers preview failed. Recheck the changed head’s full browser suite, preview and independent review before promotion.

### Batch 1 check update • c3cd776d87cec85d6194514c99f39a28a1e98050

The baseline run started before editing, so later page loads could see changed files. It passed 86 checks and failed the relative slider sweep (115255 vs 80675 ms while visual capture also ran). On the saved revision PLAYWRIGHT_BROWSERS_PATH=/tmp/atlas-pw npm test passed 89 checks, including the same sweep at 83098 vs 88758 ms. No threshold changed.

PR #39 CI run 49742567776 failed in browser smoke. The logs redirect to an inaccessible blob host. Workers check 153234725718 failed with no preview, as did the Workers checks for #37 and #38. No merge. Added check annotations for failed expectations. Outstanding items include CI, preview and Dot review.

### 02 Review conflict IDs and make crowded years navigable · c2fdf398466879f8364e82505804c4dcf64a7d40

node scripts/review-wars.mjs --write generated 1,250 records in 15 files from two existing commits. npm run validate passed. npm run test:unit passed 50. Chromium at / with 1914 selected listed 23 recorded wars, no more than 60 markers, directory opened a two-source panel (wars.png). No live query or physical phone check. Pending Cloudflare failure on #39, full regression and independent classification review. Next audit news state.

### 02 Keep three more register-backed conflicts after the ID check · 028818173ac482c7684a06ebcecc51191beeb396

Follow-up on 2026-12-16. node scripts/review-wars.mjs --write produced 1,253 unique records. npm run validate passed at 0.70 MB and npm run test:unit passed 50. Chromium at the root showed exactly one matching directory entry for each 1899, 1900, 1901, 1931 and 1974 test. See DATA_SOURCES.md 12a for differing date ranges. Remaining exclusions need independent review. Reconcile this follow-up before promoting later batches.

Stack review 02 at b3139e20f393ad9383eeec40ff74d65e58a1f457 on claude/atlas-01-frame. The patch includes the preceding review changes. npm run validate passed and npm run test:unit passed 50. Remote checks and independent review remain open.

### News freshness • 2026-12-19 · 95a481d69fe282e834cd7d7e734e9dc2b71a735c

Stacked on #50 (0b8fa17). Search reproduced a hidden empty result after a later failed check. Both empty paths now keep the result and the warning. Local npm run validate passed (242 features), npm run test:unit passed 64/64 with isolated collector fixtures, npm test passed 95 browser checks. No production fetch. A wholly failed run publishes nothing by design. Next checks are independent review and a green hosted preview.

### 03 Review follow-up · 28cd33169d2012071fc30b4118ac71739cd49d24

The collector, saved counts and panel now share one HTTPS article rule. Mixed responses keep valid rows. All-invalid nonempty responses fail without replacing the last snapshot. An offline collector fixture verified the previous file was byte-identical after that failure and a genuine empty result recorded a new check.

The new regression cases failed before the fix. The initial validator caught CHN counting one HTTP link. `node scripts/recount-news.mjs` changed only that count from 20 to 19 and a second run changed nothing. `npm run validate` passed (0.70 MB), `npm run test:unit` passed 55 and syntax checks passed. Chromium at / passed Search with mixed, legacy unusable and fresh empty fixtures without URL.canParse. A 390×844 emulation displayed all 19 HTTPS links from the saved CHN file. No live collection or physical phone test.

Full browser and remote check outcomes go in #41. Keep the preview and independent review gates. Reconcile downstream heads before promotion, keeping both the release branch's emptyAt override and the filtered count, then retest.

### 03 Separate stale, failed and missing outlet snapshots · a029239f6c5b8b2fd1056d0aa78bebdb399296b9

npm run validate and npm run test:unit passed (52). Playwright at / confirmed Germany failed, Aruba stale empty, Japan absent and Albania retained articles with run time. Fixture tests cover exact successful times and invalid GDELT shapes. Live provider and CI pending. Next country guide.

Stack review 03 at 1bba92a12c5518864fee7dfc400da322a7d083f6 on claude/atlas-review-02-wars. The patch includes the preceding review changes. npm run validate passed and npm run test:unit passed 52. Remote checks and independent review remain open.

### 04 Put facts and citations first with keyboard section navigation · 1ba8b4629930b062730b4bf13baee4046ab32e51

Validation passed. Unit tests passed 52. Chromium at / opened Germany, navigated all four guide sections and verified the 1914 panel hides navigation. No broadcaster verification added. Next shared time controls.

Stack review 04 at 7aae1f91090857491ede868f3045ff8978f49543 on claude/atlas-review-03-news. The patch includes the preceding review changes. npm run validate passed and npm run test:unit passed 52. Remote checks and independent review remain open.

### 05 Playback review · 49c1ddcfb702af052d6e6d6b4c4a3b4e98467b99

On d84f56e the existing suite passed 89 browser checks, but the delayed-response regression failed. A stale 1920 response paused a restart, a paused load still selected 600, and restarting with a shared 700 request scheduled two timers. Each Play now owns its timer. Pause invalidates pending playback work and the slider tracks the visible map until a playback step succeeds.

Local `npm ci --offline --no-audit --no-fund`, syntax checks, `npm run validate` and `npm run test:unit` passed (52 tests). `npm test` passed 90 checks including the new keyboard playback regression at /. The cached map switch took 176 ms. `npm run test:memory` passed with a JS heap change of −14.6 MB over ten sweeps. The local browser runs used software WebGL and an isolated port because 8123 was occupied. See #43 for remote results. Physical phone testing, preview and independent review remain open.

Before promotion carry #39 through #40, #41 through #42 and then this fix through #44–49 in stack order. Retest each updated head. Keep the topic and classroom calls to pause, the release hash guard, and the release emptyAt override when counting usable news rows. No downstream branches changed here.

### 05 Play dated border snapshots and recover from failed jumps · db29d7dc2d38a7a4cfcca5c3a4cd2fd83659d8e2

Validation and 52 unit checks passed. Chromium at / selected 1914, checked historical availability, toggled play and pause with Space, and forced a failed 600 map load with the present date restored. Full regression pending. Next Earth case studies.

Stack review 05 at f74d21d37487df7b5a54084a429aa4a79945126d on claude/atlas-review-04-guide. The patch includes the preceding review changes. npm run validate passed and npm run test:unit passed 52. Remote checks and independent review remain open.

### 06 Add a reusable source-checked case study loader and Earth examples · 39bea32863bcf8e7942c8619c573e8076f8f517a

node scripts/build-topics.mjs, validation and 54 unit tests passed. Chromium at / jumped to each USGS year, checked the point and source links, then returned to the present and observed No data. Three selected events only. Next historical examples.

Stack review 06 at 5ccf81a30ee4a441974afdc9d67a136e0c4bc0d0 on claude/atlas-review-05-time. The patch includes the preceding review changes. npm run validate passed and npm run test:unit passed 54. Remote checks and independent review remain open.

### Environment and society • 2026-12-20 · 6434664fc6c79d9c3b972eb1a21fc9d1f55c4682

Stacked on #50 (0b8fa17). All 17 Natural Earth anchors and 46 historical NASA maxima matched. NOAA and NASA separately report the 2026 peak. Local npm run validate passed, npm run test:unit passed 64/64 and npm test passed 95 browser checks. The footer overlap reproduced before the fix. Confirmed rendered Rio evidence and four shared links including the 1995 gap. The Stockholm source was checked via indexed UN text only. Review the open host and physical-device gates. Preserve newer news on main when integrating.

### 07 Map selected migration, city and trade history with date limits · fc79c21cb606b4c20a22ad340c266d574a6e59ed

Ran node scripts/build-topics.mjs, validation and 54 unit checks. Chromium at / checked all three starts, inclusive 1880 trade terminus and 1881 out of range. Locations use Natural Earth city points. No speculative routes. Next deep time.

Stack review 07 at 220dde110bf9d5661885969a87f2750e2347ed5e on claude/atlas-review-06-earth. The patch includes the preceding review changes. npm run validate passed and npm run test:unit passed 54. Remote checks and independent review remain open.

### 08 Jump to two deep-time readings and annual Antarctic ozone data · a2872e36453b862d283781571d6275f466481169

Validation, 55 unit tests and root Chromium checks passed, including both era readings, 1985, missing 1995 and 2025. Nine topics total including the two readings. No simulated ancient coastlines or 20-topic claim. Next classroom queue.

Stack review 08 at e89b503c1100c800d9eb770247a8bacdded84473 on claude/atlas-review-07-people. The patch includes the preceding review changes. npm run validate passed and npm run test:unit passed 55. Remote checks and independent review remain open.

### Teacher guide • 2026-12-19 · 0a7650dacfb79a44dafda83f14a85adaac40c4e0

Stacked on #50 (0b8fa17). Run node scripts/build-lessons.mjs to regenerate both outputs. Local npm run validate passed (242 features), npm run test:unit passed 65/65 and npm test passed 96 browser checks. Rechecked Classroom and the WebGL fallback after clarifying new-tab labels. Chromium printed one A4 and one Letter page with all readings, questions and source URLs. No media requests. Independent review, hosted preview and physical device checks remain open.

### 09 Queue three text lessons with optional NASA source links · 3e180b03bad49a28f63a00e2565b975f4e8d6b85

node scripts/build-lessons.mjs, npm run validate and 55 unit checks passed. Chromium exercised the queue, next, remove, add and Escape, with zero external requests. Source playback and rights to rehost are unverified. Next release checks.

Stack review 09 at a3e30a092ac571d21d2e36152f6a6416f982dc65 on claude/atlas-review-08-climate. The patch includes the preceding review changes. npm run validate passed and npm run test:unit passed 55. Remote checks and independent review remain open.

### Maintenance and rollback • 2026-12-20 · 941c0779ebe81a7cc884a8c19399eb8296a12edd

Stacked on #50 (0b8fa17). Local node scripts/smoke-atlas.mjs and npm run validate passed. npm run test:unit passed 65/65. On Dec 19 node tests/atlas-session.mjs completed 14 cycles in 320 seconds with active SwiftShader rendering. Post-GC heap rose 25.08 to 26.33 MiB. All samples had one document, 1,949 nodes and 90 listeners. Follow docs/ATLAS-MAINTENANCE.md for the review-only rollback path. No live check against this unpublished version. Physical device, hosted preview and independent review remain open.

### 10 Verify shared views and isolate browser test servers by checkout · ed4b59280f57aaccc3573e4a1660d301d7d6c4e1

Blocked by the #39 Workers preview and independent review for f07c2785f1aa5fd7d0c2cabd894c9a3475b05bb8. GitHub run 49744078619 passed both jobs on that SHA. CI and preview remain outstanding for all follow-ups. This local tree predates f07c278 diagnostics and the separately tested batch 2 data correction at 0288181. Reconcile both when preparing sequential PRs, then rerun on each exact revision.

A first npm test reached another checkout on port 8123 and timed out waiting for the era control. Discarded that run and added unique loopback ports plus a regression test. node --check passed for source, script and test modules. npm run validate passed at 0.73 MB gzipped. Removing the lesson cache rule in a temporary copy failed validation as expected. npm run test:unit passed 57/57. PLAYWRIGHT_BROWSERS_PATH=/tmp/atlas-pw npm test passed 91 checks at the isolated public root, including 1280, 390 and 320 widths. Software WebGL cached map change 435 ms, slider on 135444 ms vs off 142812 ms over 51 steps. npm run test:memory on the verified checkout before port isolation measured −11.6 MB JS heap change over ten traversals (limit 50 MB). Ten static layout samples and twelve CSS colour samples (lowest 9.76:1) passed. No composited contrast audit, Lighthouse, physical iPhone, GPU memory, production change or deployment smoke. News provider edge cases and live TV used fixtures. Next inspect Cloudflare failure and complete independent review before any merge.

### 10 Keep the globe clear of Search on short phone screens · 9b8560daa5d3d64197e21bfb09fd9621787b177d

The earlier non-overlap check considered controls only. The saved 320×568 image showed part of the globe under Search. Resize now reserves room for the header and zoom buttons. Both phone tests measure the projected globe silhouette against those controls. node --check, npm run validate (0.73 MB), npm run test:unit (57) and node tests/atlas.mjs http://127.0.0.1:8789/ passed at 1280, 390 and 320. See the updated 320 screenshot. Real iPhone, Workers preview and independent review remain open. Next run each focused PR against its then-current base.

Stack review 10 at 02f15b58929f26d29d2d36f2487889359a4885b3 on claude/atlas-review-09-classroom. The patch includes the preceding review changes. npm run validate passed and npm run test:unit passed 57. Remote checks and independent review remain open.

### Topic expansion • 108dd90c276222e0772eab3f9ce2fc5932fa568d

Stacked on the release checks at 14e1fdf392d1813ea1cc4c9b2923c7cce89c9bec. First ten batches now have draft PRs #39 through #48. No merge. The Workers preview for #39 still shows failure. This is a follow-up to the subject coverage in batch 8.

On 2026-12-16 node scripts/build-topics.mjs and node scripts/check-topic-places.mjs with the pinned Natural Earth file passed for 14 anchors. node --check passed. npm run validate reported 20 case studies including two readings, 0.73 MB initial weight and all checks passed. npm run test:unit passed 59 with no failures. Playwright checkRelease at / in software WebGL exercised all 18 mapped dates and both readings. At 390 × 844 the phone test selected Manaus, advanced a year, verified two links, no horizontal overflow and the date and value after reload. See atlas-river.png in the test artifact. Full suite, GitHub checks, independent review, preview and real hardware are separate gates. Next check the exact draft head before promotion.

### Topic navigation review · 734864767346b8f226e95f9e23bebc1de6926fd0

At 3901aa1 all 92 existing browser checks passed. A delayed topics response then reopened a reading over Japan. Navigation to Germany and a river map left the previous dialog open. Hash changes now clear pending work before waiting for border data, and a queued close event cannot reset the next selection. A temporary copy with the guard removed failed the river assertion.

Local syntax checks, `npm run validate`, `npm run test:unit` (59) and the final `npm test` (93) passed at /. The first concurrent run exceeded the 25% slider sweep limit. Two isolated runs passed that check, the last at 75.1 s on and 67.9 s off in software WebGL. An earlier isolated run exposed the random news fixture caching Italy before its 404 was registered. Test-only fix 89c2a97a9347a103e69571c3a039affbbba20e42 registers the same fixture before sampling. All 11 news checks also passed with Italy deliberately sampled first.

See #49 for remote status. Independent review, a successful preview, hardware checks and revalidation after integrating earlier drafts remain open.

## Combined review · 2026-12-19

Local application checkpoint `ddab9d084bc078cae05f9937a2be8019ff96bb47` on main `75ec99ba1d5fcb7643789994c5e9cd56617cf93d`. This is a draft for testing the assembled changes. Existing individual drafts remain separate. Do not promote either path until the current head and base, independent review and hosted preview are verified.

- Replayed the eleven reviewed inputs #39–49 in order. Commit messages identify the exact input heads. Kept native Escape handling at the deep-time change, both topic and news imports, guarded playback, and the empty-window override when filtering HTTPS counts. The public application outside the news folder matches the 16 December integration rehearsal.
- Kept all 140 country files byte-identical to main and every non-count field in the 17:04:48 UTC index, including 19 failures. Running `node scripts/recount-news.mjs` twice changed five counts on the first pass only. CHN 20 → 19, DEU 17 → 14, IDN 20 → 19, KOR 20 → 13 and NGA 6 → 5. The panel and index now agree on 719 usable links across 58 localities. No live collection. Added offline recount and retained-window panel fixtures.
- Baseline main passed data validation, 49 unit tests and 87 Chromium checks with only the test port isolated. The combined tree passed `npm ci --offline --no-audit --no-fund`, syntax checks, `npm run validate` (0.73 MB), `npm run test:unit` (63) and `npm test` (95). Cached map switch 134 ms in software WebGL. The desktop and 390 and 320 px viewports are emulated. Search confirmed nine countries and the retained-window fixture at / with Python and local Workers emulation.
- PLAN.md describes an empty Pages build and public/ output. GitHub instead reports Workers Builds. No Worker entry point, Wrangler config, pinned Wrangler or remote preview command is tracked. A separate Wrangler 4.176.0 CLI at the root of main, #49 and this candidate rejected `wrangler versions upload --dry-run` for a missing entry point. Adding only assets required a name, then a compatibility date. `wrangler versions upload --dry-run --assets ./public --name world-globe --compatibility-date 2026-12-16` passed all three. These are local inputs, not confirmed hosted settings. Local Workers served the expected headers and excluded tests, scripts and repository files.
- The existing #49 preview has no diagnostic annotations. Its build log is needed to identify the first failing stage and compare the working directory and commands with main. No hosting or workflow settings were changed. See the combined draft checks for the exact hosted result. Physical-device testing remains open.

### Combined draft #50 · 2026-12-19

The first head 412929e025393ec8fe37f6261144c967d69937a4 passed the ten-sweep JS memory check (−12.7 MB) and the main CI job. The reporting-only TV step in run 50520954484 flagged AESTV.ml as closed. A pinned metadata check confirmed that one finding. Removed only the closed link and checked all remaining entries against the same source revision. See DATA_SOURCES.md for provenance.

The automatic Workers preview failed with zero annotations and no hosted URL. Its actual command, working directory and first error are unavailable here. Keep preview, independent review and physical device checks open. The draft description tracks the final head and evidence.
