// Electron side of smoke.js: serves the repository, boots the game in an offscreen window and writes a report.
// Started by smoke.js, which passes its settings in GS_SMOKE.
const {app, BrowserWindow, session} = require("electron");
const fs = require("fs");
const http = require("http");
const path = require("path");

const config = JSON.parse(process.env.GS_SMOKE);
const READY_LIMIT = 45000;
const MIME = {
    ".css": "text/css",
    ".fnt": "text/xml",
    ".html": "text/html",
    ".jpg": "image/jpeg",
    ".js": "text/javascript",
    ".json": "application/json",
    ".ogg": "audio/ogg",
    ".png": "image/png",
};

const report = {errors: [], warnings: [], missing: [], played: [], files: []};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Windows and macOS ignore case in file names, the demo host does not. Look names up exactly, as it would.
const folders = {};
function find_file(url_path) {
    if (url_path.startsWith("/dist/")) return path.join(config.dist, path.basename(url_path));
    let current = config.root;
    for (const part of url_path.split("/").filter(Boolean)) {
        folders[current] ??= fs.readdirSync(current);
        if (!folders[current].includes(part)) {
            const similar = folders[current].find(name => name.toLowerCase() === part.toLowerCase());
            report_missing(url_path, similar);
            return null;
        }
        current = path.join(current, part);
    }
    return current;
}

function report_missing(url_path, similar) {
    if (similar) {
        report.missing.push(`${url_path} (on disk it is "${similar}"; breaks on case-sensitive hosts)`);
    } else if (!url_path.startsWith("/assets/images/abilities_animations/")) {
        report.missing.push(url_path); // the exception: the engine always asks for sprites, but not every recipe has any
    }
}

function serve(request, response) {
    const url_path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    const file = find_file(url_path);
    if (!file) {
        response.writeHead(404);
        response.end();
        return;
    }
    let body = fs.readFileSync(file);
    if (config.overrides[url_path]) {
        body = JSON.stringify({...JSON.parse(body), ...config.overrides[url_path]});
    } else if (url_path === "/index.html") {
        body = String(body).replace("<head>", `<head><script>${COLLECT_ERRORS}</script>`);
    }
    response.writeHead(200, {"content-type": MIME[path.extname(file)] ?? "application/octet-stream"});
    response.end(body);
}

const COLLECT_ERRORS = `
    window.smoke = {errors: [], shots: []};
    window.addEventListener("error", e => smoke.errors.push(e.error?.stack ?? e.message));
    window.addEventListener("unhandledrejection", e => smoke.errors.push("Unhandled: " + (e.reason?.stack ?? e.reason)));
`;

// Available to --script files, along with "data", the GoldenSun instance.
const HELPERS = `
    const data = window.GoldenSun;
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    const until = async (condition, limit = 15000) => {
        for (const start = Date.now(); !condition(); await sleep(50)) {
            if (Date.now() - start > limit) throw new Error("Timed out waiting for: " + condition);
        }
    };
    const grab = () => {
        data.game.renderer.render(data.game.stage);
        const canvas = document.createElement("canvas");
        canvas.width = data.game.canvas.width;
        canvas.height = data.game.canvas.height;
        canvas.getContext("2d").drawImage(data.game.canvas, 0, 0);
        return canvas;
    };
    const shot = name => {
        const small = grab();
        const big = document.createElement("canvas");
        big.width = small.width * 3;
        big.height = small.height * 3;
        const context = big.getContext("2d");
        context.imageSmoothingEnabled = false;
        context.drawImage(small, 0, 0, big.width, big.height);
        smoke.shots.push({name: settings.job + "-" + name, url: big.toDataURL()});
    };
    const press = async (button, ms = 80) => {
        const keyCode = Phaser.KeyCode[data.dbs.init_db.default_inputs[button]];
        if (!keyCode) throw new Error("Unknown button " + button);
        window.dispatchEvent(new KeyboardEvent("keydown", {keyCode, which: keyCode, bubbles: true}));
        await sleep(ms);
        window.dispatchEvent(new KeyboardEvent("keyup", {keyCode, which: keyCode, bubbles: true}));
        await sleep(80);
    };
`;

// Plays one battle animation in the engine's own animation tester and lays 16 of its frames out on one image.
const PLAY_ANIMATION = `
    const ability = data.info.abilities_list[settings.anim];
    if (!ability) throw new Error(settings.anim + " is not in abilities_db.json");
    const recipe = "/assets/dbs/abilities_animations/" + ability.battle_animation_key + "_db.json";
    if (!(await fetch(recipe)).ok) throw new Error(settings.anim + " has no usable recipe: " + recipe);
    const tester = data.debug.battle_anim_tester;
    await until(() => tester.initialized && Object.keys(tester.enemies_map_sprite ?? {}).length);
    await sleep(500);
    const frames = [];
    let done = false;
    const start = performance.now();
    tester.fire_animation(settings.anim, settings.all_enemies).then(() => (done = true));
    while (!done && performance.now() - start < 30000) {
        if (tester.animation_manager.render_functions.length) {
            frames.push({time: performance.now() - start, canvas: grab()});
        }
        await sleep(40);
    }
    if (!done) throw new Error(settings.anim + " never finished: one of its steps never resolved its promise.");
    if (!frames.length) throw new Error(settings.anim + " finished without drawing a frame.");
    const picked = Array.from({length: 16}, (_, i) => frames[Math.round((i * (frames.length - 1)) / 15)]);
    const sheet = document.createElement("canvas");
    sheet.width = 4 * 240;
    sheet.height = 4 * 160;
    const context = sheet.getContext("2d");
    context.font = "10px monospace";
    picked.forEach((frame, i) => {
        const x = (i % 4) * 240;
        const y = Math.floor(i / 4) * 160;
        context.drawImage(frame.canvas, x, y);
        context.fillStyle = "white";
        context.fillText(Math.round(frame.time - frames[0].time) + " ms", x + 4, y + 11);
    });
    smoke.shots.push({name: "anim-" + settings.anim, url: sheet.toDataURL()});
    return Math.round(frames[frames.length - 1].time - frames[0].time);
`;

app.setPath("userData", config.profile);
app.commandLine.appendSwitch("lang", "en-US"); // the engine picks the AZERTY key map from the browser language

app.whenReady()
    .then(run)
    .catch(error => report.errors.push(error.stack))
    .finally(() => {
        fs.writeFileSync(config.result_file, JSON.stringify(report));
        app.exit(0);
    });

async function run() {
    const server = http.createServer(serve);
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
        callback({cancel: /^(https?|wss?):/.test(details.url) && !details.url.startsWith(origin)});
    });

    // Offscreen keeps the game loop at 60 fps. In a hidden window it drops to about 1 fps.
    const window = new BrowserWindow({show: false, webPreferences: {offscreen: true, backgroundThrottling: false}});
    window.webContents.setFrameRate(60);
    window.webContents.setAudioMuted(true);
    window.webContents.on("console-message", ({level, message}) => {
        if (/^GSHTML5 - .*\[(WARNING|ERROR)\]/.test(message)) report.warnings.push(`engine log: ${message}`);
        else if (level === "error" && !/^(Uncaught|Failed to load resource)/.test(message)) report.errors.push(message);
    });
    window.webContents.on("render-process-gone", (_, details) => {
        report.errors.push(`The page crashed: ${details.reason}`);
    });
    const evaluate = code => window.webContents.executeJavaScript(code, true);

    await window.loadURL(`${origin}/index.html`);
    const start = Date.now();
    while (!(await evaluate("Boolean(window.GoldenSun?.assets_loaded)"))) {
        const has_failed = await evaluate("window.smoke.errors.length > 0");
        if (has_failed || Date.now() - start > READY_LIMIT) {
            report.errors.push("The game never finished loading.");
            break;
        }
        await sleep(200);
    }
    if (!report.errors.length) {
        for (const [index, anim] of config.anims.entries()) {
            const duration = await run_in_page(evaluate, PLAY_ANIMATION, anim);
            if (duration) report.played.push(`${anim} ${duration} ms`);
            if (await evaluate("GoldenSun.debug.battle_anim_tester.playing_animation")) {
                const skipped = config.anims.slice(index + 1);
                if (skipped.length) report.errors.push(`Not played, because ${anim} got stuck: ${skipped.join(", ")}`);
                break;
            }
        }
        if (!config.anims.length) {
            await sleep(config.seconds * 1000);
            await run_in_page(evaluate, 'shot("screen")');
        }
        if (config.script) {
            report.result = await run_in_page(evaluate, fs.readFileSync(config.script, "utf8"));
        }
        report.note = await evaluate(`(() => {
            const {map, hero, game} = window.GoldenSun;
            return map.key_name + ", hero at " + hero.tile_x_pos + "," + hero.tile_y_pos + ", " + map.npcs.length +
                " npcs, " + map.interactable_objects.length + " objects, " + game.time.fps + " fps";
        })()`);
        if (await evaluate("GoldenSun.game.time.fps < 5")) report.errors.push("The game loop is not running.");
    }
    const page = await evaluate("window.smoke");
    report.errors.push(...page.errors);
    for (const {name, url} of page.shots) {
        const file = path.join(config.shots, `${name}.png`);
        fs.writeFileSync(file, Buffer.from(url.split(",")[1], "base64"));
        report.files.push(file);
    }
}

function run_in_page(evaluate, code, anim) {
    return evaluate(`(async () => {
        const settings = ${JSON.stringify({job: config.name, anim, all_enemies: config.all_enemies})};
        ${HELPERS}
        try {
            return await (async () => {${code}\n})();
        } catch (error) {
            smoke.errors.push(error.stack);
        }
    })()`);
}
