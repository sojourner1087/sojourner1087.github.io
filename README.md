# Dead Letter Orbit

Fly a night-mail skiff through eight relay stations. The game saves a personal record on the device and shares the best ten verified runs through Firebase. [Game design](SPACE_SHOOTER_DESIGN.md)

## Run locally

From the repository root, serve the game directory and open [the local game](http://localhost:8000).

```sh
python3 -m http.server 8000 --directory game
```

Use arrows or WASD to steer and hold Space to fire. On a phone, tap **Launch run** and drag anywhere in the field with one thumb. The mobile gun fires automatically. The pause button, Escape or switching away pauses the wave.

Run the simulation and replay checks with Node 22 or newer.

```sh
cp game/simulation.mjs functions/simulation.mjs
node --test tests/*.test.mjs
```

The static server supports practice play. Use the Firebase Hosting, Functions and Firestore emulators together to exercise ranked play. Install the Functions dependencies with `npm ci --prefix functions` and copy the simulator using the command above before starting the emulators.

## Publish with Firebase Hosting

Push to `space-shooter` to run the simulation tests and deploy to Firebase Hosting. The workflow uses the `FIREBASE_SERVICE_ACCOUNT_SPACE_SHOOTER_6F41C` GitHub Actions secret. For a manual deploy to the configured site, run the following command from the repository root.

```sh
firebase deploy --config firebase.game.json --only hosting:space-shooter --project space-shooter-6f41c
```

Run `firebase login` first if the CLI asks you to sign in. The CLI prints the live URL after deployment. The Hosting target mapping is stored in `.firebaserc`. [Firebase Hosting targets](https://firebase.google.com/docs/cli/targets)

For leaderboard backend changes, deploy from the same revision before pushing the Hosting update.

```sh
npm ci --prefix functions
firebase deploy --config firebase.game.json --only functions,firestore --project space-shooter-6f41c
```

Bump `RULESET_VERSION` in `game/simulation.mjs` when a gameplay change affects replay results. That version pairs the browser and server. Firebase copies the simulator into the Functions package at deploy time. Firestore and the leaderboard function run in Oregon (`us-west1`).
