---
paths:
  - "base/battle/**"
  - "assets/dbs/abilities_animations/**"
  - "assets/dbs/common_abilities_animations/**"
  - "assets/images/abilities_animations/**"
---

# Battle

- `Battle.ts` runs a fight and `BattleAnimationTester.ts` plays single animations. Both extend `BattleBase.ts`.
- Damage and effects change the characters' stats before the animation plays. Only the display catches up afterwards.
- An enemy that got away stays in `enemies_info` with `fled`, and it isn't downed. Check both to know who is still fighting.
- `check_phases()` starts the next action at once, so call it when everything about the current one is over, also the damage of its poison.
- `help/docs/battle_mechanics.txt` explains the original game's formulas. It is long, so search it.

## Battle animations

- An ability's `battle_animation_key` in `abilities_db.json` names its files, in the same letter case: the recipe `assets/dbs/abilities_animations/<key>_db.json` and, if it has its own sprites, `assets/images/abilities_animations/<key>.png` and `.json`. Most abilities have no recipe yet, which is fine.
- Before writing a recipe, read `.claude/specs/battle-animations.md`.
- After each edit, play it and look at the image of its frames:

      node .claude/skills/smoke-test/smoke.js --anim <ability_key_name>

- After changing `BattleAnimation.ts`, `ParticlesWrapper.ts` or a filter, play every recipe with `--all-anims`.
- A new recipe property needs a type in `BattleAnimationRecipe` and a constructor argument, both in `BattleAnimation.ts`, and the same position in `get_animation_instance()` in `BattleAnimationManager.ts`.
