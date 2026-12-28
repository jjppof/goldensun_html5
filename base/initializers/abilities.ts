import {Ability, AbilityData} from "../Ability";
import {MoveFieldPsynergy} from "../field_abilities/MoveFieldPsynergy";
import {FrostFieldPsynergy} from "../field_abilities/FrostFieldPsynergy";
import {GrowthFieldPsynergy} from "../field_abilities/GrowthFieldPsynergy";
import {PoundFieldPsynergy} from "../field_abilities/PoundFieldPsynergy";
import {RevealFieldPsynergy} from "../field_abilities/RevealFieldPsynergy";
import {LashFieldPsynergy} from "../field_abilities/LashFieldPsynergy";
import {GoldenSun} from "../GoldenSun";
import {GameInfo} from "./initialize_info";
import {WhirlwindFieldPsynergy} from "../field_abilities/WhirlwindFieldPsynergy";
import {RetreatFieldPsynergy} from "../field_abilities/RetreatFieldPsynergy";
import {MindReadFieldPsynergy} from "../field_abilities/MindReadFieldPsynergy";
import {LiftFieldPsynergy} from "../field_abilities/LiftFieldPsynergy";
import {DouseFieldPsynergy} from "../field_abilities/DouseFieldPsynergy";
import {AvoidFieldPsynergy} from "../field_abilities/AvoidFieldPsynergy";
import {SandFieldPsynergy} from "../field_abilities/SandFieldPsynergy";

/** An entry of custom_field_psynergies_db.json. */
export type CustomFieldPsynergyData = {
    /** The key name of the ability. */
    key_name: string;
    /** The path of the script that defines the psynergy class. */
    script: string;
    /** The class that extends FieldAbilities. The script must assign it to the global GoldenSun object. */
    class_name: string;
};

export function initialize_abilities(
    game: Phaser.Game,
    data: GoldenSun,
    abilities_db: AbilityData[],
    load_promise_resolve: () => void
) {
    const abilities_list: GameInfo["abilities_list"] = {};
    for (let i = 0; i < abilities_db.length; ++i) {
        const ability_data = abilities_db[i];
        if (ability_data.key_name) {
            abilities_list[ability_data.key_name] = new Ability(
                ability_data.key_name,
                ability_data.name,
                ability_data.description,
                ability_data.type,
                ability_data.element,
                ability_data.battle_target,
                ability_data.range,
                ability_data.pp_cost,
                ability_data.ability_power,
                ability_data.effects_outside_battle,
                ability_data.is_battle_ability,
                ability_data.is_field_psynergy,
                ability_data.effects,
                ability_data.ability_category,
                ability_data.battle_animation_key,
                ability_data.priority_move,
                ability_data.has_critical,
                ability_data.crit_mult_factor,
                ability_data.can_switch_to_unleash,
                ability_data.can_be_evaded,
                ability_data.use_diminishing_ratio,
                ability_data.msg_type,
                ability_data.affects_pp,
                ability_data.has_animation_variation,
                ability_data.can_be_mirrored,
                ability_data.affects_downed
            );
        } else {
            data.logger.log_message("Ability registered without a key name. Please double-check.");
        }
    }
    const loader = game.load.atlasJSONHash(
        "abilities_icons",
        "assets/images/icons/abilities/abilities_icons.png",
        "assets/images/icons/abilities/abilities_icons.json"
    );
    loader.onLoadComplete.addOnce(load_promise_resolve);
    data.set_whats_loading("abilities icons");
    game.load.start();
    return abilities_list;
}

export function initialize_field_abilities(game: Phaser.Game, data: GoldenSun) {
    const field_abilities: GameInfo["field_abilities_list"] = {
        move: new MoveFieldPsynergy(game, data),
        frost: new FrostFieldPsynergy(game, data),
        growth: new GrowthFieldPsynergy(game, data),
        pound: new PoundFieldPsynergy(game, data),
        reveal: new RevealFieldPsynergy(game, data),
        lash: new LashFieldPsynergy(game, data),
        whirlwind: new WhirlwindFieldPsynergy(game, data),
        retreat: new RetreatFieldPsynergy(game, data),
        mind_read: new MindReadFieldPsynergy(game, data),
        lift: new LiftFieldPsynergy(game, data),
        douse: new DouseFieldPsynergy(game, data),
        avoid: new AvoidFieldPsynergy(game, data),
        sand: new SandFieldPsynergy(game, data),
    };
    for (let i = 0; i < data.dbs.custom_field_psynergies_db.length; ++i) {
        const db = data.dbs.custom_field_psynergies_db[i];
        field_abilities[db.key_name] = new (window as any).GoldenSun[db.class_name](game, data);
    }
    return field_abilities;
}

export async function load_custom_field_psynergies(game: Phaser.Game, data: GoldenSun) {
    for (let i = 0; i < data.dbs.custom_field_psynergies_db.length; ++i) {
        const db = data.dbs.custom_field_psynergies_db[i];
        game.load.script(db.key_name, db.script);
    }
    let promise_resolve;
    const promise = new Promise(resolve => (promise_resolve = resolve));
    game.load.onLoadComplete.addOnce(promise_resolve);
    game.load.start();
    await promise;
}
