import * as numbers from "./magic_numbers";
import * as _ from "lodash";
import {engine_filters} from "./utils";
import {GoldenSun} from "./GoldenSun";
import {SpriteBase} from "./SpriteBase";
import {EntitySnapshot, FilterSettings} from "./Snapshot";
import {GameEvent, GameEventOrigin} from "./game_events/GameEvent";

/** The info that an entity is created with. Except for the key name, everything is optional. */
export type MapEntityInfo = {
    key_name: string;
    label?: string;
    map_index?: number;
    /** The initial x tile position. */
    x?: number;
    /** The initial y tile position. */
    y?: number;
    action?: string;
    animation?: string;
    active?: boolean;
    visible?: boolean;
    base_collision_layer?: number;
    affected_by_reveal?: boolean;
    anchor_x?: number;
    anchor_y?: number;
    scale_x?: number;
    scale_y?: number;
    storage_keys?: MapEntity["storage_keys"];
    snapshot_info?: EntitySnapshot;
};

/**
 * Everything that stands on a map: the hero, the NPCs and the interactable objects. This class has what
 * they share: a sprite with a shadow, filters, a position, a collision body, and the storage variables and
 * the snapshot that they get their state from.
 *
 * The hero isn't in the map files, so it has no label, map index, storage keys or snapshot.
 */
export abstract class MapEntity<SnapshotInfo extends EntitySnapshot = EntitySnapshot> {
    private static readonly DEFAULT_SHADOW_KEYNAME = "shadow";
    private static readonly DEFAULT_SHADOW_ANCHOR_X = 0.45;
    private static readonly DEFAULT_SHADOW_ANCHOR_Y = 0.05;
    protected static readonly DUST_KEY = "dust";
    protected static readonly DUST_ANIM_KEY = "spread";
    private static readonly DUST_RADIUS = 18;
    /** The properties of each filter that are saved. The filters that aren't here have none. */
    private static readonly SAVED_FILTER_SETTINGS = {
        [engine_filters.COLORIZE]: ["intensity", "color"],
        [engine_filters.LEVELS]: ["min_input", "max_input", "gamma"],
        [engine_filters.COLOR_BLEND]: ["r", "g", "b", "fake_blend"],
        [engine_filters.HUE]: ["angle"],
        [engine_filters.GRAY]: ["intensity"],
        [engine_filters.TINT]: ["r", "g", "b"],
        [engine_filters.OUTLINE]: ["texture_width", "texture_height", "r", "g", "b", "keep_transparent"],
        [engine_filters.GLOW]: ["r", "g", "b", "inner_strength", "outer_strength", "texture_width", "texture_height"],
    };

    protected game: Phaser.Game;
    protected data: GoldenSun;
    private _key_name: string;
    private _label: string;
    private _map_index: number;
    private _snapshot_info: SnapshotInfo;
    /** The keys of the storage variables that control some of the properties of this entity. */
    protected storage_keys: {
        position?: string;
        action?: string;
        animation?: string;
        active?: string;
        base_collision_layer?: string;
        affected_by_reveal?: string;
        visible?: string;
    };

    protected _sprite_info: SpriteBase;
    /** The main sprite of this entity. */
    public sprite: Phaser.Sprite;
    /** The shadow sprite. It's null if this entity has no shadow. */
    public shadow: Phaser.Sprite;
    protected anchor_x: number;
    protected anchor_y: number;
    protected scale_x: number;
    protected scale_y: number;
    protected initially_visible: boolean;

    protected _tile_x_pos: number;
    protected _tile_y_pos: number;
    private _base_collision_layer: number;
    protected _current_action: string;
    protected _current_animation: string;
    protected _active: boolean;
    private _affected_by_reveal: boolean;
    protected _shapes_collision_active: boolean;
    private _after_psynergy_cast_events: {[psynergy_key: string]: GameEvent[]};

    /** All the filters that this entity can use. When a game is restored, they're activated in this order. */
    protected filters: {
        [engine_filters.COLORIZE]: Phaser.Filter.Colorize;
        [engine_filters.LEVELS]: Phaser.Filter.Levels;
        [engine_filters.COLOR_BLEND]: Phaser.Filter.ColorBlend;
        [engine_filters.HUE]: Phaser.Filter.Hue;
        [engine_filters.GRAY]: Phaser.Filter.Gray;
        [engine_filters.TINT]: Phaser.Filter.Tint;
        [engine_filters.FLAME]: Phaser.Filter.Flame;
        [engine_filters.OUTLINE]: Phaser.Filter.Outline;
    };
    private _active_filters: {[key in engine_filters]?: boolean};

    constructor(game: Phaser.Game, data: GoldenSun, info: MapEntityInfo) {
        this.game = game;
        this.data = data;
        this._key_name = info.key_name;
        this._label = info.label;
        this._map_index = info.map_index;
        this._snapshot_info = (info.snapshot_info as SnapshotInfo) ?? null;
        this.storage_keys = info.storage_keys ?? {};
        this._sprite_info = null;
        this.sprite = null;
        this.shadow = null;
        this.anchor_x = info.anchor_x;
        this.anchor_y = info.anchor_y;
        this.scale_x = info.scale_x;
        this.scale_y = info.scale_y;
        this.initially_visible = this.get_stored_value(this.storage_keys.visible, info.visible) ?? true;
        const position = this.get_stored_value(this.storage_keys.position, {x: info.x, y: info.y});
        this._tile_x_pos = position.x;
        this._tile_y_pos = position.y;
        this._base_collision_layer =
            this.get_stored_value(this.storage_keys.base_collision_layer, info.base_collision_layer) ?? 0;
        this._current_action = this.get_stored_value(this.storage_keys.action, info.action);
        this._current_animation = this.get_stored_value(this.storage_keys.animation, info.animation);
        this._active = this.get_stored_value(this.storage_keys.active, info.active) ?? true;
        this._affected_by_reveal =
            this.get_stored_value(this.storage_keys.affected_by_reveal, info.affected_by_reveal) ?? false;
        this._shapes_collision_active = false;
        this._after_psynergy_cast_events = {};
        this.filters = {
            [engine_filters.COLORIZE]: this.game.add.filter("Colorize") as Phaser.Filter.Colorize,
            [engine_filters.LEVELS]: this.game.add.filter("Levels") as Phaser.Filter.Levels,
            [engine_filters.COLOR_BLEND]: this.game.add.filter("ColorBlend") as Phaser.Filter.ColorBlend,
            [engine_filters.HUE]: this.game.add.filter("Hue") as Phaser.Filter.Hue,
            [engine_filters.GRAY]: this.game.add.filter("Gray") as Phaser.Filter.Gray,
            [engine_filters.TINT]: this.game.add.filter("Tint") as Phaser.Filter.Tint,
            [engine_filters.FLAME]: this.game.add.filter("Flame") as Phaser.Filter.Flame,
            [engine_filters.OUTLINE]: this.game.add.filter("Outline") as Phaser.Filter.Outline,
        };
        this._active_filters = {};
    }

    /** The key of this entity in its database. */
    get key_name() {
        return this._key_name;
    }
    /** The unique label that identifies this entity in the map. */
    get label() {
        return this._label;
    }
    /** The map unique index of this entity. */
    get map_index() {
        return this._map_index;
    }
    /** The state that this entity had when the game was saved. It's null if the game isn't being restored. */
    get snapshot_info() {
        return this._snapshot_info;
    }
    /** Whether it's an interactable object or a char. */
    get is_interactable_object() {
        return false;
    }

    /** The current x tile position. */
    get tile_x_pos() {
        return this._tile_x_pos;
    }
    /** The current y tile position. */
    get tile_y_pos() {
        return this._tile_y_pos;
    }
    /** Gets the tile pos object for this entity. */
    get tile_pos() {
        return {
            x: this._tile_x_pos,
            y: this._tile_y_pos,
        };
    }
    /** The collision layer that this entity is. */
    get base_collision_layer() {
        return this._base_collision_layer;
    }

    /** The current x position in px. It's null if there's no sprite. */
    get x(): number {
        return (this.body ?? this.sprite)?.x ?? null;
    }
    set x(x: number) {
        (this.body ?? this.sprite).x = x;
    }
    /** The current y position in px. It's null if there's no sprite. */
    get y(): number {
        return (this.body ?? this.sprite)?.y ?? null;
    }
    set y(y: number) {
        (this.body ?? this.sprite).y = y;
    }
    /** The sprite width. */
    get width() {
        return this.sprite.width;
    }
    /** The sprite height. */
    get height() {
        return this.sprite.height;
    }

    /** The collision body if available. */
    get body(): Phaser.Physics.P2.Body {
        return this.sprite?.body ?? null;
    }
    /** Whether the shapes of the body are active (colliding) or not. */
    get shapes_collision_active() {
        return this._shapes_collision_active;
    }

    /** When active is false, this entity is removed from the map: it's not visible and the hero doesn't collide with it. */
    get active() {
        return this._active;
    }
    /** Whether this entity is affected by Reveal psynergy or not. */
    get affected_by_reveal() {
        return this._affected_by_reveal;
    }
    /** The lists of Game Events to be fired after a psynergy is cast on this entity, by psynergy key. */
    get after_psynergy_cast_events() {
        return this._after_psynergy_cast_events;
    }

    /** The SpriteBase object of this entity. */
    get sprite_info() {
        return this._sprite_info;
    }
    /** The current action. */
    get current_action() {
        return this._current_action;
    }
    /** The current animation. */
    get current_animation() {
        return this._current_animation;
    }

    /** The Phaser.Filter that controls the colors of the texture of the sprite. */
    get colorize_filter() {
        return this.filters.colorize;
    }
    /** The Phaser.Filter that controls the color levels of the texture of the sprite. */
    get levels_filter() {
        return this.filters.levels;
    }
    /** The Phaser.Filter that controls the blend of colors of the texture of the sprite. */
    get color_blend_filter() {
        return this.filters.color_blend;
    }
    /** The Phaser.Filter that controls the hue of the texture of the sprite. */
    get hue_filter() {
        return this.filters.hue;
    }
    /** The Phaser.Filter that controls the saturation of the texture of the sprite. */
    get gray_filter() {
        return this.filters.gray;
    }
    /** The Phaser.Filter that tints the texture of the sprite. */
    get tint_filter() {
        return this.filters.tint;
    }
    /** The Phaser.Filter that sets flame colors into the sprite. */
    get flame_filter() {
        return this.filters.flame;
    }
    /** The Phaser.Filter that activates an outline in the sprite. */
    get outline_filter() {
        return this.filters.outline;
    }
    /** An object containing which filters are active. The ones that aren't in it are not. */
    get active_filters() {
        return this._active_filters;
    }

    /**
     * Gets the value of a property that a storage variable may control.
     * @param storage_key the key of the storage variable, if there's one for this property.
     * @param default_value the value to be returned if there isn't.
     * @returns returns the value that the property should have.
     */
    protected get_stored_value<T>(storage_key: string, default_value: T): T {
        return storage_key !== undefined ? (this.data.storage.get(storage_key) as T) : default_value;
    }

    /**
     * Updates a property if the value of the storage variable that controls it is different.
     * @param storage_key the key of the storage variable, if there's one for this property.
     * @param current_value the current value of the property.
     * @param update the function that receives the storage value and changes the property.
     * @returns returns whether the property was updated.
     */
    protected update_from_storage<T>(storage_key: string, current_value: T, update: (value: T) => void) {
        const storage_value = this.get_stored_value(storage_key, current_value);
        if (storage_value === current_value) {
            return false;
        }
        update(storage_value);
        return true;
    }

    /**
     * Updates the properties of this entity according to the current storage values.
     */
    check_storage_keys() {
        this.update_from_storage(this.storage_keys.active, this.active, active => this.toggle_active(active, true));
        this.update_from_storage(this.storage_keys.base_collision_layer, this.base_collision_layer, layer => {
            this._base_collision_layer = layer;
        });
        this.update_from_storage(this.storage_keys.affected_by_reveal, this.affected_by_reveal, affected => {
            this._affected_by_reveal = affected;
        });
        this.update_from_storage(this.storage_keys.visible, this.sprite?.visible, visible => {
            this.set_visible(visible, true);
        });
        const action_changed = this.update_from_storage(this.storage_keys.action, this.current_action, action => {
            this._current_action = action;
        });
        const animation_changed = this.update_from_storage(
            this.storage_keys.animation,
            this.current_animation,
            animation => {
                this._current_animation = animation;
            }
        );
        if (action_changed || animation_changed) {
            this.play();
        }
    }

    /**
     * Creates an engine storage key name for a given property. The map key name is part of the name, so entities with
     * the same index in different maps get different keys.
     * @param property_name the name of the property that this storage value relates with.
     * @returns returns the engine storage key name.
     */
    create_engine_storage_key(property_name: string) {
        const entity_type = this.is_interactable_object ? "io" : "npc";
        return `__engine__${entity_type}__${this.data.map.key_name}__${this.map_index}__${property_name}`;
    }

    /**
     * Creates the Game Events to be fired when a psynergy is cast on this entity.
     * @param events the object that holds the lists of events by psynergy key.
     * @param psynergy_key the psynergy that fires these events.
     * @param events_info the events info json.
     * @param event_origin what these events are originated from.
     */
    protected create_psynergy_events(
        events: {[psynergy_key: string]: GameEvent[]},
        psynergy_key: string,
        events_info: any[],
        event_origin: GameEventOrigin
    ) {
        events[psynergy_key] = events_info.map(event_info => {
            return this.data.game_event_manager.get_event_instance(event_info, event_origin, this);
        });
    }

    /**
     * Plays an animation of this entity. Without arguments, plays the current one.
     * @returns returns the resulting Phaser.Animation object.
     */
    abstract play(action?: string, animation?: string): Phaser.Animation;

    /**
     * Plays any animation of the sprite, by changing its texture if the action is another one.
     * @param action the action key.
     * @param animation the animation key.
     * @param start whether you want the animation to start. Otherwise it will be stopped.
     * @param frame_rate a custom frame rate value.
     * @param loop whether the animation will be looping.
     * @param reset_before_start whether the animation will reset before start.
     * @param reversed whether the animation will be played on reverse sense.
     * @returns returns the resulting Phaser.Animation object.
     */
    protected play_sprite_animation(
        action: string,
        animation: string,
        start: boolean,
        frame_rate?: number | number[],
        loop?: boolean,
        reset_before_start?: boolean,
        reversed?: boolean
    ) {
        if (SpriteBase.getSpriteAction(this.sprite) !== action) {
            const sprite_key = this.sprite_info.getSpriteKey(action);
            this.sprite.loadTexture(sprite_key);
        }
        const animation_key = this.sprite_info.getAnimationKey(action, animation);
        if (!this.sprite.animations.getAnimation(animation_key)) {
            this.sprite_info.setAnimation(this.sprite, action);
        }
        const animation_obj = this.sprite.animations.getAnimation(animation_key);
        if (!animation_obj) {
            this.data.logger.log_message("Invalid animation key:" + animation_key);
        }
        if (reversed !== undefined) {
            animation_obj.reversed = reversed;
        }
        if (start) {
            if (reset_before_start) {
                animation_obj.stop(true);
            }
            this.sprite.animations.play(animation_key, frame_rate, loop);
        } else {
            animation_obj.stop(true);
        }
        return animation_obj;
    }

    /**
     * Initialize the shadow sprite of this entity.
     * @param group the group where the shadow sprite is going to be inserted.
     * @param options options to be set like anchor values and whether it's a world map.
     */
    set_shadow(
        group: Phaser.Group,
        options?: {
            key_name?: string;
            shadow_anchor_x?: number;
            shadow_anchor_y?: number;
            is_world_map?: boolean;
        }
    ) {
        const key_name = options?.key_name ?? MapEntity.DEFAULT_SHADOW_KEYNAME;
        const shadow_anchor_x = options?.shadow_anchor_x ?? MapEntity.DEFAULT_SHADOW_ANCHOR_X;
        const shadow_anchor_y = options?.shadow_anchor_y ?? MapEntity.DEFAULT_SHADOW_ANCHOR_Y;
        this.shadow = group.create(0, 0, key_name);
        this.shadow.sort_function = () => {
            if (
                this.data.middlelayer_group.getChildIndex(this.shadow) >
                this.data.middlelayer_group.getChildIndex(this.sprite)
            ) {
                this.data.middlelayer_group.setChildIndex(
                    this.shadow,
                    this.data.middlelayer_group.getChildIndex(this.sprite)
                );
            } else {
                this.data.middlelayer_group.setChildIndex(
                    this.shadow,
                    this.data.middlelayer_group.getChildIndex(this.sprite) - 1
                );
            }
        };
        if (!this.active) {
            this.shadow.visible = false;
        }
        this.shadow.blendMode = PIXI.blendModes.MULTIPLY;
        this.shadow.disableRoundPx = true;
        this.shadow.anchor.setTo(shadow_anchor_x, shadow_anchor_y);
        this.shadow.base_collision_layer = this.base_collision_layer;
        const scale_x = options?.is_world_map ? numbers.WORLD_MAP_SPRITE_SCALE_X : 1;
        const scale_y = options?.is_world_map ? numbers.WORLD_MAP_SPRITE_SCALE_Y : 1;
        this.shadow.scale.setTo(scale_x, scale_y);
    }

    /**
     * The update function for the shadow sprite.
     */
    update_shadow() {
        if (!this.shadow || !this.sprite || !this.active) return;
        this.shadow.x = this.x;
        this.shadow.y = this.y;
    }

    /**
     * Sets or unsets a Phaser.Filter in this entity.
     * @param filter the filter you want to set.
     * @param set whether it's to set or unset the filter.
     */
    manage_filter(filter: Phaser.Filter, set: boolean) {
        this.active_filters[filter.key] = set;
        if (set) {
            if (this.sprite.filters && !this.sprite.filters.includes(filter)) {
                this.sprite.filters = [...this.sprite.filters, filter];
            } else if (!this.sprite.filters) {
                this.sprite.filters = [filter];
            }
        } else {
            if (this.sprite.filters?.includes(filter)) {
                if (this.sprite.filters.length === 1) {
                    this.sprite.filters = undefined;
                } else {
                    this.sprite.filters = this.sprite.filters.filter(f => f !== filter);
                }
            }
        }
    }

    /**
     * Sets or unsets an outline in this entity. You can also use this function to update options.
     * Otherwise, use MapEntity.outline_filter directly.
     * @param activate whether you want to activate the outline or not.
     * @param options some options.
     */
    set_outline(
        activate: boolean,
        options?: {
            /** The red color component of the outline. 0 to 1. Default 1. */
            r?: number;
            /** The green color component of the outline. 0 to 1. Default 1. */
            g?: number;
            /** The blue color component of the outline. 0 to 1. Default 1. */
            b?: number;
            /** If this property is true, the sprite will be transparent excepting the outline. Default false. */
            keep_transparent?: boolean;
        }
    ) {
        if (activate) {
            this.manage_filter(this.outline_filter, true);
            this.outline_filter.texture_width = this.sprite.texture.baseTexture.width;
            this.outline_filter.texture_height = this.sprite.texture.baseTexture.height;
            this.outline_filter.r = options?.r ?? 1.0;
            this.outline_filter.g = options?.g ?? 1.0;
            this.outline_filter.b = options?.b ?? 1.0;
            if (options?.keep_transparent !== undefined) {
                this.outline_filter.keep_transparent = options.keep_transparent;
            }
        } else {
            this.manage_filter(this.outline_filter, false);
        }
    }

    /**
     * Blinks this entity by tinting and untinting it or outlining it.
     * @param count how many times it will blink.
     * @param interval the time interval between each blink.
     * @param options some options.
     */
    async blink(
        count: number,
        interval: number,
        options?: {
            /** If true, it will be outlined instead of tinted. Default is false. */
            outline_blink?: boolean;
            /** If 'outline_blink' is true, whether it will be transparent or not when outlined. Default is true. */
            transparent_outline?: boolean;
            /** The color to tint/outline it. */
            color?: {
                /** The red color component to tint. 0 to 1. Default 1. */
                r: number;
                /** The green color component to tint. 0 to 1. Default 1. */
                g: number;
                /** The blue color component to tint. 0 to 1. Default 1. */
                b: number;
            };
            /** if true, will keep the color filter on blink finish. */
            keep_filter?: boolean;
        }
    ) {
        const outline = options?.outline_blink ?? false;
        const transparent_outline = options?.transparent_outline ?? true;
        if (!outline) {
            this.manage_filter(this.tint_filter, true);
        }
        let counter = count << 1;
        const blink_timer = this.game.time.create(false);
        let timer_resolve;
        const timer_promise = new Promise(resolve => (timer_resolve = resolve));
        const r = options?.color?.r ?? 1.0;
        const g = options?.color?.g ?? 1.0;
        const b = options?.color?.b ?? 1.0;
        blink_timer.loop(interval, () => {
            if (counter % 2 === 0) {
                if (outline) {
                    this.set_outline(true, {
                        keep_transparent: transparent_outline,
                        r: r,
                        g: g,
                        b: b,
                    });
                } else {
                    this.tint_filter.r = r;
                    this.tint_filter.g = g;
                    this.tint_filter.b = b;
                }
            } else {
                if (outline) {
                    this.set_outline(false);
                } else {
                    this.tint_filter.r = -1;
                    this.tint_filter.g = -1;
                    this.tint_filter.b = -1;
                }
            }
            --counter;
            if (counter === 0) {
                blink_timer.stop();
                timer_resolve();
            }
        });
        blink_timer.start();
        await timer_promise;
        blink_timer.destroy();
        if (!outline && !options?.keep_filter) {
            this.manage_filter(this.tint_filter, false);
        }
    }

    /**
     * Gets the settings of the filters that are active, in order to save them.
     * @returns returns the settings by filter key.
     */
    get_filter_settings() {
        const settings: FilterSettings = {};
        for (let filter_key in MapEntity.SAVED_FILTER_SETTINGS) {
            if (this.active_filters[filter_key]) {
                settings[filter_key] = _.pick(this.filters[filter_key], MapEntity.SAVED_FILTER_SETTINGS[filter_key]);
            }
        }
        return settings;
    }

    /**
     * Plays the current animation. If the game is being restored, also puts the sprite in the state that it was when the
     * game was saved.
     */
    protected restore_sprite() {
        const animation = this.play();
        if (!this.snapshot_info) {
            return;
        }
        if (!this.snapshot_info.anim_is_playing) {
            //yes, it's necessary to play before stopping it. Otherwise, the animations of the sprite wouldn't be set.
            animation?.stop();
            if (this.snapshot_info.frame) {
                this.sprite.frameName = this.snapshot_info.frame;
            }
        }
        if (this.snapshot_info.send_to_back !== null) {
            this.sprite.send_to_back = this.snapshot_info.send_to_back;
        }
        if (this.snapshot_info.send_to_front !== null) {
            this.sprite.send_to_front = this.snapshot_info.send_to_front;
        }
        for (let filter_key in this.filters) {
            if (this.snapshot_info.active_filters?.[filter_key]) {
                this.manage_filter(this.filters[filter_key], true);
                Object.assign(this.filters[filter_key], this.snapshot_info.filter_settings?.[filter_key]);
            }
        }
    }

    /**
     * Spreads dust in a ring, like when something heavy hits the ground.
     * @param x the x position of the center of the ring in px.
     * @param y the y position of the center of the ring in px.
     * @param count the number of dust sprites.
     * @param duration the time that the dust takes to spread in ms.
     * @returns returns a promise to the animation end.
     */
    protected async spread_dust(x: number, y: number, count: number = 7, duration: number = 400) {
        const dust_sprite_base = this.data.info.misc_sprite_base_list[MapEntity.DUST_KEY];
        const sprite_key = dust_sprite_base.getSpriteKey(MapEntity.DUST_KEY);
        const animation_key = dust_sprite_base.getAnimationKey(MapEntity.DUST_KEY, MapEntity.DUST_ANIM_KEY);
        const promises = new Array<Promise<void>>(count);
        for (let i = 0; i < count; ++i) {
            const angle = ((Math.PI + numbers.degree60) * i) / (count - 1) - numbers.degree30;
            const dust_sprite: Phaser.Sprite = this.data.middlelayer_group.create(x, y, sprite_key);
            if (angle < 0 || angle > Math.PI) {
                //the dust in the upper half of the ring is behind this entity.
                this.data.middlelayer_group.setChildIndex(
                    dust_sprite,
                    this.data.middlelayer_group.getChildIndex(this.sprite)
                );
            }
            dust_sprite.anchor.setTo(0.5, 0.5);
            this.game.add.tween(dust_sprite).to(
                {
                    x: x + MapEntity.DUST_RADIUS * Math.cos(angle),
                    y: y + MapEntity.DUST_RADIUS * Math.sin(angle),
                },
                duration,
                Phaser.Easing.Linear.None,
                true
            );
            dust_sprite_base.setAnimation(dust_sprite, MapEntity.DUST_KEY);
            let resolve_func: () => void;
            promises[i] = new Promise<void>(resolve => (resolve_func = resolve));
            dust_sprite.animations.getAnimation(animation_key).onComplete.addOnce(() => {
                dust_sprite.destroy();
                resolve_func();
            });
            dust_sprite.animations.play(animation_key);
        }
        await Promise.all(promises);
    }

    /**
     * Sets the visibility of this entity.
     * @param visible whether to be visible or not.
     * @param came_from_value_change if this call came from storage value change, won't update it again.
     */
    set_visible(visible: boolean, came_from_value_change: boolean = false) {
        if (this.sprite) {
            this.sprite.visible = visible;
            if (this.shadow) {
                this.shadow.visible = visible;
            }
        }
        if (this.storage_keys.visible !== undefined && !came_from_value_change) {
            this.data.storage.set(this.storage_keys.visible, visible);
        }
    }

    /**
     * Activates or deactivates this entity.
     * @param active true, if you want to activate it.
     * @param came_from_value_change if this call came from storage value change, won't update it again.
     */
    toggle_active(active: boolean, came_from_value_change: boolean = false) {
        this.toggle_bodies_contact(active);
        if (this.sprite) {
            this.sprite.visible = active && this.get_stored_value(this.storage_keys.visible, true);
            if (this.shadow) {
                this.shadow.visible = this.sprite.visible;
            }
        }
        this._active = active;
        if (this.storage_keys.active !== undefined && !came_from_value_change) {
            this.data.storage.set(this.storage_keys.active, active);
        }
    }

    /**
     * Gets all the collision bodies of this entity.
     * @returns returns the list of bodies.
     */
    protected get_bodies() {
        return this.body ? [this.body] : [];
    }

    /**
     * Sets whether the hero collides with the bodies of this entity or goes through them.
     * @param enable if true, the hero collides with them.
     */
    protected toggle_bodies_contact(enable: boolean) {
        this.get_bodies().forEach(body => {
            if (enable) {
                body.collides(this.data.collision.hero_collision_group);
            } else {
                body.removeCollisionGroup(this.data.collision.hero_collision_group);
            }
        });
    }

    /**
     * Sets whether the collision body of this entity is enable or not.
     * @param enable if true, activates the collision.
     * @returns returns whether it was enabled before.
     */
    toggle_collision(enable: boolean) {
        const prev_collision_state = this._shapes_collision_active;
        if (this.body) {
            this.body.data.shapes.forEach((shape: p2.Shape) => (shape.sensor = !enable));
            this._shapes_collision_active = enable;
        }
        return prev_collision_state;
    }

    /**
     * Changes the collision layer of the sprite and its shadow, which affects the order that they're drawn.
     * @param layer the collision layer index.
     */
    set_collision_layer(layer: number) {
        this.sprite.base_collision_layer = layer;
        if (this.shadow) {
            this.shadow.base_collision_layer = layer;
        }
    }

    /**
     * Moves this entity to another collision layer.
     * @param collision_groups the collision groups that this type of entity has for each collision layer.
     * @param destination_collision_layer the destination collision layer index.
     * @param update_on_map whether you want this modification to propagate to map structure.
     */
    protected move_to_collision_layer(
        collision_groups: {[layer: number]: Phaser.Physics.P2.CollisionGroup},
        destination_collision_layer: number,
        update_on_map: boolean
    ) {
        this.body.removeCollisionGroup(collision_groups[this.base_collision_layer]);
        if (destination_collision_layer >= 0) {
            this.body.setCollisionGroup(collision_groups[destination_collision_layer]);
        }
        this.set_tile_and_layer(this.tile_x_pos, this.tile_y_pos, destination_collision_layer, update_on_map);
        this.set_collision_layer(destination_collision_layer);
    }

    /**
     * Changes the tile and the collision layer that this entity is. The sprite and the body don't move.
     * @param tile_x_pos the new x tile position.
     * @param tile_y_pos the new y tile position.
     * @param collision_layer the new collision layer index.
     * @param update_on_map whether you want this modification to propagate to map structure.
     */
    protected set_tile_and_layer(
        tile_x_pos: number,
        tile_y_pos: number,
        collision_layer: number,
        update_on_map: boolean
    ) {
        if (update_on_map) {
            this.data.map.update_body_tile(
                this.tile_x_pos,
                this.tile_y_pos,
                tile_x_pos,
                tile_y_pos,
                this.base_collision_layer,
                collision_layer,
                this
            );
        }
        this._tile_x_pos = tile_x_pos;
        this._tile_y_pos = tile_y_pos;
        this._base_collision_layer = collision_layer;
    }

    /**
     * Destroys the collision body of this entity.
     * @param update_map if true, will tell the map that this body was removed.
     */
    destroy_body(update_map: boolean = true) {
        if (this.body) {
            this.body.destroy();
            if (update_map) {
                this.data.map.remove_body_tile(this);
            }
        }
    }

    /**
     * Removes the snapshot reference of this entity.
     */
    clear_snapshot() {
        this._snapshot_info = null;
    }

    /**
     * Destroys everything that this entity created.
     */
    unset() {
        if (this.sprite) {
            this.sprite.filters = undefined;
            this.sprite.destroy();
        }
        if (this.shadow) {
            this.shadow.destroy();
        }
        _.forEach(this.filters, filter => filter.destroy());
        _.forEach(this._after_psynergy_cast_events, events => events.forEach(event => event?.destroy()));
        this._after_psynergy_cast_events = {};
        this.clear_snapshot();
    }
}
