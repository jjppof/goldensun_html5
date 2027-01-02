import {CharsStatusWindow} from "../windows/CharsStatusWindow";
import {ordered_elements} from "../utils";
import * as numbers from "../magic_numbers";
import {djinn_status} from "../Djinn";
import {BattleDescriptionWindow} from "../windows/battle/BattleDescriptionWindow";
import {BattlePsynergyWindow} from "../windows/battle/BattlePsynergyWindow";
import {BattleDjinnWindow} from "../windows/battle/BattleDjinnWindow";
import {BattleItemWindow} from "../windows/battle/BattleItemWindow";
import {BattleSummonWindow} from "../windows/battle/BattleSummonWindow";
import {Battle} from "../battle/Battle";
import {permanent_status} from "../Player";
import {ItemSlot, MainChar} from "../MainChar";
import {GoldenSun} from "../GoldenSun";
import * as _ from "lodash";
import {Enemy} from "../Enemy";
import {HorizontalMenu} from "../support_menus/HorizontalMenu";
import {Target} from "../battle/BattleStage";
import {BattleStatusWindow} from "../windows/battle/BattleStatusWindow";
import {ability_categories} from "../Ability";

const START_TITLE_WINDOW_WIDTH = 76;
const INNER_TITLE_WINDOW_WIDTH = 60;

const FORWARD = 1;
const BACKWARD = -1;

export type PlayerAbility = {
    key_name: string;
    targets: Target[];
    /** The Djinni that was chosen, either to unleash it or to set it again. */
    djinn_key_name?: string;
    speed?: number;
    caster?: Enemy | MainChar;
    caster_battle_key?: string;
    battle_animation_key?: string;
    item_slot?: ItemSlot;
    cast_animation_type?: string;
    /** Whether its effects of the start of the round were already applied. */
    has_started?: boolean;
};

export type PlayerAbilities = {[char_key_name: string]: PlayerAbility[]};

export class MainBattleMenu {
    public game: Phaser.Game;
    public data: GoldenSun;
    public battle_instance: Battle;

    public start_buttons_keys: string[];
    public start_horizontal_menu: HorizontalMenu;

    public inner_buttons_keys: string[];
    public inner_horizontal_menu: HorizontalMenu;

    public chars_status_window: CharsStatusWindow;
    public description_window: BattleDescriptionWindow;
    public djinn_window: BattleDjinnWindow;
    public psynergy_window: BattlePsynergyWindow;
    public item_window: BattleItemWindow;
    public summon_window: BattleSummonWindow;
    public status_window: BattleStatusWindow;

    public group: Phaser.Group;
    public avatar_sprite: Phaser.Sprite;

    public abilities: PlayerAbilities;
    public current_char_index: number;
    public current_buttons: string[];
    public djinni_already_used: {[element: string]: number};

    constructor(game: Phaser.Game, data: GoldenSun, battle_instance: Battle) {
        this.game = game;
        this.data = data;
        this.battle_instance = battle_instance;

        this.start_buttons_keys = ["fight", "flee", "status"];
        if (this.battle_instance.can_escape === false) {
            this.start_buttons_keys.splice(1, 1);
        }
        this.start_horizontal_menu = new HorizontalMenu(
            this.game,
            this.data,
            this.start_buttons_keys,
            this.start_buttons_keys.map(b => _.capitalize(b)),
            {on_press: this.start_button_press.bind(this)},
            START_TITLE_WINDOW_WIDTH,
            true
        );

        //summons are always shown, even without djinn on standby, since seeing them helps to plan ahead, as in Dark Dawn
        this.inner_buttons_keys = ["attack", "psynergy", "djinni", "summon", "item", "defend"];
        if (!MainChar.party_has_djinn(this.data.info.party_data, Battle.MAX_CHARS_IN_BATTLE)) {
            this.inner_buttons_keys = this.inner_buttons_keys.filter(key => key !== "djinni");
        }
        this.inner_horizontal_menu = new HorizontalMenu(
            this.game,
            this.data,
            this.inner_buttons_keys,
            this.inner_buttons_keys.map(b => _.capitalize(b)),
            {on_press: this.inner_button_press.bind(this), on_cancel: this.inner_menu_cancel.bind(this)},
            INNER_TITLE_WINDOW_WIDTH,
            true
        );

        this.chars_status_window = new CharsStatusWindow(this.game, this.data, true, true);
        this.description_window = new BattleDescriptionWindow(this.game);
        this.djinn_window = new BattleDjinnWindow(this.game, this.data);
        this.psynergy_window = new BattlePsynergyWindow(this.game, this.data);
        this.item_window = new BattleItemWindow(this.game, this.data);
        this.summon_window = new BattleSummonWindow(this.game, this.data);
        this.status_window = new BattleStatusWindow(this.game, this.data);

        this.group = this.game.add.group();
        this.avatar_sprite = this.group.create(0, numbers.GAME_HEIGHT - numbers.AVATAR_SIZE);
        this.avatar_sprite.visible = false;
    }

    start_button_press() {
        switch (this.start_buttons_keys[this.start_horizontal_menu.selected_button_index]) {
            case "fight":
                this.start_horizontal_menu.close(() => {
                    this.current_buttons = this.inner_buttons_keys;
                    this.abilities = {};
                    this.data.info.party_data.members.slice(0, Battle.MAX_CHARS_IN_BATTLE).forEach((char: MainChar) => {
                        this.abilities[char.key_name] = [];
                    });
                    this.djinni_already_used = ordered_elements.reduce((a, b) => ((a[b] = 0), a), {});
                    let this_char = this.data.info.party_data.members[this.current_char_index];
                    let open_inner_menu = true;
                    while (this_char.is_paralyzed(true)) {
                        this.abilities[this.data.info.party_data.members[this.current_char_index].key_name].push({
                            key_name: "",
                            targets: [],
                        });
                        ++this.current_char_index;
                        this_char = this.data.info.party_data.members[this.current_char_index];
                        if (
                            this.current_char_index >= Battle.MAX_CHARS_IN_BATTLE ||
                            this.current_char_index >= this.data.info.party_data.members.length
                        ) {
                            open_inner_menu = false;
                            this.current_char_index = 0;
                            this.battle_instance.on_abilities_choose(this.abilities);
                            break;
                        }
                    }
                    if (open_inner_menu) {
                        this.inner_horizontal_menu.open();
                        this.set_avatar();
                    }
                });
                break;
            case "flee":
                this.battle_instance.flee(true);
                break;
            case "status":
                this.start_horizontal_menu.close(() => {
                    this.status_window.open(this.data.info.party_data.members[0], () => {
                        this.start_horizontal_menu.open();
                    });
                });
                break;
        }
    }

    /** Tells that the current char has nothing to choose from. Any button goes back to the menu. */
    private show_nothing_to_choose(message: string) {
        this.inner_horizontal_menu.deactivate();
        this.description_window.open();
        this.description_window.set_description(message);
        this.data.control_manager.add_simple_controls(
            () => {
                this.description_window.close();
                this.inner_horizontal_menu.activate();
            },
            {sfx: "menu/negative"}
        );
    }

    inner_button_press() {
        const char = this.data.info.party_data.members[this.current_char_index];
        switch (this.current_buttons[this.inner_horizontal_menu.selected_button_index]) {
            case "attack":
                this.inner_horizontal_menu.deactivate(true);
                this.battle_instance.choose_targets(
                    "attack",
                    "attack",
                    (targets: Target[]) => {
                        if (targets) {
                            this.abilities[this.data.info.party_data.members[this.current_char_index].key_name].push({
                                key_name: "attack",
                                targets: targets,
                            });
                            this.inner_horizontal_menu.activate();
                            this.change_char(FORWARD);
                        } else {
                            this.inner_horizontal_menu.activate();
                        }
                    },
                    this.data.info.party_data.members[this.current_char_index]
                );
                break;
            case "psynergy":
                if (this.psynergy_window.get_battle_abilities(char.abilities).length) {
                    this.on_ability_choose(this.psynergy_window, false, "psynergy");
                } else {
                    this.show_nothing_to_choose("You have no Psynergy.");
                }
                break;
            case "djinni":
                if (char.djinni.length) {
                    //who acts more than once in a round can't choose the same Djinni again
                    const chosen_djinn = this.abilities[char.key_name].map(action => action.djinn_key_name);
                    this.on_ability_choose(this.djinn_window, true, "djinni", this.psynergy_window, chosen_djinn);
                } else {
                    this.show_nothing_to_choose("You have no Djinn.");
                }
                break;
            case "summon":
                this.on_ability_choose(this.summon_window, true, "summon", this.djinni_already_used);
                break;
            case "item":
                if (char.items.length) {
                    this.on_ability_choose(this.item_window, false, "item");
                } else {
                    this.show_nothing_to_choose("You have no items.");
                }
                break;
            case "defend":
                this.inner_horizontal_menu.deactivate(true);
                this.battle_instance.choose_targets(
                    "defend",
                    "defend",
                    (targets: Target[]) => {
                        if (targets) {
                            this.abilities[this.data.info.party_data.members[this.current_char_index].key_name].push({
                                key_name: "defend",
                                targets: targets,
                            });
                            this.inner_horizontal_menu.activate();
                            this.change_char(FORWARD);
                        } else {
                            this.inner_horizontal_menu.activate();
                        }
                    },
                    this.data.info.party_data.members[this.current_char_index]
                );
                break;
        }
    }

    on_ability_choose(
        window: BattlePsynergyWindow | BattleDjinnWindow | BattleItemWindow | BattleSummonWindow,
        description_on_top: boolean,
        action_type: string,
        ...args: any[]
    ) {
        this.inner_horizontal_menu.deactivate(true);
        this.description_window.open(description_on_top);

        window.open(
            this.data.info.party_data.members[this.current_char_index],
            (ability: string, item_slot: ItemSlot) => {
                if (ability) {
                    let summon_used_djinn: {[element: string]: number} = null;
                    let djinn_key_name: string;

                    if (action_type === "djinni") {
                        djinn_key_name = ability;
                        if (this.data.info.djinni_list[ability].status === djinn_status.STANDBY) {
                            ability = "set_djinn";
                        }
                    } else if (action_type === "summon") {
                        const requirements = this.data.info.summons_list[ability].requirements;
                        summon_used_djinn = _.mapValues(this.djinni_already_used, (value, elem) => {
                            return value + requirements[elem];
                        });

                        this.djinni_already_used = summon_used_djinn;
                    }

                    this.description_window.hide();
                    this.battle_instance.choose_targets(
                        ability,
                        action_type,
                        (targets: Target[]) => {
                            if (targets) {
                                this.abilities[
                                    this.data.info.party_data.members[this.current_char_index].key_name
                                ].push({
                                    key_name: ability,
                                    targets: targets,
                                    djinn_key_name: djinn_key_name,
                                    item_slot: item_slot,
                                });

                                window.close();
                                this.description_window.close();
                                this.inner_horizontal_menu.activate();
                                this.change_char(FORWARD);
                            } else {
                                if (summon_used_djinn) {
                                    this.djinni_already_used = _.mapValues(this.djinni_already_used, (value, elem) => {
                                        return value - summon_used_djinn[elem];
                                    });
                                }

                                this.description_window.show();
                                window.show();
                            }
                        },
                        this.data.info.party_data.members[this.current_char_index],
                        item_slot
                    );
                } else {
                    if (window.window_open) {
                        window.close();
                    }

                    this.description_window.close();
                    this.inner_horizontal_menu.activate();
                }
            },
            this.description_window.set_description.bind(this.description_window),
            ...args
        );
    }

    change_char(step: number, pop_ability: boolean = false) {
        const before_char = this.data.info.party_data.members[this.current_char_index];
        const abilities_count = this.abilities[before_char.key_name].length;
        if (before_char.turns === abilities_count || !abilities_count) {
            this.current_char_index += step;
        }
        if (
            this.current_char_index >= Battle.MAX_CHARS_IN_BATTLE ||
            this.current_char_index >= this.data.info.party_data.members.length
        ) {
            this.current_char_index = 0;
            this.battle_instance.on_abilities_choose(this.abilities);
        } else if (this.current_char_index >= 0) {
            const next_char = this.data.info.party_data.members[this.current_char_index];
            if (pop_ability) {
                const ability_info = this.abilities[next_char.key_name].pop();
                if (
                    ability_info.key_name &&
                    ability_info.key_name in this.data.info.abilities_list &&
                    this.data.info.abilities_list[ability_info.key_name].ability_category === ability_categories.SUMMON
                ) {
                    const requirements = this.data.info.summons_list[ability_info.key_name].requirements;
                    this.djinni_already_used = _.mapValues(this.djinni_already_used, (value, elem) => {
                        return value - requirements[elem];
                    });
                }
            }
            if (next_char.is_paralyzed(true)) {
                this.abilities[this.data.info.party_data.members[this.current_char_index].key_name].push({
                    key_name: "",
                    targets: [],
                });
                this.change_char(step, pop_ability);
            } else {
                this.set_avatar();
                this.inner_horizontal_menu.close(undefined, false);
                this.inner_horizontal_menu.open();
            }
        } else {
            this.current_char_index = 0;
            this.inner_menu_cancel();
        }
    }

    set_avatar() {
        this.avatar_sprite.visible = true;
        this.avatar_sprite.loadTexture("avatars", this.data.info.party_data.members[this.current_char_index].key_name);
    }

    hide_avatar() {
        this.avatar_sprite.visible = false;
    }

    inner_menu_cancel() {
        const char_key_name = this.data.info.party_data.members[this.current_char_index].key_name;
        if (
            this.current_char_index > 0 ||
            (this.abilities[char_key_name].length === 1 && this.abilities[char_key_name][0].key_name)
        ) {
            this.change_char(BACKWARD, true);
        } else {
            this.inner_horizontal_menu.close();
            this.hide_avatar();
            this.start_horizontal_menu.open();
        }
    }

    update_position() {
        this.group.x = this.game.camera.x;
        this.group.y = this.game.camera.y;
    }

    is_active() {
        return this.start_horizontal_menu.menu_active || this.inner_horizontal_menu.menu_active;
    }

    open_menu() {
        this.current_char_index = 0;
        this.start_horizontal_menu.open();
        this.update_position();

        this.chars_status_window.update_chars_info();
        this.chars_status_window.show();
    }

    close_menu() {
        if (!this.is_active()) return;
        this.hide_avatar();

        this.start_horizontal_menu.close();
        this.inner_horizontal_menu.close();
    }

    destroy_menu() {
        this.chars_status_window.destroy();
        this.inner_horizontal_menu.destroy();
        this.start_horizontal_menu.destroy();
        this.description_window.destroy();
        this.djinn_window.destroy();
        this.psynergy_window.destroy();
        this.item_window.destroy();
        this.summon_window.destroy();
        this.group.destroy(true);
    }
}
