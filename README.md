# Empire of Age

A small medieval real-time strategy game that runs in the browser. Gather resources, build a town,
climb through four ages, raise an army and take your enemies' town centers. Play alone, against
computer players, or online with friends.

Built with [Three.js](https://threejs.org/) in a box / voxel art style. No install is needed to play.

**Play it:** https://kamelhtira.github.io/empire-of-age/

## What is in the game

- **Ages:** Village, Town, Castle, Empire
- **Resources:** gold, food, wood, iron and XP (XP buys supply crates)
- **Units:** villagers, scout, soldiers, halberdiers, archers, musketeers, horsemen, horse archers,
  knights, cannons, long cannon, battering ram, mortar, fishing and war boats
- **Special:** the Discoverer (one hero to a town), a neutral War giant you can recruit, bears, deer
  herds, ruins with treasure and guardians, relics and trading posts
- **Buildings:** town center, houses, farms and mills, barracks, stable, siege workshop, blacksmith,
  library, market, walls and gates, watchtower, outpost, lighthouse, fortress and more
- **World:** rivers, lakes, cliffs and rope bridges, fog of war, day and night, four seasons
- **Modes:** classic maps or seeded engine maps, teams or free for all, computer players
  (easy, normal, hard), swift game, winter map

You are out when you lose every town center.

## Controls

The full list is on the help panel in the game (**Q** shows or hides it).

| Do this | Control |
| --- | --- |
| Select | Left click or drag (Shift adds) |
| Move, work, attack | Right click |
| Attack-move | Ctrl or Alt + right click |
| Move the camera | WASD or arrow keys, mouse wheel to zoom |
| Train a villager | Click the town center, then **V** |
| Build | Select villagers, then press the key shown on the button |
| Advance an age | Click the town center, then **Z** |
| Make and pick a group | Ctrl+1-9, then 1-9 |
| Idle villager / whole army | **.** / **,** |

## Run it on your computer

It needs internet (Three.js and the friend connection load from a CDN) and must be served, not
opened as a file. From the project folder:

```
python -m http.server 8765
```

Then open http://localhost:8765

## Project layout

| Path | What it is |
| --- | --- |
| `index.html` | The game page: menus, style and help text |
| `src/` | The game, split by topic. `00-data.js` holds costs, health, damage and speeds |
| `village/` | The voxel figures and extras worn over the game (seasons, night life, score and so on) |
| `eoa_old.html` | The game as it was before the voxel figures |
| `tryout.html` | A copy of the game page, kept so older links still work |

Online play works between players on the same network version (`NET_VERSION` in
`src/18-online.js`).

## Version history

| Date | Network | What was new |
| --- | --- | --- |
| 2026-12-12 | | First version |
| 2026-12-14 | | Bigger map, heroes, relics, shipments, sturdier multiplayer |
| 2026-12-15 | | Voxel art, combat overhaul, map engine, rivers, roads, trade carts, computer player |
| 2026-12-16 | | War giant, four town halls, ruin guardians, Sharpshooter |
| 2026-12-17 | 44 to 46 | Cliffs, rope bridges, deer hunting, lodge and library, rebalance, better performance |
| 2026-12-18 | 47 to 48 | Halberdier, open town yards, dodgeable shots |
| 2026-12-19 | 49 | Swift game, slower shots, smarter computer players |
| 2026-12-20 | 50 | Voxel figures become the main game |
| 2026-12-21 | 50 | Army line-up and movement fixes, rounder giant, diagonal walls, team ring |
| 2026-12-22 | 53 | Seasons, winter map, sky lighting, outpost, building collapse, score panel, fortress redesign |
