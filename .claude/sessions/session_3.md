# Session 3

2026-12-28. Went through the 24 bugs of `.claude/todos.md` with the owner, one by one, and fixed them. "In the back", in the battle status window, became a feature, since the engine only supports 4 chars.

## Done

- New rule in `CLAUDE.md`: things work like the original games, except the enemy AI.
- Effects in battle (`Battle.ts`, `Effect.ts`, `Player.ts`, `BattleFormulas.ts`): waking up, cures, Break, reviving, chances, durations, early ends, the boost of summons, and a count of turns for each fighter. Everything temporary is removed when the battle ends.
- Damage: the elemental factor multiplies in psynergy and summons, and items count as 100 of power. Dodges only affect who dodges, also in the animation and in the added effects.
- Messages: one for each thing that happens, never a wait for a key without a new text, and the same text for all weapon unleashes.
- Battle status window, shop comparison (it now tries the item on), enemies' cures, storage keys with the map, camera turns with a delay, lists of frame rates and Sheba's curves.
- Found on the way and fixed: levelling up with an ability that doesn't exist froze the victory, a summon's boost never ended, an animation step that waits for a skipped one hung, and an error when switching characters in the battle status window.
- Data: durations, chances, Drench, Restore, Quartz, Flare Burst and Apollo's Axe.
- Wiki: effects of abilities, curves of the main chars and `ignore_if_dodge`.

## Decisions

- The rules of the original that `help/docs/battle_mechanics.txt` doesn't have were checked in a decompilation of both games (github.com/PascalPixel/alchemy), only to learn how they behave.
- `chance` is the exact chance on the caster's own side. On an opponent it's a base chance, changed by levels, luck, vulnerabilities and distance.
- An effect without `turns_quantity` lasts until the end of the battle.
- Effects on stats are applied again on every update of the stats, so their dice are rolled once, before adding them (`Effect.roll_dice()`).

## Not done

- The 10 bugs that are now in `.claude/todos.md`. All of them were found in this session, after the owner's decisions.
