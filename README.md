# Chess.com Mods

A collection of browser mods and visual experiments for Chess.com.

## Seven Pawns — The Finale Intro

A full-screen, Undertale-inspired finale sequence using seven original glowing chess-pawn silhouettes:

1. The Chess.com page is covered by darkness.
2. A red pawn appears in the center and pulses.
3. Orange, yellow, green, cyan, blue, and purple pawns arrive one by one.
4. The seven pawns gather into a finale formation.
5. A flash clears the overlay and reveals the Chess.com page.

### Install (Chromium-based browsers)

1. Download or clone this repository.
2. Open the browser's extensions page.
3. Enable Developer mode.
4. Choose **Load unpacked** and select this repository folder.

The extension runs on Chess.com pages. The intro is self-contained and uses inline SVG/CSS; it does not fetch external images or scripts.

Press **Escape** or click the overlay to skip the sequence.


## Deltarune — Dark World theme

The optional visual theme is enabled in the extension manifest:

- **King:** King-inspired crown and armor.
- **Queen:** Queen-inspired royal design.
- **Pawns:** Rudinn-inspired red diamond character.
- **Knights:** Roaring Knight-inspired dark horned armor.
- **Bishops:** Mr. Society-inspired masked figure.
- **Rooks:** Original Chess.com rook artwork is intentionally unchanged.
- **Background:** Dark purple Dark World atmosphere with subtle star details and a soft board glow.

The custom pieces are embedded as local SVG data in `mods/deltarune-dark-world/theme.css`; there are no external image hosts or extra network requests.
