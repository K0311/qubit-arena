# Proposal: three qubits in Team mode

**Status: PROPOSED — needs team approval.** Nothing here is a rule yet. `rules.md` stays the source of truth until
the team agrees and the text in §4 below is copied into it. No code is written before that (CLAUDE.md golden rule 1).

![Team board mock-up](team-three-qubits-board.svg)

## 1. Why

* The advisor asked how the game could become harder. Today the game has one partner qubit, and CNOT
  always does the same thing: it hides the ball in the fog, and a second CNOT brings it back.
* With one partner per team, CNOT becomes a contest. Each team owns a fog, and the two teams can pass
  entanglement back and forth. This adds strategy without a new board or new card types.
* Players can learn one more idea: **entanglement between three qubits** (a GHZ-type state), and how measuring one
  qubit can leave the other two entangled.

## 2. Design in one picture

* **Solo (1v1): no change.** Two qubits, as in rules.md §4.
* **Team (2v2): three qubits.**
  * The football stays on the **same six-square board**.
  * Blue has a **Blue partner** and Red has a **Red partner**. Both start at |+⟩ at every kickoff.
  * A **CNOT card uses the partner of the player's own team** as control, with the football as target.
  * Players still cannot play cards on a partner (as in rules.md §4.2).

### Why not a board with 8 squares?

Three qubits have 8 basis states, but H and S quickly move the state off them. The states the cards can reach
are 3-qubit stabilizer states (1,080 of them), so they cannot be drawn as squares. With this design, the football
alone is still always on one of the six squares or in the fog, so the existing board and fog rules keep working.

## 3. What happens in play (checked with the gate matrices)

Starting with both partners at |+⟩ and the ball at |0⟩. "Length" is the reduced Bloch vector length; 0 means
entangled.

| Moves | Ball | Blue partner | Red partner | Meaning |
|---|---|---|---|---|
| Blue CNOT | fog | 0 | 1 | Ball in **Blue's fog** |
| Blue CNOT, Blue CNOT | back to \|0⟩ | 1 | 1 | Blue releases its own fog (as today) |
| Blue CNOT, Red CNOT | fog | 0 | 0 | **Three-way fog**: ball entangled with both partners |
| Blue CNOT, Red CNOT, Blue CNOT | fog | 1 | 0 | **Fog passes to Red**: only Red's CNOT or a Measure can free it now |
| Blue CNOT, Red CNOT, Red CNOT | fog | 0 | 1 | Red undoes its part; back to Blue's fog |
| Blue CNOT, Red CNOT, Measure | \|0⟩ or \|1⟩ | 0 | 0 | Ball is back on the board, but **the two partners stay entangled with each other** |
| Red CNOT with the ball at \|+⟩ | \|+⟩ | 1 | 1 | Nothing happens (as today) |

The strategy that follows: a team that hides the ball in its own fog can release it later, on its own turn.
The other team cannot release that fog with CNOT. It can only measure the ball (3 Measure cards in the deck)
or make the fog three-way.

## 4. Draft rule text (to copy into rules.md after approval)

### §3.4 CNOT card (replace)

Two-qubit gate: **control = a partner qubit, target = football**. In Solo the control is the only partner. In Team
the control is **the partner of the player's own side** (Blue players use the Blue partner, Red players the Red
partner). See §4.

### §4.1 State model (add)

* In Team mode the engine stores the **three-qubit state** as 8 complex amplitudes in the basis |b r f⟩, where
  *b* = Blue partner, *r* = Red partner, *f* = football (lowest bit).
* A single-qubit gate G on the football is applied as **I ⊗ I ⊗ G**. Blue CNOT is the 8×8 CNOT with control *b*
  and target *f*, and Red CNOT is the same with control *r*. Both are built from the matrices, never written out by hand.
* All cards are still Clifford operations, so the football is always one of the six positions or maximally
  entangled (fog). Assert this after every move in debug builds, as today.

### §4.2 Partner qubit (add)

* In Team mode both partners start at |+⟩ at every kickoff, and both reset after a touchdown.
* The UI shows each partner on its own small Bloch sphere beside that team's end zone.

### §4.4 Rules in the fog (add)

* The fog rules are unchanged: no scoring in the fog, single-qubit cards still apply, and Measure collapses the
  football to |0⟩ or |1⟩ with the partners collapsing to the correlated state.
* A CNOT returns the ball to a position only when the result says so (football reduced Bloch length ≈ 1). The
  engine decides this from the state, never from a list of cases.
* The fog's colour shows which partners are entangled with the football: blue, red, or purple for both. This is
  read from the partners' reduced Bloch vectors (length ≈ 0), so it is shown only while the ball is in the fog.
* The move preview stays the same: "stays in fog", "leaves fog → position", or "measure: … ".

## 5. Open questions (with the default we would use)

| # | Question | Default |
|---|---|---|
| Q1 | Change the number of CNOT cards in Team (now 3)? | **No.** Keep 55 cards; recheck with simulation (Blue vs Red win rate, fog time, tie rate). |
| Q2 | Show who "owns" the fog in words too, not only colour? | **Yes**, for colour-blind players: "Fog (Blue)", "Fog (Red)", "Fog (both)". |
| Q3 | Bot changes? | Greedy bot uses its own side's CNOT in `outcomes()`; no other change. |
| Q4 | Tutorial? | Lesson 5 (CNOT and fog) stays 2-qubit. Add an optional "Team fog" tip in Team games only. |

## 6. Work if approved (estimate: 2–3 weeks, after the Tutorial)

1. **rules.md** §3.4 and §4 from this file; **test-plan.md** new IDs below. (docs)
2. **Engine (tests first):** n-qubit state helper, 8×8 gates by Kronecker product, side-aware CNOT, fog owner,
   invariants, simulation run of 10,000 games in Team mode.
3. **Protocol and server:** state message carries `partners: { BLUE, RED }` in Team mode (Solo keeps one).
4. **Client:** two partner pads, fog colour and label, move preview, state panel with 8 amplitudes.
5. **Bot:** side-aware CNOT outcome.

### Proposed test IDs

| ID | Check |
|---|---|
| T-C3-01 | Blue CNOT with ball at \|0⟩, \|1⟩, \|i⟩, \|−i⟩ → fog owned by Blue only |
| T-C3-02 | Same CNOT twice → back to the starting position, both partners \|+⟩ |
| T-C3-03 | Blue CNOT, Red CNOT → three-way fog; then Blue CNOT → fog owned by Red only |
| T-C3-04 | Three-way fog + Measure → ball at \|0⟩/\|1⟩ (50/50), partners entangled with each other |
| T-C3-05 | Ball at \|+⟩: either CNOT changes nothing; ball at \|−⟩: phase kickback on that team's partner only |
| T-C3-06 | Solo games are byte-for-byte unchanged (same seed → same game as before) |
| T-C3-07 | Simulation: 10,000 Team games with no invariant failure; report fog time and win rates |
