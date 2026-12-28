import {ItemEffectData} from "./Effect";
import {elements} from "./utils";

export enum item_types {
    WEAPONS = "weapons",
    ARMOR = "armor",
    CHEST_PROTECTOR = "chest_protector",
    HEAD_PROTECTOR = "head_protector",
    LEG_PROTECTOR = "leg_protector",
    ABILITY_GRANTOR = "ability_grantor",
    CLASS_CHANGER = "class_changer",
    RING = "ring",
    UNDERWEAR = "underwear",
    GENERAL_ITEM = "general_item",
}

export const item_types_sort_priority = {
    [item_types.GENERAL_ITEM]: 10,
    [item_types.WEAPONS]: 9,
    [item_types.CHEST_PROTECTOR]: 8,
    [item_types.HEAD_PROTECTOR]: 7,
    [item_types.ARMOR]: 6,
    [item_types.LEG_PROTECTOR]: 5,
    [item_types.ABILITY_GRANTOR]: 4,
    [item_types.RING]: 3,
    [item_types.UNDERWEAR]: 2,
    [item_types.CLASS_CHANGER]: 1,
};

export enum use_types {
    MULTIPLE_USES = "multiple_uses",
    SINGLE_USE = "single_use",
    BREAKS_WHEN_USE = "breaks_when_use",
    NO_USE = "no_use",
}

export enum weapon_types {
    NOT_A_WEAPON = "not_a_weapon",
    LONG_SWORD = "sword",
    LIGHT_BLADE = "light_blade",
    AXE = "axe",
    MACE = "mace",
    STAFF = "staff",
}

/** An entry of items_db.json. */
export type ItemData = {
    key_name: string;
    name: string;
    type: item_types;
    description: string;
    use_type: use_types;
    curses_when_equipped: boolean;
    cant_be_removed: boolean;
    rare_item: boolean;
    important_item: boolean;
    carry_up_to_30: boolean;
    effects: ItemEffectData[];
    element: elements;
    /** An ability key name. Empty if this item doesn't unleash an ability. */
    unleash_ability: string;
    unleash_rate: number;
    /** An ability key name. Empty if this item can't be used. */
    use_ability: string;
    equipable_chars: string[];
    price: number;
    /** An ability key name. Empty if this item doesn't grant an ability. */
    granted_ability: string;
    granted_class_type?: number;
    weapon_type?: weapon_types;
    /** The items that can be forged from this one. */
    items_after_forge?: {
        key_name: string;
        chance: number;
    }[];
};

export class Item {
    public static readonly BREAKS_CHANCE = 1 / 8;

    public key_name: string;
    public name: string;
    public type: item_types;
    public description: string;
    public use_type: use_types;
    public curses_when_equipped: boolean;
    public cant_be_removed: boolean;
    public rare_item: boolean;
    public important_item: boolean;
    public carry_up_to_30: boolean;
    public effects: ItemEffectData[];
    public element: elements;
    public unleash_ability: string;
    public unleash_rate: number;
    public use_ability: string;
    public equipable_chars: string[];
    public price: number;
    public granted_ability: string;
    public equipable: boolean;
    public granted_class_type: number;
    public weapon_type: weapon_types;
    public items_after_forge: ItemData["items_after_forge"];
    public index: number;

    constructor(
        key_name: string,
        name: string,
        type: item_types,
        description: string,
        use_type: use_types,
        curses_when_equipped: boolean,
        cant_be_removed: boolean,
        rare_item: boolean,
        important_item: boolean,
        carry_up_to_30: boolean,
        effects: ItemEffectData[],
        element: elements,
        unleash_ability: string,
        unleash_rate: number,
        use_ability: string,
        equipable_chars: string[],
        price: number,
        granted_ability: string,
        granted_class_type: number,
        weapon_type: weapon_types,
        items_after_forge: ItemData["items_after_forge"],
        index: number
    ) {
        this.key_name = key_name;
        this.name = name;
        this.type = type;
        this.description = description;
        this.use_type = use_type;
        this.curses_when_equipped = curses_when_equipped;
        this.cant_be_removed = cant_be_removed;
        this.rare_item = rare_item;
        this.important_item = important_item;
        this.carry_up_to_30 = carry_up_to_30;
        this.effects = effects;
        this.element = element;
        this.unleash_ability = unleash_ability;
        this.unleash_rate = unleash_rate;
        this.use_ability = use_ability;
        this.equipable_chars = equipable_chars;
        this.price = price;
        this.granted_ability = granted_ability;
        this.equipable = this.type === item_types.GENERAL_ITEM ? false : true;
        this.granted_class_type = granted_class_type;
        this.weapon_type = weapon_type ?? weapon_types.NOT_A_WEAPON;
        this.items_after_forge = items_after_forge ?? [];
        this.index = index;
    }
}
