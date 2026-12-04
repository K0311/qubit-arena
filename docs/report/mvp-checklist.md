# MVP checklist (P-7.0, feature freeze)

Checked on 4 Dec 2026 against `docs/project-overview.md` §4 and `docs/test-plan.md`, on `main` after
PR #38. No features were added for this checklist.

**Result: every MVP feature is implemented and tested.** What is still open is process and
infrastructure (deploy, CI, playtest, open decisions), listed in the last section.

Test counts on `main`: engine 198, protocol 61, server 59, client 162 (all pass); Playwright e2e 10
pass (T-E-01..07, lobby, smoke).

## 1. MVP features (project-overview §4)

| Feature | Done | Where in the code | Tests |
|---|---|---|---|
| Game modes: Solo 1v1, Team 2v2 (P1 → P3 → P2 → P4) | ✅ | `packages/engine/src/seats.ts`, `game.ts`; server `room.ts` | T-R-01, T-R-02, T-R-03; T-S-01; T-E-01, T-E-02 |
| Six-state board, end zones \|+⟩ Blue and \|−⟩ Red | ✅ | `engine/src/states.ts`, `board.ts`; client `components/board/board-2d.tsx`, `components/board3d/` | T-G-46; T-R-10..13 |
| Quantum engine: moves from matrices, Born rule | ✅ | `engine/src/gates.ts`, `matrix.ts`, `complex.ts`, `quantum.ts` | T-G-01..42 (generated ids in `gates.test.ts`), T-G-43..45; SE-3 / T-C-07 (4,000 seeds) |
| Gate cards H, X, Y, Z, S, √X, I, Measure, CNOT; 55-card deck | ✅ | `engine/src/deck.ts` (H7 X4 Y9 Z7 S7 √X8 I3 M5 CNOT5 since 4 Dec 2026) | T-R-01, T-R-24; `setup.test.ts` |
| Partner qubit and CNOT (fog) | ✅ | `engine/src/quantum.ts` | T-C-01..10; T-E-04 |
| Turn and cards: 4 in hand, 1 per turn, no passing, draw to 4 | ✅ | `engine/src/game.ts` | T-R-05..09 |
| Touchdown and scoring (into your own zone, on your turn) | ✅ | `engine/src/game.ts`, `outcome.ts` | T-R-10..14 |
| Game end: target, time, all cards; tie → Quantum Challenge | ✅ | `engine/src/game.ts`, `challenge.ts`; client `challenge-overlay.tsx`, `result-overlay.tsx` | T-R-16..22; T-S-10 |
| Online play: rooms, lobby, server randomness, hidden hands, team chat, turn timer, reconnection | ✅ | `apps/server/src/game-server.ts`, `room.ts`, `random.ts`, `engine/src/view.ts`; client `net/connection.ts` | T-S-01..09, T-S-11; T-R-23; T-E-01, T-E-02, T-E-05 |
| Visualization: Bloch sphere, amplitudes, probabilities, global phase, action history | ✅ | client `screens/game/state-panel.tsx`, `lib/quantum-format.ts`, `action-log.tsx`, `lib/anim/` | `quantum-format.test.ts`, `overlays.test.tsx` (state panel), `anim-hud.test.tsx` |
| Tutorial: gates, measurement, touchdowns, CNOT (rules.md §11, 5 lessons) | ✅ | `engine/src/tutorial.ts`; server tutorial rooms; client `screens/tutorial.tsx`, `lib/tutorial-lessons.ts` | `engine/test/tutorial.test.ts`, `server/test/tutorial.test.ts`, `tutorial-lessons.test.ts`; T-E-06 |
| *Optional:* sound and music | ✅ | client `lib/sound/` | `cues.test.ts`, `player.test.ts`, settings test |

Beyond the MVP (already on `main`): Bot Arena with Easy/Hard bots (T-S-11, T-E-07, greedy-bot
tests), 3D board and Bloch animation, impact effects, quick emotes, post-game insights.

### Tutorial in detail (rules.md §11, ui-spec §11)

| Lesson | rules.md §11 | Done | Notes |
|---|---|---|---|
| 1 | The six states and the board | ✅ | X, H, S; no state panel (ui-spec: from lesson 2) |
| 2 | X, Z, H, then S, √X, Y, I | ✅ | Order checked by test |
| 3 | Measurement and the failed punt | ✅ | Failed punt on \|0⟩, then a 50/50 measurement |
| 4 | Touchdowns; pushing into the other zone does not score | ✅ | H into \|−⟩ (no score), Z into \|+⟩ (touchdown) |
| 5 | CNOT, the partner qubit and the fog | ✅ | Leaves the fog by a second CNOT and by Measure |

Lessons unlock in order and are remembered in the browser. The tutorial bot only plays I, and there
is no clock. One small difference from ui-spec §11: the coach is a fixed panel above the board, and
the card to play glows in the hand, but the coach does not draw a pointer to the target dome (the
board already lights up the move preview when the card is selected).

## 2. Test plan coverage (test-plan §3)

| Group | IDs | Status |
|---|---|---|
| Single-qubit gates (SE-1) | T-G-01..46 | ✅ all present |
| Partner, CNOT, fog (SE-2) | T-C-01..10 | ✅ all present |
| Game rules (SE-4) | T-R-01..24, T-R-04b | ✅ all present |
| Server integration (SE-6) | T-S-01..11 | ✅ all present |
| End-to-end | T-E-01..07 | ✅ all present, run locally with `pnpm e2e` |
| Simulation (SE-5) | 500 games per PR, 10,000 nightly | ⚠️ 500 per run in `pnpm test` (250 Solo + 250 Team); 10,000 only by hand (`pnpm sim`), no nightly job |

## 3. Open items before the freeze (15 Feb 2027)

None of these is a missing MVP feature. Each item has a GitHub issue:

| # | Item | Why it matters | Owner (suggested) | Issue |
|---|---|---|---|---|
| 1 | **P-6.2 deploy beta** (Docker Compose + HTTPS URL) | The user study needs a URL. Hosting is being asked of the advisor. | Server | #40 |
| 2 | **Run Playwright e2e in CI** | `ci.yml` runs lint, format, typecheck, unit tests and build, but not e2e, so a UI break can merge. | Any | #41 |
| 3 | **Nightly 10,000-game simulation** (test-plan SE-5) | Only 500 games run per PR; the 10,000 run is manual. | Engine | #42 |
| 4 | **Team playtest: 3 games (Solo 1, Team 2)**, notes as issues (roadmap phase 4) | Not done yet; finds confusing UI before the user study. | Everyone | #43 |
| 5 | **Confirm the three [OPEN] rules** (rules.md §13: timeout penalty none, first team answer counts, bot after 30 s) | Defaults are in use; the report should say they were decided. | Team | #44 |
| 6 | **Decide the 3-qubit Team proposal** (`docs/proposals/team-three-qubits.md`) | If accepted it must land before the freeze; otherwise mark it as future work. | Team | #45 |
| 7 | **Update Canva slides and GDD** to the new deck (√X 8, Measure 5, CNOT 5) | Docs outside the repo still show 12 / 3 / 3. | Presenter | #46 |
| 8 | *(optional)* Tutorial coach pointer to the target dome (ui-spec §11) | Small UI gap; the move preview already shows the target. | Client | #47 |

After the freeze (phase 7, already planned): P-7.1 test report, P-7.2 soak test, P-7.3 study pages,
P-7.4 CSV export. P-6.1 accounts and ranking is optional (phase 6) and not part of the MVP.

Doc fix made with this checklist: ui-spec §14 listed `lobby-empty-create` and `lobby-empty-bots`,
but the empty lobby deliberately has no buttons (it points to the panels on the right; see
`lobby.test.tsx`). The two ids were removed from the list.
