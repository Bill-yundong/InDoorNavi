import type { Point, BoundingBox, Tile, TileScheme } from '../types';

export const distance = (p1: Point, p2: Point): number => {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  return Math.sqrt(dx * dx + dy * dy);
};

export const addPoints = (p1: Point, p2: Point): Point => ({
  x: p1.x + p2.x,
  y: p1.y + p2.y,
});

export const subtractPoints = (p1: Point, p2: Point): Point => ({
  x: p1.x - p2.x,
  y: p1.y - p2.y,
});

export const multiplyPoint = (p: Point, scalar: number): Point => ({
  x: p.x * scalar,
  y: p.y * scalar,
});

export const normalize = (p: Point): Point => {
  const len = Math.sqrt(p.x * p.x + p.y * p.y);
  if (len === 0) return { x: 0, y: 0 };
  return { x: p.x / len, y: p.y / len };
};

export const dotProduct = (p1: Point, p2: Point): number => {
  return p1.x * p2.x + p1.y * p2.y;
};

export const angleToPoint = (angle: number): Point => ({
  x: Math.cos(angle),
  y: Math.sin(angle),
});

export const pointToAngle = (p: Point): number => {
  return Math.atan2(p.y, p.x);
};

export const bearingToAngle = (bearing: number): number => {
  return (90 - bearing) * (Math.PI / 180);
};

export const angleToBearing = (angle: number): number => {
  let bearing = 90 - (angle * 180) / Math.PI;
  if (bearing < 0) bearing += 360;
  if (bearing >= 360) bearing -= 360;
  return bearing;
};

export const pointInBoundingBox = (point: Point, bbox: BoundingBox): boolean => {
  return (
    point.x >= bbox.minX &&
    point.x <= bbox.maxX &&
    point.y >= bbox.minY &&
    point.y <= bbox.maxY
  );
};

export const intersectBoundingBoxes = (bbox1: BoundingBox, bbox2: BoundingBox): BoundingBox | null => {
  const minX = Math.max(bbox1.minX, bbox2.minX);
  const maxX = Math.min(bbox1.maxX, bbox2.maxX);
  const minY = Math.max(bbox1.minY, bbox2.minY);
  const maxY = Math.min(bbox1.maxY, bbox2.maxY);

  if (minX > maxX || minY > maxY) return null;

  return { minX, maxX, minY, maxY };
};

export const expandBoundingBox = (bbox: BoundingBox, margin: number): BoundingBox => ({
  minX: bbox.minX - margin,
  maxX: bbox.maxX + margin,
  minY: bbox.minY - margin,
  maxY: bbox.maxY + margin,
});

export const worldToTile = (
  worldCoord: Point,
  zoom: number,
  tileScheme: TileScheme
): Tile => {
  const scale = Math.pow(2, zoom);
  const tileSize = tileScheme.tileSize;

  const relativeX = (worldCoord.x - tileScheme.origin.x) / tileSize;
  const relativeY = (worldCoord.y - tileScheme.origin.y) / tileSize;

  const tileX = Math.floor(relativeX * scale);
  const tileY = Math.floor(relativeY * scale);

  return {
    x: tileX,
    y: tileY,
    zoom,
    floor: 0,
  };
};

export const tileToWorld = (
  tile: Tile,
  tileScheme: TileScheme
): Point => {
  const scale = Math.pow(2, tile.zoom);
  const tileSize = tileScheme.tileSize;

  return {
    x: tileScheme.origin.x + (tile.x / scale) * tileSize,
    y: tileScheme.origin.y + (tile.y / scale) * tileSize,
  };
};

export const tileToBoundingBox = (
  tile: Tile,
  tileScheme: TileScheme
): BoundingBox => {
  const scale = Math.pow(2, tile.zoom);
  const tileSize = tileScheme.tileSize;
  const worldTileSize = tileSize / scale;

  const min = tileToWorld(tile, tileScheme);

  return {
    minX: min.x,
    maxX: min.x + worldTileSize,
    minY: min.y,
    maxY: min.y + worldTileSize,
  };
};

export const worldToScreen = (
  worldCoord: Point,
  center: Point,
  zoom: number,
  screenSize: { width: number; height: number }
): Point => {
  const scale = Math.pow(2, zoom);
  const offsetX = (worldCoord.x - center.x) * scale + screenSize.width / 2;
  const offsetY = (worldCoord.y - center.y) * scale + screenSize.height / 2;
  return { x: offsetX, y: offsetY };
};

export const screenToWorld = (
  screenCoord: Point,
  center: Point,
  zoom: number,
  screenSize: { width: number; height: number }
): Point => {
  const scale = Math.pow(2, zoom);
  const worldX = (screenCoord.x - screenSize.width / 2) / scale + center.x;
  const worldY = (screenCoord.y - screenSize.height / 2) / scale + center.y;
  return { x: worldX, y: worldY };
};

export const clamp = (value: number, min: number, max: number): number => {
  return Math.max(min, Math.min(max, value));
};

export const lerp = (a: number, b: number, t: number): number => {
  return a + (b - a) * t;
};

export const lerpPoint = (p1: Point, p2: Point, t: number): Point => ({
  x: lerp(p1.x, p2.x, t),
  y: lerp(p1.y, p2.y, t),
});

export const shortestAngleDiff = (angle1: number, angle2: number): number => {
  let diff = angle2 - angle1;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  return diff;
};

export const slerpAngle = (angle1: number, angle2: number, t: number): number => {
  return angle1 + shortestAngleDiff(angle1, angle2) * t;
};
