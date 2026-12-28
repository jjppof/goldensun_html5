import {GoldenSun} from "../GoldenSun";
import {elements} from "../utils";
import {BattleAnimation, BattleAnimationRecipe} from "./BattleAnimation";
import {BattleStage} from "./BattleStage";
import {PlayerSprite} from "./PlayerSprite";

export enum animation_availability {
    AVAILABLE,
    NOT_AVAILABLE,
    NO_ANIMATION,
}

const ANIMATIONS_BASE_PATH = "assets/images/abilities_animations/";
const ANIMATIONS_DB_PATH = "assets/dbs/abilities_animations/";
const ANIMATION_SUFFIX = "_battle_animation";
const RECIPE_SUFFIX = "_battle_recipe";

export class BattleAnimationManager {
    public game: Phaser.Game;
    public data: GoldenSun;
    /** A fighter can use the same animation more than once in a round, so each key has a list. */
    private animations: {[key: string]: BattleAnimation[]};
    private not_available: Set<string>;
    private render_functions: Function[];

    constructor(game: Phaser.Game, data: GoldenSun) {
        this.game = game;
        this.data = data;
        this.animations = {};
        this.not_available = new Set();
        this.render_functions = [];
    }

    static get_animation_instance(
        game: Phaser.Game,
        data: GoldenSun,
        animation_recipe: BattleAnimationRecipe,
        mirrored_animation: boolean,
        element?: elements
    ) {
        return new BattleAnimation(
            game,
            data,
            animation_recipe.key_name,
            animation_recipe.sprites,
            animation_recipe.x_sequence,
            animation_recipe.y_sequence,
            animation_recipe.x_ellipse_axis_factor_sequence,
            animation_recipe.y_ellipse_axis_factor_sequence,
            animation_recipe.center_shift_sequence,
            animation_recipe.x_scale_sequence,
            animation_recipe.y_scale_sequence,
            animation_recipe.x_anchor_sequence,
            animation_recipe.y_anchor_sequence,
            animation_recipe.alpha_sequence,
            animation_recipe.rotation_sequence,
            animation_recipe.stage_angle_sequence,
            animation_recipe.hue_angle_sequence,
            animation_recipe.tint_sequence,
            animation_recipe.grayscale_sequence,
            animation_recipe.colorize_sequence,
            animation_recipe.glow_filter_sequence,
            animation_recipe.play_sequence,
            animation_recipe.set_frame_sequence,
            animation_recipe.blend_mode_sequence,
            animation_recipe.levels_filter_sequence,
            animation_recipe.color_blend_filter_sequence,
            animation_recipe.flame_filter_sequence,
            animation_recipe.alpha_gray_filter_sequence,
            animation_recipe.particles_sequence,
            animation_recipe.sfx_sequence,
            animation_recipe.blink_sequence,
            animation_recipe.shake_sequence,
            animation_recipe.texture_displacement_sequence,
            animation_recipe.misc_sequence,
            animation_recipe.lighting_sequence,
            animation_recipe.cast_type,
            animation_recipe.wait_for_cast_animation,
            animation_recipe.follow_caster,
            mirrored_animation,
            element
        );
    }

    /**
     * Loads the recipe and the spritesheet of a battle animation. The names of these files come from the given key and
     * must have the same letter case. Windows ignores differences in case, but the demo host doesn't.
     * If there's a valid recipe in the battle animation tester editor, it's used instead of the recipe file.
     * @param battle_anim_key the battle animation key of the ability.
     * @param caster_battle_key the battle key of the caster.
     * @param mirrored_animation whether the animation should be mirrored.
     * @returns returns the animation or null if this ability has no recipe.
     */
    async load_animation(battle_anim_key: string, caster_battle_key: string, mirrored_animation: boolean) {
        let editor_recipe: any = this.data.debug?.battle_anim_editor?.getValue();
        if (editor_recipe) {
            try {
                editor_recipe = JSON.parse(editor_recipe);
            } catch (e) {
                editor_recipe = null;
            }
        }
        if (this.not_available.has(battle_anim_key) || battle_anim_key === "no_animation") {
            return null;
        }
        const sprite_key = battle_anim_key + ANIMATION_SUFFIX;
        const recipe_key = battle_anim_key + RECIPE_SUFFIX;
        this.game.load.atlasJSONHash(
            sprite_key,
            `${ANIMATIONS_BASE_PATH}${battle_anim_key}.png`,
            `${ANIMATIONS_BASE_PATH}${battle_anim_key}.json`
        );
        this.game.load.json(recipe_key, `${ANIMATIONS_DB_PATH}${battle_anim_key}_db.json`);

        let load_complete_promise_resolve;
        const load_complete_promise = new Promise(resolve => (load_complete_promise_resolve = resolve));
        this.game.load.onLoadComplete.addOnce(load_complete_promise_resolve);
        this.game.load.start();
        await load_complete_promise;
        const animation_recipe: BattleAnimationRecipe = editor_recipe
            ? editor_recipe
            : this.game.cache.getJSON(recipe_key);
        if (animation_recipe) {
            const key = `${battle_anim_key}/${caster_battle_key}`;
            const animation = BattleAnimationManager.get_animation_instance(
                this.game,
                this.data,
                animation_recipe,
                mirrored_animation
            );
            this.animations[key] ??= [];
            this.animations[key].push(animation);
            return animation;
        } else {
            this.not_available.add(battle_anim_key);
            return null;
        }
    }

    animation_available(battle_anim_key: string, caster_battle_key: string) {
        const key = `${battle_anim_key}/${caster_battle_key}`;
        if (key in this.animations) return animation_availability.AVAILABLE;
        else if (battle_anim_key === "no_animation") return animation_availability.NO_ANIMATION;
        else return animation_availability.NOT_AVAILABLE;
    }

    get_animation(battle_anim_key: string, caster_battle_key: string) {
        const key = `${battle_anim_key}/${caster_battle_key}`;
        if (key in this.animations) return this.animations[key][this.animations[key].length - 1];
        return null;
    }

    async play(
        battle_anim_key: string,
        caster_battle_key: string,
        caster_sprite: PlayerSprite,
        targets_sprites: PlayerSprite[],
        allies_sprites: PlayerSprite[],
        enemies_sprites: PlayerSprite[],
        group_caster: Phaser.Group,
        group_taker: Phaser.Group,
        battle_stage: BattleStage,
        dodged_sprites: PlayerSprite[],
        ability_had_no_effect: boolean
    ) {
        const key = `${battle_anim_key}/${caster_battle_key}`;
        if (!(key in this.animations)) return;
        const animation = this.animations[key].pop();
        if (!this.animations[key].length) delete this.animations[key];
        const sprite_key = battle_anim_key + ANIMATION_SUFFIX;
        await this.play_animation(
            animation,
            caster_sprite,
            targets_sprites,
            allies_sprites,
            enemies_sprites,
            group_caster,
            group_taker,
            battle_stage,
            sprite_key,
            dodged_sprites,
            ability_had_no_effect
        );
    }

    async play_animation(
        animation: BattleAnimation,
        caster_sprite: PlayerSprite,
        targets_sprites: PlayerSprite[],
        allies_sprites: PlayerSprite[],
        enemies_sprites: PlayerSprite[],
        group_caster: Phaser.Group,
        group_taker: Phaser.Group,
        battle_stage: BattleStage,
        sprite_key?: string,
        dodged_sprites?: PlayerSprite[],
        ability_had_no_effect?: boolean
    ) {
        animation.initialize(
            caster_sprite,
            targets_sprites,
            allies_sprites,
            enemies_sprites,
            group_caster,
            group_taker,
            battle_stage.battle_group,
            battle_stage,
            [battle_stage.battle_bg, battle_stage.battle_bg2],
            sprite_key,
            dodged_sprites,
            ability_had_no_effect
        );
        let play_promise_resolve;
        const play_promise = new Promise(resolve => {
            play_promise_resolve = resolve;
        });
        const render_function = animation.render.bind(animation);
        this.render_functions.push(render_function);
        animation.play(play_promise_resolve);
        await play_promise;
        this.render_functions = this.render_functions.filter(f => f !== render_function);
        this.data.battle_instance.battle_stage.enemies_info.forEach(info => info.sprite.reset_hue_angle());
    }

    render() {
        if (this.render_functions.length) {
            this.render_functions.forEach(f => f());
        }
    }

    destroy() {
        for (let key in this.animations) {
            const battle_anim_key = key.split("/")[0];
            this.game.cache.removeTextureAtlas(battle_anim_key + ANIMATION_SUFFIX);
            this.game.cache.removeJSON(battle_anim_key + RECIPE_SUFFIX);
        }
    }
}
