# 🏰 Hearthshire — A Medieval Tale

A cozy medieval town-building game that runs entirely in your browser.
Start with a muddy meadow and three settlers — build a town, work the fields,
take up the sword, and rise from **Peasant** to **Lord of Hearthshire**.

## How to Play

No install, no build step. Just open the game:

```bash
# Option 1: open the file directly
open index.html        # macOS
xdg-open index.html    # Linux

# Option 2: serve it (nicer for some browsers)
python3 -m http.server 8000
# then visit http://localhost:8000
```

## The Game

### 🌳 Gather
Click **trees** to chop wood and **boulders** to mine stone. Clearing land
also frees it up for building.

### ⚒️ Build Your Town
Select a building from the Build panel, then click an empty grass tile:

| Building | What it does |
|---|---|
| 🏠 House | Houses 4 villagers — more villagers, more taxes |
| 🟫 Farm | Grows crops over time — click ripe 🌾 fields to harvest |
| 🪚 Lumber Mill | +2 wood per day |
| ⛏️ Quarry | +2 stone per day |
| 🏪 Market | +3 gold per day |
| ⛲ Well | Adjacent farms grow faster and yield more |
| ⚔️ Barracks | Lets you train as a Squire, deters bandit raids |
| 🛠️ Blacksmith | Forge better swords and armour |
| ⛪ Church | Renown over time, draws settlers |
| 🏰 Castle | The seat of power — required to become Lord |

Keep your villagers fed! Each villager eats 1 🌾 per day. Full granaries
attract new settlers (if there's housing); empty ones drive them away.

### 🌾 Farm
Farms cycle through growth stages: 🟫 → 🌱 → 🌿 → 🌾. When a field shows
ripe wheat, click it to harvest. Build a ⛲ Well next to farms to speed
growth and boost the harvest.

### ⚔️ Become a Knight
Take on quests from the Quest panel — drive off wolves, clear the bandit
camp, duel the warlord, and one day face the dragon. Combat is turn-based:
**Attack**, **Defend** (halves damage), or **Flee**.

Forge better gear at the Blacksmith and climb the ranks:

> 🧑‍🌾 Peasant → 🧑‍🦱 Squire → 🤺 Knight → 🫅 Baron → 👑 **Lord of Hearthshire**

Each rank has requirements (renown ⭐, buildings, quests). When you qualify,
a glowing **⬆ Advance Rank** button appears in the top bar.

### 💾 Saving
The game autosaves every 10 days to your browser's local storage, or save
manually any time. **New Game** wipes the save and starts fresh.

## Tech

Plain HTML, CSS, and vanilla JavaScript — no dependencies, no build tools.

- `index.html` — page structure and modals
- `style.css` — parchment-and-wood medieval styling
- `game.js` — all game logic (map, economy, farming, quests, combat, ranks)
