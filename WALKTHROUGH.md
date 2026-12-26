# Krikbuzz Live · 20-minute walkthrough

Before the meeting, run both services using the README. Open the site twice and keep one tab at phone width. Have a terminal in backend. Leave secrets and the browser's storage inspector off screen.

## 00:00–02:00 · Start with a delivery

“India and Australia are playing a simulated T20. Each delivery is persisted, broadcast, and rendered in both tabs. Open the network panel and look at the WebSocket frames. The ball includes immediate fallback commentary, so the text is useful even when Groq is offline.”

Show the newest delivery at the top. Explain that 3.2 overs means 20 legal balls. The run rate is runs times six divided by balls. The probability is a heuristic, and the bars show the last twelve outcomes.

## 02:00–04:00 · Startup and authentication

Open backend/src/index.js, auth.js and prisma/schema.prisma. Explain the startup order. Load settings, validate required configuration, create the demo match if missing, seed the configured admin, attach WebSockets to the HTTP server and start the timer. Each tick schedules its successor in finally.

“Signup only accepts name, email and password. bcrypt hashes the password. The database defaults to fan. Login compares the hash and signs the user ID and role. Missing or invalid tokens get 401. A signed-in fan hitting simulate gets 403.”

Sign up using a new demo account. Point out the name and logout button.

## 04:00–07:00 · Simulator and database

Open simulator.js. Trace one random draw. A value of 0.72 produces two runs. The six intervals have widths 30%, 35%, 15%, 10%, 5% and 5%. All deliveries are legal.

“Suppose the last delivery was over 4, ball 6. We have 30 legal deliveries. Integer division gives over 5, and remainder plus one gives ball 1. Sequence keeps increasing even after the twentieth over or tenth wicket. Two completed innings advance the cycle.”

Show the composite match and sequence key. Explain that the row lock serializes writers and that saving scores alongside the closing ball prevents a half-settled over.

## 07:00–10:00 · Reconnect, the first key question

Start `node test/reconnect.js` and open wsHub.js while it runs.

“What if the browser disconnects after sequence 2 and the database reaches 5? The browser requests since=2. The server sends 3, 4 and 5 in order, and then joins the room. The per-match promise queue covers both replay plus join and insert plus broadcast. A concurrent delivery either appears in replay or reaches the joined socket. There is no unprotected gap.”

Point to the heartbeat and ascending paged reads. Show test output. Explain that the test also waits for two fresh balls. The browser ignores old sequences and retries a forward gap from its last good cursor.

## 10:00–13:00 · Predictions and scoring

Pick a bucket for the next over. Show the disabled buttons and crowd percentage in the other tab. Open routes.js and simulator.js.

“The client sends innings, zero-based over and bucket. The server chooses the cycle and checks the unique key. The duplicate check returns 409 before the started-over check returns 400. This uses the same match queue as the simulator.”

“For an actual over total of twelve, 11+ earns ten, 6-10 earns three and 0-5 earns zero. Null points mean unscored. Zero means already scored and incorrect. We only update null rows, then send the new leaderboard.”

## 13:00–15:00 · Fan chat

Send a message and watch it appear in the other tab. Show the chat route.

“Each account has a rolling ten-second window. We reserve a slot before asynchronous moderation so six parallel requests cannot all pass. The sixth gets 429. A blocklisted message gets 422 before a model call. We save approved text first and then broadcast it.”

Explain why the in-memory limiter is suitable for one process and why multiple replicas need shared state.

## 15:00–17:30 · AI grounding, the second key question

Open ai.js. Ask “What is the score?”, “Who is the top scorer?” and “What is the weather?”

“The database is the source of truth. I filter the latest innings, sum runs by batter and wickets by bowler, count legal balls and identify the last completed over. I select a supported topic locally. The model receives only a facts object and controlled instructions. Unexpected output falls back to the computed answer. Missing facts and unsupported questions return the fixed unknown response.”

“Commentary follows a separate path. It starts only after a ball is sent. The simulator never awaits it. With viewers and a configured key, Groq has five seconds. Otherwise the template remains available.”

## 17:30–19:00 · Browser state

Open frontend/app/useMatch.js and Score.js. Refresh the page.

“The saved cursor alone cannot reconstruct a score. HTTP obtains recent deliveries, then WebSocket replay closes the gap from the actual latest row. I keep 240 balls in memory, render 40 newest first and update commentary by sequence. The reconnect delay doubles up to fifteen seconds.”

Show the mobile tabs, login dialog and the leaderboard.

## 19:00–20:00 · Verification and scale

Show PROOF.md and the test commands. Distinguish local tests from hosted results.

“Today this runs as one Express process. At 100,000 viewers I would keep one writer per match, distribute ordered events to WebSocket gateways, cache score snapshots, share limits in Redis and process AI separately. I would test reconnect storms before claiming capacity.”

End with the two tabs showing the same delivery.
