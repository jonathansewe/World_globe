# Speed audit (2026-12-12)

**Bottom line:** the container's Lighthouse Performance score (61) can't be trusted, and I found no proven fix to ship. The number needs a measurement on the live site first (PageSpeed Insights, mobile).

## What was measured
Lighthouse 12, mobile settings, headless Chromium with software WebGL, against `python3 -m http.server` serving `public/`, on 2026-12-12.

| Metric | Result |
|---|---|
| Performance score | 61 |
| First and Largest Contentful Paint | 1.1 s |
| Cumulative Layout Shift | 0 |
| Speed Index | 10.0 s |
| Total Blocking Time | 171 s |
| Time to Interactive | 192 s |
| Total transfer | 2,575 KiB (uncompressed) |

## Why 61 can't be trusted
- **Blocking time of 171 s and interactive time of 192 s are software rendering.** The container has no GPU, so drawing the globe runs on the CPU. A phone has a GPU. These two numbers drive the score down and don't reflect a real device.
- **"Enable text compression: 1,842 KiB" is a test artifact.** The Python server sends everything uncompressed. Cloudflare Pages compresses text responses (Brotli or gzip), and the validator measures the initial page at 0.69 MB gzipped against a 1.5 MB budget.

## Real findings
1. **`globe.gl` is 1.89 MB uncompressed** (`public/vendor/globe.gl-2.46.2.min.js`), the biggest file by far. Lighthouse says about 1.1 MB of JavaScript is unused on first load, mostly this library (it bundles three.js and features the page doesn't use). Cutting it means a custom build of the library, which is a real change with risk. Don't do it without live numbers saying it matters.
2. **`countries-50m.json` is 468 KB** and loads up front. It is needed for the first picture, so it can't simply be deferred.
3. **The `globe.gl` script blocks the page** (Lighthouse: about 150 ms of render-blocking). It sits at the end of `<body>`, so it blocks little, but it is a classic script, not `defer`. Switching to `defer` would be safe and tiny, but the gain is about 150 ms in a test whose main problem is elsewhere.
4. **Cache headers are already good:** vendor files, history maps and textures are cached for a year. Lighthouse flagged 4 resources with short cache lifetimes, which are the data files refreshed by Actions (1 hour by design).

## Recommendation
1. Run PageSpeed Insights on `https://world.jonathansewe.com` (mobile) and record the score in PLAN.md M6.
2. If it is 80 or above, the check passes and nothing here needs doing.
3. If it is below 80, read its "Opportunities" list. Only then consider the custom `globe.gl` build (finding 1) as its own milestone.
