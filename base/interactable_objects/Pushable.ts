import * as numbers from "../magic_numbers";
import {event_types, IntegerPairKey} from "../tile_events/TileEvent";
import {directions, reverse_directions, base_actions, get_centered_pos_in_px, get_front_position} from "../utils";
import {InteractableObjects} from "./InteractableObjects";
import {SnapshotData} from "../Snapshot";
import {GoldenSun} from "../GoldenSun";
import {ControllableChar} from "../ControllableChar";
import {storage_types} from "../Storage";
import {GameEvent, game_event_origin} from "../game_events/GameEvent";

/**
 * An interactable object that can be pushed by a ControllableChar.
 */
export class Pushable extends InteractableObjects {
    private static readonly DUST_COUNT = 7;
    private static readonly DUST_RADIUS = 18;
    private static readonly PUSH_SHIFT = 16;
    private static readonly DUST_KEY = "dust";
    private static readonly DUST_ANIM_KEY = "spread";
    private static readonly PILLAR_IN_THE_WATER_ANCHOR_Y = 1.1;

    private dock_tile_position: {
        x: number;
        y: number;
        collision_layer: number;
    };
    private _after_push_events: GameEvent[];
    private _docked: boolean;

    constructor(
        game: Phaser.Game,
        data: GoldenSun,
        key_name: string,
        map_index: number,
        x: number,
        y: number,
        storage_keys: InteractableObjects["storage_keys"],
        allowed_tiles: Parameters<InteractableObjects["parse_allowed_tiles"]>[0],
        base_collision_layer: number,
        not_allowed_tiles: InteractableObjects["not_allowed_tiles"],
        object_drop_tiles: InteractableObjects["_object_drop_tiles"],
        anchor_x: number,
        anchor_y: number,
        scale_x: number,
        scale_y: number,
        block_climb_collision_layer_shift: number,
        events_info: InteractableObjects["tile_events_info"],
        enable: boolean,
        entangled_by_bush: boolean,
        toggle_enable_events: {event: any; on_enable: boolean}[],
        label: string,
        allow_jumping_over_it: boolean,
        allow_jumping_through_it: boolean,
        psynergies_info: InteractableObjects["_psynergies_info"],
        has_shadow: boolean,
        animation: string,
        action: string,
        snapshot_info: SnapshotData["map_data"]["interactable_objects"][0],
        affected_by_reveal: boolean,
        active: boolean,
        visible: boolean
    ) {
        super(
            game,
            data,
            key_name,
            map_index,
            x,
            y,
            storage_keys,
            allowed_tiles,
            base_collision_layer,
            not_allowed_tiles,
            object_drop_tiles,
            anchor_x,
            anchor_y,
            scale_x,
            scale_y,
            block_climb_collision_layer_shift,
            events_info,
            enable,
            entangled_by_bush,
            toggle_enable_events,
            label,
            allow_jumping_over_it,
            allow_jumping_through_it,
            psynergies_info,
            has_shadow,
            animation,
            action,
            snapshot_info,
            affected_by_reveal,
            active,
            visible
        );
        this._pushable = true;
        this.dock_tile_position = null;
        this._after_push_events = [];
        this._docked = this.snapshot_info?.state_by_type.pushable?.docked ?? false;
    }

    /** Whether this pushable is docked or not. */
    get docked() {
        return this._docked;
    }

    /**
     * Initializes the pushable. Must be called just after instantiation.
     * @param dock_tile_position object containing docking info.
     * @param after_push_events array of game events to be fired after push.
     */
    initialize_pushable(dock_tile_position: Pushable["dock_tile_position"], after_push_events: any[]) {
        this.dock_tile_position = dock_tile_position ?? null;
        after_push_events = after_push_events ?? [];
        after_push_events.forEach(event_info => {
            this._after_push_events.push(
                this.data.game_event_manager.get_event_instance(
                    event_info,
                    game_event_origin.INTERACTABLE_OBJECT_PUSH,
                    this
                )
            );
        });
    }

    /**
     * Checks if a given char is trying to push this interactable object, if it's trying, starts
     * the push process.
     * @param char the char that is trying to push this pushable interactable object.
     * @returns returns whether the char is trying to push or not.
     */
    check_and_start_push(char: ControllableChar) {
        if (
            [base_actions.WALK, base_actions.DASH].includes(char.current_action as base_actions) &&
            this.data.map.collision_layer === this.base_collision_layer &&
            !this.check_if_trying_to_climb(char)
        ) {
            char.trying_to_push = true;
            if (char.push_timer === null) {
                char.set_trying_to_push_direction(char.current_direction);
                const item_position = this.get_current_position();
                const front_pos = get_front_position(
                    item_position.x,
                    item_position.y,
                    char.trying_to_push_direction,
                    false
                );
                if (this.position_allowed(front_pos.x, front_pos.y)) {
                    char.set_push_timer(() => {
                        if (!this.data.main_menu.open && !this.data.save_menu.open) {
                            this.normal_push(char);
                        }
                        char.trying_to_push = false;
                        char.unset_push_timer();
                    });
                }
            }
        }
        return char.trying_to_push;
    }

    /**
     * Checks if a given char is trying to climb this interactable object, if it's trying, starts
     * the climb process.
     * @param char the char that is trying to climb this climbable interactable object.
     * @returns returns whether the char is trying to climb or not.
     */
    check_if_trying_to_climb(char: ControllableChar) {
        if (char.is_npc) {
            return false;
        }

        const pos_key = IntegerPairKey.get_key(char.tile_x_pos, char.tile_y_pos);
        const events = this.data.map.events[pos_key];

        if (!events) return false;

        for (let i = 0; i < events.length; ++i) {
            const event = events[i];
            if (
                event.type === event_types.CLIMB &&
                event.is_active_at_direction(char.current_direction) &&
                event.activation_collision_layers.has(this.data.map.collision_layer)
            ) {
                return true;
            }
        }
        return false;
    }

    /**
     * Starts a manual push in which the char manually push it.
     * @param char the char that is pushing this controllable object.
     */
    normal_push(char: ControllableChar) {
        if (
            char.trying_to_push &&
            (char.trying_to_push_direction & 1) === 0 &&
            char.trying_to_push_direction === char.current_direction &&
            !char.in_action() &&
            char.stop_by_colliding &&
            !this.docked
        ) {
            this.fire_push_movement(char, () => {
                this._after_push_events.forEach(e => e.fire());
            });
        }
    }

    /**
     * Starts the push process in which only this interactable object move.
     * @param char the char that is pushing this controllable object.
     * @param before_move before moving this interactable object callback.
     * @param push_end after moving this interactable object callback.
     * @param enable_physics_at_end whether you want to enable p2 physics at the end of the process or not.
     * @param on_push_update the callback that is called while the push is happening.
     */
    target_only_push(
        char: ControllableChar,
        before_move: (x_shift: number, y_shift: number) => void,
        push_end: () => void,
        enable_physics_at_end = true,
        on_push_update?: () => void
    ) {
        this.fire_push_movement(char, push_end, before_move, true, enable_physics_at_end, on_push_update);
    }

    /**
     * The main push related method. This actually executes the push process.
     * @param char the char that is pushing this controllable object.
     * @param push_end after moving this interactable object callback.
     * @param before_move before moving this interactable object callback.
     * @param target_only if true, only this interactable object will move. False means physical move.
     * @param enable_physics_at_end whether you want to enable p2 physics at the end of the process or not.
     * @param on_push_update the callback that is called while the push is happening.
     */
    fire_push_movement(
        char: ControllableChar,
        push_end?: () => void,
        before_move?: (x_shift: number, y_shift: number) => void,
        target_only = false,
        enable_physics_at_end = true,
        on_push_update?: () => void
    ) {
        let expected_position;
        if (!target_only) {
            const positive_limit = char.sprite.x + (-this.sprite.y - this.sprite.x);
            const negative_limit = -char.sprite.x + (-this.sprite.y + this.sprite.x);
            if (-char.sprite.y >= positive_limit && -char.sprite.y >= negative_limit) {
                expected_position = directions.down;
            } else if (-char.sprite.y <= positive_limit && -char.sprite.y >= negative_limit) {
                expected_position = directions.left;
            } else if (-char.sprite.y <= positive_limit && -char.sprite.y <= negative_limit) {
                expected_position = directions.up;
            } else if (-char.sprite.y >= positive_limit && -char.sprite.y <= negative_limit) {
                expected_position = directions.right;
            }
        }
        if (target_only || expected_position === char.trying_to_push_direction) {
            if (!target_only) {
                char.pushing = true;
                this.data.audio.play_se("actions/push");
                char.change_action(base_actions.PUSH, true);
            } else {
                this.data.audio.play_se("menu/positive_4");
            }
            char.toggle_collision(false);
            this.toggle_collision(false);
            let tween_x = 0,
                tween_y = 0;
            let event_shift_x = 0,
                event_shift_y = 0;
            switch (char.trying_to_push_direction) {
                case directions.up:
                    event_shift_y = -1;
                    tween_y = -Pushable.PUSH_SHIFT;
                    break;
                case directions.down:
                    event_shift_y = 1;
                    tween_y = Pushable.PUSH_SHIFT;
                    break;
                case directions.left:
                    event_shift_x = -1;
                    tween_x = -Pushable.PUSH_SHIFT;
                    break;
                case directions.right:
                    event_shift_x = 1;
                    tween_x = Pushable.PUSH_SHIFT;
                    break;
            }

            this.shift_events_and_check_collision(event_shift_x, event_shift_y);

            const prev_x = this.tile_x_pos;
            const prev_y = this.tile_y_pos;
            this.set_tile_position({
                x: prev_x + event_shift_x,
                y: prev_y + event_shift_y,
            });

            if (before_move !== undefined) {
                before_move(tween_x, tween_y);
            }

            if (this.blocking_stair_block) {
                this.blocking_stair_block.x += tween_x;
                this.blocking_stair_block.y += tween_y;
            }

            const sprites = [this.sprite.body];
            if (!target_only) {
                sprites.push(...[char.shadow, char.sprite.body]);
            }
            const promises = [];
            let pillar_into_the_water = false;
            for (let i = 0; i < sprites.length; ++i) {
                const body = sprites[i];
                let dest_x = body.x + tween_x;
                let dest_y = body.y + tween_y;
                if (body === char.shadow || body === char.sprite.body) {
                    if (tween_x === 0) {
                        dest_x = this.data.map.tile_width * (prev_x + event_shift_x + 0.5);
                    } else if (tween_y === 0) {
                        dest_y = this.data.map.tile_height * (prev_y + event_shift_y + 0.5);
                    }
                }
                let promise_resolve: () => void;
                promises.push(new Promise<void>(resolve => (promise_resolve = resolve)));
                const this_tween = this.game.add.tween(body).to(
                    {
                        x: dest_x,
                        y: dest_y,
                    },
                    numbers.PUSH_TIME,
                    Phaser.Easing.Linear.None,
                    true
                );
                if (on_push_update) {
                    this_tween.onUpdateCallback(on_push_update);
                }
                this_tween.onComplete.addOnce(() => {
                    let drop_found = false;
                    if (i === sprites.length - 1) {
                        this.object_drop_tiles.forEach(drop_tile => {
                            if (drop_tile.x === this.tile_x_pos && drop_tile.y === this.tile_y_pos) {
                                drop_found = true;
                                let dest_y_shift_px = (drop_tile.dest_y - this.tile_y_pos) * this.data.map.tile_height;
                                if (drop_tile.water_animation) {
                                    dest_y_shift_px -= this.data.map.tile_height;
                                }
                                this.game.add
                                    .tween(this.sprite.body)
                                    .to(
                                        {
                                            y: this.sprite.body.y + dest_y_shift_px,
                                        },
                                        drop_tile.animation_duration,
                                        Phaser.Easing.Quadratic.In,
                                        true
                                    )
                                    .onComplete.addOnce(() => {
                                        this.change_collision_layer(drop_tile.destination_collision_layer);
                                        this.shift_events_and_check_collision(0, drop_tile.dest_y - this.tile_y_pos);
                                        this.set_tile_position({y: drop_tile.dest_y});
                                        if (drop_tile.dust_animation || drop_tile.water_animation) {
                                            char.change_action(base_actions.IDLE);
                                            char.play(char.current_action, reverse_directions[char.current_direction]);
                                            if (drop_tile.dust_animation) {
                                                this.data.audio.play_se("misc/rock_drop");
                                                this.dust_animation(promise_resolve);
                                            } else {
                                                this.data.audio.play_se("misc/fall_into_water");
                                                const anim = this.play("pillar_fall_into_water");
                                                anim.onComplete.addOnce(() => {
                                                    if (this.storage_keys?.animation) {
                                                        this.data.storage.set(
                                                            this.storage_keys.animation,
                                                            "pillar_in_the_water"
                                                        );
                                                    }
                                                    pillar_into_the_water = true;
                                                    this.play("pillar_in_the_water");
                                                    promise_resolve();
                                                });
                                            }
                                        } else {
                                            promise_resolve();
                                        }
                                    });
                                if (drop_tile.water_animation) {
                                    this.game.add
                                        .tween(this.sprite.anchor)
                                        .to(
                                            {
                                                y: Pushable.PILLAR_IN_THE_WATER_ANCHOR_Y,
                                            },
                                            drop_tile.animation_duration,
                                            Phaser.Easing.Quadratic.In,
                                            true
                                        )
                                        .onComplete.addOnce(() => {
                                            this.anchor_y = Pushable.PILLAR_IN_THE_WATER_ANCHOR_Y;
                                        });
                                }
                                return;
                            }
                        });
                    }
                    if (!drop_found) {
                        promise_resolve();
                    }
                });
            }
            Promise.all(promises).then(() => {
                char.pushing = false;

                if (this.dock_tile_position && this.storage_keys.position && this.storage_keys.base_collision_layer) {
                    if (
                        this.tile_x_pos === this.dock_tile_position.x &&
                        this.tile_y_pos === this.dock_tile_position.y &&
                        this.base_collision_layer === this.dock_tile_position.collision_layer
                    ) {
                        this.data.storage.set(this.storage_keys.position, {
                            x: this.tile_x_pos,
                            y: this.tile_y_pos,
                        });
                        this.data.storage.set(this.storage_keys.base_collision_layer, this.base_collision_layer);
                        this._docked = true;
                        if (pillar_into_the_water) {
                            let storage_key_anchor = this.storage_keys?.anchor;
                            const value_anchor = {
                                x: this.sprite.anchor.x,
                                y: this.sprite.anchor.y,
                            };
                            if (storage_key_anchor) {
                                this.data.storage.set(storage_key_anchor, value_anchor);
                            } else {
                                storage_key_anchor = this.create_engine_storage_key("anchor");
                                this.data.storage.add(storage_key_anchor, storage_types.POSITION, value_anchor, true);
                                this.data.map.set_internal_storage_key(
                                    false,
                                    "anchor",
                                    storage_key_anchor,
                                    this.map_index
                                );
                                this.storage_keys.anchor = storage_key_anchor;
                            }
                            let storage_key_position_px = this.storage_keys?.position_px;
                            const value_position_px = {
                                x: this.sprite.x,
                                y: this.sprite.y,
                            };
                            if (storage_key_position_px) {
                                this.data.storage.set(storage_key_position_px, value_position_px);
                            } else {
                                storage_key_position_px = this.create_engine_storage_key("position_px");
                                this.data.storage.add(
                                    storage_key_position_px,
                                    storage_types.POSITION,
                                    value_position_px,
                                    true
                                );
                                this.data.map.set_internal_storage_key(
                                    false,
                                    "position_px",
                                    storage_key_position_px,
                                    this.map_index
                                );
                                this.storage_keys.position_px = storage_key_position_px;
                            }
                        }
                    }
                }

                if (enable_physics_at_end) {
                    char.toggle_collision(true);
                    this.toggle_collision(true);
                }
                if (push_end !== undefined) {
                    push_end();
                }
            });
        }
    }

    /**
     * Shift related events to this IO and also set according collision
     * in tiles in the case of jump events.
     * @param event_shift_x the x shift tile value.
     * @param event_shift_y the y shift tile value.
     */
    private shift_events_and_check_collision(event_shift_x: number, event_shift_y: number) {
        const object_events = this.get_events();
        //enables collision in the location of jump events before shifting them
        for (let i = 0; i < object_events.length; ++i) {
            const event = object_events[i];
            if (event.type === event_types.JUMP) {
                const events_in_map = this.data.map.events[IntegerPairKey.get_key(event.x, event.y)];
                event.activation_collision_layers.forEach(collision_layer => {
                    collision_set: {
                        if (events_in_map?.length > 1) {
                            for (let j = 0; j < events_in_map.length; ++j) {
                                const e = events_in_map[j];
                                if (
                                    e.id !== event.id &&
                                    e.type === event_types.JUMP &&
                                    e.activation_collision_layers.has(collision_layer) &&
                                    e.is_active()
                                ) {
                                    break collision_set;
                                }
                            }
                        }
                        this.data.map.set_collision_in_tile(event.x, event.y, true, collision_layer);
                    }
                });
            }
        }
        //shifting events
        this.shift_events(event_shift_x, event_shift_y);
        //disables collision in the location of jump events after shifting them
        for (let i = 0; i < object_events.length; ++i) {
            const event = object_events[i];
            if (event.type === event_types.JUMP) {
                event.activation_collision_layers.forEach(collision_layer => {
                    this.data.map.set_collision_in_tile(event.x, event.y, false, collision_layer);
                });
            }
        }
    }

    /**
     * Starts the dust animation when this interactable object fall on the ground.
     * @param on_animation_end the animation end callback.
     */
    private dust_animation(on_animation_end: () => void) {
        const promises = new Array(Pushable.DUST_COUNT);
        const sprites = new Array(Pushable.DUST_COUNT);
        const origin_x = get_centered_pos_in_px(this.tile_x_pos, this.data.map.tile_width);
        const origin_y = get_centered_pos_in_px(this.tile_y_pos, this.data.map.tile_height);
        const dust_sprite_base = this.data.info.misc_sprite_base_list[Pushable.DUST_KEY];
        const dust_key = dust_sprite_base.getSpriteKey(Pushable.DUST_KEY);
        for (let i = 0; i < Pushable.DUST_COUNT; ++i) {
            const this_angle = ((Math.PI + numbers.degree60) * i) / (Pushable.DUST_COUNT - 1) - numbers.degree30;
            const x = origin_x + Pushable.DUST_RADIUS * Math.cos(this_angle);
            const y = origin_y + Pushable.DUST_RADIUS * Math.sin(this_angle);
            const dust_sprite = this.data.middlelayer_group.create(origin_x, origin_y, dust_key);
            if (this_angle < 0 || this_angle > Math.PI) {
                this.data.middlelayer_group.setChildIndex(
                    dust_sprite,
                    this.data.middlelayer_group.getChildIndex(this.sprite)
                );
            }
            dust_sprite.anchor.setTo(0.5, 0.5);
            this.game.add.tween(dust_sprite).to(
                {
                    x: x,
                    y: y,
                },
                400,
                Phaser.Easing.Linear.None,
                true
            );
            sprites[i] = dust_sprite;
            dust_sprite_base.setAnimation(dust_sprite, Pushable.DUST_KEY);
            const animation_key = dust_sprite_base.getAnimationKey(Pushable.DUST_KEY, Pushable.DUST_ANIM_KEY);
            let resolve_func;
            promises[i] = new Promise(resolve => (resolve_func = resolve));
            dust_sprite.animations.getAnimation(animation_key).onComplete.addOnce(resolve_func);
            dust_sprite.animations.play(animation_key);
        }
        Promise.all(promises).then(() => {
            sprites.forEach(sprite => {
                this.data.middlelayer_group.remove(sprite, true);
            });
            on_animation_end();
        });
    }

    public custom_unset() {
        this._after_push_events.forEach(e => e.destroy());
        this._after_push_events = null;
    }
}
