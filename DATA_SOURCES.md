# Data Sources

Research date: **2026-11-27**. Seven free sources, one per feature. For each one this file gives the URL, license, update frequency, CORS support, limits, and the gotchas found while checking it.

## How each fact was checked

Not every fact here was checked the same way, so each one is tagged:

| Tag | Meaning |
|---|---|
| ✅ **Verified** | Checked directly on 2026-11-27, by probing the endpoint with an `Origin:` header or by inspecting the source repository and its files. |
| 📄 **Documented** | Taken from official docs, bug trackers or web search. Not probed: the research environment's network policy blocked these hosts (`api.worldbank.org`, `query.wikidata.org`, `api.gdeltproject.org`, `iptv-org.github.io`, `cdn.jsdelivr.net`, `naturalearthdata.com`). |
| ⚠️ **Unverified** | Not settled. It is tested in **M1** (see [PLAN.md](PLAN.md)) before any feature depends on it. |

> **Why CORS matters.** A static site has no server of its own, so the visitor's browser makes every request. The browser only lets JavaScript read a cross-origin response when the server sends `Access-Control-Allow-Origin` (`*` or our origin). When that header is missing, the request fails and nothing on our side can fix it. The only options are JSONP, a proxy (which is a backend), or fetching the data at **build time** instead. That is why the architecture below splits sources into *runtime* and *build-time*.

---

## Summary

| # | Source | Feature | License | Updates | CORS | Fetched |
|---|---|---|---|---|---|---|
| 1 | World Bank Indicators API v2 | Population, birth rate | CC BY 4.0 📄 | A few times a year; data lags 1–2 yrs | ⚠️ Reported `*` (old forum post) | Build time |
| 2 | Wikidata Query Service (SPARQL) | Heads of state and government | CC0 📄 | Minutes (live edits) | 📄 `*` reported on Phabricator | Build time (plus optional live refresh) |
| 3 | `aourednik/historical-basemaps` | Historical borders 600 → 2010 | **GPL-3.0** ✅ | Irregular (last commit 2026-11-02) ✅ | ✅ `*` via raw.githubusercontent.com | Vendored (simplified copies) |
| 4 | GDELT DOC 2.0 API | News per country | Free; citation and link required 📄 | Every 15 min 📄 | ⚠️ Unknown | **Build-time** (every 6 h, M5) |
| 5 | `iptv-org` API/database | TV channel list and official websites | CC0 / Unlicense ✅ | About every 1.5 h ✅ | 📄 GitHub Pages sends `*` | Build time (filtered) |
| 6 | globe.gl | 3D globe rendering | MIT ✅ | v2.46.2 (2026-08-22) ✅ | 📄 jsDelivr sends `*` | Pinned CDN or vendored |
| 7 | Natural Earth | Present-day borders and join keys | Public domain ✅ | **Stale: v5.1.2, 2022-05-13** ✅ | ✅ `*` via raw.githubusercontent.com | Vendored |
| 8 | Curated wars list (links to Wikipedia and Wikidata) | Major wars through time | Facts only; links to CC BY-SA 4.0 and CC0 📄 | By hand; links checked weekly | n/a (own file) | Build time (`data-src/wars.csv`) |

---

## 1. World Bank Indicators API v2

- **Base URL:** `https://api.worldbank.org/v2/`
- **Indicators:**
  - `SP.POP.TOTL`: Population, total
  - `SP.DYN.CBRT.IN`: Birth rate, crude (per 1,000 people)
- **Example (latest non-empty value for every economy in one call):**
  `https://api.worldbank.org/v2/country/all/indicator/SP.POP.TOTL?format=json&mrnev=1&per_page=400`
  - `mrv=N` returns the N most recent values, empty ones included. `mrnev=N` skips empty values, so use `mrnev`.
  - Several countries go in one call, separated by semicolons: `country/DEU;FRA;JPN/...`
  - The response is `[metadata, rows]`. The metadata includes `lastupdated`, which the site should show as "data as of".
- **License:** CC BY 4.0 for most WDI series 📄. Attribution is **required**: "Source: World Bank, World Development Indicators".
- **Update frequency:** The WDI database is refreshed several times a year 📄. Values lag: population usually trails by about 1 year, and birth rate (sourced from UN WPP) by about 1–2 years. Always show the year next to each value.
- **CORS:** ⚠️ A 2015–2017 World Bank developer forum thread shows `Access-Control-Allow-Origin: *` on v2 country responses, but that is old. A JSONP mode (`format=jsonp&prefix=cb`) has been reported 📄. Not probed here.
- **Limits:** No official rate limit is published 📄. No API key is needed. Community guidance is to keep requests to 1–2 per second.
- **Gotchas (verified against Natural Earth data ✅):**
  - `country/all` also returns **aggregates** such as "World", "Euro area" and "Low income". Filter them out using `/v2/country?format=json&per_page=400`, where aggregates have `region.id == "NA"`.
  - Natural Earth's `WB_A3` field is **wrong for the live API**: it gives `KSV` for Kosovo (the API uses `XKX`) and `WBG` for Palestine (the API uses `PSE`). Join on Natural Earth `ISO_A3_EH` and keep a small override table.
  - Taiwan and Western Sahara have no World Bank data. Show "No data", never 0.
- **Verified 2026-11-27 ✅ (GitHub Actions run 46080333000):** the API answered from a GitHub runner with no key. `/v2/country` returned 296 entries, 79 of them aggregates with `region.id == "NA"`, leaving 217 countries. Kosovo is `XKX` and Palestine `PSE` in the API, as noted above. Both indicators had `lastupdated` 2026-11-11. Latest years: population 2025, birth rate 2024. Browser CORS is still unverified, and the build path doesn't need it.
- **Decision:** Fetch at **build time** with a scheduled GitHub Action and commit the result as `data/countries.json`. This avoids the CORS risk and about 400 requests per visitor, and it makes the site load faster. Two indicators for about 270 entries is small. Data that changes a few times a year doesn't need to be live.

## 2. Wikidata Query Service (SPARQL)

- **Endpoint:** `https://query.wikidata.org/sparql?query=<urlencoded>&format=json` (GET or POST)
- **Properties:** `P35` head of state, `P6` head of government, `P580` start time, `P582` end time, `P298` ISO 3166-1 alpha-3.
- **License:** Structured data is **CC0** 📄, so no attribution is required (crediting it is still good practice). Images on Wikimedia Commons have **per-file licenses**, so v1 does not show leader photos.
- **Update frequency:** Live. Edits usually reach the query service within minutes 📄. That cuts both ways: fixes arrive quickly, and so can vandalism.
- **CORS:** 📄 A Wikimedia Phabricator report states that `query.wikidata.org` sends `access-control-allow-origin: *`. Not probed here.
- **Limits (📄 from the WDQS User Manual):**
  - Hard **60-second** timeout per query.
  - Each client (User-Agent + IP) gets **60 seconds of processing time per 60 seconds**.
  - **30 failed queries per minute** per client.
  - `429 Too Many Requests` means back off.
  - A descriptive **User-Agent** is required, and requests without one can get a 403. Browsers do **not** let JavaScript set `User-Agent`, which is another reason to query from a build script.
- **Platform changes:**
  - The 2025 graph split moved scholarly articles to a separate endpoint 📄. That doesn't affect us: country and leader items are in the main graph.
  - The WDQS manual says the service is **migrating to a new backend in 2026–2027, with new endpoint URLs** 📄. Keep the endpoint URL in **one config constant**.
- **Draft query (documentation only, to be validated in M4):**
  ```sparql
  SELECT ?country ?iso3 ?role ?person ?personLabel ?start WHERE {
    VALUES ?country { wd:Q183 wd:Q142 }        # filled from Natural Earth WIKIDATAID
    ?country wdt:P298 ?iso3 .
    VALUES (?prop ?role) { (p:P35 "head_of_state") (p:P6 "head_of_government") }
    ?country ?prop ?st .
    ?st ?psprop ?person .
    FILTER(STRSTARTS(STR(?psprop), "http://www.wikidata.org/prop/statement/"))
    FILTER NOT EXISTS { ?st pq:P582 ?end }     # still in office
    ?st wikibase:rank ?rank . FILTER(?rank != wikibase:DeprecatedRank)
    OPTIONAL { ?st pq:P580 ?start }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
  }
  ```
- **Gotchas:**
  - Select countries by the **`WIKIDATAID` already in Natural Earth** (for example Germany = `Q183`, verified ✅), not by the class "sovereign state" (`Q3624078`). Class membership is inconsistent for partially recognised states.
  - Expect **several holders** in some countries: Andorra has two co-princes, Switzerland's head of state is a 7-member council, and San Marino has two Captains Regent.
  - **"Elected" can't be guaranteed.** Monarchs and appointed or military leaders are heads of state too, and Wikidata has no reliable "was elected" flag. The UI labels each person by their **office**, never as "elected leader".
- **Decision:** Snapshot at **build time** (a daily GitHub Action). The Action opens a PR when leaders change, so a human reviews the diff before it ships.
- **Verified 2026-12-08 ✅ (GitHub Actions run 48186687114, M4):**
  - WDQS answered from a GitHub runner with a descriptive User-Agent and no key.
  - **Timeout trap:** the first version of the query failed with HTTP 500 after exactly 60 s, every time, even for 60 countries. The cause was query planning, not size: the `wikibase:rank` pattern sat outside the UNION, so Blazegraph could start from every statement in Wikidata. With the rank inside each branch and `hint:Query hint:optimizer "None"`, all 242 Q-ids ran in 5 batches of 60.
  - 2,382 head-of-state and head-of-government statements were read. 228 of the 242 map entries have a current holder, including **all 193 UN members**.
  - **Stale data is common.** 59 statements had to be dropped. Most were holders with a date of death but no end date (Luxembourg alone had 18 former prime ministers listed that way). The rest were superseded by a preferred-rank statement. A plain "no end date" filter would have shown dead people as current leaders.
  - Office labels come back in Wikidata's case ("president of Germany"), so the UI capitalises the first letter. Switzerland's head of state is the Federal Council, a body, so the UI shows no personal office title for non-human holders.
  - Browser CORS is still unverified, and the build path doesn't need it.

## 3. Historical borders: `aourednik/historical-basemaps`

- **Repo:** https://github.com/aourednik/historical-basemaps
- **File URL pattern:** `https://raw.githubusercontent.com/aourednik/historical-basemaps/<commit>/geojson/world_<year>.geojson`
- **Coverage from 600 AD ✅:** 32 snapshots: **600, 700, 800, 900, 1000, 1100, 1200, 1279, 1300, 1400, 1492, 1500, 1530, 1600, 1650, 1700, 1715, 1783, 1800, 1815, 1878, 1880, 1900, 1914, 1920, 1930, 1938, 1945, 1960, 1994, 2000, 2010.** It also has BC snapshots, which we don't use.
  - These are snapshots, **not year-by-year borders**. Moving the slider to 1850 shows the **1815** map, and the UI must say "showing map of 1815".
  - **Nothing after 2010.** "Today" comes from Natural Earth (source 7).
- **Schema ✅:** Every feature is a `MultiPolygon` with `NAME`, `ABBREVN`, `SUBJECTO` (the controlling power, useful for colouring colonies), `PARTOF` and `BORDERPRECISION` (1 = approximate, 2 = moderately precise, 3 = set by international law).
- **Size ✅:** The 32 snapshots from 600 onward total **45.2 MB** raw, at 1.0–3.3 MB each. They have to be simplified (mapshaper) before shipping.
- **Data quality ✅:** In `world_600`, **116 of 204 polygons (57%) have no `NAME`**. The figures are 33/177 in 1914 and 42/240 in 2010. The README says it is "**work in progress**" and asks users to verify the maps before using them in academic work. The UI shows unnamed regions as "Unnamed / unknown polity", not as blanks.
- **License ✅: GPL-3.0.** This is the strongest constraint in the project. The simplified files we ship are a modified version, so they must stay GPL-3.0, ship with the license text, and credit the source. **Resolved:** the whole repo is GPL-3.0 (see [LICENSE](LICENSE) and [README.md](README.md#license)).
- **Update frequency ✅:** Irregular, community-driven (last commit 2026-11-02). Pin a commit hash.
- **CORS ✅:** `raw.githubusercontent.com` returns `access-control-allow-origin: *` and `cache-control: max-age=300`. GitHub says raw URLs are not a CDN and may be rate-limited, so **we vendor the files** rather than hot-linking.
- **Alternative considered:** CShapes 2.0 (ETH Zürich) has year-accurate borders, but only for 1886–2019 and under a **non-commercial** license. It doesn't reach 600 AD, so it was rejected as the primary source.

## 4. GDELT DOC 2.0 API (news)

- **Endpoint:** `https://api.gdeltproject.org/api/v2/doc/doc`
- **Example:** `?query=sourcecountry:GM&mode=artlist&format=json&maxrecords=50&timespan=24h&sort=datedesc`
- **Parameters (📄):**
  - `maxrecords` is at most **250**, with no pagination. Asking for more returns HTTP 200 with an *error message in the body*, so always check the body.
  - `timespan` can look back **at most 3 months** (the rolling window).
  - Output is `format=json`. JSONP was reported but not confirmed ⚠️.
- **License:** "Unlimited and unrestricted use for any academic, commercial, or governmental use", with redistribution allowed. **A citation to the GDELT Project and a link to gdeltproject.org are required** 📄.
- **Update frequency:** Every 15 minutes 📄.
- **CORS:** ⚠️ **Unknown, and the biggest technical risk.** No source confirms either way. M1 tests it. If CORS is missing, the fallback order is JSONP, then a build-time "latest headlines" snapshot refreshed by a GitHub Action every few hours. That is less live, but it is still a static site.
- **Limits:** Rate-limited but no number is published officially. Community clients use about **1 request per 5 seconds** 📄. Throttled requests can return 429 intermittently. The site enforces a global client-side throttle of ≥ 5 s and caches each country for 15 min in `sessionStorage`.
- **How the site uses it (decided 2026-12-08, M5):** build-time only. The CORS test hasn't run, so the browser never calls GDELT. `scripts/fetch-news.mjs` runs in `.github/workflows/refresh-news.yml` every 6 hours on `main`. It sends one request at a time at least 5.5 s apart, retries a 429 or a text "limit requests" reply with backoff and never saves it as an empty list, and writes `public/data/news/<KEY>.json` plus `index.json`. Each run also asks `sourcecountry:GM` and `sourcecountry:germany` and records both counts in `index.json` (`sourcecountryCheck`), and it refuses to write anything if `GM` returns nothing. ⚠️ **Not run yet:** the workflow runs only on `main`, so the first real data and the `sourcecountry` answer arrive after the M5 merge.
- **Gotchas:**
  - `sourcecountry:` filters by **where the outlet is based**, not what the story is about. "News from Germany" and "news about Germany" are different queries, and v1 uses "from".
  - GDELT uses **FIPS 10-4** country codes, not ISO. For example Germany is `GM`, not `DE` ✅ (from Natural Earth `FIPS_10`). Natural Earth's `FIPS_10` is **missing (`-99`) for Norway, Israel, Palestine, N. Cyprus, Somaliland and South Sudan** ✅, so a manual override table is needed. Sources conflict on whether the operator wants upper-case codes or names like `unitedstates`, and M5 settles it empirically.
  - Articles are machine-collected and machine-translated. Titles can be clickbait or duplicated, so de-duplicate by URL and title.

## 5. TV streams: `iptv-org`

**Blunt finding: no authoritative, legally vetted list of official TV live streams exists.** The best free dataset is iptv-org, and it is **not** a legal guarantee.

- **URLs:**
  - `https://iptv-org.github.io/api/channels.json` (7.6 MB ✅): includes `website` ("Official website URL"), `country`, `categories`, `is_nsfw`, `closed`
  - `https://iptv-org.github.io/api/streams.json` (3.9 MB ✅): includes `url` and `labels` (`Geo-blocked`, `Not 24/7`)
  - `https://iptv-org.github.io/api/blocklist.json` (0.1 MB ✅): `reason` is `dmca` or `nsfw`
- **License ✅:** Repo and API are public domain (Unlicense text; the README shows a CC0 badge).
- **Legal status (✅ quoted from the README):** It contains "user-submitted links to publicly available video stream URLs, which **to the best of our knowledge** have been intentionally made publicly by the copyright holders". The links are **not individually verified** as authorised.
- **Update frequency ✅:** The API on GitHub Pages is redeployed about every 1.5 hours (three deploys on 2026-11-27 between 06:05 and 09:11 UTC).
- **CORS:** 📄 GitHub Pages serves `Access-Control-Allow-Origin: *`. Not probed here.
- **Limits:** GitHub Pages soft bandwidth limit of about 100 GB per month. At 7.6 MB, `channels.json` is far too large to load on every visit.
- **Policy for this project (to stay on the legal side):**
  1. **Link out, don't embed.** The site opens the broadcaster's **own official website** (`channels.website`) in a new tab. We never re-host or proxy video.
  2. Include only channels that are **not** `is_nsfw`, **not** in `blocklist.json`, **not** `closed`, and have an `https` `website`.
  3. Prefer public broadcasters, via an optional **hand-verified allowlist** (`data/tv-allowlist.json`) with each broadcaster's official live page.
  4. Never embed a raw `m3u8` from `streams.json` unless its host matches the channel's official website domain. Embedding is out of scope for v1. Many streams are geo-blocked, served over `http` (which the browser blocks on an `https` page as mixed content), or sent without CORS headers, so hls.js couldn't play them anyway.
- **Decision:** A filtered **build-time** snapshot of a few hundred KB.
- **Built in M6 ✅ (2026-12-09):** `scripts/fetch-tv.mjs` writes `public/data/tv.json`: 1675 channels in 216 countries, 142 KB. The weekly `refresh-tv` workflow rebuilds it and `tv-links` HEAD-checks every URL. The validator rejects NSFW, blocklisted, closed and `http://` entries, and the site embeds no video.
- **Allowlist ⚠️:** `data-src/tv-allowlist.json` has 59 entries covering 57 countries. **None is hand-verified yet** (`verifiedByHand` is null), so the "verified by hand" claim can't be made until a person opens each link and records the date.

## 6. Globe library: globe.gl

- **Repo:** https://github.com/vasturiano/globe.gl
- **CDN:** `https://cdn.jsdelivr.net/npm/globe.gl@2.46.2/dist/globe.gl.min.js`. **Always pin the exact version.**
- **License ✅:** MIT.
- **Version ✅:** `2.46.2`, latest commit 2026-08-22. Built on three.js `>=0.179 <1` and `three-globe ^2.45`.
- **Relevant API ✅:**
  - `polygonsData`, `polygonCapColor` and `onPolygonClick(polygon, event, {lat,lng,altitude})` for clickable countries
  - `hexPolygonsData` as a lighter-weight alternative
- **CORS:** 📄 jsDelivr serves `Access-Control-Allow-Origin: *`. To remove the third-party dependency at runtime, vendor the minified build into `vendor/`.
- **Limits:**
  - **WebGL required.** Show a clear fallback message without it.
  - Polygon count drives the frame rate, especially on phones. Simplify the GeoJSON, and remove the previous layer's objects when the slider moves so memory doesn't leak.
- **Alternatives considered:** CesiumJS (heavy, and the free Cesium ion service needs a token) and MapLibre GL globe (more of a 2D map). globe.gl is the simplest fit for a static, key-free site.

## 7. Natural Earth (present-day borders and the join keys)

- **Repo:** https://github.com/nvkelso/natural-earth-vector (GeoJSON in `/geojson`). Site: https://www.naturalearthdata.com
- **Files ✅:**
  - `ne_110m_admin_0_countries.geojson`: 177 features
  - `ne_50m_admin_0_countries.geojson`: 2.9 MB. Recommended, because it includes small states that 110m drops.
  - `ne_10m_admin_0_countries.geojson`: 12.7 MB
- **License ✅:** **Public domain** ("All versions of Natural Earth raster + vector map data ... are in the public domain").
- **Update frequency ✅: stale.** The latest release tag is **v5.1.2 (2022-05-13)**, and the default branch's last commit is 2022-06-02 (`VERSION` says `5.2.0-pre`). Label the "today" layer honestly as "Present day (Natural Earth 2022)".
- **CORS ✅:** `raw.githubusercontent.com` sends `*`. Vendored anyway.
- **Why it matters beyond geometry:** It carries the codes we use to join every other source ✅. Germany, for example, has `ISO_A3`=`DEU`, `FIPS_10`=`GM` and `WIKIDATAID`=`Q183`. That gives one table connecting World Bank (ISO3), GDELT (FIPS) and Wikidata (Q-id).
- **Gotchas ✅ (verified on the 110m file):**
  - `ISO_A3` is `-99` for **France and Norway**, the classic Natural Earth trap. Use `ISO_A3_EH` instead, which correctly gives `FRA` and `NOR`.
  - N. Cyprus, Somaliland and Kosovo have no ISO code at all, so fall back to `ADM0_A3`.
  - `WB_A3` is unreliable (Kosovo `KSV`, Palestine `WBG`, Taiwan and W. Sahara `-99`).
  - Borders are **de facto**, meaning who controls the ground. Version 5.1 also ships **33 point-of-view variants** at 10m (`ne_10m_admin_0_countries_<code>.geojson`, for example `_ind`, `_chn`, `_ukr`), because disputed borders look different depending on the government. v1 uses the default de facto layer and says so.
- **Known visual seam:** Natural Earth's coastlines differ from historical-basemaps' coastlines, so the 2010 → present-day step on the slider will visibly "jump". This is accepted and documented in the UI tooltip.

## 8. Wars (M3b): source audit

Researched 2026-12-08, by web search only: this container can't reach wikidata.org, ucdp.uu.se, correlatesofwar.org or the other hosts directly, so most tags are 📄. The deciding question was the one PLAN.md asks: **is there a source whose license lets its data ship inside a GPL-3.0 project?**

| Candidate | Coverage | License | GPL-3.0 compatible? | Dates and casualties |
|---|---|---|---|---|
| **Wikidata** (items that are wars, `Q198` and subclasses) | All periods | **CC0** 📄 | ✅ Yes: public-domain dedication, no conditions | Start `P580` and end `P582` dates, location `P276`/`P625`, participants `P710`, deaths `P1120`. Coverage and precision vary by item; casualty figures are sparse and come from mixed sources. |
| **English Wikipedia** articles | All periods | **CC BY-SA 4.0** 📄 | ✅ One-way: Creative Commons declared GPLv3 a "BY-SA-compatible license" on 2015-10-08 📄, so BY-SA 4.0 material may go into a GPL-3.0 work (not the reverse) | Infobox dates and casualty estimates, usually with cited ranges. Not used as copied data here: only linked. |
| **UCDP/PRIO Armed Conflict Dataset** v26.1 | **1946–2025 only** 📄 | ⚠️ Not found. The download pages and codebook give citation instructions but no license in the search results | ⚠️ Unknown | Conflict-years with ≥ 25 battle-related deaths (definition, not a casualty count). |
| **Correlates of War** war data v4.0 | 1816–2007 📄 | Terms 📄: no commercial use, no redistribution to third parties without written permission | ❌ **No.** GPL-3.0 forbids adding restrictions such as "non-commercial" | Battle deaths per war, with known disputes. |
| **Brecke Conflict Catalog** | 1400–c. 2000, 3,708 conflicts 📄 | ⚠️ None stated; the author calls it "an unfinished product" 📄 | ⚠️ Unknown | Fatality estimates per conflict. |
| **Historical Conflict Event Dataset** (Miller & Bakar, *J. Conflict Resolution* 2023) | 1468 BC–2003, about 6,951 battles 📄 | ⚠️ Not found | ⚠️ Unknown | Battles (events), not wars. |

**Result: a GPL-3.0-compatible source exists (Wikidata, CC0), so M3b goes ahead.** None of the independent conflict datasets has a license I could confirm as compatible, and Correlates of War is ruled out.

**How the layer stays clean legally:**
- The list in `data-src/wars.csv` holds **facts** (a war's name, years, a representative point and its main belligerents). Facts aren't copyrightable, and nothing is copied from the datasets marked ⚠️ or ❌.
- Each war's Wikidata item (CC0) is found from its Wikipedia title. `scripts/check-wars.mjs` compares Wikidata's start (`P580`) and end (`P582`) years with the curated years and lists the differences for review. It runs weekly on `main` and, without failing the run, in every pull request's CI.
- Sources are **linked, not copied**: every war links to its English Wikipedia article and its Wikidata item. Linking redistributes nothing.
- **Casualty numbers are not shown.** They are the most disputed field in every source above, and PLAN.md already rules out a casualty threshold for "major".

**Known limitation:** the two links per war (Wikipedia and Wikidata) are not fully independent, since Wikidata items are often filled from Wikipedia. They satisfy "at least two source URLs", but they are not two independent confirmations. An independent second source (a printed reference or an encyclopedia) would need a hand-checked URL per war, and couldn't be link-checked from this container.

**How it was built (2026-12-09):** `data-src/wars.csv` held 65 wars from 602 to today, with the selection rule written at the top. **2026-12-12:** three Arab–Israeli wars were added at the owner's request (1948 Arab–Israeli War, Six-Day War, Yom Kippur War), so it now holds 68. The 1948 and 1967 wars moved borders, so they fit the rule. The 1973 war is included at the owner's request: it did not itself move a border, so it is an exception to the written rule. `scripts/build-wars.mjs` turns it into `public/data/wars.json` without network access (4.7 KB gzipped). Each war gets two links built from its Wikipedia title: the article, and Wikidata's `Special:ItemByTitle/enwiki/…` lookup, which redirects to the item. ⚠️ **Links not yet checked from here:** this container can't reach Wikipedia or Wikidata. `scripts/check-wars.mjs` checks that every link answers HTTP 200 in GitHub Actions, and its first result is in the M3b pull request.

## 9. Satellite imagery (map style "Satellite")

Added 2026-12-11.

- **What ships:** `public/textures/earth-blue-marble-4096.jpg` (desktop) and `earth-blue-marble-2048.jpg` (phones), re-encoded at JPEG quality 82. They load only when a visitor picks the satellite style, so they don't count toward the initial page weight.
- **Where the file came from ✅:** downloaded on 2026-12-11 from the example images of globe.gl's companion library, `https://raw.githubusercontent.com/vasturiano/three-globe/master/example/img/earth-blue-marble.jpg` (4096 × 2048, SHA-256 of the original `228deba2e4b600146bdcb6cfa359b8ead6aacc2b1c13550a29cd82824cfa1c01`).
- **What it is ⚠️:** the file name and look match NASA's Blue Marble, but the exact NASA record (which Blue Marble release, with or without clouds) **isn't confirmed**. This container can't reach nasa.gov. To close this item: download the same view directly from NASA Visible Earth (`https://visibleearth.nasa.gov/collection/1484/blue-marble`), replace both files, and record the record URL here.
- **License 📄:** NASA's Visible Earth image-use policy says the only mandatory credit is NASA, and NASA material isn't protected by copyright unless noted. Public-domain material can ship in a GPL-3.0 project. The About page and the legend credit NASA.
- **Why not Google Earth:** Google's photorealistic 3D tiles need an API key and come with Google's terms of service. This project has no keys by design (CLAUDE.md), so they are ruled out.

## 10. NASA GIBS (zoomable satellite style, M7)

Researched 2026-12-12. This container can't reach `gibs.earthdata.nasa.gov`, so the ✅ facts come from `scripts/check-gibs.mjs`, which runs in the pull request's CI job (`wars-links`) and reports through GitHub annotations.

- **What it is 📄:** NASA's Global Imagery Browse Services: over 1,000 satellite imagery products for the whole world, served as map tiles (OGC WMTS).
- **Tile URL ✅:** `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/{Layer}/default/{Time}/{TileMatrixSet}/{z}/{y}/{x}.jpg`. A layer with no date takes `default` for `{Time}`; a z2 tile answered HTTP 200 that way.
- **Layers checked ✅ (CI, 2026-12-12):**

| Layer | Tile matrix set | Date dimension | z2 tile | CORS | Cache-Control |
|---|---|---|---|---|---|
| `BlueMarble_ShadedRelief_Bathymetry` **(chosen)** | `GoogleMapsCompatible_Level8` | none | 200, JPEG | `*` | `public, max-age=259200` |
| `BlueMarble_NextGeneration` | `GoogleMapsCompatible_Level8` | none | 200, JPEG | `*` | `no-store` |
| `VIIRS_SNPP_CorrectedReflectance_TrueColor` | `GoogleMapsCompatible_Level9` | yes, default 2026-11-02 | 200, JPEG | `*` | `no-store` |
| `MODIS_Terra_CorrectedReflectance_TrueColor` | `GoogleMapsCompatible_Level9` | yes, default 2026-12-02 | 200, JPEG (1,665 bytes) | `*` | `no-store` |

- **Why that layer:** it has no date, so it never shows half-empty "today" tiles (GIBS docs, 📄) or a black day; its tiles may be cached for 3 days; level 8 is roughly 16 times sharper than the 4096 px single image. The daily true-colour layers go one level deeper but carry clouds and gaps.
- **Key ✅:** none. The CI requests sent no key and got HTTP 200.
- **CORS ✅:** `Access-Control-Allow-Origin: *` on every tile checked, so WebGL can draw them.
- **Data use 📄:** the Earthdata data use policy says NASA-led mission data are CC0 unless marked otherwise, and asks users to cite the data. GIBS asks for the acknowledgement "We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS)." The About page carries it.
- **Known limit:** globe.gl hides the base sphere while its tile engine is on, so a tile that fails mid-session leaves a dark square. The site checks one tile before switching and falls back to the single image when GIBS can't be reached.

## 11. Live TV (M8): how an entry is verified

Written 2026-12-12. The site plays live TV only from `data-src/tv-embeds.json`, and only entries the owner has checked by hand reach `public/data/tv-embeds.json` (`scripts/build-tv-embeds.mjs` drops the rest and lists why). On 2026-12-12 the file has **0 entries**: none has been checked yet.

**Facts behind the design:**
- **YouTube video embeds 📄** are YouTube's documented way to embed. An embed by channel id (`embed/live_stream?channel=UC…`) is widely used but **undocumented by YouTube and reported as unreliable** ⚠️, so a video id is preferred and a channel id is a fallback only.
- **Privacy-enhanced mode 📄:** `youtube-nocookie.com` is YouTube's privacy-enhanced embed domain. It reduces tracking but doesn't mean "no cookies" at all, so the player is created only when the visitor presses Play.
- **Streams ⚠️:** legality depends on each stream. iptv-org's lists have carried unauthorized streams (a Warner Bros. takedown in 2024–2025 was reported), so iptv-org is never the proof; the broadcaster's own page is.
- **Weekly check:** `scripts/check-tv-embeds.mjs` (in `tv-links.yml`) requests each proof page, asks YouTube's oEmbed endpoint whether each video is still public and embeddable, and requests each stream; problems open an issue.

**How the owner adds one (about 5 minutes each):**
1. On the broadcaster's **own website**, find the page that links to its YouTube channel or live stream. That page's address is `proofUrl`.
2. Tier 2: open the live video on YouTube from that link and copy the 11 characters after `watch?v=` into `youtubeVideoId`. (Live video ids change when a stream restarts; the weekly check flags dead ones.)
3. Tier 3: copy the stream address the broadcaster publishes into `streamUrl` (https only).
4. Set `country` (join key, e.g. `FRA`), `name`, `id` (lower case, dashes), `tier`, and `verifiedByHand` to today's date (YYYY-MM-DD).
5. Run `node scripts/build-tv-embeds.mjs`, then `npm run validate`, and commit both files.

---

## 12. Wikidata wars (M9: all recorded wars)

Added 2026-12-12.

- **What ships:** `public/data/conflicts/` (century files and `index.json`), written by `scripts/fetch-conflicts.mjs` in the `refresh-conflicts` Action and reviewed in a pull request before it reaches `main`.
- **Source and license:** Wikidata, **CC0** ✅ (compatible with GPL-3.0; same source as the leaders). Queried through the Wikidata Query Service, which only answers from a GitHub runner here (this container is blocked).
- **Counts ✅ (GitHub Actions run 2026-12-12, `scripts/count-conflicts.mjs`):** wars (Q198 and subclasses): 2,778 items; 2,022 with a start date from 600 on; 1,542 with a start date and an English Wikipedia article; **1,324 with a start date, a place and an English article**; only 111 with their own coordinates. "Armed conflict" (Q350604, includes battles): 35,320 items and 7,822 with date, place and article. Battles are **not** included yet (owner decision).
- **Places ⚠️:** most wars have no coordinates of their own, so the point is the centre of the war's location or country (properties P276 and P17), averaged on the sphere when there are several. The data marks which (`kind` 0 = own coordinates, 1 = approximate), and the site must show it.
- **Dates ⚠️:** years only. An unknown end counts as the start year, and an end before the start is cleared. Wikidata dates vary in precision and quality, so the site labels the layer as machine-collected.
- **Importance:** the number of Wikipedia language editions (`wikibase:sitelinks`), a free proxy used only to decide which wars to show first.
- **Risks:** Wikidata can be vandalised, so changes arrive as a pull request. Names and sides in a war can be disputed; the site shows Wikipedia article titles and links, not its own wording.

## Attribution the site must display

Show this on the About page and in the footer:

- World Bank: "Source: World Bank, World Development Indicators (CC BY 4.0)" plus a link.
- GDELT: "News data: The GDELT Project" plus a link to gdeltproject.org.
- historical-basemaps: "Historical borders © André Ourednik and contributors, GPL-3.0" plus a link.
- Wars layer: the war list is this project's own (facts only, GPL-3.0 like the repo). It links to English Wikipedia (CC BY-SA 4.0) and Wikidata (CC0) and copies no text from them, so a credit is a courtesy; the About page names both.
- NASA (satellite style): "NASA Blue Marble" with NASA named, in the About page and in the legend while the satellite style is on. NASA asks for this credit.
- Wikidata (CC0), Natural Earth (public domain), iptv-org (public domain) and globe.gl (MIT): credited as a courtesy, not as a legal requirement.

## Open verification items (closed in M1)

1. CORS on `api.gdeltproject.org`. This one decides the news architecture.
2. CORS on `api.worldbank.org` and `query.wikidata.org`. Only needed for the optional live refresh, since the build path doesn't depend on it.
3. The accepted `sourcecountry:` value format (`GM`, `gm` or `germany`).
4. GDELT JSONP support.

### 12a. Conflict review, 2026-12-16

✅ Compared 1,377 unique Wikidata IDs at 5ea096e with 1,253 at #38 (063f9a1). All 124 omissions are reported by `node scripts/review-wars.mjs` with both revisions available. The earlier filter used class ancestry for the extra conflicts. That rule can also remove whole wars and still admit battles through the war query. A sports rivalry (Q16950684) even survived both. Defer the ten identified false positives by ID. Keep the 68 separately curated records unchanged.

📄 The first seven retained IDs in data-src/war-review.json link to museum, historical or government records and UN reporting. These sources support the broader conflicts. No prose, figures or locations were imported from them. The German Historical Institute and UN ESCWA name the Peasants’ War and 2012 Gaza war. ⚠️ Suez, the coalition conflict, the 1710 conflict and the two 2026 records have differing boundaries or labels. Retain them for review as armed conflicts under the existing wider rule. No independent date, endpoint, place or ongoing-status verification. The remaining omissions stay out of this slice pending further classification. A null end now displays only at the start year.

📄 Follow-up on 2026-12-16 restores three more IDs. The [Correlates of War inter-state register](https://correlatesofwar.org/wp-content/uploads/Inter-StateWarsList.pdf) by Meredith Reid Sarkees supports classifying the Boxer Rebellion (82, Q150229), the Manchuria conflict (121, Q1551794) and Cyprus (184, Q1050999) as wars. [US State Department background](https://history.state.gov/milestones/1921-1936/mukden-incident) connects the 1931 start to Manchuria. ⚠️ These matches identify conflicts, not exact spans. The register uses 1900 and 1931–1933 for the first two. The atlas retains Wikidata’s 1899–1901 and 1931–1932. The separate 2003 Iraq invasion entry (227, Q107802) falls within the existing curated Iraq War. Only classification references were used. No register data files were imported.

### GDELT headline links, 2026-12-16

✅ Offline check of the saved files at 377dd23 found one historical HTTP link in CHN. Running `node scripts/recount-news.mjs` from the repository root corrected the count from 20 to 19 without fetching data or changing articles or timestamps. Counts use the same HTTPS, title, outlet and UTC date checks as the panel. Mixed provider lists keep the usable rows. A nonempty list with no usable rows fails the check and leaves the saved file in place. An empty article array or blank HTTP 200 body still means no results. ⚠️ Provider responses tested with fixtures only.

### 4a. Collection timestamps, 2026-12-16

✅ At 5ea096e the index lists 34 snapshots, 14 with articles and 27 failures. Its 05:57:07 UTC timestamp records the start of a run. Legacy files lack per-country completion times. New files store checkedAt after the final successful response and the index records last attempts. A snapshot older than one six-hour cycle is labelled older. Failed checks retain saved articles. ⚠️ An empty HTTP 200 body still means no matches per the existing provider contract and test. Invalid JSON shapes now fail.

## 13. Atlas case studies • 2026-12-16

📄 [USGS terms](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits) cover agency-produced information. The atlas uses facts and original text only. See data-src/topics.json for source links. ✅ One event per theme, with agency coordinates and years checked against USGS records. The San Andreas example uses the USGS epicentre for the 1906 event as a reference point, not a mapped fault. The 1964 coordinates follow the cited historical table. These are selected examples, never a hazard feed. The generated snapshot records the research date. Run node scripts/build-topics.mjs.

### 13a. People and places • 2026-12-16

✅ Current reference points use [Natural Earth 5.1.2, populated places 50m](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_populated_places_simple.geojson) (public domain, SHA-256 8e70756b39fae9bcdc1e332bfc510c024c5edd3a13203ffd20092ee37b61d978), IDs 1159151491, 1159151443 and 1159150485. 📄 NPS and UNESCO records are linked as evidence for dates. Only facts are used, with original summaries. ⚠️ The Great Migration spans different dates in different accounts. Here the NPS Bronzeville account supplies the window. A city anchor gives no exact historical route.

### 13b. Climate and deep time • 2026-12-16

✅ NASA Ozone Watch [annual table](https://ozonewatch.gsfc.nasa.gov/statistics/annual_data.html), first series, maximum daily extent, million km². 46 observations for 1979–2025, no 1995 measurement. A reference dot at the South Pole indicates the Antarctic region only. No boundary or concentration is inferred. [NASA media guidance](https://www.nasa.gov/nasa-brand-center/images-and-media/) applies. Only the factual measurements and links are used. 📄 USGS and NPS deep-time readings use approximate ages before present. No positions or reconstructed coastlines are inferred.

## 14. Classroom • 2026-12-16

📄 Source pages at NASA Scientific Visualization Studio [31392](https://svs.gsfc.nasa.gov/31392/), [5190](https://svs.gsfc.nasa.gov/5190) and [5259](https://svs.gsfc.nasa.gov/5259) describe the Antarctic ozone series, the climate spiral and PACE observations. Only links and our own written lessons ship. No NASA media is downloaded, altered, hosted, embedded or represented as cleared. ⚠️ Playback, rights to redistribute and third-party pages are outside this check. There are no advertising scripts or ad blocking. Source material informs the summaries and prompts in data-src/lessons.json.

### 4b. Retention • 2026-12-16

✅ A successful empty collection over a nonempty file sets emptyAt in the index. The client shows the dated empty interval without downloading stale titles. A later nonempty result clears that override. Unit fixtures exercise the write decision. No production refresh was run.

### 13c. Eleven more atlas topics • 2026-12-16

✅ The expanded menu has 18 mapped cases and two reading cards. Each new case uses a linked source for the year or span and original English prose. Only facts, dates, two water levels and hyperlinks were used. No agency or museum prose, diagrams, photography, maps, video, logos or third-party datasets from the linked articles are redistributed. No endorsement or rights to reuse their media are claimed. See the individual URLs in data-src/topics.json.

✅ Geographic reference points come from the public-domain Natural Earth 5.1.2 file in §13a. To verify the digest, IDs, names and coordinates, run `node scripts/check-topic-places.mjs path/to/ne_50m_populated_places_simple.geojson`. All fourteen Natural Earth coordinates matched, including the three earlier cases. These are current city points used for orientation. A dot does not locate a specific structure, political boundary, storm track, river gauge or event footprint.

| Case | Evidence | Scope of the date |
| --- | --- | --- |
| Tsunamis | [NOAA](https://www.noaa.gov/explainers/science-behind-tsunamis) and [historical context](https://www.noaa.gov/jetstream/tsunamis/historical-context) | 2004 Indian Ocean tsunami near Banda Aceh |
| Hurricanes | [NASA Earth Observatory](https://science.nasa.gov/earth/earth-observatory/flooding-in-new-orleans-5806/) | 2005 comparison of New Orleans before and after Katrina |
| Water supply | [NASA Earth Observatory](https://science.nasa.gov/earth/earth-observatory/cape-towns-reservoirs-rebound-92428/) | Cape Town’s combined main reservoir storage on 16 July 2018 |
| Urban heat | [NASA Photojournal](https://science.nasa.gov/photojournal/phoenix-land-surface-temperatures-documented-amid-record-heat/) | Surface heat after dark in Phoenix in July 2023 |
| Air quality | [NASA Earth Observatory](https://science.nasa.gov/earth/earth-observatory/a-shot-of-smoke-for-delhi-149086/) | Smoke contributing to Delhi pollution in November 2021 |
| River levels | [NASA Earth Observatory citing Port of Manaus](https://science.nasa.gov/earth/earth-observatory/drought-on-the-rio-negro-151961/) | 19.59 m on 8 Oct 2022 and 15.14 m on 3 Oct 2023. Two samples only. No interpolation, annual mean or estimate of river depth |
| Centres of learning | [UNESCO World Heritage Centre](https://whc.unesco.org/pg.cfm?cid=31&id_site=119) | ⚠️ 1401–1600 represents the 15th and 16th centuries in the Timbuktu account. No precise school opening or closing dates are inferred |
| Voting rights | [NZ History](https://nzhistory.govt.nz/page/women-vote-first-general-election) | New Zealand general election in 1893. Wellington is a national reference |
| Canals | [Panama Canal Authority](https://pancanal.com/en/panama-canal-turns-90/) | Opening in 1914. Panama City is near the Pacific entrance |
| Urban rail | [London Transport Museum](https://library.ltmuseum.co.uk/portal/Default/en-GB/RecordView/Index/108) | Metropolitan Railway opening in 1863 |
| Climate agreements | [UN Climate Change](https://unfccc.int/process-and-meetings/the-paris-agreement) | Adoption in Paris in 2015 through entry into force in 2016. This is a milestone window only |

### TV closure check · 2026-12-19

✅ The [pinned iptv-org channel register](https://github.com/iptv-org/database/blob/79dbe4b50b25768252b6172a56070db228a8811a/data/channels.csv) records 2026-09-16 as the closure date of AESTV.ml (Mali). The combined draft omits this single website listing. The other 1,634 entries are unchanged and passed `node scripts/check-tv.mjs data` with channels.csv and blocklist.csv from that revision. This check covers metadata. It does not certify broadcast availability or playback rights.

### 13d. Environment and society • 2026-12-19

Three classroom questions use original wording and link to institutional records. The dated markers locate host cities. Their years describe milestones, with no claim about local pollution, species counts, hazard levels or the lifespan of each agreement. No third-party media, text extracts or logos are included.

| Case | Primary record | What the date means |
|---|---|---|
| Pollution policy | [UN Yearbook 1972, printed p. 319 (PDF)](https://cdn.un.org/unyearbook/yun/pdf/1972/1972_330.pdf) | ✅ 2026-12-21. The UN record lists 26 principles. Principle 2 addresses water and other natural resources across generations. The earlier conference overview could only be read in indexed text, so the card now links directly to the yearbook. |
| Biodiversity | [Convention secretariat](https://www.cbd.int/history) | ✅ Rio de Janeiro, June 1992. The convention opened for signature. December 1993 marks entry into force. Rio remains the summit reference point. |
| Disaster preparedness | [United Nations Office for Disaster Risk Reduction](https://www.undrr.org/publication/sendai-framework-disaster-risk-reduction-2015-2030) | ✅ Adoption in Sendai in 2015. The record lists risk knowledge and preparedness among four priorities. |

✅ The public-domain Natural Earth 5.1.2 file in §13a matched all 17 city IDs and coordinates in the catalog, including Stockholm 1159151507, Rio de Janeiro 1159151619 and Sendai 1159149971. Repeat the pinned-file check in §13c. Host city dots are approximate modern references.

### 13e. Ozone extent and tsunami attribution • 2026-12-20

✅ The [NASA annual table](https://ozonewatch.gsfc.nasa.gov/statistics/annual_data.html) supplies 46 annual maxima of daily extent for 1979–2025, with no 1995 value. Its last listed maximum is 22.9 million km² in 2025. The [NOAA and NASA report](https://www.noaa.gov/news-release/noaa-nasa-release-measurements-of-2026-ozone-hole) separately supplies the **18 September 2026 daily peak of 27.1 million km²**. The 7 September to 13 October average was about 25 million km². Only the daily peak joins the plotted series. Keep the supplemental date and credit paired with the endpoint. Review both records before extending it again.

✅ [NOAA’s 2004 Indian Ocean tsunami account](https://www.noaa.gov/jetstream/2004tsu_max) directly identifies Banda Aceh. It replaces the general explainer in the case card. These entries use facts and links only. No images, agency text or other media are reproduced.
