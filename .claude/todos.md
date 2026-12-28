# Open items

Only what is still open. When an item is done or dropped, remove it. Don't write here what was done or why. Ideas that already have a GitHub issue aren't repeated.

"Unconfirmed" means that the problem comes from reading the code and nobody has seen it in the game yet.

## Bugs that the demo's content can trigger

1. **Hitting a sleeping target can freeze the battle.** When the damage wakes it up (25% chance), a loop without an end condition throws an error: `for (let i = 0; target_instance.effects; ++i)` in `apply_damage()`, `Battle.ts`.
2. **Break freezes the battle and doesn't remove buffs.** With any effect active, `apply_effects()` in `Battle.ts` reads `effect_result.changes`, which is undefined because the effect wasn't applied. Besides, `remove_char_buffs()` in `Effect.ts` skips the buffs it should remove: its checks of `remove_buff` and of the element are inverted.
3. **Curing delusion, stun or sleep makes all the other effects last forever.** `apply_effects()` empties `on_going_effects`, because it filters by `effect !== effect` instead of comparing with the removed effect. Elixir and Restore do it.
4. **Effects never end on the second of two enemies of the same kind.** `battle_phase_round_end()` in `Battle.ts` groups the turns by `key_name`, which both share. It also finds the sprite that recovers from stun by `key_name`.
5. **The message of an effect that ends is never shown**, but the battle still waits for a key. `battle_phase_round_end()` calls `add_recover_effect()`, which only returns the text.
6. **Wrong messages when curing.** A target that didn't have the status is said to be cured, and one that had it gets the message twice. `remove_status_from_player()` in `Effect.ts` always fills `status_removed`.
7. **Abilities with several effects only show the messages of the last one.** Revive never says that the ally was revived, for example. `battle_phase_combat()` in `Battle.ts` overwrites `effects_results` on each effect.
8. **Elemental power and resistance barely change psynergy damage.** `psynergy_damage()` in `BattleFormulas.ts` adds the power multiplier (0 to 2) to the damage. `help/docs/battle_mechanics.txt` says to multiply. Fixing it changes the balance of every battle.
9. **Party members have the stats of the next level.** `set_main_stat()` in `MainChar.ts` reads the curves at the index of the level, but their first value seems to be the one of level 1. The experience curve is read at the level minus one.
10. **A target that dodges an attack still plays the damage animation.** `apply_damage()` clears `dodged` before the animation reads it, so `ignore_if_dodge` has no effect.
11. **The message of an item's unleash loses its first half**, the one with the names. `add_ability()` in `BattleLog.ts` assigns `msg` twice.
12. **Enemies only consider the first ailment they can cure.** There's a `return` inside the loops of `roll_action()` and `pick_ailment_recover_ability()` in `EnemyAI.ts`. Unconfirmed.
13. **The battle status window shows debuffs of attack, defense and agility as buffs.** `update_effects()` in `BattleStatusWindow.ts` checks a value that is still null. For power and resistance, a mix of both never shows as `up_down`, because of a `===` that should be `=`.
14. **The shop compares wrongly items that divide or multiply a stat**, like Turtle Boots. See `compare_items()` in `EquipCompare.ts`.
15. **Drench doesn't exist for the 3 classes that learn it.** In `abilities_db.json` its key is `deluge`, the same as the real Deluge.
16. **Apollo's Axe always unleashes.** Its `unleash_rate` in `items_db.json` is 35, and the other weapons have 0.35.

## Bugs that need content the demo doesn't have

17. **An effect that lowers the current HP shows no message and doesn't down a target that reaches 0.** In the `CURRENT_HP` case of `apply_effects()`, `log_msg` is never added to the result.
18. **A sub-effect with its own `expression` throws an error.** `apply_subeffect()` in `Effect.ts` evaluates the expression of the main effect.
19. **Opening the battle status window of someone with death curse throws an error.** `update_effects()` in `BattleStatusWindow.ts` sets `turns` on null.
20. **If one target dodges an attack on several, the next ones take no damage.** `apply_damage()` returns instead of going on.
21. **"In the back" never shows in the battle status window.** `update_info()` leaves its loop after the first party member. Unconfirmed.
22. **Pillars pushed into the water in two maps can share their position.** `create_engine_storage_key()` in `InteractableObjects.ts` doesn't include the map, so objects with the same index get the same key. `NPC.ts` has the same function, which nothing uses yet. Unconfirmed.
23. **The battle doesn't wait for a camera turn that has a `start_delay`**, so it's cut off if it's the last step of the recipe. See `play_stage_angle_sequence()` in `BattleAnimation.ts`. Unconfirmed.
24. **An animation played with a list of frame rates uses the previous rate for its first frame.** See `Phaser.Animation.play` in `static/phaser.js`. Unconfirmed.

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

- Let debuffs wear off early, as ailments do. The chances are already in `debuff_recovery_base_chances` in `Player.ts`, which nothing uses.
- Let enemies revive their allies. `EnemyAI.ts` skips those abilities.
- Battle animation recipes: `duration` for the tint and glow filters, an effect for `thickness` in `lighting_sequence` and for `value` in `misc_sequence`, and `"color": "element"` outside the casting recipes.
- Create the abilities that classes name but don't exist, and the item `vial`. They're under "Known gaps" in `.claude/specs/data-files.md`.

## Wiki

- Add the properties it lacks. The types explain them:
  - Abilities: `use_diminishing_ratio` and the category `skill`. In effects, `remove_buff`, `sub_effect`, a `quantity` with two values, and the types `extra_*`, `paralyze` and `elemental_level`
  - Items: `items_after_forge`. Main chars: `special_class_type` and `broken`. NPCs: `shadow_key`, `shadow_anchor_x` and `shadow_anchor_y`
  - Maps: `collision_embedded`, `collision_key_names` and `collision_files`
  - Init: `force_desired_fps`, `initial_shortcuts`, `azerty_inputs`, `gamepad` and `gamepad_*`
  - Battle animations: the ones in "Properties that aren't on the wiki" of `.claude/specs/battle-animations.md`
- Remove or correct the ones the engine doesn't read: `trails_mode`, `force_stage_update`, `bringToFront` (it's `bringToTop`) and `sufix` (it's `suffix`).
