import { AssetTypeEnum } from '@immich/sdk';
import type { SearchFilter } from '@immich/sdk';

export function parseIds(value = '') {
  return [...new Set(value.split(',').map(id => id.trim()).filter(Boolean))];
}

export function sourceFilter(albumIds: string[], libraryIds: string[]): SearchFilter {
  const included = albumIds.filter(id => !id.startsWith('-'));
  const excluded = albumIds.filter(id => id.startsWith('-')).map(id => id.slice(1).trim());
  if (excluded.includes('')) throw new Error('Provide an album ID after the minus sign');

  const sources: SearchFilter[] = libraryIds.map(eq => ({
    libraryId: { eq }, type: { eq: AssetTypeEnum.Image },
  }));
  if (included.length) sources.push({ albumIds: { any: included } });
  if (!sources.length) throw new Error('Choose at least one library or included album');

  // Apply exclusions to the entire selection, including matches from other sources.
  const filter: SearchFilter = sources.length === 1 ? sources[0] : { or: sources };
  return excludeAlbums(filter, excluded);
}

export function excludeAlbums(filter: SearchFilter, excluded: string[] = []): SearchFilter {
  if (!excluded.length) return filter;
  const none = [...new Set([...(filter.albumIds?.none ?? []), ...excluded])];
  return { ...filter, albumIds: { ...filter.albumIds, none } };
}
