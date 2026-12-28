import * as _ from "lodash";
import {AbilityData} from "../Ability";
import {EnemyPartyData} from "../battle/BattleBase";
import {ClassData, ClassTable} from "../Classes";
import {DjinnData} from "../Djinn";
import {EnemyData} from "../Enemy";
import {InteractableObjectData} from "../interactable_objects/InteractableObjects";
import {ItemData} from "../Item";
import {Inn} from "../main_menus/InnMenu";
import {Shop, ShopItem} from "../main_menus/ShopMenu";
import {MainCharData} from "../MainChar";
import {MapData} from "../Map";
import {NPCData} from "../NPC";
import {RawStorageRecord} from "../Storage";
import {SummonData} from "../Summon";
import {directions} from "../utils";
import {DialogData} from "../windows/shop/ShopkeepDialog";
import {InputSettings} from "../XGamepad";
import {CustomFieldPsynergyData} from "./abilities";
import {BgmData} from "./bgm";
import {GameInfo} from "./initialize_info";
import {MiscAnimationData} from "./misc_data";

/** The content of assets/init.json. */
export type InitData = InputSettings & {
    hero_key_name: string;
    initial_action: string;
    initial_direction: keyof typeof directions;
    map_key_name: string;
    x_tile_position: number;
    y_tile_position: number;
    collision_layer: number;
    initial_scale_factor: number;
    coins: number;
    max_chars_level?: number;
    skip_start_menu?: boolean;
    production_mode?: boolean;
    ignore_system_scaling?: boolean;
    /** If true, the game will be limited to 60 fps if it runs at more than 120 fps. */
    force_desired_fps?: boolean;
    start_battle_tester_on_init?: boolean;
    verbose_game_event_fire?: boolean;
    artifacts_global_list: ShopItem[];
    last_visited_town_with_sanctum?: GameInfo["last_visited_town_with_sanctum"];
    /** The psynergies that are cast by the buttons PSY1 to PSY4, in this order. */
    initial_shortcuts: {ability: string; adept: string}[];
    battle_bgms: GameInfo["battle_bgms"];
};

/**
 * The content of the database files, as available in GoldenSun.dbs. The type of an entry also tells which properties are
 * optional. Some files are lists that become objects when loaded, with the key name of each entry as key.
 */
export type Databases = {
    init_db: InitData;
    abilities_db: AbilityData[];
    /** The path of the recipe of each cast type. */
    abilities_cast_db: {[cast_type: string]: string};
    bgm_db: BgmData[];
    classes_db: {
        class_table: ClassTable;
        classes: ClassData[];
    };
    custom_field_psynergies_db: CustomFieldPsynergyData[];
    djinni_db: DjinnData[];
    enemies_db: EnemyData[];
    enemies_parties_db: {[party_key: string]: EnemyPartyData};
    inn_db: Inn[];
    interactable_objects_db: {[interactable_object_key: string]: InteractableObjectData};
    items_db: ItemData[];
    main_chars_db: MainCharData[];
    maps_db: MapData[];
    misc_animations_db: {[misc_animation_key: string]: MiscAnimationData};
    /** The path of the recipe of each animation that doesn't belong to an ability. */
    misc_battle_animations_db: {[misc_battle_animation_key: string]: string};
    npc_db: {[npc_key: string]: NPCData};
    shopkeep_dialog_db: {[dialog_key: string]: DialogData};
    shops_db: Shop[];
    /** The initial value of each storage variable. */
    storage_db: {[key_name: string]: RawStorageRecord["value"]};
    summons_db: SummonData[];
};

export function load_databases(game: Phaser.Game, dbs: Databases) {
    // initializing json database data
    dbs.init_db = game.cache.getJSON("init_db");
    dbs.npc_db = game.cache.getJSON("npc_db");
    dbs.interactable_objects_db = game.cache.getJSON("interactable_objects_db");
    dbs.misc_animations_db = game.cache.getJSON("misc_animations_db");
    dbs.classes_db = game.cache.getJSON("classes_db");
    dbs.abilities_db = game.cache.getJSON("abilities_db");
    dbs.items_db = game.cache.getJSON("items_db");
    dbs.djinni_db = game.cache.getJSON("djinni_db");
    dbs.enemies_db = game.cache.getJSON("enemies_db");
    dbs.enemies_parties_db = game.cache.getJSON("enemies_parties_db");
    dbs.maps_db = game.cache.getJSON("maps_db");
    dbs.main_chars_db = game.cache.getJSON("main_chars_db");
    dbs.summons_db = game.cache.getJSON("summons_db");
    dbs.shopkeep_dialog_db = game.cache.getJSON("shopkeep_dialog_db");
    dbs.shops_db = game.cache.getJSON("shops_db");
    dbs.inn_db = game.cache.getJSON("inn_db");
    dbs.storage_db = game.cache.getJSON("storage_db");
    dbs.abilities_cast_db = game.cache.getJSON("abilities_cast_db");
    dbs.misc_battle_animations_db = game.cache.getJSON("misc_battle_animations_db");
    dbs.bgm_db = game.cache.getJSON("bgm_db");
    dbs.custom_field_psynergies_db = game.cache.getJSON("custom_field_psynergies_db");

    //format some db structures
    dbs.shopkeep_dialog_db = _.mapKeys(dbs.shopkeep_dialog_db, shopkeep_dialog => shopkeep_dialog.key_name);
    dbs.interactable_objects_db = _.mapKeys(
        dbs.interactable_objects_db,
        interactable_object_data => interactable_object_data.key_name
    );
    dbs.enemies_parties_db = _.mapKeys(dbs.enemies_parties_db, enemy_party_data => enemy_party_data.key_name);
    dbs.npc_db = _.mapKeys(dbs.npc_db, npc_data => npc_data.key_name);
    dbs.misc_animations_db = _.mapKeys(dbs.misc_animations_db, misc_data => misc_data.key_name);
}
