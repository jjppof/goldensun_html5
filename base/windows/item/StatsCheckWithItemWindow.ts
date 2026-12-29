import {TextObj, Window} from "../../Window";
import {Item} from "../../Item";
import {effect_types} from "../../Effect";
import {GoldenSun} from "../../GoldenSun";
import {ItemSlot, item_equip_slot, MainChar} from "../../MainChar";
import {effect_type_stat} from "../../Player";

const BASE_WIN_WIDTH = 100;
const BASE_WIN_HEIGHT = 92;
const BASE_WIN_X = 0;
const BASE_WIN_Y = 40;
const ARROW_X = 53;
const ARROW_Y_SHIFT = 2;
const PREVIEW_TEXT_X = 94;

type Arrows = {
    attack: Phaser.Sprite | TextObj;
    defense: Phaser.Sprite | TextObj;
    agility: Phaser.Sprite | TextObj;
};

export class StatsCheckWithItemWindow {
    public game: Phaser.Game;
    public data: GoldenSun;
    public char: MainChar;
    public window_open: boolean;
    public x: number;
    public y: number;
    public base_window: Window;
    public avatar_group: Phaser.Group;
    public x_avatar: number;
    public y_avatar: number;
    public avatar: Phaser.Sprite;
    public up_arrows: Arrows;
    public down_arrows: Arrows;
    public preview_stats_texts: Arrows;
    public name_text: TextObj;
    public lv_text: TextObj;
    public attack_text: TextObj;
    public defense_text: TextObj;
    public agility_text: TextObj;
    public item: Item;
    public item_obj: ItemSlot;

    constructor(game: Phaser.Game, data: GoldenSun) {
        this.game = game;
        this.data = data;
        this.char = null;
        this.window_open = false;
        this.x = BASE_WIN_X;
        this.y = BASE_WIN_Y;
        this.base_window = new Window(this.game, this.x, this.y, BASE_WIN_WIDTH, BASE_WIN_HEIGHT);
        this.base_window.set_canvas_update();
        this.avatar_group = game.add.group();
        this.base_window.add_sprite_to_window_group(this.avatar_group);
        this.x_avatar = 8;
        this.y_avatar = 8;
        this.avatar_group.x = this.x_avatar;
        this.avatar_group.y = this.y_avatar;
        this.avatar = null;

        this.up_arrows = {
            [effect_types.ATTACK]: this.base_window.create_at_group(ARROW_X, 48 - ARROW_Y_SHIFT, "menu", {
                frame: "up_arrow",
            }),
            [effect_types.DEFENSE]: this.base_window.create_at_group(ARROW_X, 64 - ARROW_Y_SHIFT, "menu", {
                frame: "up_arrow",
            }),
            [effect_types.AGILITY]: this.base_window.create_at_group(ARROW_X, 80 - ARROW_Y_SHIFT, "menu", {
                frame: "up_arrow",
            }),
        } as Arrows;
        this.down_arrows = {
            [effect_types.ATTACK]: this.base_window.create_at_group(ARROW_X, 48 - ARROW_Y_SHIFT, "menu", {
                frame: "down_arrow",
            }),
            [effect_types.DEFENSE]: this.base_window.create_at_group(ARROW_X, 64 - ARROW_Y_SHIFT, "menu", {
                frame: "down_arrow",
            }),
            [effect_types.AGILITY]: this.base_window.create_at_group(ARROW_X, 80 - ARROW_Y_SHIFT, "menu", {
                frame: "down_arrow",
            }),
        } as Arrows;
        this.preview_stats_texts = {
            [effect_types.ATTACK]: this.base_window.set_text_in_position("0", PREVIEW_TEXT_X, 48, {right_align: true}),
            [effect_types.DEFENSE]: this.base_window.set_text_in_position("0", PREVIEW_TEXT_X, 64, {right_align: true}),
            [effect_types.AGILITY]: this.base_window.set_text_in_position("0", PREVIEW_TEXT_X, 80, {right_align: true}),
        } as Arrows;
        this.hide_arrows();

        this.base_window.set_text_in_position("Lv", 48, 24);
        this.base_window.set_text_in_position("Attack", 8, 40);
        this.base_window.set_text_in_position("Defense", 8, 56);
        this.base_window.set_text_in_position("Agility", 8, 72);

        this.name_text = this.base_window.set_text_in_position("0", 40, 8);
        this.lv_text = this.base_window.set_text_in_position("0", 80, 24);
        this.attack_text = this.base_window.set_text_in_position("0", 40, 48, {right_align: true});
        this.defense_text = this.base_window.set_text_in_position("0", 40, 64, {right_align: true});
        this.agility_text = this.base_window.set_text_in_position("0", 40, 80, {right_align: true});
    }

    hide() {
        this.base_window.group.visible = false;
    }

    show() {
        if (!this.window_open) return;
        this.base_window.group.visible = true;
    }

    update_info(set_compare_arrows = true) {
        this.base_window.update_text(this.char.name, this.name_text);
        this.base_window.update_text(this.char.level.toString(), this.lv_text);
        this.base_window.update_text(this.char.atk.toString(), this.attack_text);
        this.base_window.update_text(this.char.def.toString(), this.defense_text);
        this.base_window.update_text(this.char.agi.toString(), this.agility_text);
        if (this.avatar) {
            this.avatar.destroy();
        }
        this.avatar = this.avatar_group.create(0, 0, "avatars", this.char.key_name);
        if (set_compare_arrows) {
            this.compare_items();
        }
    }

    update_preview_text(value: number, effect_type: effect_types) {
        this.preview_stats_texts[effect_type].text.visible = true;
        this.preview_stats_texts[effect_type].shadow.visible = true;
        this.base_window.update_text(value.toString(), this.preview_stats_texts[effect_type]);
    }

    hide_arrows() {
        for (let key in this.up_arrows) {
            this.up_arrows[key].visible = false;
            this.down_arrows[key].visible = false;
            this.preview_stats_texts[key].text.visible = false;
            this.preview_stats_texts[key].shadow.visible = false;
        }
    }

    compare_items(compare_removing = false) {
        this.hide_arrows();
        if (this.item_obj.equipped && !compare_removing) return;
        if (!this.item.equipable_chars.includes(this.char.key_name)) return;
        if (!(this.item.type in item_equip_slot)) return;

        const slot = item_equip_slot[this.item.type];
        const worn_item = this.data.info.items_list[this.char.equip_slots[slot]?.key_name];
        const preview_stats = this.char.preview_stats_with_item_equipped(slot, compare_removing ? null : this.item);

        [effect_types.ATTACK, effect_types.DEFENSE, effect_types.AGILITY].forEach(effect_type => {
            //only shows the stats that one of the two items changes
            const is_affected = [this.item, worn_item].some(item =>
                item?.effects.some(effect => effect.type === effect_type)
            );
            if (!is_affected) return;

            const preview_value = preview_stats[effect_type_stat[effect_type]];
            const current_value = this.char[effect_type_stat[effect_type]];
            this.up_arrows[effect_type].visible = preview_value > current_value;
            this.down_arrows[effect_type].visible = preview_value < current_value;
            this.update_preview_text(preview_value, effect_type);
        });
    }

    open(char: MainChar, item: Item, item_obj: ItemSlot, callback?: () => void) {
        this.char = char;
        this.item = item;
        this.item_obj = item_obj;
        this.update_info();
        this.base_window.show(() => {
            this.window_open = true;
            if (callback !== undefined) {
                callback();
            }
        }, false);
    }

    close(callback?: () => void) {
        this.base_window.close(() => {
            this.window_open = false;
            if (callback !== undefined) {
                callback();
            }
        }, false);
    }
}
