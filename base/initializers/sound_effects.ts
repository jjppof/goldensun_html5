import {GoldenSun} from "../GoldenSun";

/** The content of se_db.json: groups of sounds that share the same audio file. */
export type SoundEffectsData = {
    [se_key: string]: {
        audio: string;
        json: {
            /** The position of each sound in the audio file, in seconds. */
            spritemap: {
                [sound_key: string]: {
                    start: number;
                    end: number;
                    loop?: boolean;
                };
            };
        };
    };
};

export function initialize_se(
    game: Phaser.Game,
    data: GoldenSun,
    se_data: SoundEffectsData,
    load_promise_resolve: () => void
) {
    const promises: Promise<void>[] = [];
    for (let se_key in se_data) {
        const audio_data = se_data[se_key];
        const loader = game.load.audiosprite(se_key, audio_data.audio, null, audio_data.json);
        let promise_resolve: () => void;
        promises.push(new Promise(resolve => (promise_resolve = resolve)));
        loader.onLoadComplete.addOnce(() => {
            data.audio.add_se(se_key);
            promise_resolve();
        });
    }
    game.load.start();
    data.set_whats_loading("sounds");
    Promise.all(promises).then(load_promise_resolve);
}
