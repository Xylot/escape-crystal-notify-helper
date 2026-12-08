// The area types the plugin's table can hold. Adding a type is one row here,
// plus a discovery source if the wiki lists it.
// encounter: listed in the plugin's side panel with an icon and crystal limit.
// authorEntrance: the guided flow configures an entrance for this type.

export const AREA_TYPES = [
  {type: 'BOSS', factory: 'boss', prefix: 'BOSS_', label: 'Boss', collection: 'Bosses', encounter: true, authorEntrance: true},
  {type: 'RAID', factory: 'raid', prefix: 'RAIDS_', label: 'Raid', collection: 'Raids', encounter: true, authorEntrance: true},
  {type: 'DUNGEON', factory: 'dungeon', prefix: 'DUNGEON_', label: 'Dungeon', collection: 'Dungeons', encounter: false, authorEntrance: false},
  {type: 'MINIGAME', factory: 'minigame', prefix: 'MG_', label: 'Minigame', collection: 'Minigames', encounter: false, authorEntrance: false},
  // Any other location, such as a town, island or wilderness spot; listed from the wiki's Category:Locations.
  {type: 'AREA', factory: 'area', prefix: 'AREA_', label: 'Area', collection: 'Areas', encounter: false, authorEntrance: false},
];

export const TYPE_NAMES = AREA_TYPES.map(t => t.type);
export const areaType = type => AREA_TYPES.find(t => t.type === type) ?? null;
export const typeOfFactory = factory => AREA_TYPES.find(t => t.factory === factory) ?? null;

/** The type of a model, draft or library row; falls back to the ID prefix. */
export function typeOf(value) {
  if (value?.type && areaType(value.type)) return value.type;
  const id = value?.id ?? '';
  return [...AREA_TYPES].sort((a, b) => b.prefix.length - a.prefix.length).find(t => id.startsWith(t.prefix))?.type ?? 'BOSS';
}
export const isEncounter = value => !!areaType(typeOf(value))?.encounter;
export const authorsEntrance = value => !!areaType(typeOf(value))?.authorEntrance;
export const isDungeon = value => typeOf(value) === 'DUNGEON';
export const isMinigame = value => typeOf(value) === 'MINIGAME';
export const isArea = value => typeOf(value) === 'AREA';
/** Pictured by its wiki location map rather than a portrait. */
export const usesLocationMap = value => isDungeon(value) || isArea(value);
/** Types authored as coverage only: Coverage → Review. */
export const coverageOnly = value => !authorsEntrance(value);

/** A new enum ID from a display name. Existing IDs are never regenerated. */
// Apostrophes join their word, as in the plugin's DUNGEON_GIANTS_DEN.
export function areaId(name, type = 'BOSS') {
  const prefix = areaType(type)?.prefix ?? 'BOSS_';
  return prefix + name.normalize('NFKD').replace(/['‘’`]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').toUpperCase();
}
/** The ID the helper gave a name before apostrophes joined their word, such as DUNGEON_JORMUNGAND_S_PRISON. */
export function legacyAreaId(name, type = 'BOSS') {
  const prefix = areaType(type)?.prefix ?? 'BOSS_';
  return prefix + name.normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').toUpperCase();
}
