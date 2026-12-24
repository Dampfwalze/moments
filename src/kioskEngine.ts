import { ImmichService } from "./immichService";

interface KioskOptions {
  highlightScale: number;
  popUpDuration: number;
  highlightDuration: number;
  popDownDuration: number;
  allowedRelativeWidthFromCenterForAdditions: number;
  easing: string;
  rowHeight: number;
  rows?: number;
}

const baseDuration = 1250;

export const DefaultOptions: KioskOptions = {
  highlightScale: 1.5,
  popUpDuration: baseDuration,
  highlightDuration: baseDuration * 5,
  popDownDuration: baseDuration * 0.75,
  allowedRelativeWidthFromCenterForAdditions: 0.4,
  easing: "cubic-bezier(0.65, 0.05, 0.36, 1)",
  rowHeight: 200,
};

// Keep a zoomed photo inside the viewport, or center it if it cannot fit.
function zoomOffset(start: number, size: number, viewport: number, scale: number) {
  const center = start + size / 2;
  const radius = size * scale / 2;
  if (radius * 2 > viewport) return viewport / 2 - center;
  return Math.max(radius, Math.min(center, viewport - radius)) - center;
}

type KioskMediaElement = HTMLImageElement | HTMLVideoElement;

export class KioskEngine {
  private options: KioskOptions;
  private service: ImmichService;
  private isRunning = false;
  private rowElements: HTMLDivElement[] = [];
  private displayedIds = new Set<string>();
  private nextAsset?: Promise<KioskMediaElement | null>;
  private needsLayoutUpdate = false;
  private readonly handleResize = () => {
    this.needsLayoutUpdate = true;
  };

  constructor(service: ImmichService, options: KioskOptions = DefaultOptions) {
    this.service = service;
    this.options = options;
  }

  public async start() {
    this.isRunning = true;

    // Hide cursor when the show starts
    document.body.classList.add('no-cursor');

    this.setupGrid();
    window.addEventListener('resize', this.handleResize);

    // Wait for at least one asset to exist
    while (this.isRunning && !this.service.hasContent()) {
      await this.sleep(500);
    }

    // Initial Fill: Fill the screen with historical assets
    await this.fillScreen();

    // Main Loop: Add new assets one by one with animation
    while (this.isRunning) {
      try {
        if (this.needsLayoutUpdate) {
          this.updateGrid();
          await this.fillScreen();
        }
        await this.processNextIteration();
      } catch (error) {
        console.error("Error in main loop:", error);
        await this.sleep(1000);
      }
    }
  }

  public stop() {
    this.isRunning = false;
    this.nextAsset?.then(element => {
      if (element) this.removeAsset(element);
    });
    this.nextAsset = undefined;
    window.removeEventListener('resize', this.handleResize);
    // Show cursor again if stopped
    document.body.classList.remove('no-cursor');
  }

  private setupGrid() {
    document.body.innerHTML = '';
    this.rowElements = [];
    if (this.options.rows) {
      document.body.style.gridTemplateRows = `repeat(${this.options.rows}, minmax(0, 1fr))`;
    }
    document.body.style.setProperty('--row-height', `${this.options.rowHeight}px`);
    this.updateGrid();
  }

  private updateGrid() {
    this.needsLayoutUpdate = false;
    const style = getComputedStyle(document.body);
    const gap = parseFloat(style.rowGap);
    const availableHeight = window.innerHeight - parseFloat(style.marginTop);
    const rowCount = this.options.rows ?? Math.max(1, Math.ceil((availableHeight + gap) / (this.options.rowHeight + gap)));

    while (this.rowElements.length > rowCount) {
      const row = this.rowElements.pop()!;
      for (const element of row.querySelectorAll<KioskMediaElement>('img, video')) {
        this.removeAsset(element);
      }
      row.remove();
    }

    while (this.rowElements.length < rowCount) {
      const row = document.createElement("div");
      row.classList.add("row");
      document.body.appendChild(row);
      this.rowElements.push(row);
    }
  }

  private async fillScreen() {
    for (const selectedRow of this.rowElements) {
      // Try to fill row until width > viewport
      while (this.isRunning) {
        const mediaInRow = Array.from(selectedRow.querySelectorAll("img, video")) as KioskMediaElement[];
        const widthOfRow = mediaInRow.reduce((sum, el) => sum + el.getBoundingClientRect().width, 0);

        if (widthOfRow >= window.innerWidth) break;

        const element = await this.loadAsset();
        if (!element) break;
        selectedRow.appendChild(element);
        if (element instanceof HTMLVideoElement) void element.play().catch(console.error);
      }
    }
  }

  private async processNextIteration() {
    const row = this.rowElements[Math.floor(Math.random() * this.rowElements.length)];
    const pending = this.nextAsset;
    this.nextAsset = undefined;
    const element = await pending ?? await this.loadAsset();
    if (!element) {
      await this.sleep(500);
      return;
    }

    if (!this.isRunning) {
      this.removeAsset(element);
      return;
    }

    // Measure the old positions, then insert at full size in a single layout.
    const neighbors = Array.from(row.querySelectorAll<KioskMediaElement>("img, video"));
    const left = neighbors.map(item => item.getBoundingClientRect().left);
    const radius = this.options.allowedRelativeWidthFromCenterForAdditions * window.innerWidth;
    const central = neighbors.filter((_, i) => Math.abs(left[i] - window.innerWidth / 2) <= radius);
    const sibling = central[Math.floor(Math.random() * central.length)]
      ?? neighbors[Math.floor(neighbors.length / 2)] ?? null;
    row.insertBefore(element, sibling);

    const rect = element.getBoundingClientRect();
    const shifts = neighbors.map((item, i) => left[i] - item.getBoundingClientRect().left);
    const scale = this.options.highlightScale;
    const x = zoomOffset(rect.left, rect.width, window.innerWidth, scale);
    const y = zoomOffset(rect.top, rect.height, window.innerHeight, scale);
    const zoom = `translate(${x}px, ${y}px) scale(${scale})`;

    // Hold the row in its old positions for one paint. A nonzero opacity
    // lets the browser rasterize the photo at highlight size before it moves.
    element.classList.add("highlight");
    element.style.transform = zoom;
    element.style.opacity = "0.001";
    element.style.willChange = "transform, opacity";
    const offsets = shifts.map(shift => `translateX(${shift}px)`);
    neighbors.forEach((item, i) => { item.style.transform = offsets[i]; });
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

    element.style.removeProperty("opacity");
    if (element instanceof HTMLVideoElement) void element.play().catch(console.error);
    for (const item of neighbors) item.style.removeProperty("transform");
    const duration = this.options.popUpDuration;
    const slides = neighbors.map((item, i) => this.move(item, offsets[i], duration));
    await Promise.all([...slides, this.move(element, "translate(0px, 0px) scale(0)", duration)]);
    element.style.removeProperty("will-change");

    // Reuse the decoded element, with only one extra asset held in memory.
    if (this.isRunning) this.nextAsset = this.loadAsset();
    await this.sleep(this.options.highlightDuration);

    await this.settleRow(element, neighbors, zoom);
  }

  private async settleRow(element: KioskMediaElement, neighbors: KioskMediaElement[], zoom: string) {
    // Removing offscreen items recenters the flex row. Slide the remaining
    // items back from their previous positions while the highlight shrinks.
    const outside = neighbors.filter(item => {
      const bounds = item.getBoundingClientRect();
      return bounds.right < 0 || bounds.left > window.innerWidth;
    });
    const oldLeft = element.offsetLeft;
    for (const item of outside) this.removeAsset(item);
    const delta = oldLeft - element.offsetLeft;
    element.style.removeProperty("transform");
    const shift = `translateX(${delta}px)`;
    const down = this.options.popDownDuration;
    const animations = [this.move(element, `${shift} ${zoom}`, down)];
    if (delta) {
      for (const item of neighbors) {
        if (item.isConnected) animations.push(this.move(item, shift, down));
      }
    }
    await Promise.all(animations);
    element.classList.remove("highlight");
  }

  private async move(element: KioskMediaElement, from: string, duration: number) {
    const animation = element.animate(
      [{ transform: from }, { transform: element.style.transform || "none" }],
      { duration, easing: this.options.easing }
    );
    await animation.finished;
  }

  private async loadAsset(): Promise<KioskMediaElement | null> {
    const asset = this.service.getNextImage(this.displayedIds);
    if (!asset) return null;

    const element = document.createElement(asset.type === "VIDEO" ? "video" : "img");
    element.dataset.immichId = asset.id;
    this.displayedIds.add(asset.id);
    try {
      if (element instanceof HTMLVideoElement) {
        element.muted = true;
        element.preload = "auto";
        element.loop = true;
        element.playsInline = true;
        const url = await this.service.fetchVideoBlob(asset);
        element.dataset.blobUrl = url;
        await new Promise<void>((resolve, reject) => {
          element.onloadeddata = () => resolve();
          element.onerror = reject;
          element.src = url;
        });
      } else {
        const url = await this.service.fetchImageBlob(asset);
        element.dataset.blobUrl = url;
        element.decoding = "async";
        element.src = url;
        await element.decode();
      }
      return element;
    } catch (error) {
      console.error("Failed to load asset data", error);
      this.removeAsset(element);
      return null;
    }
  }

  private removeAsset(element: KioskMediaElement) {
    for (const animation of element.getAnimations()) animation.cancel();
    if (element.dataset.blobUrl) URL.revokeObjectURL(element.dataset.blobUrl);
    if (element.dataset.immichId) this.displayedIds.delete(element.dataset.immichId);
    element.remove();
  }

  private sleep(ms: number) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
