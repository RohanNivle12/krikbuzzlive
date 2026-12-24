# Architecture

One Node 24 process serves the API, the WebSocket hub, the ball simulator and the static client. Data is in SQLite.

```
Browser ──HTTP──> server.js ──> auth.js / ai.js / scorecard.js ──> db.js (SQLite)
   ▲                  │
   └───WebSocket── live.js (hub + simulator tick every 2 s) ──> game.js (pure rules)
```

## Data model
- `users(email, name, hash, role)` with roles `fan` and `admin`, checked on the server for every protected route.
- `balls(seq, game, innings, over, data)`. `seq` is an auto-increment integer and never repeats. `data` is the ball as JSON, including the running score.
- `predictions(user, game, innings, over, bucket, points)`, unique per user and over.
- `chat(user, name, text, at)`.

## Live flow
1. Every 2 seconds `tick()` builds the next ball from the stored history, inserts it and broadcasts it.
2. A client connects to `/ws?matchId=demo&since=<seq>`. The server sends all later balls and subscribes the socket in one synchronous block, so no ball is missed or reordered.
3. When an over ends, its predictions are scored: 10 for the right bucket, 3 for a neighbouring one.
4. Commentary starts as a template line. The LLM call is not awaited and replaces it if its answer passes a digit check.

## AI guardrails
- Commentary sees only that ball's JSON. Any number not in the data causes the line to be discarded.
- Ask the match: the model only chooses a fact key. The server writes the sentence from stored data, or refuses.
- Chat moderation: word list first, then the LLM. If the LLM fails, only the word list applies.

## Limits and what breaks first at 100,000 fans
1. One process sends every ball to every socket.
2. In-memory rate limits and a single SQLite writer.
3. Slow sockets pile up memory, because there is no backpressure.

Fix: run several hub instances with Redis pub/sub, move to Postgres, run one dedicated simulator, and drop slow clients.

## Scaling and extras
With `REDIS_URL`, every ball is published on a Redis channel and each instance delivers it to its own sockets. A Redis lock selects one simulator. A reconnecting client can get a ball twice (once from replay, once from Redis); the client ignores any `seq` it has already shown.
When an innings ends, three highlights are computed from stored balls and stored in `summaries`. The LLM may add one intro sentence, rejected if it contains an unknown number.
Not built: real Web Push with the page closed.
