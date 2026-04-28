import { useState, useCallback, useEffect, useRef } from 'react';
import { MapRenderer, type Viewport } from '../renderer/mapRenderer';
import { generateMockTile } from '../data/mockData';
import { tileStorage } from '../storage/tileStorage';
import type { Tile, VectorTile } from '../types';

export interface UseMapOptions {
  initialCenter?: { x: number; y: number };
  initialZoom?: number;
  initialFloor?: number;
}

export function useMap(canvasRef: React.RefObject<HTMLCanvasElement | null>, options: UseMapOptions = {}) {
  const [viewport, setViewport] = useState<Viewport>({
    center: options.initialCenter ?? { x: 128, y: 128 },
    zoom: options.initialZoom ?? 2,
    rotation: 0,
    floor: options.initialFloor ?? 0,
  });

  const [isReady, setIsReady] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [loadedTiles, setLoadedTiles] = useState(0);

  const rendererRef = useRef<MapRenderer | null>(null);
  const lastMousePos = useRef<{ x: number; y: number } | null>(null);
  const isPanning = useRef(false);

  const tileLoader = useCallback(async (tile: Tile): Promise<VectorTile | null> => {
    const cachedTile = await tileStorage.getTile(tile);
    if (cachedTile) {
      return cachedTile;
    }

    const mockTile = generateMockTile(tile);
    await tileStorage.putTile(tile, mockTile);

    return mockTile;
  }, []);

  const init = useCallback(() => {
    if (!canvasRef.current || rendererRef.current) return;

    rendererRef.current = new MapRenderer(canvasRef.current, {
      onTileLoaded: () => {
        setLoadedTiles((prev) => prev + 1);
      },
    });

    rendererRef.current.setTileLoader(tileLoader);
    rendererRef.current.setViewport(viewport);

    setIsReady(true);
  }, [canvasRef, viewport, tileLoader]);

  const setCenter = useCallback((center: { x: number; y: number }) => {
    setViewport((prev) => ({ ...prev, center }));
    if (rendererRef.current) {
      rendererRef.current.setViewport({ center });
    }
  }, []);

  const setZoom = useCallback((zoom: number, anchor?: { x: number; y: number }) => {
    setViewport((prev) => {
      const newViewport = { ...prev, zoom };
      if (rendererRef.current) {
        rendererRef.current.zoomTo(zoom, anchor);
        return rendererRef.current.getViewport();
      }
      return newViewport;
    });
  }, []);

  const setFloor = useCallback((floor: number) => {
    setViewport((prev) => ({ ...prev, floor }));
    if (rendererRef.current) {
      rendererRef.current.setViewport({ floor });
    }
  }, []);

  const setRotation = useCallback((rotation: number) => {
    setViewport((prev) => ({ ...prev, rotation }));
    if (rendererRef.current) {
      rendererRef.current.rotateTo(rotation);
    }
  }, []);

  const pan = useCallback((deltaX: number, deltaY: number) => {
    if (rendererRef.current) {
      rendererRef.current.pan(deltaX, deltaY);
      setViewport(rendererRef.current.getViewport());
    }
  }, []);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (!rendererRef.current) return;
    isPanning.current = true;
    setIsDragging(true);
    lastMousePos.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isPanning.current || !lastMousePos.current || !rendererRef.current) return;

    const deltaX = e.clientX - lastMousePos.current.x;
    const deltaY = e.clientY - lastMousePos.current.y;

    if (Math.abs(deltaX) > 1 || Math.abs(deltaY) > 1) {
      rendererRef.current.pan(deltaX, deltaY);
      setViewport(rendererRef.current.getViewport());
      lastMousePos.current = { x: e.clientX, y: e.clientY };
    }
  }, []);

  const handleMouseUp = useCallback(() => {
    isPanning.current = false;
    setIsDragging(false);
    lastMousePos.current = null;
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (isPanning.current) {
      isPanning.current = false;
      setIsDragging(false);
      lastMousePos.current = null;
    }
  }, []);

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    if (!rendererRef.current) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const anchor = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };

    const delta = e.deltaY > 0 ? -0.5 : 0.5;
    rendererRef.current.zoomBy(delta, anchor);
    setViewport(rendererRef.current.getViewport());
  }, [canvasRef]);

  const handleClick = useCallback((e: React.MouseEvent) => {
    if (isPanning.current) return;
    if (!rendererRef.current || !canvasRef.current) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const screenPoint = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };

    rendererRef.current.handlePointerEvent('click', screenPoint);
  }, [canvasRef]);

  useEffect(() => {
    init();
    return () => {
      if (rendererRef.current) {
        rendererRef.current.dispose();
        rendererRef.current = null;
      }
    };
  }, [init]);

  return {
    viewport,
    isReady,
    isDragging,
    loadedTiles,
    renderer: rendererRef.current,
    setCenter,
    setZoom,
    setFloor,
    setRotation,
    pan,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleMouseLeave,
    handleWheel,
    handleClick,
  };
}
