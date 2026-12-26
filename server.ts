import { parseRows } from './src/rows';
import { excludeAlbums, parseIds, sourceFilter } from './src/sources';

const { IMMICH_URL, IMMICH_API_KEY } = Bun.env;
const rows = parseRows(Bun.env.MOMENTS_ROWS);
if (Bun.env.MOMENTS_ROWS && !rows) console.warn('Ignoring invalid MOMENTS_ROWS (expected 1–20)');
const albumIds = parseIds(Bun.env.IMMICH_ALBUM_IDS);
const libraryIds = parseIds(Bun.env.IMMICH_LIBRARY_IDS);
const base = IMMICH_URL?.replace(/(\/api)?\/?$/, '/api');
const filter = IMMICH_API_KEY ? sourceFilter(albumIds, libraryIds) : undefined;
if (IMMICH_API_KEY && !base) throw new Error('IMMICH_API_KEY requires IMMICH_URL');

const visible = new Map<string, number>();
setInterval(() => {
  for (const [id, expiry] of visible) {
    if (expiry <= Date.now()) visible.delete(id);
  }
}, 600_000);
const cache = { 'Cache-Control': 'private, no-store' };

async function handle(request: Request) {
  const { pathname } = new URL(request.url);
  if (pathname === '/api/config') {
    return Response.json({ proxy: !!base, serverKey: !!IMMICH_API_KEY, albumIds, libraryIds, rows }, { headers: cache });
  }
  if (pathname === '/' || pathname === '/index.html') return new Response(Bun.file('dist/index.html'));
  if (/^\/assets\/[\w.-]+\.(js|css)$/.test(pathname)) return new Response(Bun.file('dist' + pathname));

  const key = IMMICH_API_KEY || request.headers.get('x-api-key');
  if (!base || !key) return new Response(null, { status: 404 });
  const headers = { 'x-api-key': key, 'content-type': 'application/json' };

  if (pathname === '/api/search/metadata' && request.method === 'POST') {
    const query = await request.json();
    // A client may only narrow the server key's configured selection.
    const exclusions = query.filter?.albumIds?.none ?? [];
    if (!Array.isArray(exclusions) || !exclusions.every(id => typeof id === 'string')) {
      return Response.json({ message: 'Invalid album exclusions' }, { status: 400 });
    }
    const selection = filter ? excludeAlbums(filter, exclusions) : query.filter;
    const response = await fetch(base + '/search/metadata', {
      method: 'POST', headers, redirect: 'error',
      body: JSON.stringify({ filter: selection, size: 1000, cursor: query.cursor }),
    });
    if (!response.ok) {
      // Preserve Immich's validation details without forwarding headers or raw error pages.
      const error = response.status === 400 ? await response.json().catch(() => null) : null;
      const message = typeof error?.message === 'string' ? error.message.slice(0, 250) : 'Immich search failed';
      const errors = Array.isArray(error?.errors) ? error.errors.slice(0, 3).map(({ path, message }) => ({
        path: Array.isArray(path) ? path : [],
        message: String(message).slice(0, 200),
      })) : [];
      console.error(`Immich metadata search failed (HTTP ${response.status}):`, message, errors);
      return Response.json({ message, errors }, { status: response.status, headers: cache });
    }

    const { assets } = await response.json();
    if (!('nextCursor' in assets)) throw new Error('Immich v3 search required');
    const items = assets.items.map(({ id, type, createdAt, width, height }) => {
      if (filter) visible.set(id, Date.now() + 600_000);
      return { id, type, createdAt, width, height };
    });
    return Response.json({ assets: { items, nextCursor: assets.nextCursor } }, { headers: cache });
  }

  const media = pathname.match(/^\/api\/assets\/([\da-f-]+)\/(thumbnail|video\/playback)$/i);
  if (media && request.method === 'GET') {
    const [, id, kind] = media;
    if (filter && (visible.get(id) ?? 0) <= Date.now()) return new Response(null, { status: 404 });
    const suffix = kind === 'thumbnail' ? '?size=preview' : '';
    const response = await fetch(base + '/assets/' + id + '/' + kind + suffix, { headers, redirect: 'error' });
    if (!response.ok) return new Response(null, { status: response.status });
    return new Response(response.body, {
      headers: { ...cache, 'Content-Type': response.headers.get('content-type') ?? 'application/octet-stream' },
    });
  }
  return new Response(null, { status: 404 });
}

Bun.serve({
  port: 8080,
  fetch: handle,
  error(error) {
    console.error(error.message);
    return Response.json({ message: "Immich proxy failed" }, { status: 502 });
  },
});
