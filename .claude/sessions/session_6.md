# Session 6

2027-01-01. Fixed the two bugs of `.claude/todos.md` that weren't postponed, and two more that came up on the way. Then did what it had about the wiki.

## Done

- Who acts more than once in a round can't choose the same Djinni again, neither to unleash it nor to set it. It plays the error sound and says "Cannot use the same Djinni twice.", like the original. Cancelling an action frees its Djinni.
- The Aura Gloves work when they're used in battle: they raise the resistances of an ally by 40, like Ward. Their ability was in `unleash_ability` instead of `use_ability`.
- A summon takes its Djinn only once its target is chosen. Going back before that made the list forget the Djinn that the other chars had taken, and it offered summons that there weren't enough for.
- The engine logs an error when the `ability_key_name` of a Djinni isn't its `key_name`.
- Wiki: the rule about the keys of the Djinn, the properties that were missing, and `PSY1` to `PSY4`, which `initial_shortcuts` needs. The ones that the engine doesn't read are gone or have the right name. The values of the two ellipse sequences are radii in pixels, in spite of their names.

## Decisions

- The `key_name` and the `ability_key_name` of a Djinni must always be the same. Battles count on it, and freeze otherwise.
- The wiki explains only the particle properties that are useful and simple. The others are in `.claude/specs/battle-animations.md`.

## Not done

- The new bugs of `.claude/todos.md`, about particles. None of them can happen in the demo.
