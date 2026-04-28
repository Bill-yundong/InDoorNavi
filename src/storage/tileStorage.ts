import { openDB, type IDBPDatabase } from 'idb';
import type { VectorTile, Tile, TileStorageOptions, StoredTile } from '../types';
import { generateTileKey } from '../utils/tileKey';

const DEFAULT_OPTIONS: TileStorageOptions = {
  dbName: 'InDoorNavi_Tiles',
  dbVersion: 1,
  maxCacheSize: 500 * 1024 * 1024,
};

const TILES_STORE = 'tiles';
const METADATA_STORE = 'metadata';

export class TileStorage {
  private db: IDBPDatabase | null = null;
  private options: TileStorageOptions;
  private currentSize: number = 0;
  private initPromise: Promise<void> | null = null;

  constructor(options: Partial<TileStorageOptions> = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  async init(): Promise<void> {
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = this.initDatabase();
    return this.initPromise;
  }

  private async initDatabase(): Promise<void> {
    this.db = await openDB(this.options.dbName, this.options.dbVersion, {
      upgrade: (db) => {
        if (!db.objectStoreNames.contains(TILES_STORE)) {
          const tileStore = db.createObjectStore(TILES_STORE, { keyPath: 'key' });
          tileStore.createIndex('floor', 'floor', { unique: false });
          tileStore.createIndex('timestamp', 'timestamp', { unique: false });
          tileStore.createIndex('size', 'size', { unique: false });
        }

        if (!db.objectStoreNames.contains(METADATA_STORE)) {
          db.createObjectStore(METADATA_STORE);
        }
      },
    });

    await this.loadCurrentSize();
  }

  private async loadCurrentSize(): Promise<void> {
    if (!this.db) return;

    const tx = this.db.transaction(TILES_STORE, 'readonly');
    const store = tx.store;
    let totalSize = 0;

    let cursor = await store.openCursor();
    while (cursor) {
      totalSize += cursor.value.size || 0;
      cursor = await cursor.continue();
    }

    this.currentSize = totalSize;
  }

  async getTile(tile: Tile): Promise<VectorTile | null> {
    await this.init();
    if (!this.db) return null;

    const key = generateTileKey(tile);
    const storedTile = await this.db.get(TILES_STORE, key);

    if (!storedTile) return null;

    await this.updateTimestamp(key);
    return storedTile.tile;
  }

  async putTile(tile: Tile, vectorTile: VectorTile): Promise<void> {
    await this.init();
    if (!this.db) return;

    const key = generateTileKey(tile);
    const tileSize = this.estimateTileSize(vectorTile);

    if (this.currentSize + tileSize > this.options.maxCacheSize) {
      await this.evictTiles(tileSize);
    }

    const storedTile: StoredTile = {
      key,
      tile: vectorTile,
      timestamp: Date.now(),
      size: tileSize,
      floor: tile.floor,
    };

    await this.db.put(TILES_STORE, storedTile);
    this.currentSize += tileSize;
    await this.saveMetadata();
  }

  async hasTile(tile: Tile): Promise<boolean> {
    await this.init();
    if (!this.db) return false;

    const key = generateTileKey(tile);
    const count = await this.db.count(TILES_STORE, key);
    return count > 0;
  }

  async deleteTile(tile: Tile): Promise<boolean> {
    await this.init();
    if (!this.db) return false;

    const key = generateTileKey(tile);
    const tx = this.db.transaction(TILES_STORE, 'readwrite');
    const storedTile = await tx.store.get(key);

    if (!storedTile) {
      await tx.done;
      return false;
    }

    await tx.store.delete(key);
    this.currentSize -= storedTile.size || 0;
    await tx.done;
    await this.saveMetadata();
    return true;
  }

  async clearByFloor(floor: number): Promise<number> {
    await this.init();
    if (!this.db) return 0;

    const tx = this.db.transaction(TILES_STORE, 'readwrite');
    const index = tx.store.index('floor');
    let deletedCount = 0;
    let deletedSize = 0;

    let cursor = await index.openCursor(IDBKeyRange.only(floor));
    while (cursor) {
      deletedSize += cursor.value.size || 0;
      deletedCount++;
      await cursor.delete();
      cursor = await cursor.continue();
    }

    await tx.done;
    this.currentSize -= deletedSize;
    await this.saveMetadata();
    return deletedCount;
  }

  async clearAll(): Promise<void> {
    await this.init();
    if (!this.db) return;

    await this.db.clear(TILES_STORE);
    this.currentSize = 0;
    await this.saveMetadata();
  }

  async getStats(): Promise<{
    tileCount: number;
    totalSize: number;
    maxSize: number;
  }> {
    await this.init();
    if (!this.db) {
      return { tileCount: 0, totalSize: 0, maxSize: this.options.maxCacheSize };
    }

    const tileCount = await this.db.count(TILES_STORE);

    return {
      tileCount,
      totalSize: this.currentSize,
      maxSize: this.options.maxCacheSize,
    };
  }

  async preloadTiles(tiles: Tile[], loader: (tile: Tile) => Promise<VectorTile | null>): Promise<number> {
    let loadedCount = 0;

    for (const tile of tiles) {
      const exists = await this.hasTile(tile);
      if (!exists) {
        const vectorTile = await loader(tile);
        if (vectorTile) {
          await this.putTile(tile, vectorTile);
          loadedCount++;
        }
      }
    }

    return loadedCount;
  }

  private async updateTimestamp(key: string): Promise<void> {
    if (!this.db) return;

    const tx = this.db.transaction(TILES_STORE, 'readwrite');
    const storedTile = await tx.store.get(key);

    if (storedTile) {
      storedTile.timestamp = Date.now();
      await tx.store.put(storedTile);
    }

    await tx.done;
  }

  private async evictTiles(requiredSize: number): Promise<void> {
    if (!this.db) return;

    const tx = this.db.transaction(TILES_STORE, 'readwrite');
    const index = tx.store.index('timestamp');

    let evictedSize = 0;
    const targetSize = this.currentSize + requiredSize - this.options.maxCacheSize * 0.9;

    let cursor = await index.openCursor(null, 'next');
    while (cursor && evictedSize < targetSize) {
      evictedSize += cursor.value.size || 0;
      await cursor.delete();
      cursor = await cursor.continue();
    }

    await tx.done;
    this.currentSize -= evictedSize;
    await this.saveMetadata();
  }

  private estimateTileSize(tile: VectorTile): number {
    const jsonString = JSON.stringify(tile);
    return new Blob([jsonString]).size;
  }

  private async saveMetadata(): Promise<void> {
    if (!this.db) return;

    const tx = this.db.transaction(METADATA_STORE, 'readwrite');
    await tx.store.put(this.currentSize, 'currentSize');
    await tx.store.put(Date.now(), 'lastUpdated');
    await tx.done;
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
      this.initPromise = null;
    }
  }
}

export const tileStorage = new TileStorage();
