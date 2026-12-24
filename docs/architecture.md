# Qubit Arena — System Architecture

> Game rules live in [rules.md](rules.md). This file describes how the software is built.

## 1. Principles

1. **Server-authoritative.** Clients send *intents* only ("play card 17"). The server validates, applies the rules, draws every random number and runs every clock.
2. **One rules engine, shared.** `packages/engine` is pure TypeScript with no I/O, no timers and no global state. The server uses it to decide; the client uses the same code only for **move previews** and animations.
3. **Deterministic and testable.** Every rule is a pure function `(state, action, rng) → newState + events`. The RNG is passed in, so tests can use a fixed seed.
4. **Filtered views.** The server never sends the full state. Each connection receives a view built for that player (see rules.md §9).
5. **MVP first.** Build the parts in this order: engine → game flow → server → client → 3D and tutorial → accounts and ranking.

## 2. Repository layout (monorepo, pnpm workspaces)

```
qubit-arena/
├─ CLAUDE.md
├─ README.md
├─ docs/
│  ├─ rules.md            # game rules (source of truth)
│  ├─ architecture.md     # this file
│  ├─ test-plan.md        # what we test and how
│  ├─ project-overview.md # goals, scope, schedule, roles, risks
│  └─ claude-code-prompts.md
├─ packages/
│  ├─ engine/             # quantum math + game rules (pure TS)
│  └─ protocol/           # message types + zod schemas shared by server and client
├─ apps/
│  ├─ server/             # Node.js + WebSocket game server
│  └─ client/             # React + Vite + three.js web client
├─ e2e/                   # Playwright end-to-end tests
├─ docker-compose.yml     # postgres, server, client (deploy/ holds the Dockerfiles)
└─ .github/workflows/ci.yml
```

## 3. Technology

| Area | Choice | Notes |
|---|---|---|
| Language | TypeScript (strict) everywhere | `"strict": true`, no `any` in engine and protocol |
| Package manager | pnpm workspaces | |
| Rules engine | Pure TS, own small complex-number + matrix code | No heavy math library needed (4×4 at most) |
| Protocol | zod schemas | Every incoming message is validated |
| Server | Node.js 22.12+ (CI uses 24 LTS), `ws` WebSocket library | One process holds live rooms in memory; Redis later |
| Client | React 18 + Vite, Zustand for state | |
| 3D | three.js through @react-three/fiber + drei | Start with a 2D SVG board, switch to 3D in round 5 |
| Database | PostgreSQL + Prisma | Accounts, match history, ranking (round 6) |
| Cache | Redis | Live room state for restart/scale (round 6, optional) |
| Unit tests | Vitest | |
| E2E tests | Playwright | 2–4 browser contexts play a full game |
| Deploy | Docker Compose + GitHub Actions CI | Client can also be hosted as a static site |

## 4. Rules engine (`packages/engine`)

### 4.1 Modules

| File | Responsibility |
|---|---|
| `complex.ts` | Complex numbers: add, mul, conj, abs, approxEqual |
| `matrix.ts` | 2×2 and 4×4 matrices, kron, apply to vector |
| `gates.ts` | H, S, X, Y, Z, SX, I matrices; CNOT 4×4; `GATE_TABLE` generated from matrices |
| `states.ts` | Six positions, Bloch vectors, `positionOf(state)` → position or `FOG` |
| `quantum.ts` | Two-qubit state, apply I⊗G, apply CNOT, measure football (with injected RNG), reduced Bloch vectors |
| `deck.ts` | Deck config, build, shuffle (seeded), deal, draw |
| `game.ts` | `createGame(config, rng)`, `applyAction(state, action, rng)` → `{state, events}` |
| `rules/turn.ts` | Turn order, legal actions, timeout action |
| `rules/score.ts` | Touchdown check, game-end check |
| `challenge.ts` | Quantum Challenge question bank and scoring |
| `bot.ts` | Random-legal bot (v1), greedy bot (later) |
| `view.ts` | `viewFor(state, playerId)` → filtered view |
| `rng.ts` | Seeded PRNG (e.g. mulberry32) with an interface `{ next(): number }` |

### 4.2 Core types (sketch)

```ts
type Position = 'ZERO' | 'PLUS' | 'MINUS_I' | 'ONE' | 'MINUS' | 'PLUS_I';
type BallPosition = Position | 'FOG';
type Card = { id: number; kind: 'H'|'S'|'X'|'Y'|'Z'|'SX'|'I'|'MEASURE'|'CNOT' };
type Side = 'BLUE' | 'RED';
type PlayerId = 'P1' | 'P2' | 'P3' | 'P4';

interface GameState {
  config: GameConfig;              // mode, targetScore, timeLimitMs, turnTimerMs, deckCounts
  phase: 'LOBBY' | 'KICKOFF' | 'PLAYING' | 'CHALLENGE' | 'FINISHED';
  qubits: Complex[];               // 4 amplitudes |p f>
  hands: Record<PlayerId, Card[]>;
  deck: Card[];                    // server only
  discard: Card[];
  turn: PlayerId;
  score: Record<Side, number>;
  log: GameEvent[];
  endReason?: 'TARGET' | 'TIME' | 'NO_CARDS' | 'CHALLENGE' | 'DRAW';
}

type Action =
  | { type: 'PLAY_CARD'; player: PlayerId; cardId: number }
  | { type: 'TIMEOUT'; player: PlayerId }
  | { type: 'CHALLENGE_ANSWER'; player: PlayerId; questionId: string; choice: number };
```

### 4.3 Invariants (checked after every action in tests and debug builds)

* Total cards (deck + hands + discard) = deck size from config.
* No hand has more than 4 cards.
* Two-qubit state is normalised (|ψ|² = 1 ± 1e-9).
* Football is one of the six positions or FOG (Clifford invariant).
* Score never decreases; only the current player's side can score.

## 5. Protocol (`packages/protocol`)

All messages are JSON with a `type` field and are validated with zod on both sides.

**Client → server:** `CREATE_ROOM`, `JOIN_ROOM`, `QUICK_MATCH`, `TAKE_SEAT`, `READY`, `START_GAME`, `PLAY_CARD`, `CHAT`, `EMOTE`, `CHALLENGE_ANSWER`, `LEAVE`, `PING`, `LIST_ROOMS`, `UPDATE_SETTINGS`, `REMATCH`, `ADD_BOT`, `REMOVE_BOT`, `BOT_GAME`, `TUTORIAL`; accounts (P-6.1): `REGISTER`, `LOGIN`, `RESUME_LOGIN`, `LOGOUT`, `GET_LEADERBOARD`, `GET_PROFILE`; study (P-7.3): `STUDY_START`, `STUDY_CONSENT`, `STUDY_ANSWERS`, `STUDY_TUTORIAL_DONE`, `STUDY_SURVEY`.

**Server → client:** `WELCOME` (session token), `ROOM_STATE` (lobby), `GAME_VIEW` (filtered state), `EVENT` (card played, touchdown, kickoff, measure result, timeout, game over), `CHAT`, `EMOTE`, `ERROR`, `PONG`, `ROOM_LIST` (lobby rows); accounts (P-6.1): `SIGNED_IN` (account name + auth token), `SIGNED_OUT`, `LEADERBOARD`, `PROFILE`, `RATING_CHANGE`; study (P-7.3): `STUDY_STATE` (the participant's step, and the questions without answers during a test; the scores and answers only when done).

Rules:
* `GAME_VIEW` is built per player with `viewFor()`; never broadcast one object to all.
* `GAME_VIEW` also carries `clocks`: `gameMs` (match time left), `turnMs` (turn time left, `null` when no turn timer runs) and `logGameMs` (match time left when each `view.log` entry happened, for the action log). These are remaining times, not deadlines, so the client counts down locally without trusting its own clock. They are not secret.
* Every message from the client carries no trusted data other than the intent and ids. Schemas are strict: unknown fields are rejected, and there is no `player` field (the server knows who is on each connection).
* Include a `stateVersion` number (on `ROOM_STATE`, `GAME_VIEW` and `EVENT`) so clients can ignore stale messages.
* `WELCOME` is the first message on every connection and gives the client a token. The client reconnects with that token in the connection URL to get its seat back (rules.md §10).
* `READY` drives the ready pill in the room (ui-spec.md §6). `CREATE_ROOM`, `JOIN_ROOM` and `QUICK_MATCH` carry the player's display name.
* Client messages over 4,096 characters are rejected before parsing.
* `LIST_ROOMS` (optional mode filter) is answered with `ROOM_LIST`: public rooms only, with player and seat counts but no names or seats (ui-spec.md §5). The lobby asks again every few seconds.
* `REMATCH` (Play Again, ui-spec.md §10) sends a finished room back to WAITING with the same seats. Seats that were left or played by a bot open up and nobody is ready, so everyone presses Ready again (the rematch vote) before the host starts. Bots the host added stay, still ready.
* `ADD_BOT { seat? }` / `REMOVE_BOT { seat }` (host only, room WAITING): put the rules.md §10 bot in a free seat, or take it out again. The bot's seat holds a stand-in session with no socket and no token in the session table, so nobody can reconnect as it; it never counts as a connected human (rules.md §8.1 Challenge rule unchanged). A room whose humans have all left closes even if bots remain.
* `BOT_GAME { mode, playerName, level? }` (Bot Arena): a private room with the sender in P1, bots in the other seats, started at once; `level` defaults to NORMAL.
* Bot level (P-6.4): `ROOM_STATE.room.botLevel` is `EASY` (random bot v1, rules.md §10) or `NORMAL` (greedy, `botAction(state, seat, rng, 'NORMAL')` in `packages/engine/src/bot.ts`). New rooms start at EASY; the host changes it with `UPDATE_SETTINGS { botLevel }`. It is a room setting, not part of the game config, and applies to every bot in the room. The greedy bot scores each card from the quantum state (Measure by its amplitudes, never by peeking at the server's RNG) and still guesses in the Quantum Challenge, so it never uses information a player cannot see.
* Bot pace: every bot (any level, Bot Arena or takeover) waits `BOT_THINK_MS` = 2.5 s before each move, longer than the client's longest move animation (about 2.4 s), so players see the last move land before the bot answers.
* Quantum Challenge events: `CHALLENGE_ANSWERED` names the side and the `player` who submitted; `CHALLENGE_RESULT` carries the correct choice and a one-line `explanation`, sent only after both sides answered. The view's `challenge.sideChoice` is the viewer's own side's submitted choice and is never sent to the other side or spectators.
* The client bundle must not contain the quiz bank: `@qa/engine` is marked `sideEffects: false` so unused modules are dropped, and the client build fails if any question id or prompt is in the output (`apps/client/scripts/check-bundle.ts`).
* `UPDATE_SETTINGS` lets the host change the match settings before the game (ui-spec.md §6). The mode cannot change; the server checks the deck can deal every seat and clears everyone's ready.
* Accounts (P-6.1, §8): `REGISTER`/`LOGIN` answer `SIGNED_IN { account: { name }, authToken }` or `ERROR` `NAME_TAKEN` / `BAD_LOGIN` (the same message for a wrong password and an unknown name). The client keeps `authToken` in `localStorage` and sends `RESUME_LOGIN` whenever a connection gets a new session (first visit, server restart); a reconnect to the same session stays signed in. Sign-in messages share their own rate limit (5, then one per 10 s). A signed-in player always plays under the account name. Account work never blocks the game: a database failure is logged and answered with `ERROR SERVER_ERROR`.

## 6. Server (`apps/server`)

| Part | Responsibility |
|---|---|
| Connection layer | WebSocket connections, session token, heartbeat (PING/PONG), reconnection by token |
| Lobby | Public/private rooms, join codes, quick match queue, seats and teams, spectators |
| Room / match manager | Owns one `GameState`, runs `applyAction`, broadcasts filtered views |
| Clocks | Game time limit and per-turn timer (server timers); on timeout → `TIMEOUT` action |
| Randomness | One seeded RNG per match, seed from `crypto.randomBytes`, never sent |
| Bot seats | Plays for disconnected players after the delay in rules.md §10 |
| Chat | Team-only chat channel; basic length limit and rate limit |
| Persistence (round 6) | Save finished matches and ratings to PostgreSQL |
| Study (P-7.3) | The user study's steps per participant code (`src/study/`): questions and answers stay on the server, answers are scored there, a finished game moves the study on |
| Admin export (P-7.4) | Plain HTTP on the WebSocket's port: only `GET /admin/study.csv` with `Authorization: Bearer <ADMIN_TOKEN>`, which returns every participant as CSV (`src/study/export.ts`). Without `ADMIN_TOKEN` the route is 404; a wrong token is 401 (compared in constant time). `pnpm study:export` downloads it |

## 7. Client (`apps/client`)

> The full UI specification (every screen, positions, colours, card text, animation, test ids) is in [ui-spec.md](ui-spec.md). This section is only a summary.

### 7.1 Screens

1. **Main menu** and **mode select** — Play (Solo 1v1 / Team 2v2), Tutorial, Settings, About.
2. **Lobby** and **room** — create/join room, choose seat and team, set target score, time, turn timer.
3. **Game** — board, hand, team panels, state panel, action log, team chat.
4. **Quantum Challenge** — tie-breaker questions.
5. **Result** — winner, final score, end reason, play again.
6. **Tutorial** — guided lessons against a bot.
7. **Settings** and **About / card library**.

### 7.2 Game screen layout

* Center: circular board with six positions, lines/arrows from `GATE_TABLE`, the football, Bloch sphere above the center.
* Bottom: the player's 4 cards; hovering/selecting a card **previews** the destination (computed with the shared engine on the current public state).
* Sides: Blue and Red team panels (players, card counts, score), turn timer.
* Right: quantum state panel — amplitudes, probabilities, global phase, partner qubit Bloch sphere, fog indicator.
* Bottom right: action log and team chat.
* Theme: dark space background; colours and type in [ui-spec.md](ui-spec.md) §2 (Blue `#3D8CFF`, Red `#FF4646`).
* **Board, 3D scene, animations and camera:** [visual-design.md](visual-design.md), taken from the Blender prototype in `reference/blender/`.
* **Screens, HUD panels, gate cards and overlays:** [ui-spec.md](ui-spec.md) (tokens in §2). If the two disagree about the board, visual-design.md wins; rules.md always wins.

### 7.3 Build order

Round 4 uses a simple **2D SVG board** so the game is playable early. Round 5 replaces it with the **3D board** (three.js) without changing game logic.

* Both boards take the same props (ball, orientation, playable edges, preview, cosmetic settings) and never decide anything.
* The 3D board (`apps/client/src/components/board3d/`) is lazy-loaded on the game screen, so menus do not download three.js. Its labels are HTML (drei `<Html>`), which keeps the ui-spec §14 test ids working, and no fonts are fetched at run time.
* The 2D board is used when the player picks "Board: 2D" or the browser has no WebGL. On the 3D board a decorative 2D copy is the minimap; it carries no test ids.

## 8. Data (round 6)

PostgreSQL through Prisma 7 (`apps/server/prisma/schema.prisma`, migrations in `prisma/migrations`), behind the `AccountStore` interface (`apps/server/src/accounts/store.ts`). With `DATABASE_URL` set the server uses PostgreSQL (`pnpm --filter @qa/server db:migrate` creates the tables); without it accounts live in memory, which is enough for development and the unit and e2e tests. The same contract tests run on the memory store and on the Prisma store over PGlite (PostgreSQL in WebAssembly, in the test process) with the real migration, so no database server is needed to test the SQL.

| Table | Fields |
|---|---|
| `users` | id, display_name, name_key (lower-case, unique), password_hash (bcrypt), created_at |
| `matches` | id, mode, started_at, ended_at, end_reason, blue_score, red_score, winner, rated |
| `match_players` | match_id, seat, side, name (as shown in the game), user_id (null for guests and bots), rating_before, rating_after |
| `ratings` | user_id, mode, rating, games_played, wins, draws |
| `study_participants` | code (participant code, primary key), record (JSON: step, background, question orders, answers, scores, game, survey), created_at, updated_at |

Ranking rules (P-6.1; not game rules, so not in rules.md):
* Elo per mode, everyone starts at **1000**, **K = 32**. A Team side plays at its average rating and both teammates get the same change. Changes are whole numbers and the two sides always sum to zero.
* A match is **rated** only when every seat is held by a different signed-in account at kickoff (no bots, no guests, not one person in two seats), so the leaderboard cannot be farmed against bots. A player who disconnects keeps their seat (rules.md §10) and the match still counts.
* Every finished match with at least one account is saved for match history, rated or not. Tutorial games are never saved.
* Passwords: 8–72 characters, stored only as bcrypt hashes (cost 10). Auth tokens are `v1.<userId>.<expiresAt>.<HMAC-SHA256>` signed with `AUTH_SECRET`, valid 30 days; without `AUTH_SECRET` the server makes a random one at start, so a restart signs everyone out. Sign out only forgets the token in the browser.

## 9. Testing and deployment

* Unit tests (Vitest) for engine and protocol; integration tests for server rooms; Playwright E2E for full games — see [test-plan.md](test-plan.md).
* GitHub Actions: install → lint → typecheck → unit tests → build → E2E (on PRs to `main`).
* `docker-compose.yml` runs Postgres, the game server and the client (nginx) for the demo server. Copy `.env.example` to `.env` and set `POSTGRES_PASSWORD` and `AUTH_SECRET`, then `docker compose up -d --build`. The server applies Prisma migrations at start. The client is a static build: `VITE_SERVER_URL` is baked in at build time; empty means `ws(s)://<page host>:8080`, and behind HTTPS use `wss://<host>/ws`, which nginx forwards to the server. Redis is not used yet (rooms live in one process). `.github/workflows/docker.yml` builds the images and smoke-tests the stack. Set `ADMIN_TOKEN` in `.env` before a study to download the results with `pnpm study:export --server http://<host>:8080`.
* The game server needs a host that keeps a long-running WebSocket process (a VM, the faculty server, or a container platform). The static client can be hosted separately.

## 10. Security checklist

* Never send deck order, seed, opponents' cards or future quiz questions to any client.
* Validate every client message with zod; reject actions from the wrong player or out of turn.
* Rate-limit chat and actions per connection.
* Escape chat text in the UI.
* Secrets (DB password, session secret) only in environment variables, never in git.
* Passwords only as bcrypt hashes; no message to a client ever carries a password, a hash or a user id (strict schemas, protocol tests). Sign-in attempts are rate-limited per connection.
