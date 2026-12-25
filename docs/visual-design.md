# Qubit Arena — Visual Design (space theme)

> How the game **looks and feels**. Game rules are in [rules.md](rules.md) and are not changed here.
> The look is taken from the team's Blender prototype (`reference/blender/qubit_touchdown.py`,
> "ORBIT" style). Rounds 4 (2D) and 5 (3D) in [claude-code-prompts.md](claude-code-prompts.md) build it.

| Overview | Goal view (Blue, toward \|+⟩) | Low cinematic |
|---|---|---|
| ![overview](images/blender-overview.jpg) | ![goal view](images/blender-goal-view-plus.jpg) | ![low view](images/blender-low.jpg) |

*Rendered from the Blender prototype. The ball is the star token, resting on \|i⟩ (whose face shows "> <").*

> Colours and type follow [ui-spec.md](ui-spec.md) §2 (new look, 25 Dec 2026). "Cyan accent" in this file now means `ink` `#ECEEF6`.

## 1. Theme

**The board floats in deep space.** There is no table. Six cute glowing "dome" characters sit on a ring,
wrapped in a swirl of thin coloured orbit lines. A glass Bloch sphere hovers above the centre, all under a
starry Milky Way sky. The game should feel playful (characters, bounces, banners) while every number
and arrow on screen stays physically correct.

## 2. Board layout

* The six positions sit on a circle. **The end zones face each other like a football field:
  \|+⟩ (Blue) at the top, \|−⟩ (Red) at the bottom.**
* Going clockwise from the upper left, the order is \|0⟩, \|+⟩, \|−i⟩, \|1⟩, \|−⟩, \|i⟩. This is the
  rules.md §2.1 order, so the circle is the same; it is only rotated so the end zones are at the top and bottom.
* Use the engine, never hard-coded positions:
  * `boardPoint(position)` returns unit-circle coordinates (y up); scale them to the board radius.
    Blender uses a path radius of 4.6 and a dome radius of 0.72.
  * `BOARD_ANGLE_DEG` gives the angles: \|+⟩ 90°, \|−i⟩ 30°, \|1⟩ −30°, \|−⟩ −90°, \|i⟩ −150°, \|0⟩ 150°.
  * `boardEdges()` gives the **13 edges**: one per pair of positions, carrying every gate that uses it.
    * 5 two-way lines: \|0⟩↔\|1⟩ "X, Y", \|+⟩↔\|−⟩ "Y, Z", \|i⟩↔\|−i⟩ "H, X, Z", \|0⟩↔\|+⟩ "H", \|1⟩↔\|−⟩ "H".
    * 8 one-way arrows, labelled "S" or "√X".

### Colours

State colours come from the prototype. Its values are linear emission colours, so they render brighter
and more pastel than the hex values: `litColor` goes half way to
that paler colour, for the 3D board (`board3d/light.ts`) and the SVG characters alike, so they still match the
labels, the map and the cards, and \|0⟩ stays apart from \|−⟩.

| Position | Colour | Hex |
|---|---|---|
| \|0⟩ | orange | `#F79933` |
| \|+⟩ | magenta | `#ED298C` |
| \|−i⟩ | purple | `#9E40F5` |
| \|1⟩ | blue | `#4080EB` |
| \|−⟩ | red-orange | `#ED4A26` |
| \|i⟩ | green | `#40E699` |

| UI role | Hex |
|---|---|
| Gold accent (ball glow, Bloch tip, banners) | `#FFD166` |
| Rim / beam | `#598CFF` |
| Text | `#ECEEF6` |

* Team colours are in ui-spec §2.1: Blue `#3D8CFF`, Red `#FF4646`.
* In Team mode the end zone rings and labels use the team colour ("\|+⟩ BLUE ENDZONE", "\|−⟩ RED ENDZONE").

## 3. Board elements

| Element | Look | Behaviour |
|---|---|---|
| **Dome characters** (one per position) | Half-sphere in the state colour, two white oval eyes, glowing ring underneath. End zones get a second, brighter ring in the team colour and a label. | Gentle floating bob, each with its own phase. Eyes blink every 2–5 s (sometimes a double blink) and drift slowly. **Everyone watches the ball while it flies.** When the ball lands on a character's head it squashes and springs back; the eyes stay the same tall, slanted shape. |
| **Edges** | Thin tube with a colour gradient from one end's colour to the other. One-way edges have a cone arrowhead in the target colour. The gate label sits on its line where no other label can cover it (`edgeLabelAt`): in the middle between neighbours, at 60 % on the arrows across the ring, at 30 % on lines through the centre. | On your turn, edges that start at the ball's position **and** can be played from the current hand glow brighter; every other line steps back to about a third of its light (labels 0.6 in 3D, 0.7 in 2D, so they stay readable; a 3D board lower than 380 px, as in the Tutorial, hides them). The ring under the ball glows brightest. |
| **Orbit swirl** | About 57 thin closed loops around the ring radius, wobbling in and out and up and down, in the six state colours plus white, gold and rim blue. | Three layers rotate at different speeds (0.05, −0.075 and 0.10 rad/s) with a slow brightness pulse. Base opacity 0.26, additive, so the gate lines stay readable; brightness and opacity are adjustable in Settings. |
| **Ball token** | Brown football with white laces and a gold glow ring under it. Cosmetic options (per player): heart, star. | Hidden until the first kickoff. Rests on top of a dome. Idle animation: the football rocks gently, the heart beats, the star sways and twinkles. |
| **Bloch sphere** | Transparent blue glass sphere (radius 1.3, centre 3.2 above the domes' base) floating above the centre; in Goal view it leaves the face of the end zone behind it clear: latitude/longitude grid, x/y/z axes, six coloured dots; the poles and \|±i⟩ are labelled in Goal and Low view only, because from higher up the labels would cover the board. A white state vector with a gold tip. A thin beam and a double ring "pad" link it to the board. | Its +x (\|+⟩) axis points at the board's \|+⟩ so sphere and board read the same way. The vector animates together with the ball (§4). |
| **Sky** | Procedural deep space: two star layers (many faint, some bright) and a faint nebula band. It is one canvas behind the whole app (ui-spec §2.4); the 3D board is transparent and shows it. | Turns 0.004 rad/s; the faint stars twinkle. A still picture with reduced motion. |

### Our extension: partner qubit and fog

The Blender prototype has no CNOT, so this part is new design:

* **Partner sphere:** a second, smaller Bloch sphere beside the main one, labelled "partner", with a cyan
  accent (architecture.md §7.2). It starts at \|+⟩ at every kickoff. In Solo it is on the board only while it is linked with the ball; its state is
  always in the Quantum state window.
* **Fog (ball entangled):**
  * The ball token is hidden and a slow nebula cloud covers the board centre.
  * The characters look around, confused.
  * Both Bloch vectors shrink to the centre (length 0) and pulse.
  * A glowing link joins the two spheres while they are entangled.
  * The state panel shows the 4 amplitudes (rules.md §4.4).
* **Team (three qubits, rules.md §4):** two partner spheres, Blue (soft blue accent) beside Blue's end zone and Red
  (soft red accent) beside Red's, outside the ring so they cover no dome or line. Only the partners that share the fog shrink and get a link (in their team colour).
  The cloud takes the deep team colour of the fog's owner (blue, red, or deep purple for both) and is labelled
  "fog (Blue)", "fog (Red)" or "fog (both)" below the ball sphere. The state panel shows the 8 amplitudes.
* **Leaving the fog:** a CNOT that undoes it or a Measure shrinks the cloud into the ball at its new position.

## 4. Animations (from engine events)

The client turns the engine's `log` / events into a queue of animations. Default speed is 1 s per move,
with a speed setting.

| Event | Banner (centre top) | Motion |
|---|---|---|
| `CARD_PLAYED` (gate) | `H:  \|0⟩ → \|+⟩` | Ball hops along an arc to the target (height 1.1; 0.35 if it stays), smoothstep easing. At the same time the Bloch vector **rotates about the gate's axis**: X about x by 180°, Y about y by 180°, Z about z by 180°, H about (x+z)/√2 by 180°, S about z by 90°, √X about x by 90°, I none. |
| `CARD_PLAYED` with `MEASURED` | `MEASUREMENT  P(0)=50%  P(1)=50%`, then `RESULT: \|1⟩` or `FAILED PUNT: stays at \|0⟩` | Ball shakes and the Bloch tip pulses, then the ball hops (high if it moved) while the vector slerps to the result. |
| `CARD_PLAYED` CNOT | `CNOT: ball enters the fog` / `leaves the fog → \|1⟩` / `phase kickback: partner → \|−⟩` | Fog in or out (§3). The vectors interpolate between the reduced Bloch vectors. |
| `TOUCHDOWN` | `TOUCHDOWN!  BLUE TEAM (P2)` | Ball bounces and spins on the end zone dome. |
| `KICKOFF` | `KICKOFF  (Blue)  die = 0` | Ball appears at the centre and makes a high hop (2.2) to \|0⟩ or \|1⟩. The partner vector resets to \|+⟩. |
| `OPENING_ROLL` | `BLUE ROLLS 5` … `TIE 3-3 — ROLL AGAIN` … `BLUE STARTS (5-2)` | A card with one die per side; a gold ring marks the higher one. |
| *(derived on the client)* ball moved into the other side's zone | `NO SCORE — Red's endzone` | — |
| *(derived on the client)* ball stayed in your own zone | `NO SCORE — must leave and re-enter` | — |
| `TIME_UP`, `CHALLENGE_STARTED`, `CHALLENGE_RESULT`, `GAME_OVER` | `TIME UP!`, `QUANTUM CHALLENGE!`, `BLUE: CORRECT!`, winner text | Banner only. |

Turn on **reduced motion** in Settings to stop the bob, the swirl and the idle animations. Moves still
animate, but shorter.

## 5. Camera (3D, round 5)

| View | Use |
|---|---|
| **Goal view** *(default online)* | Camera behind the opponent's end zone, looking at **your own** end zone, high enough that the Bloch sphere does not hide it. Blue looks toward \|+⟩, Red toward \|−⟩, so your goal is always "up". |
| Overview | From the \|−⟩ side, high. Like every fixed view, it stands at the distance that fits the board (ui-spec §7.2). |
| Top | Straight down, \|+⟩ at the top. |
| Ball cam | Behind the ball, looking toward the active player's goal. |
| Low cinematic | Low corner shot for menus, the result screen and demo videos. |

In 2D (round 4) use the top view, rotated so the **viewer's own end zone is at the top** (Blue: \|+⟩ up;
Red: \|−⟩ up). Spectators see Blue's orientation.

## 6. Controls and HUD

* **Hand:** the player's 4 cards along the bottom.
  * Selecting a card **previews** its destination. The card shows `H → \|+⟩`, the target dome glows and the
    edge lights up (computed with the shared engine, rules.md §6.1 step 2).
  * Measure shows `→ \|0⟩/\|1⟩ 50 %`, or `failed punt` at \|0⟩/\|1⟩.
  * Confirm with **Play Card**.
* **Arrow keys** (optional shortcut from the prototype): ↑ ↓ ← → plays a card from your hand whose edge
  points that way on screen, following the current camera. "Up" in goal view means "toward my end zone".
  The shortcut never picks I or Measure, needs a direction within ~70° (dot > 0.3), and shows its
  options ("↑ \|+⟩ (H)"). It only sends a normal `PLAY_CARD` intent, so it cannot break a rule.
* **HUD** (layout from architecture.md §7.2):
  * Score panel per side with its end zone ("BLUE (+ endzone): 2").
  * Turn indicator, target score, game clock and turn timer, draw-pile count.
  * State panel: \|ψ⟩ = α\|0⟩ + β\|1⟩, P(0) = \|α\|², P(1) = \|β\|², the Bloch (x, y, z), and the note
    "global phase does not move the ball" when a phase is shown.
  * A **minimap** (small flat board with the ball) in the top-left corner of 3D views.
  * The banner (§4) in the top centre.

## 7. Settings (client only, per player)

* Ball shape: football, heart or star.
* Animation speed.
* Swirl brightness and opacity.
* Camera view.
* Reduced motion.
* Show or hide gate labels.

None of these affect the game state.

## 8. Not taken from the prototype

| Prototype feature | Why it is not used |
|---|---|
| Borrow card | Not in rules.md (team decision, 11 Nov 2026: CNOT only). |
| Solo with no target or time limit | rules.md §5 defaults apply. |
| Interactive kickoff and dice buttons | The server rolls everything (rules.md §10). The dice are shown as animations only. |
| One-computer hand panel | Online play hides opponents' hands (rules.md §9). |
| HDRI import, debug and self-test panels, legacy-object cleanup | Blender-only tooling. |
