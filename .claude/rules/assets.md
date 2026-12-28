---
paths:
  - "assets/init.json"
  - "assets/dbs/*.json"
  - "assets/maps/**"
  - "base/initializers/**"
---

# Game data

- `.claude/specs/data-files.md` lists every file, what its entries link to, and the wiki page that documents its properties.
- In map files, NPCs, objects and events are JSON inside a JSON string, so their quotes are escaped. Tiled writes these files, so change only the lines you need and don't reformat.
- Databases use 4 spaces. A new database file must be added to `assets_loader.ts` and `databases_loader.ts`, with its type in `Databases`.
- The type of an entry is next to the class that uses it, like `ItemData` in `Item.ts`. Add new properties there too. The smoke test fails if a file doesn't match its type.
- The engine logs bad values and carries on, so a mistake shows up as a warning in the smoke test, not as a crash.
- To try something without editing files, run the smoke test with `--map <map_key_name>`, `--init key=value` (for `init.json`) or `--storage key=value` (for story variables).
