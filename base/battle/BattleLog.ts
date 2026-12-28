import * as numbers from "../magic_numbers";
import {Ability, ability_msg_types} from "../Ability";
import {Effect, EffectData, effect_names, effect_types} from "../Effect";
import {element_names, FONT_NAME} from "../utils";
import {main_stats, on_remove_status_msg, Player} from "../Player";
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

    add_ability(caster: Player, ability: Ability, item_name: string, djinn_name: string, force_use = false) {
        let msg: string = "";
        const msg_type = force_use ? ability_msg_types.USE : ability.msg_type;
        switch (msg_type) {
            case ability_msg_types.ATTACK:
                msg = `${caster.name} attacks!`;
                break;
            case ability_msg_types.CAST:
                msg = `${caster.name} casts ${ability.name}!`;
                break;
            case ability_msg_types.UNLEASH:
                msg = `${caster.name} unleashes ${ability.name}!`;
                break;
            case ability_msg_types.SUMMON:
                msg = `${caster.name} summons ${ability.name}!`;
                break;
            case ability_msg_types.USE:
                msg = `${caster.name} uses ${item_name ? item_name : ability.name}!`;
                break;
            case ability_msg_types.DEFEND:
                msg = `${caster.name} is defending!`;
                break;
            case ability_msg_types.ITEM_UNLEASH:
                msg = `${caster.name}'s ${item_name ? item_name : "item"}`;
                msg = `lets out a howl! ${ability.name}!`;
                break;
            case ability_msg_types.SET_DJINN:
                msg = `${djinn_name} is set to ${caster.name}!`;
        }
        return msg;
    }

    add_recover_effect(effect: Effect | EffectData, char?: Player) {
        let msg: string = "";
        const player = char ?? (effect as Effect).char;
        switch (effect.type) {
            case effect_types.MAX_HP:
            case effect_types.MAX_PP:
            case effect_types.ATTACK:
            case effect_types.DEFENSE:
            case effect_types.AGILITY:
            case effect_types.LUCK:
                msg = `${player.name}'s ${effect_names[effect.type]} returns to normal!`;
                break;
            case effect_types.POWER:
            case effect_types.RESIST:
                msg = `${player.name}'s ${element_names[effect.element]} ${
                    effect_names[effect.type]
                } returns to normal!`;
                break;
            case effect_types.TEMPORARY_STATUS:
            case effect_types.PERMANENT_STATUS:
                msg = on_remove_status_msg[effect.status_key_name](player);
                break;
        }
        return msg;
    }

    add_damage(damage: number, target: Player, pp_damage = false) {
        let msg: string = "";
        const stat_str = pp_damage ? "PP" : "HP";
        const current_property = pp_damage ? main_stats.CURRENT_PP : main_stats.CURRENT_HP;
        const max_property = pp_damage ? main_stats.MAX_PP : main_stats.MAX_HP;
        if (damage > 0) {
            msg = `${target.name} takes ${damage.toString()} damage!`;
        } else if (damage === 0) {
            msg = `${target.name} takes no damage!`;
        } else {
            if (target[current_property] >= target[max_property]) {
                msg = `${target.name}'s ${stat_str} is fully restored`;
            } else {
                msg = `${target.name} recovers ${Math.abs(damage).toString()} ${stat_str}!`;
            }
        }
        return msg;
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
