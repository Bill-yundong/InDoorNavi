import type {
  PDROptions,
  PDRState,
  SensorData,
  Point,
  PDRMessage,
  PDRResponse,
} from '../types';

const DEFAULT_OPTIONS: PDROptions = {
  stepLength: 0.75,
  compassBias: 0,
  updateInterval: 50,
};

export interface PDRManagerOptions {
  onStateUpdate?: (state: PDRState) => void;
  onStepDetected?: (stepCount: number, position: Point) => void;
  onHealingTriggered?: (reason: string) => void;
}

export class PDRManager {
  private worker: Worker | null = null;
  private options: PDROptions;
  private currentState: PDRState;
  private listeners: PDRManagerOptions;
  private isInitialized: boolean = false;
  private sensorListeners: (() => void)[] = [];

  constructor(listeners: PDRManagerOptions = {}) {
    this.options = { ...DEFAULT_OPTIONS };
    this.currentState = {
      position: { x: 0, y: 0 },
      heading: 0,
      velocity: { x: 0, y: 0 },
      stepCount: 0,
      lastStepTime: 0,
      confidence: 1.0,
    };
    this.listeners = listeners;
  }

  async init(initialPosition: Point, options: Partial<PDROptions> = {}): Promise<void> {
    this.options = { ...this.options, ...options };

    const PDRWorker = await import('../workers/pdr.worker?worker');
    this.worker = new PDRWorker.default();
    this.worker.onmessage = this.handleWorkerMessage.bind(this);

    const initMessage: PDRMessage = {
      type: 'INIT',
      position: initialPosition,
      options: this.options,
    };
    this.worker.postMessage(initMessage);

    this.isInitialized = true;
    this.setupSensorListeners();
  }

  private setupSensorListeners(): void {
    if ('Accelerometer' in window) {
      try {
        const accelerometer = new (window as unknown as { Accelerometer: new () => EventTarget }).Accelerometer();
        accelerometer.addEventListener('reading', () => {
          const accelEvent = accelerometer as unknown as { x: number; y: number; z: number };
          this.sendSensorData({
            accelerometer: {
              x: accelEvent.x,
              y: accelEvent.y,
              z: accelEvent.z,
            },
            timestamp: Date.now(),
          });
        });
        (accelerometer as unknown as { start: () => void }).start();

        this.sensorListeners.push(() => {
          (accelerometer as unknown as { stop: () => void }).stop();
        });
      } catch {
        this.setupFallbackSensorListeners();
      }
    } else {
      this.setupFallbackSensorListeners();
    }
  }

  private setupFallbackSensorListeners(): void {
    if ('DeviceMotionEvent' in window) {
      const handler = (event: DeviceMotionEvent) => {
        const accel = event.accelerationIncludingGravity;
        if (accel) {
          const gyro = event.rotationRate;

          this.sendSensorData({
            accelerometer: {
              x: accel.x ?? 0,
              y: accel.y ?? 0,
              z: accel.z ?? 0,
            },
            gyroscope: gyro
              ? {
                  x: (gyro.alpha ?? 0) * (Math.PI / 180),
                  y: (gyro.beta ?? 0) * (Math.PI / 180),
                  z: (gyro.gamma ?? 0) * (Math.PI / 180),
                }
              : undefined,
            timestamp: Date.now(),
          });
        }
      };

      window.addEventListener('devicemotion', handler);
      this.sensorListeners.push(() => {
        window.removeEventListener('devicemotion', handler);
      });
    }

    if ('DeviceOrientationEvent' in window) {
      const handler = (event: DeviceOrientationEvent) => {
        const alpha = event.alpha;
        if (alpha !== null) {
          this.sendSensorData({
            accelerometer: { x: 0, y: 0, z: 9.81 },
            compass: {
              heading: alpha,
              accuracy: (event as DeviceOrientationEvent & { webkitCompassAccuracy?: number }).webkitCompassAccuracy ?? 50,
            },
            timestamp: Date.now(),
          });
        }
      };

      window.addEventListener('deviceorientation', handler);
      this.sensorListeners.push(() => {
        window.removeEventListener('deviceorientation', handler);
      });
    }
  }

  sendSensorData(data: SensorData): void {
    if (!this.worker || !this.isInitialized) return;

    const message: PDRMessage = {
      type: 'SENSOR_DATA',
      data,
    };
    this.worker.postMessage(message);
  }

  applyCorrection(position: Point, confidence: number = 0.8): void {
    if (!this.worker || !this.isInitialized) return;

    const message: PDRMessage = {
      type: 'CORRECTION',
      position,
      confidence,
    };
    this.worker.postMessage(message);
  }

  reset(position: Point): void {
    if (!this.worker || !this.isInitialized) return;

    const message: PDRMessage = {
      type: 'RESET',
      position,
    };
    this.worker.postMessage(message);
  }

  getState(): PDRState {
    return { ...this.currentState };
  }

  getPosition(): Point {
    return { ...this.currentState.position };
  }

  getHeading(): number {
    return this.currentState.heading;
  }

  getConfidence(): number {
    return this.currentState.confidence;
  }

  setHeading(heading: number): void {
    this.currentState = {
      ...this.currentState,
      heading,
    };
    if (this.listeners.onStateUpdate) {
      this.listeners.onStateUpdate(this.currentState);
    }
  }

  setStepLength(length: number): void {
    this.options.stepLength = length;
  }

  getStepLength(): number {
    return this.options.stepLength;
  }

  simulateSteps(count: number, direction?: number, stepLength?: number): void {
    const dir = direction ?? this.currentState.heading;
    const length = stepLength ?? this.options.stepLength;

    let totalDisplacementX = 0;
    let totalDisplacementY = 0;
    const finalStepCount = this.currentState.stepCount + count;

    for (let i = 0; i < count; i++) {
      totalDisplacementX += Math.cos(dir) * length;
      totalDisplacementY += Math.sin(dir) * length;

      if (this.listeners.onStepDetected) {
        const intermediatePosition = {
          x: this.currentState.position.x + Math.cos(dir) * length * (i + 1),
          y: this.currentState.position.y + Math.sin(dir) * length * (i + 1),
        };
        this.listeners.onStepDetected(this.currentState.stepCount + i + 1, intermediatePosition);
      }
    }

    const newPosition = {
      x: this.currentState.position.x + totalDisplacementX,
      y: this.currentState.position.y + totalDisplacementY,
    };

    this.currentState = {
      ...this.currentState,
      position: newPosition,
      stepCount: finalStepCount,
      lastStepTime: Date.now(),
    };

    if (this.listeners.onStateUpdate) {
      this.listeners.onStateUpdate(this.currentState);
    }
  }

  isReady(): boolean {
    return this.isInitialized && this.worker !== null;
  }

  private handleWorkerMessage(e: MessageEvent<PDRResponse>): void {
    const response = e.data;

    switch (response.type) {
      case 'STATE_UPDATE':
        this.currentState = { ...response.state };
        if (this.listeners.onStateUpdate) {
          this.listeners.onStateUpdate(this.currentState);
        }
        break;

      case 'STEP_DETECTED':
        if (this.listeners.onStepDetected) {
          this.listeners.onStepDetected(response.stepCount, response.position);
        }
        break;

      case 'HEALING_TRIGGERED':
        if (this.listeners.onHealingTriggered) {
          this.listeners.onHealingTriggered(response.reason);
        }
        break;
    }
  }

  simulateStep(direction: number = 0, stepLength?: number): void {
    const length = stepLength ?? this.options.stepLength;
    const displacement = {
      x: Math.cos(direction) * length,
      y: Math.sin(direction) * length,
    };

    const newPosition = {
      x: this.currentState.position.x + displacement.x,
      y: this.currentState.position.y + displacement.y,
    };

    this.currentState = {
      ...this.currentState,
      position: newPosition,
      stepCount: this.currentState.stepCount + 1,
      lastStepTime: Date.now(),
    };

    if (this.listeners.onStepDetected) {
      this.listeners.onStepDetected(this.currentState.stepCount, this.currentState.position);
    }

    if (this.listeners.onStateUpdate) {
      this.listeners.onStateUpdate(this.currentState);
    }
  }

  dispose(): void {
    for (const cleanup of this.sensorListeners) {
      cleanup();
    }
    this.sensorListeners = [];

    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }

    this.isInitialized = false;
  }
}

export const createPDRManager = (listeners?: PDRManagerOptions): PDRManager => {
  return new PDRManager(listeners);
};
