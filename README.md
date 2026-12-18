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
| `npx tsx scripts/rarity-table.ts` | Rebuild `src/data/rarity.json` (see Rarity below) |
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
- Selecting a planet, sign, house or aspect highlights what belongs to it and dims the rest.

**Info card** (`interpret.ts`)
- Every planet, sign, house, aspect and pattern has a card, with links to related cards and back and forward buttons.
- Synastry aspect cards explain each point once, then what it means in each person's own chart.

**Aspect tools**
- Patterns: grand cross, T-square, kite, grand trine, mystic rectangle, yod and stellium, plus Thor's Hammer and the Boomerang as optional minor-aspect shapes. Only the largest shape is reported: a T-square that sits inside a grand cross isn't listed again, looking through the angle axes.
- In synastry, points that three or more of the other person's points reach ("repeated contacts").
- An overview of the aspects that count, grouped by aspect type and sorted by orb, weight or rarity, with a count of what your settings leave out.

**Intensity visualizer** (`intensity.ts`, `rarity.ts`)
- Brightens points and aspects by weight (aspect type, personal points and tight orbs), by rarity, or by both. It only changes the drawing, never what counts.
- Point weights come in tiers: the Sun, Moon and Ascendant; the personal planets and other angles; the social planets; the outer planets. The nodes and Lilith take the tier chosen in Settings (outer by default), and chatbot readings are told the same.

**Synastry echoes** (`echo.ts`)
- An echo is a cross-aspect that only exists because both people have a planet in nearly the same place, so it repeats an aspect one of them already has.
- Echoes can be shown, dimmed or hidden. They never count towards patterns or repeated contacts.

**Settings**
- Three tabs: Basic, Aspects and Advanced.
- One model everywhere (`counted.ts`): what the settings leave out is gone from the wheel, the lists and grid, info cards, patterns, summaries and exports, not just hidden.
- What counts: aspect types, orbs, hidden points, axes, which contacts (all, or only those touching personal points), strength (drop the weakest third, or keep the strongest quarter, ranked by weight), and synastry echoes.
- How it's drawn: the intensity visualizer and mirrored aspects. These never change what counts.
- Hiding the DC, IC or South Node only hides its glyph: the axis counts while its other end is shown.
- Presets are named sets of settings that can be saved, loaded, imported and exported.
- Privacy mode hides degrees and birth details for screenshots.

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
| `src/components/Panels.tsx` | Drawers, the settings tabs and presets dock, modals, the info card, the summary page, the aspects overview |
| `src/components/Auth.tsx` | Sign-in: email and password with verification, and Google |
| `src/astro/ephemeris.ts` | Planet positions (astronomy-engine), nodes, Lilith, angles, house systems |
| `src/astro/aspects.ts` | Aspect definitions, colours and orbs; natal and cross-chart detection |
| `src/astro/patterns.ts` | Pattern detection and repeated contacts |
| `src/astro/composite.ts` | Midpoint and Davison composites |
| `src/astro/decans.ts` | Chaldean and triplicity decan rulers |
| `src/astro/interpret.ts` | Builds the info-card text from the meanings library |
| `src/data/meanings.ts` | The interpretation text for points, signs, houses, aspects and patterns. Edit this to change the voice. |
| `src/data/rarity.json` | Birth-frequency tables behind "How common" and the Rarity view |
| `src/lib/summary.ts` | Summary data, the markdown export and the chatbot prompts |
| `src/lib/intensity.ts`, `rarity.ts` | Weight and rarity scores |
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
| `presets/{id}` | Named settings presets (never including privacy mode) |

The rules allow access to the owner only, and only with a verified email address (Google accounts always count as verified). They also check each document's shape. Any change to what's stored needs a matching rules change.

## Rarity

`scripts/rarity-table.ts` samples every 4 hours from 1925 to 2025 and counts how often each placement and each pair separation occurs. It writes the result to `src/data/rarity.json`, which loads in its own chunk on first use. Rerun it only if the bodies or the sampling change.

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
