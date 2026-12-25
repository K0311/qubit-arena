# Screenshot review (UI-15)

Every screen in ui-spec §3 at 1920 × 1080, taken with `pnpm --filter @qa/e2e screens` on 25 Dec 2026 against
the e2e test server (`TEST_SEED=7`, 18-card `TEST_DECK`). This is the redesigned UI of roadmap phase 6.5, compared with
[docs/ui-spec.md](../../docs/ui-spec.md) and [docs/design-handoff/DESIGN-SPEC.md](../../docs/design-handoff/DESIGN-SPEC.md).
It replaces the P-4.4 review of 16 Nov 2026, which showed the old UI. Where the design and the real game disagree
(DESIGN-SPEC §2) the game wins; those differences are not repeated here.

## Screens

| File | Screen (spec) | Notes |
|---|---|---|
| 01-main-menu | Main menu (§4) | Headless Chromium shows the 2D scene |
| 02-mode-select | Choose a mode (§4) | |
| 03-lobby | Lobby (§5) | Has a Watch button, which the design leaves out |
| 04-room-host, 05-room-guest | Room (§6) | The deck row shows the real 55-card deck; only the e2e server deals 18 cards |
| 10/11-game-solo-3d | Game, Solo (§7) | Blue sees \|+⟩ at the far end, Red sees \|−⟩ |
| 12-game-move-preview | Move preview (§7.3) | Card picked with key `1` |
| 13-game-card-hover-detail | Same, pointer on the card | |
| 14/15-quantum-challenge | Quantum Challenge (§9) | No timer: the game has none |
| 16-result | Result (§10) | |
| 17-game-team-3d | Game, Team (§7) | Three spheres: ball, Blue partner, Red partner |
| 18-game-solo-2d | 2D board | |
| 19-game-spectator | Spectator | No hand, no chat |
| 20-settings, 21-about-card-library | Settings (§12), About (§8) | |
| 22-tutorial | Tutorial (§11) | |
| 23-sign-in, 31-account-profile | Account (§16) | |
| 30-leaderboard | Leaderboard (§17) | Two ranked players, so the third step is empty |
| 40 to 46-study | Study (§18) | Not in the design; built from the shared parts |
| 50-bar-in-room, 51-bar-study, 52-bar-connection-lost | Bars over every page (§3) | 50 is the browser's Back button during a game |

## Checks

Measured in the browser at 1280 × 720 and 1920 × 1080, with Reduce motion on "Always reduce":

| Check | Result |
|---|---|
| Text contrast (4.5:1, large text 3:1) | Passes on the pages, the tutorial and the Solo and Team games, except disabled buttons (WCAG exempts them). Text drawn inside SVG was not measured |
| Buttons, links and fields have a name | All |
| Tab key | A focus ring on every stop of the menu pages |
| Reduce motion | No CSS animation keeps running |
| Fonts | Only Fraunces, IBM Plex Sans and IBM Plex Mono |
| Sideways scrolling | None |
| Keys 1–4, Enter, Esc | `1` and Esc in this tour, the rest in the client's unit tests |

## Fixed in UI-15

* "Always reduce" stopped only some animations; one rule in `theme/global.css` now covers all of them.
* On the 3D board, the \|−i⟩ label (4.2:1) and the dimmed gate labels (3.7:1) were too dark.
* The CNOT card said "Entangle with partner", but CNOT does not always entangle (rules.md §3.4). It says "Partner controls ball".
* The in-room bar offered **Back to game** during the post-test and the survey.
* A new step of the study opened scrolled down when the step before it was long.

## Fixed after the review

* 3D board: the ball's sphere covered the far end zone, and gate labels lay on top of each other. Measured at 1440 × 900,
  no two labels overlap in Goal view, for Blue and Red, Solo and Team. On a low board (Tutorial) the labels are smaller and
  the dimmed ones are hidden.
* Team: the partner spheres covered a label and a line; they now float outside the ring beside their end zones.
* 2D board: "Y Z" and "√X" overlapped, and the dimmed labels were too faint.
* Quantum state panel: the formula, the Bloch vector and the global phase are folded under **Show the maths**.
* Result: after a Quantum Challenge the big score is the Challenge score, not 0 : 0. The winning side sees confetti.

## New board look (teammate's patch)

* Softer domes, tall eyes, glow, round lines and a bigger board, as in the design.
* Kept from before: lines you cannot play step back, end zone rings use the team colour, and the ball's sphere leaves
  the far end zone's face clear. Tests in `layout.test.ts` hold the last one, and that no partner sphere covers a dome.
* Solo: the partner's sphere is on the board only while it is linked with the ball.
* These screenshots come from a browser without a graphics card, so they show the board without the glow.

## Left for the team

* Play three whole games with the new UI (Solo, Team, Study) before 16 Feb.
* Try the 3D board on a phone and on a laptop without a graphics card: these pictures come from software rendering.
* In development only (`pnpm dev`), opening another address while a tutorial lesson is open can stay on "Loading…", because
  React StrictMode mounts the screen twice. It does not happen without StrictMode, which production builds do not run.
