# Runestone Idle

A RuneScape-inspired idle skilling game that runs entirely in the browser. It is vanilla JavaScript with no build step.

## Play

Open `index.html` in a browser, or serve the folder with any static server:

```
python3 -m http.server 8000
```

Progress saves to `localStorage` every 10 seconds. You can export or import a save from the Options tab. While you're away the game keeps progressing, for up to 12 hours by default.

## Files

| File | What it holds |
|---|---|
| `index.html` | Layout and styles |
| `art.js` | SVG icons, monsters and skill scenes |
| `content.js` | All game data: skills, items, recipes, monsters, bosses, abilities, bank and stack limits |
| `engine.js` | Game loop, saving, offline catch-up, combat, UI rendering and tooltips |

## Highlights

- **Skills:** 30, including Necromancy (unlocked by a quest), with RS3-style stamina gathering, a star streak xp multiplier for active play, fishing spots that need different gear, guilds from level 50, cross-skill recipes, and smithing hammer strikes with a log-fuelled furnace.
- **Bank:** everything goes straight to the bank, which has limited slots (more can be bought with gold) and per-item stack limits.
- **Combat:**
  - groups of enemies you can run from
  - a 7-slot action bar of active and passive abilities
  - bosses with abilities of their own
  - prayer and stamina
  - damage-over-time effects
- **Progression:**
  - skill upgrades (storage boxes, furnace, endurance, hourglass)
  - house rooms that boost production skills
  - achievements with point rewards
  - a collection log and 33 pets
  - a market with prices that change every 30 minutes
  - 9 quests
  - an action queue (runs offline too)
  - rolling save backups
  - hireable workers who train skills alongside you for gold per hour
- **Other systems:** farming, sailing with crews and islands, Dungeoneering delves, archaeology collections and Invention attunements.

## Phones

On narrow screens the side panel becomes a sheet opened from the bottom menu (Skills, Bank, Gear, Options).

## Debugging

`window.RSD` exposes the live state (`RSD.S`) and a few helpers in the browser console.

## Desktop and Steam

The `desktop/` folder wraps the game in Electron for a Steam release. See [STEAM.md](STEAM.md) for how to build it and set it up on Steamworks.
