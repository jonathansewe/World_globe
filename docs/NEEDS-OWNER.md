# What needs the owner

Written 2026-12-12 during a night shift, when nobody could be asked. An agent can't do these. Each item says why.

## Do first (a few minutes each)
1. **Check the live site.** Open `https://world.jonathansewe.com` on your phone and on a computer. Confirm it loads and the Cloudflare Pages build succeeded. The agent has never loaded the live site.
2. **Run PageSpeed Insights** on the live URL (mobile). PLAN M6 needs Performance of at least 80. The container measured 61, but that was software WebGL with a blocking time of 171 s, so it says little about a real phone.

## Needs your hands or eyes
3. **Verify the 59 allowlisted broadcasters** (`data-src/tv-allowlist.json`). Open each link, confirm it is the broadcaster's own site, and record the date in `verifiedByHand`. The agent's network is blocked from these hosts. Known problems from the 2026-12-11 link check:
   - Yle TV1 and LRT returned 404: likely the pages moved.
   - NPO 1 has a TLS certificate that doesn't match its host: likely the wrong host.
   - CBC, TVR (timeout), TVRI (HTTP 468) and Cyprus RIK (HTTP 522): may be bot blocking or a temporary fault.
4. **Verify at least 10 official YouTube live embeds** for M8 (`public/data/tv-embeds.json`), with dates. Nothing plays until you do.
5. **Try the site on a real phone** for smoothness (M7 and the M1 phone checks).
6. **Triage the rest of issue #6.** After PR #12 there are about 250 failing links left (403, 404, timeouts, 5xx). Many 403s are bot blocking, not dead sites.

## Decisions
7. **PR #12** (draft): removes 179 certainly-dead TV channels. Merge, or say what to change.
8. **The growth note** (`docs/GROWTH.md`): approve or change the proposed first milestone.
9. **News workflow:** the first run (2026-12-11) failed safely because GDELT rate-limited the check, and nothing was committed. Re-run it by hand from the Actions tab after a few hours. If it keeps failing, GDELT may be throttling GitHub's shared runner addresses, and the transport needs rethinking (PLAN M5).
