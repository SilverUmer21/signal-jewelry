# Signal Jewelry on CrazyGames

Draft for the CrazyGames developer portal. Nothing here is submitted.

## The upload

Run `npm run build:crazygames`. It writes `signal-jewelry-crazygames.zip` (about 480 KB, around 40 files) from `dist-crazygames/`. Their limits are 50 MB to first load, 250 MB total and 1,500 files, so it is far inside them.

What the build already does for their rules:

- Loads the CrazyGames SDK v3 and uses only its ads: a midgame ad between orders, a rewarded ad for Stoke the fire.
- Gives the stoke only when an ad finishes; carries on normally after any ad error; mutes game sound only while an ad plays.
- Reports gameplay start and stop, loading done, and a happy moment on a first three-star order.
- On a Basic Launch, where ads are off, the stoke is free so the game plays the same. Players with an ad blocker are never blocked; they get Start again instead of an ad button.
- New players land straight in the first order (Full Implementation asks for this). Returning players see Home.
- Has a sound switch in Settings and Pause, no fullscreen button, no store links, no purchases and no outside requests other than the SDK.

## Form fields

| Field | Value |
| --- | --- |
| Title | Signal Jewelry |
| Genre | Puzzle |
| Tags | one button, timing, puzzle, casual, relaxing, mobile |
| Controls | Tap, click or press Space to pass the spark at a meeting. Esc pauses |
| Orientation | Portrait first; check how it sits in their 16:9 desktop frame before sending (see below) |
| Mobile | Yes |
| Language | English |

Description:

```
A one-tap puzzle about timing and enamel. A coral spark rides brass rings around a brooch, and every lap lays another coat of enamel on the petal it is riding: one coat is pale, two is rich, three is deep, and a fourth burns it. Tap when two rings meet to pass the spark on.

Fill thirty customer orders across the Bazaar, the Haveli and the Shahi Court. Match each order, catch gold beads with taps right on the beat, and keep the kiln hot. Every brooch you finish goes into your cabinet.
```

## Covers (their sizes, only the title as text, no logos or borders)

| Cover | Size | File in store-art/crazygames |
| --- | --- | --- |
| Landscape | 1920 x 1080 (16:9) | `cover-1920x1080.png` |
| Portrait | 800 x 1200 (2:3) | `cover-800x1200.png` |
| Square | 800 x 800 (1:1) | `cover-800x800.png` |
| Preview video (optional) | 15 to 20 s, no sound, 1080p landscape and 1080p portrait, static cover as the first frame | not made |

The three covers are made: the finished brooch from the home screen and the title, nothing else. The preview video is optional and not made.

## Not checked here

- How the portrait layout looks inside their 16:9 desktop frame (their mobile frame is 800 x 450). The game sizes itself to the window, but I could not open it in a browser in this workspace. Use their SDK's local test mode: serve `dist-crazygames/` and open it with `?useLocalSdk=true`, which shows test ads.
- The midgame ad every two orders: CrazyGames itself refuses midgame ads more often than once every 3 minutes, so on their site players will see fewer.
