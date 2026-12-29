import {
    permanent_status,
    temporary_status,
    on_catch_status_msg,
    on_remove_status_msg,
    fighter_types,
    Player,
    main_stats,
    ailment_recovery_base_chances,
    debuff_recovery_base_chances,
    elemental_stats,
} from "../Player";
import {BattleStage} from "./BattleStage";
import {BattleLog} from "./BattleLog";
import {MainBattleMenu, PlayerAbilities, PlayerAbility} from "../main_menus/MainBattleMenu";
import {Enemy} from "../Enemy";
import {ability_types, Ability, ability_categories, ability_msg_types} from "../Ability";
import {ChoosingTargetWindow} from "../windows/battle/ChoosingTargetWindow";
import {EnemyAI} from "./EnemyAI";
import {
    BattleFormulas,
    EVASION_CHANCE,
    DELUSION_MISS_CHANCE,
    ENEMY_FLEE_CHANCE,
    WAKE_UP_CHANCE,
} from "./BattleFormulas";
import {effect_types, Effect, EffectData, effect_usages, effect_operators} from "../Effect";
import {ordered_elements, element_names, promised_wait} from "../utils";
import {djinn_status, Djinn} from "../Djinn";
import {ItemSlot, MainChar} from "../MainChar";
import {BattleAnimationManager} from "./BattleAnimationManager";
import {GoldenSun} from "../GoldenSun";
import * as _ from "lodash";
import {Target} from "../battle/BattleStage";
import {Item, use_types} from "../Item";
import {battle_actions, PlayerSprite} from "./PlayerSprite";
import {BattleBase, PlayerInfo} from "./BattleBase";

/* ACTIONS:
- Attack
- Psynergy
- Djinni Use
- Djinni Recovery
- Item
- Enemy Action
- Defend
- Total Defense (yes, this is defined differently from Defend for some reason)
- Counterattack
- Daedalus
- Retreat
*/

enum battle_phases {
    NONE, // (not in a battle)
    START, // Start (camera pan, shows enemies, move to menu)
    MENU, // (includes submenus, this phase doesn't end until the player has entered their final command)
    ROUND_START, // Start (turn order is determined, enemies may commit to certain actions)
    COMBAT, // (all actions are queued and take place here, you could further break up combat actions into subactions, which should be governed by a separate sub-state variable)
    ROUND_END, // End (djinn recovery, status/buff/debuff timers decrement)
    FLEE,
    END, // End (the last enemy has fallen, exp/gold/drops are awarded)
}

/** How a battle ended. */
export enum battle_outcomes {
    /** No enemies are left, and at least one of them was defeated. */
    VICTORY = "victory",
    DEFEAT = "defeat",
    PARTY_FLED = "party_fled",
    /** All the enemies got away. */
    ENEMIES_FLED = "enemies_fled",
}

/** Something to show on the stage and in the log after the animation of an ability. */
type StageMessage = {
    msg?: string;
    /** A fighter whose pose may have changed. */
    update_pose?: Enemy | MainChar;
    /** A fighter that ran out of HP. */
    defeated?: Enemy | MainChar;
    /** What the log says about it, instead of the usual text. */
    defeat_msg?: string;
    update_chars_info?: boolean;
};

export class Battle extends BattleBase {
    public battle_menu: MainBattleMenu;

    public target_window: ChoosingTargetWindow;

    public battle_phase: number;
    /** The effects that end by themselves or with the battle. */
    public on_going_effects: Effect[];
    /** The boosts of power that summons gave. */
    public summon_boosts: Effect[];
    public allies_defeated: boolean;
    public enemies_defeated: boolean;
    public can_escape: boolean;
    public party_fled: boolean;
    /** How many times the party tried to run away and couldn't. */
    public failed_escapes: number;

    public allies_abilities: PlayerAbilities;
    public enemies_abilities: PlayerAbilities;
    public turns_actions: PlayerAbility[];
    public round_end_effects: {
        action: PlayerAbility;
        ability: Ability;
        effect: EffectData;
    }[];

    public before_fade_finish_callback: (outcome: battle_outcomes) => Promise<void>;
    public finish_callback: (outcome: battle_outcomes) => void;
    public bgm: string;
    public reset_previous_bgm: boolean;
    public previous_bgm: string;

    constructor(
        game: Phaser.Game,
        data: GoldenSun,
        background_key: string,
        enemy_party_key: string,
        bgm: string,
        reset_previous_bgm: boolean,
        before_fade_finish_callback?: Battle["before_fade_finish_callback"],
        finish_callback?: Battle["finish_callback"]
    ) {
        super(game, data, background_key, enemy_party_key);
        this.before_fade_finish_callback = before_fade_finish_callback;
        this.finish_callback = finish_callback;
        this.bgm = bgm ?? null;
        this.reset_previous_bgm = reset_previous_bgm ?? true;
        this.previous_bgm = null;

        const enemies_party_data = this.data.dbs.enemies_parties_db[enemy_party_key];
        this.can_escape = enemies_party_data.can_escape;

        this.battle_phase = battle_phases.NONE;
        this.on_going_effects = [];
        this.summon_boosts = [];
        this.round_end_effects = [];
        this.allies_defeated = false;
        this.enemies_defeated = false;
        this.party_fled = false;
        this.failed_escapes = 0;
    }

    /** The enemies that were defeated. The ones that got away don't count. */
    get defeated_enemies() {
        return this.enemies_info.map(info => info.instance as Enemy).filter(enemy => enemy.is_downed());
    }

    /** How the battle ended. */
    get outcome() {
        if (this.party_fled) return battle_outcomes.PARTY_FLED;
        if (this.allies_defeated) return battle_outcomes.DEFEAT;
        return this.defeated_enemies.length ? battle_outcomes.VICTORY : battle_outcomes.ENEMIES_FLED;
    }

    start_battle() {
        this.check_phases();
    }

    on_abilities_choose(abilities: PlayerAbilities) {
        this.allies_abilities = abilities;

        this.battle_menu.close_menu();
        this.battle_stage.reset_positions();

        this.battle_stage.choosing_actions = false;
        this.battle_phase = battle_phases.ROUND_START;

        this.check_phases();
    }

    choose_targets(ability_key: string, action: string, callback: Function, caster: Player, item_obj?: ItemSlot) {
        const this_ability = this.data.info.abilities_list[ability_key];

        let quantities: number[];
        if (action === "psynergy") {
            quantities = [this_ability.pp_cost];
        }
        if (action !== "defend") {
            this.target_window.open(action, this_ability.name, this_ability.element, ability_key, quantities, item_obj);
        }

        const status_to_be_healed: (permanent_status | temporary_status)[] = [];
        this_ability.effects.forEach(effect => {
            if (effect.type === effect_types.TEMPORARY_STATUS || effect.type === effect_types.PERMANENT_STATUS) {
                if (!effect.add_status) {
                    status_to_be_healed.push(effect.status_key_name);
                }
            }
        });

        this.battle_stage.cursor_manager.choose_targets(
            this_ability.range,
            this_ability.battle_target,
            caster,
            (targets: Target[]) => {
                if (this.target_window.window_open) {
                    this.target_window.close();
                }
                callback(targets);
            },
            this_ability.affects_downed,
            status_to_be_healed
        );
    }

    check_parties() {
        this.allies_defeated = this.allies_info.every(player => player.instance.is_downed());
        this.enemies_defeated = this.enemies_info.every(
            player => player.instance.is_downed() || (player.instance as Enemy).fled
        );

        if (this.allies_defeated || this.enemies_defeated) {
            this.battle_phase = battle_phases.END;
        }
    }

    check_phases() {
        this.check_parties();
        switch (this.battle_phase) {
            case battle_phases.NONE:
                this.battle_phase_none();
                break;
            case battle_phases.START:
            case battle_phases.MENU:
                this.battle_phase_menu();
                break;
            case battle_phases.ROUND_START:
                this.battle_phase_round_start();
                break;
            case battle_phases.COMBAT:
                this.battle_phase_combat();
                break;
            case battle_phases.ROUND_END:
                this.battle_phase_round_end();
                break;
            case battle_phases.FLEE:
                this.battle_phase_flee();
                break;
            case battle_phases.END:
                this.battle_phase_end();
                break;
        }
    }

    initialize_battle_objs() {
        this.battle_stage = new BattleStage(
            this.game,
            this.data,
            this.background_key,
            this.allies_info,
            this.enemies_info
        );
        this.battle_log = new BattleLog(this.game);
        this.battle_menu = new MainBattleMenu(this.game, this.data, this);

        this.target_window = new ChoosingTargetWindow(this.game, this.data);
        this.animation_manager = new BattleAnimationManager(this.game, this.data);
    }

    /** Rolls whether the party, or an enemy, gets away. */
    can_flee(ally_attempt: boolean) {
        if (!ally_attempt) {
            return Math.random() < ENEMY_FLEE_CHANCE;
        }
        const party = MainChar.get_active_players(this.data.info.party_data, Battle.MAX_CHARS_IN_BATTLE);
        const enemies = this.enemies_info
            .map(info => info.instance as Enemy)
            .filter(enemy => !enemy.is_downed() && !enemy.fled);
        if (Math.random() < BattleFormulas.party_flee_chance(party, enemies, this.failed_escapes)) {
            return true;
        }
        ++this.failed_escapes;
        return false;
    }

    async flee(ally_attempt: boolean, enemy_battle_key?: string) {
        const flee_succeed = this.can_flee(ally_attempt);
        if (ally_attempt) {
            this.battle_menu.close_menu();
            this.battle_stage.reset_positions();
            this.battle_stage.update_stage();
            this.battle_stage.choosing_actions = false;
            await this.battle_log.add(`${this.data.info.party_data.members[0].name} and friends run!`);
        } else {
            const enemy_name = this.this_enemies_list[enemy_battle_key].name;
            await this.battle_log.add(`${enemy_name} runs!`);
        }
        await this.wait_for_key();
        if (flee_succeed) {
            this.battle_stage.pause_players_update = true;
            const animation_recipe = this.data.info.misc_battle_animations_recipes["flee"];
            const flee_animation = BattleAnimationManager.get_animation_instance(
                this.game,
                this.data,
                animation_recipe,
                false
            );
            const caster_sprite = this.allies_map_sprite[this.data.info.party_data.members[0].key_name];
            let target_sprites: PlayerSprite[];
            if (ally_attempt) {
                this.battle_phase = battle_phases.FLEE;
                target_sprites = this.data.info.party_data.members
                    .filter(member => {
                        return !member.is_downed();
                    })
                    .map(member => this.allies_map_sprite[member.key_name]);
            } else {
                this.this_enemies_list[enemy_battle_key].fled = true;
                target_sprites = [this.enemies_map_sprite[enemy_battle_key]];
            }
            await this.animation_manager.play_animation(
                flee_animation,
                caster_sprite,
                target_sprites,
                [],
                [],
                this.battle_stage.group_allies,
                this.battle_stage.group_allies,
                this.battle_stage
            );
            this.battle_stage.pause_players_update = false;
            if (!ally_attempt) {
                this.enemies_map_sprite[enemy_battle_key].visible = false;
            }
        } else {
            await this.battle_log.add("But there's no escape!");
            await this.wait_for_key();
            if (ally_attempt) {
                this.allies_abilities = {};
                this.battle_phase = battle_phases.ROUND_START;
            }
        }
        //the turn of an enemy isn't over yet, as its poison comes after this
        if (ally_attempt) {
            this.check_phases();
        }
    }

    async setup_battle_sound() {
        this.data.audio.stop_bgm();
        if (!this.bgm) {
            return;
        }
        this.previous_bgm = this.data.audio.current_bgm.key;
        this.data.audio.set_bgm(this.bgm, false);
        this.data.audio.play_battle_bgm();
    }

    async battle_phase_none() {
        this.data.hero.stop_char(true);
        this.game.physics.p2.pause();

        await this.setup_battle_sound();

        await this.battle_fadein();

        this.initialize_battle_objs();
        this.previous_map_state = this.data.map.pause();

        this.battle_phase = battle_phases.START;
        this.data.in_battle = true;
        this.data.battle_instance = this;

        this.advance_log_control_key = this.data.control_manager.add_simple_controls(
            () => {
                if (this.advance_log_resolve) {
                    this.advance_log_resolve();
                    this.advance_log_resolve = null;
                }
            },
            {persist: true}
        );

        this.battle_log.add(this.enemies_party_name + " appeared!");
        this.battle_stage.initialize_stage(() => {
            this.allies_map_sprite = _.mapValues(
                _.keyBy(this.allies_info, "instance.key_name"),
                (info: PlayerInfo) => info.sprite
            );
            this.enemies_map_sprite = _.mapValues(
                _.keyBy(this.enemies_info, "battle_key"),
                (info: PlayerInfo) => info.sprite
            );

            this.data.control_manager.add_simple_controls(() => {
                this.battle_log.clear();
                this.battle_phase = battle_phases.MENU;
                this.check_phases();
            });
        });
    }

    battle_phase_menu() {
        this.battle_stage.set_choosing_action_position();
        this.battle_menu.open_menu();
    }

    /*
    At round start, is calculated the players and enemies speeds.
    If a certain player speed is the same of a enemy, player goes first.
    If another tie, the most left char has priority.
    At a specific enemy turn start, I roll an action for that turn.
    The only thing needed to check about enemies actions at round start is:
        - Roll their actions for each turn and see if an ability with priority move is rolled.
        - If yes, this ability is fixed for that corresponding turn.
    For the other turns, an action is re-roll in the turn start to be used on it.
    */
    async battle_phase_round_start() {
        const enemy_members = this.enemies_info.map(info => {
            return {
                instance: info.instance as Enemy,
                battle_key: info.battle_key,
            };
        });
        this.enemies_abilities = Object.fromEntries(
            enemy_members.map((enemy, index) => {
                let abilities: PlayerAbility[] = new Array(enemy.instance.turns);
                for (let i = 0; i < enemy.instance.turns; ++i) {
                    abilities[i] = EnemyAI.roll_action(
                        this.data,
                        {
                            instance: enemy.instance as Enemy,
                            battle_key: enemy.battle_key,
                        },
                        enemy_members,
                        this.data.info.party_data.members.map(member => ({
                            instance: member,
                            battle_key: member.key_name,
                        }))
                    );
                }
                return [this.enemies_info[index].battle_key, abilities];
            })
        );

        for (let char_key in this.allies_abilities) {
            const this_char = this.data.info.main_char_list[char_key];
            for (let i = 0; i < this.allies_abilities[char_key].length; ++i) {
                const this_ability = this.data.info.abilities_list[this.allies_abilities[char_key][i].key_name];
                const priority_move = this_ability !== undefined ? this_ability.priority_move : false;

                this.allies_abilities[char_key][i].speed = BattleFormulas.player_turn_speed(
                    this_char.agi,
                    priority_move,
                    i > 0
                );
                this.allies_abilities[char_key][i].caster = this_char;
                this.allies_abilities[char_key][i].caster_battle_key = char_key;
            }
        }

        for (let battle_key in this.enemies_abilities) {
            const this_enemy = this.this_enemies_list[battle_key];
            for (let i = 0; i < this.enemies_abilities[battle_key].length; ++i) {
                const this_ability = this.data.info.abilities_list[this.enemies_abilities[battle_key][i].key_name];
                const priority_move = this_ability !== undefined ? this_ability.priority_move : false;

                this.enemies_abilities[battle_key][i].speed = BattleFormulas.enemy_turn_speed(
                    this_enemy.agi,
                    i + 1,
                    this_enemy.turns,
                    priority_move
                );
                this.enemies_abilities[battle_key][i].caster = this_enemy;
                this.enemies_abilities[battle_key][i].caster_battle_key = battle_key;
            }
        }

        //sort actions by players speed
        this.turns_actions = _.sortBy(
            Object.values(this.allies_abilities).flat().concat(Object.values(this.enemies_abilities).flat()),
            action => {
                return action.speed; //still need to add left most and player preference criterias
            }
        );

        for (let i = 0; i < this.turns_actions.length; ++i) {
            const action = this.turns_actions[i];
            const ability = this.data.info.abilities_list[action.key_name];

            await this.set_action_animation_settings(action, ability);
        }

        for (const action of this.turns_actions) {
            await this.apply_round_start_effects(action);
        }

        await promised_wait(this.game, 500);
        this.battle_phase = battle_phases.COMBAT;
        this.check_phases();
    }

    /** Applies the effects of an action that work before its turn, such as the protection of Defend. */
    async apply_round_start_effects(action: PlayerAbility) {
        const ability = this.data.info.abilities_list[action.key_name];
        const effects = ability?.effects.filter(effect => effect.usage === effect_usages.BATTLE_ROUND_START);
        if (!effects?.length || action.caster.is_paralyzed(true) || (action.caster as Enemy).fled) {
            return;
        }
        action.has_started = true;
        await this.show_on_stage(this.apply_effects(action, ability, effects).messages);
    }

    async set_action_animation_settings(action: PlayerAbility, ability: Ability) {
        if (action.caster.is_paralyzed(true)) {
            return;
        }
        //check whether the player of this action has a variation for this battle animation
        let battle_animation_key = this.data.info.abilities_list[action.key_name].battle_animation_key;
        if (ability.has_animation_variation && action.key_name in action.caster.battle_animations_variations) {
            battle_animation_key = action.caster.battle_animations_variations[action.key_name];
        }
        action.battle_animation_key = battle_animation_key;

        const mirrored_animation = ability.can_be_mirrored && action.caster.fighter_type === fighter_types.ENEMY;

        //loads battle animation assets for this ability
        const battle_animation = await this.animation_manager.load_animation(
            battle_animation_key,
            action.caster_battle_key,
            mirrored_animation
        );
        action.cast_animation_type = battle_animation?.cast_type;
    }

    async check_downed(target: Enemy | MainChar, msg = on_catch_status_msg[permanent_status.DOWNED](target)) {
        if (target.current_hp === 0 && !target.is_downed()) {
            await this.down_a_char(target);
            if (msg) {
                await this.battle_log.add(msg);
                await this.wait_for_key();
            }
        }
    }

    async down_a_char(target: Enemy | MainChar) {
        this.on_going_effects = this.on_going_effects.filter(effect => {
            if (effect.char === target) {
                target.remove_effect(effect);
                target.update_all();
                return false;
            }
            return true;
        });
        target.add_permanent_status(permanent_status.DOWNED);
        this.update_pose(target);
        if (target.fighter_type === fighter_types.ENEMY) {
            if ((target as Enemy).defeat_voice) {
                this.data.audio.play_se((target as Enemy).defeat_voice);
            }
            await this.get_sprite(target).unmount_by_dissolving();
        }
    }

    get_sprite(fighter: Enemy | MainChar) {
        return this.battle_stage.sprites.find(sprite => sprite.player_instance === fighter);
    }

    /** Sets the pose that a fighter has according to its status. */
    update_pose(fighter: Enemy | MainChar) {
        const pose = fighter.is_paralyzed(true, true) ? battle_actions.DOWNED : battle_actions.IDLE;
        this.get_sprite(fighter).set_action(pose);
    }

    /** Shows what an ability caused. */
    async show_on_stage(messages: StageMessage[]) {
        for (const message of messages) {
            if (message.update_pose) {
                this.update_pose(message.update_pose);
            }
            if (message.update_chars_info) {
                this.battle_menu.chars_status_window.update_chars_info();
            }
            if (message.msg) {
                await this.battle_log.add(message.msg);
                await this.wait_for_key();
            }
            if (message.defeated) {
                await this.check_downed(message.defeated, message.defeat_msg);
            }
        }
    }

    /*
    Standard attack:
    1. Unleash check (followed by another check for unleash type if weapon has multiple unleashes)
    2. Miss check
    3. Crit check 1  (using brn % 32)
    4. Crit check 2 (using total crit chance from equipment, ((equipment_chance/2)*rand(0,65535) >> 16)
    5. Status effect check
    6. Added 0-3 damage
    If any of checks 1-4 succeed, it skips to 5
    */
    async battle_phase_combat() {
        if (!this.turns_actions.length) {
            this.battle_phase = battle_phases.ROUND_END;
            this.check_phases();
            return;
        }

        const action = this.turns_actions.pop();

        //check if enemy fled
        if (action.caster.fighter_type === fighter_types.ENEMY && (action.caster as Enemy).fled) {
            this.check_phases();
            return;
        }

        //check whether this char is downed
        if (action.caster.is_downed()) {
            this.check_phases();
            return;
        }

        //check whether this char is paralyzed
        if (await this.check_if_char_is_paralyzed(action)) {
            await this.wait_for_key();

            //check for poison damage
            await this.check_poison_damage(action);

            this.check_phases();
            return;
        }

        //check whether the char will skip this turn due to cursed item
        if (await this.check_if_curse_will_take_effect(action)) {
            await this.wait_for_key();

            //check for poison damage
            await this.check_poison_damage(action);

            this.check_phases();
            return;
        }

        //gets the ability of this phase
        let ability = await this.get_phase_ability(action);
        if (!ability) {
            //who couldn't act when the round started has no ability to use, even if it can act now
            if (action.key_name) {
                await this.battle_log.add(`${action.key_name} ability key not registered.`);
                await this.wait_for_key();
            }

            //check for poison damage
            await this.check_poison_damage(action);

            this.check_phases();
            return;
        }

        if (ability.key_name === "flee" && action.caster.fighter_type === fighter_types.ENEMY) {
            await this.flee(false, action.caster_battle_key);

            //check for poison damage
            await this.check_poison_damage(action);

            this.check_phases();
            return;
        }

        if (this.is_item_used_up(action)) {
            await this.battle_log.add(`${action.caster.name}'s item has already been used!`);
            await this.wait_for_key();

            //check for poison damage
            await this.check_poison_damage(action);

            this.check_phases();
            return;
        }

        //check whether all targets are downed and change ability to "defend" in the case it's true
        if (!ability.affects_downed) {
            if (this.check_if_all_targets_are_downed(action)) {
                ability = this.data.info.abilities_list["defend"];
            }
        }

        //gets item's name in the case this ability is related to an item
        let item_name = action.item_slot ? this.data.info.items_list[action.item_slot.key_name].name : "";

        //change the current ability to unleash ability from weapon
        const unleash_info = await this.check_if_ability_will_unleash(action, ability, item_name);
        ability = unleash_info.ability;
        item_name = unleash_info.item_name;

        //check whether this ability exists
        if (ability === undefined) {
            await this.battle_log.add(`${action.key_name} ability key not registered.`);
            await this.wait_for_key();

            //check for poison damage
            await this.check_poison_damage(action);

            this.check_phases();
            return;
        }

        //logs ability to be casted
        const djinn_name = action.djinn_key_name ? this.data.info.djinni_list[action.djinn_key_name].name : undefined;
        let msg_type = ability.msg_type;
        if (unleash_info.has_unleashed) {
            msg_type = ability_msg_types.ITEM_UNLEASH;
        } else if (action.item_slot) {
            msg_type = ability_msg_types.USE;
        }
        for (const line of this.battle_log.get_ability_lines(action.caster, ability, item_name, djinn_name, msg_type)) {
            await this.battle_log.add(line);
        }

        //check if is possible to cast ability due to seal. It doesn't affect items
        if (
            !action.item_slot &&
            action.caster.has_temporary_status(temporary_status.SEAL) &&
            ability.ability_category === ability_categories.PSYNERGY
        ) {
            await this.battle_log.add(`But the Psynergy was blocked!`);
            await this.wait_for_key();

            //check for poison damage
            await this.check_poison_damage(action);

            this.check_phases();
            return;
        }

        //check if char has enough pp to cast ability. Items don't take any
        const pp_cost = action.item_slot ? 0 : ability.pp_cost;
        if (pp_cost > action.caster.current_pp) {
            await this.battle_log.add(`... But doesn't have enough PP!`);
            await this.wait_for_key();

            //check for poison damage
            await this.check_poison_damage(action);

            this.check_phases();
            return;
        } else {
            action.caster.current_pp -= pp_cost;
        }

        //deals with abilities related to djinn and summons
        if (await this.manage_djinn_or_summon_ability(action, ability)) {
            await this.wait_for_key();

            //check for poison damage
            await this.check_poison_damage(action);

            this.check_phases();
            return;
        }

        //check if item is broken
        if (action.item_slot) {
            if (action.item_slot.broken) {
                await this.battle_log.add(`But ${item_name} is broken...`);
                await this.wait_for_key();

                //check for poison damage
                await this.check_poison_damage(action);

                this.check_phases();
                return;
            }
        }

        //updates chars status window
        this.battle_menu.chars_status_window.update_chars_info();
        if (ability.type === ability_types.UTILITY) {
            await this.wait_for_key();
        }

        //checks if target will dodge attack and plays dodge animation
        this.check_for_attack_dodge(action, ability);

        //an effect that downs its targets at once goes with the damage, since they don't take it
        const does_damage = ![ability_types.UTILITY, ability_types.EFFECT_ONLY].includes(ability.type);
        const [downing_effects, on_use_effects] = _.partition(
            ability.effects.filter(effect => {
                //an ability that was chosen after the start of the round applies now what it had to apply then
                const is_late = effect.usage === effect_usages.BATTLE_ROUND_START && !action.has_started;
                return effect.usage === effect_usages.ON_USE || is_late;
            }),
            effect => does_damage && Effect.downs(effect) && !effect.on_caster
        );

        //apply ability damage
        const damage_result = does_damage
            ? this.apply_damage(action, ability, downing_effects)
            : {messages: [], haunt_damage: 0};

        //check whether a party is defeated due to damages
        this.check_parties();

        //apply ability effects
        let effects_result: ReturnType<Battle["apply_effects"]> = null;
        if (this.battle_phase !== battle_phases.END) {
            effects_result = this.apply_effects(action, ability, on_use_effects);
            ability.effects
                .filter(effect => effect.usage === effect_usages.BATTLE_ROUND_END)
                .forEach(effect => {
                    this.round_end_effects.push({
                        action: action,
                        ability: ability,
                        effect: effect,
                    });
                });
        }

        //executes the animation of the current ability
        await this.play_battle_animation(action, ability, effects_result?.had_no_effect);

        //shows the damage on stage
        await this.show_on_stage(damage_result.messages);

        if (this.battle_phase === battle_phases.END) {
            this.check_phases();
            return;
        }

        //shows the effects on stage
        await this.show_on_stage(effects_result.messages);

        //check whether a party is defeated due to effects
        this.check_parties();
        if (this.battle_phase === battle_phases.END) {
            this.check_phases();
            return;
        }

        //resets stage and chars position to default
        this.battle_stage.pause_players_update = false;
        this.battle_stage.set_update_factor(1);
        this.battle_stage.set_bg_default_position();
        await Promise.all([this.battle_stage.reset_chars_position(), this.battle_stage.set_stage_default_position()]);

        //summon's power buff after cast
        await this.apply_summon_power_buff(action, ability);

        //some checks related to items
        await this.apply_item_ability_side_effects(action);

        //check for haunt damage
        await this.check_haunt_damage(action, damage_result.haunt_damage);

        //check for poison damage
        await this.check_poison_damage(action);

        //check for death curse end
        await this.check_death_curse(action);

        if (effects_result.end_turn_effect) {
            this.battle_phase = battle_phases.ROUND_END;
        }

        this.check_phases();
    }

    check_for_attack_dodge(action: PlayerAbility, ability: Ability) {
        for (let i = 0; i < action.targets.length; ++i) {
            const target_info = action.targets[i];
            target_info.dodged = false;
            if (target_info.magnitude === null) {
                continue;
            }

            const target_instance = target_info.target.instance;
            if (target_instance.is_downed()) {
                continue;
            }
            if (target_instance.fighter_type === fighter_types.ENEMY && (target_instance as Enemy).fled) {
                continue;
            }

            //who can't move can't dodge
            if (ability.can_be_evaded && !target_instance.is_paralyzed()) {
                //check whether the target is going to evade the caster attack
                if (
                    Math.random() < EVASION_CHANCE ||
                    (action.caster.temporary_status.has(temporary_status.DELUSION) &&
                        Math.random() < DELUSION_MISS_CHANCE)
                ) {
                    target_info.dodged = true;
                    const target_sprites =
                        action.caster.fighter_type === fighter_types.ALLY
                            ? this.enemies_map_sprite
                            : this.allies_map_sprite;
                    const target_sprite = target_sprites[target_info.target.battle_key];

                    const animation_recipe = this.data.info.misc_battle_animations_recipes["dodge"];
                    const dodge_animation = BattleAnimationManager.get_animation_instance(
                        this.game,
                        this.data,
                        animation_recipe,
                        false
                    );
                    const caster_sprite = target_sprite;
                    //should not wait for this anim
                    this.animation_manager.play_animation(
                        dodge_animation,
                        caster_sprite,
                        [],
                        [],
                        [],
                        this.battle_stage.group_allies,
                        this.battle_stage.group_allies,
                        this.battle_stage,
                        undefined
                    );
                }
            }
        }
    }

    /**
     * Applies the damage of an ability to its targets. The HP changes at once, but what has to be shown is returned, to show
     * it after the animation.
     * @param downing_effects the effects that may down a target at once, instead of doing damage to it.
     * @returns what has to be shown, and the damage that the caster takes at the end of its action if it's haunted.
     */
    apply_damage(action: PlayerAbility, ability: Ability, downing_effects: EffectData[] = []) {
        let increased_crit: number;
        let haunt_damage = 0;
        const messages: StageMessage[] = [];

        if (ability.has_critical) {
            //check for effects that increases critical chance
            increased_crit = action.caster.effects
                .filter(effect => effect.type === effect_types.CRITICALS)
                .reduce((acc, effect) => {
                    return Effect.apply_operator(acc, effect.quantity as number, effect.operator);
                }, 0);
        }

        for (let i = 0; i < action.targets.length; ++i) {
            const target_info = action.targets[i];
            if (target_info.magnitude === null) {
                continue;
            }

            const target_instance = target_info.target.instance;
            if (target_instance.is_downed()) {
                continue;
            }
            if (target_instance.fighter_type === fighter_types.ENEMY && (target_instance as Enemy).fled) {
                continue;
            }
            if (target_info.dodged) {
                messages.push({msg: `${target_instance.name} nimbly dodges the blow!`});
                continue;
            }

            downing_effects.forEach(effect => {
                messages.push(...(this.apply_effect_to_target(action, ability, effect, target_info) ?? []));
            });
            if (target_instance.current_hp === 0) {
                continue;
            }

            let djinn_used: number;
            if (ability.type === ability_types.SUMMON) {
                djinn_used = _.sum(_.values(this.data.info.summons_list[ability.key_name].requirements));
            }
            let damage = BattleFormulas.get_damage(
                ability,
                action.caster,
                target_instance,
                target_info.magnitude,
                djinn_used,
                increased_crit,
                Boolean(action.item_slot)
            );

            if (damage >= 0) {
                damage = this.modify_damage(damage, target_instance);
            }
            if ([ability_types.ADDED_DAMAGE, ability_types.MULTIPLIER].includes(ability.type)) {
                damage = Math.max(damage, 1); //an attack always does some damage
            }

            const current_property = ability.affects_pp ? main_stats.CURRENT_PP : main_stats.CURRENT_HP;
            const max_property = ability.affects_pp ? main_stats.MAX_PP : main_stats.MAX_HP;
            const previous_value = target_instance[current_property];
            target_instance[current_property] = _.clamp(previous_value - damage, 0, target_instance[max_property]);
            const issued_damage = previous_value - target_instance[current_property];

            if (ability.affects_pp && damage > 0) {
                if (issued_damage === 0) {
                    messages.push({msg: `But it has no effect on ${target_instance.name}!`});
                    continue;
                }
                damage = issued_damage; //the log only counts the PP that the target had
            }

            messages.push({
                msg: this.battle_log.get_damage_message(damage, target_instance, ability.affects_pp),
                defeated: target_instance.current_hp === 0 ? target_instance : undefined,
                update_chars_info: true,
            });

            for (let j = 0; j < ability.effects.length; ++j) {
                const effect_obj = ability.effects[j];
                if (
                    effect_obj.type === effect_types.DAMAGE_INPUT &&
                    Effect.takes_hold(effect_obj, action.caster, target_instance, ability, target_info.magnitude)
                ) {
                    //apply effects of this ability that depends on the issued damage value
                    const player = effect_obj.on_caster ? action.caster : target_instance;
                    const damage_input_effect = player.add_effect(Effect.roll_dice(effect_obj), ability).effect;
                    const effect_result = damage_input_effect.apply_effect(issued_damage);

                    if (
                        effect_result &&
                        [effect_types.CURRENT_HP, effect_types.CURRENT_PP].includes(damage_input_effect.sub_effect.type)
                    ) {
                        const {before, after, is_loss} = effect_result;
                        const is_pp = damage_input_effect.sub_effect.type === effect_types.CURRENT_PP;

                        //who gets HP or PP is told even when it was already full
                        if (!is_loss || before !== after) {
                            const change_msg = is_loss
                                ? this.battle_log.get_damage_message(before - after, player, is_pp)
                                : this.battle_log.get_recovery_message(after - before, player, is_pp);
                            const msg = damage_input_effect.custom_msg
                                ? Effect.parse_effect_custom_msg(
                                      damage_input_effect.custom_msg,
                                      target_instance.name,
                                      action.caster.name
                                  )
                                : change_msg;
                            messages.push({
                                msg: msg,
                                defeated: player.current_hp === 0 ? player : undefined,
                                update_chars_info: true,
                            });
                        }
                    }
                    player.remove_effect(damage_input_effect);
                }
            }

            if (!ability.affects_pp && issued_damage > 0 && this.wakes_up(target_instance)) {
                const {removed_effects} = Effect.remove_status_from_player(
                    {type: effect_types.TEMPORARY_STATUS, status_key_name: temporary_status.SLEEP},
                    target_instance
                );
                this.on_going_effects = _.difference(this.on_going_effects, removed_effects);
                messages.push({msg: on_remove_status_msg[temporary_status.SLEEP](target_instance)});
            }

            if (action.caster.has_permanent_status(permanent_status.HAUNT)) {
                haunt_damage += BattleFormulas.haunt_damage(previous_value - target_instance[current_property]);
            }
        }

        return {messages: messages, haunt_damage: haunt_damage};
    }

    /** Applies what changes the damage that a target takes. Its protections don't add up: only the best one counts. */
    modify_damage(damage: number, target: Enemy | MainChar) {
        const modifiers = target.effects.filter(effect => effect.type === effect_types.DAMAGE_MODIFIER);
        const [protections, others] = _.partition(modifiers, effect => effect.apply_effect(damage).after < damage);
        others.forEach(effect => {
            damage = effect.apply_effect(damage).after;
        });
        return Math.min(damage, ...protections.map(effect => effect.apply_effect(damage).after));
    }

    /** Rolls whether a target that was hit wakes up. It can't in the same round that it fell asleep. */
    wakes_up(target: Enemy | MainChar) {
        if (target.current_hp === 0 || !target.has_temporary_status(temporary_status.SLEEP)) {
            return false;
        }
        const sleep_effect = target.effects.find(
            effect => effect.add_status && effect.status_key_name === temporary_status.SLEEP
        );
        if (sleep_effect && sleep_effect.turns_quantity !== -1) {
            if (target.get_effect_turns_count(sleep_effect) === sleep_effect.turns_quantity) return false;
        }
        return Math.random() < WAKE_UP_CHANCE;
    }

    async check_if_char_is_paralyzed(action: PlayerAbility) {
        if (action.caster.is_paralyzed()) {
            if (action.caster.temporary_status.has(temporary_status.SLEEP)) {
                await this.battle_log.add(`${action.caster.name} is asleep!`);
            } else if (action.caster.temporary_status.has(temporary_status.STUN)) {
                await this.battle_log.add(`${action.caster.name} is paralyzed and cannot move!`);
            } else if (action.caster.paralyzed_by_effect) {
                await this.battle_log.add(`${action.caster.name} is paralyzed and cannot move!`);
                action.caster.paralyzed_by_effect = false;
            }
            return true;
        }
        return false;
    }

    async check_if_curse_will_take_effect(action: PlayerAbility) {
        //Curse check: 1/4 chance of not being able to move
        if (action.caster.has_permanent_status(permanent_status.EQUIP_CURSE) && Math.random() < 0.25) {
            await this.battle_log.add(`${action.caster.name} is bound and cannot move!`);
            return true;
        }
        return false;
    }

    check_if_all_targets_are_downed(action: PlayerAbility) {
        for (let i = 0; i < action.targets.length; ++i) {
            const target = action.targets[i];
            if (target.magnitude && target.target?.instance.is_downed()) {
                target.magnitude = null;
            }
            if (
                target.target?.instance?.fighter_type === fighter_types.ENEMY &&
                (target.target?.instance as Enemy)?.fled
            ) {
                target.magnitude = null;
            }
        }
        if (action.targets.every(target => target.magnitude === null)) {
            action.key_name = "defend";
            action.djinn_key_name = "";
            action.item_slot = undefined;
            action.battle_animation_key = "no_animation";
            action.has_started = false;
            action.targets = [{magnitude: 1, target: {instance: action.caster, battle_key: action.caster_battle_key}}];
            return true;
        }
        return false;
    }

    async get_phase_ability(action: PlayerAbility) {
        let ability = this.data.info.abilities_list[action.key_name];

        //rerolls enemy ability
        if (
            action.caster.fighter_type === fighter_types.ENEMY &&
            !this.data.info.abilities_list[action.key_name].priority_move &&
            !action.has_started
        ) {
            Object.assign(
                action,
                EnemyAI.roll_action(
                    this.data,
                    {
                        instance: action.caster as Enemy,
                        battle_key: action.caster_battle_key,
                    },
                    this.enemies_info.map(info => {
                        return {
                            instance: info.instance as Enemy,
                            battle_key: info.battle_key,
                        };
                    }),
                    this.data.info.party_data.members.map(member => ({
                        instance: member,
                        battle_key: member.key_name,
                    }))
                )
            );
            ability = this.data.info.abilities_list[action.key_name];
            await this.set_action_animation_settings(action, ability);
        }

        return ability;
    }

    async check_if_ability_will_unleash(action: PlayerAbility, ability: Ability, item_name: string) {
        let has_unleashed = false;
        if (
            action.caster.fighter_type === fighter_types.ALLY &&
            ability !== undefined &&
            ability.can_switch_to_unleash
        ) {
            const caster = action.caster as MainChar;
            if (
                caster.equip_slots.weapon &&
                this.data.info.items_list[caster.equip_slots.weapon.key_name].unleash_ability
            ) {
                const weapon = this.data.info.items_list[caster.equip_slots.weapon.key_name];

                if (Math.random() < weapon.unleash_rate) {
                    has_unleashed = true;
                    item_name = weapon.name;
                    action.key_name = weapon.unleash_ability;
                    ability = this.data.info.abilities_list[weapon.unleash_ability];

                    await this.set_action_animation_settings(action, ability);
                }
            }
        }
        return {
            ability: ability,
            item_name: item_name,
            has_unleashed: has_unleashed,
        };
    }

    async manage_djinn_or_summon_ability(action: PlayerAbility, ability: Ability) {
        if (ability.ability_category === ability_categories.DJINN) {
            //change djinn status
            if (ability.effects.some(effect => effect.type === effect_types.SET_DJINN)) {
                this.data.info.djinni_list[action.djinn_key_name].set_status(djinn_status.SET);
            } else {
                this.data.info.djinni_list[action.key_name].set_status(djinn_status.STANDBY);
            }
        } else if (ability.ability_category === ability_categories.SUMMON) {
            //deal with summon ability type
            const requirements = this.data.info.summons_list[ability.key_name].requirements;
            const standby_djinni = Djinn.get_standby_djinni(
                this.data.info.djinni_list,
                MainChar.get_active_players(this.data.info.party_data, Battle.MAX_CHARS_IN_BATTLE)
            );

            const has_available_djinni = _.every(requirements, (requirement, element) => {
                return standby_djinni[element] >= requirement;
            });

            //check if is possible to cast a summon
            if (!has_available_djinni) {
                await this.battle_log.add(`${action.caster.name} summons ${ability.name} but`);
                await this.battle_log.add(`doesn't have enough standby Djinn!`);
                return true;
            } else {
                //set djinni used in this summon to recovery mode
                Djinn.set_to_recovery(
                    this.data.info.djinni_list,
                    MainChar.get_active_players(this.data.info.party_data, Battle.MAX_CHARS_IN_BATTLE),
                    requirements
                );
            }
        }
        return false;
    }

    /** Raises the power of who casted a summon in its elements. It lasts until the end of the battle. */
    async apply_summon_power_buff(action: PlayerAbility, ability: Ability) {
        if (ability.ability_category === ability_categories.SUMMON) {
            const caster = action.caster;
            const requirements = this.data.info.summons_list[ability.key_name].requirements;
            for (let i = 0; i < ordered_elements.length; ++i) {
                const element = ordered_elements[i];
                const power = BattleFormulas.summon_power(requirements[element]);

                //the boosts of several summons don't add up: the biggest one replaces the others
                const current_boost = this.summon_boosts.find(
                    boost => boost.element === element && caster.effects.includes(boost)
                );
                if (power <= ((current_boost?.quantity as number) ?? 0)) continue;

                const previous_power = caster.elemental_current[elemental_stats.POWER][element];
                if (current_boost) {
                    this.stop_effects([current_boost]);
                }
                const boost = caster.add_effect(
                    {
                        type: effect_types.POWER,
                        quantity: power,
                        operator: effect_operators.PLUS,
                        element: element,
                    },
                    ability
                ).effect;
                this.summon_boosts.push(boost);
                this.on_going_effects.push(boost);
                caster.update_all();

                const difference = caster.elemental_current[elemental_stats.POWER][element] - previous_power;
                if (difference > 0) {
                    await this.battle_log.add(
                        `${caster.name}'s ${element_names[element]} Power rises by ${difference}!`
                    );
                    await this.wait_for_key();
                }
            }
        }
    }

    /** Whether there are none left of the item of an action, because its owner already used the last one in this round. */
    is_item_used_up(action: PlayerAbility) {
        if (!action.item_slot) return false;
        return action.caster.fighter_type === fighter_types.ALLY
            ? !(action.caster as MainChar).items.includes(action.item_slot)
            : action.item_slot.quantity === 0;
    }

    async apply_item_ability_side_effects(action: PlayerAbility) {
        if (action.item_slot) {
            const item: Item = this.data.info.items_list[action.item_slot.key_name];
            if (item.use_type === use_types.SINGLE_USE) {
                //consume item on usage
                if (action.caster.fighter_type === fighter_types.ALLY) {
                    (action.caster as MainChar).remove_item(action.item_slot, 1);
                } else {
                    --action.item_slot.quantity;
                }
            } else if (item.use_type === use_types.BREAKS_WHEN_USE) {
                //check if item is going to break
                if (Math.random() < Item.BREAKS_CHANCE) {
                    action.item_slot.broken = true;
                    await this.battle_log.add(`${item.name} broke...`);
                    await this.wait_for_key();
                }
            }
        }
    }

    /** Takes the HP that a haunted fighter pays for the damage that it did. */
    async check_haunt_damage(action: PlayerAbility, damage: number) {
        if (damage > 0 && !action.caster.is_downed()) {
            await this.hurt_after_action(
                action.caster,
                damage,
                `A curse does ${damage} damage to ${action.caster.name}!`
            );
        }
    }

    async check_poison_damage(action: PlayerAbility) {
        const caster = action.caster;
        const poison_status = caster.is_poisoned();
        if (poison_status && !caster.is_downed() && !(caster as Enemy).fled) {
            const damage = Math.min(BattleFormulas.battle_poison_damage(caster, poison_status), caster.current_hp);
            const poison_name = poison_status === permanent_status.POISON ? "poison" : "venom";
            await this.hurt_after_action(caster, damage, `The ${poison_name} does ${damage} damage to ${caster.name}!`);
        }
    }

    /** Takes HP from a fighter because of an ailment, at the end of its action. */
    async hurt_after_action(fighter: Enemy | MainChar, damage: number, msg: string) {
        fighter.current_hp = Math.max(fighter.current_hp - damage, 0);

        const sprite = this.get_sprite(fighter);
        const previous_action = sprite.action;
        sprite.set_action(battle_actions.DAMAGE);
        await this.battle_log.add(msg);
        this.battle_menu.chars_status_window.update_chars_info();

        await this.wait_for_key();
        sprite.set_action(previous_action);
        await this.check_downed(fighter);
    }

    async check_death_curse(action: PlayerAbility) {
        if (action.caster.has_temporary_status(temporary_status.DEATH_CURSE)) {
            const this_effect = _.find(action.caster.effects, {
                status_key_name: temporary_status.DEATH_CURSE,
            });

            if (action.caster.get_effect_turns_count(this_effect) === 1) {
                await this.fulfill_death_curse(action.caster);
            }
        }
    }

    async fulfill_death_curse(fighter: Enemy | MainChar) {
        fighter.current_hp = 0;
        await this.down_a_char(fighter);
        await this.battle_log.add(`The Grim Reaper calls out to ${fighter.name}`);
        await this.wait_for_key();
    }

    /*
7 is the cap, which is how long buffs will last.
Debuffs and ailments can last anywhere from 2-7.
Exceptions include seal induced via Luff/Rime, which is always 2 (the stored value is 16, decreasing by 8 at the end of every round), Regenerate (always 5), and Reflux/counterattack, which is hardcoded to reset to 0 at the end of the round regardless of its actual duration.
Sleep can also end prematurely, at a rate of 1/4 when a sleeping unit is targeted so long as rhe remaining duration is less than 7 (i.e. kicks in the round after inflicting it). 
Then there are the obvious ones that work differently: Curse is 7 regardless, unless cured, while Poison and Haunt are permanent until cured.
*/

    /*
If a sleep is cast over a target that is already sleeping,
it will recalculate the chance, and if it lands it will "top up" (read: replace) the effect's duration.
So if a character is sleeping, the remaining duration is 6 rounds, and you cast Sleep on them again and it lands, it'll get bumped up to 7 rounds.
When Sleep normally gets inflicted with a max duration of 7 anyway.

Buffs and debuffs can stack values, but durations get overwritten every time and do not stack.

Poison/Venom can't land again, although Venom can replace Poison (but not the other way around).
And Candle Curse (countdown to death) can be "advanced".
So, if a character will die after 5 turns and you land another Curse on them, it will drop the remaining count to 4.
*/

    /**
     * Applies effects of an ability to its targets. The stats change at once, but what has to be shown is returned, to show
     * it after the animation.
     */
    apply_effects(action: PlayerAbility, ability: Ability, effects: EffectData[]) {
        const result = {
            end_turn_effect: effects.some(effect => effect.type === effect_types.END_THE_ROUND),
            had_no_effect: false,
            messages: [] as StageMessage[],
        };
        if (result.end_turn_effect) {
            result.messages.push({msg: "Everybody is resting!"});
        }

        //the others don't depend on the targets, or are applied in another function
        const effects_to_apply = effects.filter(effect => {
            return ![
                effect_types.END_THE_ROUND,
                effect_types.FLEE,
                effect_types.SET_DJINN,
                effect_types.DAMAGE_INPUT,
            ].includes(effect.type);
        });
        if (!effects_to_apply.length) {
            return result;
        }

        const [caster_effects, target_effects] = _.partition(effects_to_apply, effect => effect.on_caster);
        let affected_fighters = 0;
        let unaffected_fighters = 0;
        const apply_to = (fighter_info: Target, fighter_effects: EffectData[]) => {
            const messages = this.apply_effects_to_target(action, ability, fighter_effects, fighter_info);
            if (messages) {
                ++affected_fighters;
                result.messages.push(...messages);
            } else {
                ++unaffected_fighters;
                //an attack doesn't tell that its added effect failed
                if (ability.type === ability_types.EFFECT_ONLY) {
                    result.messages.push({msg: `But it has no effect on ${fighter_info.target.instance.name}!`});
                }
            }
        };

        for (const target_info of action.targets) {
            if (target_info.magnitude === null) {
                continue;
            }

            const target_instance = target_info.target.instance;
            if (!ability.affects_downed && target_instance.current_hp === 0) {
                continue;
            }
            if (target_instance.fighter_type === fighter_types.ENEMY && (target_instance as Enemy).fled) {
                continue;
            }

            if (target_info.dodged) {
                if (ability.type === ability_types.EFFECT_ONLY) {
                    result.messages.push({msg: `${target_instance.name} nimbly dodges the blow!`});
                }
                continue;
            }

            if (target_effects.length) {
                apply_to(target_info, target_effects);
            }
        }

        //the caster gets its effects once, no matter how many targets were hit, but not if all of them dodged
        const has_hit = !action.targets.length || action.targets.some(info => info.magnitude !== null && !info.dodged);
        if (caster_effects.length && has_hit && action.caster.current_hp > 0) {
            const caster_info = {instance: action.caster, battle_key: action.caster_battle_key};
            apply_to({magnitude: 1, target: caster_info}, caster_effects);
        }

        result.had_no_effect = unaffected_fighters > 0 && affected_fighters === 0;
        return result;
    }

    /**
     * Applies the effects of an ability to one of its targets.
     * @returns what has to be shown, or null if none of them had effect.
     */
    apply_effects_to_target(
        action: PlayerAbility,
        ability: Ability,
        effects: EffectData[],
        target_info: Target
    ): StageMessage[] {
        const target_instance = target_info.target.instance;
        const was_downed = target_instance.is_downed();
        const is_revive_ability = effects.some(Effect.revives);
        const messages: StageMessage[] = [];
        let was_affected = false;

        for (const effect_obj of effects) {
            if (is_revive_ability && !Effect.revives(effect_obj)) {
                //nothing else works on a target that couldn't be revived
                if (target_instance.is_downed()) continue;
                //the HP is only for who was revived
                if (!was_downed && effect_obj.type === effect_types.CURRENT_HP) continue;
            }

            const effect_messages = this.apply_effect_to_target(action, ability, effect_obj, target_info);
            if (effect_messages) {
                was_affected = true;
                messages.push(...effect_messages);
            }

            //nothing else works on who runs out of HP
            if (!ability.affects_downed && target_instance.current_hp === 0) {
                return messages;
            }
        }

        const buffs_to_remove = effects.filter(effect => effect.remove_buff);
        if (buffs_to_remove.length && !target_instance.is_downed()) {
            was_affected = true;
            messages.push(this.remove_buffs(target_instance, buffs_to_remove));
        }
        return was_affected ? messages : null;
    }

    /**
     * Applies an effect of an ability to one of its targets.
     * @returns what has to be shown, or null if it had no effect.
     */
    apply_effect_to_target(
        action: PlayerAbility,
        ability: Ability,
        effect_obj: EffectData,
        target_info: Target
    ): StageMessage[] {
        const target_instance = target_info.target.instance;
        if (Effect.downs(effect_obj)) {
            return this.down_at_once(action, ability, effect_obj, target_info);
        }

        switch (effect_obj.type) {
            case effect_types.PERMANENT_STATUS:
            case effect_types.TEMPORARY_STATUS:
                const status = effect_obj.status_key_name;
                const pose_changes = [permanent_status.DOWNED, temporary_status.STUN].includes(status);
                let get_msg: typeof on_catch_status_msg[permanent_status];
                if (effect_obj.add_status) {
                    const added_effect = Effect.add_status_to_player(
                        effect_obj,
                        action.caster,
                        target_instance,
                        ability,
                        target_info.magnitude
                    );
                    if (!added_effect) return null;
                    if (added_effect.type === effect_types.TEMPORARY_STATUS) {
                        this.on_going_effects = _.union(this.on_going_effects, [added_effect]);
                    }
                    get_msg = on_catch_status_msg[status];
                } else {
                    const {cured, removed_effects} = Effect.remove_status_from_player(effect_obj, target_instance);
                    if (!cured) return null;
                    this.on_going_effects = _.difference(this.on_going_effects, removed_effects);
                    get_msg = on_remove_status_msg[status];
                }
                return [
                    {
                        msg: effect_obj.show_msg === false ? "" : get_msg?.(target_instance),
                        update_pose: pose_changes ? target_instance : undefined,
                    },
                ];

            case effect_types.CURRENT_HP:
            case effect_types.CURRENT_PP:
                if (!Effect.takes_hold(effect_obj, action.caster, target_instance, ability, target_info.magnitude)) {
                    return null;
                }
                const is_pp = effect_obj.type === effect_types.CURRENT_PP;
                const {effect, changes} = target_instance.add_effect(Effect.roll_dice(effect_obj), ability, true);
                if (effect.turns_quantity !== -1) {
                    this.on_going_effects.push(effect);
                } else {
                    target_instance.remove_effect(effect);
                }
                //there was nothing left to take away
                if (changes.is_loss && changes.before === changes.after) return null;
                const change_msg = changes.is_loss
                    ? this.battle_log.get_damage_message(changes.before - changes.after, target_instance, is_pp)
                    : this.battle_log.get_recovery_message(changes.after - changes.before, target_instance, is_pp);
                return [
                    {
                        msg: effect.show_msg ? change_msg : "",
                        defeated: target_instance.current_hp === 0 ? target_instance : undefined,
                        update_chars_info: true,
                    },
                ];

            case effect_types.MAX_HP:
            case effect_types.MAX_PP:
            case effect_types.ATTACK:
            case effect_types.DEFENSE:
            case effect_types.AGILITY:
            case effect_types.LUCK:
            case effect_types.POWER:
            case effect_types.RESIST:
            case effect_types.HP_RECOVERY:
            case effect_types.PP_RECOVERY:
                if (effect_obj.remove_buff) return null; //see remove_buffs()
                if (!Effect.takes_hold(effect_obj, action.caster, target_instance, ability, target_info.magnitude)) {
                    return null;
                }
                const stat_effect = target_instance.add_effect(Effect.roll_dice(effect_obj), ability).effect;
                target_instance.update_all();
                this.on_going_effects.push(stat_effect);
                if (stat_effect.turns_quantity !== -1) {
                    target_instance.set_effect_turns_count(stat_effect, stat_effect.turns_quantity, false);
                }
                return [
                    {
                        msg: stat_effect.show_msg ? this.battle_log.get_stat_change_message(stat_effect) : "",
                        update_chars_info: true,
                    },
                ];

            case effect_types.PARALYZE:
                target_instance.remove_effect(target_instance.add_effect(effect_obj, ability, true).effect);
                if (!target_instance.paralyzed_by_effect) return null;
                return [{msg: `${target_instance.name} has become unable to move!`}];

            case effect_types.TURNS:
                const turns_effect = target_instance.add_effect(effect_obj, ability, true).effect;
                this.on_going_effects.push(turns_effect);
                target_instance.set_effect_turns_count(turns_effect, turns_effect.turns_quantity, false);
                return [{msg: `${target_instance.name} readies for action!`}];

            case effect_types.DAMAGE_MODIFIER:
                if (!Effect.takes_hold(effect_obj, action.caster, target_instance, ability, target_info.magnitude)) {
                    return null;
                }
                this.on_going_effects.push(target_instance.add_effect(Effect.roll_dice(effect_obj), ability).effect);
                if (!effect_obj.custom_msg) return [];
                return [
                    {
                        msg: Effect.parse_effect_custom_msg(
                            effect_obj.custom_msg,
                            target_instance.name,
                            action.caster.name
                        ),
                    },
                ];

            case effect_types.COUNTER_STRIKE:
                this.data.logger.log_message('"counter_strike" effect is not available yet.');
                return [];

            default:
                this.on_going_effects.push(target_instance.add_effect(effect_obj, ability, true).effect);
                return [];
        }
    }

    /**
     * Rolls whether an effect downs a target, no matter how much HP it has.
     * @returns what has to be shown, or null if it had no effect.
     */
    down_at_once(action: PlayerAbility, ability: Ability, effect_obj: EffectData, target_info: Target): StageMessage[] {
        const target = target_info.target.instance;
        if (
            target.current_hp === 0 ||
            !Effect.catches_status(effect_obj, action.caster, target, ability, target_info.magnitude)
        ) {
            return null;
        }
        target.current_hp = 0;
        const msg =
            target.fighter_type === fighter_types.ALLY
                ? `${target.name} was downed!`
                : `${target.name}'s spirit has been drained!`;
        return [
            {
                defeated: target,
                defeat_msg: effect_obj.show_msg === false ? "" : msg,
                update_chars_info: true,
            },
        ];
    }

    /** Takes the boosts of some stats away from a target. */
    remove_buffs(target: Enemy | MainChar, effects: EffectData[]): StageMessage {
        effects.forEach(effect_obj => {
            const removed_effects = Effect.remove_buffs_from_player(effect_obj, target);
            this.on_going_effects = _.difference(this.on_going_effects, removed_effects);
        });
        return {
            msg: effects.some(effect => effect.show_msg !== false)
                ? `${target.name}'s strength returns to normal!`
                : "",
            update_chars_info: true,
        };
    }

    /** Removes effects of the battle from their owners. */
    stop_effects(effects: Effect[]) {
        effects.forEach(effect => effect.char.remove_effect(effect));
        this.on_going_effects = _.difference(this.on_going_effects, effects);
        _.uniq(effects.map(effect => effect.char)).forEach(char => char.update_all());
    }

    /** Takes a turn from the effects of a fighter, and tells which ones ended. */
    async count_down_effects(fighter: Enemy | MainChar) {
        const fighter_effects = this.on_going_effects.filter(effect => {
            return effect.char === fighter && effect.turns_quantity !== -1;
        });
        //the effects with the same key end together
        const effect_groups = _.groupBy(fighter_effects, effect => {
            return fighter.get_effect_turns_key(effect) ?? fighter_effects.indexOf(effect);
        });
        for (const effects of Object.values(effect_groups)) {
            if (!this.count_down(fighter, effects)) continue;

            if (effects[0].status_key_name === temporary_status.DEATH_CURSE) {
                await this.fulfill_death_curse(fighter);
                break;
            }
            this.stop_effects(effects);
            if (effects[0].status_key_name === temporary_status.STUN) {
                this.update_pose(fighter);
            }
            const msg = this.battle_log.get_recover_message(effects[0]);
            if (msg) {
                await this.battle_log.add(msg);
                await this.wait_for_key();
            }
        }
    }

    /**
     * Takes a turn from effects that share them.
     * @returns whether they ended. Ailments and drops of stats can end before their time.
     */
    count_down(fighter: Enemy | MainChar, effects: Effect[]) {
        const [effect] = effects;
        const has_own_turns = fighter.get_effect_turns_key(effect) === null;
        const remaining_turns = has_own_turns ? --effect.turn_count : fighter.set_effect_turns_count(effect);
        if (remaining_turns <= 0) return true;

        const is_drop = _.sumBy(effects, effect => effect.change.after - effect.change.before) < 0;
        const early_end_chance =
            effect.type === effect_types.TEMPORARY_STATUS
                ? ailment_recovery_base_chances[effect.status_key_name]
                : is_drop && debuff_recovery_base_chances[effect.type];
        return early_end_chance ? BattleFormulas.early_end(fighter, remaining_turns, early_end_chance) : false;
    }

    async battle_phase_round_end() {
        for (const {action, ability, effect} of this.round_end_effects) {
            await this.show_on_stage(this.apply_effects(action, ability, [effect]).messages);
        }
        this.round_end_effects = [];

        for (let i = 0; i < Battle.MAX_CHARS_IN_BATTLE; ++i) {
            //deal with djinn that are with recovery status
            const player = this.data.info.party_data.members[i];
            if (player === undefined) continue;
            if (player.is_downed()) continue;

            const player_djinni = player.djinni;
            for (let j = 0; j < player_djinni.length; ++j) {
                const djinn_key = player_djinni[j];
                const djinn = this.data.info.djinni_list[djinn_key];
                if (djinn.status === djinn_status.RECOVERY) {
                    if (djinn.recovery_turn === 0) {
                        djinn.set_status(djinn_status.SET);
                        await this.battle_log.add(`${djinn.name} is set to ${player.name}!`);
                        await this.wait_for_key();
                    } else {
                        --djinn.recovery_turn;
                    }
                }
            }
        }

        for (const {instance: fighter} of [...this.allies_info, ...this.enemies_info]) {
            if (fighter.is_downed() || (fighter as Enemy).fled) continue;
            await this.apply_battle_recovery(fighter);
            await this.count_down_effects(fighter);
        }

        this.battle_log.clear();
        this.battle_phase = battle_phases.MENU;
        this.check_phases();
    }

    /** Gives a fighter the HP and the PP that it recovers in each round. */
    async apply_battle_recovery(fighter: Enemy | MainChar) {
        const show_recovery = async (msg: string) => {
            this.battle_menu.chars_status_window.update_chars_info();
            await this.battle_log.add(msg);
            await this.wait_for_key();
        };
        const recovered_hp = Math.min(fighter.hp_recovery, fighter.max_hp - fighter.current_hp);
        if (recovered_hp > 0) {
            fighter.current_hp += recovered_hp;
            await show_recovery(this.battle_log.get_recovery_message(recovered_hp, fighter));
        }
        const recovered_pp = Math.min(fighter.pp_recovery, fighter.max_pp - fighter.current_pp);
        if (recovered_pp > 0) {
            fighter.current_pp += recovered_pp;
            await show_recovery(this.battle_log.get_recovery_message(recovered_pp, fighter, true));
        }
    }

    /** Removes from everyone what only lasts until the end of the battle. */
    clear_effects() {
        [...this.allies_info, ...this.enemies_info].forEach(({instance: fighter}) => {
            fighter.effects
                .filter(effect => effect.effect_owner_instance instanceof Ability)
                .filter(effect => effect.type !== effect_types.PERMANENT_STATUS)
                .forEach(effect => fighter.remove_effect(effect));
            fighter.temporary_status.forEach(status => fighter.remove_temporary_status(status));
            fighter.paralyzed_by_effect = false;
            fighter.update_all();
        });
        this.on_going_effects = [];
    }

    async battle_phase_flee() {
        this.clear_effects();
        this.party_fled = true;
        this.unset_battle();
    }

    // Everyone gets equal experience with no division, but:
    // - Characters who do not participate get half;
    // - Downed characters get none.
    async battle_phase_end() {
        this.battle_stage.pause_players_update = false;
        this.battle_stage.set_update_factor(1);
        this.battle_stage.set_bg_default_position();
        await Promise.all([this.battle_stage.reset_chars_position(), this.battle_stage.set_stage_default_position()]);

        this.clear_effects();

        if (this.allies_defeated) {
            this.data.audio.stop_bgm();
            this.data.audio.set_bgm("fallen_heroes", true);
            this.battle_log.add(this.allies_info[0].instance.name + "' party has been defeated!");
        } else if (this.outcome === battle_outcomes.VICTORY) {
            this.data.audio.stop_bgm();
            this.data.audio.set_bgm("victory", true);
            this.battle_log.add(this.enemies_party_name + " has been defeated!");
            await this.wait_for_key();

            //calculates total exp gained
            const total_exp = _.sumBy(this.defeated_enemies, enemy => enemy.exp_reward);
            this.battle_log.add(`You got ${total_exp.toString()} experience points.`);
            await this.wait_for_key();

            for (let i = 0; i < this.allies_info.length; ++i) {
                const info = this.allies_info[i];
                const char = info.instance as MainChar;
                if (!char.is_downed()) {
                    //downed chars don't receive exp
                    //chars that not entered in battle, receive only hald exp
                    const change = char.add_exp(info.entered_in_battle ? total_exp : total_exp >> 1);

                    //check whether this char evolved
                    if (change.before.level !== change.after.level) {
                        this.data.audio.pause_bgm();
                        this.data.audio.play_se("misc/level_up", () => {
                            this.data.audio.resume_bgm();
                        });
                        this.battle_log.add(`${char.name} is now a level ${char.level} ${char.class.name}!`);
                        await this.wait_for_key();

                        const gained_abilities = _.difference(change.after.abilities, change.before.abilities);
                        for (let j = 0; j < gained_abilities.length; ++j) {
                            const ability = this.data.info.abilities_list[gained_abilities[j]];
                            if (!ability) {
                                this.data.logger.log_message(
                                    `The class '${char.class.key_name}' teaches '${gained_abilities[j]}', which is not registered.`
                                );
                                continue;
                            }
                            this.battle_log.add(`Mastered the ${char.class.name}'s ${ability.name}!`);
                            await this.wait_for_key();
                        }

                        for (let j = 0; j < change.before.stats.length; ++j) {
                            const stat = Object.keys(change.before.stats[j])[0];
                            const diff = change.after.stats[j][stat] - change.before.stats[j][stat];
                            if (diff !== 0) {
                                let stat_text;
                                switch (stat) {
                                    case main_stats.MAX_HP:
                                        stat_text = "Maximum HP";
                                        break;
                                    case main_stats.MAX_PP:
                                        stat_text = "Maximum PP";
                                        break;
                                    case main_stats.ATTACK:
                                        stat_text = "Attack";
                                        break;
                                    case main_stats.DEFENSE:
                                        stat_text = "Defense";
                                        break;
                                    case main_stats.AGILITY:
                                        stat_text = "Agility";
                                        break;
                                    case main_stats.LUCK:
                                        stat_text = "Luck";
                                        break;
                                }
                                this.battle_log.add(`${stat_text} rises by ${diff.toString()}!`);
                                await this.wait_for_key();
                            }
                        }
                    }
                }
            }

            //calculate total coins received
            const total_coins = _.sumBy(this.defeated_enemies, enemy => enemy.coins_reward);
            this.data.info.party_data.coins += total_coins;
            this.battle_log.add(`You got ${total_coins.toString()} coins.`);
            await this.wait_for_key();

            for (const enemy of this.defeated_enemies) {
                //receiving items as reward
                if (enemy.item_reward && Math.random() < enemy.item_reward_chance) {
                    const item = this.data.info.items_list[enemy.item_reward];
                    if (item !== undefined) {
                        if (MainChar.add_item_to_party(this.data.info.party_data, item, 1)) {
                            this.battle_log.add(`You got a ${item.name}.`);
                            await this.wait_for_key();
                        }
                    } else {
                        //debug purposes only
                        this.battle_log.add(`${enemy.item_reward} not registered...`);
                        await this.wait_for_key();
                    }
                }
            }
        }
        this.unset_battle();
    }

    unset_battle() {
        this.battle_finishing = true;
        this.data.map.resume(this.previous_map_state);
        this.battle_stage.unset_stage(
            () => {
                this.data.control_manager.reset();
                this.data.control_manager.detach_bindings(this.advance_log_control_key);

                this.battle_log.destroy();
                this.battle_menu.destroy_menu();
                this.target_window.destroy();
                this.animation_manager.destroy();

                if (this.allies_defeated) {
                    const hero = this.data.info.main_char_list[this.data.hero.key_name];
                    hero.current_hp = 1;
                    hero.remove_permanent_status(permanent_status.DOWNED);
                }

                if (this.before_fade_finish_callback) {
                    return this.before_fade_finish_callback(this.outcome);
                }
                return null;
            },
            () => {
                this.data.in_battle = false;
                this.data.battle_instance = undefined;
                this.game.physics.p2.resume();
                if (this.reset_previous_bgm && !this.allies_defeated) {
                    this.data.audio.set_bgm(this.previous_bgm, true);
                }
                if (this.finish_callback) {
                    this.finish_callback(this.outcome);
                }
            }
        );
    }
}
