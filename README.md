# Krikbuzz Live
Node 24, built-in SQLite, `ws`, plain HTML/JS.

## Run
    npm install
    cp .env.example .env      # set JWT_SECRET, admin and LLM values
    node --env-file=.env src/server.js
    npm test

## Deploy
Use any host that runs the Dockerfile with WebSockets. Set the env vars there.
Run one instance (or see Scaling), and put `DB_FILE` on a persistent disk (for example `/data/krikbuzz.db`), or data is lost on redeploy.

## Structure
- `src/server.js` HTTP routes, rate limit
- `src/live.js` WebSocket hub, simulator, over scoring
- `src/game.js` pure cricket rules
- `src/ai.js` commentary, moderation, Ask
- `src/auth.js` scrypt passwords, signed tokens, roles
- `src/db.js` schema and queries
- `public/` mobile-first client

## Walkthrough notes
- **Reconnect:** the client sends its last `seq`. The server sends all later balls and subscribes the socket in one synchronous block, so nothing is missed or reordered.
- **No invented stats:** Ask lets the model pick only a fact key; the server writes the sentence. Commentary with unknown digits is rejected (this does not catch invented non-numeric claims).
- **100,000 fans:** first limit is one Node process sending to every socket. Then in-memory rate limits and single-writer SQLite. Fix: Redis pub/sub, several hubs, Postgres, one separate simulator, backpressure on slow sockets.
- **Rules simplified:** wides and no-balls are 1 run; "3 points" means a neighbouring bucket.
- **LLM limits:** one commentary call per ball can exceed free-tier limits; the template line stays when a call fails. Moderation falls back to the word list.

## Scaling (G1)
Set `REDIS_URL` on every instance. Each ball is published to Redis and each instance delivers it to its own sockets. A Redis lock picks one instance to run the simulator.
Two instances on one machine can share the same `DB_FILE`. Instances on different machines need Postgres instead of SQLite.
Chat and Ask rate limits are per instance, and the admin pause only affects the instance you hit.

## Extras
G2 innings summary (3 highlights plus an optional one-line AI intro, number-checked), an offline scorecard (service worker) and wicket notifications through the browser Notification API while the page is open. Real Web Push when the page is closed is not built.

## Tests
`npm test` runs the rules tests and a contract test covering auth, roles, balls, WebSocket replay, predictions, leaderboard, chat limits and Ask.
