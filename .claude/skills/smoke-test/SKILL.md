---
name: smoke-test
description: Checks a change by type-checking the code and the databases, checking formatting and booting the game headlessly. Also takes screenshots, previews battle animations and plays scripted input. Use after editing base/ or assets/, or to run or see the game.
---

# Smoke test

Run from the repository root. It writes only to the system's temp folder and doesn't touch `dist/`.

    node .claude/skills/smoke-test/smoke.js [options]

| Option | Effect |
|---|---|
| none | Boot with the settings in `assets/init.json`, skipping the start menu |
| `--map <map_key>` | Start on this map, where a teleport arrives. Repeatable |
| `--all-maps` | Boot every map (about 30 s) |
| `--anim <ability_key>` | Play a battle animation and save 16 of its frames as one image. Repeatable |
| `--all-anims` | Play every animation recipe (about 1 min) |
| `--all-enemies` | With the two above, target the whole enemy party |
| `--init key=value` | Override a value of `init.json` for this run. Repeatable |
| `--storage key=value` | Override a story variable of `storage_db.json` for this run. Repeatable |
| `--script <file.js>` | Run code in the page after boot |
| `--seconds <n>` | How long to let the game run before the screenshot (default 3) |

Open the screenshots it lists: an animation or menu can be wrong without causing an error. A flash shorter than the gap between two frames may not show. Results for unchanged sources are remembered, so reruns after editing only `assets/` are fast. When running several at once, start with one run so that the bundle is built.

## Scripts

Write the file in the scratchpad. It runs inside an async function, and what it returns is printed. It can use:

- `data`: the `GoldenSun` instance
- `await press("RIGHT", 500)`: hold a button for some milliseconds. Names are the keys of `default_inputs` in `init.json`
- `await until(() => condition)`: wait for something, 15 s at most
- `await sleep(500)` and `shot("name")`: wait, and save a screenshot

The default map starts with a cutscene that blocks the hero. Turn it off to move around:

    node .claude/skills/smoke-test/smoke.js --storage play_introduction=false --script walk.js

```js
const start = data.hero.tile_x_pos;
await press("RIGHT", 700);
await press("SELECT");
await until(() => data.menu_open);
await sleep(500);
shot("menu");
return {from: start, to: data.hero.tile_x_pos};
```

## When it fails

- `missing file ... on disk it is`: the letter case differs. It works on Windows but not on the demo host.
- `assets/dbs/...:<line>: ...`: the file doesn't match its type. If the engine does support what the file has, correct the type instead: start at `Databases` in `base/initializers/databases_loader.ts`.
- `engine log: ... [WARNING]`: usually a bad value in a JSON file.
- `never finished`: see "Why an animation hangs" in `.claude/specs/battle-animations.md`.
- `The game never finished loading`: the lines below it have the cause.
