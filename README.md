# Moments

An animated photo wall for Immich v3. The browser uses `@immich/sdk` to search selected sources and load previews and videos. Bun builds the frontend, serves it and optionally proxies Immich requests.

## NAS deployment

Copy the project to the NAS and run these commands from its directory.

```sh
cp -n .env.example .env
chmod 600 .env
```

Edit `.env`. Point `MOMENTS_HOST` at your Traefik host using DNS. Set `TRAEFIK_NETWORK` to the existing Docker network name and `TRAEFIK_ENTRYPOINT` to your HTTPS entrypoint. Leave `TRAEFIK_CERT_RESOLVER` empty if Traefik already has a certificate for this hostname.

**The router has no access middleware or login.** With a server key, everyone who can reach the URL can view the selected media. Restrict access through your network or existing Traefik configuration.

```sh
docker compose config --quiet
docker compose up -d --build
```

Compose builds the local image and connects it to Traefik without publishing a host port. Open `https://<MOMENTS_HOST>/`. Rerun the Compose command after changing configuration.

## Immich configuration

All Immich variables can be left blank for the original browser setup. The browser needs permission to make cross-origin requests to Immich in that mode. Setting just `IMMICH_URL` enables the same-origin proxy and lets you enter the key in the form. Use an Immich address reachable from the container, such as a trusted NAS LAN address or an HTTPS origin. A trailing `/api` is optional.

| Variable | Behavior |
| --- | --- |
| `IMMICH_URL` | Fixed server address for the proxy. Required when using a server key. |
| `IMMICH_API_KEY` | Optional server key. Starts the wall automatically and requires a configured source. Without it, the form remembers the entered key in browser local storage. |
| `IMMICH_LIBRARY_IDS` | Comma-separated external library UUIDs. Includes photos. |
| `IMMICH_ALBUM_IDS` | Comma-separated album UUIDs. Prefix an ID with `-` to exclude that album. |

For example, set `IMMICH_LIBRARY_IDS=library-uuid` and `IMMICH_ALBUM_IDS=-hidden-uuid` to show the library without the hidden album. Use `IMMICH_ALBUM_IDS=party-uuid,-hidden-uuid,-private-uuid` to include another album and exclude two. Replace the placeholders with actual UUIDs. The same syntax works in the setup form.

Exclusions win across all libraries and albums. Include at least one library or positive album ID. Grant `album.read` for exclusions too. After editing album membership, reload the wall or restart casting to apply removals.

Use either list or both. The wall combines matches and deduplicates by asset ID. The lists are editable defaults in manual mode and enforced by Bun in server-key mode. Library searches refresh every five minutes. Album-only searches refresh every five seconds. The wall prioritizes new items and randomly selects older ones. Reload to clear removed items from the browser's rotation.

1. In Immich **Administration → External Libraries**, check the owner and scan the library. To find its UUID, open the browser's Network panel, reload the page and inspect the response to `GET /api/libraries`. Match the name and import paths and copy the library's `id`. [Immich external libraries](https://docs.immich.app/features/libraries/)
2. For albums, copy each UUID from its Immich album URL.
3. Under **Account Settings → API Keys**, create a dedicated key for a user with access to the selected sources. Grant `asset.read` and `asset.view`, plus `album.read` when using albums. Keep the key private. Docker administrators can inspect server environment variables.

## Photo size

Set `MOMENTS_ROWS=3` in Dockhand or enter a row count in the setup form. Choose 1–20 rows. Fewer rows make photos larger. The wall fits the rows to the viewport as it resizes. Leave the field blank for the original automatic layout with 200 px rows.

Open `/#rows=2` to override the default for one launch. The URL takes precedence over the environment, then the saved browser setting. You can edit the value before starting. Use `/#setup` to open the form even when a server key normally starts the wall automatically.

For one launch, append `#albums=-hidden-uuid,-private-uuid` or combine settings with `#rows=3&albums=-hidden-uuid`. These exclusions apply in addition to the configured selection. With a browser or Cast key, positive IDs also add albums. With a server key, only exclusions are accepted. Use a fresh page load or restart the cast after changing the URL.

## Chromecast

With [CATT](https://github.com/skorokithakis/catt) on your computer, you can launch the wall through DashCast with a specific row count.

```sh
catt -d "Living Room" cast_site 'https://moments.example.com/#rows=3'
```

The Chromecast must be able to reach Moments. For automatic startup, configure `IMMICH_URL` and at least one source on the NAS. You can set a server key or supply a per-launch key in the URL fragment. A server key takes precedence.

```sh
printf '%s' "${IMMICH_API_KEY:?Set IMMICH_API_KEY first}" |
  python3 -c 'import sys, urllib.parse; print("https://moments.example.com/#rows=3&key=" + urllib.parse.quote(sys.stdin.read(), safe=""))' |
  catt -d "Living Room" cast_site - >/dev/null
```

**CATT prints the URL and DashCast receives the key.** The example encodes the key and suppresses standard output. Use a dedicated read-only key. Moments removes the key from the page URL and skips local storage writes for that launch. Reloading requires the key again. To avoid sharing the key with DashCast, use the server key or mirror a Chrome tab.


Open the wall in Chrome on a computer on the same Wi-Fi as the Chromecast. Choose **⋮ → Cast, save, and share → Cast**, select **Cast tab** under Sources and choose the TV. Keep the computer awake and the tab open. The NAS does not initiate casting. [Google's instructions](https://support.google.com/chrome/answer/3228332?co=GENIE.Platform%3DDesktop)

## Development

Run `bun install --frozen-lockfile` and `bun run build`, then `bun server.ts`. For hot reload, also run `bun run dev` in another terminal. Vite proxies API requests to Bun on port 8080.
