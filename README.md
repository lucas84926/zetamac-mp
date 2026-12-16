# Zetamac Multiplayer

A small, local-first multiplayer math game inspired by [Zetamac](https://arithmetic.zetamac.com/) and [Ranked Zetamac](https://github.com/kevinqsu/ranked-zetamac). Players in one round receive the same (randomized) ordered questions and progress independently.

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
- Saved Forest, Emerald, Abyss, Violet, Ocean, and Sunset themes and an SVG favicon. The home page links to a Google Form for feedback.
- Multiplayer rooms support 2–30 players, with 30/60/90/120 second and 3/5/10 minute rounds. Solo practice has one player.
- Shared arithmetic question sequence, independent progress, server-checked answers and scores.
- Live leaderboard and spectator view using server-sent events. A host-only room lets the creator manage and project the game without taking a player slot or answering questions.
- Everyone in a room can see the host's selected topic groups and expand them to see exact types, difficulty, and trig format. A time bar tracks the five-second ready countdown and the remaining round time.
- The long host settings screen has a topic index beside a compact leaderboard; topic buttons scroll to each settings group. On narrow screens, the index appears above the settings.
- Solo practice starts from the home page as a private, single-player session. It can be timed or untimed, uses the same topic settings, and keeps question times and review. Untimed sessions show elapsed time and end when the player chooses Finish practice. Active practice expires after one hour without answers, or two minutes after the player disconnects.
- Each player can turn on Focus mode during a round. It centers the question and answer controls, places the timer at the top and personal stats at the bottom, and hides room distractions on that player's screen.
- The host-only room waits for a player before starting; if every player leaves, it returns to the lobby so others can join. The spectator view puts the progress graph beside a larger leaderboard.
- Five-second ready countdown with the play layout visible before answers open.
- Live progress graph with time on the horizontal axis and solved problems on the vertical axis; an enlarged recap appears after the round.
- Results show the winner, average score, total correct answers, and average pace. A player's pace is the time through their last correct answer divided by their correct answers; it is blank when they solved none.
- After each round, players can review answered, skipped, and unanswered questions, including MCQ choices, correct answers, and time spent. Slower questions are highlighted. Answers are revealed only in results and are not sent to spectators. The host sets 0–10 personal skips per round (default 2); a skip advances only that player and gives no point or penalty.
- Consecutive correct answers build a streak. A skipped question or incorrect MCQ/regex submission resets it; typing an incorrect free-response attempt does not. Live streaks appear beside scores, and results include personal and room best streaks.
- Results highlight the slowest question by average completed time and the most missed question by submitted-answer miss rate, when at least two players reached that question. Skips are excluded from the miss rate. Individual question times remain in private review.
- Free-response answers are checked while typing; Enter remains optional. Trig can instead use four-choice MCQ with number-key shortcuts. One wrong MCQ choice advances without a point or using a personal skip; a brief overlay shows whether the choice was correct.
- Experimental CS regex questions ask players to mark every whole match in a short passage. Drag across text or tap the first and last characters; each selected match is one continuous highlight with adjustable edge bars and a removable chip. One submission scores the whole question. Review shows the player's spans and the correct spans.
- Host settings between rounds for duration, room visibility, personal skips, whole-number arithmetic, fractions, decimals, trig, number bases and modulo, differentiation, and an Integration Bee of short definite integrals. Each topic has its own difficulty. Settings must be saved before the host returns to the lobby to start a round.
- Players can leave, and hosts can end a room at any time. Both actions ask for confirmation.
- A saved room can be reopened from the home screen's Rejoin prompt or its inline Rejoin section, which remains after the prompt is dismissed. Both appear only for rooms that still recognize this browser's saved token. A host keeps control for 20 seconds after disconnecting; if they remain away, control passes to another connected player.
- Rejoining or refreshing an overdue round returns results immediately, and the browser refreshes room state when its countdown reaches zero.
- Rooms live in one Node process. Explicitly leaving removes a player's place. A room with no connected players expires after 2 minutes; a lobby or results screen with no activity expires after 15 minutes even if tabs stay connected. Ended rooms are removed after a brief display period.

The maximum timed round length is 10 minutes. Untimed play is available in solo practice, with a 500-question session limit to bound server memory. Reviews remain available only while the room or practice session exists and are replaced when the next round starts.

The prototype uses Node's built-in HTTP server, plain browser JavaScript, and no database. It has not been packaged or validated on Director yet. A server restart clears all rooms. A returning player must use the same browser storage to reclaim their place.

### Basic analytics logs

The Node process writes one `ANALYTICS ` JSON line when a round starts and one when it completes or is abandoned. These lines contain the UTC day/hour, solo or multiplayer mode, timed or untimed mode, selected topic groups, player count at start, and (at the end) aggregate answered/correct/incorrect/skipped counts with answered counts by topic. An abandoned round is one closed before results, including a host ending it, all players leaving, or a practice timeout. A normal timed ending and a solo practice Finish action count as completed. Answers from players who leave during a round remain in the aggregate totals.

Analytics lines contain no names, room codes, tokens, IP addresses, answers, or question text. They count rounds rather than unique visitors or people. A process crash or restart cannot emit an abandonment line for rounds still active at that moment. History lasts only as long as the hosting platform retains process logs; set an appropriate log retention period there.

Arithmetic answers are whole numbers. Trig can use radians or degrees and includes conversions between common degree and radian angles. For free response, answers can use expressions such as `1/2`, `sqrt(2)/2`, `√3/2`, `pi/6`, `2pi/3`, and parentheses; decimal equivalents also work. Degree answers can be typed as `30` or `30°`. Undefined trig values are skipped. Inverse trig includes asin, acos, and atan with principal-value answers. The host chooses MCQ or free response for all trig questions in a round; new rooms default to MCQ. MCQ uses keys 1–4 or clicks; a wrong choice advances with no point.

Fraction arithmetic covers addition, subtraction, multiplication, and division. Answers are shown in reduced form; players may type an equivalent fraction, integer, or decimal. Decimal arithmetic covers the same four operations with exact terminating answers. Both topics use short values that grow in precision or magnitude by difficulty. Typed answers are values rather than arithmetic expressions.

Differentiation is a separate AP Calculus settings group. Questions ask for `f′(a)` so each answer is an integer. The selectable families are polynomials, product and quotient rules, chain rule, trig derivatives, exponentials, and logarithms. Difficulty changes powers, coefficients, and evaluation points.

The number-systems topic includes base conversion, addition, subtraction, multiplication, and exact division in bases 2–16, plus decimal modulo questions. Easy uses bases 2, 8, and 10; medium adds 16; hard adds 3, 5, and 12. Operations use a nondecimal base. Type only the answer digits, using A–F for hexadecimal; letter case and leading zeroes are accepted.

Regex is off by default in the host's separate Computer Science settings section. The experimental question generator uses varied ASCII passages and a limited Python-compatible pattern set: word boundaries, character classes, quantifiers, alternation, lookahead, fixed-width lookbehind, and backreferences. Medium and hard draw from their own syntax sets; hard favors the more advanced patterns. Matches are non-overlapping and never empty. Review includes a short pattern explanation. The Node server evaluates this shared subset without requiring Python at runtime; arbitrary user-supplied patterns are not executed.

Question generation avoids exact repeats among the last 12 questions in a room, even across rounds. If custom settings allow fewer than 12 distinct prompts, it favors any prompt different from the immediately previous one; a repeat is unavoidable when only one unique prompt can be generated.

Integration Bee offers constant, linear, and quadratic polynomials, plus substitution, integration by parts, six trig-power families, partial fractions with distinct linear factors, trapezoid and midpoint error bounds, and an inverse-trig antiderivative. Medium and hard u-substitution include scaled trig such as `sin(3x)`; hard adds phase-shifted trig and deeper polynomial and exponential chains. Difficulty also changes polynomial bounds, trig-power families, and numerical error examples; the host controls show a short description for each level. Every integral has an exact integer answer from 0 through 100, entered as a whole number. The partial-fraction examples include a constant term so the definite result stays an integer. Questions use browser-native MathML with a bundled math font. Each topic group has a Select all checkbox in the host settings.

Numerical error questions give a bound `K` for `|f″(x)|` and ask for the composite trapezoid bound `K(b−a)³/(12n²)` or midpoint bound `K(b−a)³/(24n²)`. These are bounds, not necessarily the actual error.

## Arithmetic difficulty

| Level | Addition and subtraction operands | Multiplication factors | Division |
|---|---|---|---|
| Easy | 2–20 | 2–12 × 2–12 | Reverse multiplication |
| Medium | 2–100 | 2–12 × 2–100 | Reverse multiplication |
| Hard | 2–300 | 2–20 × 2–200 | Reverse multiplication |
| Custom | Separate addition and subtraction operand ranges | Separate factor ranges for multiplication and division | Reverse the custom division factors |

Custom operands can be 0–10,000 for addition and subtraction, and 1–10,000 for factors. Each minimum must be at or below its maximum. Subtraction puts the larger operand first, so answers are nonnegative. Division uses a product of its two factor ranges and divides by one of those factors, so answers are whole numbers.
