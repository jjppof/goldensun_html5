# Session 4

2026-12-28. Went through the 10 bugs of `.claude/todos.md` with the owner, one by one, and fixed them, along with 11 more that came up on the way. Sheba's `idle` action is postponed until her whole spritesheet is made.

## Done

- End of the round (`Battle.ts`, `Player.ts`): HP and PP recovery works, also the one of items and abilities. The order is djinn, then the recovery and the ends of effects of each fighter.
- Haunt, Death Card and any other effect that adds `downed`, and effects with `on_caster`.
- Damage and healing: the random part goes from 0 to 3, also in healing, but not from the menu nor in PP. An attack does at least 1 damage.
- Effects on the current HP or PP with `relative_to_property` add to it. Ember and Spring use it, and the Cookie gives 5 to 7 PP.
- Enemies: they only heal who is below 25% of its HP, each one has its own items, and changes of max HP and PP work on them.
- The effect `elemental_level` is gone, PP can be healed from the menu, and no battle goes over the level limit.
- Stats: the class also multiplies djinn, permanent boosts and what the equipment adds. The item menu compares items by trying them on, like the shop.
- Defend halves the damage from the start of the round, with the new usage `battle_round_start`. Protections don't add up. Abilities of `user` type, that got the char in the middle of the party as their target, now get the caster.
- Menus: Wish and the Spirit Ring heal the whole party, and Revive does nothing on who is standing. Only the items of a single use are spent. The ones that can break do it one time in eight, unless they're used on the whole party.
- Shade takes 60% of the damage away, and the log says which PP are lost and when who drains is full.
- Wiki: recovery, `on_caster`, `relative_to_property`, `downed`, `weight_recover_hp`, `battle_round_start`, protections, the boosts of the classes and the use on the whole party.

## Decisions

- Everything is like the original games, except the enemy AI. Haunt has no limit.
- An effect with `on_caster` is applied once per use, unless all the targets dodge. The original has nothing like it.
- Avimander isn't the one of the original on purpose: he's for testing. He keeps his recovery, and his max HP went from 2,800 to 2,900, so that the party wins about as often as before in simulated fights. The other enemies didn't change, so their fights are a bit easier.

## Not done

- The new bugs of `.claude/todos.md`. None of them can happen in the demo.
