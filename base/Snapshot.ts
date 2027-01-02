import {djinn_status} from "./Djinn";
import {GoldenSun} from "./GoldenSun";
import {GameInfo} from "./initializers/initialize_info";
import {InteractableObjects} from "./interactable_objects/InteractableObjects";
import {ItemSlot} from "./MainChar";
import {MapEntity} from "./MapEntity";
import {npc_movement_types} from "./NPC";
import {main_stats, permanent_status, Player} from "./Player";
import {RawStorageRecord} from "./Storage";
import {TileEvent} from "./tile_events/TileEvent";
import * as _ from "lodash";
import {Button} from "./XGamepad";
import {reverse_directions, engine_filters} from "./utils";
import {Breakable} from "./interactable_objects/Breakable";
import {RollablePillar} from "./interactable_objects/RollingPillar";
import {RopeDock} from "./interactable_objects/RopeDock";
import {Map} from "Map";
import {Pushable} from "interactable_objects/Pushable";

export type FilterSettings = {
    [engine_filters.COLORIZE]?: {
        intensity: Phaser.Filter.Colorize["intensity"];
        color: Phaser.Filter.Colorize["color"];
    };
    [engine_filters.LEVELS]?: {
        min_input: number;
        max_input: number;
        gamma: number;
    };
    [engine_filters.COLOR_BLEND]?: {
        r: number;
        g: number;
        b: number;
        fake_blend: boolean;
    };
    [engine_filters.TINT]?: {
        r: number;
        g: number;
        b: number;
    };
    [engine_filters.HUE]?: {
        angle: number;
    };
    [engine_filters.GRAY]?: {
        intensity: number;
    };
    [engine_filters.OUTLINE]?: {
        texture_width: number;
        texture_height: number;
        r: number;
        g: number;
        b: number;
        keep_transparent: boolean;
    };
    [engine_filters.GLOW]?: {
        r: number;
        g: number;
        b: number;
        inner_strength: number;
        outer_strength: number;
        texture_width: number;
        texture_height: number;
    };
};

/** What is saved of each entity of the map, whether it's a NPC or an interactable object. */
export type EntitySnapshot = {
    key_name: string;
    index: number;
    position: {
        x: number;
        y: number;
        x_px: number;
        y_px: number;
    };
    scale: {
        x: number;
        y: number;
    };
    anchor: {
        x: number;
        y: number;
    };
    shadow: {
        x: number;
        y: number;
    };
    action: string;
    animation: string;
    frame: string;
    anim_is_playing: boolean;
    base_collision_layer: number;
    send_to_back: boolean;
    send_to_front: boolean;
    visible: boolean;
    body_in_map: boolean;
    shapes_collision_active: boolean;
    active_filters: {[key in engine_filters]?: boolean};
    filter_settings?: FilterSettings;
};

export type NPCSnapshot = EntitySnapshot & {
    shadow_following: boolean;
    movement_type: npc_movement_types;
    move_freely_in_event: boolean;
};

export type InteractableObjectSnapshot = EntitySnapshot & {
    type: {
        pushable: boolean;
        is_rope_dock: boolean;
        rollable: boolean;
        breakable: boolean;
    };
    state_by_type: {
        breakable?: {
            one_level_broken: boolean;
            two_level_broken: boolean;
        };
        rollable?: {
            pillar_is_stuck: boolean;
        };
        pushable?: {
            docked: boolean;
        };
        rope_dock?: {
            tied: boolean;
        };
    };
    active: boolean;
    enable: boolean;
    entangled_by_bush: boolean;
    psynergy_casted: InteractableObjects["psynergy_casted"];
    allow_jumping_over_it: boolean;
    allow_jumping_through_it: boolean;
};

export type SnapshotData = {
    storage_data: {[key_name: string]: RawStorageRecord["value"]};
    engine_storage_data: {[key_name: string]: RawStorageRecord["value"]};
    main_chars: {
        key_name: string;
        in_party: boolean;
        current_hp: number;
        current_pp: number;
        extra_stats: Player["extra_stats"];
        permanent_status: permanent_status[];
        learnt_abilities: string[];
        items: ItemSlot[];
        djinn: {
            key_name: string;
            status: djinn_status;
            recovery_turn: number;
        }[];
    }[];
    coins: number;
    random_battle_extra_rate: number;
    game_tickets: GameInfo["party_data"]["game_tickets"];
    visited_shops: string[];
    psynergies_shortcuts: {
        L: {main_char: string; ability: string};
        R: {main_char: string; ability: string};
    };
    summons_availability: {[key_name: string]: boolean};
    artifacts_global_list: GameInfo["artifacts_global_list"];
    last_visited_town_with_sanctum: GameInfo["last_visited_town_with_sanctum"];
    internal_map_objs_storage_keys: {[map_key: string]: Map["internal_map_objs_storage_keys"]};
    map_data: {
        key_name: string;
        collision_layer: number;
        encounter_cumulator: number;
        retreat_data: Map["_retreat_data"];
        layer_changes: Map["layer_changes"];
        pc: {
            direction: string;
            position: {
                x: number;
                y: number;
            };
        };
        npcs: NPCSnapshot[];
        interactable_objects: InteractableObjectSnapshot[];
        tile_events: {
            [id: number]: {
                position: {
                    x: number;
                    y: number;
                };
                activation_directions: number[];
                activation_collision_layers: number[];
                in_map: boolean;
            };
        };
    };
    scale_factor: number;
    full_screen: boolean;
    mute: boolean;
};

/** Class responsible for generating and restoring save files. */
export class Snapshot {
    private static readonly SNAPSHOT_FILENAME = "save.json";

    private game: Phaser.Game;
    private data: GoldenSun;
    private _snapshot: SnapshotData;

    constructor(game: Phaser.Game, data: GoldenSun, snapshot: SnapshotData) {
        this.game = game;
        this.data = data;
        this._snapshot = snapshot ?? null;
    }

    /** The snapshot info retrieved by a file when the game starts. */
    get snapshot() {
        return this._snapshot;
    }

    /**
     * Generates a snapshot of the current game state and opens the download box.
     * On load, NPCs and interactable objects are matched by their index in the map. When adding a property to them here,
     * also restore it in Map.create_npc, NPC.init_npc, Map.create_interactable_object,
     * InteractableObjects.initial_config or, if both have it, MapEntity.restore_sprite. Give it a default value there,
     * because older save files won't have it.
     */
    generate_snapshot() {
        const snapshot: SnapshotData = {
            storage_data: _.mapValues(this.data.storage.internal_storage, record => record.value),
            engine_storage_data: _.mapValues(this.data.storage.engine_storage, record => record.value),
            main_chars: _.map(this.data.info.main_char_list, member => {
                return {
                    key_name: member.key_name,
                    in_party: member.in_party,
                    current_hp: member.current_hp,
                    current_pp: member.current_pp,
                    extra_stats: {
                        [main_stats.MAX_HP]: member.extra_stats[main_stats.MAX_HP],
                        [main_stats.MAX_PP]: member.extra_stats[main_stats.MAX_PP],
                        [main_stats.ATTACK]: member.extra_stats[main_stats.ATTACK],
                        [main_stats.DEFENSE]: member.extra_stats[main_stats.DEFENSE],
                        [main_stats.AGILITY]: member.extra_stats[main_stats.AGILITY],
                        [main_stats.LUCK]: member.extra_stats[main_stats.LUCK],
                    },
                    permanent_status: [...member.permanent_status],
                    learnt_abilities: member.learnt_abilities,
                    items: member.items,
                    djinn: member.djinni.map(djinn_key_name => {
                        const djinn = this.data.info.djinni_list[djinn_key_name];
                        return {
                            key_name: djinn.key_name,
                            status: djinn.status,
                            recovery_turn: djinn.recovery_turn,
                        };
                    }),
                };
            }),
            coins: this.data.info.party_data.coins,
            random_battle_extra_rate: this.data.info.party_data.random_battle_extra_rate,
            game_tickets: this.data.info.party_data.game_tickets,
            visited_shops: [...this.data.info.party_data.visited_shops],
            psynergies_shortcuts: {
                L: this.data.info.party_data.psynergies_shortcuts[Button.L],
                R: this.data.info.party_data.psynergies_shortcuts[Button.R],
            },
            summons_availability: _.mapValues(this.data.info.summons_list, summon => summon.available),
            artifacts_global_list: this.data.info.artifacts_global_list,
            last_visited_town_with_sanctum: this.data.info.last_visited_town_with_sanctum,
            internal_map_objs_storage_keys: _.mapValues(
                this.data.info.maps_list,
                map => map.internal_map_objs_storage_keys
            ),
            map_data: {
                key_name: this.data.map.key_name,
                collision_layer: this.data.map.collision_layer,
                encounter_cumulator: this.data.map.encounter_cumulator,
                retreat_data: this.data.map.retreat_data,
                layer_changes: this.data.map.layer_changes,
                pc: {
                    position: {
                        x: this.data.hero.tile_x_pos,
                        y: this.data.hero.tile_y_pos,
                    },
                    direction: reverse_directions[this.data.hero.current_direction],
                },
                npcs: this.data.map.npcs.map((npc, index) => {
                    return {
                        ...this.get_entity_snapshot(npc, index),
                        shadow_following: npc.shadow_following,
                        movement_type: npc.movement_type,
                        move_freely_in_event: npc.move_freely_in_event,
                    };
                }),
                interactable_objects: this.data.map.interactable_objects.map((io, index) => {
                    return {
                        ...this.get_entity_snapshot(io, index),
                        type: {
                            pushable: io.pushable,
                            is_rope_dock: io.is_rope_dock,
                            rollable: io.rollable,
                            breakable: io.breakable,
                        },
                        state_by_type: {
                            ...(io.breakable && {
                                breakable: {
                                    one_level_broken: (io as Breakable).one_level_broken,
                                    two_level_broken: (io as Breakable).two_level_broken,
                                },
                            }),
                            ...(io.rollable && {
                                rollable: {
                                    pillar_is_stuck: (io as RollablePillar).pillar_is_stuck,
                                },
                            }),
                            ...(io.pushable && {
                                pushable: {
                                    docked: (io as Pushable).docked,
                                },
                            }),
                            ...(io.is_rope_dock && {
                                rope_dock: {
                                    tied: (io as RopeDock).tied,
                                },
                            }),
                        },
                        active: io.active,
                        enable: io.enable,
                        entangled_by_bush: io.entangled_by_bush,
                        psynergy_casted: io.psynergy_casted,
                        allow_jumping_over_it: io.allow_jumping_over_it,
                        allow_jumping_through_it: io.allow_jumping_through_it,
                    };
                }),
                tile_events: _.mapValues(TileEvent.events, event => {
                    return {
                        position: {
                            x: event.x,
                            y: event.y,
                        },
                        activation_directions: Array.from(event.activation_directions),
                        activation_collision_layers: Array.from(event.activation_collision_layers),
                        in_map: event.in_map,
                    };
                }),
            },
            scale_factor: this.data.scale_factor,
            full_screen: this.data.fullscreen,
            mute: this.game.sound.mute,
        };
        if (this.data.hero.on_reveal) {
            this.data.info.field_abilities_list.reveal.finish_psynergy(false, false);
        }
        if (this.data.hero.on_custom_psynergy_effect) {
            _.forEach(this.data.info.field_abilities_list, ability => {
                if (ability.is_custom_psynergy) {
                    ability.finish_psynergy(false, false);
                }
            });
        }
        Snapshot.download_json(snapshot, Snapshot.SNAPSHOT_FILENAME);
    }

    /**
     * Gets what is saved of any entity of the map.
     * @param entity the NPC or interactable object.
     * @param index the index of the entity in the map.
     * @returns returns the entity data.
     */
    private get_entity_snapshot(entity: MapEntity, index: number): EntitySnapshot {
        const sprite = entity.sprite;
        return {
            key_name: entity.key_name,
            index: index,
            position: {
                x: entity.tile_x_pos,
                y: entity.tile_y_pos,
                x_px: entity.x,
                y_px: entity.y,
            },
            scale: {
                x: sprite?.scale.x ?? null,
                y: sprite?.scale.y ?? null,
            },
            anchor: {
                x: sprite?.anchor.x ?? null,
                y: sprite?.anchor.y ?? null,
            },
            shadow: {
                x: entity.shadow?.x ?? null,
                y: entity.shadow?.y ?? null,
            },
            action: entity.current_action,
            animation: entity.current_animation,
            frame: sprite?.frameName ?? null,
            anim_is_playing: sprite?.animations?.currentAnim?.isPlaying ?? null,
            base_collision_layer: entity.base_collision_layer,
            send_to_back: sprite?.send_to_back ?? null,
            send_to_front: sprite?.send_to_front ?? null,
            visible: sprite?.visible ?? null,
            body_in_map: this.data.map.body_in_map(entity),
            shapes_collision_active: entity.shapes_collision_active,
            active_filters: entity.active_filters,
            filter_settings: entity.get_filter_settings(),
        };
    }

    /**
     * Remove all snapshot references so they can't be accessible anymore.
     */
    clear_snapshot() {
        this.data.map.npcs.forEach(npc => npc.clear_snapshot());
        this.data.map.interactable_objects.forEach(io => io.clear_snapshot());
        this._snapshot = null;
    }

    /**
     * Downloads a json into a file.
     * @param json the js object object.
     * @param filename the destination file name.
     */
    private static download_json(json: Object, filename: string) {
        const a = document.createElement("a");
        const file = new Blob([JSON.stringify(json, null, 4)], {type: "application/json"});
        a.href = URL.createObjectURL(file);
        a.download = filename;
        a.click();
        URL.revokeObjectURL(a.href);
    }
}
