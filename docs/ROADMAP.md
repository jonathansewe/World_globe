# Roadmap: from a globe of countries to a learning universe

**Status: proposal only. Nothing below is approved or built unless PLAN.md says so.** The owner decides scope and order (RULES A1, A3). Written 2026-12-12 and 2026-12-14 from the owner's messages. [docs/GROWTH.md](GROWTH.md) covers the code changes the later steps need.

**The vision, in the owner's words (condensed):** one site that runs from the Big Bang to today, with a time slider, where you can see how the Earth changed (for example the effects of the ozone layer). Twenty focused topic tabs (volcanoes, presidents, wars and so on), each showing how the Earth was. Videos from YouTube and TikTok readable inside the site, without ads, so it becomes a learning tool for classes.

**The owner's order:** 1. finish all the wars, 2. news, 3. twenty topic tabs on the same slider, 4. embedded videos.

Effort below is a rough guess in working sessions of an AI agent plus the owner's checks, not a promise.

## 1. Finish the wars (in progress)

| Stage | State | Effort |
|---|---|---|
| Curated list of 68 major wars | Live | Done |
| Data pipeline: about 1,300 wars from Wikidata, century files, review PR (PR #18) | Draft, not merged, never run against live Wikidata | 1 session to merge and fix the first run |
| Layer on the globe: off by default, top wars by importance, markers spread out, labelled "from Wikidata, approximate place", About credit | Not started | 1 to 2 sessions |
| Battles (about 7,800 more items, mostly 1900s) | Later, by the owner's decision | 2 or more sessions: needs clustering |

**Limits to say out loud:** "all wars in history" is not possible. Wikidata has dates and places for about 1,300 wars since 600 AD, most places are the centre of a country, and coverage is thin before 1500.

## 2. News

**Today:** News is hidden until data exists (the refresh job has never completed; it hits its 50-minute limit). See the estimate below.

### How hard is "all public news in the world"?

Blunt answer: **the headline feed per country is doable and free; "all news" is not, and not legal to copy.**

- **What we can do (current design):** show headlines and links only, never article text, sorted by country of the outlet. Headlines and links are the safe part; article bodies are copyrighted.
- **Today's source, GDELT DOC API:** free, no key, but it rate-limits (one request per 5 seconds works only some of the time). About 245 country requests take 23 minutes when nothing goes wrong, and the job has been cancelled at its 50-minute limit. It returns up to 250 articles per request, machine-collected and machine-translated, with duplicates and clickbait.
- **Cheaper fixes (1 session):** split the run into batches over several jobs, run less often (every 12 or 24 hours), and keep yesterday's file when a country fails.
- **Bigger source, GDELT raw files 📄 (not verified here):** GDELT publishes every 15 minutes a file of all articles it saw, free to download. A build job could read these and group by outlet country, with no rate limit. The files are large (tens of MB per day compressed), so the job needs care. 2 to 3 sessions.
- **Own curated RSS feeds:** thousands of outlets, each with its own terms and broken feeds over time. It gives better headlines, but someone must pick and maintain outlets. Ongoing work, not a one-off.
- **Paid news APIs:** break the project's "no keys, no payments" rule and need the owner's approval first.
- **Reality check:** "every public news item in the world" is hundreds of thousands per day in many languages. Even headlines only, that is about a ten-thousand-fold jump over today's 20 per country. The site would need a real backend (a search index and a database), which breaks the static-site rule. A realistic target for the static design: the latest 20 to 50 headlines per country, refreshed a few times a day.
- **Cost:** none for GDELT or RSS. Hosting stays at the free tier as long as the site stays static.
- **Also:** news sorted by year on the slider (historical news) is a different problem. There are no free global archives of past headlines, so it needs a source per era (for example digitised newspaper archives) and has legal limits.

## 3. Twenty topic tabs on one slider

One generic "topic" shape (events with a time and a place or a country, a source and a licence), so each new topic is data plus a small config, not new code. The first topic is the existing wars layer.

Proposed first twenty (owner picks): wars, volcanoes, earthquakes, presidents and heads of state, elections, empires and borders (live), pandemics, climate and temperature, ozone layer, ice ages, mass extinctions, Big Bang and the cosmic timeline, the Sun and Moon, planets, deep ocean life, human migration, inventions, cities, languages, space missions.

| Piece | Why it matters | Effort |
|---|---|---|
| Split `main.js` into modules and define the topic shape | Everything else depends on it | 1 to 2 sessions |
| Each ordinary topic (volcanoes, elections, earthquakes) | Needs a free dataset, its licence recorded, its gaps labelled. The data is the hard part, not the code | 1 to 3 sessions each |
| Deep-time slider (millions to billions of years) | The current slider is linear from 600 AD. Deep time needs a different scale and honest labels ("reconstruction", "estimate") | 2 to 3 sessions |
| Big Bang, other planets, deep ocean and mammoth-age scenes | Not a globe of countries. They need new renderers and credible sources a teacher can cite; illustrations must be labelled as such | Each is its own project: 5 or more sessions |
| Teacher mode (shareable views, lesson sheets) | A deep link can already carry country and year. Accounts and class rosters need a backend | 1 session for links; accounts only if the static-site rule changes |

**Risk:** twenty topics is a long project. Finish and publish topic by topic; do not wait for all twenty.

## 4. Embedded videos

What is possible, and what is not, as far as I know (📄 = from general knowledge, not checked against current terms from this container):

- **YouTube:** the site already allows official YouTube live embeds from a verified channel, through the privacy-enhanced domain (`youtube-nocookie.com`). **Ads cannot be removed** from a YouTube embed: the terms of service forbid blocking or altering ads or the player, and the embedded player can still show them. Playing only after a click is possible and already how M8 works. 📄
- **TikTok:** embeds load TikTok's own script, which brings tracking. Downloading or re-hosting clips is against its terms. This needs a new rule (it is currently forbidden) and the owner's approval. 📄
- **Ad-free video that is legal:** public-domain and open-licence video (NASA media, Wikimedia Commons, Internet Archive, Creative Commons clips). We can link or embed these, or host small clips ourselves, with credit. This is the realistic way to an ad-free learning experience.
- **Effort:** 1 to 2 sessions for a "lesson video" slot on a topic; the real cost is choosing and licensing the videos, topic by topic.

## What I need from the owner

1. Merge PR #18 so the wars data run can start, and confirm wars-only first (decided 2026-12-12).
2. Decide the news approach: batches of GDELT (cheap), GDELT raw files (more work), or hand-picked RSS.
3. Pick the first twenty topics and their order. Approve the code split (step 3) before any new topic.
4. Decide whether TikTok is in scope at all, given what embedding it means.
5. Decide whether classes need accounts. If yes, the static-site rule must change, which is a bigger decision.
