# G1161: Cuckoo Centrifuge

A single-screen 2D steampunk logic and physics puzzle game built with **HTML5 Canvas**, **CSS3**, and **Vanilla ES6 JavaScript**.

Step into an antique clockmaker's attic and calibrate pendulum-chime centrifuge drums to separate mixed **Copper (`Cu`)**, **Silver (`Ag`)**, and **Gold (`Au`)** ores into concentric outer collector rings while adapting to sweeping **thermal expansion/contraction cycles** and dodging **swinging cuckoo clock weights**.

---

## Gameplay Objective

Calibrate each centrifuge's rotation speed (**RPM**) and direction (**CW / CCW**) so centrifugal acceleration separates mixed ore particles cleanly into their designated density collector rings before the chronometer expires or mechanical collisions overload the apparatus.

---

## Core Mechanics

- **Real-Time Centrifugal Physics (`a = ω² · r`)**  
  Angular velocity (`ω`) drives real-time drum rotation and outward centrifugal acceleration. Higher-density ores migrate farther outward than lower-density ores:
  - **Copper Ore (`Cu`) — Low Density (`1.0`):** Settles in the **Inner** collector ring.
  - **Silver Ore (`Ag`) — Medium Density (`2.0`):** Settles in the **Middle** collector ring.
  - **Gold Ore (`Au`) — High Density (`3.2`):** Settles in the **Outer** collector ring.
  - Spinning too slowly traps heavy ores in inner rings; spinning too fast flings light ores outward into the wrong ring, deducting points and rebounding the ore back into the drum.
- **Thermal Expansion & Contraction Cycles**  
  - **Expansion (Hot):** The drum widens and fluid viscosity drops — *lower* your RPM to keep ores inside the green optimal band.
  - **Contraction (Cold):** The drum contracts and viscous friction increases — *raise* your RPM to compensate.
- **Swinging Cuckoo Clock Weights**  
  Unsynchronized brass cuckoo weights drop across mechanical collector routes on timed cycles. Heed the amber cuckoo chimes and pause (`Space`) before ores collide with a blocked chute.
- **Scoring, Stars & Persistent Save (`localStorage`)**  
  Earn **1–3 stars** per stage based on separation accuracy, completion time, hazard avoidance, and machine integrity. Stage unlocks, best scores, earned stars, and audio settings persist automatically across browser refreshes.
- **Procedural Steampunk Audio & Visuals**  
  Original Web Audio API synthesizer generates drum hums, pendulum ticks, ore chimes, cuckoo calls, thermal steam shifts, collision clangs, and fanfare—with zero external audio assets.

---

## Five Playable Stages

1. **Stage 1 — Clockmaker's Beginning (`Easy`)**  
   Tutorial stage with a single centrifuge, two connected manifold nodes, stable ambient temperature, three ore types, and animated step-by-step hints.
2. **Stage 2 — Thermal Turbulence (`Medium`)**  
   Introduces oscillating heat expansion and cold contraction waves with a live temperature gauge and dynamic optimal RPM shifts.
3. **Stage 3 — Twin Gear Network (`Medium`)**  
   Three interconnected centrifuge nodes (`Alpha`, `Beta`, `Gamma`) with distinct ore mixtures, independent speed controls, and directional (`CW` / `CCW`) requirements.
4. **Stage 4 — Cuckoo Weight Crisis (`Hard`)**  
   Dual geared rotors guarded by unsynchronized cuckoo weights that telegraph amber warnings before temporarily blocking collector routes.
5. **Stage 5 — Master of the Centrifuge (`Expert`)**  
   The final horological challenge combining three geared rotors, directional locks, sweeping thermal cycles, and twin cuckoo weights against the clock, culminating in a grand victory celebration.

---

## Controls

| Input | Action |
| --- | --- |
| **Click Centrifuge** / `1` `2` `3` / `Tab` / `W` `S` / `↑` `↓` | Select active centrifuge node |
| **Drag Speed Slider** / **Mouse Wheel** / `+` `-` / `A` `D` / `←` `→` | Adjust target drum RPM (`0–120 RPM`, hold `Shift` + wheel for `±1 RPM`) |
| **Start / Stop Button** / `Space` | Start or brake the selected drum |
| **CW / CCW Button** / `R` | Reverse rotation direction |
| **Pause Button** / `P` / `Esc` | Pause or resume simulation |
| **Restart Button** / `Shift + R` | Instant restart current stage |

---

## Project Architecture

All modules reside in the repository root using standard ES6 modules:

- `index.html` — Root HTML5 document, 1280×720 logical Canvas, and steampunk menu/modal overlays
- `style.css` — Dark walnut & burnished brass UI theme and responsive 16:9 viewport scaling
- `game.js` — Application entry point and DOM event bindings
- `gameEngine.js` — `requestAnimationFrame` loop, state machine (`LOADING`, `MENU`, `LEVEL_SELECT`, `PLAYING`, `PAUSED`, `LEVEL_COMPLETE`, `GAME_OVER`, `VICTORY`), scoring, and progression
- `physics.js` — Centrifugal acceleration (`ω²·r`), radial equilibrium separation, and overlap/collision math
- `centrifuge.js` — Interactive density drum, angular velocity, spin inertia, and collector rings
- `oreSystem.js` — Mixed ore particle generation (`Cu`, `Ag`, `Au`) and separation tracking
- `temperature.js` — Thermal expansion/contraction wave simulation
- `cuckoo.js` — Moving cuckoo clock weights and route blockage detection
- `levels.js` — Definitions for all five progressive stages
- `controls.js` — Responsive mouse coordinate mapping, slider drag, and keyboard controls
- `effects.js` — Procedural Web Audio synthesizer and Canvas sparks/popups/dust effects
- `ui.js` — Clockmaker attic Canvas renderer, real-time brass HUD, screen overlays, and `localStorage` `SaveSystem`
- `tests/verify.mjs` — Automated Node.js physics, thermal, cuckoo, and 5-stage verification suite

---

## Running Automated Tests

Verify centrifugal physics, thermal shifts, cuckoo route collisions, and all five stages locally with Node.js:

```bash
node tests/verify.mjs
```

---

## Technologies Used

- **HTML5 Canvas 2D API** (procedural gears, pendulums, clocks, pipes, drums, particles, HUD)
- **CSS3** (responsive 16:9 stage scaling, steampunk brass panels, animations)
- **Vanilla JavaScript (ES6 Modules)** (zero frameworks, zero paid dependencies)
- **Web Audio API** (original procedural sound effects)
- **Web Storage API (`localStorage`)** (persistent progression & settings)

---

## Installation & Running Locally

Because the game uses ES6 modules (`<script type="module">`), serve the root folder over a local HTTP server:

```bash
# 1. Clone or open the project folder
git clone <your-repo-url>
cd g1161-cuckoo-centrifuge

# 2. Start a local static HTTP server (choose any one)
python -m http.server 8161
# OR with Node.js:
npx serve -l 8161
```

Then open **http://127.0.0.1:8161/** (or **http://localhost:8161/**) in your browser.

---

## Screenshots

- **Main Menu:** Steampunk clockmaker attic backdrop, swinging pendulum emblem, and 5 navigation buttons.
- **Stage 1–5 Gameplay:** Real-time rotating density drums, glowing `Cu`/`Ag`/`Au` collector rings, thermal expansion/contraction indicators, cuckoo weight danger arcs, and brass telemetry HUD.
- **Stage Complete & Victory:** Star ratings (`★☆☆`–`★★★`), full score breakdown, and campaign progression summary.

*(Add captured PNG screenshots to a `docs/screenshots/` folder when publishing your repository if desired.)*

---

## GitHub Pages Deployment

1. Push the repository to GitHub with `index.html` at the repository root:
   ```bash
   git remote add origin https://github.com/<your-username>/g1161-cuckoo-centrifuge.git
   git branch -M main
   git push -u origin main
   ```
2. On GitHub, open **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**.
4. Choose branch **`main`** and folder **`/ (root)`**, then click **Save**.
5. Wait 1–2 minutes for deployment, then play live at:
   `https://<your-username>.github.io/g1161-cuckoo-centrifuge/`
