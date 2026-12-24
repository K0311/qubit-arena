# Qubit Arena — User Study Kit

Used in the Testing step of the game development process (roadmap phase 7). Implements the user evaluation in [test-plan.md](test-plan.md) §4.
The questions below are also the content for the in-game study pages (prompt P-7.3).

> ✓ Approved by the project advisor (Rawesak Tanawongsuwan) on 11 Nov 2026. No further approval or ethics review is needed before collecting data.
>
> **Changed on 17 Dec 2026 (confirm with the advisor):** the pre-test and the post-test now use **one set of 10 questions** (the old Set A and Set B together) instead of two sets of 5, and the tutorial covers lessons 1–5 so the CNOT question has been taught. The study runs inside the game (`/study`, P-7.3).

## 1. Procedure (about 30 minutes)

| Step | Time | What happens |
|---|---|---|
| 1 | 2 min | Welcome, explain the study, consent form |
| 2 | 6 min | **Pre-test**: the 10 questions of §3 |
| 3 | 7 min | Tutorial lessons 1–5 |
| 4 | 15 min | One game (Solo or Team 2v2, against people or bots) |
| 5 | 8 min | **Post-test**: the same 10 questions + survey |

About 40 minutes in all. Each participant gets a code from the facilitator (e.g. `P07`) and opens `/study?code=P07`.

**The UI stays frozen while data is collected.** Survey items 2, 4, 5 and 6 are about the interface, so answers can be compared only if every participant saw the same one. From the merge of UI-15 (roadmap phase 6.5) until the last participant, change the UI only to fix a bug, and write down the date and which participants came before it.

**Same questions twice.** Answering the same questions again can raise the post-test score on its own (the testing effect). The game limits this:
* The questions and their choices come in a new random order each time.
* Nothing says whether an answer was right, and the correct answers appear only after the post-test.
* The result records whether the game ended in a Quantum Challenge, whose questions are like these, so the analysis can check those participants separately.
* The analysis also reports each question on its own, not only the total.

## 2. Consent text (shown before the pre-test)

> You are invited to try Qubit Arena, a game for learning basic quantum computing, as part of a senior project at the Faculty of ICT, Mahidol University. You will answer a short quiz, learn the game in a tutorial, play one game, then answer the same quiz again and a short survey. It takes about 40 minutes. Participation is voluntary and you may stop at any time. We record your quiz answers, survey answers and basic game statistics with an anonymous participant code; we do not record your name. Results are used only for this project report.
>
> ☐ I agree to take part.

Collected background (optional): year of study, programme, prior quantum computing experience (none / heard of it / studied it).

## 3. Learning check

One set of 10 multiple-choice questions, used for both the pre-test and the post-test. One point per correct answer (0–10). ✓ marks the correct answer.
All answers follow [rules.md](rules.md) §3 and §4. The server holds the questions and the answers (`apps/server/src/study/questions.ts`) and never sends an answer before the post-test is done.
Question ids: Q1–Q5 were Set A, Q6–Q10 were Set B.

1. The ball is at \|0⟩. You play **H**. Where does it go?
   a) \|1⟩ b) \|+⟩ ✓ c) \|−⟩ d) It stays at \|0⟩
2. The ball is at \|+⟩. You play **Measure**. What happens?
   a) It always goes to \|0⟩ b) It stays at \|+⟩ c) 50 % \|0⟩, 50 % \|1⟩ ✓ d) It goes to \|−⟩
3. The ball is at \|+⟩. You play **S**. Where does it go?
   a) \|i⟩ ✓ b) \|−i⟩ c) \|−⟩ d) \|0⟩
4. You are Blue (end zone \|+⟩). The ball is at \|0⟩. Which card scores in one move?
   a) X b) Z c) H ✓ d) Measure
5. The partner qubit is at \|+⟩ and the ball is at \|0⟩. You play **CNOT**. What happens?
   a) Nothing b) The ball goes to \|1⟩ c) The ball becomes entangled and enters the fog ✓ d) The ball scores
6. The ball is at \|1⟩. You play **H**. Where does it go?
   a) \|0⟩ b) \|+⟩ c) \|−⟩ ✓ d) It stays at \|1⟩
7. The ball is at \|i⟩. You play **Measure**. What happens?
   a) 50 % \|0⟩, 50 % \|1⟩ ✓ b) It stays at \|i⟩ c) It always goes to \|1⟩ d) It goes to \|−i⟩
8. The ball is at \|i⟩. You play **S**. Where does it go?
   a) \|+⟩ b) \|−i⟩ c) \|−⟩ ✓ d) \|0⟩
9. You are Red (end zone \|−⟩). The ball is at \|1⟩. Which card scores in one move?
   a) H ✓ b) X c) Z d) S
10. The partner qubit is at \|+⟩ and the ball is at \|+⟩. You play **CNOT**. What happens?
   a) Nothing changes ✓ b) The ball enters the fog c) The ball goes to \|−⟩ d) The ball goes to \|0⟩

## 4. Survey (after the post-test)

5-point Likert scale: 1 = strongly disagree … 5 = strongly agree.

| # | Aspect | Statement |
|---|---|---|
| 1 | Ease of use | The rules of the game were easy to understand. |
| 2 | Ease of use | The interface was easy to use. |
| 3 | Gate understanding | After playing, I understand what each gate card does to the ball. |
| 4 | Gate understanding | The move preview helped me predict the result of a card. |
| 5 | Visual clarity | The Bloch sphere and state panel made the quantum state clear. |
| 6 | Visual clarity | It was clear which actions I could take on my turn. |
| 7 | Engagement | The game was interesting and enjoyable. |
| 8 | Engagement | I would like to play the game again. |
| 9 | Team interaction | (Team 2v2 only) Playing in a team helped me plan better moves. |
| 10 | Team interaction | (Team 2v2 only) The team chat was useful. |

Open questions:
- What was the most confusing part of the game?
- What helped you learn the most?
- Any other comments?

## 5. Data and analysis

* Store: participant code, background, pre score, post score, each answer with the order it was shown in and the seconds taken, survey answers, mode played, game length and result, whether the game had a Quantum Challenge, timestamps. No names. Saved on the server per participant code (`study_participants`, architecture.md §8).
* Export as CSV (P-7.4): start the server with `ADMIN_TOKEN` set, then `ADMIN_TOKEN=… pnpm study:export results.csv --server http://<host>:8080`. One row per participant code: step reached, background, pre and post score and gain, the question order of each test, and for every question in each test the answer (letter as in §3), right or wrong, position shown and seconds; the game (mode, side, seconds, score, winner, end, challenge); Likert 1–10 (9–10 empty after Solo); open answers; time stamps. Open answers that start like a spreadsheet formula get a leading `'`.
* Report (prompt P-7.5):
  * Mean and median pre vs post score; per-question correct rate before vs after (the same question both times).
  * Paired comparison (Wilcoxon signed-rank test, because scores are small integers and samples are small). Report the p-value and effect size; do not over-claim with small n.
  * Likert: median and distribution per item; group by aspect.
  * Summary of open answers by theme.
