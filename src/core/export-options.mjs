import {OBJECT_NAMES, NPC_NAMES} from './gameval-ids.mjs';
import {gamevalCodeId} from './gameval-code.mjs';
import {idResolver} from './plugin/validate.mjs';
import {readTable} from './plugin/read.mjs';

// The ID handling every export path shares: the editor's preview and patch,
// the apply-proposal script and the PR worker. Numeric entrance IDs are written
// as ObjectID/NpcID constants, and constants resolve back to numbers so the
// shared-entrance rule sees `32534` and `ObjectID.GB_MOSS_DOOR_IN` as one ID.
// The name tables are large, so the editor loads this module on demand.

/** @type {{source: string|null, options: any}} */
let cached = {source: null, options: null};

/**
 * applyProposal options for the plugin source being changed.
 * @param {string} source
 * @returns {{entranceId: (id: string, kind: string) => string, resolveId: (text: string) => Array<number|string>}}
 */
export function exportOptions(source) {
  if (cached.source !== source) {
    cached = {source, options: {entranceId: gamevalCodeId, resolveId: idResolver({objects: OBJECT_NAMES, npcs: NPC_NAMES, constants: readTable(source).constants})}};
  }
  return cached.options;
}
