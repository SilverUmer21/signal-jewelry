# Signal Jewelry: game design

Signal Jewelry is a one-tap enamel game. A coral spark rides brass rings round a brooch. Every lap it lays one more coat of enamel on the ring it is on. The player taps when two rings meet to pass the spark on. The number of laps decides the shade: one coat is pale, two is rich, three is deep, and a fourth lap burns the petal. The last ring holds the stone; passing the spark into it sets the stone and finishes the order.

This file describes the whole game as built on the `kiln-laps` branch: the screens, how the player moves between them, the thirty orders, the tutorial, stars, the ads and what the game saves.

## The core loop

1. The player opens an order. A customer line and a row of chips say what they want.
2. They tap to start. The spark rides the first petal.
3. At each meeting they either tap (pass the spark on, the petal keeps its coats) or wait (one more lap, one more coat).
4. A tap right on the meeting drops a gold bead into the cup between the rings.
5. From order 5 the kiln cools every second. Taps warm it, gold taps warm it three times as much, and a missed tap costs heat. If it runs out, the enamel stops.
6. Passing into the stone ring sets the stone. The result card shows the stars.

## Stars

Each order gives up to three stars:

- **One** for setting the stone.
- **One** for matching the order (every petal at its shade, plus any rule the order adds).
- **One** for enough gold beads (the number is on the result card).

A run that went cold and was carried on with the stoke ad still earns every star.

## Chapters and the road

Thirty orders in three chapters of ten. Each chapter adds one idea.

| Chapter | Place | Orders | New idea |
| --- | --- | --- | --- |
| The Bazaar | Anarkali, by lamplight | 1 to 10 | Laps, coats, burning, the kiln, gold beads, small rings, choosing petals |
| The Haveli | An old house with carved windows | 11 to 20 | Gold leaf: some petals must be left with a gold tap |
| The Shahi Court | The hall of audience | 21 to 30 | Matched pairs and coat totals |

**Gold leaf.** A bead cup ringed with gold leaves, and a chip with a gold ring, marks a gold leaf petal. The spark must leave it with a gold tap, or the order is missed.

**Matched pairs.** Two petals with the same gold mark (diamond, ring or triangle) must end with the same coats. Any shade, as long as they match.

**Coat totals.** The coats on the whole brooch must add up to the number asked. A counter in the footer keeps the score.

**Unlocking.** Orders open one after another. A chapter opens when the one before it is finished and has at least 15 of its 30 stars. The road shows the gate and how many stars are still needed.

Every order was checked by a solver: all thirty are winnable with three stars, and each one needs the idea it teaches.

## Screens

**Home.** The title, the next order's brooch shown finished with a slow light sweep, the chapter name, and one large button: Begin (first visit) or Continue, with the order number and name under it. Below it: The road, Cabinet, Settings. Total stars show in the top corner once there are any.

**The road (level map).** A scrolling page with a beaded gold wire winding through thirty round brass nodes. Each chapter starts under an arch with its name, place and star count. A finished node shows its enamel colour and stars; the next order has a pulsing coral ring; locked nodes are dark. A locked chapter shows a gate card that says what opens it. The page opens scrolled to the next order. Tapping an open node starts that order.

**The cabinet.** A velvet case with three glass shelves, one per chapter, five brooches to a row. When an order is first finished, or its stars improve, a small picture of the player's own brooch is kept here. Tapping one opens a sheet with the bigger picture, the customer's line, the stars and Make it again.

**The bench (playing).** The order card at the top (order name, customer line, chips, a short rule line). The brooch in the middle. Under it, one line of hint. The footer has the start prompt, the coat counter (total orders), the kiln heat bar (from order 5) and one cup per meeting that fills with a gold bead. A pause button sits in the corner.

**Result card.** Stars, a title, three rows (stone set, order matched or why not, gold beads), and a note: Added to your cabinet, Your cabinet piece is updated, a chapter opening, or how many stars the next chapter needs. Buttons: Again, Next order (or The road when the next chapter is still closed), and a link to the road.

**Kiln went cold card.** Stoke the fire (watch an ad, once per try) or Start again.

**Pause.** Carry on, Start this order again, The road, Home, and a sound switch. The game clock stops while paused, and the game pauses itself if the app goes to the background.

**Settings.** Sound, Vibration, Show the lessons again, Reset progress (asks for a second tap), and a note that ads are stand-ins.

## Tutorial

The tutorial is spread over the first orders so the player is never reading for long.

- **Order 1, First Coat.** The clock stops at each meeting. A coral ring marks where the rings meet and a note under the brooch says "Tap now". A tap there always counts as right on the meeting, so the first order ends with three stars.
- **Order 2, One More Lap.** Same, but at the first meeting of the middle petal the note says "Let this one pass". The player taps to carry on, the spark rides another lap, and the next stop says "Tap now".
- **Lesson cards.** A short card with a small picture shows once, before the order that brings a new idea: three coats at most (order 4), the kiln cools (5), gold beads (6), little wheels (7), your choice (8), gold leaf (11, opens chapter two), matched pairs (21, opens chapter three) and by the coat (23).
- **Hints.** Each order has one teaching line, shown under the brooch before the start.

Settings can show the lessons again. The coached runs show only until the player finishes those two orders.

## Ads and the one purchase

There are no lives. Ads appear in two places:

- **Stoke the fire.** When the kiln goes cold, a rewarded ad carries the run on with some heat back. Once per try. The reward is given only when the ad finishes. If no ad is ready, or the player closes it early, the card says so and the kiln stays cold; Start again is always there.
- **Between orders.** From chapter two, a short ad plays after every second finished order, when the player leaves the result card. It is skipped if the player already watched a stoke ad in that run. Chapter one has none. If no ad is ready, the game goes straight on and never waits for one.

**Remove ads** ($2.99, Android only, one-time product `remove_ads`) turns off the between-orders ads. The stoke ad stays, because the player chooses to watch it. Settings has Remove ads and Restore purchase; the app also checks Google Play for the purchase at every launch.

Where the ads come from depends on the build:

| Build | Ads | Purchase |
| --- | --- | --- |
| Web (`npm run build`) | The stand-in card with a countdown | None |
| Android (`npm run build:android`) | AdMob, after Google's consent form where the law asks for one. Without real unit ids it uses Google's test ads | Remove ads through Google Play Billing |
| CrazyGames (`npm run build:crazygames`) | The CrazyGames SDK. Gameplay start and stop, loading and happy moments are reported to it. On a Basic Launch, where the portal has ads off, the stoke is free. Players with an ad blocker get no stoke button and can start the order again | None (the portal does not allow its own purchases) |

Ad content is capped at Parental Guidance, since the game is for players 13 and over.

## What the game saves

One key in the browser's local storage holds the stars per order, the cabinet pictures, which lessons were shown, the count of finished orders for the ad rhythm, the sound and vibration settings, and whether Remove ads was bought. Stars from the earlier ten-order sketch carry over.

## Look

A jeweller's bench at night: ink navy background, brushed brass type in Cormorant Garamond, one coral spark. The brooch is drawn by shaders once when an order loads; only the enamel, beads and pieces move each frame. The road is a beaded gold wire on dark velvet; the cabinet is wine-red velvet behind glass shelves.

## Files

- `src/kiln/levels.ts`: the thirty orders.
- `src/kiln/rules.ts`: the rules, the run and the scoring.
- `src/kiln/progress.ts`: chapters, gates, saving.
- `src/kiln/screens.ts`: the road, the cabinet, lesson cards, chips and the stand-in ad.
- `src/kiln/main.ts`: rendering, the bench and moving between screens.
- `tests/kiln.test.ts`: checks that every order is winnable and teaches what it says.
