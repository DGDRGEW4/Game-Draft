# 🏰 Ashenford — A Medieval Tale in 3D

A first-person, low-poly medieval life sim that runs entirely in your browser.
War has emptied the village of Ashenford. You return to a ruined cottage, a
fallow floodplain, and a forest full of timber — rebuild the town, work the
land, and bring **twenty souls** home.

Grounded medieval realism in the spirit of *Kingdom Come: Deliverance* — no
magic, just mud, bread, and honest work — rendered as stylized low-poly 3D.

## Running

Three.js is loaded from a CDN; everything else is plain HTML/CSS/JS modules.
Serve the folder (modules need http) and open it:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Controls

| Input | Action |
|---|---|
| **WASD** | Move |
| **Mouse** | Look (click to capture the pointer) |
| **Shift** | Sprint (drains stamina) |
| **Space** | Jump |
| **Left click** | Use held tool (chop, mine, till, plant, water, eat) |
| **E** | Interact (talk, harvest, build, sleep, trade, rebuild) |
| **1–9** | Select hotbar tool |
| **B** | Build mode (↑/↓ choose building, **R** rotate, click to place) |
| **Esc** | Pause menu (save / export / import) |

## The Game

### 🌄 Survive
The day/night cycle runs on a real clock — sun and moon arcs, dawn fog,
starry nights, four seasons. Watch **hunger** and **energy**: eat bread,
cabbage, or herbs, and sleep in your bed at night. First task: gather wood
and stone and **rebuild your ruined cottage**.

### 🌾 Farm
Till soil with the hoe, plant wheat, cabbage, or herb seeds, and water them
with the can (refill at the river or a well). Crops grow through four visible
stages over in-game days — watered fields grow faster, winter halts almost
everything. Harvest scales with your farming skill.

### ⚒ Build
Chop trees and mine boulders, then enter build mode and raise the town:

| Building | Effect |
|---|---|
| 🏠 House | +3 villager capacity |
| 🌾 Granary | Stores food — villagers eat from it daily |
| ⛲ Well | Refill the watering can in town |
| 🌬 Mill | Grind wheat → flour (animated sails!) |
| 🍞 Bakery | Bake flour → bread, the best food |
| ⚒ Blacksmith | Forged tools gather twice as fast |
| 🍺 Tavern | Draws settlers faster |
| 🏪 Market | Trade goods; merchants visit |
| 🧱 Wall | A stout rampart for a proud town |

Placing a building creates a scaffolded site — strike it with **E** to build
(villager **builders** also work on sites overnight). Five war-torn ruins
around the village can be rebuilt into homes.

### 👥 Lead
Villagers arrive when there is housing and food to spare. They walk to work
at dawn, drink at the tavern at dusk, and sleep at night. Talk to them to
assign jobs — farmer, lumberjack, mason, miller, baker, trader, builder —
or take their fetch quests for coin. Reach **20 villagers** to become Lord
of Ashenford.

### 🪙 Trade
The market uses supply-and-demand pricing: flooding it with wheat drops the
price, buying drives it up, and prices drift back overnight. Every few days
a **traveling merchant** camps by the ford with better rates for produce and
cheap seed stock.

### 📈 Skills
Farming, building, and trading level up through use — better yields, cheaper
construction, better prices.

### 💾 Saving
The game autosaves at midnight, and you can save, **export the save as
JSON**, or import one from the pause menu.

## Tech

- [Three.js](https://threejs.org) from CDN — the only dependency
- Every model is built from primitive geometry (boxes, cylinders, cones,
  spheres) — no asset files
- Procedural terrain from seeded value noise: river valley, forest, village
  plateau; world regenerates deterministically from the save's seed
- `js/` modules: `world` (terrain/sky), `player` (controls/survival),
  `actions` (interaction raycasting), `farming`, `buildings`, `npc`
  (villagers/dialogue/quests), `economy` (market/merchant), `save`, `ui`

---

*The previous 2D prototype lives in [`hearthshire-2d/`](hearthshire-2d/).*
