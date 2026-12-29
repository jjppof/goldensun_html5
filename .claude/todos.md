# Open items

Only what is still open. When an item is done or dropped, remove it. Don't write here what was done or why. Ideas that already have a GitHub issue aren't repeated.

"Unconfirmed" means that the problem comes from reading the code and nobody has seen it in the game yet.

## Bugs that the demo's content can trigger

1. **The Spirit Ring disappears when it's used from the menu.** `init_use()` in `UseGiveItemWindow.ts` removes any item. In the original, only the items of a single use are spent. The ones that can break do it one time in eight when they're used on a char from the menu, and the Spirit Ring never does, because it heals the whole party. Isaac has one from the start.
2. **The shop logs errors about Sheba**, whose `idle` action has eight directions in `npc_db.json`, but only one in its spritesheet. *Postponed* until her whole spritesheet is made.

## Bugs that need content the demo doesn't have

3. **When a poisoned enemy fails to run away, its poison overlaps with the next action.** `flee()` in `Battle.ts` already goes on with the battle, and the poison comes after it. The Jupiter Djinn Kite can run away, but nothing in the demo poisons.
4. **`variation_on_final_result` changes the quantity and not the result.** With `times`, the random part multiplies: 100 HP times 1.1 gives 110, 210, 310 or 409 instead of 110 to 113. See `apply_general_value()` in `Effect.ts`.
5. **Enemies keep trying to use a broken item.** `roll_action()` in `EnemyAI.ts` doesn't check it, so they waste their turns.
6. **At the last level of its experience curve, a char needs "NaN" points for the next one.** See `on_change()` in `MainStatusStatistics.ts` and `BattleStatusStatistics.ts`. In the demo, the level limit comes before.
7. **The Psynergy menu breaks with a char that has nothing to use outside of battle.** Opening its list throws an error in `set_element_tween()` of `ItemPsynergyChooseWindow.ts`, and the menu stops answering. In the demo, everyone always has something.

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

- Pass the database entry to the constructors that take 20 to 55 positional arguments, such as `Ability`, `Item`, `NPC` and `BattleAnimation`, now that the entries have types.
- Remove the repeated logic for buying an item, marked with a todo in `BuyArtifactsMenu.ts`.
- Avoid creating four arrays on each call of `sort_sprites()` in `Map.ts`.

## Features

- Support parties of more than 4 chars. Nothing stops a fifth from joining, but only 4 fight and there's no way to switch them in battle. The battle status window also fails with the others: `update_info()` in `BattleStatusWindow.ts` never shows "In the back", and `set_sprites()` throws an error, since they have no sprite in the battle.
- Compare the abilities, items, classes and enemies of `assets/dbs/` with the data of the original games. Some values differ: Zephyr doubles the agility, Sarcophagus has no element, and Drain and Psy Drain can fail, for example. Avimander is different on purpose: he's modified for testing.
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
