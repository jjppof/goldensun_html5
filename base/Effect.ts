/*
Attack/Defence work in multiples of 12.5%, x4 either as a buff or debuff.
Resistance in multiples of 20, x4 up or down.
Agility is either x2 (200%), or else x0.5 (50%). Internally, Agility is set up to work in 12.5% multiples as well but it has a higher cap (x8 buff) that gets applied only as a +100% buff, and a debuff (x4 debuff) that gets applied only as a -50% debuff.
An Agility buff/debuff getting used when the other is already in effect will replace it; a +100% buff after a -50% debuff just becomes 200%, not 150%.

Oh, and in all cases a buff/debuff getting applied will renew the timer.
So using, for example, Impact (x2/+25%) on an ally with a x4/-50% Atack debuff.
If that debuff is set to end in three rounds and you use Impact, it will renew its max duration to seven rounds while still keeping half of the debuff in effect (-25%).
This is because each counterpart of a buff/debuff pair works off the same value.

And just to clarify on something the others already said, you can mix and match different tiers of a buff/debuff (minus Agility) and still hit the cap without wasting actions. 
Two Impacts is the same as one Impact and two High Impacts.
Since Impact is a x2 buff and High Impact is a x1 buff (and 2+1+1 = 4).

By Sala
*/

import {Ability, ability_ranges, diminishing_ratios} from "./Ability";
import {Item} from "./Item";
import {
    effect_type_elemental_stat,
    effect_type_extra_stat,
    effect_type_stat,
    elemental_stats,
    main_stats,
    permanent_status,
    Player,
    recovery_stats,
    temporary_status,
} from "./Player";
import {variation, elements, ordered_elements} from "./utils";
import * as _ from "lodash";
import {BattleFormulas, DEATH_CURSE_TURNS_COUNT, LUCK_IMMUNITY} from "./battle/BattleFormulas";
import {MainChar} from "./MainChar";
import {Enemy} from "./Enemy";
import * as mathjs from "mathjs";

export enum effect_types {
    MAX_HP = "max_hp",
    MAX_PP = "max_pp",
    ATTACK = "attack",
    DEFENSE = "defense",
    AGILITY = "agility",
    LUCK = "luck",
    POWER = "power",
    RESIST = "resist",
    CURRENT_HP = "current_hp",
    CURRENT_PP = "current_pp",
    HP_RECOVERY = "hp_recovery",
    PP_RECOVERY = "pp_recovery",
    CRITICALS = "criticals",
    COUNTER_STRIKE = "counter_strike",
    TEMPORARY_STATUS = "temporary_status",
    PERMANENT_STATUS = "permanent_status",
    TURNS = "turns",
    ENCOUNTERS = "encounters",
    FLEE = "flee",
    END_THE_ROUND = "end_the_round",
    ABILITY_POWER = "ability_power",
    SET_DJINN = "set_djinn",
    DAMAGE_MODIFIER = "damage_modifier",
    DAMAGE_INPUT = "damage_input",
    EXTRA_MAX_HP = "extra_max_hp",
    EXTRA_MAX_PP = "extra_max_pp",
    EXTRA_ATTACK = "extra_attack",
    EXTRA_DEFENSE = "extra_defense",
    EXTRA_AGILITY = "extra_agility",
    EXTRA_LUCK = "extra_luck",
    PARALYZE = "paralyze",
}

export const effect_names: {[effect_type in effect_types]?: string} = {
    [effect_types.MAX_HP]: "max HP",
    [effect_types.MAX_PP]: "max PP",
    [effect_types.ATTACK]: "Attack",
    [effect_types.DEFENSE]: "Defense",
    [effect_types.AGILITY]: "Agility",
    [effect_types.LUCK]: "Luck",
    [effect_types.POWER]: "Power",
    [effect_types.RESIST]: "Resist",
    [effect_types.HP_RECOVERY]: "HP recovery",
    [effect_types.PP_RECOVERY]: "PP recovery",
};

const buffer_limits: {
    [effect_type in effect_types]?: {
        min: number;
        max: number;
    };
} = {
    [effect_types.MAX_HP]: {min: 0.5, max: 1.5},
    [effect_types.MAX_PP]: {min: 0.5, max: 1.5},
    [effect_types.ATTACK]: {min: 0.5, max: 1.5},
    [effect_types.DEFENSE]: {min: 0.5, max: 1.5},
    [effect_types.AGILITY]: {min: 0.5, max: 2.0},
    [effect_types.LUCK]: {min: 0.5, max: 1.5},
};

const elemental_buffer_limits: {
    [effect_type in effect_types]?: {
        min: number;
        max: number;
    };
} = {
    [effect_types.POWER]: {min: -100, max: 100}, //100 is what the biggest summons give
    [effect_types.RESIST]: {min: -80, max: 80},
};

export enum effect_operators {
    PLUS = "plus",
    MINUS = "minus",
    TIMES = "times",
    DIVIDE = "divide",
}

export const effect_operators_symbols: {[effect_operator in effect_operators]: string} = {
    [effect_operators.PLUS]: "+",
    [effect_operators.MINUS]: "-",
    [effect_operators.TIMES]: "*",
    [effect_operators.DIVIDE]: "/",
};

export enum effect_usages {
    NOT_APPLY = "not_apply",
    ON_USE = "on_use",
    /** Before anyone acts in the round, whatever the turn of the caster is. */
    BATTLE_ROUND_START = "battle_round_start",
    BATTLE_ROUND_END = "battle_round_end",
}

export enum effect_owner_types {
    ABILITY = "ability",
    ITEM = "item",
}

/** An effect of an ability or of an item, as set in abilities_db.json and items_db.json. */
export type EffectData = {
    type: effect_types;
    /** If it's a list, a random number between its two values is picked when the ability is used. */
    quantity?: number | [number, number];
    operator?: effect_operators;
    expression?: string;
    quantity_is_absolute?: boolean;
    rate?: number;
    /**
     * From 0 to 1. In battle, if the target is an opponent, the elemental levels, its luck, its vulnerabilities and its
     * distance to the center of the range change it. Without a chance, the effect always takes hold.
     */
    chance?: number;
    element?: elements;
    add_status?: boolean;
    /** Takes away the boosts of the stat, but not the drops. */
    remove_buff?: boolean;
    status_key_name?: permanent_status | temporary_status;
    /** The rounds that it lasts, counting the current one. Without it, it lasts until the end of the battle. */
    turns_quantity?: number;
    variation_on_final_result?: boolean;
    usage?: effect_usages;
    on_caster?: boolean;
    relative_to_property?: string;
    sub_effect?: SubEffectData;
    custom_msg?: string;
    show_msg?: boolean;
};

/** An effect of an item. It's reapplied on every stats update and previewed in menus, so its quantity can't be random. */
export type ItemEffectData = Omit<EffectData, "quantity"> & {quantity?: number};

/**
 * Tells what an effect of "damage_input" type does with the damage. In its expression, x is the current value of the stat,
 * r is a random number between 0 and 1, and amount is the value that the main effect got from the damage.
 */
export type SubEffectData = Pick<
    EffectData,
    | "type"
    | "operator"
    | "expression"
    | "quantity_is_absolute"
    | "rate"
    | "chance"
    | "element"
    | "variation_on_final_result"
    | "usage"
    | "on_caster"
>;

export class Effect {
    public type: effect_types;
    public quantity: EffectData["quantity"];
    public operator: effect_operators;
    public expression: string;
    public effect_owner_instance: Ability | Item;
    public effect_owner_type: effect_owner_types;
    public quantity_is_absolute: boolean;
    public rate: number;
    public chance: number;
    public element: elements;
    public add_status: boolean;
    public status_key_name: permanent_status | temporary_status;
    /** The total number of turns this effect lasts. If it's -1, it doesn't end by itself. */
    public turns_quantity: number;
    /** The current turn number of this effect. */
    public turn_count: number;
    public variation_on_final_result: boolean;
    /** The points that variation_on_final_result adds. As random_number, it doesn't change if this effect is reapplied. */
    private random_points: number;
    /** The value of r in the expression. */
    private random_number: number;
    public usage: effect_usages;
    public on_caster: boolean;
    public relative_to_property: string;
    public custom_msg: string;
    public show_msg: boolean;
    public char: Player;
    public sub_effect: SubEffectData;
    /** What it did to the stat that it boosts or drops. */
    public change: {
        before: number;
        after: number;
    };

    constructor(
        type: effect_types,
        quantity: EffectData["quantity"],
        operator: effect_operators,
        expression: string, //Used instead of operator. x is the value involved, r is random number between 0 and 1
        effect_owner_instance: Effect["effect_owner_instance"],
        quantity_is_absolute: boolean, //default: false
        rate: number, //default: 1.0
        chance: number, //default: 1.0
        element: elements, //default: no_element
        add_status: boolean, //If false, remove status
        status_key_name: Effect["status_key_name"],
        turns_quantity: number,
        variation_on_final_result: boolean,
        usage: effect_usages,
        on_caster: boolean, //default false. If true, the caster will take the effect.
        relative_to_property: string, //make the calculation based on a player property
        sub_effect: SubEffectData,
        custom_msg: string,
        show_msg: boolean,
        char: Player
    ) {
        this.type = type;
        this.quantity = quantity;
        this.operator = operator;
        this.expression = expression;
        this.effect_owner_instance = effect_owner_instance;
        this.effect_owner_type = null;
        if (this.effect_owner_instance) {
            this.effect_owner_type =
                this.effect_owner_instance instanceof Ability ? effect_owner_types.ABILITY : effect_owner_types.ITEM;
        }
        this.quantity_is_absolute = quantity_is_absolute ?? false;
        this.rate = rate ?? 1.0;
        this.chance = chance ?? 1.0;
        this.element = element ?? elements.NO_ELEMENT;
        this.add_status = add_status ?? false;
        this.status_key_name = status_key_name;
        this.turns_quantity = turns_quantity ?? -1;
        this.turn_count = this.turns_quantity;
        this.variation_on_final_result = variation_on_final_result ?? false;
        this.random_points = this.variation_on_final_result ? variation() : 0;
        this.random_number = Math.random();
        this.usage = usage ?? effect_usages.NOT_APPLY;
        this.on_caster = on_caster ?? false;
        this.relative_to_property = relative_to_property;
        this.custom_msg = custom_msg;
        this.show_msg = show_msg ?? true;
        this.char = char;
        this.sub_effect = sub_effect;
        if (this.sub_effect !== undefined) {
            this.init_sub_effect();
        }
        this.change = {
            before: 0,
            after: 0,
        };
    }

    static apply_operator(a: number, b: number, operator: effect_operators) {
        switch (operator) {
            case effect_operators.PLUS:
                return a + b;
            case effect_operators.MINUS:
                return a - b;
            case effect_operators.TIMES:
                return a * b;
            case effect_operators.DIVIDE:
                return a / b;
        }
    }

    private init_sub_effect() {
        this.sub_effect.quantity_is_absolute = this.sub_effect.quantity_is_absolute ?? false;
        this.sub_effect.rate = this.sub_effect.rate ?? 1.0;
        this.sub_effect.chance = this.sub_effect.chance ?? 1.0;
        this.sub_effect.element = this.sub_effect.element ?? elements.NO_ELEMENT;
        this.sub_effect.variation_on_final_result = this.sub_effect.variation_on_final_result ?? false;
        this.sub_effect.usage = this.sub_effect.usage ?? effect_usages.NOT_APPLY;
        this.sub_effect.on_caster = this.sub_effect.on_caster ?? false;
    }

    private apply_general_value(
        property: string,
        direct_value?: number,
        sub_property?: elements | main_stats,
        relative_to_property?: string,
        store_diff: boolean = false,
        append_value: boolean = false
    ) {
        let char: any = this.char;
        if (sub_property !== undefined) {
            char = _.get(this.char, property);
            property = sub_property as any;
        }
        let before_value: number = property !== undefined ? (char[property] as number) : direct_value;
        if (Math.random() >= this.chance) {
            return {
                before: before_value,
                after: before_value,
            };
        }
        let after_value: number;
        const quantity = Array.isArray(this.quantity) ? _.random(this.quantity[0], this.quantity[1]) : this.quantity;
        if (this.quantity_is_absolute) {
            if (property !== undefined) {
                char[property] =
                    (append_value ? char[property] : 0) + (store_diff ? quantity - before_value : quantity);
            }
            after_value = quantity;
        } else {
            const value = quantity * this.rate;
            let value_to_use: number;
            relative_to_property = relative_to_property ?? this.relative_to_property;
            if (relative_to_property !== undefined) {
                value_to_use = _.get(this.char, relative_to_property);
            } else if (property !== undefined) {
                value_to_use = char[property];
            } else {
                value_to_use = direct_value;
            }
            if (store_diff) {
                before_value = value_to_use;
            }
            let result: number;
            if (this.expression) {
                const scope = {
                    x: value_to_use,
                    r: this.random_number,
                };
                result = mathjs.evaluate(this.expression, scope) | 0;
            } else {
                result = Effect.apply_operator(value_to_use, value, this.operator) | 0;
            }
            //the random points always make the effect bigger, like the ones of the damage and the healing
            const change = append_value && !store_diff ? result : result - before_value;
            if (change >= 0) {
                result += this.random_points;
            } else if (result < 0) {
                result -= this.random_points;
            } else {
                //they don't turn what is left into a negative value
                result = Math.max(result - this.random_points, 0);
            }
            if (property !== undefined) {
                char[property] = (append_value ? char[property] : 0) + (store_diff ? result - value_to_use : result);
            }
            after_value = result;
        }
        return {
            before: before_value,
            after: after_value,
        };
    }

    private apply_subeffect(property: string, value: number) {
        if (this.sub_effect.quantity_is_absolute) {
            this.char[property] = value;
        } else {
            value *= this.sub_effect.rate;
            if (this.sub_effect.variation_on_final_result) {
                value += variation();
            }
            if (this.sub_effect.expression) {
                const scope = {
                    x: this.char[property],
                    r: Math.random(),
                    amount: value,
                };
                this.char[property] = mathjs.evaluate(this.sub_effect.expression, scope) | 0;
            } else {
                this.char[property] = Effect.apply_operator(this.char[property], value, this.sub_effect.operator) | 0;
            }
        }
        return this.char[property];
    }

    /** Whether it only adds something to a value, or subtracts something from it. */
    get is_addition() {
        return (
            [effect_operators.PLUS, effect_operators.MINUS].includes(this.operator) &&
            !this.expression &&
            !this.quantity_is_absolute &&
            this.relative_to_property === undefined
        );
    }

    private check_caps(
        current_prop: main_stats,
        max_prop: main_stats,
        min_value: number,
        result_obj: ReturnType<Effect["apply_general_value"]>
    ) {
        if (this.char[current_prop] > this.char[max_prop]) {
            if (result_obj) {
                result_obj.after = this.char[max_prop];
            }
            this.char[current_prop] = this.char[max_prop];
        } else if (this.char[current_prop] < min_value) {
            if (result_obj) {
                result_obj.after = min_value;
            }
            this.char[current_prop] = min_value;
        }
    }

    private main_stat_effect() {
        const main_stat = effect_type_stat[this.type];
        if (this.effect_owner_instance instanceof Item) {
            return this.apply_general_value(main_stat);
        } else {
            const buff_change = this.apply_general_value(
                "buff_stats",
                undefined,
                main_stat,
                `before_buff_stats.${main_stat}`,
                true,
                true
            );
            const min = (this.char.before_buff_stats[main_stat] * buffer_limits[this.type].min) | 0;
            const max = (this.char.before_buff_stats[main_stat] * buffer_limits[this.type].max) | 0;
            const resulting_stat = this.char.before_buff_stats[main_stat] + this.char.buff_stats[main_stat];
            if (resulting_stat < min || resulting_stat > max) {
                const surplus = _.clamp(resulting_stat, min, max) - resulting_stat;
                this.char.buff_stats[main_stat] += surplus;
                buff_change.after += surplus;
            }
            this.change = buff_change;
            return buff_change;
        }
    }

    private elemental_stat_effect(property: elemental_stats, element: elements) {
        if (this.effect_owner_instance instanceof Item) {
            return this.apply_general_value(`elemental_current.${property}`, undefined, element);
        } else {
            const buff_change = this.apply_general_value(
                `elemental_buff.${property}`,
                undefined,
                element,
                `elemental_before_buff.${property}.${element}`,
                true,
                true
            );
            const min =
                (this.char.elemental_before_buff[property][element] + elemental_buffer_limits[this.type].min) | 0;
            const max =
                (this.char.elemental_before_buff[property][element] + elemental_buffer_limits[this.type].max) | 0;
            const resulting_stat =
                this.char.elemental_before_buff[property][element] + this.char.elemental_buff[property][element];
            if (resulting_stat < min || resulting_stat > max) {
                const surplus = _.clamp(resulting_stat, min, max) - resulting_stat;
                this.char.elemental_buff[property][element] += surplus;
                buff_change.after += surplus;
            }
            this.change = buff_change;
            return buff_change;
        }
    }

    /**
     * Changes the current HP or PP. If the effect is relative to another property, its result is added to the current value.
     */
    private current_stat_effect(current_stat: main_stats, max_stat: main_stats) {
        const is_added = this.relative_to_property !== undefined && !this.quantity_is_absolute;
        const result = this.apply_general_value(current_stat, undefined, undefined, undefined, false, is_added);
        result.after = this.char[current_stat];
        const is_loss = result.after < result.before;
        this.check_caps(current_stat, max_stat, 0, result);
        return {...result, is_loss: is_loss};
    }

    apply_effect(direct_value?: number): {
        before?: number;
        after?: number;
        all_elements?: boolean;
        /** Whether it takes HP or PP away, even if there was nothing left to take. */
        is_loss?: boolean;
    } {
        switch (this.type) {
            case effect_types.ATTACK:
            case effect_types.DEFENSE:
            case effect_types.AGILITY:
            case effect_types.LUCK:
            case effect_types.MAX_HP:
            case effect_types.MAX_PP:
                return this.main_stat_effect();

            case effect_types.HP_RECOVERY:
                this.change = this.apply_general_value(recovery_stats.HP_RECOVERY);
                return this.change;
            case effect_types.PP_RECOVERY:
                this.change = this.apply_general_value(recovery_stats.PP_RECOVERY);
                return this.change;

            case effect_types.CURRENT_HP:
                return this.current_stat_effect(main_stats.CURRENT_HP, main_stats.MAX_HP);
            case effect_types.CURRENT_PP:
                return this.current_stat_effect(main_stats.CURRENT_PP, main_stats.MAX_PP);

            case effect_types.POWER:
            case effect_types.RESIST:
                const property = effect_type_elemental_stat[this.type];
                if (this.element !== elements.ALL_ELEMENTS) {
                    return this.elemental_stat_effect(property, this.element);
                }
                const results = ordered_elements.map(element => this.elemental_stat_effect(property, element));
                this.change = {
                    before: _.mean(results.map(r => r.before)) | 0,
                    after: _.mean(results.map(r => r.after)) | 0,
                };
                return {...this.change, all_elements: true};

            case effect_types.TURNS:
                const turns_result = this.apply_general_value("extra_turns");
                this.char.apply_turns_count_value();
                return turns_result;

            case effect_types.PERMANENT_STATUS:
                if (this.add_status) {
                    this.char.add_permanent_status(this.status_key_name as permanent_status);
                } else {
                    this.char.remove_permanent_status(this.status_key_name as permanent_status);
                }
                return null;

            case effect_types.TEMPORARY_STATUS:
                if (this.add_status) {
                    this.char.add_temporary_status(this.status_key_name as temporary_status);
                } else {
                    this.char.remove_temporary_status(this.status_key_name as temporary_status);
                }
                return null;

            case effect_types.DAMAGE_MODIFIER:
                return this.apply_general_value(undefined, direct_value);

            case effect_types.DAMAGE_INPUT:
                if (Math.random() >= this.sub_effect.chance) return null;
                //the result is an amount to use in the sub effect, and not what the damage turns into
                const {after: amount} = this.apply_general_value(
                    undefined,
                    direct_value,
                    undefined,
                    undefined,
                    false,
                    true
                );
                const stat = effect_type_stat[this.sub_effect.type];
                const before = this.char[stat];
                const after = this.apply_subeffect(stat, amount);
                const result = {before: before, after: after, is_loss: after < before};
                switch (this.sub_effect.type) {
                    case effect_types.CURRENT_HP:
                        this.check_caps(main_stats.CURRENT_HP, main_stats.MAX_HP, 0, result);
                        break;
                    case effect_types.CURRENT_PP:
                        this.check_caps(main_stats.CURRENT_PP, main_stats.MAX_PP, 0, result);
                        break;
                }
                return result;

            case effect_types.EXTRA_ATTACK:
            case effect_types.EXTRA_DEFENSE:
            case effect_types.EXTRA_AGILITY:
            case effect_types.EXTRA_LUCK:
            case effect_types.EXTRA_MAX_HP:
            case effect_types.EXTRA_MAX_PP:
                return this.apply_general_value("extra_stats", undefined, effect_type_extra_stat[this.type]);

            case effect_types.PARALYZE:
                if (Math.random() < this.chance) {
                    this.char.paralyzed_by_effect = true;
                }
                return null;

            default:
                return null;
        }
    }

    /**
     * Rolls whether an effect takes hold on a target. On an opponent, the elemental levels, luck, vulnerabilities and the
     * distance to the center of the range change its chance. On the caster's own side, the chance is exact.
     * @returns whether it takes hold. Without a chance, it always does.
     */
    static takes_hold(
        effect_obj: EffectData,
        caster: MainChar | Enemy,
        target: MainChar | Enemy,
        ability: Ability,
        magnitude: number
    ) {
        if (effect_obj.chance === undefined) return true;
        if (caster.fighter_type === target.fighter_type) return Math.random() < effect_obj.chance;
        const vulnerability = target.class.vulnerabilities.find(
            vulnerability => vulnerability.status_key_name === effect_obj.status_key_name
        );
        return BattleFormulas.effect_success(
            caster,
            target,
            effect_obj.chance,
            ability.range === ability_ranges.ALL ? 1 : diminishing_ratios.STATUS[magnitude],
            ability.element,
            vulnerability?.chance
        );
    }

    /**
     * Effects on stats are applied again whenever the stats are updated, so their dice have to be rolled before.
     * @returns the data of the effect with a fixed quantity, that always takes hold.
     */
    static roll_dice(effect_obj: EffectData): EffectData {
        const quantity = effect_obj.quantity;
        return {
            ...effect_obj,
            chance: 1,
            quantity: Array.isArray(quantity) ? _.random(quantity[0], quantity[1]) : quantity,
        };
    }

    /** Whether an effect downs its targets at once, no matter how much HP they have. */
    static downs(effect_obj: EffectData) {
        return (
            effect_obj.type === effect_types.PERMANENT_STATUS &&
            effect_obj.status_key_name === permanent_status.DOWNED &&
            Boolean(effect_obj.add_status)
        );
    }

    /** Whether an effect revives its targets. */
    static revives(effect_obj: EffectData) {
        return (
            effect_obj.type === effect_types.PERMANENT_STATUS &&
            effect_obj.status_key_name === permanent_status.DOWNED &&
            !effect_obj.add_status
        );
    }

    /** Rolls whether a target catches a status. With enough luck, it's immune to the most serious ones. */
    static catches_status(
        effect_obj: EffectData,
        caster: MainChar | Enemy,
        target: MainChar | Enemy,
        ability: Ability,
        magnitude: number
    ) {
        const is_immune =
            target.luk >= LUCK_IMMUNITY &&
            [
                permanent_status.POISON,
                permanent_status.VENOM,
                permanent_status.HAUNT,
                permanent_status.DOWNED,
                temporary_status.DEATH_CURSE,
            ].includes(effect_obj.status_key_name);
        return !is_immune && Effect.takes_hold(effect_obj, caster, target, ability, magnitude);
    }

    /**
     * Tries to give a status to a target. If the target already has an ailment, its turns are renewed.
     * @returns the effect that keeps the status, or null if it had no effect.
     */
    static add_status_to_player(
        effect_obj: EffectData,
        caster: MainChar | Enemy,
        target: MainChar | Enemy,
        ability: Ability,
        magnitude: number
    ): Effect {
        const status = effect_obj.status_key_name;
        if (!Effect.catches_status(effect_obj, caster, target, ability, magnitude)) {
            return null;
        }

        switch (status) {
            case temporary_status.DEATH_CURSE:
            case temporary_status.SLEEP:
            case temporary_status.DELUSION:
            case temporary_status.STUN:
            case temporary_status.SEAL:
                const turns =
                    status === temporary_status.DEATH_CURSE ? DEATH_CURSE_TURNS_COUNT : effect_obj.turns_quantity ?? -1;
                const existing_effect = target.effects.find(
                    effect => effect.add_status && effect.status_key_name === status
                );
                if (existing_effect && status === temporary_status.DEATH_CURSE) {
                    //another curse brings the end one turn closer, but it can't be the last one
                    if ((target.get_effect_turns_count(existing_effect) as number) <= 1) return null;
                    target.set_effect_turns_count(existing_effect);
                    return existing_effect;
                }
                const effect = existing_effect ?? target.add_effect(effect_obj, ability, true).effect;
                effect.turns_quantity = turns;
                target.set_effect_turns_count(effect, turns, false);
                return effect;
            case permanent_status.VENOM:
                if (target.has_permanent_status(permanent_status.VENOM)) return null;
                Effect.remove_status_from_player(
                    {type: effect_types.PERMANENT_STATUS, status_key_name: permanent_status.POISON},
                    target
                );
                return target.add_effect(effect_obj, ability, true).effect;
            case permanent_status.POISON:
                if (target.is_poisoned()) return null;
                return target.add_effect(effect_obj, ability, true).effect;
            case permanent_status.HAUNT:
                if (target.has_permanent_status(permanent_status.HAUNT)) return null;
                return target.add_effect(effect_obj, ability, true).effect;
            default:
                return null;
        }
    }

    /**
     * Cures a status of a target, along with the effects that keep it. A status may have no effect, as when the target was
     * downed by a hit or when it comes from a saved game.
     * @returns whether the target had the status and was cured, and the removed effects.
     */
    static remove_status_from_player(effect_obj: EffectData, target: Player) {
        const status = effect_obj.status_key_name;
        const is_temporary = effect_obj.type === effect_types.TEMPORARY_STATUS;
        const has_status = is_temporary
            ? target.has_temporary_status(status as temporary_status)
            : target.has_permanent_status(status as permanent_status);
        if (!has_status || Math.random() >= (effect_obj.chance ?? 1)) {
            return {cured: false, removed_effects: [] as Effect[]};
        }

        const removed_effects = target.effects.filter(effect => effect.add_status && effect.status_key_name === status);
        removed_effects.forEach(effect => target.remove_effect(effect));
        if (is_temporary) {
            target.remove_temporary_status(status as temporary_status);
        } else {
            target.remove_permanent_status(status as permanent_status);
        }
        if (status === permanent_status.DOWNED) {
            target.init_effect_turns_count();
        }
        return {cured: true, removed_effects: removed_effects};
    }

    /**
     * Removes the boosts that abilities gave to a stat of a target. Boosts and drops of a stat add up, so all of them are
     * removed if the total is a boost, and none if it's a drop.
     * @returns the removed effects.
     */
    static remove_buffs_from_player(effect_obj: EffectData, target: Player) {
        if (Math.random() >= (effect_obj.chance ?? 1)) return [];
        target.update_all(); //previewing stats without buffs, as the status window does, sets the buffs to 0
        const element_to_remove = effect_obj.element ?? elements.ALL_ELEMENTS;
        const removed_effects = target.effects.filter(effect => {
            if (effect.type !== effect_obj.type || !(effect.effect_owner_instance instanceof Ability)) return false;
            if (!(effect.type in effect_type_elemental_stat)) {
                return target.buff_stats[effect_type_stat[effect.type]] > 0;
            }
            if (element_to_remove !== elements.ALL_ELEMENTS && element_to_remove !== effect.element) return false;
            const buffs = target.elemental_buff[effect_type_elemental_stat[effect.type]];
            return effect.element === elements.ALL_ELEMENTS
                ? _.sum(ordered_elements.map(element => buffs[element])) > 0
                : buffs[effect.element] > 0;
        });
        removed_effects.forEach(effect => target.remove_effect(effect));
        target.update_all();
        return removed_effects;
    }

    static parse_effect_custom_msg(msg: string, target_name?: string, caster_name?: string) {
        if (target_name) {
            msg = msg.replace(/\${TARGET}/g, target_name);
        }
        if (caster_name) {
            msg = msg.replace(/\${CASTER}/g, caster_name);
        }
        return msg;
    }
}
