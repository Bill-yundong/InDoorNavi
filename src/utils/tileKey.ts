import type { Tile } from '../types';

export const generateTileKey = (tile: Tile): string => {
  return `${tile.floor}/${tile.zoom}/${tile.x}/${tile.y}`;
};

export const parseTileKey = (key: string): Tile | null => {
  const parts = key.split('/');
  if (parts.length !== 4) return null;

  const floor = parseInt(parts[0], 10);
  const zoom = parseInt(parts[1], 10);
  const x = parseInt(parts[2], 10);
  const y = parseInt(parts[3], 10);

  if (isNaN(floor) || isNaN(zoom) || isNaN(x) || isNaN(y)) return null;

  return { floor, zoom, x, y };
};

export const getParentTile = (tile: Tile): Tile => ({
  ...tile,
  zoom: tile.zoom - 1,
  x: Math.floor(tile.x / 2),
  y: Math.floor(tile.y / 2),
});

export const getChildTiles = (tile: Tile): Tile[] => {
  const baseX = tile.x * 2;
  const baseY = tile.y * 2;
  return [
    { ...tile, zoom: tile.zoom + 1, x: baseX, y: baseY },
    { ...tile, zoom: tile.zoom + 1, x: baseX + 1, y: baseY },
    { ...tile, zoom: tile.zoom + 1, x: baseX, y: baseY + 1 },
    { ...tile, zoom: tile.zoom + 1, x: baseX + 1, y: baseY + 1 },
  ];
};

export const getNeighborTile = (tile: Tile, dx: number, dy: number): Tile => ({
  ...tile,
  x: tile.x + dx,
  y: tile.y + dy,
});

export const tilesEqual = (t1: Tile, t2: Tile): boolean => {
  return t1.x === t2.x && t1.y === t2.y && t1.zoom === t2.zoom && t1.floor === t2.floor;
};

export const tileSetContains = (tiles: Tile[], tile: Tile): boolean => {
  return tiles.some((t) => tilesEqual(t, tile));
};

export const deduplicateTiles = (tiles: Tile[]): Tile[] => {
  const seen = new Set<string>();
  return tiles.filter((tile) => {
    const key = generateTileKey(tile);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export const getTilesInView = (
  viewBounds: { minX: number; maxX: number; minY: number; maxY: number },
  zoom: number,
  floor: number,
  tileSize: number = 256
): Tile[] => {
  const scale = Math.pow(2, zoom);
  const worldTileSize = tileSize / scale;

  const minTileX = Math.floor(viewBounds.minX / worldTileSize);
  const maxTileX = Math.ceil(viewBounds.maxX / worldTileSize);
  const minTileY = Math.floor(viewBounds.minY / worldTileSize);
  const maxTileY = Math.ceil(viewBounds.maxY / worldTileSize);

  const tiles: Tile[] = [];
  for (let x = minTileX; x <= maxTileX; x++) {
    for (let y = minTileY; y <= maxTileY; y++) {
      tiles.push({ x, y, zoom, floor });
    }
  }
  return tiles;
};
