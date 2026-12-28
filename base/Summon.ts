import {ElementalValues} from "./utils";

/** An entry of summons_db.json. */
export type SummonData = {
    key_name: string;
    available: boolean;
    requirements: ElementalValues;
};

export class Summon {
    public key_name: string;
    public index: number;
    public requirements: ElementalValues;
    public available: boolean;

    constructor(key_name: string, index: number, requirements: ElementalValues, available: boolean) {
        this.key_name = key_name;
        this.index = index;
        this.requirements = requirements;
        this.available = available;
    }
}
