# Golden Sun HTML5

RPG engine in TypeScript (`base/`) on Phaser CE 2, which is loaded as a global from `static/phaser.js`. Game content is JSON and images in `assets/`. People make games by editing `assets/` only, so make new features configurable from JSON.

## Checking a change

There are no unit tests. After changing `base/` or `assets/`, run this from the repository root (about 15 s, less when `base/` is unchanged):

    node .claude/skills/smoke-test/smoke.js

It checks types, formatting and JSON, boots the game without a window, fails on any error or engine warning, and prints the path of a screenshot to look at. The `smoke-test` skill covers other maps, battle animations and scripted input.

## Rules

- Always prefer to make things work like the original Golden Sun games. The exception is the enemy AI, which can be different and smarter.
- Import project files by relative path. `from "NPC"` passes the type check, but webpack can't resolve it, so it only works for types.
- `snake_case` for variables, functions and properties, `PascalCase` for types and classes. No abbreviations. Prefer an `enum` over repeated string literals.
- Run `npm run format` before staging. The pre-commit hook formats files but doesn't stage the result, and CI rejects unformatted code.
- `assets/` is published with the demo and releases, so keep notes and test files out of it. File names are case-sensitive on the demo host.
- Use Node 22, as CI does (`.nvmrc` is outdated). Install with `npm install --legacy-peer-deps`.

## Sessions

- If you are going to change files, first claim the next number by creating `.claude/sessions/session_<number>.md`. Before closing, log in it what you did, concisely. Read earlier logs only when you need to know what a past session did.
- `.claude/todos.md` lists what is worth fixing or developing. Add what you find and remove what is done or dropped. It has only open items, never history.
- Always give scoped or easy tasks to subagents on the latest Sonnet or Haiku model, to save tokens.
- Before closing, commit and push all work. The owner (`jjppof`) can commit directly to `master`. For anyone else, use a branch. The pre-commit hook prints every source file, so add `2>&1 | tail -3` to the commit command.
- Before closing, stop every process and subagent you started, unless the user allows it to keep running.

## Finding things

- Notes for each area load on their own when you open a file there (`.claude/rules/`).
- Read these only when the task needs them, from `.claude/specs/`:
  - `engine-flow.md`: startup, update loop, map changes, saving
  - `battle-animations.md`: writing recipes, timing, why an animation hangs
  - `data-files.md`: every JSON file, what it links to, and its wiki page
- Search these instead of reading them whole: `static/phaser.js`, `types/phaser.d.ts`, `assets/maps/`, and in `base/` `Map.ts`, `ControllableChar.ts` and `battle/BattleAnimation.ts`.
- This file loads in every session, so keep it short. New notes belong in a rule with `paths`, a spec, or a comment in the code.
