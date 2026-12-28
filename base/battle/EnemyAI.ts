// Enemy target rolling: http://forum.goldensunhacking.net/index.php?topic=2793.0

import {ability_types, ability_target_types, ability_ranges, ability_categories, Ability} from "../Ability";
import * as _ from "lodash";
import {weighted_random_pick} from "../utils";
import {Enemy} from "../Enemy";
import {GoldenSun} from "../GoldenSun";
import {ItemSlot, MainChar} from "../MainChar";
import {PlayerAbility} from "../main_menus/MainBattleMenu";
import {permanent_status, temporary_status} from "../Player";
import {Target} from "./BattleStage";
import {effect_types} from "../Effect";
import {BattleCursorManager} from "./BattleCursorManager";

enum abilities_options {
    RANDOM_ABILITY,
    RECOVER_HP,
    RECOVER_AILMENT,
}

/** Enemies only heal who has less than this part of its max HP. */
const HEALING_THRESHOLD = 0.25;

/** Ailments that enemies cure, from the most to the least serious one. */
const AILMENTS_BY_SERIOUSNESS: (permanent_status | temporary_status)[] = [
    temporary_status.SLEEP,
    temporary_status.STUN,
    temporary_status.DEATH_CURSE,
    permanent_status.VENOM,
    permanent_status.POISON,
    permanent_status.HAUNT,
    temporary_status.SEAL,
    temporary_status.DELUSION,
];

type PlayerInfo = {
    battle_key: string;
    instance: Enemy | MainChar;
};

type CasterAbility = {
    key_name: string;
    use_weight: number;
    item_obj: ItemSlot;
};

/** An ally that needs help and the abilities that can help it. */
type AllyHelp = {
    target_index: number;
    abilities: CasterAbility[];
};

export class EnemyAI {
    static roll_action(
        data: GoldenSun,
        caster: PlayerInfo & {instance: Enemy},
        allies: PlayerInfo[],
        enemies: PlayerInfo[]
    ): PlayerAbility {
        const caster_abilities = caster.instance.abilities.map(ability => {
            return {
                key_name: ability.key_name,
                use_weight: ability.use_weight,
                item_obj: null as Enemy["items"][0],
            };
        });

        //mounts list of abilities that can be casted from items
        const item_abilities = caster.instance.items.flatMap((item: Enemy["items"][0]) => {
            if (item.quantity === 0) {
                return [];
            }
            return data.info.items_list[item.key_name].use_ability
                ? [
                      {
                          key_name: data.info.items_list[item.key_name].use_ability,
                          use_weight: item.use_weight,
                          item_obj: item,
                      },
                  ]
                : [];
        });

        const all_abilities = item_abilities
            .concat(caster_abilities)
            .filter(ability => caster.instance.current_pp >= data.info.abilities_list[ability.key_name].pp_cost);

        if (all_abilities.length === 0) {
            data.logger.log_message(`${caster.instance.key_name} should have at least one ability.`);
        }

        const hp_recovery = EnemyAI.find_hp_recovery(data, caster, allies, all_abilities);
        const ailment_cure = EnemyAI.find_ailment_cure(data, caster, allies, all_abilities);

        const what_to_do = weighted_random_pick(
            [abilities_options.RANDOM_ABILITY, abilities_options.RECOVER_HP, abilities_options.RECOVER_AILMENT],
            [
                (caster.instance as Enemy).weight_pick_random_ability,
                hp_recovery ? (caster.instance as Enemy).weight_recover_hp : 0.0,
                ailment_cure ? (caster.instance as Enemy).weight_recover_ailment : 0.0,
            ]
        );

        if (what_to_do === abilities_options.RANDOM_ABILITY) {
            return EnemyAI.pick_random_ability(data, caster, allies, enemies, all_abilities);
        } else if (what_to_do === abilities_options.RECOVER_HP) {
            return EnemyAI.pick_help_ability(data, caster, allies, hp_recovery);
        } else {
            return EnemyAI.pick_help_ability(data, caster, allies, ailment_cure);
        }
    }

    static get_targets(ability: Ability, main_target_index: number, players: PlayerInfo[]): Target[] {
        const range_center = BattleCursorManager.RANGES.length >> 1;
        const ability_range: number = ability.range === ability_ranges.ALL ? ability_ranges.ELEVEN : ability.range;
        const range_start = range_center - (ability_range >> 1);
        const start_target_index = main_target_index - (ability_range >> 1);
        let range_counter = 0;
        return players.flatMap((player, index) => {
            if (index < start_target_index || index >= start_target_index + ability_range) {
                return [
                    {
                        magnitude: null,
                        target: {
                            instance: null,
                            battle_key: player.battle_key,
                        },
                    },
                ];
            }
            const this_range_index = range_start + range_counter;
            ++range_counter;
            return [
                {
                    magnitude: BattleCursorManager.RANGES[this_range_index],
                    target: {
                        instance: player.instance,
                        battle_key: player.battle_key,
                    },
                },
            ];
        });
    }

    static pick_random_ability(
        data: GoldenSun,
        caster: PlayerInfo,
        allies: PlayerInfo[],
        enemies: PlayerInfo[],
        all_abilities: {
            key_name: string;
            use_weight: number;
            item_obj: ItemSlot;
        }[]
    ) {
        const available_abilities = all_abilities.filter(ability => {
            const ability_obj = data.info.abilities_list[ability.key_name];
            if (ability_obj.type === ability_types.HEALING) {
                return false;
            }
            for (let effect of ability_obj.effects) {
                if (effect.type === effect_types.TEMPORARY_STATUS || effect.type === effect_types.PERMANENT_STATUS) {
                    if (effect.status_key_name === permanent_status.DOWNED) {
                        continue;
                    }
                    if (!effect.add_status) {
                        return false;
                    }
                }
            }
            return true;
        });
        let chosen_ability: typeof all_abilities[0];
        if (available_abilities.length) {
            const weights = available_abilities.map(ability => ability.use_weight);
            chosen_ability = weighted_random_pick(available_abilities, weights);
        } else if (all_abilities.length) {
            const weights = all_abilities.map(ability => ability.use_weight);
            chosen_ability = weighted_random_pick(all_abilities, weights);
        } else {
            return {
                key_name: null,
                battle_animation_key: null,
                item_slot: null,
                targets: null,
            };
        }
        const ability_obj = data.info.abilities_list[chosen_ability.key_name];
        let targets: Target[];
        if (ability_obj.battle_target === ability_target_types.NO_TARGET) {
            targets = [];
        } else if (ability_obj.battle_target === ability_target_types.USER) {
            targets = [
                {
                    magnitude: 1,
                    target: {
                        instance: caster.instance,
                        battle_key: caster.battle_key,
                    },
                },
            ];
        } else if (
            ability_obj.battle_target === ability_target_types.ALLY ||
            ability_obj.battle_target === ability_target_types.ENEMY
        ) {
            const players = ability_obj.battle_target === ability_target_types.ALLY ? allies : enemies;
            const available_indexes = players.flatMap((player, index) =>
                player.instance.has_permanent_status(permanent_status.DOWNED) ? [] : [index]
            );
            let main_target_index: number;
            main_target_index = _.sample(available_indexes);
            if (
                [
                    ability_types.ADDED_DAMAGE,
                    ability_types.MULTIPLIER,
                    ability_types.BASE_DAMAGE,
                    ability_types.SUMMON,
                    ability_types.DIRECT_DAMAGE,
                ].includes(ability_obj.type)
            ) {
                if (Math.random() < (caster.instance as Enemy).target_weaker_chance) {
                    const biggest_hp = Math.max(...enemies.map(enemy => enemy.instance.max_hp));
                    const weights = enemies.map(enemy => (biggest_hp - enemy.instance.current_hp) / biggest_hp);
                    main_target_index = weighted_random_pick(
                        available_indexes,
                        available_indexes.map(index => weights[index])
                    );
                }
            }
            targets = EnemyAI.get_targets(ability_obj, main_target_index, players);
        }
        return {
            key_name: chosen_ability.key_name,
            battle_animation_key:
                ability_obj.battle_animation_key in caster.instance.battle_animations_variations
                    ? caster.instance.battle_animations_variations[ability_obj.battle_animation_key]
                    : ability_obj.battle_animation_key,
            item_slot: chosen_ability.item_obj,
            targets: targets,
        };
    }

    /** Whether an ability can be used on this ally. Some of them only work on who uses them. */
    static reaches(data: GoldenSun, ability: CasterAbility, caster: PlayerInfo, ally: PlayerInfo) {
        return (
            data.info.abilities_list[ability.key_name].battle_target !== ability_target_types.USER ||
            ally.battle_key === caster.battle_key
        );
    }

    /**
     * Picks one of the allies that are running out of HP, and finds the abilities of the caster that heal it.
     * Returns null if no one needs healing or if the caster can't heal.
     */
    static find_hp_recovery(
        data: GoldenSun,
        caster: PlayerInfo,
        allies: PlayerInfo[],
        all_abilities: CasterAbility[]
    ): AllyHelp {
        const healing_abilities = all_abilities.filter(ability => {
            const ability_obj = data.info.abilities_list[ability.key_name];
            return ability_obj.type === ability_types.HEALING && !ability_obj.affects_pp;
        });
        const available_indexes = allies.flatMap((ally, index) =>
            EnemyAI.is_running_out_of_hp(ally.instance as Enemy) &&
            healing_abilities.some(ability => EnemyAI.reaches(data, ability, caster, ally))
                ? [index]
                : []
        );
        if (!available_indexes.length) {
            return null;
        }

        const biggest_hp = Math.max(...allies.map(ally => ally.instance.max_hp));
        const target_index = weighted_random_pick(
            available_indexes,
            available_indexes.map(index => (biggest_hp - allies[index].instance.current_hp) / biggest_hp)
        );
        return {
            target_index: target_index,
            abilities: healing_abilities.filter(ability =>
                EnemyAI.reaches(data, ability, caster, allies[target_index])
            ),
        };
    }

    /** Whether this ally is still fighting, but with little HP. */
    static is_running_out_of_hp(ally: Enemy) {
        return !ally.is_downed() && !ally.fled && ally.current_hp < ally.max_hp * HEALING_THRESHOLD;
    }

    /**
     * Finds the ally with the most serious ailment that the caster can cure, and the abilities that cure it.
     * Returns null if there's nothing to cure.
     */
    static find_ailment_cure(
        data: GoldenSun,
        caster: PlayerInfo,
        allies: PlayerInfo[],
        all_abilities: CasterAbility[]
    ): AllyHelp {
        for (let ailment of AILMENTS_BY_SERIOUSNESS) {
            const curing_abilities = all_abilities.filter(ability => {
                const ability_obj = data.info.abilities_list[ability.key_name];
                return (
                    ability_obj.type === ability_types.EFFECT_ONLY &&
                    ability_obj.effects.some(
                        effect =>
                            (effect.type === effect_types.TEMPORARY_STATUS ||
                                effect.type === effect_types.PERMANENT_STATUS) &&
                            !effect.add_status &&
                            effect.status_key_name === ailment
                    )
                );
            });
            if (!curing_abilities.length) continue;

            for (let target_index = 0; target_index < allies.length; ++target_index) {
                const ally = allies[target_index];
                if (!EnemyAI.is_harmed_by(data, ally.instance as Enemy, ailment)) continue;
                const abilities = curing_abilities.filter(ability => EnemyAI.reaches(data, ability, caster, ally));
                if (abilities.length) {
                    return {target_index: target_index, abilities: abilities};
                }
            }
        }
        return null;
    }

    /** Whether this ally has this ailment and it really gets in its way. */
    static is_harmed_by(data: GoldenSun, ally: Enemy, ailment: permanent_status | temporary_status) {
        if (ally.has_permanent_status(permanent_status.DOWNED) || ally.fled) {
            return false;
        }
        const has_ailment =
            ally.has_permanent_status(ailment as permanent_status) ||
            ally.has_temporary_status(ailment as temporary_status);
        if (!has_ailment) {
            return false;
        }
        const ally_abilities = ally.abilities.map(ability => data.info.abilities_list[ability.key_name]);
        if (ailment === temporary_status.SEAL) {
            return ally_abilities.some(ability => ability.ability_category === ability_categories.PSYNERGY);
        } else if (ailment === temporary_status.DELUSION) {
            return ally_abilities.some(ability => ability.can_be_evaded);
        }
        return true;
    }

    static pick_help_ability(data: GoldenSun, caster: PlayerInfo, allies: PlayerInfo[], ally_help: AllyHelp) {
        const abilities_weights = ally_help.abilities.map(ability => ability.use_weight);
        const chosen_ability = weighted_random_pick(ally_help.abilities, abilities_weights);
        const ability_obj = data.info.abilities_list[chosen_ability.key_name];

        const targets = EnemyAI.get_targets(ability_obj, ally_help.target_index, allies);

        return {
            key_name: chosen_ability.key_name,
            battle_animation_key:
                ability_obj.battle_animation_key in caster.instance.battle_animations_variations
                    ? caster.instance.battle_animations_variations[ability_obj.battle_animation_key]
                    : ability_obj.battle_animation_key,
            item_slot: chosen_ability.item_obj,
            targets: targets,
        };
    }
}
