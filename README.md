# Amphora

An interactive astrology chart site: birth charts, synastry, composites, transits and the current sky, drawn as a zoomable wheel with click-anywhere explanations. It's built with Vite, React and TypeScript. Charts, settings and presets are saved to your account (Firebase Auth and Firestore).

Live at https://amphora-astro.web.app (Firebase project `amphora-astro`).

## Run it

```
npm install
npm run dev
```

Then open the URL it prints (usually http://localhost:5173). The Firebase web config is built into `src/lib/firebase.ts`, so the dev server signs in against the real project without any setup. To point a build at a different project, copy `.env.example` to `.env.local` and fill it in.

| Script | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check and build the static site into `dist/` |
| `npm run deploy` | Build, then deploy hosting and the Firestore rules to the `staging` alias (`amphora-astro`) |
| `npm run lint` | oxlint |
| `npx tsx test-ephem.ts` | Recheck planet positions against a known chart |

## What it does

**Charts**
- Birth charts, with the place found through Open-Meteo search and local time converted to UTC by luxon.
- Synastry (two charts, with a Reverse button), transits, the sky right now, and midpoint or Davison composites.
- Placidus, Whole Sign, Equal and Porphyry houses. Placidus falls back to Porphyry above ~66° latitude.
- Mean North and South Node, mean Black Moon Lilith, and the AC, MC, DC and IC as full points.

**The wheel** (`Wheel.tsx`)
- Zoom (scroll or pinch, up to 10×) and drag. The drawing covers the whole window behind the interface.
- Simple and Aspects views.
- In the Aspects view:
  - Glyphs are spread so they never overlap.
  - Lines leaving the same point get their own slots.
  - Conjunctions are drawn as brackets between glyphs.
  - Lines that run almost on top of each other merge into one, with a count on hover and a pick-one list on click.
- The middle of the chart has a degree scale, a guide ring and the AC–DC and MC–IC axes. Opening an angle's card lights its axis.
- A chart draws itself in when it opens: glyphs glide to their places, then the aspect lines trace across.
- Selecting a planet, sign, house, aspect or pattern lights up what belongs to it and dims the rest of the wheel. This takes over from the line weights until the card is closed.

**Info card** (`interpret.ts`)
- Every planet, sign, house, aspect and pattern has a card, with links to related cards and back and forward buttons.
- Synastry aspect cards explain each point once, then what it means in each person's own chart.

**Aspect tools**
- Patterns: grand cross, T-square, kite, grand trine, mystic rectangle, yod and stellium, plus Thor's Hammer and the Boomerang as optional minor-aspect shapes. Only the largest shape is reported: a T-square that sits inside a grand cross isn't listed again, looking through the angle axes.
- In synastry, points that three or more of the other person's points reach ("repeated contacts").
- An overview of the aspects that count, grouped by aspect type and sorted by orb or weight.

**Intensity visualizer** (`intensity.ts`)
- Its on/off button sits under the wheel. On by default.
- Brightens points and aspects by weight (aspect type, personal points and tight orbs). It only changes the drawing, never what counts.
- Point weights come in tiers: the Sun, Moon and AC–DC axis; the personal planets and MC–IC axis; the social planets; the outer planets. The nodes and Lilith come last, at half an outer planet.

**Synastry echoes** (`echo.ts`)
- An echo is a cross-aspect that only exists because both people have a planet in nearly the same place, so it repeats an aspect one of them already has.
- Echoes can be shown, dimmed or hidden. They never count towards patterns or repeated contacts.

**Settings**
- Three tabs: Basic, Aspects and Advanced.
- One model everywhere (`counted.ts`): what the settings leave out is gone from the wheel, the lists and grid, info cards, patterns, summaries and exports, not just hidden.
- What counts: aspect types, orbs, hidden points, axes, which contacts (all, or only those touching personal points), strength (drop the weakest third, or keep the strongest quarter, ranked by weight), and synastry echoes.
- How it's drawn: mirrored aspects. This never changes what counts.
- Orbs: Standard keeps major aspects to about 4°, Tight to about 2.4°, Wide to 7–8°. Transits use 40% of these.
- Aspects are measured and drawn to the Ascendant, Midheaven and North Node. A planet on the Descendant, IC or South Node is drawn and named as an opposition, marked "conjunct IC", and its card explains the conjunction.
- Hiding the DC, IC or South Node only hides its glyph: the axis counts while its other end is shown.
- Presets are named sets of settings that can be saved, loaded, imported and exported. Four are built in: Balanced, Focused, Traditional and Everything.

**Summary and chatbot export** (`summary.ts`)
- A chart summary page with an aspect grid, element and modality balance, patterns and repeated contacts.
- Copy or download the chart as markdown, with a ready-made prompt for a chatbot reading.
- The export opens with the model the settings describe: the orb limits, the aspect types switched off, and everything else the settings leave out, so a chatbot reads an omission as a choice, not as missing from the chart.
- It lists one line per angle axis, notes points sensitive to the birth time, and flags intercepted signs.

## Where things live

| File | What it does |
|---|---|
| `src/App.tsx` | State and wiring: chart modes, the wheel, summary and export |
| `src/lib/counted.ts` | What counts: the one set of aspects, patterns and repeated contacts every view reads, and what the settings leave out |
| `src/components/Wheel.tsx` | The SVG wheel: layout, zoom and pan, aspect lines and bundling, selection highlighting |
| `src/components/Starscape.tsx` | The slow, faint starry background, and the shooting stars on a solar return (both still for people who ask for reduced motion) |
| `src/components/MoonIcon.tsx` | Tonight's Moon, on the Current sky button |
| `src/lib/sky.ts` | The background's colours from a chart's strongest elements, the Moon's phase, and solar returns |
| `src/components/Panels.tsx` | Drawers, the settings tabs and presets dock, modals, the info card, the summary page, the aspects overview |
| `src/components/Auth.tsx` | Sign-in: email and password with verification, and Google |
| `src/astro/ephemeris.ts` | Planet positions (astronomy-engine), nodes, Lilith, angles, house systems |
| `src/astro/aspects.ts` | Aspect definitions, colours and orbs; natal and cross-chart detection |
| `src/astro/patterns.ts` | Pattern detection and repeated contacts |
| `src/astro/composite.ts` | Midpoint and Davison composites |
| `src/astro/decans.ts` | Chaldean and triplicity decan rulers |
| `src/astro/interpret.ts` | Builds the info-card text from the meanings library |
| `src/data/meanings.ts` | The interpretation text for points, signs, houses, aspects and patterns. Edit this to change the voice. |
| `src/lib/summary.ts` | Summary data, the markdown export and the chatbot prompts |
| `src/lib/intensity.ts` | Weight scores |
| `src/lib/echo.ts` | Synastry echo detection |
| `src/lib/trail.ts` | Back and forward history for the info card |
| `src/lib/firebase.ts`, `cloud.ts` | Firebase setup; reading and writing charts, settings and presets |
| `src/lib/storage.ts` | Settings defaults and migration of older saved settings, plus file export helpers |
| `src/lib/geo.ts` | Place search and local time to UTC |
| `public/privacy.html` | Privacy policy, served at `/privacy` |
| `firestore.rules` | Security rules (deployed by `npm run deploy`) |

## Data

Everything lives under `users/{uid}` in Firestore (region `australia-southeast2`):

| Path | Contents |
|---|---|
| `charts/{id}` | Name, birth details and created date |
| `prefs/settings` | The current settings |
| `presets/{id}` | Named settings presets (everything except the two switches under the wheel) |

The rules allow access to the owner only, and only with a verified email address (Google accounts always count as verified). They also check each document's shape. Any change to what's stored needs a matching rules change.

## Checked against

Albert Einstein (14 Mar 1879, 11:30 LMT, Ulm): Sun 23°30′ Pisces, Moon 14°31′ Sagittarius, ASC 11°38′ Cancer and MC 12°50′ Pisces, all matching published charts. Run `npx tsx test-ephem.ts` to recheck.

## Deploy

One-time setup:

```
npm install -g firebase-tools
firebase login
```

Each release:

```
npm run deploy
```

`firebase.json` serves `dist/` with clean URLs. It caches the hashed files in `assets/` forever and never caches `index.html`, so a new deploy shows up immediately.

## Not done yet

- True node
- Koch and other house systems
- Charts with an unknown birth time

## Licence

MIT. See [LICENSE](LICENSE).
