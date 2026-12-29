import * as numbers from "../magic_numbers";
import {Ability, ability_msg_types} from "../Ability";
import {Effect, effect_names, effect_types} from "../Effect";
import {element_names, elements, FONT_NAME} from "../utils";
import {effect_type_elemental_stat, effect_type_stat, on_remove_status_msg, Player} from "../Player";
import * as _ from "lodash";
import {BG_Y, BG_HEIGHT} from "./BattleStage";

const LOG_X = 3;
const LOG_OUT_Y = 127;
const LOG_1_Y = 139;
const LOG_2_Y = 151;
const ANIM_DURATION = 50;

export class BattleLog {
    private game: Phaser.Game;
    private x: number;
    private y: number;
    private logs: Phaser.BitmapText[];
    private mask: Phaser.Graphics;

    constructor(game: Phaser.Game) {
        this.game = game;
        this.x = this.game.camera.x;
        this.y = this.game.camera.y;
        this.logs = [];
        this.logs.push(this.create(this.y + LOG_1_Y));
        this.logs.push(this.create(this.y + LOG_2_Y));

        this.mask = this.game.add.graphics(this.x, this.y + BG_Y + BG_HEIGHT - 1);
        this.logs[0].mask = this.mask;
        this.logs[1].mask = this.mask;

        this.mask.clear();
        this.mask.beginFill(0xfffffff);
        this.mask.drawRect(0, 0, numbers.GAME_WIDTH, numbers.GAME_HEIGHT - this.y + this.mask.y);
        this.mask.endFill();
    }

    create(y_pos: number) {
        const log_text = this.game.add.bitmapText(this.x + LOG_X, y_pos, FONT_NAME, "", numbers.FONT_SIZE);
        log_text.tint = numbers.DEFAULT_FONT_COLOR;
        log_text.smoothed = false;
        log_text.autoRound = true;
        return log_text;
    }

    /** Shows a text. The other functions only get what the log would say. */
    add(text: string) {
        let resolve_anim: () => void;
        const promise = new Promise<void>(resolve => {
            resolve_anim = resolve;
        });
        if (this.logs[0].text === "") {
            this.logs[0].setText(text);
            this.logs[1].setText("");
            resolve_anim();
        } else if (this.logs[1].text === "") {
            this.logs[1].setText(text);
            resolve_anim();
        } else {
            this.game.add.tween(this.logs[0]).to(
                {
                    y: this.y + LOG_OUT_Y,
                },
                ANIM_DURATION,
                Phaser.Easing.Linear.None,
                true
            );
            this.game.add
                .tween(this.logs[1])
                .to(
                    {
                        y: this.y + LOG_1_Y,
                    },
                    ANIM_DURATION,
                    Phaser.Easing.Linear.None,
                    true
                )
                .onComplete.addOnce(() => {
                    this.logs[0].y = this.y + LOG_2_Y;
                    this.logs[0].setText(text);
                    this.logs.reverse();
                    resolve_anim();
                });
        }
        return promise;
    }

    /**
     * Gets what the log says when an ability is used.
     * @param msg_type the kind of message. By default, the one that the ability sets.
     * @returns the lines of the message.
     */
    get_ability_lines(
        caster: Player,
        ability: Ability,
        item_name: string,
        djinn_name: string,
        msg_type: ability_msg_types = ability.msg_type
    ): string[] {
        switch (msg_type) {
            case ability_msg_types.ATTACK:
                return [`${caster.name} attacks!`];
            case ability_msg_types.CAST:
                return [`${caster.name} casts ${ability.name}!`];
            case ability_msg_types.UNLEASH:
                return [`${caster.name} unleashes ${ability.name}!`];
            case ability_msg_types.SUMMON:
                return [`${caster.name} summons ${ability.name}!`];
            case ability_msg_types.USE:
                return [`${caster.name} uses ${item_name ? item_name : ability.name}!`];
            case ability_msg_types.DEFEND:
                return [`${caster.name} is defending!`];
            case ability_msg_types.ITEM_UNLEASH:
                return [`${caster.name}'s ${item_name ? item_name : "item"}`, `lets out a howl! ${ability.name}!`];
            case ability_msg_types.SET_DJINN:
                return [`${djinn_name} is set to ${caster.name}!`];
            default:
                return [];
        }
    }

    /**
     * Gets what the log says when an effect ends.
     * @returns the message. It's empty for the effects that end silently.
     */
    get_recover_message(effect: Effect) {
        const player = effect.char;
        switch (effect.type) {
            case effect_types.MAX_HP:
            case effect_types.MAX_PP:
            case effect_types.ATTACK:
            case effect_types.DEFENSE:
            case effect_types.AGILITY:
            case effect_types.LUCK:
            case effect_types.HP_RECOVERY:
            case effect_types.PP_RECOVERY:
                return `${player.name}'s ${effect_names[effect.type]} returns to normal!`;
            case effect_types.POWER:
            case effect_types.RESIST:
                if (effect.element === elements.ALL_ELEMENTS) {
                    const stat = effect.type === effect_types.POWER ? "Powers" : "Resistances";
                    return `${player.name}'s ${stat} return to normal!`;
                }
                return `${player.name}'s ${element_names[effect.element]} ${
                    effect_names[effect.type]
                } returns to normal!`;
            case effect_types.TEMPORARY_STATUS:
            case effect_types.PERMANENT_STATUS:
                return on_remove_status_msg[effect.status_key_name]?.(player) ?? "";
            default:
                return "";
        }
    }

    /** Gets what the log says when an effect boosts or drops a stat. */
    get_stat_change_message(effect: Effect) {
        const player = effect.char;
        const is_elemental = [effect_types.POWER, effect_types.RESIST].includes(effect.type);
        let stat_name = effect_names[effect.type];
        if (is_elemental) {
            if (effect.element !== elements.ALL_ELEMENTS) {
                stat_name = `${element_names[effect.element]} ${stat_name}`;
            } else if (effect.type === effect_types.RESIST) {
                stat_name = "Resistance";
            }
        }
        const difference = effect.change.after - effect.change.before;
        //at the limit of the stat nothing changes, but it's still a boost or a drop
        const total = is_elemental
            ? _.sum(Object.values(player.elemental_buff[effect_type_elemental_stat[effect.type]]))
            : player.buff_stats[effect_type_stat[effect.type]] ?? 0;
        const verb = (difference || total) >= 0 ? "rises" : "drops";
        return `${player.name}'s ${stat_name} ${verb} by ${Math.abs(difference)}!`;
    }

    /** Gets what the log says when a player loses HP or PP, or recovers them if the damage is negative. */
    get_damage_message(damage: number, target: Player, pp_damage = false) {
        if (damage < 0) {
            return this.get_recovery_message(-damage, target, pp_damage);
        }
        if (pp_damage) {
            return `${target.name} loses ${damage} PP!`;
        }
        return damage === 0 ? `${target.name} takes no damage!` : `${target.name} takes ${damage} damage!`;
    }

    /** Gets what the log says when a player recovers HP or PP, even if nothing was missing. */
    get_recovery_message(amount: number, target: Player, is_pp = false) {
        const stat_name = is_pp ? "PP" : "HP";
        const is_full = is_pp ? target.current_pp >= target.max_pp : target.current_hp >= target.max_hp;
        return is_full
            ? `${target.name}'s ${stat_name} is fully restored!`
            : `${target.name} recovers ${amount} ${stat_name}!`;
    }

    clear() {
        this.logs[0].setText("");
        this.logs[1].setText("");
    }

    destroy() {
        this.logs[0].destroy();
        this.logs[1].destroy();
        this.mask.destroy();
    }
}
