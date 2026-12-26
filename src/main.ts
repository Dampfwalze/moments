import { parseRows } from "./rows";
import { parseIds } from "./sources";
import { DefaultOptions, KioskEngine } from "./kioskEngine";
import { ImmichService } from "./immichService";

const KEY_BASE_URL = "immich_base_url";
const KEY_API_KEY = "immich_api_key";
const KEY_ALBUM_ID = "immich_album_id";
const KEY_LIBRARY_ID = "immich_library_id";

const setupDiv = document.getElementById("setup") as HTMLDivElement;
const urlInput = document.getElementById("baseUrl") as HTMLInputElement;
const keyInput = document.getElementById("apiKey") as HTMLInputElement;
const albumInput = document.getElementById("albumId") as HTMLInputElement;
const libraryInput = document.getElementById("libraryId") as HTMLInputElement;
const rowsInput = document.getElementById("rows") as HTMLInputElement;
// Accept both URL-encoded keys and literal + characters in shell-built URLs.
const params = new URLSearchParams(location.hash.slice(1).replace(/\+/g, "%2B"));
const urlKey = params.get("key")?.trim();
if (params.has("key")) {
  params.delete("key");
  const fragment = params.toString();
  history.replaceState(null, "", location.pathname + location.search + (fragment ? "#" + fragment : ""));
}
const urlAlbums = parseIds(params.getAll("albums").join(","));
const urlRows = parseRows(params.get("rows"));
const startBtn = document.getElementById("startBtn") as HTMLButtonElement;

async function setup() {
  const response = await fetch('/api/config');
  const config = response.ok ? await response.json() : {};
  urlInput.value = config.proxy ? "/" : localStorage.getItem(KEY_BASE_URL) || "";
  urlInput.hidden = !!config.proxy;
  // Only send fragment credentials through the configured same-origin proxy.
  const castKey = config.proxy && !config.serverKey ? urlKey : undefined;
  keyInput.value = config.serverKey ? "" : castKey || localStorage.getItem(KEY_API_KEY) || "";
  keyInput.hidden = !!config.serverKey;

  const preset = config.albumIds?.length || config.libraryIds?.length;
  const defaults = preset ? config.albumIds : parseIds(localStorage.getItem(KEY_ALBUM_ID) || "");
  const additions = config.serverKey ? urlAlbums.filter(id => id.startsWith("-")) : urlAlbums;
  albumInput.value = [...new Set([...defaults, ...additions])].join(",");
  libraryInput.value = preset ? config.libraryIds.join(",") : localStorage.getItem(KEY_LIBRARY_ID) || "";
  albumInput.disabled = libraryInput.disabled = !!config.serverKey;

  const savedRows = urlKey || config.serverKey ? undefined : parseRows(localStorage.getItem("moments_rows"));
  rowsInput.value = String(urlRows ?? config.rows ?? savedRows ?? "");

  const hasSource = libraryInput.value || parseIds(albumInput.value).some(id => !id.startsWith("-"));
  if ((config.serverKey || (castKey && hasSource)) && !params.has("setup")) startBtn.click();
  else setupDiv.classList.remove("hidden");
}

startBtn.addEventListener("click", async () => {
  if (!rowsInput.reportValidity()) return;
  const rows = parseRows(rowsInput.value);
  const baseUrl = urlInput.value.trim();
  const apiKey = keyInput.value.trim();
  const albumIds = parseIds(albumInput.value);
  const libraryIds = parseIds(libraryInput.value);

  if (!baseUrl || (!keyInput.hidden && !apiKey) || !(libraryIds.length || albumIds.some(id => !id.startsWith("-")))) {
    alert("Enter the server, API key and at least one included album or library.");
    return;
  }

  if (albumIds.includes("-")) {
    alert("Enter an album ID after the minus sign.");
    return;
  }

  if (!keyInput.hidden && !urlKey) {
    if (!urlRows) localStorage.setItem("moments_rows", rowsInput.value);
    if (!urlInput.hidden) localStorage.setItem(KEY_BASE_URL, baseUrl);
    localStorage.setItem(KEY_API_KEY, apiKey);
    if (!urlAlbums.length) localStorage.setItem(KEY_ALBUM_ID, albumIds.join(","));
    localStorage.setItem(KEY_LIBRARY_ID, libraryIds.join(","));
  }

  setupDiv.classList.add("hidden");

  try {
    const service = new ImmichService({ baseUrl, apiKey, albumIds, libraryIds });

    // Start polling in background
    await service.startPolling(libraryIds.length ? 300_000 : 5000);

    const engine = new KioskEngine(service, { ...DefaultOptions, rows });
    engine.start();
  } catch (error) {
    console.error(error);
    alert("Failed to start kiosk. Check console for details.");
    setupDiv.classList.remove("hidden");
  }
});

setup().catch(() => setupDiv.classList.remove("hidden"));
