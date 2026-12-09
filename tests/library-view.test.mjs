import test from 'node:test';
import assert from 'node:assert/strict';
import {inTab, readNotPlanned, readPageSize, firstLimit, nextLimit, NOT_PLANNED_STORAGE, PAGE_SIZE_STORAGE, DEFAULT_PAGE_SIZE} from '../src/core/library-view.mjs';

const row = (overrides = {}) => ({supported: false, draft: false, hasMaps: true, hasEntry: false, notPlanned: false, ...overrides});
const tabs = ['new', 'all', 'supported', 'drafts', 'unresolved', 'notPlanned'];
const shownIn = state => tabs.filter(filter => inTab({...state, filter}));

test('an encounter needing coverage shows in the usual tabs, not in Not planned', () => {
  assert.deepEqual(shownIn(row()), ['new', 'all']);
  assert.deepEqual(shownIn(row({hasMaps: false})), ['new', 'all', 'unresolved']);
});

test('a not-planned encounter shows only under Not planned, and in My drafts while it has a draft', () => {
  assert.deepEqual(shownIn(row({notPlanned: true, hasMaps: false})), ['notPlanned']);
  assert.deepEqual(shownIn(row({notPlanned: true, draft: true})), ['drafts', 'notPlanned']);
});

test('once the plugin supports a not-planned encounter, it shows as supported again', () => {
  assert.deepEqual(shownIn(row({notPlanned: true, supported: true, hasEntry: true})), ['all', 'supported']);
});

test('saved settings are read back, and anything unreadable falls back', () => {
  const storage = values => ({getItem: key => values[key] ?? null});
  assert.deepEqual(readNotPlanned(storage({[NOT_PLANNED_STORAGE]: '["BOSS_A",3,"AREA_B"]'})), ['BOSS_A', 'AREA_B']);
  assert.deepEqual(readNotPlanned(storage({[NOT_PLANNED_STORAGE]: '{not json'})), []);
  assert.deepEqual(readNotPlanned(storage({})), []);
  assert.equal(readPageSize(storage({[PAGE_SIZE_STORAGE]: '96'})), 96);
  assert.equal(readPageSize(storage({[PAGE_SIZE_STORAGE]: '0'})), 0);
  assert.equal(readPageSize(storage({[PAGE_SIZE_STORAGE]: '13'})), DEFAULT_PAGE_SIZE);
  assert.equal(readPageSize(storage({})), DEFAULT_PAGE_SIZE);
});

test('pages grow by the page size, and a page size of 0 shows every card', () => {
  assert.equal(firstLimit(48), 48);
  assert.equal(nextLimit(48, 48), 96);
  assert.equal(firstLimit(0), Infinity);
  assert.equal(nextLimit(24, 0), Infinity);
  assert.equal(['a', 'b', 'c'].slice(0, firstLimit(0)).length, 3);
});
