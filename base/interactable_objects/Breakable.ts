import {ControllableChar} from "../ControllableChar";
import {base_actions, get_centered_pos_in_px} from "../utils";
import {InteractableObjects} from "./InteractableObjects";

/**
 * An interactable object that can be broken by a ControllableChar when jumping on it.
 */
export class Breakable extends InteractableObjects {
    private static readonly DOWN_DUST_COUNT = 7;
    private static readonly DOWN_FRAME_RATE = 20;
    private static readonly BROKEN_DUST_COUNT = 8;
    private static readonly BROKEN_DUST_DURATION = 300;

    private _one_level_broken: boolean;
    private _two_level_broken: boolean;

    constructor(...args: ConstructorParameters<typeof InteractableObjects>) {
        super(...args);
        this._breakable = true;
        this._one_level_broken = this.snapshot_info?.state_by_type.breakable.one_level_broken ?? false;
        this._two_level_broken = this.snapshot_info?.state_by_type.breakable.two_level_broken ?? false;
    }

    get one_level_broken() {
        return this._one_level_broken;
    }

    get two_level_broken() {
        return this._two_level_broken;
    }

    intialize_breakable() {
        if (this.two_level_broken) {
            this.sprite.visible = false;
        }
    }

    break(char: ControllableChar) {
        if (this.one_level_broken) {
            this.break_entire_pillar(char);
        } else {
            this.first_level_break(char);
        }
    }

    private async first_level_break(char: ControllableChar) {
        char.misc_busy = true;
        this._one_level_broken = true;

        char.play(base_actions.IDLE);
        this.play(this.current_action, "to_break");
        this.data.audio.play_se("actions/first_break");

        await this.blink(2, 50);
        await this.down_dust_animation(char);
        char.misc_busy = false;
    }

    private async break_entire_pillar(char: ControllableChar) {
        char.misc_busy = true;
        char.play(base_actions.IDLE);
        char.toggle_collision(false);

        this.data.audio.play_se("actions/full_break");

        this.data.camera.enable_shake();
        await this.down_dust_animation(char);
        this.data.camera.disable_shake();

        this.play(this.current_action, "broken");

        let fall_resolve;
        const fall_promise = new Promise(resolve => (fall_resolve = resolve));
        const bounce_tween = this.game.add.tween(char.body).to({y: this.y}, 500, Phaser.Easing.Bounce.Out, true);
        bounce_tween.start();
        bounce_tween.onComplete.addOnce(fall_resolve);
        bounce_tween.onUpdateCallback(() => {
            char.update_shadow();
        });

        let resolve_dust: () => void;
        const dust_promise = new Promise<void>(resolve => (resolve_dust = resolve));
        const timer = this.game.time.events.add(300, async () => {
            this.sprite.visible = false;
            this._two_level_broken = true;
            this.data.camera.enable_shake();
            await this.spread_dust(
                get_centered_pos_in_px(this.tile_x_pos, this.data.map.tile_width),
                get_centered_pos_in_px(this.tile_y_pos, this.data.map.tile_height),
                Breakable.BROKEN_DUST_COUNT,
                Breakable.BROKEN_DUST_DURATION
            );
            this.data.camera.disable_shake();
            resolve_dust();
        });
        timer.timer.start();

        await Promise.all([dust_promise, fall_promise]);

        this.data.collision.change_map_body(this.base_collision_layer);
        this.get_events().forEach(event => {
            if (event.is_active_at_direction()) {
                event.deactivate();
                event.activation_collision_layers.forEach(collision_layer => {
                    this.data.map.set_collision_in_tile(event.x, event.y, true, collision_layer);
                });
            } else {
                event.activate();
            }
        });
        this.destroy_body();
        char.toggle_collision(true);
        char.misc_busy = false;
    }

    private async down_dust_animation(char: ControllableChar) {
        const promises = new Array<Promise<void>>(Breakable.DOWN_DUST_COUNT);
        const dust_sprite_base = this.data.info.misc_sprite_base_list[Breakable.DUST_KEY];
        const dust_key = dust_sprite_base.getSpriteKey(Breakable.DUST_KEY);
        for (let i = 0; i < Breakable.DOWN_DUST_COUNT; ++i) {
            const start_x = char.x - (this.data.map.tile_width >> 1) + Math.random() * this.data.map.tile_width;
            const start_y = char.y + Math.random() * this.data.map.tile_height + (this.data.map.tile_height >> 1);
            const dust_sprite: Phaser.Sprite = this.data.middlelayer_group.create(start_x, start_y, dust_key);
            dust_sprite.base_collision_layer = char.collision_layer;
            dust_sprite.anchor.setTo(0.5, 0.5);
            dust_sprite.scale.setTo(0.7, 0.7);
            this.game.add.tween(dust_sprite).to(
                {
                    y: start_y + (this.data.map.tile_height >> 1),
                },
                300,
                Phaser.Easing.Linear.None,
                true
            );
            dust_sprite_base.setAnimation(dust_sprite, Breakable.DUST_KEY);
            const animation_key = dust_sprite_base.getAnimationKey(Breakable.DUST_KEY, Breakable.DUST_ANIM_KEY);
            let resolve_func: () => void;
            promises[i] = new Promise<void>(resolve => (resolve_func = resolve));
            dust_sprite.animations.getAnimation(animation_key).onComplete.addOnce(() => {
                dust_sprite.destroy();
                resolve_func();
            });
            const frame_name = dust_sprite_base.getFrameName(Breakable.DUST_KEY, Breakable.DUST_ANIM_KEY, 2);
            dust_sprite.frameName = frame_name;
            dust_sprite.animations.play(animation_key, Breakable.DOWN_FRAME_RATE);
        }
        this.data.map.sort_sprites();
        await Promise.all(promises);
    }
}
