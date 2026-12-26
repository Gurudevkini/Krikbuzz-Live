# Local verification · 26 December 2026

Node 24.24.0, Prisma 6.19.0, disposable native PostgreSQL on loopback, Express on port 4000, production Next.js on port 3000. No external secrets were supplied. The local servers and disposable databases were used for tests only.

## Backend

Clean npm ci generated Prisma Client. Prisma db push applied the schema. npm test passed five of five tests covering boundaries, aggregates, probability intervals, two innings plus a restart, and early wicket termination.

Selected output from the final local run of node test/live.js and BASE_URL=http://127.0.0.1:4000 npm run contract:

```text
PASS six concurrent deliveries, chat, commentary, leaderboard. Runs 7 points 10
PASS health
PASS signup, login, 401, 403
NOT VERIFIED seeded admin credentials absent
PASS match cursor, ordered REST balls and fields
PASS locked over, valid pick, duplicate, leaderboard
PASS moderation 422, five accepted, sixth 429
PASS grounded score and unknown answer
PASS 10s disconnect, since 2 DB through 5 replay + live [ 3, 4, 5, 6, 7 ]
```

A separate integration run awarded three points for a 6-10 prediction when the closing total was 12. A temporary database fixture promoted a local test account to admin, logged in again and exercised 12 concurrent HTTP simulation requests. The resulting sequences were consecutive. This verifies the route and role, not startup with real admin credentials.

## Next.js

Production build compiled and statically generated the root page. Chromium tested the running build at 390 × 844 and captured a desktop view at 1280 × 920. The mobile layout had no horizontal overflow.

```text
PASS mobile feed 2 2/0 0.2 ov -> 3 3/0 0.3 ov
PASS signup, prediction, chat, ask Score: 3/0 in 0.3 overs.
PASS reload, logout
```

[Mobile screenshot](proof/mobile.png) · [Desktop screenshot](proof/desktop.png)

## NOT VERIFIED

- Neon connectivity and seeded admin login with deployment secrets.
- Groq API calls with a live key. Local tests used templates and the blocklist.
- Render, Vercel, remote WebSocket/TLS and tests against a public URL. No deployment accounts, Git remote or credentials were connected.
- 100,000 concurrent users. The README describes a scaling design only.
