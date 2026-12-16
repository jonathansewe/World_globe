# Atlas review • 2026-12-16

Base 5ea096e on main. Only open PR was the automated #38, reviewed separately. No active builder found. Ordered work list: foundation, wars, news, guide, time, Earth, people, deep time, classroom, release. Each section records the implementation commit before this log update.

Baseline: npm ci failed writing the home cache, npm ci --cache /tmp/atlas-npm passed (224 packages). npm run validate passed (0.69 MB). npm run test:unit passed 49/49. PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers npm test could not launch because the directory is missing. Browser runs below use PLAYWRIGHT_BROWSERS_PATH=/tmp/atlas-pw with system Chromium at Playwright's expected executable path, software WebGL. Phone checks emulate touch in Chromium. No hardware or Safari measurements.

### 01 Frame the interactive globe with search, layers and time · 2e7c2eb15ef03366c4f8fb73ee2b5ea11325b827

npm run validate passed (0.70 MB). npm run test:unit passed 49. node tests/atlas.mjs http://localhost:8765/ passed at 1280 × 800 and 390 × 844, including keyboard dismissal and touch input. See atlas-1280.png and atlas-390.png in test-results and CI artifacts. Full npm test and Cloudflare checks pending. Next review the exclusions in #38.
