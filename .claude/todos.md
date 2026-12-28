# Open items

Only what is still open. When an item is done or dropped, remove it. Don't write here what was done or why. Ideas that already have a GitHub issue aren't repeated.

"Unconfirmed" means that the problem comes from reading the code and nobody has seen it in the game yet.

## Bugs that the demo's content can trigger

1. **HP and PP recovery at the end of the round does nothing.** The log says that they're recovered, but `apply_battle_recovery()` in `Battle.ts` only changes a local variable. It happens with Avimander. Besides, nothing in `MainChar.ts` adds the recovery that items give, such as Thunder Crown and Asura's Armor. In the original, only who is standing and not at full HP or PP recovers.
2. **Death Card never works.** `add_status_to_player()` in `Effect.ts` doesn't handle the status `downed`. In the original, the target loses all its HP.
3. **Haunt does nothing in battle.** In the original, who has it takes a quarter of the damage it causes, one time in four, at the end of its action.
4. **Enemies heal who doesn't need it.** When one of them has been downed, `roll_action()` in `EnemyAI.ts` thinks that someone needs healing, and a Mini Goblin with full HP uses its Herb.
5. **The random part of the damage goes from 0 to 4**, and the wiki and the original say 0 to 3 (`variation()` in `utils.ts`). In healing, `get_damage()` also subtracts it instead of adding it.
6. **Ember on someone with full PP says "Isaac takes no damage!".** `get_damage_message()` in `BattleLog.ts` doesn't know that it was a recovery.
7. **The shop logs errors about Sheba**, whose `idle` action has eight directions in `npc_db.json`, but only one in its spritesheet.

## Bugs that need content the demo doesn't have

8. **`on_caster` only works in effects of `damage_input` type.** The others affect the target. See `apply_effects()` in `Battle.ts`.
9. **Boosts and drops of max HP and max PP do nothing on enemies.** `update_all()` in `Enemy.ts` doesn't apply them.
10. **The effect `elemental_level` does nothing.** `apply_effect()` in `Effect.ts` has no case for it.

## Types

- Give types to the events, NPCs and interactable objects written in the map files. Their settings are `any`, and that's why most of the constructors in `game_events/` and `tile_events/` have untyped parameters.
- After that, turn on `noImplicitAny`, and then the other strict options (#401).
- Extend `check_dbs.js`, in the smoke test, to the map files once they have types.
- Use relative paths in the nearly 30 type imports that don't, such as `from "GoldenSun"`.

## Tools and project

- Check in the smoke test that databases have no repeated keys and don't refer to entries that don't exist. It would have caught Drench.
- Run `check_dbs.js` in the GitHub workflows, which only build, check the formatting and generate the docs.
- Delete `npm-shrinkwrap.json`, or regenerate it and use it to pin versions. npm ignores it (`package-lock = false` in `.npmrc`) and its versions are far from `package.json` (electron 15, webpack 4, typescript 4.6), but Dependabot opens pull requests based on it (#596).
- Update `.nvmrc` (Node 14) and `engines.npm` in `package.json` (npm 7) to what CI uses, Node 22.
- Update typedoc. The current one supports TypeScript up to 5.4 and the project uses 5.9. The deploy stops if it crashes.
- Update `actions/checkout` (v2) and `actions/setup-node` (v1) in the workflows.
- Correct the 11 `@param` comments that name parameters that don't exist. `npm run docs` lists them.

## Code

- Use `preview_stats_with_item_equipped()` of `MainChar.ts` in `StatsCheckWithItemWindow.ts`, as the shop does. It only previews one effect of the new item for each stat.
- Pass the database entry to the constructors that take 20 to 55 positional arguments, such as `Ability`, `Item`, `NPC` and `BattleAnimation`, now that the entries have types.
- Remove the repeated logic for buying an item, marked with a todo in `BuyArtifactsMenu.ts`.
- Avoid creating four arrays on each call of `sort_sprites()` in `Map.ts`.

## Features

- Support parties of more than 4 chars. Nothing stops a fifth from joining, but only 4 fight and there's no way to switch them in battle. The battle status window also fails with the others: `update_info()` in `BattleStatusWindow.ts` never shows "In the back", and `set_sprites()` throws an error, since they have no sprite in the battle.
- Compare the abilities, items, classes and enemies of `assets/dbs/` with the data of the original games. Some values differ: Zephyr doubles the agility, Sarcophagus has no element, and Drain and Psy Drain can fail, for example.
- Let enemies revive their allies. `EnemyAI.ts` skips those abilities.
- Battle animation recipes: `duration` for the tint and glow filters, an effect for `thickness` in `lighting_sequence` and for `value` in `misc_sequence`, and `"color": "element"` outside the casting recipes.
- Create the abilities that classes name but don't exist, and the item `vial`. They're under "Known gaps" in `.claude/specs/data-files.md`.

## Wiki

- Add the properties it lacks. The types explain them:
  - Items: `items_after_forge`. Main chars: `special_class_type` and `broken`. NPCs: `shadow_key`, `shadow_anchor_x` and `shadow_anchor_y`
  - Maps: `collision_embedded`, `collision_key_names` and `collision_files`
  - Init: `force_desired_fps`, `initial_shortcuts`, `azerty_inputs`, `gamepad` and `gamepad_*`
  - Battle animations: the ones in "Properties that aren't on the wiki" of `.claude/specs/battle-animations.md`
- Remove or correct the ones the engine doesn't read: `trails_mode`, `force_stage_update`, `bringToFront` (it's `bringToTop`) and `sufix` (it's `suffix`).
