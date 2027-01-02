# Session 6

2027-01-01. Fixed the two bugs of `.claude/todos.md` that weren't postponed.

## Done

- Who acts more than once in a round can't choose the same Djinni again, neither to unleash it nor to set it. It plays the error sound and says "Cannot use the same Djinni twice.", like the original. Cancelling an action frees its Djinni.
- The Aura Gloves work when they're used in battle: they raise the resistances of an ally by 40, like Ward. Their ability was in `unleash_ability` instead of `use_ability`.

## Not done

- The new bugs of `.claude/todos.md`: the Djinn that are forgotten when a summon is cancelled, and Djinn whose ability has another key.
