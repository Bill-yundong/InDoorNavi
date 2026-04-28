import type {
  Tile,
  VectorTile,
  VectorFeature,
  Point,
  TileScheme,
  BoundingBox,
} from '../types';
import { generateTileKey, deduplicateTiles } from '../utils/tileKey';
import { worldToScreen, screenToWorld } from '../utils/geometry';

const DEFAULT_TILE_SCHEME: TileScheme = {
  tileSize: 256,
  minZoom: 0,
  maxZoom: 18,
  origin: { x: 0, y: 0 },
};

const DEFAULT_STYLE = {
  background: '#1a1a2e',
  floor: '#16213e',
  wall: '#0f3460',
  door: '#e94560',
  path: '#533483',
  poi: '#00d9ff',
  text: '#ffffff',
};

export interface MapRendererOptions {
  tileScheme?: TileScheme;
  style?: typeof DEFAULT_STYLE;
  maxConcurrentLoads?: number;
  onTileLoaded?: (tile: Tile) => void;
  onTileLoadError?: (tile: Tile, error: Error) => void;
}

export interface Viewport {
  center: Point;
  zoom: number;
  rotation: number;
  floor: number;
}

export interface TileLoadRequest {
  tile: Tile;
  priority: number;
  timestamp: number;
}

export class MapRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private tileScheme: TileScheme;
  private style: typeof DEFAULT_STYLE;
  private viewport: Viewport;
  private loadedTiles: Map<string, VectorTile> = new Map();
  private pendingRequests: Map<string, TileLoadRequest> = new Map();
  private loadingTiles: Set<string> = new Set();
  private maxConcurrentLoads: number;
  private tileLoader: ((tile: Tile) => Promise<VectorTile | null>) | null = null;
  private animationFrameId: number | null = null;
  private isDirty: boolean = true;
  private onTileLoaded?: (tile: Tile) => void;
  private onTileLoadError?: (tile: Tile, error: Error) => void;

  private interactableFeatures: Map<string, VectorFeature & { screenBounds: { x: number; y: number; width: number; height: number } }> = new Map();
  private hoveredFeatureId: string | null = null;
  private clickListeners: ((feature: VectorFeature, screenPoint: Point) => void)[] = [];
  private hoverListeners: ((feature: VectorFeature | null, screenPoint: Point) => void)[] = [];

  constructor(canvas: HTMLCanvasElement, options: MapRendererOptions = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.tileScheme = options.tileScheme ?? DEFAULT_TILE_SCHEME;
    this.style = options.style ?? DEFAULT_STYLE;
    this.maxConcurrentLoads = options.maxConcurrentLoads ?? 4;
    this.onTileLoaded = options.onTileLoaded;
    this.onTileLoadError = options.onTileLoadError;

    this.viewport = {
      center: { x: 0, y: 0 },
      zoom: 1,
      rotation: 0,
      floor: 0,
    };

    this.setupCanvas();
    this.startRenderLoop();
  }

  private setupCanvas(): void {
    const dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();

    this.canvas.width = rect.width * dpr;
    this.canvas.height = rect.height * dpr;

    this.ctx.scale(dpr, dpr);

    window.addEventListener('resize', this.handleResize.bind(this));
  }

  private handleResize(): void {
    const dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();

    this.canvas.width = rect.width * dpr;
    this.canvas.height = rect.height * dpr;

    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.scale(dpr, dpr);

    this.isDirty = true;
    this.updateTileRequests();
  }

  setTileLoader(loader: (tile: Tile) => Promise<VectorTile | null>): void {
    this.tileLoader = loader;
  }

  setViewport(viewport: Partial<Viewport>): void {
    const oldFloor = this.viewport.floor;

    this.viewport = {
      ...this.viewport,
      ...viewport,
    };

    if (viewport.floor !== undefined && viewport.floor !== oldFloor) {
      this.loadedTiles.clear();
      this.pendingRequests.clear();
    }

    this.isDirty = true;
    this.updateTileRequests();
  }

  getViewport(): Viewport {
    return { ...this.viewport };
  }

  pan(deltaX: number, deltaY: number): void {
    const scale = Math.pow(2, this.viewport.zoom);
    const worldDeltaX = deltaX / scale;
    const worldDeltaY = deltaY / scale;

    this.viewport.center.x -= worldDeltaX;
    this.viewport.center.y -= worldDeltaY;

    this.isDirty = true;
    this.updateTileRequests();
  }

  zoomTo(zoom: number, anchor?: Point): void {
    const clampedZoom = Math.max(
      this.tileScheme.minZoom,
      Math.min(this.tileScheme.maxZoom, zoom)
    );

    if (anchor) {
      const worldBefore = screenToWorld(
        anchor,
        this.viewport.center,
        this.viewport.zoom,
        { width: this.canvas.clientWidth, height: this.canvas.clientHeight }
      );

      this.viewport.zoom = clampedZoom;

      const worldAfter = screenToWorld(
        anchor,
        this.viewport.center,
        this.viewport.zoom,
        { width: this.canvas.clientWidth, height: this.canvas.clientHeight }
      );

      this.viewport.center.x += worldBefore.x - worldAfter.x;
      this.viewport.center.y += worldBefore.y - worldAfter.y;
    } else {
      this.viewport.zoom = clampedZoom;
    }

    this.isDirty = true;
    this.updateTileRequests();
  }

  zoomBy(delta: number, anchor?: Point): void {
    this.zoomTo(this.viewport.zoom + delta, anchor);
  }

  rotateTo(angle: number): void {
    while (angle < 0) angle += 2 * Math.PI;
    while (angle >= 2 * Math.PI) angle -= 2 * Math.PI;
    this.viewport.rotation = angle;
    this.isDirty = true;
  }

  rotateBy(delta: number): void {
    this.rotateTo(this.viewport.rotation + delta);
  }

  screenToWorld(screenPoint: Point): Point {
    return screenToWorld(
      screenPoint,
      this.viewport.center,
      this.viewport.zoom,
      { width: this.canvas.clientWidth, height: this.canvas.clientHeight }
    );
  }

  worldToScreen(worldPoint: Point): Point {
    return worldToScreen(
      worldPoint,
      this.viewport.center,
      this.viewport.zoom,
      { width: this.canvas.clientWidth, height: this.canvas.clientHeight }
    );
  }

  private updateTileRequests(): void {
    if (!this.tileLoader) return;

    const viewBounds = this.getViewBounds();
    const tilesInView = this.getTilesInView(viewBounds);

    for (const tile of tilesInView) {
      const key = generateTileKey(tile);

      if (this.loadedTiles.has(key) || this.loadingTiles.has(key)) {
        continue;
      }

      if (!this.pendingRequests.has(key)) {
        const priority = this.calculateTilePriority(tile);
        this.pendingRequests.set(key, {
          tile,
          priority,
          timestamp: Date.now(),
        });
      }
    }

    this.processPendingRequests();
  }

  private getViewBounds(): BoundingBox {
    const width = this.canvas.clientWidth || this.canvas.offsetWidth || 800;
    const height = this.canvas.clientHeight || this.canvas.offsetHeight || 600;
    const scale = Math.pow(2, this.viewport.zoom);

    const halfWorldWidth = (width / 2) / scale;
    const halfWorldHeight = (height / 2) / scale;

    return {
      minX: this.viewport.center.x - halfWorldWidth,
      maxX: this.viewport.center.x + halfWorldWidth,
      minY: this.viewport.center.y - halfWorldHeight,
      maxY: this.viewport.center.y + halfWorldHeight,
    };
  }

  private getTilesInView(viewBounds: BoundingBox): Tile[] {
    const tiles: Tile[] = [];
    const tileSize = this.tileScheme.tileSize;
    const scale = Math.pow(2, this.viewport.zoom);
    const worldTileSize = tileSize / scale;

    const minTileX = Math.floor(viewBounds.minX / worldTileSize);
    const maxTileX = Math.ceil(viewBounds.maxX / worldTileSize);
    const minTileY = Math.floor(viewBounds.minY / worldTileSize);
    const maxTileY = Math.ceil(viewBounds.maxY / worldTileSize);

    for (let x = minTileX; x <= maxTileX; x++) {
      for (let y = minTileY; y <= maxTileY; y++) {
        tiles.push({
          x,
          y,
          zoom: Math.floor(this.viewport.zoom),
          floor: this.viewport.floor,
        });
      }
    }

    return deduplicateTiles(tiles);
  }

  private calculateTilePriority(tile: Tile): number {
    const tileCenterWorld = {
      x: tile.x * (this.tileScheme.tileSize / Math.pow(2, tile.zoom)),
      y: tile.y * (this.tileScheme.tileSize / Math.pow(2, tile.zoom)),
    };

    const dx = tileCenterWorld.x - this.viewport.center.x;
    const dy = tileCenterWorld.y - this.viewport.center.y;
    const distance = Math.sqrt(dx * dx + dy * dy);

    const zoomDiff = Math.abs(tile.zoom - this.viewport.zoom);

    return distance * (1 + zoomDiff);
  }

  private processPendingRequests(): void {
    while (this.loadingTiles.size < this.maxConcurrentLoads && this.pendingRequests.size > 0) {
      const requests = Array.from(this.pendingRequests.entries()).sort(
        (a, b) => a[1].priority - b[1].priority
      );

      if (requests.length === 0) break;

      const [key, request] = requests[0];
      this.pendingRequests.delete(key);
      this.loadingTiles.add(key);
      this.loadTile(key, request.tile);
    }
  }

  private async loadTile(key: string, tile: Tile): Promise<void> {
    if (!this.tileLoader) {
      this.loadingTiles.delete(key);
      return;
    }

    try {
      const vectorTile = await this.tileLoader(tile);

      if (vectorTile) {
        this.loadedTiles.set(key, vectorTile);
        this.isDirty = true;

        if (this.onTileLoaded) {
          this.onTileLoaded(tile);
        }
      }
    } catch (error) {
      if (this.onTileLoadError) {
        this.onTileLoadError(tile, error as Error);
      }
    } finally {
      this.loadingTiles.delete(key);
      this.processPendingRequests();
    }
  }

  private startRenderLoop(): void {
    const render = () => {
      if (this.isDirty) {
        this.render();
        this.isDirty = false;
      }
      this.animationFrameId = requestAnimationFrame(render);
    };

    this.animationFrameId = requestAnimationFrame(render);
  }

  private render(): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;

    this.ctx.clearRect(0, 0, width, height);

    this.ctx.fillStyle = this.style.background;
    this.ctx.fillRect(0, 0, width, height);

    this.ctx.save();
    this.applyTransforms();

    this.renderTiles();

    this.ctx.restore();

    this.renderOverlay();
  }

  private applyTransforms(): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    const scale = Math.pow(2, this.viewport.zoom);

    this.ctx.translate(width / 2, height / 2);
    this.ctx.rotate(-this.viewport.rotation);
    this.ctx.scale(scale, scale);
    this.ctx.translate(-this.viewport.center.x, -this.viewport.center.y);
  }

  private renderTiles(): void {
    const tileSize = this.tileScheme.tileSize;
    const currentFloor = this.viewport.floor;

    for (const vectorTile of this.loadedTiles.values()) {
      if (vectorTile.tile.floor !== currentFloor) continue;

      const worldTileSize = tileSize / Math.pow(2, vectorTile.tile.zoom);
      const tileWorldX = vectorTile.tile.x * worldTileSize;
      const tileWorldY = vectorTile.tile.y * worldTileSize;

      this.ctx.save();
      this.ctx.translate(tileWorldX, tileWorldY);
      this.ctx.scale(worldTileSize / tileSize, worldTileSize / tileSize);

      this.renderVectorTile(vectorTile, tileSize);

      this.ctx.restore();
    }
  }

  private renderVectorTile(vectorTile: VectorTile, tileSize: number): void {
    this.interactableFeatures.clear();
    let featureIndex = 0;

    for (const layer of vectorTile.layers) {
      const layerStyle = this.getLayerStyle(layer.name);
      if (!layerStyle.visible) continue;

      for (const feature of layer.features) {
        const featureId = `${layer.name}_${featureIndex++}`;
        this.renderFeature(feature, layerStyle, tileSize, featureId);
      }
    }
  }

  private getLayerStyle(layerName: string) {
    const styles: Record<string, { visible: boolean; fill?: string; stroke?: string; lineWidth?: number; pointRadius?: number }> = {
      background: { visible: true, fill: this.style.floor },
      walls: { visible: true, fill: this.style.wall },
      doors: { visible: true, fill: this.style.door },
      paths: { visible: true, stroke: this.style.path, lineWidth: 4 },
      pois: { visible: true, fill: this.style.poi, pointRadius: 6 },
    };

    return styles[layerName] ?? { visible: true };
  }

  private renderFeature(
    feature: VectorFeature,
    style: { visible: boolean; fill?: string; stroke?: string; lineWidth?: number; pointRadius?: number },
    _tileSize: number,
    featureId: string
  ): void {
    const { geometry } = feature;

    this.ctx.beginPath();

    switch (geometry.type) {
      case 'Point':
        const radius = style.pointRadius ?? 5;
        this.ctx.arc(geometry.coordinates.x, geometry.coordinates.y, radius, 0, Math.PI * 2);

        if (style.fill) {
          this.ctx.fillStyle = style.fill;
          this.ctx.fill();
        }

        const screenPoint = this.worldToScreen({
          x: geometry.coordinates.x,
          y: geometry.coordinates.y,
        });
        this.interactableFeatures.set(featureId, {
          ...feature,
          screenBounds: {
            x: screenPoint.x - radius,
            y: screenPoint.y - radius,
            width: radius * 2,
            height: radius * 2,
          },
        });
        break;

      case 'LineString':
        if (geometry.coordinates.length === 0) break;

        this.ctx.moveTo(geometry.coordinates[0].x, geometry.coordinates[0].y);
        for (let i = 1; i < geometry.coordinates.length; i++) {
          this.ctx.lineTo(geometry.coordinates[i].x, geometry.coordinates[i].y);
        }

        if (style.stroke) {
          this.ctx.strokeStyle = style.stroke;
          this.ctx.lineWidth = style.lineWidth ?? 2;
          this.ctx.lineCap = 'round';
          this.ctx.lineJoin = 'round';
          this.ctx.stroke();
        }
        break;

      case 'Polygon':
        for (const ring of geometry.coordinates) {
          if (ring.length === 0) continue;

          this.ctx.moveTo(ring[0].x, ring[0].y);
          for (let i = 1; i < ring.length; i++) {
            this.ctx.lineTo(ring[i].x, ring[i].y);
          }
          this.ctx.closePath();
        }

        if (style.fill) {
          this.ctx.fillStyle = style.fill;
          this.ctx.fill();
        }

        if (style.stroke) {
          this.ctx.strokeStyle = style.stroke;
          this.ctx.lineWidth = style.lineWidth ?? 1;
          this.ctx.stroke();
        }
        break;
    }
  }

  private renderOverlay(): void {
    if (this.hoveredFeatureId) {
      const feature = this.interactableFeatures.get(this.hoveredFeatureId);
      if (feature && 'screenBounds' in feature) {
        this.ctx.save();
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.strokeStyle = this.style.poi;
        this.ctx.lineWidth = 2;
        this.ctx.setLineDash([5, 5]);
        this.ctx.strokeRect(
          feature.screenBounds.x - 2,
          feature.screenBounds.y - 2,
          feature.screenBounds.width + 4,
          feature.screenBounds.height + 4
        );
        this.ctx.restore();
      }
    }
  }

  handlePointerEvent(event: 'click' | 'hover', screenPoint: Point): void {
    const { x, y } = screenPoint;

    for (const [id, feature] of this.interactableFeatures.entries()) {
      const bounds = feature.screenBounds;
      if (x >= bounds.x && x <= bounds.x + bounds.width &&
          y >= bounds.y && y <= bounds.y + bounds.height) {

        if (event === 'click') {
          for (const listener of this.clickListeners) {
            listener(feature, screenPoint);
          }
        } else if (event === 'hover') {
          if (this.hoveredFeatureId !== id) {
            this.hoveredFeatureId = id;
            this.isDirty = true;
            for (const listener of this.hoverListeners) {
              listener(feature, screenPoint);
            }
          }
        }
        return;
      }
    }

    if (event === 'hover' && this.hoveredFeatureId) {
      this.hoveredFeatureId = null;
      this.isDirty = true;
      for (const listener of this.hoverListeners) {
        listener(null, screenPoint);
      }
    }
  }

  onClick(listener: (feature: VectorFeature, screenPoint: Point) => void): () => void {
    this.clickListeners.push(listener);
    return () => {
      const index = this.clickListeners.indexOf(listener);
      if (index > -1) this.clickListeners.splice(index, 1);
    };
  }

  onHover(listener: (feature: VectorFeature | null, screenPoint: Point) => void): () => void {
    this.hoverListeners.push(listener);
    return () => {
      const index = this.hoverListeners.indexOf(listener);
      if (index > -1) this.hoverListeners.splice(index, 1);
    };
  }

  clearCache(): void {
    this.loadedTiles.clear();
    this.pendingRequests.clear();
    this.isDirty = true;
  }

  dispose(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    window.removeEventListener('resize', this.handleResize.bind(this));

    this.loadedTiles.clear();
    this.pendingRequests.clear();
    this.loadingTiles.clear();
    this.interactableFeatures.clear();
    this.clickListeners = [];
    this.hoverListeners = [];
  }
}
