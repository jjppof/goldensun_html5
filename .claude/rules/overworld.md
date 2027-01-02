---
paths:
  - "base/Map.ts"
  - "base/NPC.ts"
  - "base/Hero.ts"
  - "base/MapEntity.ts"
  - "base/ControllableChar.ts"
  - "base/Collision.ts"
  - "base/Storage.ts"
  - "base/Snapshot.ts"
  - "base/interactable_objects/**"
  - "base/field_abilities/**"
---

# Maps, characters and saving

- NPCs, objects and events are JSON strings in a Tiled map's properties (`npc/...`, `interactable_object/...`, `tile_event/...`, `game_events`). `Map.mount_map()` turns them into objects.
- `MapEntity` is the parent of `ControllableChar` (the hero and the NPCs) and of `InteractableObjects`. What both need goes there.
- Leaving a map discards the state of its NPCs and objects. Only storage variables last.
- The warning `... is not a valid JSON or does not exist in db file` can hide any exception thrown while creating an NPC or object. If the JSON is fine, look for a bug in the constructor.
- To test a map, run the smoke test with `--map <map_key_name>`, or `--all-maps` after changing `Map.ts`.

## State that must last

Prefer a storage variable. It survives both leaving the map and saving, and older saves get the starting value from `storage_db.json`. To let a property of an NPC or object use one, follow an existing property: `visible` in `MapEntity` if both have it, `enable` in `InteractableObjects` or `movement_type` in `NPC` if not.

1. Add it to the `storage_keys` type, and read it in the constructor with `get_stored_value()`.
2. Write it to storage when it changes.
3. Update it in `check_storage_keys()` with `update_from_storage()`, so that the `set_value` event can change it while the map is open.

Without a storage variable, a property can only survive saving, not leaving the map. A save holds just the current map's NPCs and objects, matched by their position in the list. Update every step:

1. Its type and `generate_snapshot()` in `Snapshot.ts`. For what NPCs and objects both have, that's `EntitySnapshot` and `get_entity_snapshot()`.
2. The restore, which depends on what owns the property:
   - NPC and object: `restore_sprite()` in `MapEntity.ts`, if it needs the sprite
   - NPC: `create_npc()` in `Map.ts`, or `init_npc()` in `NPC.ts` if it needs the sprite
   - Object: `create_interactable_object()` in `Map.ts`, or `initial_config()` in `InteractableObjects.ts`
   - Party member: `initializers/main_chars.ts`
3. A default for older saves: `snapshot_info?.property ?? default_value`.

## Adding a field psynergy

1. Create a class in `field_abilities/`. The comment on `FieldAbilities` lists what it must do.
2. Register it under the ability's key in `initialize_field_abilities()` in `initializers/abilities.ts`.
3. Set `is_field_psynergy` on the ability in `abilities_db.json`.
4. If it acts on objects, add it to their `psynergies_info` in `interactable_objects_db.json`.

## Adding a type of interactable object

1. Create a subclass in `interactable_objects/`, a flag for it in `interactable_objects_db.json`, and a getter in `InteractableObjects.ts`.
2. Choose and set up the class in `create_interactable_object()` in `Map.ts`.
3. Save its own state under `state_by_type` in `Snapshot.ts`, and restore it.
