# Session 1

2026-12-28. Set up the repository for Claude sessions, and fixed three bugs found along the way.

## Done

- `CLAUDE.md`: how to check a change, coding and session rules, where to find things.
- `.claude/rules/`: short notes for each area. Each loads only when a matching file is opened.
- `.claude/specs/`: engine flow, battle animations and data files, read on demand.
- `.claude/skills/smoke-test/`: one command that checks types, formatting and JSON, and boots the game headlessly. It can also open any map, play animations, press buttons and take screenshots.
- Comments in 8 files of `base/`, at places that are easy to misread.
- `README.md`: two lines for contributors.
- Bug fixes:
  - The animation key of `impact` had a capital letter, so it failed on case-sensitive hosts (`abilities_db.json`).
  - When a fighter used the same animation twice in a round, the second one showed "not available" (`BattleAnimationManager.ts`). It affected heroes with an extra turn and enemies repeating a priority move. Other enemy moves are loaded again right before they play.
  - `expected_party_level` was ignored when set in a Tiled map (`Map.ts`).

## Decisions

- Sessions should start with little context. That is why the notes are split into rules and specs, and point to the wiki instead of copying it.
- `assets/` has no `CLAUDE.md`, because the folder is published.
- The smoke test runs on Electron, which was already a dependency, in offscreen mode. In a hidden window the game only runs at about 1 fps.
- No permission rules or hooks were added, since the owner hasn't asked for any.

## Not done

- `ignore_if_dodge` has no effect on attacks that deal damage (`apply_damage()` in `Battle.ts`). Found by reading the code, not reproduced.
- Pushable objects with the same index on two maps share a storage key (`create_engine_storage_key()` in `InteractableObjects.ts`). Found by reading the code, not reproduced.
- The wiki lacks five recipe properties. They are described in `.claude/specs/battle-animations.md`.
- `.nvmrc` still says Node 14, but CI uses 22.
