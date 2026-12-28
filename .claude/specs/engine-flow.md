# Engine flow

How the game starts, runs, changes map and saves. Almost every class receives `data`, the single `GoldenSun` instance (`window.GoldenSun` in the browser console).

## Where state lives

| Place | Holds |
|---|---|
| `data.dbs` | The JSON files, as loaded |
| `data.info` | What is built from them: maps, abilities, items, enemies, the party. Its type is `GameInfo` in `initializers/initialize_info.ts` |
| `data.storage` | Story variables, with starting values from `storage_db.json` |
| `data.map`, `data.hero` | The current map and the hero |

## Startup (`GoldenSun.ts`)

1. `preload()` loads the databases, fonts, filters and shared images listed in `initializers/assets_loader.ts`.
2. `create()` fills `data.dbs`, sets up audio, camera, controls and particles, and opens the start menu, unless `init.json` has `skip_start_menu`. `data.debug` is null when `production_mode` is on.
3. `initialize_game()` creates, in this order: storage, layer groups, `data.info`, event managers, the first map, the hero, collision, menus. After the screen fades, the map's `game_events` fire.

`data.hero` and `data.collision` are null while the first map is mounted, but not when later maps are. Code that runs while mounting has to handle both cases.

## Each frame (`GoldenSun.update()`)

1. If the hero is free to act, tile events are checked and the hero moves. If not, whatever is blocking is updated: a game event, shop, healer or battle.
2. The map updates its NPCs, objects, drawing order and random encounters. This is skipped while a game event runs.
3. Outside battle, field psynergies are updated. Then the camera.

`hero_movement_allowed()` lists what blocks the hero: the flags `menu_open`, `save_open`, `shop_open`, `healer_open`, `inn_open` and `in_battle`, the `on_event` of both event managers, and the hero's own action. If the hero is stuck, check these first.

`data.fps_factor` is 1 at 60 fps. Multiply steps made on every frame by it, so that speed doesn't depend on the frame rate.

## Changing map

`tile_events/TeleportEvent.ts` calls `unset_map()` on the old map and `mount_map()` on the new one. Mounting discards all game and tile events, then builds the layers, NPCs, objects and events from the Tiled file. A map's files are fetched the first time it is mounted, unless `lazy_load` is false in `maps_db.json`.

Game events come in three lists: `before_config_game_events` run before the layers, NPCs and objects get their sprites, `before_camera_fade_game_events` before the screen appears, and `game_events` once it has.

## Battles

Random encounters (`Map.ts`) and story battles both go through `game_events/BattleEvent.ts`, which creates a `Battle`. It is in `data.battle_instance` while it runs.

## Saving

`Snapshot.generate_snapshot()` downloads the state as `save.json`. To load, the start menu passes the file's content to a new `Snapshot`, and each class reads its own part while it is being created. `clear_snapshot()` drops it once the first map is up, so a later map never sees it.
