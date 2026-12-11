# Signal Jewelry

A one-tap mobile game. A spark rides brass rings on an enamel brooch. Tap when the next ring meets it and the spark jumps across. Every ring you ride fills with enamel, and a tap right on the beat sets a gold bead.

The game has thirty customer orders in three chapters: the Bazaar, the Haveli and the Shahi Court. **First Setting** (`first-setting.html`) is the original one-level sketch.

## Run it

```
npm install
npm run dev      # local server, open it on your phone on the same wifi
npm test         # timing rules (windows, frame rate independence, retry)
npm run build    # static site in dist/, stand-in ads
```

## Builds for the soft launch

```
npm run build:crazygames   # dist-crazygames/ and signal-jewelry-crazygames.zip, with the CrazyGames SDK
npm run android:sync       # dist-android/ copied into the Android app (needs Node 24 for the Capacitor CLI)
npm run android:apk        # test APK (needs JDK 21 and the Android SDK, platform 37)
npm run android:aab        # release bundle for Play, signed when SJ_KEYSTORE is set
```

The Android app is `com.truckbuddiesllc.signaljewelry`, published by Truck Buddies LLC. Put real AdMob unit ids in `.env.android` (see `.env.android.example`) and the real AdMob app id in `android/app/src/main/res/values/strings.xml`; until then every build shows Google's test ads. `docs/launch/` has the store listing, the privacy policy, app-ads.txt and the steps left for the owner.

## How it is built

- PixiJS 8, TypeScript, Vite. No image files: the brooch is drawn by shaders in `src/render/` (brass, enamel, stone and wirework from height fields, one light from the upper left).
- `src/level.ts` lays out the level and works out the timing. `src/sim.ts` holds the rules. Positions are worked out from the clock, and taps use the event time, so results are the same at any frame rate.
- The heavy board shader runs only at load and on resize. It bakes three textures: the bare board, the finished board and a map of which rail, bead or stone each pixel belongs to. Every frame a small shader (`src/render/compositeShader.ts`) picks between bare and finished per pixel, so a handoff costs almost nothing.
