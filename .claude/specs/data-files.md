# Data files

The wiki documents every property. To read a page, fetch its raw text:

    https://raw.githubusercontent.com/wiki/jjppof/goldensun_html5/<Page>.md

`Game-Events` is long (97 KB), so search it for the event's name.

## Databases (`assets/dbs/`)

Entries are identified by `key_name` unless noted. `Databases` in `base/initializers/databases_loader.ts` leads to the type of every file, which also has the properties that the wiki lacks.

| File | Links to | Wiki page |
|---|---|---|
| `../init.json` (settings, no entries) | maps, npc, items, abilities, bgm | `Game-initialization-settings` |
| `abilities_db` | recipe files, through `battle_animation_key` | `Abilities` |
| `bgm_db` (by `key`) | audio files | `BGMs` |
| `classes_db` (list under `classes`) | abilities | `Classes` |
| `custom_field_psynergies_db` | script files loaded at startup | none |
| `djinni_db` | abilities (same key) | `Djinn` |
| `enemies_db` | abilities, items | `Enemies` |
| `enemies_parties_db` | enemies, djinni | `Enemies-Parties` |
| `inn_db` (by `inn_id`) | nothing | none |
| `interactable_objects_db` | abilities, through `psynergies_info`; sprites | `Interactable-objects-(DB)` |
| `items_db` | abilities, main chars | `Items` |
| `main_chars_db` | npc (same key), abilities, items, djinni | `Main-Chars` |
| `maps_db` | Tiled files, tilesets, battle backgrounds | `Maps` |
| `misc_animations_db` | sprites | none |
| `npc_db` | sprites, voices | `NPCs-(DB)` |
| `se_db` (groups of sounds) | audio files | none |
| `shopkeep_dialog_db` | nothing | `Shopkeep-dialog` |
| `shops_db` | items, shopkeep dialog | `Shops` |
| `storage_db` (variable: starting value) | nothing | `Storage` |
| `summons_db` | abilities (same key) | `Summons` |

Not on the wiki: the `gamepad`, `gamepad_*`, `azerty_inputs` and `initial_shortcuts` settings of `init.json`. The key codes are read in `base/XGamepad.ts`.

## Maps (`assets/maps/`)

| Part of the Tiled file | Wiki page |
|---|---|
| Properties of the map, layers, tiles and collision objects | `General-properties` |
| `npc/...` | `NPCs-(Map)`, `Special-NPCs` |
| `interactable_object/...` | `Interactable-objects-(Map)`, `Interactable-Objects-summary` |
| `tile_event/...` | `Tile-Events` |
| `game_event/...` and the `game_events` lists | `Game-Events` |

Tutorials: `Creating-a-simple-map`, `Adding-NPCs-to-the-map`, `Adding-Interactable-Objects-to-the-map`, `Random-battles`, `Animated-Tiles`.

## Battle animations

| Files | Wiki page |
|---|---|
| `abilities_animations/<key>_db.json` | `Battle-animations`, tutorial `Creating-Plasma-battle-animation` |
| `particles_sequence` in a recipe | `Particles-engine` |
| `common_abilities_animations/` (casting, dodging, fleeing) | same format as `Battle-animations` |
| Sprites of the fighters | `Battle-sprites-explanation` |

## Known gaps

The demo only has enough content to show the engine, so these are not new mistakes:

- Most abilities have no battle animation recipe.
- `classes_db` names 17 abilities that `abilities_db` doesn't have, such as `stone_spire` and `odyssey`.
- The `item_reward` of one enemy, `vial`, is not in `items_db`.
