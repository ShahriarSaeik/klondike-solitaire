# Klondike Solitaire – design direction

Subject: the classic patience game, named after the Klondike gold rush in the Yukon. Audience: casual players on
phones and desktops, often in an iframe on webgame.fun. Primary job: cards that read at a glance on a 360 px
phone, and a table that feels calm for a long session.

## Idea: "Yukon night table"
A spruce-green table under a night sky, warm brass for the things that matter (wins, stars, the foundation
you are filling), and a cool aurora mint for what the player is doing right now (selection, hint, focus).
The one bold thing is the lettering: a hand-built monoline rounded alphabet (round caps, one stroke weight)
used for both the wordmark and the card indices, so the logo and the cards speak the same language. Everything
else stays quiet.

## Palette
| name        | hex       | role |
|-------------|-----------|------|
| spruce      | `#123232` | page / table edge |
| felt        | `#1b4542` | table centre glow |
| card        | `#fbfaf6` | card face (crisp, near-white, not cream) |
| ink         | `#1a2427` | black suits, text on cards |
| berry       | `#c4203a` | red suits |
| brass       | `#e9b949` | wins, stars, new-best, foundation fill |
| aurora      | `#7fe0c0` | selection, hint, keyboard focus |
| 4-colour    | spades ink, hearts berry, diamonds `#1f5fcf`, clubs `#16803c` |

Card back: our own pattern, deep night blue `#21405e` with a brass hairline frame and a small aurora
"north star" in the middle. No borrowed backs.

## Type
- UI: system rounded stack (`ui-rounded, "SF Pro Rounded", "Nunito", "Segoe UI Variable Display", system-ui`), tabular numbers for moves/time. No web fonts: works offline.
- Card indices and wordmark: our own monoline SVG glyphs (A 2–10 J Q K; the wordmark letters). Same on every device.
- Scale: 12 / 14 / 16 / 20 / 26 px. Sentence case everywhere, no all-caps labels.

## Layout
Phone portrait (360×640 and up): everything stacked, the tableau gets the rest of the height.
```
 (?)(▤)  Klondike Solitaire  (♪)(⚙)(⛶)
 [Deal 4821 · winnable] [Moves 12] [3:04]
 [stk][wst~~]   [♠][♥][♦][♣]
 [t1][t2][t3][t4][t5][t6][t7]
  ...fanned columns, spacing shrinks to fit...
 [Undo⁽⁵⁾] [Hint] [Restart] [New]
            footer link
```
Wide (landscape phone, desktop): stock/waste and foundations move to side columns so the tableau gets the height.
```
 (?)(▤) Klondike Solitaire  [Deal][Moves][Time]  (♪)(⚙)(⛶)
 [stk]  [t1][t2][t3][t4][t5][t6][t7]  [♠]
 [wst]   ...                          [♥]
                                      [♦]
                                      [♣]
          [Undo] [Hint] [Restart] [New]
```
Left-handed mirrors the top row (portrait) or the side columns (wide).
Alignment: header and controls centred on the board width; text inside cards is left-aligned to the corner.

## Principles
- Legibility first: the top strip of each card holds a big rank (left) and suit (right); the strip is exactly what a fanned column shows.
- Motion answers the player: cards slide to where they go, flip once, a short shake for an illegal move. The only unprompted motion is the win.
- Win celebration (ours): the four foundation kings lift, and an aurora ribbon sweeps once across the table while brass sparks rise from the foundations. Reduced motion: a still glow and the card.
- Colour is never the only signal: suit shapes differ, 4-colour option, selection also gets an outline.

## Review against the brief
First draft was "green felt + gold serif title + white cards" — that is the default solitaire look, and close to
existing products. Changed: felt is a cooler spruce-to-night gradient, serif dropped for our own monoline lettering,
gold limited to wins only, mint used for interaction, a new card back, and a new win moment (aurora sweep, not
bouncing cards).
