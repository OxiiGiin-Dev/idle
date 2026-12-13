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

- **Workers:** every non-combat skill has its own worker with an upgrade shop; a Bunkhouse you build sets how many can work at once.
- **Cultivation:** crops grow in real time and rot if left; weeding, three grades of compost, and a worker who plants and harvests.
- **Quality of life:** bank tabs, search and a compact view in every skill, production chains for any item, and short compressed save codes.
- **Skills:** 30, including Necromancy (unlocked by a quest), with durability-based gathering, a star streak xp multiplier for active play, fishing spots that need different gear, guilds from level 50, cross-skill recipes, and smithing hammer strikes with a log-fuelled furnace.
- **Bank:** everything goes straight to the bank, which has limited slots (more can be bought with gold) and per-item stack limits.
- **Combat:**
  - groups of enemies you can run from
  - a 7-slot action bar of active and passive abilities
  - bosses with abilities of their own
  - prayer (with quick prayers and prayer flicking) and stamina
  - weapon classes with their own speed, reach, passives and special attacks, plus dual wielding
  - stacking damage-over-time effects
  - Ranged stances and arrow coatings, elemental staves that supply their own runes
  - potion and food bags with per-item rules
  - per-prayer drain rates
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
- **Skill systems:** thievery heists; Athletics obstacle courses; a Trapping trap line; Delving rooms, boss traits and deep runs; Seafaring orders, fittings, a fleet, outposts and sea legends; Slayer standing orders, superiors and mastery; perfect dishes; brewing vats; quivers; teleports; flower beds; smithing heat.
- **Other systems:** farming, archaeology collections and Invention attunements.

## Phones

On narrow screens the side panel becomes a sheet opened from the bottom menu (Skills, Bank, Market, Gear, Options).

## Debugging

`window.RSD` exposes the live state (`RSD.S`) and a few helpers in the browser console.

## Desktop and Steam

The `desktop/` folder wraps the game in Electron for a Steam release. See [STEAM.md](STEAM.md) for how to build it and set it up on Steamworks.

## Tests

`tests/` holds the Playwright scripts used to check the game (regressions, a layout audit, a random-click stress test and combat balance sweeps). They expect the game at `/home/claude/runestone` and Chrome at `/usr/bin/google-chrome`; adjust the paths at the top of each script to run them elsewhere.
