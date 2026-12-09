# Escape Crystal Content Editor

A GitHub Pages workspace for adding and editing the areas Escape Crystal Notify warns about: bosses, raids, dungeons, minigames and other areas. It reads the plugin's area table (`SupportedAreas.java` in `Xylot/escape-crystal-notify`), lets contributors change it through plain questions and maps, and exports a proposal, a patch, or a pull request.

## Run locally

Requires Node.js 22+ and npm.

```sh
npm install
npm run dev
```

```sh
npm test               # every test, including WikiParser extraction and the PR Worker
npm run check:plugin   # the snapshot's plugin table reads, writes back unchanged and passes its rules
npm run refresh        # live plugin + wiki snapshot; requires network
npm run refresh:definitions # stage and refresh all RuneLite definition tables at one commit
npm run build          # typecheck + production bundle
npm run preview
```

`check:plugin` takes an optional snapshot path or plugin checkout. Given a checkout (`npm run check:plugin -- ../escape-crystal-notify`), it also compares the helper's reading of every entry with the plugin's generated `contract/supported-areas.json`, and the builder methods with `contract/area-dsl.json`. The plugin's CI runs this against each plugin pull request, so a table change the editor can't read shows up there.

## How the editor models the plugin

Each enum entry in `SupportedAreas` is `ID(area[, entrance[, safeguard]])`:

- **Area:** `boss`, `raid`, `dungeon`, `minigame` or `area`, then regions, chunk rules (`warnsInChunks`, `excludeChunks`), floors, instance, death rule, crystal limit, side panel icon, Teleport Disabled and quest removal.
- **Entrance:** `object`, `npc` or `objectOrNpc` with its IDs, the way-in regions and chunks, where the entrance is found, its warning style, and the inside direction.
- **Safeguard:** kept exactly as written. The editor shows it and refuses changes that would break it.

`src/core/plugin/` is the only code that knows the Java DSL: `read.mjs` parses entries into models, `write.mjs` writes a model back changing only the calls whose fields changed, `validate.mjs` applies the plugin's table rules, and `proposal.mjs` builds and applies proposals. Calls the helper can't edit are kept byte for byte and listed under **Kept as written**. When the plugin adds a builder method, add a row to `schema.mjs`; `npm test` fails until every method the table uses has one.

Entrance layouts are derived, not stored:

| Layout | Plugin meaning |
| --- | --- |
| Inside the area | The entrance has no regions of its own; it stands in the area. |
| Dangerous approach | The way-in regions warn, like the area. |
| Safe lobby | `onlyEntranceWarns()`: the way in is safe and only the entrance warns. |

A way in never shares a region with its area. The crystal limit (2–300 seconds) only acts on a boss or raid with an entrance the crystal can teleport out of; the editor explains when it does nothing.

## Contribution flow

**New bosses and raids** follow four steps: **Details → Coverage → Entrance → Review & export**.

- Details asks who loses hardcore status, the crystal limit, and the side panel icon (matched from the wiki's pet table when possible).
- Coverage fills from the wiki location's outline. Click regions to add them; switch the brush to warn only in chosen chunks, or to exclude chunks that never warn.
- Entrance asks how players reach the area (with a diagram of each layout), whether the fight is instanced, where the way in is, and what players use to get in. Suggestions come from wiki entrance locations and placed objects nearby.
- Review shows every setting in plain words, overlaps with other areas, the Java, and export.

**Dungeons, minigames and areas** have only **Coverage → Review & export**: no entrance, icon or crystal limit.

**Existing areas** open in a section editor. Choose a section, change it, then **Apply changes** or **Cancel**. Applied changes are compared with the plugin's entry, support Undo/Redo, and export only the fields that changed, so unrelated upstream edits still apply. **Start from empty** answers the guided questions again for the same entry.

Drafts are saved in the browser (`escape-crystal-editor:v2`). Drafts from the earlier helper are migrated on first load, and existing entries they touched are marked **Check carried-over draft**.

## Export

Every export path shares `src/core/export-options.mjs`: numeric entrance IDs are written as RuneLite gameval constants (`32534` becomes `ObjectID.GB_MOSS_DOOR_IN`; `ObjectID1` constants are referenced through `ObjectID`; NPCs use `NpcID`; unknown IDs stay numeric), and the shared-entrance rule sees a number and its constant as one ID. The preview, downloaded patch, maintainer workflow and PR therefore produce the same Java. The editor loads the ID table on demand.

- **Download proposal / Copy proposal:** a v5 proposal (`format: supported-areas/1`) with the changed fields of each area and the plugin commit it was made against. It is checked against the schema hash, so a helper and plugin that disagree refuse it with a reload message.
- **Download patch:** the unified diff of `SupportedAreas.java`.
- **Pull request:** with the optional backend, prepares a PR with map screenshots, wiki links, and **Before**/**After** states for edited areas. Only the final Create pull request action writes branches and commits. See [backend setup](docs/pr-backend-setup.md). Deploy the frontend and Worker together; the frontend checks the Worker's proposal version and schema hash and turns PRs off against an older Worker. Downloads always work.

## Data and freshness

The snapshot (`public/data/snapshot.json`, format v2) holds the plugin's area table at one commit, the wiki Boss catalog, the wiki List of dungeons, and the articles in Category:Locations (as `AREA` rows, leaving out any already listed as a boss, dungeon or plugin area of another type). Plugin and wiki freshness are tracked separately; on reload the browser uses the newest of each. A snapshot saved before the area table never supplies plugin code.

Raid headings in the Boss page's Raids section become whole raid encounters; individual raid bosses are hidden unless the plugin has an area of their own. The library's default view lists repeatable encounters; one-off quest and event bosses, dungeons, minigames and areas live in their collections. Search, collections and support always reach every row, and every plugin area appears in the library, matched by its enum constant before its name.

## GitHub Pages and CI

The **Validate, refresh and publish** workflow tests, refreshes data daily at 09:23 UTC, checks the plugin table, builds and deploys. A network failure during refresh keeps the checked-in snapshot and its timestamp, with a warning. A plugin the helper can't read fails the workflow with an error, so the site never publishes a snapshot that stops matching the plugin. The workflow needs permission to write the snapshot to `main`.

A weekly **Refresh RuneLite definitions** workflow (also manually runnable) refreshes item names, item labels, and object/NPC constants together from the latest RuneLite release, resolved to an immutable commit. The full test suite and build must pass before it commits the generated tables and starts the publish workflow, which redeploys the Worker. Configure the scoped `CLOUDFLARE_API_TOKEN` secret, keeping account-level Workers Scripts Read (or Write) access alongside deployment permissions. Run with **redeploy** to retry a failed deployment.

The **Validate, refresh and publish** workflow deploys the PR Worker on every push to `main` and every manual run, then publishes the site only once the Worker reports the same schema hash and proposal version as the build. The Worker bundles the helper's proposal code, so the two always ship together. Scheduled daily runs only refresh data and leave the Worker as it is. `npm run refresh:definitions -- <RuneLite commit SHA>` reproduces a revision locally.

## Install the PR workflow in the plugin

```sh
node scripts/install-plugin-workflow.mjs /path/to/escape-crystal-notify
```

Review and commit the installed `.github/content-editor/` validator and `.github/workflows/content-proposal.yml`, then enable **Allow GitHub Actions to create and approve pull requests**. Run **Create content proposal PR** with a copied proposal; it applies the proposal with the same code as the editor, runs the plugin build, and opens a PR. Reinstall after updating the helper.

## Architecture

- `src/core/plugin/`: the plugin adapter (read, write, validate, proposals, types, schema).
- `src/core/drafts.mjs`: drafts as plugin models plus UI-only answers; layouts, diffs, export checks.
- `src/core/questions.mjs`: the editor's questions as data.
- `src/core/library.mjs`, `catalog.mjs`, `dungeons.mjs`: joining wiki encounters with plugin areas.
- `src/core/entrance-area.mjs`, `coverage-brush.mjs`: what map clicks do.
- `src/core/pr-states.mjs`, `pr-evidence.mjs`, `worker/`: review states, screenshots and the PR backend.
- `src/core/wiki.mjs`: WikiParser AST interpretation, used by browser imports and Node refresh.
- React/Leaflet editor: `AreaEditor` (guided), `EncounterEditor` (sections), `AreaReview`, map and entrance components.

## Important validation boundaries

- **Instance handling:** wiki coordinates are not in-game verification. Confirm instanced areas in game.
- **Chunk encoding:** the editor uses `(x >> 3) << 11 | (y >> 3)` with plane kept separate, matching the plugin.
- **Entrance discovery:** wiki search, placed-object dumps and gameval names suggest IDs; confirm variants and transformed IDs in game. Missing named objects are not proof of absence.
- **Access and storage:** drafts stay on the current origin and device. Download proposals for portability.

## Placed entrance objects

The Entrance step can query Xylot/osrs-world-map-object-dumper by region and plane, rank entrance-like objects by distance from a wiki entrance, and show base IDs, morph forms, actions and varbit/varp selectors. Data loads on demand from one pinned commit. NPC spawn positions are excluded because they are stale. Entrance reference images use MOID's first orientation and never change exported IDs.

## Third-party notices

WikiParser-Node is GPL-3.0 licensed. Its bundle and license are copied from the installed package into the build; review and satisfy the applicable distribution and source obligations before publishing. This project does not impose a license on the plugin.

Wiki content and coordinates come from the [OSRS Wiki](https://oldschool.runescape.wiki/), with source links retained; review its reuse terms and attribute it when distributing snapshots. Map tiles are from the OSRS Wiki, with [Explv/osrs_map_tiles](https://github.com/Explv/osrs_map_tiles) as a fallback; game imagery belongs to Jagex. React and Leaflet keep their upstream licenses.
