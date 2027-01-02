import {GoldenSun} from "../GoldenSun";
import {Djinn, DjinnData} from "../Djinn";
import {msg_types} from "../Logger";
import {GameInfo} from "./initialize_info";

export function initialize_djinni(data: GoldenSun, djinni_db: DjinnData[]) {
    let djinni_list: GameInfo["djinni_list"] = {};
    for (let i = 0; i < djinni_db.length; ++i) {
        const djinn_data = djinni_db[i];
        if (djinn_data.key_name) {
            if (djinn_data.ability_key_name !== djinn_data.key_name) {
                data.logger.log_message(
                    `Djinni '${djinn_data.key_name}' has '${djinn_data.ability_key_name}' as ability_key_name, but it must be the same as its key_name.`,
                    msg_types.ERROR
                );
            }
            djinni_list[djinn_data.key_name] = new Djinn(
                djinn_data.key_name,
                djinn_data.name,
                djinn_data.description,
                djinn_data.element,
                djinn_data.ability_key_name,
                djinn_data.hp_boost,
                djinn_data.pp_boost,
                djinn_data.atk_boost,
                djinn_data.def_boost,
                djinn_data.agi_boost,
                djinn_data.luk_boost,
                i
            );
        } else {
            data.logger.log_message("Djinni registered in db without a key name. Please double-check.");
        }
    }
    return djinni_list;
}
