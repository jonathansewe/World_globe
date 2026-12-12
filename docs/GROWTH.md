# Growing the globe: a design note

**Status: proposal only. Nothing here is built, and none of it is in PLAN.md.** The owner decides scope (RULES A1, A3). This note answers one question: how could today's code grow toward the owner's vision without a rewrite?

**The vision, as the owner wrote it on 2026-12-12:** go beyond the world to the universe and back in time (how life formed, what the universe looked like before), show the sun, moon, stars and every planet "like I see the earth" with all known information, show volcanoes and when they erupted, offer topic layers for study (for example every election held in 1888), simulate the deep ocean back to the mammoth age, and make it complete enough that teachers and professors can run a whole class from it.

## 1. Where the code stands

- **One page, three small files.** `public/src/main.js` has 949 lines and holds the globe, the country panel, news, leaders, TV, search and deep links. `config.js` holds constants and `player.js` holds the video player.
- **Data is static JSON** built by scheduled Actions, loaded on demand. The initial page is 0.69 MB gzipped against a 1.5 MB budget.
- **One time axis already exists:** the history slider (600 AD to today) and the wars layer filter by year, and deep links carry `year=`.
- **One object type exists:** a country (or historical polity) you click. Everything in the panel hangs off that.

## 2. What the vision needs that the code doesn't have

| Need | Why today's code can't just add it |
|---|---|
| **Topics** (elections, volcanoes, wars) | Wars is a one-off: its own file, its own markers, its own toggle, all wired by hand in `main.js`. A third and fourth topic copied the same way would make the file unmanageable. |
| **A time axis beyond 600 AD** | The slider and `history-index.json` assume dated border snapshots. Deep time (millions of years) needs a different scale and different data. |
| **Objects other than countries** | Events at points (volcanoes), at regions (elections by country), and other bodies (Moon, Mars). The panel only knows countries. |
| **Other worlds** | `globe.gl` is an Earth globe. Planets need textures and data of their own, and the "universe" scale needs a different renderer. |
| **Teachers** | Needs saved views a teacher can share and a class can open. A deep link can already carry `country` and `year`, so this is the cheapest part. |

## 3. The smallest sensible path

Build in this order, and stop after any step if it doesn't earn its keep.

1. **Split `main.js` first, change nothing visible.** Move each feature (panel, news, leaders, TV, wars, search) into its own ES module with one entry function. This is the only step that is purely about the vision, and it must come before anything else. The smoke tests are the safety net.
2. **Define one "topic" shape.** A topic is a JSON file plus a small config: `id`, `title`, `source`, `license`, a list of events `{ id, label, start, end?, lat/lon or country, link }`, and which map style it uses. Wars becomes the first topic with no visible change. A topic's events are filtered by the current year, and its detail panel is generic.
3. **Add one new topic end to end:** volcanoes are the best candidate. They are point events with a public dataset (the Smithsonian Global Volcanism Program publishes eruption history; its licence must be read and recorded in DATA_SOURCES.md before any use). If this works with no changes outside the topic file, the shape is right.
4. **Elections as a topic** is harder: "every election in 1888" needs a dataset that doesn't exist as one clean free file. Wikidata has elections, but coverage before the 20th century is patchy. Plan for a hand-curated list like the wars one, and say plainly how complete it is.
5. **Extend the time axis** only after steps 1 to 3. Use a second slider scale ("deep time") that switches on when the year is far before 600 AD, with its own data and its own honest labels ("reconstruction", "estimate").
6. **Other worlds and the deep ocean** are separate products on the same site. They would be new pages (a Moon page, a Mars page, an ocean page) that reuse the topic format and the shared panel. They need new renderers and, for the ocean and prehistoric life, scientifically credible sources that a teacher can cite. Fish and mammoth "simulations" must be labelled as illustrations, not data.

## 4. Constraints that shape every step

- **Static site, no keys, no backend** (CLAUDE.md). All the above fit. Anything live or per-student (accounts, class rosters, grades) does **not**, so "run a whole class from it" must mean shareable links and printable material, not a login system, unless the owner changes the rule.
- **Page weight.** Each topic and each world loads only when chosen, as GIBS imagery and TV embeds already do.
- **Accuracy and licensing.** Every dataset gets a DATA_SOURCES.md section first. For a classroom tool, "uncertain" must be visible: the history layer already shows border precision, and topics should carry the same kind of label.
- **Scale.** Deep time and the whole universe are a large project of their own. Treat each (volcanoes, elections, Moon, deep ocean) as its own milestone with its own acceptance checks, approved by the owner, not as one release.

## 5. Decisions needed from the owner

1. Is step 1 (the invisible split of `main.js`) approved as the first milestone?
2. Topic order: volcanoes first, then elections?
3. For teachers: is "shareable links plus printable lesson sheets" enough, or are accounts required? (Accounts break the static-site rule.)
4. Are the Moon and planets separate pages on the same site, or out of scope for now?
