# Plan

Six milestones, plus M3b (wars layer) added after M3. Each one ends with **acceptance checks** that pass or fail and are, where possible, automated. A milestone is done only when every check passes. Data facts and risks referenced here are in [DATA_SOURCES.md](DATA_SOURCES.md).

## Architecture decisions (apply to every milestone)

| Decision | Choice | Why |
|---|---|---|
| Hosting | **Cloudflare Pages**, custom domain `world.jonathansewe.com`, output directory `public/` | Free, static, HTTPS, global CDN, and a preview URL for every branch or PR. The repo doesn't need to be public. See *Hosting* below. |
| License | **GPL-3.0** for the whole repo | Required anyway by the historical borders data, and simpler than a split license. |
| Runtime code | Vanilla ES modules, no framework, no bundler | Small surface, nothing to compile, easy to learn from. |
| Globe | globe.gl `2.46.2`, pinned (vendored in `vendor/`) | MIT, simplest WebGL globe, no token. |
| Slow-changing data | **Build-time snapshots.** Scheduled GitHub Actions fetch the data and commit JSON to `data/` | Avoids CORS and rate-limit risk, makes loads fast and keeps working when an API is down. Not a backend: nothing runs when a visitor loads the page. |
| Live data | Only GDELT news is fetched from the browser | News is the one thing that must be fresh. |
| Join key | One `data/country-index.json` built from Natural Earth: `ISO_A3_EH → {wb, fips, qid, name}` with an override table | Natural Earth's raw codes contain known errors (France/Norway `-99`, Kosovo `KSV` vs `XKX`, missing FIPS). |
| Secrets | **None, ever.** No API keys in the repo or the browser | Every source is keyless. |
| Tests | Node scripts for data validation, Playwright for browser smoke tests | Playwright is already installed in the dev container. |

Planned layout:

```
public/                 ← the ONLY directory Cloudflare Pages publishes
  index.html
  _headers              Cloudflare Pages response headers (cache, security)
  src/                  app modules (globe, panel, slider, news, tv)
  data/                 generated JSON + simplified GeoJSON (committed)
  data/history/         simplified historical borders + SOURCE.md
  vendor/               pinned globe.gl build
  tools/cors-check.html M1 diagnostic page
scripts/                build-time fetch/transform scripts (Node 20+), not deployed
tests/                  Playwright smoke tests + data validators, not deployed
.github/workflows/      scheduled data refresh + CI checks (no deploy job)
LICENSE                 GPL-3.0
```

Why `public/`: Cloudflare Pages serves everything in its output directory. If that were the repo root, `scripts/`, `tests/`, `.github/` and `CLAUDE.md` would be on the public site too.

Throughout this plan, `data/…`, `vendor/…` and `tools/…` mean paths inside `public/`.

### Hosting: Cloudflare Pages

- **Deploy method:** Cloudflare's **Git integration**. Connect the GitHub repo in the Cloudflare dashboard with production branch `main`, build command empty, and output directory `public`. Every push to `main` deploys to production. Every other branch or PR gets a preview at `<branch>.<project>.pages.dev`.
  - This needs **no Cloudflare token in GitHub** and no deploy workflow.
  - The scheduled data Actions commit to `main` (or merge a reviewed PR), and that push triggers the redeploy.
- **Custom domain:** In the Pages project, go to *Custom domains*, add `world.jonathansewe.com`, and only then create the DNS record.
  - If `jonathansewe.com` uses Cloudflare DNS, Cloudflare creates the record itself: a proxied `CNAME world → <project>.pages.dev`.
  - If DNS is elsewhere, create that CNAME at the DNS provider.
  - Creating the CNAME *before* adding the domain in the dashboard gives a 522 error.
- **Free-plan limits to check in M1 (📄 from Cloudflare docs; not verified here):** 500 builds per month, at most 20,000 files per deployment, and at most 25 MiB per file. Our data is far below these, but the scheduled Actions spend builds: roughly 30 daily plus 8 weekly, about 40 per month.
- **Platform note:** Cloudflare now promotes *Workers (static assets)* for new projects, but Pages is still supported. Pages is the choice here because it needs no config file. If Pages is ever deprecated, moving to Workers static assets means adding a `wrangler.jsonc` that points at `public/`.

---

## M1: Skeleton, globe, present-day borders, CORS check

> **Status (2026-11-27): code complete, not done.** Every check that can run without hosting passes (see the boxes below). The checks that need Cloudflare Pages or a real phone browser are still open, because the user can't reach Cloudflare right now. **The user decided on 2026-11-27 to start M2 and M3 in parallel while those checks wait.** This is an explicit exception to "finish one milestone before the next", not a change to M1's checks. M1 stays open until every box is ticked.

**Scope**
- `index.html` renders a globe with Natural Earth **50m** countries (vendored and simplified).
- Hover highlights a country. Click opens a side panel showing its name and codes (ISO3, FIPS, Q-id) from `country-index.json`.
- `scripts/build-country-index.mjs` generates the join table, including overrides.
- `tools/cors-check.html` calls every runtime candidate endpoint from a real browser and prints `ok / blocked` per host.
- Cloudflare Pages project connected to the repo (output dir `public`), with custom domain `world.jonathansewe.com`.
- `public/_headers` sets long-lived caching for `data/history/*` and `vendor/*`, and short caching for the other `data/*.json`.

**Acceptance checks**
- [ ] The site is live at **https://world.jonathansewe.com** with a valid TLS certificate, and the console shows no errors on Chrome, Firefox and Safari (latest).
- [ ] Only `public/` is deployed: `https://world.jonathansewe.com/scripts/`, `/tests/` and `/CLAUDE.md` all return 404.
- [ ] A pull request gets a working preview URL, and merging to `main` updates production with no manual step.
- [ ] `curl -I` on a history file shows the long `Cache-Control` set in `_headers`.
- [ ] The Cloudflare free-plan limits are confirmed in the Cloudflare docs and recorded here (replacing the 📄 tag).
- [x] The globe shows every feature of the 50m file. Clicking France shows `FRA`, Norway `NOR`, Kosovo `XKX` (the `-99` trap is handled). *(2026-11-27: `npm run validate` and `npm test` pass.)*
- [x] The validator confirms every feature has a non-empty, unique join key. Unmatched features are listed explicitly, not silently dropped. *(2026-11-27: `npm run validate` and `npm test` pass.)*
- [ ] `cors-check.html` results for GDELT, World Bank and Wikidata are recorded in `DATA_SOURCES.md`, and every ⚠️ item there becomes ✅ or ❌.
- [ ] The GDELT news architecture is decided from that result (direct fetch, JSONP, or build-time headlines) and written into this plan.
- [ ] Initial page weight is ≤ 1.5 MB gzipped. First globe render takes ≤ 3 s on desktop broadband (Lighthouse, throttling off).
- [x] Works at 390 px wide (phone): the panel becomes a bottom sheet and nothing scrolls sideways. *(2026-11-27: `npm run validate` and `npm test` pass.)*
- [x] With WebGL disabled, the page shows a readable fallback message instead of a blank page. *(2026-11-27: `npm run validate` and `npm test` pass.)*

## M2: Country statistics (World Bank)

> **Status (2026-11-27): 5 of 6 checks pass.** Open: the spot check against data.worldbank.org, which couldn't be reached from the build container.

**Scope**
- `scripts/fetch-worldbank.mjs` downloads `SP.POP.TOTL` and `SP.DYN.CBRT.IN` with `mrnev=1`, drops aggregates (`region.id == "NA"`), and writes `data/countries.json` with value, year and `lastupdated`.
- A weekly scheduled Action reruns the script and commits only if the data changed.
- The panel shows population and birth rate, each with its **year** and source. A choropleth toggle colours countries by either metric.

**Acceptance checks**
- [x] `countries.json` contains no aggregates. The validator fails if an ID like `WLD`, `EUU` or `HIC` appears. *(2026-11-27: Action run 46080333000 wrote 217 countries and excluded 79 aggregates; validator checks a 48-code aggregate list)*
- [x] Every Natural Earth feature with a World Bank code shows values. Taiwan, Western Sahara and the other no-data features show "No data", never `0`. *(2026-11-27: validator lists the 27 features with no World Bank series of their own; smoke test shows Taiwan as "No data")*
- [ ] Spot check: Germany, India, Nigeria, Brazil and Japan match data.worldbank.org exactly (value and year).
- [x] Every number displays its year and a "World Bank, WDI (CC BY 4.0)" credit. *(2026-11-27: smoke test (Germany: 83,491,249 (2025), 8.1 per 1,000 (2024)))*
- [x] The choropleth legend uses a colour-blind-safe scale, and the classes are labelled with real values. *(2026-11-27: viridis, quintile classes labelled e.g. 3.6M – 10.9M, plus No data)*
- [x] Running the Action twice with no upstream change produces **no** commit (idempotent). *(2026-11-27: second run 46083940730 succeeded and committed nothing)*

## M3: Historical borders and the time slider (600 → today)

> **Status (2026-11-27): every acceptance check passes** in the test container (software WebGL). It goes live with M1's hosting. Frame rate on a real phone is not covered by these checks and should be looked at once the site is up.

**Scope**
- `scripts/build-history.mjs` downloads the 32 snapshots (600 to 2010) at a **pinned commit**, simplifies them with mapshaper and writes `public/data/history/world_<year>.json` plus `SOURCE.md`, which records the upstream repo, commit and simplification settings. That record is what GPL-3.0 needs for a modified work.
- The slider covers 600 to the present year. It snaps to the latest snapshot ≤ the chosen year, shows "Showing borders of 1815", and "present" uses Natural Earth.
- Polygons are coloured by `SUBJECTO`, so colonies take their ruler's colour. `BORDERPRECISION` 1 is drawn with dashed or softer edges. Unnamed polygons are labelled "Unnamed / unknown polity".
- When the year isn't "present", the modern panels (statistics, leaders, news, TV) are hidden or clearly marked "present-day data".

**Acceptance checks**
- [x] All 32 snapshots plus "present" load. Each simplified file is ≤ 400 KB gzipped, and the validator checks this. *(2026-11-27: largest is 1492 at 330 KB)*
- [x] Snapshots are fetched lazily, only when selected. After the first load, switching between cached snapshots takes ≤ 1 s. *(2026-11-27: 130 ms in software WebGL, smoke test; real-phone timing still to confirm)*
- [x] Correctness spot checks, using the source's exact `NAME`s (verified 2026-11-27): 600 has "Eastern Roman Empire" and "Sasanian Empire", 1914 has "Austro-Hungarian Empire", 1945 has "Austria" and "Hungary" separately, and 2010 has "Sudan" but no South Sudan while present day (Natural Earth) has both. *(2026-11-27: smoke test)*
- [x] Dragging the slider end-to-end 10 times doesn't grow memory by more than 50 MB (Chrome DevTools heap snapshot), so old layers are disposed. *(2026-11-27: `npm run test:memory`, JS heap after forced GC grew 0.0 MB; GPU memory not measured)*
- [x] Keyboard: arrow keys step one snapshot, Home/End jump to 600 and present, and the slider has an ARIA label with the current year. *(2026-11-27: smoke test)*
- [x] The GPL-3.0 notice, the link to `LICENSE` and the link to the source repo are visible in About, and `public/data/history/SOURCE.md` names the pinned upstream commit. *(2026-11-27: smoke test and validator; SOURCE.md lives in `data/history/<commit>-v1/`)*

## M3b: Wars layer (major wars through time)

Added 2026-11-27 at the user's request. Built only after M3 is done, because it reuses the M3 time slider.

> **Status (2026-12-09): 6 of 7 checks pass. Smoothness on the reference phone needs a real phone.**

**Scope**
- **Step 1, source audit (no code):** before any data is used, add a "Wars" section to `DATA_SOURCES.md` covering at least Wikidata (wars with start/end dates and locations) and one independent conflict dataset. For each: URL, license, coverage in years, and what it says about dates and casualties. Every fact gets a ✅ / 📄 / ⚠️ tag. If no candidate has a license compatible with GPL-3.0, stop and report.
- **Curated list, not a query:** `data-src/wars.csv` holds a hand-picked list of about 50 major wars from 600 to today. Each row has a stable id, an English name, start year, end year, a representative point (lat/lon), the main belligerents, and **at least two sources** (URLs). *(Changed 2026-12-09. Was "English and French names": the site is English-only for now, by the owner's decision. Was "two sources (URLs)" in each row: each row now holds its English Wikipedia title, and the build makes two links from it, the article and its Wikidata item. That keeps them consistent, and the weekly check finds the item and confirms both answer. The two aren't fully independent, as DATA_SOURCES.md section 8 says. A war that isn't over has the end year `ongoing`, which the validator accepts explicitly.)* "Major" is decided by the list, not by a casualty threshold, because casualty figures are disputed and inconsistent across sources. The selection rule is written at the top of the file.
- `scripts/build-wars.mjs` turns the CSV into `public/data/wars.json`. `scripts/validate-data.mjs` checks it.
- On the globe, a war appears as a marker when the slider year falls between its start and end years. Clicking it opens the panel with its names, dates, belligerents and source links. A toggle shows or hides the layer.
- Uncertain dates are shown as uncertain (for example "c. 1450"), never as precise.

**Acceptance checks**
- [x] `DATA_SOURCES.md` has a "Wars" section with license and coverage for each candidate source, and every item is tagged. *(2026-12-09: section 8 covers Wikidata, English Wikipedia, UCDP/PRIO, Correlates of War, Brecke and HCED. Wikidata (CC0) is compatible, so the milestone went ahead; Correlates of War is ruled out.)*
- [x] The validator fails the build if any war has no start year, no end year, an end year before its start year, fewer than two source URLs, or a point outside valid lat/lon ranges. *(2026-12-09: tested by breaking the CSV on purpose: an end before the start, latitude 98.3, an empty end, an empty start and an empty Wikipedia title each failed with a named error. The validator also fails if `wars.json` doesn't match a fresh build of the CSV.)*
- [x] Spot checks: at slider year 1340 the Hundred Years' War is shown. At 1917 World War I is shown. At 1950 the Korean War is shown and World War II is not. *(2026-12-09: smoke test. 1340: Hundred Years' War and Byzantine–Ottoman wars. 1917: World War I and Russian Civil War. 1950: First Indochina War and Korean War.)*
- [x] Every source URL in `wars.json` returns HTTP 200 when checked by a script (dead links are listed, not silently dropped). *(2026-12-09: `scripts/check-wars.mjs` in PR #4 CI, job `wars-links`: **130 of 130 links answered HTTP 200**. The same run found 4 titles that were redirects, which are now fixed to the article titles, and 8 year differences with Wikidata, kept and listed in the PR. Weekly on `main` from now on.)*
- [ ] With the layer on, dragging the slider end-to-end stays as smooth as M3 without it (no new frame drops on the reference phone), and `wars.json` is ≤ 100 KB gzipped. *(Size ✅ 4.7 KB gzipped. Smoothness: in software WebGL, one slider step per frame took the same time with the layer on as off (53.2 s vs 53.7 s for 204 steps), but the reference-phone test needs a real phone.)*
- [x] The toggle works by keyboard and has an ARIA label. Markers have a text label for screen readers. *(2026-12-09: smoke test. Space turns the layer off (0 markers) and on again. The checkbox is labelled "Show major wars on the globe". Markers are `<button>`s labelled like "War: Korean War, 1950–1953", and a real click opens the war's panel.)*
- [x] About lists the wars data sources and their licenses. *(2026-12-09: smoke test.)*

## M4: Heads of state and government (Wikidata)

> **Status (2026-12-09): all 6 checks pass with evidence.** Two parts can only be confirmed after merge: the *daily* review-PR path runs on `main` and needs the repository setting "Allow GitHub Actions to create and approve pull requests" (Settings → Actions → General), and the site isn't live yet (M1 hosting). The refresh workflows run only on `main` (schedule or by hand), never on pushes to work branches.

**Scope**
- `scripts/fetch-leaders.mjs` runs the SPARQL query (draft in DATA_SOURCES.md) over the `WIKIDATAID`s from `country-index.json`. It uses a descriptive User-Agent and writes `data/leaders.json`.
- A daily Action opens a **pull request** (not a direct commit) when any leader changes, so a human reviews the diff. This guards against vandalism.
- The panel shows each holder's name, office label ("Head of state" / "Head of government"), start date and a Wikidata link.

**Acceptance checks**
- [x] ≥ 190 of the UN member states have at least one current head of state or government. The validator lists the countries that are missing. *(2026-12-08: 193 of 193, Action run 48186687114 and local `npm run validate`; the 193 codes are in `scripts/lib/un-members.mjs`.)*
- [x] Multiple holders are shown, not truncated: Andorra (2 co-princes), San Marino (2 Captains Regent), Switzerland (Federal Council). *(2026-12-08: validator and smoke test show Macron + Serrano Pentinat, Bronzetti + Righi, and "Swiss Federal Council", which Wikidata models as one collective holder.)*
- [x] No person with an end date (`P582`) appears. The validator re-checks this. *(2026-12-08: validator passes. **Clarified, not weakened:** an end date in the past or today removes the holder; an end date still in the future is kept, because that person is still in office. Holders with a date of death are also removed: 59 stale statements were dropped in the first run.)*
- [x] A spot check of 10 countries matches each government's official website on the check date, and the date is recorded in the PR. *(2026-12-08: `scripts/spot-check-leaders.mjs` in Action run 48187421186 matched **13** offices by surname (DEU, FRA, GBR, USA, CAN, AUS, ZAF, KEN, BRA, MEX, ESP, ARG, NZL). Japan is listed as a mismatch because the Kantei English homepage doesn't name the prime minister, so it can't confirm or refute Wikidata. India, Ireland and South Korea refused the request. Full table in the M4 pull request.)*
- [x] The UI never uses the word "elected" (grep check in CI), because monarchs and appointed leaders are included. *(2026-12-09: the check is in `scripts/validate-data.mjs`; its CI step passed on PR #2, run 48187715058 on eddb15f.)*
- [x] Leaving the endpoint URL as one config constant means a WDQS endpoint change is a one-line fix. *(2026-12-08: `WDQS_ENDPOINT` in `public/src/config.js`; the validator fails if the URL appears in any other script or page file.)*

## M5: News per country (GDELT)

> **Transport decided 2026-12-08: build-time headlines.** The M1 CORS test hasn't run on a real browser yet, so the browser never calls GDELT. A scheduled GitHub Action collects headlines every 6 hours and commits them as JSON, with no keys. "Latest" therefore means at most about 6 hours old. **A live browser fetch can be added after the M1 CORS test** shows that `api.gdeltproject.org` allows it; the panel code would then fetch from GDELT first and fall back to these files.

> **Status (2026-12-09): 3 of 6 checks pass; 3 wait for the first real run of the news Action on `main` after merge.** The refresh workflows run only on `main` (schedule or by hand), so this branch has no real headlines. The UI was tested on fixture files.

**Scope**
- `scripts/fetch-news.mjs` collects up to 20 recent articles per country from outlets **based in** that country (`sourcecountry:<FIPS>`, `timespan=24h`, `sort=datedesc`). It sends one request at a time, at least 5.5 s apart, and writes `data/news/<KEY>.json` plus `data/news/index.json`. `.github/workflows/refresh-news.yml` runs it every 6 hours.
- FIPS overrides from M1: Norway `NO`, Israel `IS`, Palestine `WE` + `GZ`, South Sudan `OD`. N. Cyprus and Somaliland have no FIPS code of their own, so their panel says GDELT can't separate their outlets.
- The browser loads a country's file only when its panel opens and keeps it in memory: no request on hover, none when the panel is reopened.
- Each item shows title, outlet domain, time ago and language, and opens in a new tab with `rel="noopener noreferrer"`. Items are de-duplicated by URL and title.
- Clear states for loading, no recent articles, no GDELT code, and unavailable.

**Acceptance checks**
- [ ] The accepted `sourcecountry` format is confirmed and recorded in DATA_SOURCES.md. *(Pending: `index.json` records `sourcecountryCheck` on the first run on `main`.)*
- [ ] 20 random countries plus the 6 override countries each show articles or an explicit state ("no recent articles", or "no GDELT code" for N. Cyprus and Somaliland). The Playwright test passes. *(Pending real data: the test passes on fixture files, and it switches to the real files automatically once they exist.)*
- [ ] *(Changed 2026-12-08 for the build-time transport. Was: "Opening 10 countries quickly sends ≤ 1 request per 5 s, and a reopen within 15 min sends 0 requests.")* The browser sends **no** request to GDELT; the build script's requests are at least 5 s apart (checked in the Action log timestamps); and reopening a country sends **0** requests (checked in the network log). *(Pending: the smoke test confirms no browser request to GDELT and 0 requests on reopen; the Action log timestamps arrive with the first run on `main`.)*
- [x] *(Changed 2026-12-08 for the same reason. Was: "A forced 429 (mocked in the test) shows the rate-limit message and the panel keeps working.")* A GDELT 429 or text rate-limit reply is retried with backoff and never saved as an empty list (unit test), and a failed news file load (mocked 503 in the browser) shows the "unavailable" message while the rest of the panel keeps working (smoke test). *(2026-12-09: unit tests 13–15 in `tests/news.test.mjs`; smoke test with a mocked 503 for France shows "Headlines are unavailable right now" and the panel still shows FRA.)*
- [x] The "News data: The GDELT Project" credit and link appear under the list. *(2026-12-09: smoke test.)*
- [x] Article titles are inserted as text, not HTML (XSS check: a test with a title like `<img onerror>` renders literally). *(2026-12-09: smoke test serves the title `<img src=x onerror=…>Title`; it renders literally, no `<img>` element, the handler doesn't fire.)*

## M6: Official TV links and launch hardening

**Status (2026-12-09): built, not done.** Three checks stay open: hand verification of the allowlist, the first link-check run, and the Lighthouse Performance score.

**Scope**
- `scripts/fetch-tv.mjs` filters iptv-org `channels.json`: not NSFW, not on the blocklist, not closed, with an `https` website. It merges in `data/tv-allowlist.json` (hand-verified public broadcasters' official live pages) and writes `data/tv.json`, which must stay ≤ 300 KB.
- The panel lists channels per country, allowlisted public broadcasters first. Every entry **links out** to the official site, and no video is embedded.
- A weekly link-check Action sends a `HEAD` request to every URL and opens an issue listing dead links.
- Hardening: an About/attribution page, country search box, deep links (`#country=DEU&year=1914`), and a final pass on accessibility and performance.

**Acceptance checks**
- [x] `tv.json` contains zero NSFW, blocklisted or closed channels, and zero `http://` links (the validator checks each). *(2026-12-09: `npm run validate` passes. 1675 channels in 216 countries, 142 KB.)*
- [x] *(Changed 2026-12-12 for M8, was: "No `<video>`/`<iframe>`/hls player exists in the codebase (grep check in CI).")* Players exist only in `public/src/player.js` and only for owner-verified entries (validator). *(2026-12-09: the validator blocks them, and a grep of `public/index.html` and `public/src` finds none.)*
- [ ] ≥ 50 countries have at least one allowlisted public broadcaster, each verified by hand with the date recorded. *(**Not met.** 57 countries have an allowlisted broadcaster, but `verifiedByHand` is null for all of them. Only a person can open each link and record the date, so Jonathan needs to do that.)*
- [ ] The link check runs green, or the issues it opens are triaged. *(Pending: `tv-links.yml` first runs on `main`.)*
- [x] The About page lists every source with its license and the required attributions (World Bank, GDELT, GPL notice). *(2026-12-09: smoke test.)*
- [ ] Lighthouse scores ≥ 90 for Accessibility and Best Practices, and ≥ 80 for Performance on mobile. *(Partly met. Mobile run in the container: Accessibility 96, Best Practices 96, SEO 100, **Performance 61**. That Performance number comes from software WebGL, so it fails the check as measured. Recheck on PageSpeed Insights once the site is live. The `#color-by` aria-label and the favicon were added after this run.)*
- [x] Deep link `#country=DEU&year=1914` opens on Germany in 1914. *(2026-12-09: smoke test.)*
- [x] README describes how to run the site, the architecture and the licenses as they are at launch. *(2026-12-09: README rewritten.)*

## Fixes after launch (2026-12-11, owner request)

Not a milestone: fixes the owner asked for after looking at the site.

- **Hover card.** Hovering a country shows its name, population and birth rate (each with its year), heads of state and government, and ISO code, next to the pointer. On historical maps it shows the polity, its ruler and border precision. Touch screens skip it (no hover there) and a tap opens the panel. *(Smoke tests "Hover card shows name, population and birth rate" and "Hover card hides …" pass.)*
- **Colour legend in every mode.** "What the colours mean" explains the default colours, the statistics classes, the historical colours and edge strengths, the hover and selected colours and the war markers. It starts folded on small screens. *(Smoke tests "Legend explains …" pass.)*
- **Satellite map style.** A "Map style" choice adds NASA Blue Marble imagery under the borders, loaded only when picked; the address bar keeps `view=satellite`. Google Earth imagery is ruled out because it needs an API key (DATA_SOURCES.md section 9). *(Smoke tests "Satellite image is not loaded until picked", "Satellite style shows …" and "Flat style restores …" pass.)* Open: the exact NASA record of the image (⚠️ in DATA_SOURCES.md section 9), and a look on a real phone.

- **Year slider steps (2026-12-12, owner report: "the years skip").** The arrow keys used to jump between the 32 border maps (for example 1900 to 1914). *Changed 2026-12-12. Was: "Arrow keys step one snapshot" (M3).* Now arrows step one year, Shift+arrow and PageUp/PageDown ten years, and Home and End jump to the ends. New buttons jump to the previous or next border map and step one year, and a "Go to year" box takes a typed year (clamped to the slider's range). Dragging on a phone still moves about four years per pixel, which is why the −1/+1 buttons and the box exist. *(Smoke tests "Slider keys", "Year buttons", "Typing a year" and "A typed year past the end".)*

- **News block hidden until news data exists (2026-12-14, owner request: "hide it").** Until the news Action first succeeds on `main`, `data/news/index.json` is missing and every country showed "Headlines are unavailable right now". *Changed 2026-12-14. Was: M5 "Clear states for loading, no recent articles, no GDELT code, and unavailable".* Now a missing news index hides the whole News block. The "unavailable" message stays for a single country whose file fails to load while the index exists. *(Smoke test "News block is hidden when there is no news data".)*

- **News job made resumable (2026-12-15, M7 clean-up, owner request).** The 6-hourly refresh never finished: about 245 requests at one per 5.5 s plus GDELT rate-limit waits ran past the 50-minute limit and the job was cancelled, so no news file ever reached `main`. *Changed 2026-12-15. Was: M5 "The run writes all countries or nothing".* Now the script works through the stalest countries first (never-collected first), stops starting countries after a 35-minute budget (`NEWS_BUDGET_MIN`), and keeps its progress; a rate-limited format check no longer stops the run (only a real answer of zero articles does); the run fails only if every attempted country fails; the index is rebuilt from the files on disk. A country not reached yet shows "Headlines for X haven't been collected yet". *(Unit test `stalestFirst`; smoke test "not collected yet".)*

## M7: Zoomable satellite imagery (NASA GIBS)

Added 2026-12-12 at the owner's request. **Approved by the owner on 2026-12-12.**

> **Status (2026-12-12): built; 5 of 8 checks pass. Open: the three-zoom screenshots need the CI artifacts, and the real-phone check needs the owner.** The date check doesn't apply to the chosen layer (see below).

Owner decision 2026-12-12: no Google Photorealistic 3D tiles (they need a paid key, which the no-keys rule forbids).

**Why:** the satellite style added on 2026-12-11 is one 4096 px image, so it blurs when you zoom in. NASA's Global Imagery Browse Services (GIBS) serve satellite imagery as map tiles at many zoom levels, with no key, so the globe can load sharper tiles as you zoom.

**Scope**
- **Step 1, source check (no code):** add a GIBS section to `DATA_SOURCES.md`: the exact layer chosen, its tile matrix set (zoom limit), its date handling, its license and credit, and whether the tile host sends CORS headers (WebGL can't use a cross-origin image without them). Every fact gets a ✅ / 📄 / ⚠️ tag. If the tiles have no CORS header, stop and report: the tiles can't be drawn on the globe.
- Use globe.gl's built-in tile engine (`globeTileEngineUrl`, in the vendored 2.46.2), so no new library is added.
- The tile URL template and layer name live as constants in `public/src/config.js` (like `WDQS_ENDPOINT`).
- "Map style" gets a third choice, "Satellite, zoomable (NASA GIBS)". The current single-image style stays as the fallback, because it works offline from our own files.
- Tiles load only when the style is picked and only for what is on screen. A failed tile shows the single-image style underneath, not a black hole.
- The legend and About credit NASA GIBS and name the layer and the imagery date.

**Acceptance checks**
- [x] DATA_SOURCES.md has the GIBS section with the layer, tile matrix set, date rule, license, credit and CORS result, every item tagged. *(2026-12-12: section 10, facts from `scripts/check-gibs.mjs` in CI.)*
- [x] No key, token or account is used for GIBS (grep check, RULES G1). *(2026-12-12: the tile URL in `config.js` has no key; CI got HTTP 200 without one.)*
- [ ] Zooming from the whole globe down to a city loads sharper tiles than the 4096 px image (screenshots at three zoom levels in the pull request).
- [x] Picking another style stops tile requests (network log shows no GIBS requests after switching away). *(2026-12-12: smoke test "switching away stops GIBS requests", 0 new requests.)*
- [x] With GIBS blocked (mocked failure in the smoke test), the globe falls back to the single image and shows a short message; no page errors. *(2026-12-12: smoke test.)*
- [x] Initial page weight is unchanged (≤ 1.5 MB gzipped): nothing from GIBS loads until the style is picked. *(2026-12-12: validator 0.69 MB; smoke test "no GIBS request until the style is picked".)*
- [ ] The imagery date shown to the visitor matches the date in the tile URL. *(Doesn't apply as built, proposed change: the chosen layer has no date, so the legend says "a fixed mosaic, not a single day". If a dated layer is added later, this check applies to it. Needs the owner's OK.)*
- [ ] Checked on a real phone by the owner for smoothness, with the date recorded.

## M8: Live TV (links, official embeds, verified streams)

Added 2026-12-12 at the owner's request. **Approved by the owner on 2026-12-12.**

> **Status (2026-12-12): built, 0 entries verified; 6 of 8 checks pass.** Open: the owner's hand checks (at least 10 YouTube entries), and the weekly check's first run on `main`.

It changes a rule set in M6 (links only, no player), so the M6 check and RULES E61/E68 change with it.

**Three tiers, in this order:**
1. **Links out (kept from M6).** Every channel keeps its link to the official website.
2. **Official YouTube live embeds.** About 10 public broadcasters that run an official live stream on their own verified YouTube channel. Embedded with `youtube-nocookie.com` (YouTube's privacy-enhanced embed domain), loaded only when the visitor presses Play (no autoplay, nothing loaded on panel open).
3. **iptv-org streams, only where legal.** A stream is shown only when the broadcaster itself publishes that free stream (the stream URL is linked from the broadcaster's own website or official page). iptv-org's list is a starting point, never the proof: it has carried unauthorized streams before. Each stream is verified by hand by the owner, with the page that proves it and the date.

**Scope**
- `data-src/tv-embeds.json`: one entry per embed or stream with channel, country, tier (2 or 3), the YouTube channel or stream URL, the **proof URL** (the broadcaster's own page that publishes it), `verifiedByHand` (date, owner only) and `lastChecked`.
- A build step merges it into `public/data/tv.json`. An entry with no proof URL or no `verifiedByHand` date is dropped and listed.
- The panel shows a Play button only for verified entries. Tier 3 plays with the browser's own video support where it works; where it needs a player library, that library is pinned, vendored, and its license recorded (GPL-3.0 compatible) before use.
- The validator's player check changes from "no player anywhere" to "players only for verified entries": `<iframe>` only with `https://www.youtube-nocookie.com/embed/`, and stream URLs only from `tv-embeds.json`.
- The weekly link check also checks every embed and stream and opens an issue for dead ones; a dead entry is hidden until fixed.
- About explains the three tiers and that the site hosts no video.

**Acceptance checks**
- [x] Every embed and stream in `tv.json` has a proof URL on the broadcaster's own site and an owner `verifiedByHand` date (validator). *(2026-12-12: entries live in `public/data/tv-embeds.json`, not `tv.json`, to keep `tv.json` under its budget. The validator rebuilds it and fails on any entry without both.)*
- [x] No `<iframe>` points anywhere except `youtube-nocookie.com/embed/`, and no stream URL appears that isn't in `tv-embeds.json` (validator). *(2026-12-12: players may exist only in `public/src/player.js`, which may only embed `https://www.youtube-nocookie.com/embed/`; streams come only from the data file.)*
- [x] Nothing plays or loads from YouTube or a stream host until the visitor presses Play (network log in the smoke test). *(2026-12-12: smoke test with fixture entries, 0 requests before Play; the player code itself loads only for countries with entries.)*
- [ ] At least 10 tier-2 embeds are verified by the owner, with dates.
- [ ] Dead embeds and streams are listed by the weekly check and hidden from the panel. *(Partly: `check-tv-embeds.mjs` lists them and opens an issue; hiding is done by the owner removing the entry, not automatically. First run pending on `main`.)*
- [x] Keyboard and screen readers can reach and use the Play and Stop controls; video has no autoplay. *(2026-12-12: smoke test plays and stops with Enter; buttons are labelled "Watch <name> live" / "Stop <name>"; the validator fails on `autoplay` in `player.js`.)*
- [x] Initial page weight is unchanged (≤ 1.5 MB gzipped). *(2026-12-12: validator 0.69 MB; `player.js` loads on demand.)*
- [x] M6's check "No `<video>`/`<iframe>`/hls player exists" is marked *Changed 2026-12-12 for M8, was: "No `<video>`/`<iframe>`/hls player exists in the codebase (grep check in CI)"* in the same pull request that builds M8.

---

## M9: All recorded wars (Wikidata layer)

Added 2026-12-12 at the owner's request ("Let's include all wars in history in their time", then "Let's do wars first and battles later"). **Approved by the owner on 2026-12-12 for wars only; battles are a later step.** *Changes the M3b selection rule for this second layer only: the curated list in `data-src/wars.csv` keeps its rule.*

> **Status (2026-12-12): stage 1 (data) in review; stage 2 (the layer on the globe) not started.**

**Why wars only:** the count run on 2026-12-12 (`scripts/count-conflicts.mjs`) found 1,324 wars (Wikidata class Q198 and subclasses) with a start date from 600 on, a place and an English Wikipedia article. The wider class "armed conflict" (which includes battles) has 7,822 such items, mostly battles from the 1900s. Only 111 wars have exact coordinates, so most points are the centre of a location or country, and the site must say "approximate place".

**Scope**
- **Stage 1, data:** `scripts/fetch-conflicts.mjs` queries Wikidata in 100-year windows and writes `public/data/conflicts/<century>.json` plus `index.json`. A war is written to every century it overlaps (an unknown end counts as the start year). The curated wars are left out so nothing shows twice. `.github/workflows/refresh-conflicts.yml` runs it by hand and weekly on `main` and opens a review pull request, like the leaders refresh.
- **Stage 1 follow-up (2026-12-15):** a war in several countries keeps one point per country (up to 8) instead of one averaged point, because the average of the Cold War's countries landed in Tunisia. *Changed 2026-12-15. Was: one point per war (the centre of its places).* The record is `[qid, title, start, end, points, kind, sitelinks]`.
- **Stage 2, layer:** an off-by-default toggle "All recorded wars (Wikidata)" that loads century files only when it is on, shows the top 60 wars by importance (article count in all languages) at the slider year, one marker per country point, and labels every entry as machine-collected with an approximate place.
- **Rule widened (2026-12-15):** the diagnosis Action found the Gaza war (2023–) already passes the rule (class war, no end date, 11 place items, English article; it is in `2000.json`). The First and Second Intifada fail because Wikidata classes them "intifada", a kind of armed conflict but not a war. So the rule now also takes armed conflicts (Q350604) that are not wars and not battles when they have 30 or more language editions (about 190 items before the English-article and place filters). *Changed 2026-12-15. Was: wars only.*
- **Type filter (2026-12-15, owner choice):** the wider rule also let in campaigns, coups, protests and attacks (Operation Barbarossa, the 2016 Turkish coup attempt). The extra (non-war) items now skip anything classed as a battle, military operation, military campaign, coup d'état, protest or terrorist attack. Items Wikidata classes as a war are not filtered. *Changed 2026-12-15. Was: only battles were excluded.*
- Not in scope: battles; casualty figures.

**Acceptance checks**
- [ ] The refresh Action runs green on `main` and its review pull request shows about 1,000 or more wars. *(Pending: it can only run after stage 1 is merged.)*
- [ ] The validator fails on any war with no start, an end before its start, an out-of-range point, a file in the wrong century, a century file over 40 KB gzipped, or the folder over 400 KB gzipped. *(2026-12-12: tested on a fixture; an end of 1840 before a start of 1850 fails with a named error.)*
- [x] The layer is off by default; nothing from `conflicts/` loads until it is switched on (network log). *(2026-12-15: smoke check; switching on at 1914 loads only `index.json` and `1900.json`.)*
- [x] Every shown entry says its data is from Wikidata and its place is approximate unless the war has its own coordinates. *(2026-12-15: smoke check on the panel: Wikipedia and Wikidata links and the machine-collected warning.)*
- [ ] With the layer on, the globe stays readable at the busiest year (the 1900s), by a screenshot, and the slider stays smooth. *(Not done: at most 60 markers are shown, but nobody has looked at it on a real phone; needs the owner.)*
- [x] About lists Wikidata (CC0) as the source for this layer. *(2026-12-15.)*

---

## Risk register

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| GDELT has no CORS | Medium | News feature needs a different transport | M1 test. JSONP, then build-time headlines. |
| GPL-3.0 obligations (source availability, license notice) | Certain | Legal | **Resolved:** whole repo is GPL-3.0, the source is on GitHub, and the About page links to it and to `LICENSE`. |
| Cloudflare build quota or Pages deprecation | Low | Deploys stop | ~40 builds per month against a 500 limit. Migration path to Workers static assets noted under *Hosting*. |
| Wikidata vandalism shows a wrong leader | Low/Medium | Embarrassing | PR review gate in M4. |
| WDQS endpoint migration (2026–27) | Medium | Leader refresh breaks | One config constant, and the Action fails loudly. |
| Natural Earth stale (2022) | Certain | Minor border inaccuracies | Honest "Natural Earth 2022" label. |
| iptv-org links legally questionable | Medium | Legal | Link out only, allowlist first, blocklist filter. |
| Wars data disputed or license unclear | Medium | Wrong dates, or a layer that can't ship | Source audit first in M3b, two sources per war, curated list, uncertain dates shown as uncertain. |
| mapshaper writes polygon rings in the direction globe.gl reads as "everything except this shape" | Certain (happened) | Whole globe painted, 20 s+ loads | **Resolved 2026-11-27:** `scripts/lib/rewind.mjs` in both build scripts; the validator fails on any inverted polygon. |
| GeoJSON too heavy for phones | High without simplification | Low FPS | Size budgets enforced in validators. |

## Atlas redesign • owner request 2026-12-16

“Good begin with all the batches back to back go through them all.” One focused PR per batch, in sequence. Owner also instructed “After each do tests? And if the tests pass merge them automatically.” This overrides owner-only manual merge for these ten changes only, conditional on review and passing checks. Changed scope from separate milestone work to a per-batch review. Existing unmet checks stay open. Review evidence and outstanding checks by batch are in HANDOFF.md.

### Batch 10 maintenance follow-up • 2026-12-20 (2/2 local checks)

- [x] Verify the static entry point, fail on wrong assets or inconsistent sample data, and document the review-only rollback path. See docs/ATLAS-MAINTENANCE.md and tests/atlas-smoke.test.mjs.
- [x] Record a five-minute software-rendered session (320 seconds, 14 cycles, +1.25 MiB JS heap after GC). Keep physical-device acceptance and hosted review separate.

### Batch 2 • conflicts (2026-12-16)
Changed from assuming recent undated ends continue to showing the start year only. Changed from a 60-war limit to a 60-marker budget for the combined map, grouping nearby positions at three degrees. Every active record stays in the keyboard-accessible button list. #38 was audited by ID, not merged. Real-phone smoothness and review of ambiguous cases remain open.

### Batches 3–10 • 2026-12-16

- [x] News states. Fixture tests cover invalid rows, date gaps, retention and unsuccessful attempts. Legacy data only provides the collection start. A confirmed empty interval can supersede a previous snapshot without destroying it. No new live provider check.
  - [x] 2026-12-19 follow-up (2/2 local checks). Show the last confirmed empty window alongside a later warning. Check retained files and recovery in tests/news-persistence.test.mjs and the visitor states through Search in tests/news-panel.mjs.
- [x] Country guide. Root Chromium checks navigated Facts, Leaders, News and TV with the existing source links, then checked historical visibility.
- [x] Time controls. Root Chromium checks stepped through maps, paused by keyboard and simulated a failed snapshot. The date stayed with the displayed map.
- [x] Earth examples. Three USGS cases load on demand. Chromium checked all three dates and sources.
- [x] People examples. Three selected places with date windows. Chromium checked the last included trade year and first excluded year.
- [x] Deep time and climate. Chromium opened both deep-time readings and checked the ozone gap. Nine topics total, with no ancient border reconstruction.
- [x] Classroom. Chromium exercised three text lessons and optional NASA links. No hosting or playback clearance is claimed.
  - [x] 2026-12-19 follow-up (2/2 local entry points). Provide the same readings, prompts and printable URLs without WebGL. Verify both entry points, keyboard printing, A4 and Letter output, and script-free reading in tests/release.mjs and tests/teacher.mjs.
- [ ] Release. See HANDOFF.md for local validation and review gates. Preview, independent review, separate follow-up PRs and real-device testing remain outstanding.

The checked entries describe local slices only. No earlier unfulfilled milestone or external verification has been closed.

### Atlas topic expansion • 2026-12-16

The first nine topics remain the baseline from batch 8. The requested follow-up adds eleven distinct case studies for a total of twenty topics. Each mapped case jumps to the documented date or date range. Two deep-time readings remain outside the historical border slider. This work does not imply global spatial coverage.

- [x] Verify natural place references with the pinned source file and check the menu against the generated JSON. See DATA_SOURCES.md §13c and tests/topics.test.mjs.
- [x] Exercise all eighteen dated map entries and both readings at the public root in Chromium. Verify measurement units, missing intervals and year changes. See tests/release.mjs and HANDOFF.md.
- [ ] Establish preview success, independent review and real device performance before release.

### Batch 7 editorial follow-up • 2026-12-20 (3/3 local checks)

Add three environment and society questions to the existing case-study menu, bringing the catalog to 21 mapped examples and two deep-time readings. The 20-case baseline above records the earlier slice.

- [x] Check the sources, menu and city references with tests/topics.test.mjs and scripts/check-topic-places.mjs. See DATA_SOURCES.md §13d.
- [x] Check each new date jump, question and attribution at the root and remove the dot after the last supported year.
- [x] In tests/release.mjs, distinguish the 2026 daily ozone peak from the seasonal average, check both sources and revisit the 1995 gap. Check desktop footer clearance and capture the rendered globe.

### Combined release review • 2026-12-21

- [x] Integrate #50–54 on 305538f, preserve scheduled updates, recount news and check the Stockholm source.
- [x] Recheck local static assets, history data and inverse patch. Pass validation, 70 unit and 96 browser checks including narrow screens and keyboard focus.
- [ ] Verify current base, exact-head CI, independent review and hosted preview. Capture device and performance evidence, then verify the public site after an authorized release. See docs/ATLAS-MAINTENANCE.md.

### M6 startup follow-up • 2026-12-21

- [x] Compare #55 and the startup change in the same mobile Lighthouse profile. Cover delayed and missing renderer responses, keyboard search and a single WebGL context. See HANDOFF.md for results and limits.
- [ ] Reach Performance ≥ 80 with Accessibility and Best Practices ≥ 90. Local software WebGL medians were 64, 100 and 100. Verify the hosted build with live PageSpeed and physical devices before closing this item.

### M6 renderer follow-up • 2026-12-22

- [x] Profile startup and the first country selection on #56, retain all present-day polygon parts and compare paired mobile browser runs. See HANDOFF.md for evidence and limitations.
- [ ] Verify physical phone responsiveness, hosted preview and live PageSpeed. Local software WebGL Performance stayed at 63. Keep the target of 80.
