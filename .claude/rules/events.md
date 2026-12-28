---
paths:
  - "base/game_events/**"
  - "base/tile_events/**"
---

# Game events and tile events

Game events are story steps such as dialogs, moves and battles. Tile events fire when the hero steps on a tile, such as teleports and jumps. They are separate systems, but each has an `event_types` enum, a `JumpEvent` and a `TeleportEvent`, so check which one you are importing.

## Adding a game event

1. Add the type to `event_types` in `GameEvent.ts`.
2. Create `<Name>Event.ts` with a class that extends `GameEvent` and implements `_fire()` and `_destroy()`. Never override `fire()` or `destroy()`. Copy `SetPartyCoinsEvent.ts` for an instant event, `TimerEvent.ts` for one that takes time.
3. Add a `case` to `get_event_instance()` in `GameEventManager.ts`. Arguments are positional.
4. Tell the user to document its JSON on the wiki page `Game-Events`.

## Adding a tile event

1. Add the type to `event_types` in `TileEvent.ts`.
2. Create a class that extends `TileEvent` and implements `fire()` and `destroy()`.
3. Add a branch to `get_event_instance()` in `TileEventManager.ts`.
4. Add a `case` to `check_tile_events()` in the same file. Without it the event never fires, and nothing is logged.
5. Tell the user to document its JSON on the wiki page `Tile-Events`.

## How game events run

- An event that takes time does `++this.data.game_event_manager.events_running_count` in `_fire()`. When it ends, it decrements the counter exactly once, then fires its `finish_events` with `this.origin_npc`. If the counter doesn't get back to 0, the hero stays frozen and the map stops updating.
- Events in the same list all start at once. Only `finish_events` runs things in sequence.
- An event can fire more than once, so reset its internal state when it ends.
- `get_event_instance()` returns null for an unknown type. Check for that before using the result.
- For work on every frame, use `game_event_manager.add_callback()`, and `remove_callback()` when the event ends.
