export type Location = { entranceObjects?:{id:string;name?:string;x:number;y:number}[]; notificationChunks?:number[]; x:number; y:number; region:number; plane:number|null; mapId:string|null; role:string; caption:string; source:string; title:string; revision:number|null; verified:boolean;outline?:[number,number][][];pinX?:number;pinY?:number;icon?:string|null;mtype?:string|null;zoom?:number|null;markerSource?:string;tiles?:{version:string;mapId:number;plane:number};/** Drawn away from its real position on a wiki layout map; see core/layout-check.mjs. */moved?:boolean;/** An unlock outline from the area's music track page. */music?:boolean;/** Where an entrance object leads, from Shortest Path's transports. */transport?:boolean };

export type AreaType = 'BOSS'|'RAID'|'DUNGEON'|'MINIGAME'|'AREA';
export type DeathType = 'ALL_HARDCORE'|'GROUP_HARDCORE_ONLY'|'SAFE';
export type EntranceKind = 'OBJECT'|'NPC'|'OBJECT_OR_NPC';
export type EntranceLayout = 'inside'|'dangerous'|'lobby';
/** A builder call the helper shows but keeps as written. */
export type Rule = {chain:string;method:string;label:string;args:(string|number)[];text:string;description:string|null};
export type Preserved = {chain:string;method:string|null;text:string};

export type AreaEntrance = {
  kind:EntranceKind; ids:string[]; regions:number[]; warnChunks:number[]|null; foundInChunks:number[]|null;
  onlyEntranceWarns:boolean; prioritized:boolean; overlayText:boolean; sharedText:boolean;
  direction:string|null; plane:number|null; onlyInRegions:number[]|null;
  /** Items the player must carry, in their inventory or worn, for the entrance to count: ItemID constants or IDs. */
  carrying:string[];
  rules?:Rule[]; preserved?:Preserved[]; locked?:string[];
};
/** The fields of an area the helper can edit; see src/core/plugin/schema.mjs. */
export type AreaFields = {
  name:string; deathType:DeathType; regions:number[]; warnChunks:number[]|null; excludeChunks:number[];
  planeAll:number|null; planeByRegion:Record<string,number>; onlyInInstance:boolean; teleportDisabled:boolean;
  untilQuest:string|null; icon:string|null; crystalLimit:number|null; entrance:AreaEntrance|null;
};
/** One entry of the plugin's area table. */
export type Area = AreaFields & {
  id:string; type:AreaType; raw:string; safeguard:{name:string;lobby:number[];text:string}|null;
  rules:Rule[]; preserved:Preserved[]; locked:string[]; safeRule?:boolean;
};
export type Draft = AreaFields & {
  id:string; type:AreaType; baseRaw:string|null;
  editFlow?:'fresh'; setupProgress?:number; entranceSetupProgress?:number; objectChunks?:Record<string,number[]>;
  entranceViewPlane?:number; needsReview?:boolean; layoutChoice?:EntranceLayout;
};
/** A library row: a wiki encounter, a plugin area, or both. */
export type Boss = {
  id:string; type:AreaType; name:string; wikiTitle:string; entry:Area|null; regions:number[];
  maps:Location[]; /** Wiki locations drawn away from their real position, kept out of maps. */movedMaps?:Location[]; warnings:string[]; links:string[]; categories?:string[]; locationTitles?:string[];
  supportedBy?:{id:string;name:string}[]; /** The plugin area the contributor linked this row to, when the plugin doesn't match it by name. */linkedTo?:string; supportKnown?:boolean; wikiArea?:string; raidTitle?:string;
  catalogRevision?:number; catalogSource?:string; locationsLoaded?:boolean;
};
export type Snapshot = {
  version:number; format?:string; generatedAt:string|null; pluginFetchedAt?:string|null; wikiFetchedAt?:string|null;
  baseCommit:string|null; sources:Record<string,string>; candidates:Boss[]; dungeons?:Boss[]; /** Category:Locations articles, as AREA rows. */locations?:Boss[]; warnings:string[];
  catalog?:{source:string;revision:number;count:number;fetchedAt:string};
  /** The wiki's current rendered map version; older versions are deleted. */
  wikiMapVersion?:string|null; wikiIncomplete?:string[];
};

export type EvidenceContexts = Record<string, { arena?: Location; entrance?: Location; entranceImage?: string|null }>;
