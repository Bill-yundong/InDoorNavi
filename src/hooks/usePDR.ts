import { useState, useEffect, useCallback, useRef } from 'react';
import { PDRManager } from '../pdr/pdrManager';
import type { PDRState, Point } from '../types';

export interface UsePDROptions {
  initialPosition?: Point;
  stepLength?: number;
  compassBias?: number;
  updateInterval?: number;
}

export function usePDR(options: UsePDROptions = {}) {
  const [state, setState] = useState<PDRState>({
    position: options.initialPosition ?? { x: 0, y: 0 },
    heading: 0,
    velocity: { x: 0, y: 0 },
    stepCount: 0,
    lastStepTime: 0,
    confidence: 1.0,
  });

  const [isReady, setIsReady] = useState(false);
  const [isTracking, setIsTracking] = useState(false);
  const [lastStepCount, setLastStepCount] = useState(0);
  const [healingMessages, setHealingMessages] = useState<string[]>([]);

  const pdrManagerRef = useRef<PDRManager | null>(null);

  const init = useCallback(async () => {
    if (pdrManagerRef.current) return;

    const manager = new PDRManager({
      onStateUpdate: (newState) => {
        setState(newState);
      },
      onStepDetected: (stepCount) => {
        setLastStepCount(stepCount);
      },
      onHealingTriggered: (reason) => {
        setHealingMessages((prev) => [...prev.slice(-4), reason]);
      },
    });

    pdrManagerRef.current = manager;

    await manager.init(
      options.initialPosition ?? { x: 0, y: 0 },
      {
        stepLength: options.stepLength,
        compassBias: options.compassBias,
        updateInterval: options.updateInterval,
      }
    );

    setIsReady(true);
  }, [options]);

  const startTracking = useCallback(() => {
    if (!pdrManagerRef.current) return;
    setIsTracking(true);
  }, []);

  const stopTracking = useCallback(() => {
    setIsTracking(false);
  }, []);

  const reset = useCallback((position: Point) => {
    if (!pdrManagerRef.current) return;
    pdrManagerRef.current.reset(position);
    setState({
      position,
      heading: 0,
      velocity: { x: 0, y: 0 },
      stepCount: 0,
      lastStepTime: 0,
      confidence: 1.0,
    });
    setLastStepCount(0);
    setHealingMessages([]);
  }, []);

  const applyCorrection = useCallback((position: Point, confidence: number = 0.8) => {
    if (!pdrManagerRef.current) return;
    pdrManagerRef.current.applyCorrection(position, confidence);
  }, []);

  const simulateStep = useCallback((direction?: number, stepLength?: number) => {
    if (!pdrManagerRef.current) return;
    const dir = direction ?? state.heading;
    pdrManagerRef.current.simulateStep(dir, stepLength);
  }, [state.heading]);

  const getPosition = useCallback((): Point => {
    if (!pdrManagerRef.current) return state.position;
    return pdrManagerRef.current.getPosition();
  }, [state.position]);

  const getHeading = useCallback((): number => {
    if (!pdrManagerRef.current) return state.heading;
    return pdrManagerRef.current.getHeading();
  }, [state.heading]);

  const getConfidence = useCallback((): number => {
    if (!pdrManagerRef.current) return state.confidence;
    return pdrManagerRef.current.getConfidence();
  }, [state.confidence]);

  const setHeading = useCallback((heading: number) => {
    if (!pdrManagerRef.current) return;
    pdrManagerRef.current.setHeading(heading);
  }, []);

  const setStepLength = useCallback((length: number) => {
    if (!pdrManagerRef.current) return;
    pdrManagerRef.current.setStepLength(length);
  }, []);

  const getStepLength = useCallback((): number => {
    if (!pdrManagerRef.current) return 0.75;
    return pdrManagerRef.current.getStepLength();
  }, []);

  const simulateSteps = useCallback(
    (count: number, direction?: number, stepLength?: number) => {
      if (!pdrManagerRef.current) return;
      const dir = direction ?? state.heading;
      pdrManagerRef.current.simulateSteps(count, dir, stepLength);
    },
    [state.heading]
  );

  useEffect(() => {
    init();
    return () => {
      if (pdrManagerRef.current) {
        pdrManagerRef.current.dispose();
        pdrManagerRef.current = null;
      }
    };
  }, [init]);

  return {
    state,
    position: state.position,
    heading: state.heading,
    velocity: state.velocity,
    stepCount: state.stepCount,
    confidence: state.confidence,
    isReady,
    isTracking,
    lastStepCount,
    healingMessages,
    startTracking,
    stopTracking,
    reset,
    applyCorrection,
    simulateStep,
    simulateSteps,
    setHeading,
    setStepLength,
    getPosition,
    getHeading,
    getConfidence,
    getStepLength,
    manager: pdrManagerRef.current,
  };
}
