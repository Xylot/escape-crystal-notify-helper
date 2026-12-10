// One row per builder method in the plugin's area table DSL.
//
//   chain     which chain the call belongs to: area, entrance or safeguard
//   field     the model field it fills (rows that share a field are read together)
//   value     how its arguments read: flag, ints, int, constant, ids, varbit, item, plane, any
//   editable  the helper can write it; otherwise it is shown read-only and kept as written
//   tier      basic (guided flow) or advanced (Advanced rules panels)
//   rank      canonical position in the chain, as SupportedAreas orders calls
//   label     what the UI calls it; describe() explains one call in plain words
//
// Methods without a row are still parsed and kept, and shown as source-only
// settings. The plugin contract test fails until each one has a row here.

const list = values => values.join(', ');
const name = text => text.replace(/^[A-Za-z]+\./, '').replaceAll('_', ' ').toLowerCase();

export const AREA_ROWS = [
  {method: 'boss', field: 'factory', value: 'factory', editable: true, rank: 0},
  {method: 'raid', field: 'factory', value: 'factory', editable: true, rank: 0},
  {method: 'dungeon', field: 'factory', value: 'factory', editable: true, rank: 0},
  {method: 'minigame', field: 'factory', value: 'factory', editable: true, rank: 0},
  {method: 'area', field: 'factory', value: 'factory', editable: true, rank: 0},
  {method: 'icon', field: 'icon', value: 'constant', editable: true, tier: 'basic', rank: 10, label: 'Side panel icon'},
  {method: 'crystalLimit', field: 'crystalLimit', value: 'int', editable: true, tier: 'basic', rank: 20, label: 'Crystal limit'},
  {method: 'teleportDisabled', field: 'teleportDisabled', value: 'flag', editable: true, tier: 'advanced', rank: 30, label: 'Teleport Disabled',
    describe: () => 'The Escape Crystal can’t teleport out of here.'},
  {method: 'groupHardcoreOnly', field: 'deathType', value: 'flag', editable: true, tier: 'basic', rank: 40, label: 'Death rule'},
  {method: 'safe', field: 'deathType', value: 'flag', editable: true, tier: 'basic', rank: 45, label: 'Death rule'},
  {method: 'onlyInInstance', field: 'onlyInInstance', value: 'flag', editable: true, tier: 'basic', rank: 50, label: 'Only inside an instance',
    describe: () => 'Only dangerous inside an instance.'},
  {method: 'regions', field: 'regions', value: 'ints', editable: true, tier: 'basic', rank: 60, label: 'Regions'},
  {method: 'onPlane', field: 'planes', value: 'plane', editable: true, tier: 'advanced', rank: 70, label: 'Floor rules',
    describe: args => args.length > 1 ? `Floor ${args[0]} in regions ${list(args.slice(1))}` : `Floor ${args[0]} in every region of this area`},
  {method: 'onInstancePlanes', field: 'instancePlanes', value: 'ints', editable: false, tier: 'advanced', rank: 75, label: 'Instance floors',
    describe: args => `Only on instance floors ${list(args)}`},
  {method: 'warnsInChunks', field: 'warnChunks', value: 'ints', editable: true, tier: 'basic', rank: 80, label: 'Warns only in chunks'},
  {method: 'excludeChunks', field: 'excludeChunks', value: 'ints', editable: true, tier: 'advanced', rank: 85, label: 'Never warns in chunks'},
  {method: 'untilQuestCompleted', field: 'untilQuest', value: 'constant', editable: true, tier: 'advanced', rank: 90, label: 'Removed by a quest',
    describe: args => `Stops applying once ${name(String(args[0]))} is complete`},
  {method: 'whenVarbit', field: 'varbits', value: 'varbit', editable: false, tier: 'advanced', rank: 95, label: 'Varbit condition',
    describe: args => `Only while ${name(String(args[0]))} = ${args[1]}`},
  // Kept as written on areas: an area that stops counting once its item is used up would turn safe mid-fight.
  {method: 'whenCarrying', field: 'carrying', value: 'item', editable: false, tier: 'advanced', rank: 96, label: 'Item condition',
    describe: args => `Only while the player carries ${name(String(args[0]))}`},
  {method: 'safeWhileVarbits', field: 'safeRule', value: 'any', editable: false, tier: 'basic', rank: 100, label: 'Safe while',
    describe: (args, text) => `Safe while ${text}`},
  {method: 'onlyWithSetting', field: 'safeRule', value: 'any', editable: false, tier: 'basic', rank: 101, label: 'Safe only with a setting',
    describe: () => 'Only safe while a plugin setting is on'},
];

export const ENTRANCE_ROWS = [
  {method: 'object', field: 'factory', value: 'factory', editable: true, rank: 0},
  {method: 'npc', field: 'factory', value: 'factory', editable: true, rank: 0},
  {method: 'objectOrNpc', field: 'factory', value: 'factory', editable: true, rank: 0},
  {method: 'regions', field: 'regions', value: 'ints', editable: true, tier: 'basic', rank: 10, label: 'Entrance regions'},
  {method: 'warnsInChunks', field: 'warnChunks', value: 'ints', editable: true, tier: 'basic', rank: 20, label: 'Entrance warns only in chunks'},
  {method: 'onlyEntranceWarns', field: 'onlyEntranceWarns', value: 'flag', editable: true, tier: 'basic', rank: 30, label: 'Only the entrance warns',
    describe: () => 'Being in the entrance’s regions doesn’t warn; only the entrance does.'},
  {method: 'prioritized', field: 'prioritized', value: 'flag', editable: true, tier: 'basic', rank: 40, label: 'Keep “Enter” first'},
  {method: 'overlayText', field: 'overlayText', value: 'flag', editable: true, tier: 'basic', rank: 45, label: 'Warning text under the entrance'},
  {method: 'foundInChunks', field: 'foundInChunks', value: 'ints', editable: true, tier: 'basic', rank: 50, label: 'Detection chunks'},
  {method: 'insideWhen', field: 'direction', value: 'constant', editable: true, tier: 'basic', rank: 60, label: 'Inside direction'},
  {method: 'onPlane', field: 'plane', value: 'plane', editable: true, tier: 'advanced', rank: 70, label: 'Entrance floor',
    describe: args => args.length > 1 ? `Floor ${args[0]} in regions ${list(args.slice(1))}` : `Only while the player is on floor ${args[0]}`},
  {method: 'onlyInRegions', field: 'onlyInRegions', value: 'ints', editable: true, tier: 'advanced', rank: 75, label: 'Only while the player is in',
    describe: args => `Only while the player is in regions ${list(args)}`},
  {method: 'onInstancePlanes', field: 'instancePlanes', value: 'ints', editable: false, tier: 'advanced', rank: 78, label: 'Instance floors',
    describe: args => `Only on instance floors ${list(args)}`},
  {method: 'whenVarbit', field: 'varbits', value: 'varbit', editable: false, tier: 'advanced', rank: 80, label: 'Varbit condition',
    describe: args => `Only while ${name(String(args[0]))} = ${args[1]}`},
  {method: 'closest', field: 'closest', value: 'flag', editable: false, tier: 'advanced', rank: 85, label: 'Nearest copy only',
    describe: () => 'Only the nearest copy of each entrance ID warns.'},
  {method: 'clearedOnDespawn', field: 'lifecycle', value: 'any', editable: false, tier: 'advanced', rank: 90, label: 'Cleared on despawn',
    describe: args => args.length ? `Every copy of ${list(args)} is removed when one despawns` : 'Every copy is removed when one despawns'},
  {method: 'goneWhenChanged', field: 'lifecycle', value: 'any', editable: false, tier: 'advanced', rank: 91, label: 'Gone when changed',
    describe: args => args.length ? `${list(args)} stop counting once the NPC changes` : 'Stops counting once the NPC changes'},
  {method: 'respawnsInPlace', field: 'lifecycle', value: 'any', editable: false, tier: 'advanced', rank: 92, label: 'Respawns in place',
    describe: args => args.length ? `${list(args)} respawn in place` : 'Respawns in place'},
  {method: 'despawnsAs', field: 'lifecycle', value: 'any', editable: false, tier: 'advanced', rank: 93, label: 'Despawns as',
    describe: args => `Despawns as ${args[0]}`},
  {method: 'goneWhenNpcSpawns', field: 'lifecycle', value: 'any', editable: false, tier: 'advanced', rank: 94, label: 'Ends when an NPC spawns',
    describe: args => `No longer an entrance once ${args[0]} spawns`},
  {method: 'fromAnyRegion', field: 'fromAnyRegion', value: 'flag', editable: false, tier: 'advanced', rank: 95, label: 'Seen from any region',
    describe: () => 'Matched wherever it is seen, such as from a neighbouring region.'},
  {method: 'whenCarrying', field: 'carrying', value: 'item', editable: true, tier: 'advanced', rank: 96, label: 'Only while carrying',
    describe: args => `Only while the player carries ${name(String(args[0]))}`},
  {method: 'sharedText', field: 'sharedText', value: 'flag', editable: true, tier: 'basic', rank: 99, label: 'One warning for side-by-side objects'},
  // The plugin sets these two itself, from the area's teleportDisabled() and safeguard(...); the table doesn't write them.
  {method: 'crystalDisabled', field: 'crystalDisabled', value: 'flag', editable: false, tier: 'advanced', rank: 100, label: 'Crystal doesn’t work here',
    describe: () => 'The entrance warns that the Escape Crystal can’t teleport out.'},
  {method: 'logoutBug', field: 'logoutBug', value: 'flag', editable: false, tier: 'advanced', rank: 101, label: 'Six-hour logout warning',
    describe: () => 'The entrance shows the six-hour logout warning.'},
];

export const SAFEGUARD_ROWS = [
  {method: 'safeguard', field: 'factory', value: 'factory', editable: false, rank: 0},
  {method: 'lobby', field: 'lobby', value: 'ints', editable: false, rank: 10, label: 'Lobby chunks'},
  {method: 'enableOnSpawn', field: 'lifecycle', value: 'any', editable: false, rank: 20, label: 'Enabled when'},
  {method: 'disableOnSpawn', field: 'lifecycle', value: 'any', editable: false, rank: 30, label: 'Disabled when'},
];

export const ROWS = {area: AREA_ROWS, entrance: ENTRANCE_ROWS, safeguard: SAFEGUARD_ROWS};
export const row = (chain, method) => ROWS[chain].find(r => r.method === method) ?? null;
export const rank = (chain, method) => row(chain, method)?.rank ?? null;
export const ENTRANCE_FACTORIES = {object: 'OBJECT', npc: 'NPC', objectOrNpc: 'OBJECT_OR_NPC'};
export const DIRECTIONS = ['NORTHWARD', 'SOUTHWARD', 'EASTWARD', 'WESTWARD'];
// An _INCLUSIVE direction also counts the entrance's own tile as inside.
export const DIRECTION_VALUES = DIRECTIONS.flatMap(d => [d, `${d}_INCLUSIVE`]);
export const DEATH_TYPES = ['ALL_HARDCORE', 'GROUP_HARDCORE_ONLY', 'SAFE'];

/** Every method the helper understands, for the plugin contract test. */
export const knownMethods = chain => new Set(ROWS[chain].map(r => r.method));
