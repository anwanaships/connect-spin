# Connect Spin

Connect Four, but the board rotates 90° clockwise every 25–60 seconds.
Pieces re-settle to the new bottom under gravity, which can create or
destroy four-in-a-rows on the spot.

Two-player hot-seat, single page, no build step.

## Files

```
connect-spin/
├── index.html      ← layout + status bar + rules
├── styles.css      ← board, pieces, animations
├── game.js         ← state, rotation logic, win detection
└── README.md
```

## How rotation + gravity interact

1. A timer fires somewhere in 25–60 s (uniform random).
2. The board element animates a 90° clockwise rotation (CSS transform,
   ~1.1 s).
3. Halfway through the animation, the logical grid is rotated in place
   and gravity is reapplied: pieces in each column fall to the bottom.
4. Win detection re-runs after the rotation settles. If both colors end
   up with four-in-a-row simultaneously, the game ends in a draw.

The grid is 6 × 7, not square, so rotation centers a 7×7 padded square
around the board, rotates, and clips back — pieces near the edges may
get "carried" by gravity in non-obvious ways. That's the chaos.

## Local preview

```
python3 -m http.server 8080
```

…then open http://localhost:8080.

Or double-click `index.html` (works from `file://` too).

## Deploy

GitHub Pages — Settings → Pages → Source: `main` branch, `/` root.
