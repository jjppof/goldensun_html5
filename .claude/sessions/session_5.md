# Session 5

2026-12-28. Went through the 5 bugs of `.claude/todos.md` that need content the demo doesn't have with the owner, one by one, and fixed them, along with 17 more that came up on the way. Some of those did happen in the demo.

## Done

- Menus with nothing to show don't freeze any more: Psynergy, items and Djinn, in and out of battle, and the status screens. They say it with the texts of the original, L and R skip who has nothing, and there's no Djinn button until the party has a Djinni.
- In battle, pressing A on an item without use or on a Djinni that is recovering froze the game. Now they play the error sound and tell why, and so do broken items.
- Running away (`Battle.ts`): the poison of an enemy comes right after its failed escape, and not on who got away. The odds are the ones of the original: 50% for the party at the same level, and always 70% for enemies.
- How a battle ends is a new enum, `battle_outcomes`. `victory_events` and `all_enemies_fled_events` were swapped. An enemy that gets away gives nothing, and nobody gets a Djinni that wasn't defeated: on a map, it hides until the party comes back.
- Items in battle don't take PP nor depend on a seal, and can't be used again once they're used up. Enemies forget their broken items, and an enemy with nothing to do defends instead of freezing the battle.
- At the last level of the curve or of the game, chars stop evolving, the texts don't mention a next level, and `char_level_change` accepts it.
- `variation_on_final_result` adds its points to the result. They, and `r` in an `expression`, are picked only once per effect.
- In the lists of Psynergy and items, changing the char keeps the title and the descriptions, also after backing out of choosing a target.
- Wiki: all of the above that a JSON file can set.

## Decisions

- The Summon button stays even without Djinn on standby, on purpose, as in Dark Dawn: it helps to plan ahead.
- Enemies use items that can break until they break. In the original they never use them.
- Running away from a `battle` event runs none of its lists of events. There's no list for it, since `can_escape` can prevent it.
- `variation_on_final_result` always makes an effect bigger, also a loss, like the random part of the damage in the original. Equipment keeps it: its points are picked when it's equipped.
- The `flee` of Kite went from a weight of 0.15 to 0.1, so that it tries to run away as often as in the original.

## Not done

- The new bugs of `.claude/todos.md`: using the same Djinni twice in a round, and the ability of the Aura Gloves.
