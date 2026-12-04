# Zetamac Multiplayer

A small, local-first multiplayer arithmetic game inspired by [Zetamac](https://arithmetic.zetamac.com/) and [Ranked Zetamac](https://github.com/kevinqsu/ranked-zetamac). Players in one round receive the same (randomized) ordered questions and progress independently.

## Run locally

Requires Node.js 20 or newer. No package installation/build step needed.

```sh
npm start
```

Open `http://localhost:3000` in two browser windows (or different devices on the same local network). Create a room in one, then join from the other using its code. Open a spectator view from the room link to see the leaderboard. To use a different port, set `PORT`, for example `PORT=4000 npm start`.

Run the local checks with:

```sh
npm test
```

## Current prototype

- Guest names; private rooms by code or public rooms listed for joining and spectating.
- Saved dark/light theme switch and an SVG favicon.
- 2–30 players per room, with 30/60/90/120 second rounds.
- Shared arithmetic question sequence, independent progress, server-checked answers and scores.
- Live leaderboard and spectator view using server-sent events.
- Five-second ready countdown with the play layout visible before answers open.
- Live progress graph with time on the horizontal axis and solved problems on the vertical axis; an enlarged recap appears after the round.
- Results show the winner, average score, total correct answers, and average pace. A player's pace is the time through their last correct answer divided by their correct answers; it is blank when they solved none.
- Automatic answer checking while typing; Enter remains optional. Accuracy is not tracked.
- Host settings between rounds for duration, room visibility, arithmetic topics and difficulty, and unit-circle trig functions and difficulty.
- Players can leave, and hosts can end a room at any time. Both actions ask for confirmation.
- A saved room can be reopened from the home screen's Rejoin prompt. A host keeps control for 20 seconds after disconnecting; if they remain away, control passes to another connected player.
- Rejoining or refreshing an overdue round returns results immediately, and the browser refreshes room state when its countdown reaches zero.
- Rooms live in one Node process. Explicitly leaving removes a player's place. A room with no connected players expires after 2 minutes; a lobby or results screen with no activity expires after 15 minutes even if tabs stay connected. Ended rooms are removed after a brief display period.

The prototype uses Node's built-in HTTP server, plain browser JavaScript, and no database. It has not been packaged or validated on Director yet. A server restart clears all rooms. A returning player must use the same browser storage to reclaim their place.

Arithmetic answers are whole numbers. Trig answers can use expressions such as `1/2`, `sqrt(2)/2`, `-sqrt(3)`, `pi`, and parentheses. Decimal equivalents also work. Use `*` for multiplication; implicit forms such as `2pi` are not accepted. Undefined trig values are not asked. Inverse trig functions are not included yet.

## Arithmetic difficulty

| Level | Addition and subtraction operands | Multiplication factors | Division |
|---|---|---|---|
| Easy | 2–20 | 2–12 × 2–12 | Reverse multiplication |
| Medium | 2–100 | 2–12 × 2–100 | Reverse multiplication |
| Hard | 2–300 | 2–20 × 2–200 | Reverse multiplication |

Subtraction puts the larger operand first, so answers are nonnegative. Division uses a product from the multiplication range and divides by one of its factors, so answers are whole numbers.
