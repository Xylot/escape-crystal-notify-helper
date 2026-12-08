# Plan: support the plugin's `SupportedAreas` restructure

Status: implemented, 2026-12-07. The plugin-side contract (Phase 1 step 6 and Phase 5) is on the plugin's `area-contract` branch: `./gradlew generateAreaContract` writes `contract/area-dsl.json` and `contract/supported-areas.json`, `AreaContractTest` fails while they are stale, and an advisory `content-editor` CI job runs this helper's `check:plugin` against the PR. That job needs this helper's changes on `main` first. The sections below are the plan as written; "What broke" describes the helper before this work.

Done:
- Phases 1–4: `src/core/plugin/` adapter, snapshot v2, proposal v5, table-wide validation, the guided and section editors on the model, Worker and maintainer workflow on v5, and migration of saved drafts (including moving way-in regions that overlapped the area).
- Phase 0's goal is met differently: rather than a read-only banner, the site reads the new table. `refresh.mjs` now fails the workflow when the plugin format can't be read, and `npm run check:plugin` (round trip, table rules, unknown methods) replaced `test:bosses`.
- Phase 6: README rewritten; `IMPLEMENTATION-STATUS.md`, `docs/boss-roundtrip-audit.md`, `scripts/test-boss-roundtrip.mjs` and `config/aliases.json` removed (library matching is by enum ID first, then name).

Not done:
- Phase 1 step 5: varbit and quest name tables, and lazy-loading the other definition tables (the gameval ID table is already loaded on demand).
- Phase 6: one package manager (CI uses npm; `pnpm-lock.yaml` is still committed).

## What broke

Plugin PR Xylot/escape-crystal-notify#22 (merged 2026-12-07 23:12 UTC, `0b12084`) replaced the three files the helper reads and writes:

| Before (`cb44f00`) | After (`0b12084`) |
|---|---|
| `EscapeCrystalNotifyRegion.java`: `enum EscapeCrystalNotifyRegion`, positional constructor `ID("Name", RegionType, DeathType, [entrance], [notify flag], [List.of(chunks)], regions...)` | `location/SupportedAreas.java`: `enum SupportedAreas`, entries `ID(areaChain[, entranceChain[, safeguardChain]])` |
| `new EscapeCrystalNotifyRegionEntrance(OverlayType, [Direction], chunks\|null, [PlaneLevel], ObjectType, ids...)[.withInstancedBoss()]` | `object(...)`, `npc(...)`, `objectOrNpc(...)` followed by fluent calls |
| Paired `BOSS_X` + `BOSS_X_ENTRANCE` entries for non-dangerous or separately restricted entrances | One entry; the entrance carries its own `.regions(...)`, `.warnsInChunks(...)`, `.onlyEntranceWarns()` |
| `EscapeCrystalNotifyThresholdDefaults.java` `seconds()` switch | `.crystalLimit(n)` on the area (omitted → `AreaDefinition.DEFAULT_LIMIT_SECONDS` = 4) |
| `EscapeCrystalNotifyEncounters.java` `icon()` and `canonical()` switches | `.icon(ItemID.X)` on the area; no canonical aliasing (no more `_ENTRANCE` entries) |
| Region types `BOSSES`, `RAIDS`, `DUNGEONS` | `boss(...)`, `raid(...)`, `dungeon(...)`, **`minigame(...)`** (new, `MG_` prefix) |

Every plugin-facing module in the helper assumes the old layout:

- **Read:** `src/core/java.mjs` (`parseJava` requires `enum EscapeCrystalNotifyRegion`), `editing.mjs`, `encounter.mjs`, `encounter-export.mjs`, `encounter-metadata.mjs` (switch-statement parser), `library.mjs` and `catalog.mjs` (`_ENTRANCE` pairing).
- **Write:** `generateEntry`, `exportCoverage`, `expandEncounter`, `entranceJava`, `applyMetadata`, `applyProposalFiles`.
- **Fetch:** `scripts/refresh.mjs`, `App.tsx` sync, `worker/github.mjs` (three separate copies of "fetch these paths at this commit").
- **Ship:** `worker/pr-service.mjs`, `scripts/apply-proposal.mjs`, `scripts/install-plugin-workflow.mjs`, `integration/content-proposal.yml`, `scripts/test-boss-roundtrip.mjs`.
- **UI:** `EncounterEditor.tsx:43,91`, `authoring.mjs:10,18`, and `pr-evidence.mjs:52` search raw Java text with regexes.

Current effect: the last successful refresh read `cb44f00`. From the next scheduled run, `npm run refresh` 404s on `EscapeCrystalNotifyRegion.java`. The step is `continue-on-error`, so the site keeps publishing the stale snapshot with only a workflow warning. Downloads and patches target code that no longer exists. Worker PR creation fetches upstream `master` and fails.

## Why this broke so completely, and what to change

The helper had no boundary between "how the plugin happens to spell its data" and "what an encounter is". Java syntax runs through every layer, from the scanner to React components. The new DSL is easier to parse than the old one: named fluent calls replace positional arguments. The goal of this work is to confine plugin syntax to one adapter. The next plugin refactor should then touch one directory and fail one contract test.

### Target architecture

```
src/core/plugin/                ← the only code that knows Java or file paths
  layout.mjs                    paths, enum name, import aliases, FORMAT = 'supported-areas/1'
  chain.mjs                     generic parser: Entry = ID(chain, ...); chain = factory(args)(.call(args))*
  schema.mjs                    the table that maps calls to model fields (below), plus area-type capabilities
  read.mjs                      source → AreaModel[] (unknown calls kept as opaque `preserved`)
  write.mjs                     (AreaModel, original chain) → minimal text edit
  fetch.mjs                     fetchPluginSources(repo, sha), shared by refresh, App sync and Worker
  validate.mjs                  ports of AreaTableTest invariants
  legacy/                       frozen v4 reader, used only by draft migration (delete later)
src/core/…                      everything else consumes AreaModel and never sees Java
```

**Generic chain parser (`chain.mjs`).** Reuse `maskJava` and `splitArgs`. Parse each entry into `{id, chains:[{factory, args:[raw], calls:[{name, args:[raw], start, end}]}], start, end, raw}`. Comments and line breaks stay in the spans, so a rewrite touches only the calls that changed. The parser knows no method names, so a new builder method never breaks parsing.

**Schema table (`schema.mjs`).** One declarative row per builder method:

| Call | Chain | Model field | UI-editable |
|---|---|---|---|
| `boss/raid/dungeon/minigame("Name")` | area | `type`, `name` | name |
| `regions(...)` | area / entrance | `regions` / `entrance.regions` | yes |
| `warnsInChunks(...)` | area / entrance | `warnChunks` / `entrance.warnChunks` | yes |
| `excludeChunks(...)` | area | `excludeChunks` | yes (U5) |
| `groupHardcoreOnly()` / `safe()` | area | `deathType` (`ALL_HARDCORE` / `GROUP_HARDCORE_ONLY` / safe) | yes |
| `onlyInInstance()` | area | `onlyInInstance` (was `bossInstanced`) | yes |
| `icon(ItemID.X)` | area | `icon` (was `petIcon`) | yes |
| `crystalLimit(n)` | area | `crystalLimit` (was `recommendedSeconds`) | yes |
| `teleportDisabled()`, `untilQuestCompleted(Quest.X)` | area | `teleportDisabled`, `untilQuest` | yes (U7, U8) |
| `onPlane(p, regions...)` | area | `planeByRegion`, `planeAll` | yes (U6) |
| `onInstancePlanes`, `whenVarbit`, `safeWhileVarbits`, `onlyWithSetting` | area | shown read-only (U2, U15) | no |
| `object/npc/objectOrNpc(ids...)` | entrance | `entrance.kind`, `entrance.ids` | yes |
| `foundInChunks(...)` | entrance | `entrance.foundInChunks` (was detection chunks) | yes |
| `onlyEntranceWarns()` | entrance | `entrance.onlyEntranceWarns` (was "entrance area not dangerous") | yes |
| `prioritized()`, `overlayText()`, `sharedText()` | entrance | flags (was `overlay`) | yes |
| `insideWhen(EntranceDirection.X)` | entrance | `entrance.direction` | yes |
| `onPlane(n)` | entrance | `entrance.plane` (number, not a `PlaneLevel` enum) | yes |
| `onlyInRegions` | entrance | `entrance.onlyInRegions` | yes (U14) |
| `closest`, `respawnsInPlace`, `clearedOnDespawn`, `goneWhenChanged`, `fromAnyRegion`, `despawnsAs`, `goneWhenNpcSpawns`, `whenVarbit`, `onInstancePlanes` | entrance | shown read-only (U15, U16) | no |
| `safeguard("X")…` | safeguard | preserved whole chain | no |

An unknown call is never fatal. It is preserved, shown in the overview as "source-only setting: `.foo(...)`", and makes only the fields that depend on it read-only. This replaces the "PRESERVED ONLY" constructor list and the "quest-gated needs manual review" special cases.

**Area-type capabilities (also in `schema.mjs`).** Today `['BOSSES','RAIDS','DUNGEONS']` and `DUNGEON_`/`RAIDS_`/`BOSS_` prefixes are hard-coded in about 15 places. Replace them with one table: `{factory, idPrefix, label, hasEntrance, hasCrystalLimit, hasIcon, wikiCatalog}`. Then adding minigames, or any future type, means adding one row plus a discovery source.

### What gets deleted

The new plugin model removes most of the helper's hardest code:

- `exportCoverage` and the arena/entrance region merge. Entrance regions now belong to the entrance, and the plugin forbids sharing ("no region is both an area's and its entrance's").
- `expandEncounter` split/pair logic, `entranceBaseRaw`, `notifyRegion`, `ENTRANCE_FIELDS`, `_ENTRANCE` pairing in `library.mjs`, `catalog.mjs` and `pr-service.mjs`.
- All of `encounter-metadata.mjs` (switch parsing, `canonical()` aliasing, multi-file metadata apply). `metadataBase` becomes ordinary fields of the same entry.
- `instanceSuffix`, `withInstancedBoss`, `getInstancedOnlyRegionIdsFromTypes` sniffing.
- Multi-file patches. A proposal now edits one file.

## Edge cases

These come from reading `SupportedAreas`, `AreaBuilder`, `EntranceDefinition`, `AreaDefinition`, `PlaceConditions` and `AreaTableTest` at `0b12084`. Each one needs a fixture in the adapter's tests.

### Parsing and writing

| # | Case | Where it occurs | Handling |
|---|---|---|---|
| P1 | Arguments that are named constants from the nested `Ids` class, not literals | `objectOrNpc(Ids.NIGHTMARE_ENTRY_PORTAL_AND_NPCS)`, `clearedOnDespawn(Ids.NIGHTMARE_ENTRY_NPCS)`, `enableOnSpawn(Ids.DOOM_BOSS_NPCS)` | Read the `Ids` class as part of the source. Resolve simple array literals for display. Treat `IntStream.concat(...)` as opaque and get its values from `areas.json` (Phase 5). The writer never inlines or rewrites an `Ids` reference; editing those IDs is source-only. |
| P2 | Comments inside a chain, after an entry, or before an entry | Zulrah (`// The elite diary's free revive…` between calls), Dorgeshuun and Edgeville (`// …basement.` after the comma), Nightmare Zone (comment block above) | Comments belong to the span of the call or entry next to them. Edits replace only argument spans, so comments survive. Deleting a call also deletes a comment on its own line directly above it. |
| P3 | Chains written as one line or across several lines with tabs | Most entries are one line; Zulrah's chain is split and indented | Keep each entry's existing layout. New entries use the dominant style: area chain and entrance chain on separate lines, indented one tab. Detect tabs or spaces and CRLF from the file. |
| P4 | The same list call used twice | The builder appends: `.regions(a).regions(b)` is legal | The model takes the union. On edit, rewrite the first call and remove the later duplicates, but only for the field being edited. |
| P5 | `onPlane(p)` on the area with no regions applies to **all of the area's own regions, including ones added later**; `onPlane(p, r…)` applies only to the listed regions | Perilous Moons lists 8 of its 9 regions under `onPlane(0, …)` | The model stores per-region floors as written (a whole-area rule and a per-region map). The coverage UI says which applies to a newly added region. Never expand a whole-area rule into a list. |
| P6 | Entrance `onPlane(p)` with no regions means **everywhere**, not the entrance's regions | Grotesque Guardians, Mimic, Zilyana | Separate field semantics for area and entrance floors in `schema.mjs`. |
| P7 | Lambdas, method references and `Map.of` in arguments | Zulrah's `safeWhileVarbits(Map.of(...))`, `onlyWithSetting(EscapeCrystalNotifyConfig::…, config -> …)` | `splitArgs` copes: `->` and `::` contain no brackets. Always preserved, never generated. |
| P8 | The last enum entry ends with `;` instead of `,` | `MG_VOLCANIC_MINE` | Inserting after the last entry moves the `;`. |
| P9 | Where to insert new entries | The table is grouped by type (BOSS, DUNGEON, RAIDS, MG). The newest bosses sit at the top because the old helper inserted there. Order doesn't change behaviour: `AreaIndex.match` combines every area and the strongest result wins, and entrance IDs must be unique. | Insert alphabetically by ID within the type's group. Keeping the old "top of enum" habit would scatter types. |
| P10 | A constant class that isn't imported | All of `ItemID`, `ObjectID`, `NpcID`, `VarbitID`, `Quest` and `EntranceDirection` are imported today | The writer checks imports and adds any that are missing, so a future file without, for example, `VarbitID` still compiles. |
| P11 | Mixed numeric and constant IDs | `object(58439)` and `object(62250)` next to `ObjectID.*` entries | Keep what the source has. Generate constants for new IDs through `gameval-ids.mjs`, as today. |
| P12 | `warnsInChunks` and `foundInChunks` take `Integer...`; `excludeChunks` takes `int...` | `AreaBuilder` | Both are written as plain literals, so nothing changes in the output. The schema records the difference in case a future call needs a `List`. |
| P13 | A new builder method the helper doesn't know | Any plugin change | The parser accepts it; the schema marks it preserved. The Phase 5 contract test fails with "unmapped DSL method `foo`" so it's noticed. |

### Semantics the old helper got wrong or didn't have

| # | Case | Handling |
|---|---|---|
| S1 | **The enum ID is the saved settings key.** Each player's crystal limit is stored under `maximumSeconds_<ENUM_ID>` (`CrystalLimits.PREFIX + getKey()`). | Never rename the ID of an existing entry. The display name can change freely. New IDs come from the type's prefix (`BOSS_`, `RAIDS_`, `DUNGEON_`, `MG_`) and are locked once the entry has been merged. |
| S2 | **A crystal limit only has an effect when the boss or raid has an entrance and the crystal works there** (`hasCrystalLimit()`). Barrows has `crystalLimit(5)` but no entrance, so the value is never used. | Show the crystal limit only when it can apply. Explain why it's hidden otherwise ("no entrance", "teleport disabled"). The validator warns about a limit that has no effect. |
| S3 | Leaving out the crystal limit means 4 s (`DEFAULT_LIMIT_SECONDS`). The allowed range is 2–300 (`MIN_SECONDS`, `MAX_SECONDS`). | The UI offers "Plugin default (4 s)", which writes no call, or a value from 2 to 300. Existing entries keep whether the call was written or omitted. The old helper's lower bound of 2 had no upper bound. |
| S4 | `onlyInInstance()` **does not need an entrance.** Without one, the area warns nowhere outside the instance. | Remove the old "An instanced boss requires entrance detection" error. Show the effect instead: "Outside the instance only the entrance warns" or "Outside the instance nothing warns". |
| S5 | `groupHardcoreOnly()` makes only the area's **own** regions safe for a regular hardcore account (when that setting is on). In the entrance's regions it gives no result at all. | Explain this beside the death question. Validate overlaps the same way the plugin does (S7). |
| S6 | An area's regions and its entrance's regions must not overlap. An entrance inside the arena's region has **no** entrance regions, only `foundInChunks`. | Replace the old "dangerous entrance → merge regions" logic with three explicit layouts (see U4). The validator blocks overlap with a clear fix. |
| S7 | **Areas that can be safe must be told apart from dangerous areas that share a region**, by instance floors, floors or disjoint chunks (`areasThatCanBeSafeAreToldApartFromDangerousOnesInTheirRegions`). Example: a new dungeon covering region 9033 would break Nightmare Zone. | This check is table-wide; see the next section. |
| S8 | Overlapping areas are normal and are combined: dangerous beats safe, which beats entrance-only. Examples: 13252 (Prifddinas Rabbit and Elven rabbit cave), 12698 (Bryophyta's entrance and Edgeville Dungeon), Mor Ul Rek and the Inferno entrance. | Replace the old generic "overlaps X" warning with what the combination actually does at that place, for example "Edgeville Dungeon makes this dangerous whatever your entrance setting". |
| S9 | **Entrance IDs must be unique across the whole table as numbers, whatever their kind.** `noTwoEntrancesShareAnId` compares raw ints, so object 123 and NPC 123 collide. `despawnsAs` and `goneWhenNpcSpawns` IDs must not be entrance IDs. | Resolve constants through `gameval-ids.mjs` before comparing. Report the colliding entry by name. |
| S10 | The factory must match the IDs: `object` takes `ObjectID`, `npc` takes `NpcID`, and `objectOrNpc` takes either. | Choose the factory automatically from the selected IDs; mixing kinds gives `objectOrNpc`. Drop the old "Object type" select. |
| S11 | `teleportDisabled()` also disables the entrance's crystal checks (`crystalDisabled()`) and removes the crystal limit. | Toggling it hides the crystal limit (S2) and previews the entrance's "crystal does not work here" warning. |
| S12 | `safeguard(...)` needs generated config sections (`./gradlew generateSafeguardConfig`) and `SafeguardConfigTest`. Its lobby chunks must sit inside the area's regions, and no two safeguarded bosses may share lobby chunks or regions. | Safeguards stay source-only. The validator still checks that edits to a safeguarded boss's regions keep its lobby inside them. |
| S13 | `untilQuestCompleted(Quest.X)` uses `net.runelite.api.Quest`, not a gameval class. | A pinned `Quest` table refreshed with the definitions (see X5). |
| S14 | `whenVarbit` and `safeWhileVarbits` use `VarbitID` constants. | Add `VarbitID` to the gameval refresh so these can be shown by name. |
| S15 | Entrance `onlyInRegions` restricts where the **player** is, not where the object is (Sire, Cerberus, Perilous Moons). | Label it as such in the UI; it is easy to confuse with `regions`. |
| S16 | An `onlyEntranceWarns()` entrance with no regions does nothing. | The validator warns. |
| S17 | An entry's type is tied to its ID prefix and to the side panel (`isEncounter()` covers bosses and raids only). | Block changing the type of an existing entry. Icons and crystal limits apply only to bosses and raids. |
| S18 | Entries can disappear upstream. This restructure removed every `*_ENTRANCE` entry, `BOSS_THE_LEVIATHAN_ENTRANCE` among them. | Conflict detection treats "baseline entry no longer exists" as its own case and points to the merged entry. |

### Drafts, proposals and PRs

| # | Case | Handling |
|---|---|---|
| D1 | Saved drafts keyed by `BOSS_X_ENTRANCE` | Migration merges them into `BOSS_X`. If both exist, keep both side by side, flagged for review. |
| D2 | `config/aliases.json` and the catalog's `SUPPORT_GROUPS` are keyed by enum ID | IDs survived the restructure, but add a test that every key still names an entry. |
| D3 | Worker D1 has submissions prepared as v4 and not yet created | Mark them stale. Offer "re-prepare from draft" instead of failing at Create. |
| D4 | Two drafts or proposals that each pass alone but break table rules together (two entrances given the same ID, two areas made safe in one region) | Validate every batch and every Worker apply against the merged table. |
| D5 | The plugin restructures again, or the snapshot was made by an older adapter | `format` lives in the snapshot, the proposal and the Worker's `/config`. Any mismatch makes the site read-only with a banner, never wrong output. |
| D6 | The base commit moves between preparing and creating a PR | Already handled per entry. Add a re-run of table-wide validation on the new base. |

## Table-wide validation

`validate.mjs` takes the **whole** table after the proposal is applied (current source plus every change in the batch) and checks:

1. Unique enum IDs and unique display names.
2. Entrance IDs unique as resolved numbers across all kinds. `despawnsAs` and `goneWhenNpcSpawns` IDs each belong to one entrance and are not entrance IDs themselves.
3. No region in both an area's own list and its entrance's.
4. Every chunk list inside its part's regions: area `warnsInChunks` and `excludeChunks` in the area's own regions; entrance `warnsInChunks` in the entrance's regions. Floor rules only for the entry's regions.
5. Safe or group-hardcore-only areas told apart from every all-hardcore area in each shared region (the S7 rule, ported exactly).
6. Crystal limit 2–300; warn when it has no effect (S2).
7. Safeguarded bosses: an entrance exists, the lobby is inside the regions, and no lobby or region is shared with another safeguard.
8. ID prefix matches the type; existing IDs and types are unchanged.
9. The factory matches the ID kinds (S10).

The plugin tests remain the final authority. The Phase 5 contract test makes sure that both sides accept the current table.

## Scalability and extensibility

| # | Improvement | Why |
|---|---|---|
| X1 | **The plugin commits a generated `areas.json`**, with a test that fails when it is stale. This is the same pattern as the committed safeguard config and `SafeguardConfigTest`. It lists every area as evaluated: resolved numeric IDs, `Ids.*` arrays, every region set, floor map, chunk rule and flag. | The helper reads display data, the library and validation inputs from the plugin's own evaluated view, so values like P1 need no resolving. Java parsing is then needed **only** to find spans to edit. A future syntax change can break editing but not browsing. |
| X2 | **The plugin also emits `area-dsl.json`**: every public `AreaBuilder`, `EntranceDefinition` and `SafeguardDefinition` method with its parameter types, varargs and first Javadoc sentence. The helper tests that each one is mapped or explicitly preserved in `schema.mjs`. | A new builder method fails a named test instead of quietly becoming opaque (P13). The Javadoc sentence becomes the default help text in the UI. |
| X3 | **Schema-driven forms.** Each `schema.mjs` row also declares its control (toggle, chunk brush, ID picker, enum select, floor select, varbit pair, quest picker), which chain it belongs to, which area types it applies to, a condition (for example, crystal limit only when an entrance exists), and its basic or advanced tier. | Supporting a new builder method becomes one schema row plus tests, not new React code. Read-only and preserved rules render from the same rows. |
| X4 | **Setup questions as data.** `[{id, prompt, appliesTo(model), field}]` replaces the fixed list `['Death behavior','Entrance priority','Inactivity time','Confirm pet']`. | Conditional questions (S2, S4, minigames) need no special cases. A new area type picks its questions by declaring capabilities. |
| X5 | **Move the definition tables out of the JS bundle.** `gameval-ids.mjs` (2 MB), `item-ids.mjs` (625 KB) and `item-labels.mjs` (400 KB) make the main chunk 3.4 MB. Publish them as versioned JSON in `public/definitions/<runelite-sha>/`, split by namespace, loaded lazily and cached. Add `VarbitID` and `Quest` (S13, S14). | Faster first load. Adding a namespace no longer grows the bundle. The Worker and the maintainer validator import the same files by path. |
| X6 | **One fetch function** (`plugin/fetch.mjs`) used by refresh, the App's sync and the Worker. One repo and branch config (today `master` and `Xylot/escape-crystal-notify` are repeated in several places). | Changing paths, branch or fork means one edit. |
| X7 | **Versioned migrations.** `migrations/` holds numbered steps for drafts in local storage and for stored Worker submissions, each with its own test. The v4→v5 step is the first. | The next format change is one new step, not special handling spread through the code. |
| X8 | **Proposals carry model fields plus a schema hash.** The frontend and the Worker advertise `{proposalVersion, format, schemaHash}`. PR creation is enabled only when they match. | Adding a schema field needs no new proposal version unless its meaning changes. Deploy mismatches are caught automatically. |
| X9 | **An area-type registry.** `{type, factory, idPrefix, collection label, capabilities, discovery source}` drives the library collections, setup questions, validation and ID generation. | Minigames now, and future types (for example, a skilling area) with one row plus a discovery adapter. |
| X10 | **Discovery adapters.** The wiki Boss page and List of dungeons become two implementations of `{fetchCatalog, reconcile(areas)}`. Add a minigames adapter. | A new type can get wiki discovery without touching the catalog core. |
| X11 | **Split `App.tsx` state** (27 KB) into hooks or a small store (`useSnapshot`, `useDrafts`, `usePR`). Gradually expand the one-line core modules when they are touched. | Lower cost of each future change. Not blocking. |

## UI for the new area features

Principles: basic settings stay in the guided flow. Rarer rules go in an **Advanced rules** panel in each overview section (Details, Coverage, Entrance), rendered from the schema. Anything the helper can't author is shown read-only in plain language with its Java call, not hidden or treated as an error. All wording follows the plugin's README and side panel ("crystal limit", "Teleport Disabled", "group hardcore").

| # | Feature (DSL) | Where | Control and wording |
|---|---|---|---|
| U1 | **Minigames** (`minigame`, `MG_`) | Library: a "Minigames" collection beside Dungeons. Authoring like a dungeon: Coverage → Review. | No icon or crystal limit (not shown in the side panel). The death question is shown because most minigames are group-hardcore-only. Discovery comes from a minigames wiki adapter (X10); until then, import by wiki title. |
| U2 | **Death rule** (`groupHardcoreOnly`, `safe`) | Setup question 1 and Details | Three choices. "Dangerous for every hardcore account" (default). "Only costs group hardcore accounts their status", with a note that regular hardcore accounts may treat the area's own regions as safe. "Always safe". Safe-while-varbit rules like Zulrah's show read-only as "Safe while: Western elite diary complete and revive unused". |
| U3 | **Only in an instance** (`onlyInInstance`) | Setup ("Does the fight take place in an instance?") and Details | A toggle, independent of the entrance (S4). Shows the outside-instance effect. |
| U4 | **Entrance layout** (entrance `regions`, `warnsInChunks`, `onlyEntranceWarns`) | Entrance area step; replaces "Is the entrance area dangerous?" | Three cards with a small map diagram each. **Inside the arena**: the entrance is in the arena's regions, so it has no regions of its own. **Dangerous approach**: the entrance has its own regions, which warn. **Lobby**: the entrance has its own regions, and only the entrance itself warns there. Then a region and chunk picker for the entrance part. The map draws the arena part and the entrance part in different colours, and blocks overlap (S6). |
| U5 | **Chunk rules per part** (area `warnsInChunks`, `excludeChunks`; entrance `warnsInChunks`) | Coverage and entrance maps | The chunk editor gets three brush modes: **Warns only here**, **Never warns here** (area only), and **Clear**. A legend explains each. Excluded chunks show hatched (Dorgeshuun's Lumbridge basement). |
| U6 | **Floor rules** (`onPlane` on area and entrance) | Region inspector in Coverage; entrance settings | Per region: "Any floor / Ground / 1 / 2 / 3", plus "Apply to every region of this area, including future ones" for the whole-area form (P5). Entrance: one floor select, "applies wherever the player is" (P6). |
| U7 | **Teleport Disabled** (`teleportDisabled`) | Details → Advanced, any type | A toggle: "The Escape Crystal can't teleport out of here". Lists its effects (the warning panel, entrance warns "crystal does not work", no crystal limit). |
| U8 | **Removed by a quest** (`untilQuestCompleted`) | Details → Advanced | A searchable quest picker from the `Quest` table: "Stops applying once the player completes …". |
| U9 | **Crystal limit** (`crystalLimit`) | Setup question 3, renamed from "Inactivity time"; Details | Stepper 2–300 plus "Plugin default (4 s)". Hidden with a reason when it has no effect (S2, S11). |
| U10 | **Icon** (`icon`) | Setup question 4 and Details, bosses and raids only | Unchanged pet lookup. Without an icon the side panel shows the crystal, so show that as the preview. |
| U11 | **Entrance warnings** (`prioritized`, `overlayText`, `sharedText`) | Setup question 2 and Entrance | Priority stays as two preview cards (the existing prioritized and deprioritized images). New: "Write the warning text under the entrance" (`overlayText`), on by default for prioritized entrances because otherwise no text appears there. "Show one warning for side-by-side objects" (`sharedText`), suggested automatically when two selected IDs are in the same chunk (gate halves, as at Obor and Sarachnis). |
| U12 | **Inside direction** (`insideWhen`) | Entrance step map | A compass control drawn on the entrance tile ("Inside is to the north"), plus "The player steps onto the entrance tile" for the `_INCLUSIVE` variants. Replaces the plain direction select. |
| U13 | **Entrance kind** (`object` / `npc` / `objectOrNpc`) | Entrance step | Chosen automatically from the selected IDs (S10). Shown as a badge, not a question. |
| U14 | **Only while the player is in…** (entrance `onlyInRegions`) | Entrance → Advanced | Region multi-select, worded as the player's position (S15). |
| U15 | **Varbit and instance-floor conditions** (`whenVarbit`, `onInstancePlanes`) | Advanced, read-only at first | "Only while HUEY_IN_AREA = 0" (VarbitID name and number); "Only on instance floors 1–3". Editing can come later through the schema (X3). |
| U16 | **Detection lifecycle** (`closest`, `respawnsInPlace`, `despawnsAs`, `clearedOnDespawn`, `goneWhenChanged`, `goneWhenNpcSpawns`, `fromAnyRegion`) | Entrance → Advanced, read-only at first | Plain-language list built from the X2 Javadoc. When the region-object dumper shows morph forms for a selected object, hint "This object changes form; the plugin may need `despawnsAs`". |
| U17 | **Logout safeguard** (`safeguard`) | Overview badge, read-only | "Logout safeguard: Doom (lobby: 6 chunks)", with the lobby drawn on the map. Region edits that would leave the lobby outside the area are blocked (S12). |
| U18 | **Overlapping areas** | Coverage map | Other areas' coverage in the same regions is drawn faintly with its name. The inspector says what combining does at the selected place (S8), and shows S7 conflicts inline. |
| U19 | **Source-only settings** | Each section | A collapsed "Settings kept from the plugin source" list (the Java calls in plain language). Replaces today's "needs a source edit" errors. |

The review step and PR description get a row for every changed schema field, labelled from the schema, so new fields appear in reviews automatically.

## Phases

### Phase 0: Stop the silent breakage (small, do first)
1. Pin the published snapshot explicitly to `cb44f00`. Show a banner: "The plugin's area format changed. Editing is read-only until the helper is updated. Downloads target an older plugin revision."
2. Disable PR creation in the UI and set the Worker's `/config` to `enabled:false` until Phase 4.
3. Make a plugin-source parse failure in `refresh.mjs` fail the workflow visibly: keep publishing the stale site, but turn the job red and/or open an issue. Wiki fetch failures can stay soft.

### Phase 1: Plugin adapter, read side
1. Add `src/core/plugin/{layout,chain,schema,read,fetch}.mjs`. Schema rows carry the UI metadata from X3 from the start. Add the area-type registry (X9) and the single repo and branch config (X6).
2. Add a new round-trip test over every `SupportedAreas` entry: parse, then write the unchanged model, must give byte-identical source. Also check that every schema-known call maps to the expected field, and add a fixture for each of P1–P13. This replaces `test:bosses`.
3. Snapshot format v2: `{format:'supported-areas/1', baseCommit, sources:{[path]:text}, areas:AreaModel[]}`. `catalog.reconcileCatalog` and `library.mjs` read `areas`, with no `_ENTRANCE` logic. Add a test that `aliases.json` and `SUPPORT_GROUPS` keys still name entries (D2).
4. Add a `minigame` area type (read and preserve only; no wiki discovery yet).
5. Move the definition tables to lazily loaded JSON and add `VarbitID` and `Quest` (X5). Do this here because the read side needs names for S13 and S14.
6. **In parallel, a plugin PR:** the generated, committed `areas.json` and `area-dsl.json` with their staleness tests (X1, X2). Once it lands, the library and validation read `areas.json`, and the contract test in Phase 5 has its inputs.

### Phase 2: Adapter, write side, and proposal v5
1. `write.mjs` sets, replaces or removes individual calls in canonical order (as `SupportedAreas` orders them: `icon, crystalLimit, flags, regions, chunks`). It keeps the entry's existing single-line or two-line layout. New entries use the house style: area chain and entrance chain on separate tab-indented lines. It handles P2–P10: comment spans, merging duplicate calls, the final `;`, alphabetical insertion within the type group, and missing imports.
2. Proposal **version 5**: `{version:5, format:'supported-areas/1', schemaHash, baseCommit, changes:[{id, baseRaw, set:{…model fields…}}]}`. Changes carry only model fields, never Java. `applyProposal` reads every preserved call from trusted current source, as it does today. New schema fields don't need a new version (X8). Existing IDs and types are immutable (S1, S17), and a missing baseline entry is its own conflict case (S18).
3. `validate.mjs` ports the `AreaTableTest` rules and runs them over the **whole resulting table**, not each entry on its own. The full rule list is in [Table-wide validation](#table-wide-validation) below. The plugin's own `./gradlew build` remains the final check in PRs.
4. A single `PROPOSAL_VERSION` export replaces the literal `4` in `App.tsx`, `authoring.mjs`, `EncounterEditor.tsx`, `worker/index.mjs` and `worker/pr-service.mjs`.

### Phase 3: UI on the model
1. Remove raw-Java regexes from `EncounterEditor.tsx`, `authoring.mjs` and `pr-evidence.mjs`. Read `area.entrance.prioritized` and similar fields instead.
2. **3a, parity with today's flows on the new model:** questions as data (X4); U2 death rule, U3 instance, U4 entrance layout, U9 crystal limit, U10 icon, U11 entrance warnings, U12 direction, U13 automatic kind. Entrance step labels: "object detection chunks" → `foundInChunks`; "entrance notification chunks" → entrance `warnsInChunks`.
3. **3b, new authoring:** U1 minigames (coverage flow), U5 chunk brush modes, U6 floor rules, U7 Teleport Disabled, U8 quest removal, U14 player-region restriction.
4. **3c, read-only and explanations:** U15–U19 and the schema-labelled review and PR rows. These render generically from the schema, so they cost little once X3 exists.

### Phase 4: Worker, maintainer workflow, saved drafts
1. Worker: use `plugin/fetch.mjs`, accept v5 only, and tell v4 submissions to re-prepare. Remove `canonicalId` and `_ENTRANCE` grouping from conflict detection (use `id`). Deploy together with the frontend. `/config` advertises `proposalVersion:5, format:'supported-areas/1'`.
2. Update `integration/content-proposal.yml` and `install-plugin-workflow.mjs` to the single path, and check that `install-plugin-workflow.mjs` finds `SupportedAreas.java`. The plugin's build now includes `AreaTableTest` and the scenario tests, so the workflow gets stronger validation automatically.
3. Draft migration (`plugin/legacy/`), written as the first numbered step in `migrations/` (X7). It also covers D1 (merging `_ENTRANCE` drafts) and D3 (stale Worker submissions). Saved drafts hold v4 semantic fields and `baseRaw` from the old enum. On load:
   - Convert the fields (`petIcon` → `icon`, `recommendedSeconds` → `crystalLimit`, `entranceDangerous:false` → `onlyEntranceWarns`, `bossInstanced` → `onlyInInstance`, detection/notify chunks → `foundInChunks`/entrance `warnChunks`, paired `entranceBaseRaw` merged in).
   - If the draft's old `baseRaw` still equals the `cb44f00` entry, rebase it silently onto the new entry's raw.
   - Otherwise mark it "made against an older plugin; review", with the old and new values side by side.
   - Keep the `cb44f00` snapshot as a static asset until migration is no longer needed.

### Phase 5: Cross-repo contract, so this is caught at plugin-PR time
1. **Plugin inputs:** `areas.json` and `area-dsl.json` from Phase 1, step 6.
2. **Helper tests:** parsing `SupportedAreas.java` with `plugin/read.mjs` must agree with `areas.json` on every entry. Every method in `area-dsl.json` must be mapped or explicitly preserved in `schema.mjs`. `validate.mjs` must accept the current table. A disagreement means the adapter's schema is out of date.
3. **Plugin CI:** add a job that checks out the helper at `main` and runs that contract test plus the round-trip test against the PR's `SupportedAreas.java`. A plugin refactor that breaks the helper then fails in the plugin PR, not days later on the site. Make it non-blocking at first if the coupling feels too tight.

### Phase 6: Docs and housekeeping
- Rewrite `README.md`. It is currently an append-only change log and still documents `_ENTRANCE` pairs, `notifyRegion = false`, three-file metadata and `EscapeCrystalNotifyRegion.java`. Split it into `docs/architecture.md` (adapter boundary and schema table) and a short README. Retire `IMPLEMENTATION-STATUS.md` and `docs/boss-roundtrip-audit.md`.
- Pick one package manager: both `package-lock.json` and `pnpm-lock.yaml` are committed, and `.pnpm-store/` is untracked in the working tree.
- Separate issue: the weekly definitions refresh is failing on Cloudflare token scope (needs account-level Workers Scripts Read).

## Order and size

Phase 0 is small and urgent. Phases 1 and 2 are the core work, and most of the effort is fixtures and round-trip tests. The plugin PR in Phase 1, step 6 can start at once. Phase 3a gets the site back to parity and can ship with Phase 4. Phases 3b and 3c are new features and can ship one at a time after that.

## Open decisions

1. **Draft migration depth.** Automatic rebase plus a "review" flag (recommended), or discard pre-restructure drafts with an export-to-JSON escape hatch.
2. **Contract job in plugin CI.** Blocking or advisory.
3. **Minigames.** Coverage-flow authoring with title import now and wiki discovery later (recommended), or read-only at first.
4. **Committed generated files in the plugin** (`areas.json`, `area-dsl.json`). This follows the existing safeguard-config pattern, but it is a plugin-side commitment.
5. **Which advanced rules become editable** after they are shown read-only (U15, U16). Recommended: decide case by case, as contributions need them.
