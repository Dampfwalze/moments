import { expect, test } from 'bun:test';
import { excludeAlbums, parseIds, sourceFilter } from './src/sources';

test('excludes albums from a library without adding an album source', () => {
  expect(sourceFilter(parseIds(' -private, -hidden, -private '), ['library'])).toEqual({
    libraryId: { eq: 'library' }, type: { eq: 'IMAGE' }, albumIds: { none: ['private', 'hidden'] },
  });
});

test('keeps album inclusion and exclusion on an album-only search', () => {
  expect(sourceFilter(['party', '-private'], [])).toEqual({
    albumIds: { any: ['party'], none: ['private'] },
  });
});

test('exclusions apply across all sources even when an album is also included', () => {
  expect(sourceFilter(['party', '-party'], ['a', 'b'])).toEqual({
    albumIds: { none: ['party'] },
    or: [
      { libraryId: { eq: 'a' }, type: { eq: 'IMAGE' } },
      { libraryId: { eq: 'b' }, type: { eq: 'IMAGE' } },
      { albumIds: { any: ['party'] } },
    ],
  });
});

test('never expands an exclusion-only selection to all accessible photos', () => {
  expect(() => sourceFilter(['-private'], [])).toThrow();
  expect(() => sourceFilter(['-'], ['library'])).toThrow();
  expect(sourceFilter(['party'], [])).toEqual({ albumIds: { any: ['party'] } });
});

test('per-launch exclusions preserve configured sources without affecting other viewers', () => {
  const configured = sourceFilter(['party', '-private'], []);
  const selection = excludeAlbums(configured, ['private', 'hidden']);
  expect(selection.albumIds).toEqual({ any: ['party'], none: ['private', 'hidden'] });
  expect(configured.albumIds).toEqual({ any: ['party'], none: ['private'] });
});
