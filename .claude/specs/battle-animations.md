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

`thickness` in `lighting_sequence` and `value` in `misc_sequence` are accepted, but they have no effect.

The particle ones below are left out on purpose, since they're advanced or rarely needed:

- Emitter: `x_step` and `y_step` (px between the particles of an emission), `radiate` (a random direction between two angles, clockwise from 0, which is up), `radiateFrom` (away from a point), `dynamic_pos` (follows a fighter that moves), `hue_angle` (in rad, only for sprites), `resize_renderer`.
- `target`: `speed` (`"linear"` slows down and `"reverse"` speeds up), `control` (points that multiply the velocity, and with `refresh_target` it aims again until the next point), `dynamic_pos`.
- `transforms`, in the emitter, gives each particle several sets of position, velocity and scale. It's shown at the average of the active ones, which `transform_control` sets in the particle, from a point with `x` 0 on. `target` moves only the one of its `transform_key`, and needs a `velocity` too. Only `fire` uses them.

## Why an animation hangs

The battle continues only when every step has finished. These never do:

- a `play_sequence` entry with both `repeat` and `wait` set to true
- `wait_for_index` pointing at an entry that repeats
- a `blink_sequence` entry without `count`

## Known limits

- `"color": "element"` works only in the casting recipes of `common_abilities_animations/`. Other recipes aren't told the ability's element.
- With `"sprite_index": "targets"`, `ignore_if_dodge` leaves out only the targets that dodged. With any other sprite, the entry is skipped only if all of them did.
