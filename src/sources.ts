import { AssetTypeEnum } from '@immich/sdk';
import type { SearchFilter } from '@immich/sdk';

export function parseIds(value = '') {
  return [...new Set(value.split(',').map(id => id.trim()).filter(Boolean))];
}

export function sourceFilter(albumIds: string[], libraryIds: string[]): SearchFilter {
  const sources: SearchFilter[] = libraryIds.map(eq => ({
    libraryId: { eq }, type: { eq: AssetTypeEnum.Image },
  }));
  if (albumIds.length) sources.push({ albumIds: { any: albumIds } });
  if (!sources.length) throw new Error('Choose at least one library or album');
  return sources.length === 1 ? sources[0] : { or: sources };
}
