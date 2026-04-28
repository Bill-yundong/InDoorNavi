import type { VectorTile, Tile, VectorFeature, Point } from '../types';

const TILE_SIZE = 256;

const FLOOR_CONFIGS = [
  { level: -1, name: 'B1 - 停车场', color: '#2d3436' },
  { level: 0, name: 'L1 - 美食广场', color: '#636e72' },
  { level: 1, name: 'L2 - 时尚服装', color: '#b2bec3' },
  { level: 2, name: 'L3 - 休闲娱乐', color: '#dfe6e9' },
];

const STORE_NAMES = [
  '星巴克咖啡', '优衣库', 'H&M', 'ZARA', '无印良品',
  '海底捞火锅', '喜茶', 'Apple Store', '小米之家',
  '屈臣氏', '丝芙兰', '耐克', '阿迪达斯', '必胜客',
  '肯德基', '麦当劳', '优衣库', '热风', '名创优品'
];

function createRectFeature(
  x: number,
  y: number,
  width: number,
  height: number,
  properties: Record<string, unknown>
): VectorFeature {
  return {
    geometry: {
      type: 'Polygon',
      coordinates: [[
        { x, y },
        { x: x + width, y },
        { x: x + width, y: y + height },
        { x, y: y + height },
        { x, y },
      ]],
    },
    properties,
  };
}

function createLineFeature(
  points: Point[],
  properties: Record<string, unknown>
): VectorFeature {
  return {
    geometry: {
      type: 'LineString',
      coordinates: points,
    },
    properties,
  };
}

function createPointFeature(
  x: number,
  y: number,
  properties: Record<string, unknown>
): VectorFeature {
  return {
    geometry: {
      type: 'Point',
      coordinates: { x, y },
    },
    properties,
  };
}

function generateFloorLayout(
  tile: Tile,
  floorLevel: number
): { walls: VectorFeature[]; doors: VectorFeature[]; paths: VectorFeature[]; pois: VectorFeature[] } {
  const walls: VectorFeature[] = [];
  const doors: VectorFeature[] = [];
  const paths: VectorFeature[] = [];
  const pois: VectorFeature[] = [];

  const seed = tile.x * 1000 + tile.y + floorLevel * 100;
  const pseudoRandom = (n: number) => {
    const x = Math.sin(seed + n) * 10000;
    return x - Math.floor(x);
  };

  walls.push(
    createRectFeature(0, 0, TILE_SIZE, 8, { type: 'wall' }),
    createRectFeature(0, TILE_SIZE - 8, TILE_SIZE, 8, { type: 'wall' }),
    createRectFeature(0, 0, 8, TILE_SIZE, { type: 'wall' }),
    createRectFeature(TILE_SIZE - 8, 0, 8, TILE_SIZE, { type: 'wall' })
  );

  const numShops = Math.floor(pseudoRandom(1) * 5) + 2;
  const shopWidth = (TILE_SIZE - 40) / numShops;

  for (let i = 0; i < numShops; i++) {
    const shopX = 20 + i * shopWidth;
    const shopY = 30;
    const shopH = 60 + pseudoRandom(i + 10) * 40;

    walls.push(
      createRectFeature(shopX, shopY, shopWidth - 5, 5, { type: 'wall' }),
      createRectFeature(shopX, shopY, 5, shopH, { type: 'wall' }),
      createRectFeature(shopX + shopWidth - 10, shopY, 5, shopH, { type: 'wall' })
    );

    if (pseudoRandom(i + 20) > 0.3) {
      const doorX = shopX + 10 + pseudoRandom(i + 30) * (shopWidth - 30);
      doors.push(createRectFeature(doorX, shopY + shopH - 5, 15, 5, { type: 'door' }));
    }

    if (pseudoRandom(i + 40) > 0.5) {
      const storeIndex = Math.floor(pseudoRandom(i + 50) * STORE_NAMES.length);
      pois.push(
        createPointFeature(shopX + shopWidth / 2, shopY + shopH / 2, {
          type: 'store',
          name: STORE_NAMES[storeIndex % STORE_NAMES.length],
          floor: floorLevel,
        })
      );
    }
  }

  paths.push(
    createLineFeature([
      { x: 10, y: TILE_SIZE - 30 },
      { x: TILE_SIZE - 10, y: TILE_SIZE - 30 },
    ], { type: 'corridor' }),
    createLineFeature([
      { x: TILE_SIZE / 2, y: 30 },
      { x: TILE_SIZE / 2, y: TILE_SIZE - 30 },
    ], { type: 'corridor' })
  );

  if (pseudoRandom(100) > 0.5) {
    pois.push(
      createPointFeature(50, TILE_SIZE - 50, {
        type: 'restroom',
        name: '卫生间',
        gender: 'both',
      })
    );
  }

  if (pseudoRandom(110) > 0.6) {
    pois.push(
      createPointFeature(TILE_SIZE - 50, 50, {
        type: 'elevator',
        name: '电梯',
      })
    );
  }

  if (pseudoRandom(120) > 0.6) {
    pois.push(
      createPointFeature(TILE_SIZE - 80, TILE_SIZE - 50, {
        type: 'escalator',
        name: '扶梯',
      })
    );
  }

  return { walls, doors, paths, pois };
}

export function generateMockTile(tile: Tile): VectorTile {
  const { walls, doors, paths, pois } = generateFloorLayout(tile, tile.floor);

  return {
    tile: { ...tile },
    layers: [
      {
        name: 'background',
        features: [
          createRectFeature(0, 0, TILE_SIZE, TILE_SIZE, {
            type: 'floor',
            floor: tile.floor,
          }),
        ],
      },
      {
        name: 'walls',
        features: walls,
      },
      {
        name: 'doors',
        features: doors,
      },
      {
        name: 'paths',
        features: paths,
      },
      {
        name: 'pois',
        features: pois,
      },
    ],
  };
}

export function getBuildingData() {
  return {
    id: 'mall_001',
    name: '城市广场购物中心',
    floors: FLOOR_CONFIGS.map((config) => ({
      id: `floor_${config.level}`,
      name: config.name,
      level: config.level,
      bounds: {
        minX: 0,
        minY: 0,
        maxX: 2000,
        maxY: 2000,
      },
      tileScheme: {
        tileSize: 256,
        minZoom: 0,
        maxZoom: 18,
        origin: { x: 0, y: 0 },
      },
    })),
    bounds: {
      minX: 0,
      minY: 0,
      maxX: 2000,
      maxY: 2000,
    },
  };
}

export function getDefaultLocation() {
  return {
    latitude: 39.9042,
    longitude: 116.4074,
    accuracy: 5,
    floor: 0,
    timestamp: Date.now(),
  };
}

export { FLOOR_CONFIGS };
