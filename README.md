# Krikbuzz Live
Node 24, built-in SQLite, `ws`, plain HTML/JS.

## Run
    npm install
    cp .env.example .env      # set JWT_SECRET, admin and LLM values
    node --env-file=.env src/server.js
    npm test

## Deploy
Use any host that runs the Dockerfile with WebSockets. Set the env vars there.
Run ONE instance, and put `DB_FILE` on a persistent disk (for example `/data/krikbuzz.db`), or data is lost on redeploy.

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

## Not done
G1 Redis scaling, G2 innings summary, bonus features, full contract test coverage.
