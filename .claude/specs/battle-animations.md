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

- `shift_direction` (next to `shift`): for a `to` such as `"targets"`, a positive `shift` goes towards the center of the screen with `"in_center"`, and away from it with `"out_center"`, whichever side the fighter is on.
- `round_final_value` (next to `to`): rounds the final value down.
- `thickness` in `lighting_sequence` and `value` in `misc_sequence`: the types accept them, but they have no effect.

## Why an animation hangs

The battle continues only when every step has finished. These never do:

- a `play_sequence` entry with both `repeat` and `wait` set to true
- `wait_for_index` pointing at an entry that repeats
- a `blink_sequence` entry without `count`

## Known limits

- `"color": "element"` works only in the casting recipes of `common_abilities_animations/`. Other recipes aren't told the ability's element.
- With `"sprite_index": "targets"`, `ignore_if_dodge` leaves out only the targets that dodged. With any other sprite, the entry is skipped only if all of them did.
