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
- 2–30 players per room, with 30/60/90/120 second and 3/5/10 minute rounds.
- Shared arithmetic question sequence, independent progress, server-checked answers and scores.
- Live leaderboard and spectator view using server-sent events.
- Five-second ready countdown with the play layout visible before answers open.
- Live progress graph with time on the horizontal axis and solved problems on the vertical axis; an enlarged recap appears after the round.
- Results show the winner, average score, total correct answers, and average pace. A player's pace is the time through their last correct answer divided by their correct answers; it is blank when they solved none.
- After each round, players get a link to review their own answered and unanswered questions, including their MCQ choice, the correct answer, and time spent on each answered question. Answers are revealed only in results and are not sent to spectators.
- Free-response answers are checked while typing; Enter remains optional. Trig can instead use four-choice MCQ with number-key shortcuts. One wrong MCQ choice skips the question without a point; a brief overlay shows whether the choice was correct.
- Host settings between rounds for duration, room visibility, arithmetic topics, unit-circle trig functions, and an Integration Bee of short definite integrals. Each topic has its own difficulty.
- Players can leave, and hosts can end a room at any time. Both actions ask for confirmation.
- A saved room can be reopened from the home screen's Rejoin prompt. A host keeps control for 20 seconds after disconnecting; if they remain away, control passes to another connected player.
- Rejoining or refreshing an overdue round returns results immediately, and the browser refreshes room state when its countdown reaches zero.
- Rooms live in one Node process. Explicitly leaving removes a player's place. A room with no connected players expires after 2 minutes; a lobby or results screen with no activity expires after 15 minutes even if tabs stay connected. Ended rooms are removed after a brief display period.

The maximum round length is 10 minutes. An untimed round is not offered because questions, answer history, and graph points are held in memory until the round ends. Reviews remain available only while the room exists and are replaced when the next round starts.

The prototype uses Node's built-in HTTP server, plain browser JavaScript, and no database. It has not been packaged or validated on Director yet. A server restart clears all rooms. A returning player must use the same browser storage to reclaim their place.

Arithmetic answers are whole numbers. Trig can use radians or degrees. For free response, answers can use expressions such as `1/2`, `sqrt(2)/2`, `√3/2`, `pi/6`, `2pi/3`, and parentheses; decimal equivalents also work. Degree answers can be typed as `30` or `30°`. Undefined trig values are skipped. Inverse trig includes asin, acos, and atan with principal-value answers. The host chooses MCQ or free response for all trig questions in a round; new rooms default to MCQ. MCQ uses keys 1–4 or clicks; a wrong choice advances with no point.

Integration Bee offers constant, linear, and quadratic polynomials, plus substitution, integration by parts, trig integrals, partial fractions, numerical rules, and an inverse-trig antiderivative. The numerical topic explicitly asks for the two-interval trapezoidal or Simpson rule. Polynomial difficulty controls bounds and coefficient sizes; the advanced types use small fixed families. Every integral is definite and has an exact integer answer from 0 through 100, entered as a whole number. All questions use browser-native MathML without a network dependency. Each topic group has a Select all checkbox in the host settings.

## Arithmetic difficulty

| Level | Addition and subtraction operands | Multiplication factors | Division |
|---|---|---|---|
| Easy | 2–20 | 2–12 × 2–12 | Reverse multiplication |
| Medium | 2–100 | 2–12 × 2–100 | Reverse multiplication |
| Hard | 2–300 | 2–20 × 2–200 | Reverse multiplication |

Subtraction puts the larger operand first, so answers are nonnegative. Division uses a product from the multiplication range and divides by one of its factors, so answers are whole numbers.
