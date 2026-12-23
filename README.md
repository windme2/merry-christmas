# Merry Christmas

### A gift-exchange draw for the stage, from picking a name to the lights racing up the tree and lighting the star.

Merry Christmas is a web app for running a gift-exchange draw at a Christmas party. The host picks who is drawing and presses a button. Golden lights circle the Christmas tree and climb to the star, then the screen announces who drew whose gift, with sound and fireworks. Everything runs in the browser: there is no backend and no `.env` to set up. The guest list, results, settings and uploaded sounds are stored on the machine that runs the event.

![Stage](docs/stage.jpg)

| The reveal | Results | Backstage |
| --- | --- | --- |
| ![Star lit and the result announced](docs/reveal.jpg) | ![Confirmed results](docs/results.jpg) | ![Guest list with drawn status](docs/backstage.jpg) |

## Features

**Stage**

- Pick the person drawing from a searchable list, then press **สุ่มรางวัล** (Draw). The lights run three laps to the top in 3.3 seconds and the star glows for another 0.3 seconds before the result appears. The Christmas song keeps playing through the reveal, without looping, until it ends or you press Confirm, instead of switching to a bell and cheer. The built-in song is `public/music/christmas.mp3` (about 2:23); replace the file, or upload your own in Settings, to use a different song.
- While the lights run, guests' names spin through a lit frame like a slot reel, slowing down and stopping on the result.
- Tick the box next to the button before each draw: **Draw** stays disabled until it is ticked, and the tick clears after every draw. With the box ticked you can also draw from the keyboard or a presentation remote by pressing PageDown, Right, Down, Enter or Space once the name list is closed.
- Press **ยืนยันผล** (Confirm) before moving on to the next person. The trophy button opens the confirmed results.
- A snowy village scene with light snowfall, characters beside the tree, sound effects and fireworks.

**Draw rules**

- Everyone brings one gift and draws one gift.
- Draws are chained into a single ring and the ring is never closed before the last person. Nobody gets their own gift, no two people swap, and people can draw in any order. For example, in a group of four, if 1 draws 4, then 4 can only draw 2 or 3.
- A draw needs at least 3 guests with unique IDs. The guest list locks when the first draw starts.

**Backstage (`/#admin`)**

- **Participants** to add guests one by one, drag in an Excel file, download a sample file, or load 20 sample guests to rehearse.
- **Results** to review confirmed draws and export them to Excel.
- **Settings** for the event title and subtitle, a sound for each moment (start, spin, reveal, confirm), volume (50% by default), your own uploaded sounds, and clearing the results to start a new round with the same guests.

## Tech stack

| Area | Technology |
| --- | --- |
| Framework | Next.js 16 (App Router, Turbopack) and React 19 |
| Language | TypeScript |
| Styling | Tailwind CSS v4 |
| Animation | Framer Motion, canvas for the lights and star, canvas-confetti for fireworks |
| Excel | SheetJS (`xlsx` 0.20.3, installed from the official SheetJS CDN) |
| Testing | Node test runner |
| Typography | Anuphan, Great Vibes, Instrument Serif |

The interface text is in Thai. The sample guests and the sample Excel file are in English.

## Getting started

This project requires Node.js 22.12 or later and pnpm. To install the pinned pnpm version, run `npm install --global pnpm@10.28.0`.

```bash
pnpm install
pnpm dev
```

Open the [stage](http://localhost:3000) or the [backstage](http://localhost:3000/#admin).

| Command | What it does |
| --- | --- |
| `pnpm dev` | Start the development server |
| `pnpm build` | Build for production |
| `pnpm start` | Serve the production build |
| `pnpm lint` | Lint with ESLint |
| `pnpm test` | Test the draw rules |

## Running an event

1. Open **Participants** and add at least 3 guests, one row per person, with unique IDs.
2. Go back to the stage, pick the person drawing and press **Draw**.
3. When the star lights up, announce the result and press **Confirm**.
4. Export the results from **Results** as `merry-christmas-gift-exchange-YYYYMMDD-HHmm.xlsx`.
5. To start a new round, export first, then choose **Settings → Clear results** and type `CLEAR` to confirm.

Use a single stage tab to control the draw.

## Notes

**Data lives in the browser.** The guest list, results and settings are saved in localStorage under `merry-christmas-exchange:v1`, and uploaded sounds in IndexedDB. Keep the same address, port and browser profile for the whole event. Data syncs only between tabs of the same origin and profile. Clearing browser data loses the results, so always export first. Data from earlier versions is read without deleting the original.

**Event title.** The first word sits left of the tree and the rest on the right, so `Happy New Year` shows as *Happy* | *New Year*. Latin titles use the Great Vibes script; titles with Thai or other scripts use Anuphan, since Great Vibes has no Thai letters.

**Imports.** Excel and CSV files are limited to 5 MB and 5,000 rows, and each cell is cut to 200 characters.

**SheetJS.** The npm registry stopped at `xlsx` 0.18.5, which has known vulnerabilities, so `package.json` points at the official tarball on `cdn.sheetjs.com`. `pnpm update` and Dependabot do not track it: to upgrade, change the version in the URL.

**Security headers.** `next.config.ts` sends `X-Content-Type-Options`, `X-Frame-Options`, `frame-ancestors 'none'`, `Referrer-Policy` and `Permissions-Policy` on every page.

**Refreshing mid-draw** keeps the person already drawn and the original announcement time. It does not draw again.

**Rehearse first.** Use a separate browser profile with the sample guests so rehearsal data never mixes with the real event.

**How the draw works.** `availableGivers()` in `lib/draw/exchange.ts` works out who each person can still draw by joining two different open chains until the final draw closes one full ring. That leaves a valid completion for every draw order, and the tests walk every order and outcome for groups of 3 to 5. Random numbers come from `crypto.getRandomValues`.

**Lights and star.** `DrawTree.tsx` draws on top of `public/merry-christmas-stage.webp` (1672 × 941). If you replace the picture, adjust the tree outline and the star position to match. `WinterCharacters.tsx` sets the edges and pivots of the snowman's arm and the reindeer's head against the same picture. Timing is configurable in `lib/draw/exchange.ts`.

## Where things are

- `app/`: the layout, the single page and all styles
- `components/draw/Stage.tsx`: the draw, the announcement and saving results
- `components/draw/Backstage.tsx`: guests, results and settings
- `components/draw/DrawTree.tsx`, `ChristmasScene.tsx`, `WinterCharacters.tsx`: the tree, the scene and the characters
- `lib/draw/exchange.ts`: draw rules and timing
- `lib/draw/store.ts`: storage and the sample guests
- `lib/draw/excel.ts`: Excel import and export
- `lib/draw/audio.ts`, `soundFiles.ts`: sound and uploaded sound files
- `tests/exchange.test.mjs`: tests for the draw rules
- `docs/`: README screenshots

## License

© 2026 Merry Christmas by windyoncloud. All rights reserved.
