# Open items

Only what is still open. When an item is done or dropped, remove it. Don't write here what was done or why. Ideas that already have a GitHub issue aren't repeated.

"Unconfirmed" means that the problem comes from reading the code and nobody has seen it in the game yet.

## Bugs that the demo's content can trigger

1. **The shop and the item menu log errors about Sheba**, whose `idle` action has eight directions in `npc_db.json`, but only one in its spritesheet. *Postponed* until her whole spritesheet is made.
2. **What Reveal uncovers stays uncovered if the game is saved meanwhile.** After loading, the hidden teleport of the `cave` map works without Reveal, and hidden objects are visible. `generate_snapshot()` in `Snapshot.ts` finishes Reveal, but only after reading the state of the map.

## Bugs that need content the demo doesn't have

1. **Pixel particles on a map are only drawn in its top left corner**: 480x160 px, or the size of the game canvas when `resize_renderer` is false, as in the `grant_ability` event.
2. **Some particle options throw errors**: `animation` and `"random_in_zone": false` in an emitter, and `gravity_well` along with `transforms`.
3. **Others do only a part of what they should**: `random_animation_start` changes only the first frame, a point of `transform_control` can't add a transform without leaving out another, and the `duration` in the `control` of a `target` changes for all the particles.
4. **A NPC deactivated by an event is an invisible wall after loading a save**, if it has no storage variable for `active`, which is only saved for interactable objects. Fix the one about Reveal first, or hidden NPCs will have it too.
5. **Changing `base_collision_layer` with a storage variable while the map is open only changes the number.** The sprite and the body stay in the previous layer, and saving or changing the layer again throws an error. It's in `check_storage_keys()` in `MapEntity.ts`.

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
- Make `.husky/pre-commit` executable with `git update-index --chmod=+x`. On macOS and Linux git ignores it, so nothing formats the files before a commit.
- Correct the 10 `@param` comments that name parameters that don't exist. `npm run docs` lists them.

## Code

- Pass the database entry to the constructors that take 20 to 55 positional arguments, such as `Ability`, `Item`, `NPC` and `BattleAnimation`, now that the entries have types.
- Share the code of the events that exist twice, for chars and for interactable objects, such as `CharTweenPositionEvent` and `IOTweenPositionEvent`. Both targets are a `MapEntity`.
- Remove the repeated logic for buying an item, marked with a todo in `BuyArtifactsMenu.ts`.
- Avoid creating four arrays on each call of `sort_sprites()` in `Map.ts`.
- Remove the effect types `flee` and `encounters` from `Effect.ts`, and the `spacing` of the emitters from `ParticlesWrapper.ts`, or make them work. The engine accepts them, but they don't do anything.

## Features

- Support parties of more than 4 chars. Nothing stops a fifth from joining, but only 4 fight and there's no way to switch them in battle. The battle status window also fails with the others: `update_info()` in `BattleStatusWindow.ts` never shows "In the back", and `set_sprites()` throws an error, since they have no sprite in the battle.
- Compare the abilities, items, classes and enemies of `assets/dbs/` with the data of the original games. Some values differ: Zephyr doubles the agility, Sarcophagus has no element, and Drain and Psy Drain can fail, for example. Avimander is different on purpose: he's modified for testing.
- Let enemies revive their allies. `EnemyAI.ts` skips those abilities.
- Battle animation recipes: `duration` for the tint and glow filters, an effect for `thickness` in `lighting_sequence` and for `value` in `misc_sequence`, and `"color": "element"` outside the casting recipes.
- Create the abilities that classes name but don't exist, and the item `vial`. They're under "Known gaps" in `.claude/specs/data-files.md`.
