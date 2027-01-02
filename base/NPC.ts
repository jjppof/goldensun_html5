import {GameEvent, game_event_origin} from "./game_events/GameEvent";
import {
    directions_angles,
    get_sqr_distance,
    get_tile_position,
    mount_collision_polygon,
    next_px_step,
    range_360,
    directions,
    get_centered_pos_in_px,
    promised_wait,
} from "./utils";
import {ControllableChar} from "./ControllableChar";
import {MapEntity} from "./MapEntity";
import {interaction_patterns} from "./game_events/GameEventManager";
import {Map} from "./Map";
import * as numbers from "./magic_numbers";
import * as _ from "lodash";
import {NPCSnapshot} from "./Snapshot";
import {GoldenSun} from "./GoldenSun";
import {ActionData} from "./SpriteBase";

export enum npc_movement_types {
    IDLE = "idle",
    RANDOM = "random",
    CUSTOM = "custom",
}

export enum npc_types {
    NORMAL = "normal",
    INN = "inn",
    SHOP = "shop",
    SPRITE = "sprite",
    HEALER = "healer",
}

/** An entry of npc_db.json. The properties set in the map override most of these ones. */
export type NPCData = {
    key_name: string;
    actions?: {[action_key: string]: ActionData};
    action_aliases?: {[alias: string]: string};
    initial_action?: string;
    interaction_pattern?: interaction_patterns;
    voice_key?: string;
    avatar?: string;
    anchor_x?: number;
    anchor_y?: number;
    scale_x?: number;
    scale_y?: number;
    ignore_world_map_scale?: boolean;
    no_shadow?: boolean;
    /** The image key name of the shadow. */
    shadow_key?: string;
    shadow_anchor_x?: number;
    shadow_anchor_y?: number;
    body_radius?: number;
    collision_body_bevel?: number;
    ignore_physics?: boolean;
    allow_physics_in_world_map?: boolean;
    talk_range?: number;
    walk_speed?: number;
    dash_speed?: number;
    climb_speed?: number;
    max_distance?: number;
    step_duration?: number;
    wait_duration?: number;
    base_step?: number;
    step_max_variation?: number;
    move_freely_in_event?: boolean;
};

/** The NPC class. */
export class NPC extends ControllableChar {
    private static readonly NPC_TALK_RANGE = 21;
    private static readonly MAX_DIR_GET_TRIES = 7;
    private static readonly STOP_MINIMAL_DISTANCE_SQR = 2 * 2;

    private _npc_type: npc_types;
    private _message: string;
    private _thought_message: string;
    private _back_interaction_message: string;
    private _allow_only_front_interaction: boolean;
    private _avatar: string;
    private _voice_key: string;
    private _talk_range: number;
    private _events: GameEvent[];
    private _shop_key: string;
    private _inn_key: string;
    private _healer_key: string;
    private no_shadow: boolean;
    private _ignore_world_map_scale: boolean;
    private _interaction_pattern: interaction_patterns;
    protected storage_keys: MapEntity["storage_keys"] & {
        movement_type?: string;
        move_freely_in_event?: string;
        interaction_pattern?: string;
    };
    private sprite_misc_db_key: string;
    private _ignore_physics: boolean;
    private _allow_physics_in_world_map: boolean;
    private _initial_x: number;
    private _initial_y: number;
    private _angle_direction: number;
    private _max_distance: number;
    private _step_duration: number;
    private _wait_duration: number;
    private _step_frame_counter: number;
    private _stepping: boolean;
    private _base_step: number;
    private _step_max_variation: number;
    private _step_destination: {x: number; y: number};
    private _allow_interaction_when_inactive: boolean;
    private _custom_movements: {
        position?: {
            x: number;
            y: number;
            is_px?: boolean;
            incremental?: boolean;
            dashing?: boolean;
            extra_speed?: number;
        };
        look_direction?: string;
        wait?: number;
        animation?: {
            animation: string;
            action: string;
            frame_rate: number;
            reset_before_start?: boolean;
            stop_char_on_finish?: boolean;
        };
    }[];
    private _next_custom_move_available: boolean;
    private _custom_move_index: number;
    private _custom_move_moving: boolean;
    private _loop_custom_move: boolean;
    private _custom_move_destination: {x: number; y: number};

    /** If true, this NPC will move freely while a game event is happening. */
    public move_freely_in_event: boolean;
    /** The type of movement of this NPC. Idle, random walk, or custom. */
    public movement_type: npc_movement_types;

    constructor(
        game: Phaser.Game,
        data: GoldenSun,
        key_name: string,
        label: string,
        map_index: number,
        active: boolean,
        initial_x: number,
        initial_y: number,
        storage_keys: NPC["storage_keys"],
        initial_action: string,
        initial_animation: string,
        enable_footsteps: boolean,
        walk_speed: number,
        dash_speed: number,
        climb_speed: number,
        npc_type: npc_types,
        movement_type: npc_movement_types,
        message: string,
        thought_message: string,
        back_interaction_message: string,
        allow_only_front_interaction: boolean,
        avatar: string,
        shop_key: string,
        inn_key: string,
        healer_key: string,
        base_collision_layer: number,
        talk_range: number,
        events_info: any[],
        no_shadow: boolean,
        ignore_world_map_scale: boolean,
        anchor_x: number,
        anchor_y: number,
        scale_x: number,
        scale_y: number,
        interaction_pattern: interaction_patterns,
        affected_by_reveal: boolean,
        sprite_misc_db_key: string,
        ignore_physics: boolean,
        allow_physics_in_world_map: boolean,
        body_radius: number,
        visible: boolean,
        voice_key: string,
        max_distance: number,
        step_duration: number,
        wait_duration: number,
        base_step: number,
        step_max_variation: number,
        move_freely_in_event: boolean,
        allow_interaction_when_inactive: boolean,
        after_psynergy_cast_events: {[psynergy_key: string]: any[]},
        force_char_stop_in_event: boolean,
        force_idle_action_in_event: boolean,
        custom_movement: NPC["_custom_movements"],
        loop_custom_move: boolean
    ) {
        super(
            game,
            data,
            {
                key_name: key_name,
                label: label,
                map_index: map_index,
                x: initial_x,
                y: initial_y,
                action: initial_action,
                animation: initial_animation,
                active: active,
                visible: visible,
                base_collision_layer: base_collision_layer,
                affected_by_reveal: affected_by_reveal,
                anchor_x: anchor_x,
                anchor_y: anchor_y,
                scale_x: scale_x,
                scale_y: scale_y,
                storage_keys: storage_keys,
            },
            enable_footsteps,
            walk_speed,
            dash_speed,
            climb_speed,
            true,
            force_char_stop_in_event,
            force_idle_action_in_event
        );
        this._npc_type = npc_type ?? npc_types.NORMAL;
        this.movement_type =
            this.get_stored_value(this.storage_keys.movement_type, movement_type) ?? npc_movement_types.IDLE;
        this._custom_movements = custom_movement ?? [];
        if (this.movement_type === npc_movement_types.CUSTOM && !this._custom_movements.length) {
            this.movement_type = npc_movement_types.IDLE;
        }
        this.move_freely_in_event =
            this.get_stored_value(this.storage_keys.move_freely_in_event, move_freely_in_event) ?? false;
        this._message = message ?? "";
        this._thought_message = thought_message ?? "";
        this._back_interaction_message = back_interaction_message ?? "";
        this._allow_only_front_interaction = allow_only_front_interaction ?? false;
        this._avatar = avatar ?? null;
        this._voice_key = voice_key ?? "";
        this._shop_key = shop_key;
        this._inn_key = inn_key;
        this._healer_key = healer_key;
        this._talk_range = talk_range ?? NPC.NPC_TALK_RANGE;
        this.no_shadow = no_shadow ?? false;
        this._ignore_world_map_scale = ignore_world_map_scale ?? false;
        this._interaction_pattern =
            this.get_stored_value(this.storage_keys.interaction_pattern, interaction_pattern) ??
            interaction_patterns.NO_INTERACTION;
        this._ignore_physics = ignore_physics ?? false;
        this._allow_physics_in_world_map = allow_physics_in_world_map ?? false;
        this._body_radius = body_radius ?? 0;
        this._events = [];
        this.set_events(events_info ?? [], after_psynergy_cast_events);
        this.sprite_misc_db_key = sprite_misc_db_key;
        this._max_distance = max_distance;
        this._step_duration = step_duration;
        this._wait_duration = wait_duration ?? this._step_duration;
        this._step_frame_counter = 0;
        this._stepping = false;
        this._base_step = base_step;
        this._step_max_variation = step_max_variation;
        this._allow_interaction_when_inactive = allow_interaction_when_inactive ?? false;
        this._next_custom_move_available = true;
        this._custom_move_index = 0;
        this._custom_move_moving = false;
        this._custom_move_destination = {x: 0, y: 0};
        this._loop_custom_move = loop_custom_move ?? true;
    }

    /** The list of GameEvents related to this NPC. */
    get events() {
        return this._events;
    }
    /** The default interaction message of this NPC. */
    get message() {
        return this._message;
    }
    /** The default interaction message by using Mind Read of this NPC. */
    get thought_message() {
        return this._thought_message;
    }
    /** The message to be displayed if interacting from the back. */
    get back_interaction_message() {
        return this._back_interaction_message;
    }
    /** If true, the hero will only be able to interact with this NPC when he's on the front of it. */
    get allow_only_front_interaction() {
        return this._allow_only_front_interaction;
    }
    /** The avatar key of this NPC. */
    get avatar() {
        return this._avatar;
    }
    /** The voicec sound key of this NPC. */
    get voice_key() {
        return this._voice_key;
    }
    /** The type of interaction that this NPC provides when interacting with the hero. */
    get interaction_pattern() {
        return this._interaction_pattern;
    }
    /** The interaction range factor. Determines how far the hero need to be at least to start an interaction. */
    get talk_range() {
        return this._talk_range;
    }
    /** If true, this NPC scale won't change when it's in World Map. */
    get ignore_world_map_scale() {
        return this._ignore_world_map_scale;
    }
    /** The type of this NPC. */
    get npc_type() {
        return this._npc_type;
    }
    /** If it's a shop NPC, returns the key of the shop that it owns. */
    get shop_key() {
        return this._shop_key;
    }
    /** If it's a Inn NPC, returns the key of the inn that it owns. */
    get inn_key() {
        return this._inn_key;
    }
    /** If it's a Healer NPC, returns the key of the healer establishment that it owns. */
    get healer_key() {
        return this._healer_key;
    }
    /** If true, the hero will be allowed to interact with this NPC even if it's inactive. */
    get allow_interaction_when_inactive() {
        return this._allow_interaction_when_inactive;
    }
    /** If true, this NPC won't have collision body. */
    get ignore_physics() {
        return this._ignore_physics;
    }

    /** If true, this NPC will have a body when in World Map mode. */
    get allow_physics_in_world_map() {
        return this._allow_physics_in_world_map;
    }

    /**
     * Updates this NPC properties according to current storage values.
     */
    check_storage_keys() {
        super.check_storage_keys();
        this.update_from_storage(this.storage_keys.movement_type, this.movement_type, movement_type => {
            this.movement_type = movement_type;
        });
        this.update_from_storage(this.storage_keys.interaction_pattern, this.interaction_pattern, pattern => {
            this._interaction_pattern = pattern;
        });
        this.update_from_storage(this.storage_keys.move_freely_in_event, this.move_freely_in_event, move_freely => {
            this.move_freely_in_event = move_freely;
        });
    }

    /**
     * Gets the storage key name associated to a given NPC property.
     * @param property the property name that you want to get the storage key.
     * @returns returns the storage key name for the given property.
     */
    get_associated_storage_key(property: keyof NPC["storage_keys"]) {
        return this.storage_keys[property];
    }

    /**
     * Initialize the Game Events related to this NPC.
     * @param events_info the events info json.
     * @param after_psynergy_cast_events the after psynergy cast events info json.
     */
    private set_events(events_info: any[], after_psynergy_cast_events: {[psynergy_key: string]: any[]}) {
        for (let i = 0; i < events_info.length; ++i) {
            const event = this.data.game_event_manager.get_event_instance(events_info[i], game_event_origin.NPC, this);
            this.events.push(event);
        }
        for (let psynergy_key in after_psynergy_cast_events) {
            this.create_psynergy_events(
                this.after_psynergy_cast_events,
                psynergy_key,
                after_psynergy_cast_events[psynergy_key],
                game_event_origin.NPC_PSYNERGY
            );
        }
    }

    /**
     * Changes the collision layer of this NPC.
     * @param destination_collision_layer the desitination collision layer index.
     * @param update_on_map whether you want this modification to propagate to map structure.
     */
    change_collision_layer(destination_collision_layer: number, update_on_map: boolean = true) {
        this.move_to_collision_layer(
            this.data.collision.npc_collision_groups,
            destination_collision_layer,
            update_on_map
        );
    }

    /**
     * Updates the tile positions.
     */
    update_tile_position(update_on_map: boolean = true) {
        const new_x_pos = get_tile_position(this.x, this.data.map.tile_width);
        const new_y_pos = get_tile_position(this.y, this.data.map.tile_height);
        if (this.tile_x_pos === new_x_pos && this.tile_y_pos === new_y_pos) {
            return;
        }
        this.set_tile_and_layer(new_x_pos, new_y_pos, this.base_collision_layer, update_on_map);
    }

    /**
     * Updates this NPC initial position.
     * @param x the x pos in px.
     * @param y the y pos in px.
     */
    update_initial_position(x: number, y: number) {
        this._initial_x = x;
        this._initial_y = y;
    }

    /**
     * The main update function of this NPC.
     */
    update() {
        if (!this.active) {
            return;
        }
        if (this.movement_type === npc_movement_types.IDLE) {
            this.stop_char(false);
        } else if (this.movement_type === npc_movement_types.RANDOM) {
            this.execute_random_walk();
        } else if (this.movement_type === npc_movement_types.CUSTOM) {
            this.execute_custom_moves();
        }
        this.update_shadow();
        this.update_tile_position();
        this.update_sweat_drops_position();
    }

    /**
     * Do all the necessary steps to execute a list of custom moves.
     * Types of custom moves: move to position, face direction, wait and animation.
     */
    private execute_custom_moves() {
        if (!this._next_custom_move_available) {
            if (this._custom_move_moving) {
                if (!this.set_speed_factors()) {
                    this.stop_char(true);
                } else {
                    this.choose_direction_by_speed();
                    this.set_direction();
                    this.choose_action_based_on_char_state();
                    this.calculate_speed();
                    this.apply_speed();
                    this.play_current_action(true);
                    if (
                        get_sqr_distance(
                            this.x,
                            this._custom_move_destination.x,
                            this.y,
                            this._custom_move_destination.y
                        ) < NPC.STOP_MINIMAL_DISTANCE_SQR
                    ) {
                        this.stop_char(true);
                        this.increase_extra_speed(
                            -(this._custom_movements[this._custom_move_index].position.extra_speed ?? 0)
                        );
                        this._next_custom_move_available = true;
                        ++this._custom_move_index;
                        this._custom_move_moving = false;
                    }
                }
            }
            return;
        }
        if (this._custom_move_index === this._custom_movements.length) {
            if (!this._loop_custom_move) {
                this.movement_type = npc_movement_types.IDLE;
                return;
            }
            this._custom_move_index = 0;
        }
        this._next_custom_move_available = false;
        const move = this._custom_movements[this._custom_move_index];
        if (move.position) {
            let x = move.position.is_px
                ? move.position.x
                : get_centered_pos_in_px(move.position.x, this.data.map.tile_width);
            if (move.position.incremental) {
                x += this.x;
            }
            let y = move.position.is_px
                ? move.position.y
                : get_centered_pos_in_px(move.position.y, this.data.map.tile_height);
            if (move.position.incremental) {
                y += this.y;
            }
            this._custom_move_destination.x = x;
            this._custom_move_destination.y = y;
            const speed_vector = new Phaser.Point(x - this.x, y - this.y).normalize();
            this.force_diagonal_speed.x = speed_vector.x;
            this.force_diagonal_speed.y = speed_vector.y;
            this._angle_direction = Math.atan2(speed_vector.y, speed_vector.x);
            this._custom_move_moving = true;
            this.dashing = move.position.dashing ?? false;
            this.increase_extra_speed(move.position.extra_speed ?? 0);
        } else if (move.look_direction) {
            const direction = directions[move.look_direction];
            this.face_direction(direction).then(() => {
                this._next_custom_move_available = true;
                ++this._custom_move_index;
            });
        } else if (move.animation) {
            if (move.animation.animation in directions) {
                this.set_direction(directions[move.animation.animation]);
            }
            const anim = this.play(
                move.animation.action,
                move.animation.animation,
                true,
                move.animation.frame_rate,
                false,
                move.animation.reset_before_start
            );
            anim.onComplete.addOnce(() => {
                if (move.animation.stop_char_on_finish) {
                    this.stop_char(true);
                }
                this._next_custom_move_available = true;
                ++this._custom_move_index;
            });
        } else if (move.wait) {
            promised_wait(this.game, move.wait, () => {
                this._next_custom_move_available = true;
                ++this._custom_move_index;
            });
        }
    }

    /**
     * Do all the necessary steps to execute a random walk.
     */
    private execute_random_walk() {
        if (this._stepping && this._step_frame_counter < this._step_duration) {
            if (!this.set_speed_factors()) {
                this._step_frame_counter = this._step_duration;
            } else {
                this.choose_direction_by_speed();
                this.set_direction();
                this.choose_action_based_on_char_state();
                this.calculate_speed();
                this.apply_speed();
                this.play_current_action(true);
                if (
                    get_sqr_distance(this.x, this._step_destination.x, this.y, this._step_destination.y) <
                    NPC.STOP_MINIMAL_DISTANCE_SQR
                ) {
                    this._step_frame_counter = this._step_duration;
                }
            }
        } else if (!this._stepping && this._step_frame_counter < this._wait_duration) {
            this.stop_char(true);
        } else if (this._step_frame_counter >= (this._stepping ? this._step_duration : this._wait_duration)) {
            this._stepping = !this._stepping;
            if (this._stepping) {
                if (!this.update_random_walk()) {
                    this._stepping = false;
                }
            }
            this._step_frame_counter = 0;
        }
        this._step_frame_counter += 1;
    }

    /**
     * Sets the x-y speed values that this NPC is going to be using to move.
     * It's important to have NPC._angle_direction set for correct checking.
     * @returns Returns true if the speed values were set. Going towards a collision direction is not acceptable, then returns false.
     */
    private set_speed_factors() {
        for (let i = 0; i < this.game.physics.p2.world.narrowphase.contactEquations.length; ++i) {
            const contact = this.game.physics.p2.world.narrowphase.contactEquations[i];
            if (contact.bodyB === this.body.data && contact.bodyA === this.data.hero.body.data) {
                const normal = contact.normalA;
                const collision_angle = range_360(Math.atan2(normal[1], normal[0]));
                if (
                    this._angle_direction > collision_angle - numbers.degree90 &&
                    this._angle_direction < collision_angle + numbers.degree90
                ) {
                    //going towards the collision direction is not acceptable.
                    return false;
                }
            }
        }
        this.current_speed.x = this.force_diagonal_speed.x;
        this.current_speed.y = this.force_diagonal_speed.y;
        return true;
    }

    /**
     * Tries to find a direction for this NPC to move in the random walk.
     * @param flip_direction If true, this function will try to find directions in the opposite direction.
     * @returns Returns true if a direction to move was found.
     */
    private update_random_walk(flip_direction: boolean = false): boolean {
        if (
            flip_direction ||
            get_sqr_distance(this.x, this._initial_x, this.y, this._initial_y) <= Math.pow(this._max_distance, 2)
        ) {
            for (let tries = 0; tries < NPC.MAX_DIR_GET_TRIES; ++tries) {
                const step_size = this._base_step + _.random(this._step_max_variation);
                let desired_direction;
                const r1 = (Math.random() * numbers.degree360) / 4;
                const r2 = (Math.random() * numbers.degree360) / 4;
                if (flip_direction) {
                    desired_direction = this._angle_direction + Math.PI + r1 - r2;
                } else {
                    desired_direction = this._angle_direction + r1 - r2;
                }
                const next_pos: {x: number; y: number} = next_px_step(this.x, this.y, step_size, desired_direction);

                const wall_avoiding_dist = _.mean([this.data.map.tile_width, this.data.map.tile_height]) / 2;

                const surrounding_constraints = [
                    {direction: desired_direction, step_size: step_size},
                    {direction: desired_direction, step_size: step_size + wall_avoiding_dist},
                    ...(flip_direction
                        ? []
                        : [{direction: desired_direction + numbers.degree45, step_size: step_size}]),
                    ...(flip_direction
                        ? []
                        : [{direction: desired_direction - numbers.degree45, step_size: step_size}]),
                ];

                surrounding_tests: {
                    for (let i = 0; i < surrounding_constraints.length; ++i) {
                        const constraint = surrounding_constraints[i];
                        const test_pos: {x: number; y: number} = next_px_step(
                            this.x,
                            this.y,
                            constraint.step_size,
                            constraint.direction
                        );
                        const test_pos_x_tile = get_tile_position(test_pos.x, this.data.map.tile_width);
                        const test_pos_y_tile = get_tile_position(test_pos.y, this.data.map.tile_height);
                        if (this.is_pos_colliding(test_pos_x_tile, test_pos_y_tile)) {
                            break surrounding_tests;
                        }
                    }
                    if (
                        get_sqr_distance(next_pos.x, this._initial_x, next_pos.y, this._initial_y) >
                        Math.pow(this._max_distance, 2)
                    ) {
                        break surrounding_tests;
                    }

                    this._step_destination = next_pos;
                    this._angle_direction = range_360(desired_direction);
                    const speed_vector = new Phaser.Point(next_pos.x - this.x, next_pos.y - this.y).normalize();
                    this.force_diagonal_speed.x = speed_vector.x;
                    this.force_diagonal_speed.y = speed_vector.y;
                    return true;
                }
            }
        }
        if (!flip_direction) {
            const dir_found = this.update_random_walk(true);
            if (!dir_found) {
                this._angle_direction = range_360(this._angle_direction + Math.PI);
            }
            return dir_found;
        }
        return false;
    }

    /**
     * Tests whether this NPC would collide in a given position.
     * @param tile_x_pos the tile x position.
     * @param tile_y_pos the tile y position.
     * @returns returns true if the NPC is going to collide.
     */
    is_pos_colliding(tile_x_pos: number, tile_y_pos: number) {
        if (this.data.map.is_tile_blocked(tile_x_pos, tile_y_pos, this.base_collision_layer)) {
            return true;
        }
        const instances_in_tile = this.data.map.get_tile_bodies(tile_x_pos, tile_y_pos);
        if (instances_in_tile.length && !instances_in_tile.includes(this)) {
            return true;
        }
        return tile_x_pos === this.data.hero.tile_x_pos && tile_y_pos === this.data.hero.tile_y_pos;
    }

    /**
     * Initializes this NPC.
     * @param map the map that's being mounted.
     * @param snapshot_info the snapshot data of this npc.
     * @param custom_pos an initial custom position for this npc in px.
     */
    init_npc(map: Map, snapshot_info?: NPCSnapshot, custom_pos?: {x?: number; y?: number}) {
        const npc_db = this.data.dbs.npc_db[this.key_name];
        const npc_sprite_info =
            this.sprite_misc_db_key !== undefined
                ? this.data.info.misc_sprite_base_list[this.sprite_misc_db_key]
                : this.data.info.npcs_sprite_base_list[this.key_name];
        if (!this.no_shadow) {
            this.set_shadow(this.data.middlelayer_group, {
                key_name: npc_db.shadow_key,
                shadow_anchor_x: npc_db.shadow_anchor_x,
                shadow_anchor_y: npc_db.shadow_anchor_y,
            });
            this.shadow_following = this.snapshot_info?.shadow_following ?? this.shadow_following;
            if (!this.shadow_following) {
                this.shadow.x = this.snapshot_info?.shadow.x ?? this.shadow.x;
                this.shadow.y = this.snapshot_info?.shadow.y ?? this.shadow.y;
            }
        }
        this.set_sprite(
            this.data.middlelayer_group,
            npc_sprite_info,
            this.base_collision_layer,
            map,
            this.anchor_x ?? npc_db.anchor_x,
            this.anchor_y ?? npc_db.anchor_y,
            this.scale_x ?? npc_db.scale_x,
            this.scale_y ?? npc_db.scale_y,
            custom_pos?.x ?? snapshot_info?.position.x_px,
            custom_pos?.y ?? snapshot_info?.position.y_px
        );
        this._initial_x = this.sprite.x;
        this._initial_y = this.sprite.y;
        this._angle_direction = directions_angles[this.current_direction];
        if (this.ignore_world_map_scale) {
            this.sprite.scale.setTo(1, 1);
            if (this.shadow) {
                this.shadow.scale.setTo(1, 1);
            }
        }
        if (!this.initially_visible) {
            this.sprite.visible = false;
            if (this.shadow) {
                this.shadow.visible = false;
            }
        }
        this.sprite.is_npc = true;
        this.restore_sprite();
        this.update_shadow();
    }

    /**
     * Initializes the collision body of this NPC.
     */
    config_body() {
        if (this.ignore_physics || (this.snapshot_info && !this.snapshot_info.body_in_map)) {
            return;
        }
        this.game.physics.p2.enable(this.sprite, false);
        //Important to be after the previous command
        if (this.data.dbs.npc_db[this.key_name].anchor_x !== undefined) {
            this.sprite.anchor.x = this.data.dbs.npc_db[this.key_name].anchor_x;
        } else {
            this.reset_anchor("x");
        }
        if (this.data.dbs.npc_db[this.key_name].anchor_y !== undefined) {
            this.sprite.anchor.y = this.data.dbs.npc_db[this.key_name].anchor_y;
        } else {
            this.reset_anchor("y");
        }
        this.sprite.body.clearShapes();
        if (this.data.map.is_world_map) {
            this.sprite.body.setCircle(this.body_radius, 0, 0);
        } else {
            const width = this.body_radius << 1;
            const polygon = mount_collision_polygon(
                width,
                -(width >> 1),
                this.data.dbs.npc_db[this.key_name].collision_body_bevel
            );
            this.sprite.body.addPolygon(
                {
                    optimalDecomp: false,
                    skipSimpleCheck: true,
                    removeCollinearPoints: false,
                },
                polygon
            );
        }
        if (this.active) {
            this.sprite.body.setCollisionGroup(this.data.collision.npc_collision_groups[this.base_collision_layer]);
        }
        this.sprite.body.damping = 0;
        this.sprite.body.angularDamping = 0;
        this.sprite.body.inertia = 0;
        this.sprite.body.setZeroRotation();
        this.sprite.body.fixedRotation = true;
        this.sprite.body.mass = 1;
        this.sprite.body.static = true;
        this.sprite.body.collides(this.data.collision.hero_collision_group);
        this._shapes_collision_active = this.snapshot_info?.shapes_collision_active ?? true;
        if (!this.shapes_collision_active) {
            this.toggle_collision(false);
        }
    }

    /**
     * Unsets this NPC.
     */
    unset() {
        super.unset();
        if (this.footsteps) {
            this.footsteps.destroy();
        }
        this.destroy_emoticon();
        this.unset_push_timer();
        this._events.forEach(event => event?.destroy());
        this.look_target = null;
    }
}
