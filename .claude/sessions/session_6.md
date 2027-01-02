# Session 6

2027-01-01. Fixed the two bugs of `.claude/todos.md` that weren't postponed, and two more that came up on the way.

## Done

- Who acts more than once in a round can't choose the same Djinni again, neither to unleash it nor to set it. It plays the error sound and says "Cannot use the same Djinni twice.", like the original. Cancelling an action frees its Djinni.
- The Aura Gloves work when they're used in battle: they raise the resistances of an ally by 40, like Ward. Their ability was in `unleash_ability` instead of `use_ability`.
- A summon takes its Djinn only once its target is chosen. Going back before that made the list forget the Djinn that the other chars had taken, and it offered summons that there weren't enough for.
- The engine logs an error when the `ability_key_name` of a Djinni isn't its `key_name`.

## Decisions

- The `key_name` and the `ability_key_name` of a Djinni must always be the same. Battles count on it, and freeze otherwise.

## Not done

- The wiki doesn't say so yet. It's in `.claude/todos.md`.
