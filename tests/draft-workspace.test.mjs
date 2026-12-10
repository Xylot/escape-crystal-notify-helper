import test from 'node:test';
import assert from 'node:assert/strict';
import { discardEncounter, discardEncounters } from '../src/core/draft-workspace.mjs';
import { addedUpstream, draftChange, draftFromArea, entryId, newDraft, previewEntry } from '../src/core/drafts.mjs';
import { readTable } from '../src/core/plugin/read.mjs';
import { AREAS_PATH } from '../src/core/plugin/layout.mjs';
import { snapshot } from './pr-fixtures.mjs';

test('discard removes saved manual maps that could seed the next draft', () => {
  const before = {
    drafts: { BOSS_FIRST: { id: 'BOSS_FIRST' }, BOSS_OTHER: { id: 'BOSS_OTHER' } },
    evidenceContexts: {
      BOSS_FIRST: { arena: { region: 12851 }, entrance: { region: 12582, source: 'Manual coordinates' } },
      BOSS_OTHER: { entrance: { region: 12582 } },
    },
  };
  const discarded = discardEncounter(before, 'BOSS_FIRST');
  assert.equal(discarded.drafts.BOSS_FIRST, undefined);
  assert.equal(discarded.evidenceContexts.BOSS_FIRST, undefined);
  assert.deepEqual(discarded.drafts.BOSS_OTHER, before.drafts.BOSS_OTHER);
  assert.deepEqual(discarded.evidenceContexts.BOSS_OTHER, before.evidenceContexts.BOSS_OTHER);
  // History keeps an intact revision, including the corresponding map selection.
  assert.equal(before.drafts.BOSS_FIRST.id, 'BOSS_FIRST');
  assert.equal(before.evidenceContexts.BOSS_FIRST.entrance.region, 12582);
  assert.deepEqual(JSON.parse(JSON.stringify(discarded)), discarded);
});

test('discard retains the independent entrance image preference, including no image', () => {
  for (const entranceImage of ['chosen-image', null]) {
    const discarded = discardEncounter({ drafts: {}, evidenceContexts: {
      BOSS_FIRST: { arena: { region: 12851 }, entrance: { region: 12582 }, entranceImage },
    } }, 'BOSS_FIRST');
    assert.deepEqual(discarded.evidenceContexts.BOSS_FIRST, { entranceImage });
  }
});

test('new drafts for areas the plugin has since added are found, and only those', () => {
  const existing = readTable(snapshot.sources[AREAS_PATH]).areas[0];
  const stale = newDraft({ id: existing.id, type: existing.type, name: existing.name });
  const fresh = newDraft({ id: 'BOSS_NOT_IN_THE_PLUGIN', type: 'BOSS', name: 'Not in the plugin' });
  const edit = draftFromArea(existing);
  assert.deepEqual(addedUpstream(snapshot, [stale, fresh, edit]).map(d => d.id), [existing.id]);
  assert.deepEqual(addedUpstream({ ...snapshot, sources: {} }, [stale]), []);
});

test('discarding several drafts drops each with its map selections', () => {
  const before = {
    drafts: { A: { id: 'A' }, B: { id: 'B' }, C: { id: 'C' } },
    evidenceContexts: { A: { arena: { region: 1 } }, B: { entranceImage: 'kept' } },
  };
  const after = discardEncounters(before, ['A', 'B']);
  assert.deepEqual(Object.keys(after.drafts), ['C']);
  assert.deepEqual(after.evidenceContexts, { B: { entranceImage: 'kept' } });
});

test('renaming an area the plugin does not have yet renames its enum constant', () => {
  const draft = { ...newDraft({ id: 'BOSS_WIKI_TITLE', type: 'BOSS', name: 'Wiki title' }), name: "Jormungand's Prison" };
  assert.equal(entryId(draft), 'BOSS_JORMUNGANDS_PRISON');
  assert.equal(draftChange(draft).id, 'BOSS_JORMUNGANDS_PRISON');
  assert.match(previewEntry(draft), /^BOSS_JORMUNGANDS_PRISON\(/);
  assert.equal(entryId({ ...draft, type: 'DUNGEON' }), 'DUNGEON_JORMUNGANDS_PRISON');
  // A name with nothing to make a constant from keeps the library's ID.
  assert.equal(entryId({ ...draft, name: '  ' }), 'BOSS_WIKI_TITLE');
});

test('an area the plugin already has keeps its enum constant when renamed', () => {
  const existing = readTable(snapshot.sources[AREAS_PATH]).areas[0];
  const renamed = { ...draftFromArea(existing), name: 'Something else entirely' };
  assert.equal(entryId(renamed), existing.id);
  assert.equal(draftChange(renamed).id, existing.id);
  assert.equal(draftChange(renamed).fields.name, 'Something else entirely');
});

test('a renamed new draft is found once the plugin adds it under its new constant', () => {
  const existing = readTable(snapshot.sources[AREAS_PATH]).areas.find(area => entryId(newDraft(area)) === area.id);
  const renamed = { ...newDraft({ id: 'BOSS_OLD_WIKI_ID', type: existing.type, name: 'Old' }), name: existing.name };
  assert.deepEqual(addedUpstream(snapshot, [renamed]).map(d => d.id), ['BOSS_OLD_WIKI_ID']);
});
