# Battle animation recipes

The wiki documents nearly every recipe property on `Battle-animations`, particles on `Particles-engine`, and has a tutorial, `Creating-Plasma-battle-animation`. `data-files.md` explains how to fetch a page. This file has what the wiki leaves out.

## Writing a recipe

1. Copy the recipe in `assets/dbs/abilities_animations/` that moves most like the effect you want.
2. Name it after the ability's `battle_animation_key`, and set `key_name` to the ability's `key_name`.
3. If it needs its own sprites, add the atlas (`.png` and `.json`). Frames are named `<sprite key_name>/000`, `/001` and so on.
4. Play it with the smoke test's `--anim` option, and look at the frames.

| The effect | Recipes to start from |
|---|---|
| Falls from above | `spire` (rock that breaks up), `ice`, `ragnarok` (both diagonal), `ray` (lightning), `douse` (drops), `sleep` (slow puffs) |
| Rises from the ground | `volcano`, `gaia`, `quake` (lifts the ground and the target), `growth`, `frost` |
| Sweeps across the targets | `heat_wave`, `diamond_dust`, `leaf_blower`, `whirlwind` |
| Bursts at the targets | `plasma`, `fire`, `flare`, `cool` |
| Light around a character | `cure`, `revive`, `guard`, `impair`, `impact` |
| Weapon hit | `attack` |

`cure`, `diamond_dust`, `douse` and `sleep` use only particles, so they need no sprites. `sleep` is the shortest. The tester always targets enemies, so healing effects show up on them too.

## Timing

- Every `start_delay` counts from the start of the animation, in milliseconds. Entries don't wait for each other, except through `wait_for_index`.
- Delays and durations under 30 ms are treated as 0.
- Angles are in radians.
- `to` is added to the current value unless `is_absolute` is true. That includes names such as `"targets"`, so moving a sprite to the targets needs `"is_absolute": true`.

## Properties that aren't on the wiki

- `follow_caster` (top level): when true, the recipe's sprites move along with the caster.
- `x_ellipse_axis_factor_sequence`, `y_ellipse_axis_factor_sequence`: change the size of the ellipse the fighters stand on. Same properties as `x_sequence`.
- `misc_sequence`: `{"type": "trail_toggle", "start_delay": 2500, "sprite_index": 0}` switches a sprite's trail on or off. It always toggles, whatever its `value` says.
- `wait_for_index` (in `play_sequence`): start when the entry at that index has finished playing.
- `lighting_sequence` (this spelling): draws lightning. See `ray_db.json`.
  - `from`, `to`: each has a `pos` with `x` and `y` (pixels or a name such as `"targets"`), a fixed offset `delta`, and a random spread `range_delta`
  - `duration`: how long each bolt shows. Required
  - `count`, `interval_time`: how many bolts, and the time between them
  - `roughness`: how jagged they are, 0.01 by default
  - `glow`, `trail`, `trail_factor`, `trail_count`, `trail_colorize`, `render_position`, `bring_to_top`, `send_to_back`: appearance
  - `thickness` is read but has no effect

## Why an animation hangs

The battle continues only when every step has finished. These never do:

- a `play_sequence` entry with both `repeat` and `wait` set to true
- `wait_for_index` pointing at an entry that repeats, or that was skipped by `ignore_if_dodge` or `ignore_if_no_effect`
- a `blink_sequence` entry without `count`

The opposite also happens: the battle doesn't wait for a `stage_angle_sequence` entry that has a `start_delay`. If the camera turn is the last step, it gets cut off.

## Known limits

- `"color": "element"` works only in the casting recipes of `common_abilities_animations/`. Other recipes aren't told the ability's element.
- If a fighter uses the same animation twice in one round, the second time shows "Animation for ... not available", because `play()` in `BattleAnimationManager.ts` discards it after the first.
- `ignore_if_dodge` has no effect on abilities that deal damage: `apply_damage()` in `Battle.ts` clears the `dodged` flag before the animation reads it.
