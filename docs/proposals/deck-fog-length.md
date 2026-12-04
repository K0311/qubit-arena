# Proposal: more Measure and CNOT cards, so the fog ends sooner

**Status: PROPOSED — needs team approval.** The default deck in rules.md §3.5 is unchanged. Rooms can already set
their own card counts (rules.md §3.5), so the team can try these decks in real games before deciding.

## 1. Problem

In playtests the ball stays in the fog for a long time. There are only 3 Measure and 3 CNOT cards in 55, so a
player often has neither card when the ball needs to leave the fog. Waiting is boring, and nobody can score in the
fog (rules.md §4.4).

## 2. Simulation

`pnpm --filter @qa/engine sim:fog [games] [EASY|NORMAL] [SOLO|TEAM]` (`packages/engine/scripts/fog-sim.ts`).
2,000 games per deck, seeds 1000–2999, the same seeds for every deck. Every deck keeps **55 cards**: the extra
Measure and CNOT cards come out of √X, the largest group (12).

* **Fog turns:** share of played cards after which the ball is in the fog.
* **Avg fog spell:** cards played in a row with the ball in the fog, from entering to leaving. In Team, 4 cards are
  one round of the table.

### Team, NORMAL (greedy) bots

| Deck | Fog turns | Avg fog spell | Longest | Fog entries / game | Touchdowns / game | Tie → quiz |
|---|---|---|---|---|---|---|
| **Current** M3 C3 √X12 | 19.8% | **6.0** | 39 | 1.81 | 4.56 | 20.1% |
| M5 C3 √X10 | 14.6% | 4.3 | 37 | 1.84 | 4.67 | 19.7% |
| M3 C5 √X10 | 22.5% | 4.7 | 33 | 2.62 | 4.31 | 21.7% |
| M4 C4 √X10 | 18.5% | 4.5 | 37 | 2.25 | 4.46 | 20.4% |
| **M5 C5 √X8** | 17.7% | **3.6** | 29 | 2.68 | 4.36 | 20.1% |
| M6 C4 √X8 | 14.5% | 3.5 | 26 | 2.26 | 4.54 | 20.2% |

### Solo, NORMAL bots

| Deck | Fog turns | Avg fog spell | Longest | Fog entries / game | Touchdowns / game | Tie → quiz |
|---|---|---|---|---|---|---|
| **Current** M3 C3 √X12 | 20.1% | **6.1** | 43 | 1.81 | 4.44 | 18.4% |
| M5 C3 √X10 | 14.7% | 4.4 | 32 | 1.84 | 4.64 | 18.6% |
| M3 C5 √X10 | 22.8% | 4.8 | 33 | 2.61 | 4.06 | 20.2% |
| M4 C4 √X10 | 18.9% | 4.7 | 37 | 2.23 | 4.34 | 20.5% |
| **M5 C5 √X8** | 17.2% | **3.6** | 33 | 2.63 | 4.30 | 19.6% |
| M6 C4 √X8 | 14.3% | 3.5 | 33 | 2.23 | 4.40 | 17.0% |

### Team, EASY (random) bots

| Deck | Fog turns | Avg fog spell | Longest | Fog entries / game | Touchdowns / game | Tie → quiz |
|---|---|---|---|---|---|---|
| **Current** M3 C3 √X12 | 29.3% | **8.8** | 47 | 1.83 | 2.65 | 27.5% |
| M5 C3 √X10 | 23.7% | 6.7 | 33 | 1.94 | 2.83 | 26.9% |
| M3 C5 √X10 | 34.8% | 7.2 | 41 | 2.64 | 2.48 | 28.7% |
| M4 C4 √X10 | 29.1% | 7.0 | 39 | 2.29 | 2.68 | 26.7% |
| **M5 C5 √X8** | 28.2% | **5.6** | 38 | 2.75 | 2.66 | 26.9% |
| M6 C4 √X8 | 23.8% | 5.4 | 32 | 2.40 | 2.79 | 27.0% |

## 3. What the numbers say

* **The playtest feeling is real.** With the current deck a fog lasts about 6 cards with greedy bots, about 9 with
  random bots, and one fog lasted 39–47 cards.
* **More CNOT alone makes it worse** (M3 C5): the ball enters the fog more often, with no more ways out.
* **More Measure is what shortens the fog.** M5 C5 and M6 C4 both cut the average fog from 6 to about 3.5 cards.
* **Balance does not move.** Touchdowns per game and the tie rate stay within about ±1–2 points in every mode.

## 4. Recommendation

Default deck **H 7, X 4, Y 9, Z 7, S 7, √X 8, I 3, Measure 5, CNOT 5 = 55**.

* The fog is about 40% shorter (6.0 → 3.6 cards).
* Players meet CNOT and the fog more often (1.8 → 2.7 times a game), which is our main extension and a learning
  goal (user-study.md: entanglement).
* M6 C4 gives slightly less time in the fog, but fewer CNOT moments. It is the fallback if M5 C5 still feels slow.

## 5. Limits and next step

* Bots are not people: they show the direction, not the exact numbers.
* **Next step:** the team plays 2–3 Team games with M5 C5 set in the room settings and compares with the current
  deck. If it feels better, change rules.md §3.5 and `DEFAULT_DECK_COUNTS` together, update tests that assume the
  old counts, and update GDD/slides (Q19 in the Q&A uses the old counts).
* This change is separate from the three-qubit proposal (team-three-qubits.md) and can be approved on its own.
