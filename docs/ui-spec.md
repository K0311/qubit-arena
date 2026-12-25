# Qubit Arena — UI Specification

This file says **what every screen shows, where it goes and what colour it is**. Round 4 (2D client) and round 5 (3D, animation, tutorial) build the client from it.

Which document wins:

1. **[rules.md](rules.md)** — game rules. Always wins.
2. **[visual-design.md](visual-design.md)** — the **board itself**: positions on screen, dome characters, state colours, edges, orbit swirl, Bloch sphere, fog, animations and camera (from the Blender prototype).
3. **This file** — everything **around** the board: screens, HUD panels, gate cards, overlays, settings, test ids.

**Visual references** are in [`docs/design/`](design/). They set the *mood* of the first version (dark space, neon frames, glowing panels, card style); the look is now §2. Several of them show game content that does **not** match our rules; §15 lists every difference. Never copy game text, effects or the board layout from a reference image.

---

## 1. Global rules

| Topic | Rule |
|---|---|
| Design size | 1440 × 900. The game stage fills the window; it scales down below 1280 × 760 and up past 1440 × 900 (§7.0). The layout must still work at **1280 × 720**. Mobile is out of scope; the menus and lobby still fit a phone, and the game screen asks a phone held upright to turn sideways. |
| Background | One night sky for the whole app, drawn in code (§2.4 Sky) — **never ship the reference PNGs as assets**. |
| Frames | Panels are rounded rectangles (radius 16–24) with a 1.5 px `stroke/subtle` border and `surface/panel` at ~85 % opacity. Important panels get a coloured border plus a soft outer glow in the same colour (see `ref-03`, `ref-04`). |
| Kets | Every state label (\|0⟩, \|+⟩, \|−i⟩ …) uses **IBM Plex Mono**. Use the real minus sign "−" (U+2212). |
| Colour is never the only signal | Teams also have a label (BLUE/RED) and seat (P1…P4); gate cards always show their letter. |
| Hidden information | Follow rules.md §9 exactly: own hand and teammate's hand visible; opponents show **card backs + count only**; nothing about the deck order, seed or future quiz questions is ever rendered or stored in the client. |
| Source of truth for moves | Board positions, edges and every preview come from `@qa/engine` (`boardPoint()`, `boardEdges()`, preview on the public state). Never hard-code a position or a move in the client. |
| Language | UI text in English for version 1. Keep all strings in one file (`src/i18n/en.ts`) so Thai can be added later. |
| Reduced motion | Setting "Reduce motion" (and `prefers-reduced-motion`) follows visual-design §4: idle animations stop, moves still animate but shorter. |

## 2. Design tokens

> **New look since 25 Dec 2026** ("a lab notebook in space"): the 3D board is the hero, with thin lines and quiet type over it. It replaces the first look (Orbitron, cyan, neon glow); do not bring that back. The full design is [design-handoff/DESIGN-SPEC.md](design-handoff/DESIGN-SPEC.md); the plan and the team's decisions are in [proposals/ui-redesign.md](proposals/ui-redesign.md). Screens change one at a time (UI-1 to UI-15 in the roadmap). Until a screen's turn comes, its layout in this file still holds, and "cyan" there means `ink`. Where the design and rules.md disagree, rules.md wins.

The values are in `apps/client/src/theme/tokens.css` and, for three.js and SVG, in `theme/tokens.ts`. Change both; `tokens.test.ts` compares them and checks text contrast (4.5:1).

### 2.1 Colours

| Token | Value | Use |
|---|---|---|
| `space` | `#05071A` | Page background under the sky |
| `card` | `#1C2038` | Panels |
| `well` | `#141729` | Inputs, rows |
| `hud` | `rgba(11,14,31,.82)` | Bars floating over the board |
| `band` | `#A98BF5` | Panel header, the same on every panel; its text is `on-band` `#141729` |
| `ink` | `#ECEEF6` | Main text; primary button fill, with `on-light` `#0B0E1F` text |
| `soft` | `#A3A9C2` | Secondary text and every small label people must read |
| `faint` | `#6B7190` | Decoration only: 3.3:1 on a panel, too low for text |
| `hair` / `frame` | `rgba(236,238,246,.12)` / `.86` | 1 px borders / 3 px panel border |
| `accent` | `#E86AA6` | Small use only: line above a title, focus ring, "you" |
| `gold` | `#FFD166` | Active turn, timer, **move preview**, selected card, touchdown, Quantum Challenge |
| `fog` | `#B48CFF` | **Fog** / entanglement |
| `ok` | `#3EE69A` | Ready, online, success, "not entangled" |
| `error` | `#FF8A8A` | Error text |
| `blue` / `blue-soft` | `#3D8CFF` / `#8DB8FF` | Blue side: fill, ring / text. Text on the fill is `on-light` |
| `red` / `red-soft` | `#FF4646` / `#FF8C8C` | Red side: fill, ring / text. Text on the fill is `on-light` |

The six **state colours** (orange \|0⟩, magenta \|+⟩, purple \|−i⟩, blue \|1⟩, red-orange \|−⟩, green \|i⟩) are defined in visual-design §2 and used for the dome characters and for ket labels on the board. They did not change.

### 2.2 Gate card colours

One colour per gate **family**, so X, Y and Z share amber. The big letter on the card tells them apart (§1: colour is never the only signal).

| Cards | Family | Hex |
|---|---|---|
| H | Hadamard | `#A98BF5` violet |
| X, Y, Z | Pauli | `#F0B84A` amber |
| S | Phase | `#3CC4B0` teal |
| √X | Root | `#8CD05A` green |
| I | Identity | `#A3ADC8` slate |
| Measure | Measure | `#5FB8E8` sky |
| CNOT | Two-qubit | `#F07DB4` pink |

### 2.3 Type

| Font | Weight | Use |
|---|---|---|
| Fraunces (variable, `opsz`) | 500 | Screen titles and headings only |
| IBM Plex Sans | 400, 500, 600 | Buttons, names, text, scores (`.num`: its zero is plain) |
| IBM Plex Mono | 400, 500, 600 | Kets, clocks, codes, small labels |

Self-hosted with `@fontsource` so the game works offline at the demo. IBM Plex has no ⟩, → or √, so the browser takes those from a system font, as it did before.

### 2.4 Spacing and effects

* Spacing scale 4 / 8 / 12 / 16 / 24 / 32. Panel radius 20, button radius 10.
* No neon glow. Gold may still light the active player and the selected card until their screens are restyled.
* **Panel:** `card` body, 3 px `frame` border, violet `band` header (44 px; 34 px in the game) with the title in small mono capitals and extra information at the right end. A blue or red frame marks a team, gold marks what counts now. Bars that float over the board (score, clocks) use `hud` and a thin border instead.
* **Buttons:** Primary (`ink` fill, `on-light` text, → at the right end that moves 4 px on hover, height 48) and Secondary (transparent, `hair` border, height 44). There is no red button: in "Leave?" the primary button is **Stay**.
* **Segmented control:** `hair` border, selected part `rgba(236,238,246,.14)` with `ink` text. **Switch:** 44 × 26, `ink` when on. **Stepper:** − value + in one box. **Input:** height 48, `well` fill.
* **Pill:** mono 11, `hair` border, no fill. **Modal:** `scrim` behind a panel. **Toast:** `hud-solid`, thin border, `error` border for errors.
* **Sky** (`components/space-background.tsx`, `sky/sky-renderer.ts`): one WebGL canvas outside the routes, so the stars do not jump when the screen changes, and the 3D board shows it through. At most 30 frames a second and 1.5 device pixels; a still picture with reduced motion or on a machine that cannot keep up; a CSS sky when there is no graphics card. No three.js on the menus.
* **Notebook lines:** a 32 px `line` grid that fades out at 34 % of the height (on the main menu it fades out to the right instead, before the board) and a pink margin line at x = 44 (not in the game, not under 1200 px).
* **Page header** (`components/ui/page-head.tsx`): number and name ("No. 02 — Play", mono, `accent`), serif title 64 px (48 px in windows up to 800 px high), Back button at the right.
* **Dome characters** (`components/character.tsx`): the board's characters drawn in SVG for menus, so they work without a graphics card. They bob and blink; still with reduced motion.
* Keyboard focus: 2 px `accent` outline, 3 px away.

---

## 3. Screens and routes

| # | Screen | Route | Reference image |
|---|---|---|---|
| 1 | Main menu | `/` | `ref-01-main-menu.png` |
| 2 | Mode select | `/play` | `ref-03-mode-select.png` |
| 3 | Lobby | `/lobby?mode=solo\|team` | — |
| 4 | Room (waiting) | `/room/:code` | `ref-06` (left half) |
| 5 | Game — Team 2v2 | `/game/:id` | `ref-07` (log); board: visual-design |
| 6 | Game — Solo 1v1 | `/game/:id` | board: visual-design |
| 7 | Quantum Challenge | overlay on `/game/:id` when phase = `CHALLENGE` | `ref-04-quantum-challenge.png` |
| 8 | Result | overlay on `/game/:id` when phase = `FINISHED` | `ref-06` (right half) |
| 9 | Tutorial | `/tutorial/:lesson` | — |
| 10 | Settings | `/settings` | `ref-06` (toggles) |
| 11 | Card library / About | `/about` | `ref-02-gate-cards.png` |
| 12 | Study pages | `/study?code=…` | §18, from [user-study.md](user-study.md) |
| 13 | Account (sign in, profile) | `/account` | — (§16) |
| 14 | Leaderboard | `/leaderboard` | — (§17) |

Phase names are the engine's: `LOBBY`, `KICKOFF`, `PLAYING`, `CHALLENGE`, `FINISHED`.
Reconnecting, errors and "waiting for server" are shown as a toast or a banner; they are not separate routes. When the connection is lost, an amber bar 40 px high fills the top of the window: "**Connection lost** Reconnecting… This happens automatically; no need to reload." There is no Retry button, because the client retries by itself. The page, or the game, moves down so nothing is covered. The first "Connecting…" uses the same bar in dark, over the page. Toasts sit bottom centre as glass cards with a coloured left bar and icon (cyan `i` info, red `!` error) and a × to dismiss; they also fade after 4 s.
A player who leaves the room or game screen without pressing Leave (the browser's Back button, a menu link) is still in the room on the server. Every other screen then shows a bar at the bottom left: a green dot, "**In room** Solo 1v1 · QX7-42 · 1 / 2 seated" (or "game running", "game finished") with **Back to room →** (or **Back to game →** once it has started) and **Leave**. The page ends above the bar. On `/study` the bar hides once the game is over, so nobody goes back to the board during the quiz or the survey.

---

## 4. Main menu (`/`) and mode select (`/play`)

**Main menu** (`ref-01`):

* **Left column** from x = 80, `min(420px, 32vw)` wide: "No. 01 — Qubit Arena", the title **"Qubit Arena"** (Fraunces, 64–104 px), tagline **"Play. Learn. Master Quantum."**, one line explaining the game, then the menu.
* **Menu**, numbered 01–05: **Play** (light bar, 60 px) · **Tutorial** · **Leaderboard** · **Settings** · **About** (52 px rows with thin dividers). No "Quit" — it is a web page.
* **Board** on the right, in a figure plate with four corner marks and the caption "Fig. 1 The Qubit Touchdown board, live": the 3D board without ball, kets or game state, seen from low in front of the |−⟩ end zone and drifting a few degrees. Callouts with leader lines follow the Bloch sphere and both end zones. It loads after the text, stands still with reduced motion or on a slow machine, and becomes a flat CSS drawing when there is no graphics card.
* **Top right:** a guest's name with a pencil icon and a **Sign in** button; a signed-in player sees **Account** and the account name, which opens `/account` (§16). Clicking the guest name turns it into a field with ✕ and ✓: Enter saves ("Name saved" toast), Esc cancels, an empty name shows an error under the field. A name has 1–24 characters.
* **Footer:** version and "Senior project · Faculty of ICT, Mahidol University".
* Up to 1100 px wide the callouts are hidden; up to 900 px the plate is hidden too and the board sits above the text.

**Choose a mode** (`/play`, "No. 02 — Play"): three equal cards, at most 620 px high (one column up to 1000 px). Each card: header band (tag and a short note), the match-up as dome characters with a "Fig. 2" caption, title, text, two fact rows, buttons at the bottom.

| Card | Band | Figure | Text | Facts | Button |
|---|---|---|---|---|---|
| **Solo 1v1** | ● Online · 2 players | 1 blue, 1 red dome | "Compete against another player online." | Players 1 vs 1 · Opponent Online player | Select |
| **Team 2v2** | ● Online · 4 players | 2 blue, 2 red domes | "Blue P1, P2 vs Red P3, P4. Plan with your partner in team chat." | Players 2 vs 2 · Chat Team chat | Select |
| **Bot Arena** | Vs bot · No waiting | blue dome, red robot dome with an antenna | "Practise against bots right away, no other players needed." | Opponent Bot · Difficulty **Easy · Hard** (Hard selected) | **Solo vs Bot** · **Team with Bots** |

There is no local or hot-seat mode (out of scope). "Select" opens the lobby filtered to that mode. Bot Arena buttons send `BOT_GAME`: the server opens a private room "Bot Arena" with the player in P1 and bots (rules.md §10) in every other seat, and starts at once, so the game screen opens directly. In Team the player's partner P2 is a bot too.

## 5. Lobby (`/lobby`)

Fits on one screen from 1280 × 720 up; a long room list scrolls inside its panel.

* Header: "No. 03 — Find a game", title "Lobby" with a tag for the mode chosen on Choose a mode (Solo 1v1 or Team 2v2), "← Back" at the right. The player picked the mode on the screen before, so the lobby does not ask again: with `?mode=` set, the filter, the second quick match button and the mode switch in Create room are hidden. `/lobby` without a mode (old links) shows all of them.
* Left (fills the height): **Open rooms · n**, with a green dot and "Live · updates every 3 s" in the band (the list is asked for again every 3 s). Without a mode: the filter **All · Solo 1v1 · Team 2v2**.
  * Each room is a 68 px row: name (one line, cut with "…", full name on hover) over a small mono line with code, mode (only when no mode is set), match (`7 pts · 15:00`) and Waiting / Playing; one dot per seat (filled for each player — the room list only has a count, so the dots do not show teams) plus `n/4`; and the buttons. An open room has **Watch** and **Join**, a full or playing one only **Watch** (anyone may watch a public room, rules.md §10); the player's own room reads **Back to room** / **Back to game** and opens it. The room list carries no host name, so the design's Host column is left out.
  * No rooms: the six state characters around an empty ball pad ("Fig. 3 Waiting for players"), "No open rooms right now" and one line on what to do. No buttons here: Create room and quick match are already on the right, and Bot Arena is on Choose a mode (§4).
* Right (440 px, 380 px up to 1300 px wide): **Quick match** for the chosen mode with its characters (or one button per mode when none is set); **Create room** (public/private, name, mode when none is set); **Join by code** (e.g. `QX7-42`).

## 6. Room (`/room/:code`)

Two panels: **who sits where** on the left, **match settings and start** on the right. Fits on one screen from 1280 × 720 up.

* Header: "No. 04 — Room", room name (one line, cut with "…", full name on hover), tags for the mode and Public/Private. Right: the code box `CODE QX7-42` with **Copy** (copies the code to the clipboard; shows "Copied" for 2 s; the clipboard needs https or localhost) and **← Leave**.
* Left, **Seats · n of 2/4**, with the number of people watching in the band (the server sends a count, no names):
  * Figure "Fig. 4 Who's playing": one dome character per seat on an oval field, in the team colour and above its own card; a bot is a robot dome; an open seat is a slowly turning dashed ring. Beside the caption: "Opening roll picks who starts".
  * One card per seat (Solo 2, Team 4 in a row, two by two on phones) with a team-colour edge: "Blue · P1", name, **✓ Ready** / **Not ready**, tags (**you**, **host**, **bot · Easy/Hard**, **away**). An open seat reads "Open seat" with **Take seat** (`TAKE_SEAT`).
  * Bots (Bot Arena): the host sees **+ Bot** on each open seat (`ADD_BOT`) and **×** on each bot (`REMOVE_BOT`). A bot is always ready, and it stays after Play Again. Players joining by code take free seats, never a bot's.
  * Foot: each team's end zone (\|+⟩ or \|−⟩, from the engine) and the turn order from the engine's `TURN_ORDER` (rules.md §6): Team P1 → P3 → P2 → P4, Solo P1 → P2.
* Right, **Match settings** (400 px, 360 px up to 1300 px wide). The band says "You're the host" or "Set by host". The host gets the controls below; everyone else sees plain text. The mode is in the header, not here. Defaults come from rules.md:

  | Field | Control | Default |
  |---|---|---|
  | Target score | number stepper | **7** |
  | Match timer | time stepper | **15:00** |
  | Turn timer | stepper | **60 s** |
  | Deck | read-only text + "Edit counts" | 55 cards (H7 X4 Y9 Z7 S7 √X8 I3 M5 CNOT5) |
  | Sudden death (tie-break) | toggle | engine default config (rules.md §8.1) |
  | Bot level | segmented **Easy · Hard** | Easy (Bot Arena rooms: what the player picked, Hard by default). Easy = random bot v1 (rules.md §10); Hard = greedy bot (P-6.4), `NORMAL` in the protocol. Used by every bot in the room, including bots that take over a disconnected seat. |

* Under the settings: `n / 4 ready` and what the room is waiting for ("Waiting for you (P1) · 1 open seat"; when all are set, in green: "Everyone is ready. Start when you like." for the host, "…Waiting for the host to start." for others). A spectator also reads "You are watching this room." Then **Ready** (after pressing: an outlined **Cancel ready ×**) and, for the host only, **Start game**, disabled until every seat is filled and ready.

## 7. Game screen (`/game/:id`)

### 7.0 Layout (Solo and Team)

Solo (UI-9) and Team (UI-11) share this layout; §7.1 lists what Team adds. The Tutorial (UI-12) uses the same stage, board and hand with its own columns (§11).

The stage fills the window. Sizes below are px at 1440 × 900. It shrinks as a whole below 1280 × 760 and grows past 1440 × 900. Under 820 px high (`is-short`) the hand is smaller and the deck pile and the figure line hide; under 1340 px wide (`is-narrow`) "… next" hides.

| Region | Position | Content |
|---|---|---|
| Score bar | top left, 64 high | Per side: colour and seat, name, tags (you, bot, away), end zone and card count; the score; "First to 7". A dot marks whose turn it is. Emote bubbles drop below the sender's name. |
| Turn pill | top centre | "P1 · Your turn" or "P2 · Q-Bot's turn", then who is next. |
| Clocks, icons, Leave | top right | Game, Turn (bar; red under 10 s), Deck; help (gate reference, §8), emotes, full screen. |
| Board | full width between the top bar and the hand | Never moves or shrinks when a window opens. Banners at its top; at its bottom the last card played, "In the fog · entangled", and at the left the line "Fig. 5 Ball at …" (hidden in 3D while the state window covers its place). |
| Map (3D only) | top left of the board, 148 × 148 | The six states and the ball or the word "fog". |
| Cameras (3D only) | top right of the board | Goal, Overview, Top, Ball cam, Low. |
| Quantum state window | left, 232 wide, under the map (3D) or in its place (2D) | §7.4. **Open at the start**, because it is what the game teaches; × closes it. The "Quantum state ›" button or a click on the big Bloch sphere opens it again. |
| Action log window | right, 264 wide, under its button | §7.5. Closed at the start; open for spectators. |
| Hand | bottom centre, 4 cards 124 wide | The keys 1–4 are written under the cards. Dimmed (45 %) when it is not your turn. |
| Preview and Play card | bottom right, 196 wide | The move of the selected card, then the main button: "Play card ↵", "Pick a card" or "Not your turn". |

Closed windows stay in the page with `hidden`, so their test ids always exist. **Spectator**: no hand and no Play card, a dashed box says "Spectating — hands are hidden".

### 7.1 Team 2v2

**Team** is §7.0 with these differences:

| Region | Position (1440 × 900) | Content |
|---|---|---|
| Score bar | top left | Per side: "BLUE · P1 + P2", both names with their tags (the player whose turn it is in full ink, the other dimmed; long names are cut and shown in full on hover), "end zone \|+⟩ · 4 + 4 cards". |
| Turn pill | top centre | "P1 · Your turn", then the whole order P1 → P3 → P2 → P4 with the active seat in its team colour. Under 1420 px wide the order and the name tags hide. |
| Teammate's hand | bottom left, beside the deck, 4 cards 46 × 72 | "Name's hand" and the cards face up. Only teammates get them (rules.md §9); opponents are card counts in the score bar. |
| Team chat button | right, beside "Action log ›" | "Team chat ›". While the window is closed a badge in the team colour counts what the teammate wrote since. |
| Team chat window | right, bottom of the board, 264 × 224 (176 high under 820 px) | **Open at the start.** Band "TEAM CHAT · BLUE" and ×; messages as bubbles, your own at the right; input and Send. Spectators and opponents never see it. |
| Action log window | as in Solo | Shorter while the chat is open, so the two never overlap. |
| Quantum state window | 264 wide | Three spheres (§7.4). |
| Fog | bottom of the board | "In the fog · entangled" also names the owner: "fog (Blue)", "fog (Red)" or "fog (both)". |

**Spectator**: no chat, no teammate's hand, card counts for all four, the log open; the board uses Blue's orientation.

**In every game** (Solo and Team):

* **Emotes** (players only, not in the tutorial): Opens 6 quick emotes (Hi!, GG, Nice!, Wow!, Oops, Hmm…; rules.md §9). A bubble shows by the sender's chip for about 3 s with a soft pop. Bot Arena bots say Hi! at the start and GG at the end. Test ids `emote-open`, `emote-{HELLO…}`, `emote-bubble-{seat}`.
* **Full screen**: Toggles browser full screen (Fullscreen API) so the 16:9 stage fills the display; the **F** key does the same (not while typing in chat); Esc leaves. Hidden where the browser has no Fullscreen API (iPhone Safari).

### 7.2 Board

The board follows **visual-design.md §2–§3 and §5**, not the reference images.

* Positions from `boardPoint()`: \|+⟩ (Blue end zone) and \|−⟩ (Red end zone) face each other like a football field. Order clockwise from the upper left: \|0⟩, \|+⟩, \|−i⟩, \|1⟩, \|−⟩, \|i⟩.
* **The viewer's own end zone is always at the top**: Blue sees \|+⟩ up, Red sees the board rotated 180° with \|−⟩ up. This holds in 2D and in every fixed 3D camera. The 3D camera stands at the distance that fits the board into its area, whatever the shape.
* Each position is a dome character in its state colour (2D: a coloured circle with two eyes is enough). End zones get a second, brighter ring and a label in the team colour: "Blue end zone", "Red end zone".
* The **13 edges** from `boardEdges()` with grouped gate labels ("X Y" on \|0⟩–\|1⟩, "H X Z" on \|i⟩–\|−i⟩, arrows for S and √X). Edges that start at the ball and can be played from your hand glow brighter.
* Bloch sphere above the centre (glass sphere, state vector with gold tip); in Solo the partner sphere joins it while the two are linked (visual-design §3). **Team:** two partner spheres, the **Blue partner** beside Blue's end zone and the **Red partner** beside Red's (rules.md §4.2); a glowing link joins the ball's sphere only to the partners that share the fog.
* **Football** on top of its dome, gold glow ring under it.
* **Fog**: the ball token is **hidden** (rules.md §4.4: no defined position) and a cloud covers the board (2D: over the centre; 3D: points around the ring of states); the HUD shows the purple fog indicator. Leaving the fog shrinks the cloud into the ball at its new position.
* **Team fog owner** (rules.md §4.4): the cloud is tinted **blue** (Blue partner shares the fog), **red** (Red partner) or **purple** (both), and the board labels it in words: "fog (Blue)", "fog (Red)", "fog (both)". The `fog` test id carries `data-owner` (`BLUE` | `RED` | `BOTH`); Solo has no owner and keeps the plain "fog".
* **Team fog tip** (`team-fog-tip`): in Team games, the first time the ball enters the fog, a short note at the top of the board explains that each team has its own partner, so only the owner's CNOT (or a Measure) frees the ball, and a CNOT by the other team makes the fog shared. "Got it" closes it; it also closes when the ball leaves the fog, and it is shown once per game. Hidden when learning tips are off (§12) and in the Tutorial.
* The `data-testid` values of §14 must exist on both the 2D and 3D board.

### 7.3 Hand and move preview

* 4 gate cards (§8), face up. Opponents' hands are never rendered.
* Click (or keys **1–4**) selects a card: it rises 24 px and gets a gold glow. Click again or Esc deselects. **Enter** = Play Card. Optional arrow-key shortcut as in visual-design §6.
* Selecting a card is step 2 of every turn (rules.md §6.1) — the preview is **always** shown, computed with `@qa/engine` on the public state:
  * Normal move: the card shows `H → |+⟩`, the target dome glows and the edge lights up in gold.
  * Ball stays: "stays at \|+⟩".
  * Touchdown for your side: adds "TOUCHDOWN +1"; the end zone pulses.
  * Into the other side's end zone: "NO SCORE — Red's endzone".
  * Staying in your own zone: "NO SCORE — must leave and re-enter".
  * Measure: `→ |0⟩/|1⟩ 50 %`, or "failed punt" at \|0⟩/\|1⟩.
  * CNOT and fog: the texts of rules.md §4.3 ("enters the fog", "nothing changes", "partner → \|−⟩") and §4.4 ("stays in fog", "leaves fog → position", "measure: 50 % \|0⟩ / 50 % \|1⟩").
* Playing is always confirmed with **Play Card** (step 3); there is no setting to skip it.
* When the turn timer runs out the server plays a card (rules.md §6); the log marks it "(timeout)".

### 7.4 Quantum state panel

Top to bottom:

1. Band "Quantum state" with a × to close it.
2. Two small Bloch spheres side by side: **Football** and **Partner**, each with its current ket (or **"fog"** in purple). **Team:** three smaller spheres: **Football**, **Blue partner**, **Red partner**.
3. **If you measure the ball**: `P(|0⟩)` and `P(|1⟩)` as bars with percentages. On this board they are always 100 / 0 or 50 / 50.
4. **Fog indicator**: green "● Not entangled" or purple "● Entangled · position hidden in fog", and one line of advice.
5. **Show the maths** (`state-math`), closed at first so a new player sees the spheres and the chances before the numbers. Open, it adds:
   * **State**: `|ψ⟩ = α|0⟩ + β|1⟩` with the values when not entangled; in the fog the **4 two-qubit amplitudes** (rules.md §4.4), e.g. `(|00⟩ + |11⟩) / √2`. **Team:** the 8 amplitudes in the basis \|b r f⟩, e.g. `(|000⟩ + |010⟩ + |101⟩ + |111⟩) / 2` for Blue's fog.
   * Bloch vector `(x, y, z)` of the football.
   * **Global phase** with the note "global phase does not move the ball" (rules.md §2.3).

### 7.5 Action log

Adapted from `ref-07-action-history.png`. Newest at the top, scrollable, keeps the whole game.

| Column | Content |
|---|---|
| Dot | Team colour of the player; gauge icon for measurement results; star for touchdowns |
| Time | Game clock **remaining** when it happened (e.g. `14:32`) |
| Text | `P1 played H` (card letter in its gate colour) |
| Result | `|0⟩ → |+⟩`, `stays at |+⟩`, `→ fog`, `Measure → |1⟩`, `failed punt`, `partner → |−⟩` |

Extra row types: **TOUCHDOWN Blue +1** (gold), **Kickoff** ("ball \|1⟩, partner \|+⟩"), opening roll, **timeout** ("P3 timed out — server played X"), player disconnect / bot takes over. Use seat names (P1…P4) with the player name on hover, not "Player 1".

### 7.6 Windows over the game

A `scrim` dims the game and a panel with the violet band sits in the middle. Esc closes Leave and the gate reference; the Challenge and the Result need a button. While one is open, the card keys and Enter do nothing behind it.

| Window | Width | Content |
|---|---|---|
| Leave | 420 | "Leave this game?", "A bot takes your seat after 30 s. The match keeps going without you.", **Stay** (primary) and Leave. Spectators and the Tutorial get their own sentence. |
| Gate reference (?) | up to 1040, smaller on low screens so both rows fit | The nine cards, five in a row. A click turns a card over: name, description, board moves (from the engine) and "In deck ×N" from the match's own deck. |
| Quantum Challenge | 560 | §9 |
| Result | 880 | §10 |

## 8. Gate cards

Every card has the same frame; only the family colour, letter, diagram and text change.

### 8.1 Anatomy

The face is one SVG (`components/cards/card-face.tsx`, 368 × 576 units, white frame, dark body), so it is sharp at every size:

1. Band in the family colour (§2.2) with the family name: Hadamard, Pauli, Phase, Root, Identity, Measure, Two-qubit.
2. Big letter in `ink` (H, X, Y, Z, S, √X, I, M, CNOT).
3. The ring of six states in their board colours and places, with this card's moves: a plain line for a swap, an arrow for a one-way move. The moves come from the engine (`boardLines()`), never from a picture. I: a dot in the middle. Measure: dashed lines from the four superpositions to the middle, arrows from there to 0 and 1. CNOT: dashed lines to a ⊕, because its effect depends on the partner. For a Red player the ring is turned round like the board.
4. One caption line ("H · 180° about x+z").

* **Hand** (124 px wide, less on small windows; §7.0): the face as a button; hover lifts it 4 px, selecting it lifts it 16 px with a gold outline, and the preview (`H → |+⟩`) takes the caption's place. Hovering a card for 600 ms shows a compact tip (248 px: tag, name, description, board effect) above it; it is hidden while the card is selected, so the board's preview path stays in view.
* **Card library** (About, page 12): on the left a 360 px panel with the game's introduction, the credit and a slowly turning Bloch sphere with the six states (still with reduced motion). On the right the nine cards, five in a row. A click turns a card over, as in the gate reference window (§7.6): name, rotation, **board moves** generated from the engine (not matrix algebra) and how many the default deck holds. Test ids `library-card-{kind}`.

### 8.2 Card text (checked against rules.md §3.2 and §4)

| Card | Name | Description | Board effect (Effect box) |
|---|---|---|---|
| I | Identity Gate | No change. The ball stays. | stays everywhere |
| X | Pauli-X Gate | 180° about the x axis. | \|0⟩ ↔ \|1⟩, \|i⟩ ↔ \|−i⟩ · \|+⟩, \|−⟩ stay |
| Y | Pauli-Y Gate | 180° about the y axis. | \|0⟩ ↔ \|1⟩, \|+⟩ ↔ \|−⟩ · \|i⟩, \|−i⟩ stay |
| Z | Pauli-Z Gate | 180° about the z axis (phase flip). | \|+⟩ ↔ \|−⟩, \|i⟩ ↔ \|−i⟩ · \|0⟩, \|1⟩ stay |
| H | Hadamard Gate | Swaps the z and x axes. | \|0⟩ ↔ \|+⟩, \|1⟩ ↔ \|−⟩, \|i⟩ ↔ \|−i⟩ |
| S | Phase Gate | 90° about the z axis. | \|+⟩ → \|i⟩ → \|−⟩ → \|−i⟩ → \|+⟩ · \|0⟩, \|1⟩ stay |
| √X | Square Root of X | 90° about the x axis (half an X). | \|0⟩ → \|−i⟩ → \|1⟩ → \|i⟩ → \|0⟩ · \|+⟩, \|−⟩ stay |
| Measure | Measurement | Collapses the ball to \|0⟩ or \|1⟩. | \|±⟩, \|±i⟩ → \|0⟩ or \|1⟩ (50/50) · at \|0⟩/\|1⟩: failed punt · in fog: the partner collapses too |
| CNOT | Controlled-NOT | **Control = partner, target = ball** (Team: your own team's partner). | Partner at \|+⟩: ball at \|0⟩, \|1⟩, \|i⟩, \|−i⟩ → fog · ball at \|+⟩ → no change · ball at \|−⟩ → partner becomes \|−⟩ · in the fog a second CNOT **can** bring the ball back — the preview says when |

Card back (deck, opponents' hands): the same frame and dark body with two thin rings around an oval, no text. Never show the face of an opponent's card before it is played.

## 9. Quantum Challenge (overlay)

Adapted from `ref-04-quantum-challenge.png`.

* A 560 px window over the dimmed game. Band: "Quantum challenge" and "Tie 5 : 5". Under it the reason: "Time's up — tied 5 : 5. Five questions decide the winner."
* "Question 3 of 5" (or "Sudden death"), the question in the title font (may include a ket), and **2–6 choices** labelled A–F, exactly as many as the server sends, in two columns (one column when a choice is long). Your side's selected answer gets a gold border and "Your answer" (Team: "Your team's answer").
* No per-question countdown: rules.md §8.1 has no question time limit.
* One box per side: Blue and Red with challenge points, their players, and status ("✓ Answer submitted by P2" / "… still answering").
* Progress: one pip per question, coloured by who got it right (blue, red, both halves, grey for nobody); the current one is white. Each pip says the same in words for screen readers.
* Footer: "Team mode: any member may answer — the first submission counts." (rules.md §8.1) and "One point per correct answer · higher total wins".
* After each question show the correct answer with a one-line explanation for 3 s.
* Questions come one at a time from the server; the client never has the question list or the answers in advance.

## 10. Result (overlay)

Adapted from the right half of `ref-06`.

* An 880 px window. Band: "Result", the mode and how long was played on the match clock.
* Small "Victory" / "Defeat" / "Draw" (from your side's view), then **"Blue team wins"** (or Red / "Nobody wins") in the title font, in the winner's colour, and the final score `7 : 5` at the right in the team colours (`result-score`). After a Quantum Challenge the big number is the Challenge score, labelled, with "Points 0 : 0" small under it.
* The winning side sees a short burst of confetti in the six state colours; nothing with reduced motion.
* **Reason** pill: "Reached the target score (7)", "Time's up", "All cards played", or "Quantum Challenge 3 : 2" (rules.md §8: the result screen must show the reason). A muted line under the pill says why that decides the winner, e.g. "Tied on points, so the Quantum Challenge decided it.", so a 0 : 0 win does not look like a bug.
* Player stats table: seat and name in the team colour, touchdowns, cards played, Measure, CNOT. Match summary: turns, entanglements, failed punts, longest time in fog.
* **What this game showed** (`result-insights`): up to 3 cards, most important first, each a quantum idea this game actually showed, with its count from the event log: entanglement (CNOT into the fog), one measurement collapsing both qubits, CNOT undoing itself, measurement picking 0 or 1 (with the results), superposition from H, failed punt, a hidden phase (Z or S on |0⟩/|1⟩). A player sees their own team's cards (the fog counts for everyone); a spectator sees the whole game. With nothing to show, a tip to try CNOT.
* After a rated game (P-6.1), a pill beside the reason: "Rating 1000 → 1016 (+16)" (`result-rating`). It appears a moment after the result, once the server has saved the match; unrated games show nothing.
* Buttons: **Play again** (same room, rematch vote; the secondary button when the study goes on), **Main menu**, and — only while the user study is running — **Take the learning check →**.
* Background: the 3D board, grown to the whole screen, in the low cinematic camera; the HUD fades out (2D board: the dimmed game screen).

## 11. Tutorial (`/tutorial/:lesson`)

The game's stage, board, hand, preview and Play card (§7.0) against the tutorial bot (rules.md §11), without score, clocks, minimap or action log. Lessons use fixed decks so each lesson always works (implementation detail, not a game rule).

| Region | Position (1440 × 900) | Content |
|---|---|---|
| Header | top, 80 px margins | "No. 08 — Tutorial", title "Tutorial"; at the right help, full screen and Leave. |
| Lessons | left, 232 wide | The **lesson list** 1–5 (done ✓, current highlighted, locked until the lesson before is done); "n of 5" done in the band. |
| Coach | top centre, up to 640 wide, beside the title so that the board keeps its height | Band "LESSON 2 · BASIC GATES"; one step at a time: the text, then "Select X, then press Play card" and the preview line. Before the lesson: the intro and **Start lesson**. After it: "Lesson complete!" with **Next lesson →** (last lesson: **Play vs bot →**) and **Main menu**. |
| Cameras (3D only) | under the coach | As in §7.0. The board fills what is left, so it grows when the coach is short. |
| Quantum state | right, 264 wide | §7.4, from lesson 2 on; it cannot be closed. |
| Lesson goals | right, under the state | Progress bar with "1 / 7" and the goal checklist, which scrolls to the current goal. |

* The card to play glows; the others are dimmed and cannot be picked. Trying one (by pointer or by its key) shakes the coach's instruction for 0.4 s (not with reduced motion).
* Before the learner picks a card, the board already glows on the dome the coached card leads to (the same target ring as the move preview), and the coach adds the preview line, e.g. "X → |1⟩ · the glowing dome" (`tutorial-target`). A card that takes the ball into the fog shows only its line ("… enters the fog") and no dome.
* Banners (§13) show at the foot of the board, because the coach has its top.
* Lesson 5 (CNOT and fog) shows entering the fog and leaving it by Measure and by a second CNOT played right after the first.

## 12. Settings (`/settings`)

Personal settings only (room settings live in the room, §6). Saved in `localStorage`. None of them change the game state. Page 11, two columns: Display and Audio on the left; Account (with your player badge) and Gameplay on the right. A row has its label on the left and its control on the right.

| Group | Setting | Default |
|---|---|---|
| Display | Board: 3D / 2D | 3D (2D when WebGL is missing) |
| Display | Camera view (visual-design §5) | Goal view |
| Display | Reduce motion | follow system |
| Display | Swirl brightness and opacity | 100 % |
| Display | Show gate labels on the board | on |
| Display | Show learning tips (coach hints and card tooltips) | on |
| Gameplay | Animation speed | 1× |
| Gameplay | Ball shape: football / heart / star | football |
| Audio (P-6.3) | Sound effects / Music / Volume | on / on / 40 % |
| Account | Display name (guests); signed in: the account name and an **Account →** button instead | — |

The move preview and the Play Card confirmation are part of every turn (rules.md §6.1) and have **no** setting.

## 13. Animation

The board animations are in **visual-design §4** (hop along the edge, Bloch vector rotation, measurement shake, fog in/out, touchdown, kickoff, opening roll). They play only what the server already decided and never decide anything. The HUD adds:

| Event | Animation | Duration |
|---|---|---|
| Card played | Card flies from the hand (or from the opponent's panel, face shown once played) towards the board, then fades | 400 ms |
| Score change | Score number ticks up with a short glow | 600 ms |
| Turn change | Active pill slides along the turn bar | 300 ms |
| Opening roll | A 300 px card in the middle of the board: two dice, then a gold ring round the higher one and "Red rolled higher and plays first" | 1.8 s |
| Measure | Once the ball has landed, a card with the ket in gold: "Result" and why, or "Failed punt" | 1.6 s, or until the next card is played |
| Touchdown | A card "Blue +1" in the team colour, with the confetti | 1.6 s |
| Overlay open | Challenge / Result fade and scale in | 300 ms |
| Your turn starts | "YOUR TURN · Pick a card from your hand" toast over the top of the board, shown once the board has finished animating (opening roll, the opponent's move) and its card is gone; hand cards pulse a cyan glow until one is selected | 1.6 s toast; glow loops |
| Screen change | Each route fades in (opacity only) | 220 ms |
| Result | The 3D board grows to the whole stage, the HUD fades, the camera moves to Low | 600 ms |

## 14. Test ids (for Playwright)

Use `data-testid` on: `menu-play`, `mode-solo`, `mode-team`, `mode-bot-solo`, `mode-bot-team`, `mode-bot-level-{EASY|NORMAL}`, `setting-bot-level-{EASY|NORMAL}`, `seat-{seat}` (with `data-ready` on a filled seat), `seat-{seat}-take`, `seat-{seat}-add-bot`, `seat-{seat}-remove-bot`, `player-chip-{seat}`, `room-code`, `room-copy-code`, `room-ready`, `room-ready-count`, `room-status`, `room-turn-order`, `room-leave`, `game-fullscreen`, `lobby-quick-solo`, `lobby-quick-team`, `lobby-room-name`, `lobby-create`, `lobby-code`, `lobby-room-count`, `room-list`, `room-row-{code}`, `room-row-{code}-join`, `room-row-{code}-watch`, `lobby-empty`, `room-start`, `turn-active`, `clock-game`, `clock-turn`, `score-blue`, `score-red`, `board-node-{ZERO|PLUS|MINUS_I|ONE|MINUS|PLUS_I}`, `ball` (with `data-position`; absent in the fog), `fog` (Team: with `data-owner`), `team-fog-tip`, `preview-target`, `hand-card-{0..3}` (with `data-gate`), `play-card`, `opponent-count-{seat}`, `state-fog-indicator`, `action-log`, `team-chat`, `team-chat-input`, `team-chat-toggle`, `team-chat-unread`, `challenge-option-{0..5}`, `state-math`, `result-winner`, `result-score`, `result-reason`, `result-rating`, `menu-sign-in`, `menu-leaderboard`, `player-badge`, `account-tab-{signIn|register}`, `account-name`, `account-password`, `account-submit`, `account-error`, `account-signout`, `account-rating-{SOLO|TEAM}`, `account-match-{id}`, `leaderboard-mode-{SOLO|TEAM}`, `leaderboard-row-{rank}`, `leaderboard-empty`, `settings-account`, `settings-sign-in`, study (§18): `study-code`, `study-code-submit`, `study-consent-agree`, `study-experience-{NONE|HEARD|STUDIED}`, `study-start`, `study-question`, `study-progress`, `study-choice-{0..5}`, `study-next`, `study-tutorial-lesson-{1..5}`, `study-tutorial-done`, `study-game-{SOLO|TEAM}`, `study-likert-{item}-{1..5}`, `study-open-{confusing|helped|comments}`, `study-survey-submit`, `study-score-pre`, `study-score-post`, `study-review`, `study-bar`, `study-continue`.

## 15. Differences from the reference images

| Image | What it shows | What we do instead |
|---|---|---|
| ref-01 main menu | Title "Qubit Touchdown" | Title **Qubit Arena**; keep About, no Quit |
| ref-02 gate cards | X: "\|+⟩ ↔ \|−⟩" | X leaves \|+⟩, \|−⟩ in place and swaps \|i⟩ ↔ \|−i⟩ |
| ref-02 | Y: "\|+⟩ → \|−i⟩" | Y: \|+⟩ ↔ \|−⟩; \|i⟩, \|−i⟩ stay |
| ref-02 | √X: "\|0⟩ → \|+i⟩, \|1⟩ → \|−i⟩" | √X: \|0⟩ → \|−i⟩, \|1⟩ → \|i⟩ |
| ref-02 | Effects written as algebra (−\|1⟩, i\|1⟩) | Effects written as **board moves**; global phase is not a move |
| ref-02 | CNOT: generic control/target, \|11⟩ ↔ \|10⟩ | Control = **partner**, target = **football**, effects from rules.md §4.3 |
| ref-02 | X red, I and Measure blue, S and Z both green | Family colours in §2.2 |
| ref-03 mode select | "Compete against another player" only | Both modes marked ONLINE; Team text names P1, P2 vs P3, P4 |
| ref-04 challenge | Single player, light bulb, 0:20 timer, always 4 options | Two sides with status and points, progress dots, 2–6 options, no timer (rules.md §8.1 has none) |
| ref-05 3D board | Neon hexagon arena, Blue end zone on the left, Red on the right, extra duplicate nodes, avatar portraits | **Board from visual-design.md** (Blender dome characters, \|+⟩ and \|−⟩ facing each other, your own end zone at the top), exactly 6 positions; seat chips in the HUD (avatars optional, phase 6) |
| ref-05 | "Turn 1" counter | Turn bar with seat order + game clock + turn timer |
| ref-06 settings | Game mode, target, timer, tips, sound, music in one panel | Split: room settings (§6) and personal settings (§12); sound hidden until P-6.3 |
| ref-06 result | Score and two buttons | Add end reason, stats, and the learning-check link during the study |
| ref-07 action log | "Player 1", "State: \|+⟩" only | Seat names, game-clock time, from → to, plus touchdown / kickoff / timeout / fog rows, all from server events |

---

## 16. Account (`/account`, P-6.1)

Accounts are optional: a guest plays everything. An account keeps a rating per mode and a match history.

* **Guest** (page 10): on the left a player dome with the six state colours circling it (still with reduced motion); on the right a 480 px panel with a segmented control **Sign in · Create account**, then **Name** and **Password** fields and the submit button. Create account shows the rules under the fields (name 3–24 letters, digits, spaces, `_ . -`; password at least 8 characters) and checks them before sending. The server's answer ("that name is taken", "wrong name or password") shows in a red box above the button (`account-error`), not as a toast. A muted note says guests can play and which games count for the leaderboard.
* **Signed in**: a bar with your dome, "Signed in as" and the name, **Leaderboard →** and **Sign out**; two cards, Solo 1v1 and Team 2v2, each with the rating in large figures, the number of games and "W · D · L"; then **Recent matches** (last 20): date, mode, result (Win green, Loss red, Draw), score `7 : 3`, the other players, and the rating change (`+16` green, `−16` red, or "not rated").

## 17. Leaderboard (`/leaderboard`, P-6.1)

* Segmented control **Solo 1v1 · Team 2v2** (Solo first); a guest also gets **Sign in to get ranked**.
* **Top 3** (page 9, left, 440 px): the first three as domes on steps, with gold, silver and bronze rings, their names and ratings; under a line **Your rank** ("No. 7", rating and games), or "Guests are not ranked", "Not ranked in this mode yet", "Not in the top 50 yet". There are no seasons.
* **Rankings** (right): a table of the top 50 that scrolls inside its panel: rank (1–3 in gold, silver, bronze), player, rating, games, wins. Your own row is tinted pink with a pink bar on its left edge and marked "you".
* Empty mode: "No one yet" on the left; "Nobody is ranked in this mode yet. Play a game where every seat is a signed-in player to get on the board" on the right.
* A caption under the table explains the rating: Elo per mode, everyone starts at 1000, only games where every seat is a signed-in player count.

## 18. Study (`/study?code=…`, P-7.3)

The user study of [user-study.md](user-study.md) run inside the game. The server keeps each participant's step, so a reload or a new tab with the same code continues where it stopped. Page 13, without a Back button. On the left the participant code and the six steps (done ✓, current, still to come); on the right one panel per step with the step's name and "Step 2 of 6" on its band. Under 1000 px the list of steps hides, and the band alone says where you are.

1. **Code** (only without `?code=`): one field "Participant code" (letters, digits and `-`, 2–16) and **Start**.
2. **Consent**: the consent text of user-study.md §2, the optional background (year of study, programme, quantum computing experience: none / heard of it / studied it) and the checkbox "I agree to take part". **Start the quiz** is enabled once the box is ticked.
3. **Pre-test / Post-test**: one question at a time, "Question 3 of 10" with a thin progress bar, the question in large type and the choices as full-width buttons (kets in the ket font). **Next** saves the choice and moves on; there is no going back and no sign of right or wrong. The last **Next** reads **Submit** and sends all answers.
4. **Tutorial**: the five lessons as rows (title + **Open**), a tick on each lesson opened, and **I finished the tutorial** below. Opening a lesson goes to `/tutorial/:lesson`; the study bar (below) brings the player back.
5. **Game**: "Play one game." **Solo vs bot** and **Team with bots** (Bot Arena, NORMAL bots), or a line telling a facilitator's group to join their room from the lobby. The game itself is unchanged. When it ends the server moves the study on, and the result overlay and the study bar offer **Continue the study**.
6. **Survey**: the Likert items of user-study.md §4 (1 = strongly disagree … 5 = strongly agree) as five round buttons per row; items 9–10 only after a Team game; the three open questions as text boxes. **Submit** is enabled once every shown item has an answer.
7. **Done**: "Thank you!" with the two scores side by side ("Before 4 / 10 · After 8 / 10"), then a review table: each question, its correct answer, and the answers given before and after (✓ green, ✗ red).

**Study bar** (`study-bar`): while a study is active and the player is on another screen and not in a room (e.g. the main menu after leaving a tutorial), a bar at the bottom left, like the in-room bar of §3 but with a gold dot, shows "Study P07 · step name" and **Back to study →**. In a room it hides: it would cover the game, and the result overlay has its own **Continue the study** (`study-continue`).

