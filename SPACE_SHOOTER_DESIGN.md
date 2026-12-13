# Dead Letter Orbit — Deep Space

An arcade space shooter for desktop and mobile browsers

The last postal skiff on the night route has eight relay stations to reach before dawn. Fly along the trailing edge of a convoy, fire up-screen through its derelict sorting drones, and catch the letters they still carry. Each falling envelope gives the pilot a choice. Intercept it high in the flight band to get back on target quickly, or hang back to see where the next volley lands. The first circuit lasts up to 4 minutes 48 seconds of game time. Station 8 confirms delivery and sends the skiff around again on a harder route.

## Playfield and controls

The playable area is a 360 × 640 logical-unit rectangle with its origin at the top left. The skiff starts centered at (180, 576). Its collision circle has an 8-unit radius. Wing tips and engine trails are decorative. Clamp its center to x = 8–352 and y = 520–632 after every movement step. This lets the collision circle touch either side and keeps it entirely within the bottom 20% (y = 512–640). A faint postal stripe at y = 512 marks the flight ceiling.

| | Desktop | Mobile portrait |
|---|---|---|
| Steer | Arrow keys or WASD. Opposing keys cancel on each axis. Normalize diagonals. | Touch anywhere on the field to anchor a drag at the ship’s current position. Each logical unit dragged moves the target one unit on that axis. The skiff follows at the desktop speed limit. Clutch by lifting and touching down again. |
| Fire | Tap or hold Space. A ready gun fires on the first held tick and every 10 ticks while held. Releasing preserves the cooldown. | Autofire throughout active play, including while the thumb is lifted. Use the same gun, cooldown and first-shot timing. |
| Pause | Escape or the HUD pause button. | Tap the HUD pause button. Capture only the steering finger and ignore extra fingers on the field. |

Both controls use a maximum speed of 240 units/s. Releasing or canceling the steering pointer stops movement and clears its target. A new touch starts from the current ship position, so resting a thumb to the side keeps the ship visible. Both modes shoot a single upward bolt at 480 units/s for one damage, six bolts per second or ten with Express Delivery.

Fit the complete field uniformly inside the viewport after reserving a compact HUD row and the device safe-area insets. Center the field in any spare space. Scale the canvas backing buffer for pixel density and map pointer deltas through the displayed field scale. The HUD shows score, combo and time left on the combo, lives, station number and wave clock. Stack it into two rows on narrow screens. Keep pause and menu controls at least 44 CSS pixels square.

While playing, size the game shell to the visible viewport, lock document overflow and overscroll, set the field’s `touch-action` to `none`, and consume the movement and Space keys while game input has focus. Restore normal scrolling and text input in menus and the initials form. Tab hiding, loss of window focus or orientation changes pause the simulation and clear held controls. Resume explicitly and re-anchor the next drag. Paused time advances neither the wave nor the weapon cooldown.

## Gameplay / Logic

Run the simulation at 60 fixed ticks per second. Normal station transitions take two seconds. Clear local hazards and projectiles, center the ship and ready the gun. Lose the final life or miss the Sorting Engine deadline to end a run.

### Flight schedule

All times are relative to station entry. The first regular scout slot opens at 0.6 seconds. Intervals use 60 Hz ticks. A slot may be skipped to protect an escape path. Speeds are enemy bolt units per second on circuit 1.

| Station | Wave | Scout / flanker interval | Speed | Patterns and warnings in seconds | Advance |
|---|---:|---:|---:|---|---|
| 1 · Outbox | 24 s | 92 / — | 145 | Hunters lock a shot, drifters weave and single scouts fire straight | Survive |
| 2 · Loose Freight | 28 s | 86 / — | 155 | Add divers and escorted carriers, rock slots every 280 ticks, debris field at 12 | Survive |
| 3 · Side Door | 30 s | 82 / 306 | 165 | Flankers cross at variable heights, gravity wells at 5 and 13 | Survive |
| 4 · Lost Property | 32 s | 78 / 266 | 175 | Interceptors, turning flankers, rock slots every 355 ticks, wells at 6 and 21, storms at 15 and 27 | Survive |
| 5 · Sorting Office | 60 s | 77 / 280 | 180 | Escort wave for 20 s, then the three-phase Sorting Engine | Break the seal by 60 s |
| 6 · Dead Sun | 26 s | 89 / — | 170 | Supernovas at 6 and 17 with compatible enemy traffic, storm at 11 | Survive |
| 7 · Crossed Wires | 34 s | 76 / 246 | 188 | Opposing flankers, rock slots every 324 ticks, storms at 5 and 21, debris at 16.75, nova pairs at 10/13.5 and 24/27.5 | Survive |
| 8 · Last Delivery | 40 s | 70 / 220 | 200 | Wells at 7 and 23, nova pairs at 9/12.5 and 25/28.5, rock slots every 300 ticks, debris field at 32, storm slots at 17 and 36 | Start the next circuit |

### Encounters and escape routes

- Hunters freeze their aim at the muzzle warning. Ordinary scouts warn for 36 ticks. Flankers get 48 or 85 ticks of entry warning, then 32 ticks of shot warning. Later pairs attack from opposite sides and fire three bolts seven ticks apart. Drifters reverse, escorted carriers drop letters, and divers accelerate along the marked diagonal.
- The 50 HP Sorting Engine fans shots at 164 units/s. At 35 HP it targets from independent arms at 178 units/s and moves its seal to a side tray. At 17 HP the armor breaks and it alternates fans and concentrated volleys at 192 units/s. A charging ring identifies the next target. Hits count only when the gold seal opens for 67 ticks. The opening repeats every 178, 166 or 150 ticks by phase.
- Rocks warn for 72 ticks. A side hit can deflect one, provided there is a safe route. Large rocks can split into two shards above the flight band. A debris field staggers two rocks and pauses new formations briefly.
- A well warns for two seconds, then falls at 210 units/s, pulls the skiff sideways, bends fire and absorbs shots entering its core. Storms mark one vertical column for 99 ticks before energizing it for 126 ticks. A nova gives 144 ticks of warning and lasts 36 ticks. Follow-up gaps change sides. The two primary pulses at station 8 use widths of 104 and 76 units. Follow-ups are 68 units wide.
- Cap traffic at six enemies, twelve hostile shots and two environmental hazards including warnings. The planner tests an initial 15-tick reaction, a full-speed horizontal move and a hold. Test each straight segment through scheduled turns with a margin for gravity and projectile bending. Ordinary attacks can require a fresh dodge. Keep the announced crossing clear for the lifetime of incoming fire. Reserve the finale’s paired encounters before revealing their gaps and discard conflicting low-priority traffic if needed.
- Delivery starts a four-second dispatch. Carry lives, score, unused seal and remaining power timers into the next circuit. Dark Matter raises enemy and bolt speeds by 20%, Event Horizon by 35% and Singularity by 45%. Reduce scout intervals by four ticks per tier and introduce elite formations. Singularity repeats at that cap. Boss exposure, movement limits for the pilot, hazard warning lengths and traffic caps stay fixed.

### Score, lives and restarts

Start with three lives. Simultaneous collisions take one life. Respawn at the center of the flight band with two seconds of protection and clear enemy bolts. The gun keeps its fire cadence. A final hit takes precedence over clearing the wave. Restarting discards the flight and requests a new seed.

| Award | Points |
|---|---:|
| Asteroid or fragment | 50 |
| Scout, hunter, drifter, diver, escort or carrier | 100 |
| Flanker | 200 |
| Armored interceptor | 300 |
| Caught envelope | 250 |
| Station clear | 500 |
| Boss destruction | 2,000 |

A kill within two seconds of the previous one extends the chain. The fourth, seventh and tenth kills raise its multiplier to 2×, 3× and 4×. Apply this to kills only. Losing a life or changing stations clears the chain. Every fourth scout-class kill and each carrier drop a letter, at most one per kill.

A special delivery falls away from the skiff’s current lane. Wax Seal absorbs one hit with a short grace period. Express Delivery fires every six ticks for six seconds. Registered Mail doubles every award for eight seconds, stacking with the chain. Spare Parts restores one missing life and can appear at most once per circuit. Active timers freeze between waves.

## Firebase Leaderboard

Firebase Hosting serves `game/` using `firebase.game.json` and the `space-shooter` target. Anyone can launch without signing in. Publish the Function and Firestore rules from this revision before the Hosting workflow runs. Deploying Cloud Functions requires a Firebase project on the **Blaze** plan. The Functions emulator can run locally before enabling billing. [Firebase Hosting](https://firebase.google.com/docs/hosting) · [Functions deployment requirements](https://firebase.google.com/docs/functions/get-started)

| Runs in | Responsibility |
|---|---|
| Browser | Map keyboard and touch to game inputs, run the local simulation, render the field and HUD, record inputs, and display the live top ten. Show the initials form only after the Function confirms provisional qualification. |
| Shared simulation | A versioned module runs in both environments. It owns tick order, quantized controls, seeded random draws, spawn decisions, collisions, cooldowns, scoring and terminal conditions. Resolve overlapping targets in spawn order. Rendering, screen dimensions, wall clocks and network latency have no effect on simulation output. |
| Cloud Function | Issue and bind the run to its seed and rules version, validate and replay the input log, decide qualification, validate initials and finalize the result with the Firestore Admin SDK. |
| Firestore | Keep run records private. Publish the current ordered snapshot at `leaderboards/top10-v2` with at most ten rows containing only initials and score. Allow unauthenticated document gets there and on the preserved Season 1 snapshot at `leaderboards/top10`. Deny collection lists, all other client reads, and all direct client writes, including to the public snapshot. The Function uses its runtime identity and IAM for server access. [Firestore Security Rules](https://firebase.google.com/docs/firestore/security/rules-conditions) |

### From launch to initials

1. **Start.** A public `start` call generates an unpredictable run ID, a random seed and a separate high-entropy bearer token. Store the token hash, seed, rules version, server start time, 30-minute expiry and open state in `runs/{runId}`. Return the ID, token, seed, and version over HTTPS. The browser holds the token for finish and submit calls. If the service is unavailable at launch, offer a clearly labeled local practice run.
2. **Record.** Each active tick consumes a signed integer x/y movement intent (−127 to 127 per axis, vector magnitude capped at 127) and a fire bit. Convert a drag target into the same bounded movement intent as the keyboard before simulation. Record the actual quantized values consumed, emitting a tick-indexed change only when a value changes. Pauses emit no ticks. Include the terminal tick so a long final stretch with unchanged input replays exactly.
3. **Verify each circuit.** At delivery, enqueue a `checkpoint` request containing the run ID, token, circuit number, circuit-relative tick count and input changes. Replay from the server seed or previous verified snapshot. Require ordered, unique controls and valid bounds. Cap each request at 512 KiB and 17,520 ticks including the four-second dispatch. Reject elapsed play exceeding wall time by more than one second. Atomically store the exact boundary state and digest and refresh the 30-minute expiry. An identical lost response can be retried. The browser continues flying while checkpoints are sent in sequence. At game over, flush pending checkpoints and send the final segment to `finish`. Require the exact terminal tick. A client cannot supply its own starting state or score.
4. **Qualify.** Freeze the first successful verification and its input digest on the run using a conditional transaction. An identical retry returns the saved outcome. A different log cannot replace it. Compare the verified score with the current board. An empty place qualifies. On a full board the score must strictly exceed tenth place. Return the verified score and a provisional invitation if it qualifies. The browser then asks for **one to three initials**, with Submit and Skip. Skipping leaves the board untouched.
5. **Submit once.** `submit` checks the token, trims surrounding spaces, accepts only one to three ASCII letters and uppercases them. In one Firestore transaction, read the private run and the public board before writing. If already finalized, return the recorded outcome, even if the entry has since fallen off the board. Otherwise require an unexpired, verified invitation and recheck qualification against those exact rows. If displaced, finalize the run as outside the top ten and tell the player that the cutoff moved.
6. **Rank and commit.** Insert a qualifying row in descending score order, **after all existing equal scores**, then trim to ten. Atomically write the new board and mark the private run accepted with its verified score, initials and a Firestore server timestamp. “Earlier” means the first successful acceptance transaction. Every accepted submission updates the same board document, so a concurrent transaction retries against the committed order. A repeated submission for one run can neither add another row nor change the initials. Show acceptance only after commit. A transient failure leaves the same request retryable. [Firestore transactions](https://firebase.google.com/docs/firestore/manage-data/transactions) · [Server timestamps](https://firebase.google.com/docs/firestore/manage-data/add-data#server_timestamp)

## Before deployment

| Exercise | Pass condition |
|---|---|
| Mobile portrait | On a small iPhone in Safari and an Android phone in Chrome, start without signing in. Drag from either side, lift, re-anchor, add a second finger and drag off the field. The ship tracks one thumb, stops on release, reaches both edges and stays entirely in the bottom fifth. Page scroll and pull-to-refresh stay inactive. HUD, warning brackets and pause remain visible with browser chrome expanded or collapsed. Rotate, resume, and open the initials keyboard without moving the ship. |
| Desktop and firing parity | Exercise both key sets, opposite directions, diagonal movement, Space taps, held Space and focus loss. Count emitted shots over 600 uninterrupted active ticks starting ready. Held Space and mobile autofire must each emit exactly 60 at ticks 0, 10, …, 590 at 30, 60 and 120 rendered frames/s with no timed power-up. Repeat with Express Delivery for 60 shots over 360 active ticks. Pausing or lifting the steering thumb must preserve cooldown. |
| Progression and fairness | Step through every row with fixed seeds. Check spawn slots, muzzle flashes, speeds, warning lead times, boss defeat and timeout, all three lives, and the final delivery. Sweep at least 1,000 seeds through stations 4, 7 and 8 with starts at each corner of the flight band. Trace the reserved path tick by tick with a full-size ship and fire disabled. Assert survival on that path, full warning durations, entity caps and deterministic rejection of impossible combinations. |
| Score and replay | Run the same seed and inputs in browser and Function. Compare per-station state, terminal tick and score. Cover a fourth kill exactly 120 ticks later, simultaneous final-life damage and a clear, a missed letter, a pause and a fresh restart, a second circuit, a retried checkpoint and an out-of-order segment. Reject an early finish, invalid tick, modified finalized replay and wrong token. |
| Firestore access | With Hosting, Functions and Firestore connected to the Local Emulator Suite, verify a signed-out browser can get the public board. Attempt a collection list, private run read, direct board update and forged run creation. Each must be denied. Verify the Function can finalize a legitimate run. [Firebase emulator setup](https://firebase.google.com/docs/emulator-suite/install_and_configure) |
| Concurrent submissions | Seed nine rows above 1,000 and a tenth at 900. Get invitations for two distinct 1,000-point runs, release both submissions together and resend each request. Only the first committed run takes tenth. Repeat with two vacancies to retain both ties in commit order. Race a 1,100 against a 1,000, retry after a lost response, and send different valid initials for the same run at once. Verify at most ten rows, the correct cutoff, one acceptance timestamp per accepted run and stable initials on retries. |
| Release rehearsal | From the staged game bundle, complete a run and submit initials on the emulated Hosting origin. Verify the browser and Function load matching rules versions and inspect the selected Hosting target, Firestore rules file and Blaze project before production deployment. |
