// Checks a change with one command: types, formatting, JSON files and a real boot of the game, side by side.
// Usage and examples are in SKILL.md. Nothing is written inside the repository.
const {spawn} = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT = path.resolve(__dirname, "../../..");
const WORK = path.join(os.tmpdir(), "gshtml5-smoke");
const SHOTS = path.join(WORK, "shots");
const TYPE_CHECK = ["node_modules/typescript/bin/tsc", "--noEmit", "-p", "tsconfig.json", "--pretty", "false"];
const FORMAT_CHECK = ["node_modules/prettier/bin-prettier.js", "--check", "base/**/*.ts"];
const DBS_CHECK = path.join(__dirname, "check_dbs.js");
const BOOT_LIMIT = 90000;
const ANIMATION_LIMIT = 35000;
const PARALLEL_BOOTS = 3;
const KEEP_RESULTS = 2 * 60 * 60 * 1000;
const UNCHANGED = "sources unchanged since it last passed";

const read_json = file => JSON.parse(fs.readFileSync(path.join(ROOT, file), "utf8"));
const seconds_since = start => (Date.now() - start) / 1000;

function parse_args(argv) {
    const options = {maps: [], init: {}, storage: {}, anims: [], all_enemies: false, script: null, seconds: 3};
    const set_pair = (target, pair) => {
        const split_at = pair.indexOf("=");
        if (split_at < 1) throw new Error(`Expected key=value, got "${pair}".`);
        const raw_value = pair.slice(split_at + 1);
        try {
            target[pair.slice(0, split_at)] = JSON.parse(raw_value);
        } catch {
            target[pair.slice(0, split_at)] = raw_value;
        }
    };
    for (let i = 0; i < argv.length; ++i) {
        const name = argv[i];
        const value = () => {
            if (argv[i + 1] === undefined) throw new Error(`${name} needs a value.`);
            return argv[++i];
        };
        if (name === "--map") options.maps.push(value());
        else if (name === "--all-maps") options.maps = read_json("assets/dbs/maps_db.json").map(map => map.key_name);
        else if (name === "--init") set_pair(options.init, value());
        else if (name === "--storage") set_pair(options.storage, value());
        else if (name === "--anim") options.anims.push(value());
        else if (name === "--all-anims") options.anims = get_animated_abilities();
        else if (name === "--all-enemies") options.all_enemies = true;
        else if (name === "--script") options.script = path.resolve(value());
        else if (name === "--seconds") options.seconds = Number(value());
        else throw new Error(`Unknown option ${name}. See SKILL.md.`);
    }
    if (options.script && !fs.existsSync(options.script)) throw new Error(`There is no file ${options.script}`);
    return options;
}

function list_files(dir) {
    return fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
        const full_path = path.join(dir, entry.name);
        return entry.isDirectory() ? list_files(full_path) : [full_path];
    });
}

// The type check, formatting and bundle depend only on these files, so their fingerprint identifies the result. The check
// of the databases also depends on the extra files.
function get_fingerprint(extra_files = []) {
    const settings = [
        ".editorconfig",
        ".prettierrc",
        "node_modules/.package-lock.json", // every installed version
        "package.json",
        "tsconfig.json",
        "webpack.config.common.js",
        "webpack.config.dev.js",
    ].map(name => path.join(ROOT, name));
    const sources = ["base", "types"].flatMap(name => list_files(path.join(ROOT, name)));
    const hash = crypto.createHash("sha1");
    for (const file of [...sources, ...settings.filter(fs.existsSync), ...extra_files].sort()) {
        hash.update(path.relative(ROOT, file)).update(fs.readFileSync(file));
    }
    return hash.digest("hex").slice(0, 16);
}

// Every version of the sources leaves a bundle of about 15 MB behind.
function remove_old_results() {
    for (const name of fs.readdirSync(WORK).filter(name => /^(build|dist|passed|profile)-/.test(name))) {
        const file = path.join(WORK, name);
        if (Date.now() - fs.statSync(file).mtimeMs > KEEP_RESULTS) fs.rmSync(file, {recursive: true, force: true});
    }
}

// Runs a Node tool, unless it already passed on exactly these sources. Failures are never remembered.
function run_node(label, args, fingerprint) {
    const passed = path.join(WORK, `passed-${label}-${fingerprint}`);
    if (fs.existsSync(passed)) return Promise.resolve({label, ok: true, seconds: 0, note: UNCHANGED});
    return new Promise(resolve => {
        const start = Date.now();
        const child = spawn(process.execPath, args, {cwd: ROOT, stdio: ["ignore", "pipe", "pipe"]});
        let output = "";
        child.stdout.on("data", chunk => (output += chunk));
        child.stderr.on("data", chunk => (output += chunk));
        child.on("close", code => {
            if (code === 0) fs.writeFileSync(passed, "");
            resolve({label, ok: code === 0, seconds: seconds_since(start), details: output.trim().split(/\r?\n/)});
        });
    });
}

// The engine logs bad JSON and carries on, and lazy maps and animation recipes only load when used.
function check_json() {
    const start = Date.now();
    const details = [];
    for (const file of list_files(path.join(ROOT, "assets")).filter(name => name.endsWith(".json"))) {
        const name = path.relative(ROOT, file).replace(/\\/g, "/");
        let content;
        try {
            content = JSON.parse(fs.readFileSync(file, "utf8"));
        } catch (error) {
            details.push(`${name}: ${error.message}`);
            continue;
        }
        if (!name.startsWith("assets/maps/")) continue;
        // Tiled stores events, NPCs and objects as JSON written inside string properties.
        for (const [key, value] of Object.entries(content.properties ?? {})) {
            if (!/^(tile_event|npc|interactable_object|game_event)\/|game_events$/.test(key)) continue;
            try {
                JSON.parse(value);
            } catch (error) {
                details.push(`${name}, property "${key}": ${error.message}`);
            }
        }
    }
    return {label: "json", ok: !details.length, seconds: seconds_since(start), details};
}

// Bundles into the temp folder, so dist/ is left alone. It is built in a private folder and then renamed, so runs side
// by side never see half a bundle.
async function make_bundle(fingerprint) {
    const start = Date.now();
    const dist = path.join(WORK, `dist-${fingerprint}`);
    if (fs.existsSync(dist)) {
        fs.utimesSync(dist, new Date(), new Date()); // still in use, so other runs shouldn't remove it
        return {label: "bundle", ok: true, seconds: 0, note: UNCHANGED, dist};
    }
    const build_dir = fs.mkdtempSync(path.join(WORK, "build-"));
    const webpack = require("webpack");
    const config = require(path.join(ROOT, "webpack.config.dev.js"));
    config.context = ROOT;
    config.devtool = "eval";
    config.output = {...config.output, path: build_dir};
    config.module.rules[0].use[0].options.transpileOnly = true; // types are checked by tsc, in parallel
    const stats = await new Promise((resolve, reject) =>
        webpack(config, (error, result) => (error ? reject(error) : resolve(result)))
    );
    const details = stats
        .toJson({all: false, errors: true})
        .errors.map(error => `${error.moduleName}: ${error.message}`);
    if (!details.length && !fs.existsSync(dist)) fs.renameSync(build_dir, dist);
    else fs.rmSync(build_dir, {recursive: true, force: true});
    return {label: "bundle", ok: !details.length, seconds: seconds_since(start), details, dist};
}

// Uses the arrival point of a teleport that leads to the map, so the hero starts somewhere valid.
function get_spawn_settings(map_key) {
    const maps = read_json("assets/dbs/maps_db.json");
    if (!maps.some(map => map.key_name === map_key)) {
        throw new Error(`No map "${map_key}". Known maps: ${maps.map(map => map.key_name).join(", ")}.`);
    }
    if (read_json("assets/init.json").map_key_name === map_key) return {};
    const find_teleport = value => {
        if (!value || typeof value !== "object") return null;
        if (value.type === "teleport" && value.target === map_key) return value;
        for (const child of Object.values(value)) {
            const found = find_teleport(child);
            if (found) return found;
        }
        return null;
    };
    for (const map of maps) {
        for (const property of Object.values(read_json(map.tileset_files.json).properties ?? {})) {
            if (typeof property !== "string" || !property.includes(map_key)) continue;
            let teleport = null;
            try {
                teleport = find_teleport(JSON.parse(property));
            } catch {
                continue; // reported by check_json
            }
            if (teleport) {
                return {
                    map_key_name: map_key,
                    x_tile_position: teleport.x_target,
                    y_tile_position: teleport.y_target,
                    collision_layer: teleport.dest_collision_layer ?? 0,
                };
            }
        }
    }
    throw new Error(
        `No teleport leads to "${map_key}". Pass --init map_key_name, x_tile_position and y_tile_position.`
    );
}

// One ability for each recipe file. Recipes that no ability points at are listed, since they can't be played.
function get_animated_abilities() {
    const abilities = read_json("assets/dbs/abilities_db.json");
    return fs.readdirSync(path.join(ROOT, "assets/dbs/abilities_animations")).flatMap(file => {
        const recipe = file.replace("_db.json", "");
        const ability = abilities.find(data => data.battle_animation_key === recipe);
        if (!ability) console.log(`note  no ability has battle_animation_key "${recipe}", so ${file} is not played`);
        return ability ? [ability.key_name] : [];
    });
}

function get_jobs(options) {
    if (options.anims.length) {
        const count = Math.min(PARALLEL_BOOTS, options.anims.length);
        return Array.from({length: count}, (_, job_index) => ({
            name: `battle${count > 1 ? job_index + 1 : ""}`,
            init: {start_battle_tester_on_init: true},
            anims: options.anims.filter((_, index) => index % count === job_index),
        }));
    }
    if (options.maps.length) {
        return options.maps.map(map_key => ({name: map_key, init: get_spawn_settings(map_key), anims: []}));
    }
    return [{name: "default", init: {}, anims: []}];
}

function boot(job, options, dist) {
    return new Promise(resolve => {
        const start = Date.now();
        const profile = fs.mkdtempSync(path.join(WORK, "profile-"));
        const result_file = path.join(profile, "result.json");
        const env = {...process.env};
        delete env.ELECTRON_RUN_AS_NODE; // set by some editors, would start Electron as plain Node
        env.GS_SMOKE = JSON.stringify({
            root: ROOT,
            dist,
            profile,
            result_file,
            shots: SHOTS,
            name: job.name,
            anims: job.anims,
            all_enemies: options.all_enemies,
            script: options.script,
            seconds: options.seconds,
            overrides: {
                "/assets/init.json": {
                    skip_start_menu: true,
                    ...job.init,
                    ...options.init,
                },
                "/assets/dbs/storage_db.json": options.storage,
            },
        });
        const child = spawn(require("electron"), [path.join(__dirname, "boot.js")], {env, stdio: "ignore"});
        const timer = setTimeout(() => child.kill(), BOOT_LIMIT + job.anims.length * ANIMATION_LIMIT);
        child.on("exit", () => {
            clearTimeout(timer);
            let report;
            try {
                report = JSON.parse(fs.readFileSync(result_file, "utf8"));
            } catch {
                report = {errors: [`Electron stopped without a report after ${seconds_since(start).toFixed(0)} s.`]};
            }
            try {
                fs.rmSync(profile, {recursive: true, force: true, maxRetries: 10, retryDelay: 200});
            } catch {} // Electron can hold its profile a moment longer; it is only a temp folder
            const details = [
                ...(report.errors ?? []),
                ...(report.missing ?? []).map(file => `missing file: ${file}`),
                ...(report.warnings ?? []),
            ];
            resolve({
                label: `boot ${job.name}`,
                ok: !details.length,
                seconds: seconds_since(start),
                details,
                ...report,
            });
        });
    });
}

function print(result) {
    const note = result.note ? `  ${result.note}` : "";
    console.log(`${result.ok ? "ok  " : "FAIL"}  ${result.label.padEnd(20)} ${result.seconds.toFixed(1)}s${note}`);
    if (!result.ok) {
        result.details.slice(0, 25).forEach(line => console.log(`        ${line}`));
        if (result.details.length > 25) console.log(`        ...and ${result.details.length - 25} more`);
    }
    if (result.played?.length) console.log(`        played: ${result.played.join(", ")}`);
    if (result.result !== undefined) console.log(`        script returned: ${JSON.stringify(result.result)}`);
    const files = result.files ?? [];
    if (files.length === 1) console.log(`        ${files[0]}`);
    if (files.length > 1) console.log(`        in ${SHOTS}: ${files.map(file => path.basename(file)).join(", ")}`);
    return result.ok;
}

async function main() {
    const options = parse_args(process.argv.slice(2));
    if (!fs.existsSync(path.join(ROOT, "node_modules/electron"))) {
        throw new Error("Dependencies are missing. Run: npm install --legacy-peer-deps");
    }
    fs.mkdirSync(SHOTS, {recursive: true});
    remove_old_results();
    const fingerprint = get_fingerprint();
    const databases = [...list_files(path.join(ROOT, "assets/dbs")), path.join(ROOT, "assets/init.json")];
    const jobs = get_jobs(options);

    let all_ok = true;
    const report = result => (all_ok = print(result) && all_ok);
    const checks = [
        run_node("types", TYPE_CHECK, fingerprint),
        run_node("dbs", [DBS_CHECK], get_fingerprint([...databases, DBS_CHECK])),
        run_node("format", FORMAT_CHECK, fingerprint),
    ].map(check => check.then(report));
    report(check_json());
    const bundle = await make_bundle(fingerprint);
    report(bundle);
    if (bundle.ok) {
        const queue = [...jobs];
        const worker = async () => {
            while (queue.length) report(await boot(queue.shift(), options, bundle.dist));
        };
        await Promise.all(Array.from({length: Math.min(PARALLEL_BOOTS, jobs.length)}, worker));
    }
    await Promise.all(checks);
    console.log(all_ok ? "\nAll checks passed." : "\nSome checks failed.");
    process.exitCode = all_ok ? 0 : 1;
}

main().catch(error => {
    console.error(error.message);
    process.exitCode = 2;
});
