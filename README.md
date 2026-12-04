# Klondike Solitaire

**▶ Play it on [WebGame.fun](https://webgame.fun/game/klondike-solitaire)**, a site with free browser games (no download or sign-up). It also runs on this repository's GitHub Pages site: https://shahriarsaeik.github.io/klondike-solitaire/

The classic patience card game, written from scratch by WebGame.fun. One self-contained file (`index.html`,
about 108 KB): cards, suits, lettering and icons are drawn in code (SVG/CSS/canvas), sounds are made with
Web Audio, no images, no web fonts, no network requests. Design direction: see `DESIGN.md`.

## Rules
Move all 52 cards to the four foundations, one suit each, from ace to king. On the seven columns, build down
in alternating colours (a red 9 on a black 10); a face-up run moves as one piece; only a king (or a run
starting with one) goes into an empty column. Tap the stock to draw 1 card (or 3, in Settings); the top waste
card is playable; turn the waste back over as often as you like. No Vegas scoring.

## Controls
- Tap/click a card: sends it to the best place (foundation first, then a column). A double tap is fine too: the second tap is ignored.
- Drag a card or run and drop it (mouse and touch, pointer events).
- Hint follows one solver plan step by step and never suggests stepping back into the previous position; if nothing helps it says there are no useful moves left.
- Keys: arrows move, Enter/Space pick up and put down, A best place, D draw, U or Z undo, H hint, N new game, Esc cancel.
- Buttons: Undo (unlimited while you play; the last 2000 moves survive a reload; badge shows how many), Hint, Restart (press twice), New (random deal, daily deal, or a deal number). "Finish for me" appears once every tableau card is face up.

## Deals
Each deal is a number fed to a seeded shuffle (mulberry32), so a number always gives the same cards.
New games are checked by a depth-first solver (safe-move forcing, move ordering, pruning, visited set,
40,000-node limit) in a Web Worker; deals it cannot finish are skipped. After 25 misses (40 for the daily
deal) the game falls back to an unchecked deal and does not show "Winnable". The daily deal starts from a
hash of the local date and draw mode, so it is the same for everyone on the same calendar date where they are. The node limit (not a
time limit) makes the answer identical on every device.

## Settings and saves
Draw 1/3, sound, four-colour suits, left-handed layout, auto-move to foundations (off by default). Stats per
draw mode (played, won, win rate, best time, fewest moves, current and best streak), validated on load.
The current game (with undo history) is saved in localStorage and continues after a reload.

## Development
- `src/engine.js` (rules, undo, save codec, solver; no DOM), `src/ui.js`, `src/shell.html` -> `node build.js` -> `index.html`.
- `node tests/engine.test.js` – rules, draw cycling, undo, save round trip, win detection, solver stats; reads the engine from `index.html`.
- `node tests/hint-follow.test.js` – follows every hint on 100 winnable deals per draw mode (must win all), and checks the solver never calls a position on a winning line lost.
- `node tests/browser-regress.js [dir]` – browser regressions for the 2026-11-28 review (layout, win card, dialogs, stats, timer, tap areas); screenshots go to `review-2026-11-28/after/`.
- `node tests/browser-check.js [dir]` – uses the installed Google Chrome headless: six screen sizes, console errors, network requests, help scrolling, a full solver play-through via the page's own move function, undo, reload restore, a synthetic drag.
- Platform adapter (`const PLATFORM = 'web'`) as in our other games; `VERSION` in `src/ui.js`.

## Versions
- 1.0.2 (2026-12-04): How to play is wider and shorter on larger screens (2 or 3 columns, no scrolling on a laptop); on phones and short screens it is 3 pages (Rules, Controls, Deals) with Skip, Back and Next.
- 1.0.1 (2026-11-28): fixes from the review in `review-2026-11-28/` (hint loops, draw-3 solver, stats after restart, dialogs, landscape layout, win animation, tap areas). 
- 1.0.0 (2026-11-27): first version.

## Credits and licence
Made by WebGame.fun. MIT licence, see `LICENSE`.
