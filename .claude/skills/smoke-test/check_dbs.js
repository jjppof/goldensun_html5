// Checks that init.json and the files in assets/dbs match their types in base/. The engine doesn't notice a misspelled
// property, for example. smoke.js runs this, but it also works alone.
const fs = require("fs");
const path = require("path");
const ts = require("typescript");

const ROOT = path.resolve(__dirname, "../../..").replace(/\\/g, "/");

// Enums don't accept the plain strings of a JSON file, so Json replaces their members by their values.
const HELPER_TYPES = `
    type Json<T> = T extends string ? \`\${T}\`
        : T extends number ? \`\${T}\` extends \`\${infer Value extends number}\` ? Value : never
        : T extends object ? {[Key in keyof T]: Json<T[Key]>}
        : T;
    type Databases = import("${ROOT}/base/initializers/databases_loader").Databases;
    type SoundEffects = import("${ROOT}/base/initializers/sound_effects").SoundEffectsData;
    type Recipe = import("${ROOT}/base/battle/BattleAnimation").BattleAnimationRecipe;
    type RecipeOrIndex<Name> = Name extends keyof Databases ? Databases[Name] : Recipe;
    type Entries<Database> = Database extends unknown[] ? Database : Database[keyof Database][];
`.replace(/\s+/g, " ");

function list_json_files(folder) {
    return fs.readdirSync(path.join(ROOT, folder), {withFileTypes: true}).flatMap(entry => {
        const name = `${folder}/${entry.name}`;
        if (entry.isDirectory()) return list_json_files(name);
        return name.endsWith(".json") ? [name] : [];
    });
}

function get_type(file, content) {
    const name = path.basename(file, ".json");
    if (name === "init") return `Databases["init_db"]`;
    if (name === "se_db") return "SoundEffects";
    if (path.dirname(file) !== "assets/dbs") return `RecipeOrIndex<"${name}">`;
    // Some lists become objects when loaded, and that's how they are in Databases.
    return Array.isArray(content) ? `Entries<Databases["${name}"]>` : `Databases["${name}"]`;
}

const problems = [];
const sources = {};
for (const file of ["assets/init.json", ...list_json_files("assets/dbs")]) {
    const text = fs.readFileSync(path.join(ROOT, file), "utf8");
    try {
        // Each file is checked as a constant of its type. Everything else is in the first line, so that the line of an
        // error, which TypeScript counts from 0, is the line in the JSON file.
        const type = get_type(file, JSON.parse(text));
        sources[`${ROOT}/${file}.ts`] = `${HELPER_TYPES} export const content: Json<${type}> =\n${text}`;
    } catch (error) {
        problems.push(`${file}: ${error.message}`);
    }
}

const config = ts.readConfigFile(`${ROOT}/tsconfig.json`, ts.sys.readFile).config;
const {options} = ts.convertCompilerOptionsFromJson({...config.compilerOptions, strictNullChecks: true}, ROOT);
const host = ts.createCompilerHost(options);
const {fileExists, readFile} = host;
host.fileExists = name => name in sources || fileExists(name);
host.readFile = name => sources[name] ?? readFile(name);
host.getSourceFile = (name, version) => {
    const text = host.readFile(name);
    return text === undefined ? undefined : ts.createSourceFile(name, text, version);
};
const declarations = fs.readdirSync(`${ROOT}/types`).map(name => `${ROOT}/types/${name}`);
const program = ts.createProgram([...declarations, ...Object.keys(sources)], options, host);
for (const name in sources) {
    const source = program.getSourceFile(name);
    const file = name.slice(ROOT.length + 1, -".ts".length);
    for (const {start, messageText} of program.getSemanticDiagnostics(source)) {
        const {line} = source.getLineAndCharacterOfPosition(start);
        const message = ts.flattenDiagnosticMessageText(messageText, " ").replace(/'\{[^']*\}'/g, "'{...}'");
        problems.push(`${file}${line ? `:${line}` : ""}: ${message}`);
    }
}
problems.forEach(problem => console.log(problem));
process.exitCode = problems.length ? 1 : 0;
