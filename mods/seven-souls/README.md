# Seven Pawns — The Finale Intro

## Current implementation

- Full-viewport black overlay above the Chess.com interface.
- Seven distinct pawn silhouettes drawn with inline SVG.
- Red appears first; the remaining six colors arrive sequentially.
- Pawns converge into a seven-point finale arrangement.
- A bright flash and fade reveal the underlying Chess.com page.
- Escape or a click skips the sequence.
- Reduced-motion preferences are respected.

No remote assets, fonts, libraries, or network requests are used.

## Tuning

Timing, positions, glow strength, and colors are controlled by `cutscene.css`. The sequence and spawn order are controlled by `cutscene.js`.
