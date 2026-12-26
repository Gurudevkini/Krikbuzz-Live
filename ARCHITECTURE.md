# Krikbuzz Live architecture

## One delivery, from simulator to screen

```mermaid
flowchart TD
  U["Fan browser · Next.js"] -->|REST| E["Express API"]
  T["2.5 second timer"] --> S["Simulator and per-match queue"]
  E -->|Admin simulation| S
  E -->|Prisma| D[("Neon PostgreSQL")]
  S -->|Transaction and row lock| D
  S -->|After commit| H["WebSocket hub"]
  E -->|Chat and picks| H
  H <-->|Optional pub/sub| R[("Redis")]
  H -->|Ordered replay then live events| U
  S -->|After ball broadcast| A["Commentary and innings highlights"]
  A --> G["Groq"]
  A -->|Commentary update| D
  A -->|Text events| H
  E -->|Moderation and grounded Q&A| G
```

Vercel hosts the Next.js frontend. Render hosts Express and the WebSocket upgrade path on one port. In the optional single-origin build Express also serves the Next.js static export. Database and model credentials stay on the backend.

## Data model

| Record | Key and fields | Reason |
| --- | --- | --- |
| User | id, unique email, name, passwordHash, role | Signup defaults to fan. The server seeds the configured admin. |
| Match | id, teamA, teamB | The demo always uses the same ID. |
| Ball | matchId + seq, cycle, innings, over, ballInOver, runs, isWicket, wickets, isExtra, batsman, bowler, commentary | The composite ID orders replay. Cycle separates repeated innings. |
| Prediction | userId + matchId + cycle + innings + over, bucket, nullable points | Unique per opportunity. Null is unsettled. Zero is a settled miss. |
| Chat | id, matchId, userId, name, text, createdAt | A match and id index supports a small history query. |

Ball references Match and Prediction references User through Prisma relations. Other IDs are application-level references. The leaderboard sums points by user for the match across cycles. Summaries are transient socket events.

## Reconnect invariant and limits

The client first asks for recent deliveries over HTTP, then sends the newest received sequence N to the WebSocket endpoint. It ignores duplicates and reconnects on a gap. If N is 493 and the database reaches 497, the server sends 494 through 497 before joining the room. A per-match promise queue serializes that replay and join with local ball creation and broadcast. Pages contain up to 500 deliveries. A ping/pong heartbeat removes dead clients.

A PostgreSQL row lock protects sequence allocation. The application queue is process-local. With Redis enabled, pub/sub arrival is asynchronous and can overlap replay. The client deduplicates by sequence. Redis pub/sub is not a durable event log. On a single instance a dropped last event is recovered with the next gap or reconnect.

## Decisions and trade-offs

- The timer schedules another delivery after the write finishes. Slow database operations can push the interval above three seconds. There are no extras in this simulator, so every row counts as a legal delivery.
- A closing delivery and prediction points commit together. Picks for overs never played remain unsettled. Rate limits are process-local. A second instance needs shared limits and atomic prediction locking across writers.
- Broadcast the template immediately. For watched matches, request commentary asynchronously and patch it by sequence. Model failures fall back to templates. This bounds latency but does not guarantee LLM output for every ball. Summary text is checked for three lines, not independently validated against every fact.
- For Ask, the server aggregates the current innings, classifies a limited set of topics locally and accepts only constrained renderings of the computed answer. Unknown topics receive the fixed refusal. Chat reserves a rate-limit slot, runs a blocklist and then uses optional model classification. A model outage leaves only the blocklist.
- Speech input and notifications depend on browser permissions. The current notifications require an open page. There is no background Web Push or offline scorecard.

## What breaks first at 100,000 fans?

A single Node process would face socket memory, fan-out bandwidth and slow-client queues. Splitting replicas alone would also start multiple simulation timers. Elect one writer per match, publish committed events through a durable stream, fan out using several gateways, and buffer incoming live events while replaying to a high-water mark. Store snapshots for reconnect storms, share chat limits, cache leaderboards and run model calls in bounded workers. Track tail latency from database commit to client receipt, missed sequences, reconnect volume and buffer size. A 50-client smoke test cannot establish 100,000-client capacity.
