# Krikbuzz Live

India vs Australia in a continuously simulated T20. The match ID is `demo`. The score is simulated, and the win percentage is a simple illustration.

## Live links and reviewer access

- [Match centre](https://krikbuzz-live-swart-alpha.vercel.app/)
- [Backend health](https://krikbuzz-live-api-iexb.onrender.com/api/health) · [Matches](https://krikbuzz-live-api-iexb.onrender.com/api/matches)
- WebSocket example: `wss://krikbuzz-live-api-iexb.onrender.com/ws?matchId=demo&since=0`
- [Architecture diagram, models and trade-offs](ARCHITECTURE.md)

### Test logins

Guest access is open. For fan access, use **Log in → New here? Sign up** with a unique test email and a password you use only for this demo. Log out and sign back in with those same details. No email verification is required. The contract test creates its own unique fan. For admin testing, set ADMIN_EMAIL and ADMIN_PASSWORD in a private local backend environment before starting the service. Admin credentials are never published. An anonymous simulation request returns 401 and an authenticated fan gets 403.

### Feature status

| Requirement | Implementation and verification |
| --- | --- |
| M1 Auth | JWT, bcryptjs and server role checks. Local signup, login, 401 and 403 tests passed. Hosted admin credentials were not tested. |
| M2 Live feed | Persistent sequence, runs, wickets and overs. Production displayed changing deliveries and an innings summary. |
| M3 Real time | 50 clients on the Render socket received five common consecutive deliveries. A ten-second reconnect replayed all missed deliveries. Absolute server-to-client latency was not measured. |
| M4 Predictions | Server locks, distinct cycle keys, 10/3/0 settlement and leaderboard. Tested locally. |
| M5 Chat | Persisted messages, rate limit, blocklist and optional Groq classification. Local fallback paths tested. |
| M6 AI | Async commentary for watched matches, grounded Ask and templates. Production returned the current score and refused a weather question. The model is not called when nobody is watching. |
| M7 UX | 390px mobile view checked, plus skeleton, empty, error and keyboard controls. Full assistive technology coverage not tested. |
| G1 and G2 | Redis pub/sub code present. Two-instance operation remains unverified. Three highlights appeared live. |
| Bonus | Voice Ask and in-page wicket notifications on supported browsers. Permission-dependent paths need a real-device check. No offline PWA or background push. |

### AI usage log

| Work | AI assistance | Verification and boundary |
| --- | --- | --- |
| Implementation | ChatGPT/Codex generated substantial backend and frontend code, tests, deployment setup and documentation. | Local PostgreSQL, build, browser and socket tests checked the generated behavior. Reviewers can reproduce checks below. |
| Runtime | Groq drafts commentary and highlights, classifies chat, and formats computed match facts. | Scores, wickets, player totals, prediction points, permissions and sequences are determined in code. Groq is optional and has a five-second timeout. |
| Audit | AI reviewed the public repository and live app and prepared documentation and build fixes. | The audit caught a missing Redis lockfile entry and a split URL issue. A local check is distinct from production verification. |

## Start locally

Use Node 24 and npm. The frontend and backend are independent packages. Start in the repository root. Never commit a real environment file.

1. In [Neon](https://console.neon.tech/), create a project or choose an empty development branch. Open **Connect**, select the database and role, disable pooling for schema setup, and copy the full connection URI with its TLS parameters.
2. Prepare the backend.

```sh
cd backend
cp .env.example .env
npm ci
```

Set `DATABASE_URL` in `backend/.env`. Supply a private `JWT_SECRET` for stable sessions, plus your own `ADMIN_EMAIL` and `ADMIN_PASSWORD` for the admin demo. With no secret, development creates a temporary signing key in memory and sessions expire on restart. Production requires a signing key. The admin account is created or refreshed at startup only when both admin fields exist. Leave `GROQ_API_KEY` empty for offline templates. Never expose any of these values to the frontend.

```sh
npm run db:push
npm test
npm start
```

3. In a second terminal at the root, start Next.js.

```sh
cd frontend
cp .env.example .env.local
npm ci
npm run build
npm start
```

Open [localhost:3000](http://localhost:3000). Use `npm run dev` in place of the build and start commands for hot reload. In PowerShell, use `Copy-Item` for file copies.

## Verify the contract

In a third terminal, from the root, with the backend running:

```sh
cd backend
curl -s http://localhost:4000/api/health
npm run contract
node test/reconnect.js
```

The contract suite includes the 10-second disconnect test. The standalone command repeats it. To check a hosted instance, use your own Render origin without an API suffix. Run only against an instance you control. Each run creates a test fan, posts five chat messages and makes a prediction. If admin variables are present, it sends those credentials to that origin and adds one ball. Missing admin credentials produce an explicit NOT VERIFIED line. Any failed assertion exits nonzero.

```sh
BASE_URL=https://YOUR-SERVICE.onrender.com node test/contract.js
```

PowerShell equivalent:

```powershell
$env:BASE_URL = "https://YOUR-SERVICE.onrender.com"
node test/contract.js
```

For the isolated scoring and event test, use a disposable PostgreSQL database with the schema applied, leave Groq disabled, and run `node test/live.js` inside backend. It creates a separate match and fan and removes its fixtures. For test results from this workspace see [PROOF.md](PROOF.md).

### 50-client delivery smoke test

In backend run `node test/fans.js` against your local server or set BASE_URL to your own backend origin. Use only on a system you control. This opens 50 connections, observes five common balls, keeps one reference connection online and reconnects a second after ten seconds. Arrival spread compares the first and last receiving socket. It cannot prove absolute latency because the ball payload lacks a server commit timestamp.

## How the code fits together

- `frontend/app/page.js` renders the fan controls and forms. `Score.js` computes the current innings from delivered balls. `useMatch.js` holds the REST snapshot, socket and reconnect timer. The browser stores the JWT, user and last sequence locally. Logout clears the session.
- `backend/src/index.js` loads settings, starts Express and attaches raw ws to the same HTTP server. CORS is open. Each completed tick schedules the next after 2,500 ms, so slow writes cannot overlap timer calls.
- `auth.js` hashes passwords with bcryptjs and issues signed seven-day tokens. The role comes from PostgreSQL. `routes.js` handles HTTP, prediction locking, chat limits and validation. `db.js` owns Prisma and leaderboard aggregation.
- `simulator.js` draws one of six outcomes and inserts a ball. A transaction locks the match row before reading the maximum sequence. The composite key prevents duplicate sequences. After six legal deliveries the over advances. The tenth wicket or 120th legal ball ends the innings. After innings two the cycle increases. Sequence never resets. The batting model advances on wickets only. The simulation intentionally plays out the second innings even if the target is reached.
- `wsHub.js` handles rooms, per-match queues and ping/pong. `ai.js` handles the optional Groq calls and deterministic answers.

### HTTP reference

All paths below begin with `/api`. Send JSON bodies and use `Authorization: Bearer <token>` for protected actions. Errors use `{"error":"..."}`.

| Method and path | Input or result |
| --- | --- |
| GET /health | `{"status":"ok"}` |
| POST /auth/signup | email, password, name → token and user |
| POST /auth/login | email, password → token and user |
| GET /matches | matches array inside an object, including lastSeq |
| GET /matches/demo/balls?since=0 | balls with seq strictly greater than the cursor, ascending |
| POST /matches/demo/predictions | Signed in. innings 1 or 2, over 0–19, bucket 0-5, 6-10 or 11+ |
| GET /matches/demo/predictions | Current cycle picks for crowd percentages |
| GET /matches/demo/leaderboard | leaderboard entries with userId, name and cumulative points |
| POST /matches/demo/chat | Signed in. text up to 300 characters |
| GET /matches/demo/chat | Last 40 messages in chronological order |
| POST /matches/demo/ask | question → answer |
| POST /matches/demo/simulate | Admin. Creates one ball and returns it under ball |

### Why reconnect is gap-free

The initial HTTP fetch loads up to two innings using lastSeq minus 240. A reload needs those rows to rebuild totals even if a cursor is cached. The client then opens `/ws?matchId=demo&since=N` using the newest row actually received. On a drop, it keeps its array and cursor and retries after 1, 2, 4, 8 and then 15 seconds. It ignores duplicate balls, reconnects on a forward gap and patches commentary by sequence.

The server queues replay and insertion behind the same per-match promise. Inside that queue it reads persisted balls in ascending pages, sends them, then adds the socket to the room. An insert either commits before replay or broadcasts after the join. A heartbeat removes dead sockets. Only balls have durable cursor replay. Chat, picks and leaderboard are refreshed over HTTP after reconnect. Commentary missed during disconnection is available on a fresh snapshot.

### Predictions, chat and AI

The UI shows one-based over labels. A pick for displayed over 2 uses over 1 in JSON. The server chooses the current cycle and checks duplicates before checking the lock. The database key is user, match, cycle, innings and over. A repeated pick returns 409 and a new pick for a started or past over returns 400. A closing ball, including an early tenth wicket, settles only null points in the same transaction. Bucket distance 0, 1 or 2 earns 10, 3 or 0. Overs never played earn no points. The leaderboard accumulates across cycles.

Chat reserves one of five slots per user for ten seconds before moderation. A local blocklist runs first, followed by optional Groq classification. Rejected text returns 422 and releases the slot. Excess requests return 429. Accepted text is saved before broadcast.

Every ball includes a usable template. Only a watched room triggers the asynchronous commentary path. The feed never waits for Groq. The default model is `openai/gpt-oss-20b` with low reasoning effort. Errors, missing keys and five-second timeouts fall back to templates or local moderation.

Ask reads at most 120 latest rows and filters by current cycle and innings. Code computes runs, wickets, completed overs plus remaining balls, leading batter by summed runs, leading bowler by wickets and the last completed over total. A local topic selector accepts common questions such as “What is the score?”, “Who is the top scorer?”, “Top bowler?” and “Last over runs?”. Only computed facts and a controlled format instruction go to the model. Unrecognized questions and unavailable statistics return “I don't have that data from this match yet.” The response must match the computed answer or its permitted prefix. This narrow vocabulary trades conversational flexibility for predictable results.

The scoreboard estimates the batting side's chance from run rate relative to eight runs per over or the chase target, discounted early, with a wicket penalty. The twelve bars show recent deliveries, with coral for wickets. This estimate is uncalibrated.

## Deploy

Push the extracted project to your own Git repository. If starting from the ZIP, run the following at the root after replacing the remote placeholder with an empty repository you own.

```sh
git init -b main
git add .
git commit -m "Publish Krikbuzz Live"
git remote add origin YOUR_GIT_REMOTE
git push -u origin main
```

### Neon and Render

Use an empty Neon database or branch and apply the schema once using the local `npm run db:push` command above. For ongoing production schema changes use reviewed migrations. Use the same database for the running service. The [Neon connection guide](https://neon.com/docs/connect/choose-connection) covers direct and pooled connections.

1. In [Render](https://dashboard.render.com/), create a Node web service from the repository. Set root directory to `backend`, build command to `npm ci` and start command to `npm start`. Postinstall generates Prisma Client.
2. Set `NODE_ENV=production`, `NODE_VERSION=24`, `DATABASE_URL`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and optionally `GROQ_API_KEY`, `GROQ_MODEL` and a read-write TLS `REDIS_URL` for pub/sub. Use Render's supplied PORT. Configure health path `/api/health`.
3. Use one always-on instance for continuous simulation. A sleeping instance pauses the timer. Copy the HTTPS origin and run the hosted contract command above. See [Render web services](https://render.com/docs/web-services).

### Single-origin Render build

To serve the page, API and WebSocket from one link, set the Render root to the repository root (clear the Root Directory field). Keep the same private backend environment. Do not set NEXT_PUBLIC_API_URL or NEXT_PUBLIC_WS_URL on this service. The exported page defaults to its own origin. The frontend on Vercel keeps its explicit URLs.

Build command:

```sh
cd backend && npm ci && npx prisma db push && cd ../frontend && npm ci && EXPORT_FOR_RENDER=1 npm run build
```

Start command:

```sh
cd backend && npm start
```

Check that / loads the page, /api/health returns JSON, and /ws receives balls. Use the 50-client smoke test above for delivery and reconnect checks.

### Vercel

1. Import the same repository in [Vercel](https://vercel.com/new). Select Next.js, root directory `frontend`, install command `npm ci` and build command `npm run build`.
2. Set both public variables before building. Use the actual host in place of YOUR-SERVICE.

```ini
NEXT_PUBLIC_API_URL=https://YOUR-SERVICE.onrender.com
NEXT_PUBLIC_WS_URL=wss://YOUR-SERVICE.onrender.com
```

3. Deploy. Both values are origins only. Code adds `/api` and `/ws`. Redeploy after changing public values. Check the [build settings](https://vercel.com/docs/builds/configure-a-build) and [environment settings](https://vercel.com/docs/environment-variables/managing-environment-variables). Verify two tabs see the same newest sequence and new chat messages.

## Scaling plan for 100,000 viewers

The current design runs in one process. No 100k load test has been performed.

1. Elect one simulator writer per match. Commit balls and an outbox record together. Stream ordered records keyed by match to multiple WebSocket gateways.
2. Each gateway fans out once per room. Buffer live records while replaying to a known high-water mark, then drain higher sequences and deduplicate. Bound client buffers and disconnect slow consumers with cursor recovery.
3. Cache recent score snapshots and crowd counts. Use pooled database connections, an indexed replay table and archival partitions. Aggregate scores incrementally and serve a cached top list.
4. Extend Redis usage to shared rate limits and presence. Run commentary once per watched ball in a worker with a spending cap. Keep Ask isolated from delivery.
5. Load-test reconnect storms and track p95 delivery latency, queue depth, socket memory and database lag. Review token storage, origin policy and abuse controls before public production use.
