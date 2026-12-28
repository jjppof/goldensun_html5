# Session 2

2026-12-28. Added types for the databases and for the code they flow into (part of issue #401).

## Done

- Types for `init.json`, every file in `assets/dbs/` and the battle animation recipes. Each one is next to the class that uses it, such as `ItemData` in `Item.ts`, and `Databases` in `databases_loader.ts` leads to all of them.
- Types for the constructors and functions that receive these entries: initializers, core classes, NPCs, interactable objects, battle, windows and menus. `tsc --noImplicitAny` went from 2265 errors to 1454.
- `check_dbs.js` in the smoke test: checks the database files against their types and points to the line of each mistake.
- Corrected the data that didn't match, without changing what the game does: `attribute` instead of `element` in two items, a numeric color in `quake` and an ignored `duration` in `ray`.
- `phaser.d.ts`: frame rates can be lists, as the bundled Phaser accepts.

## Decisions

- A property is optional only if the engine has a default for it or handles its absence.
- Nothing changes when the game runs: the JavaScript emitted before and after was compared.
- The events written in map files have no types yet, so their settings are still `any`.

## Not done

- 1081 of the 1454 errors left are in `game_events/` and `tile_events/`. Typing the JSON of the events first would solve most of them, and then `noImplicitAny` could be turned on.
- Bugs reproduced in a battle, all in `Battle.ts`:
  - When damage wakes a sleeping target (25% chance), a loop without an end condition in `apply_damage()` throws.
  - Abilities that remove buffs, such as `break`, throw in `apply_effects()` if any effect is active, and don't remove the buff. `remove_char_buffs()` in `Effect.ts` also has its condition inverted.
  - Curing a temporary status empties `on_going_effects` (`effect !== effect`), so the other effects never end.
- Bugs found by reading, not reproduced:
  - `psynergy_damage()` and `item_damage()` in `BattleFormulas.ts` add the power multiplier to the power. `help/docs/battle_mechanics.txt` says to multiply.
  - `apply_effects()` never shows the message of `current_hp` effects.
  - `apply_subeffect()` in `Effect.ts` evaluates the expression of the effect, not the one of the sub-effect.
  - `EnemyAI.ts` only considers the first ailment that can be healed.
  - `BattleLog.ts` drops the first half of the `item_unleash` message.
  - `BattleStatusWindow.ts` compares `modifier` with `"up_down"` where it should assign it.
  - `set_main_stat()` in `MainChar.ts` reads the stats curves at the index of the level, but they seem to start at level 1.
- Data mistakes: in `abilities_db.json`, Drench has the key `deluge`, so `drench`, used by 3 classes, doesn't exist. In `items_db.json`, the `unleash_rate` of `apollos_axe` is 35 instead of 0.35, so it always unleashes.
- The wiki lacks these properties, which are now in the types:
  - Abilities: `use_diminishing_ratio`, the category `skill`, and in effects `remove_buff`, `sub_effect`, a `quantity` with two values and the types `extra_*`, `paralyze` and `elemental_level`
  - Items: `items_after_forge`. Main chars: `special_class_type`, `broken`. NPCs: `shadow_key`, `shadow_anchor_x`, `shadow_anchor_y`
  - Maps: `collision_embedded`, `collision_key_names`, `collision_files`. Init: `force_desired_fps`
- The wiki has properties that the engine doesn't read: `trails_mode`, `force_stage_update`, `bringToFront` (it's `bringToTop`) and `sufix` (it's `suffix`).
