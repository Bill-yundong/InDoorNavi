export interface Point {
  x: number;
  y: number;
}

export interface Location {
  latitude: number;
  longitude: number;
  accuracy?: number;
  floor: number;
  timestamp: number;
}

export interface Building {
  id: string;
  name: string;
  floors: Floor[];
  bounds: BoundingBox;
}

export interface Floor {
  id: string;
  name: string;
  level: number;
  bounds: BoundingBox;
  tileScheme: TileScheme;
}

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface TileScheme {
  tileSize: number;
  minZoom: number;
  maxZoom: number;
  origin: Point;
}

export interface Tile {
  x: number;
  y: number;
  zoom: number;
  floor: number;
}

export interface VectorTile {
  tile: Tile;
  layers: VectorLayer[];
}

export interface VectorLayer {
  name: string;
  features: VectorFeature[];
}

export interface VectorFeature {
  geometry: Geometry;
  properties: Record<string, unknown>;
}

export type Geometry = PointGeometry | LineStringGeometry | PolygonGeometry;

export interface PointGeometry {
  type: 'Point';
  coordinates: Point;
}

export interface LineStringGeometry {
  type: 'LineString';
  coordinates: Point[];
}

export interface PolygonGeometry {
  type: 'Polygon';
  coordinates: Point[][];
}

export interface PDROptions {
  stepLength: number;
  compassBias: number;
  updateInterval: number;
}

export interface SensorData {
  accelerometer: {
    x: number;
    y: number;
    z: number;
  };
  gyroscope?: {
    x: number;
    y: number;
    z: number;
  };
  compass?: {
    heading: number;
    accuracy: number;
  };
  timestamp: number;
}

export interface PDRState {
  position: Point;
  heading: number;
  velocity: Point;
  stepCount: number;
  lastStepTime: number;
  confidence: number;
}

export type PDRMessage =
  | { type: 'INIT'; position: Point; options: Partial<PDROptions> }
  | { type: 'SENSOR_DATA'; data: SensorData }
  | { type: 'CORRECTION'; position: Point; confidence: number }
  | { type: 'RESET'; position: Point };

export type PDRResponse =
  | { type: 'STATE_UPDATE'; state: PDRState }
  | { type: 'STEP_DETECTED'; stepCount: number; position: Point }
  | { type: 'HEALING_TRIGGERED'; reason: string };

export interface TileStorageOptions {
  dbName: string;
  dbVersion: number;
  maxCacheSize: number;
}

export interface StoredTile {
  key: string;
  tile: VectorTile;
  timestamp: number;
  size: number;
  floor: number;
}
