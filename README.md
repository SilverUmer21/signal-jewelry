# Signal Jewelry

A one-tap mobile game. A spark rides brass rings on an enamel brooch. Tap when the next ring meets it and the spark jumps across. Every ring you ride fills with enamel, and a tap right on the beat sets a gold bead.

This build has one polished level, **First Setting**: six handoffs, about 25 seconds for a clean run.

## Run it

```
npm install
npm run dev      # local server, open it on your phone on the same wifi
npm test         # timing rules (windows, frame rate independence, retry)
npm run build    # static site in dist/
```

## How it is built

- PixiJS 8, TypeScript, Vite. No image files: the brooch is drawn by shaders in `src/render/` (brass, enamel, stone and wirework from height fields, one light from the upper left).
- `src/level.ts` lays out the level and works out the timing. `src/sim.ts` holds the rules. Positions are worked out from the clock, and taps use the event time, so results are the same at any frame rate.
- The heavy board shader runs only at load and on resize. It bakes three textures: the bare board, the finished board and a map of which rail, bead or stone each pixel belongs to. Every frame a small shader (`src/render/compositeShader.ts`) picks between bare and finished per pixel, so a handoff costs almost nothing.
