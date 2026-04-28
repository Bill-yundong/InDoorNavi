/// <reference lib="webworker" />
import type {
  PDROptions,
  PDRState,
  SensorData,
  Point,
  PDRMessage,
  PDRResponse,
} from '../types';

const ctx: Worker = self as unknown as Worker;

const DEFAULT_OPTIONS: PDROptions = {
  stepLength: 0.75,
  compassBias: 0,
  updateInterval: 50,
};

const STEP_THRESHOLD = 10.0;
const STEP_MIN_INTERVAL = 200;
const GRAVITY = 9.81;
const LOW_PASS_ALPHA = 0.1;
const HEALING_CONFIDENCE_THRESHOLD = 0.3;
const MAX_HEALING_ATTEMPTS = 5;

class PDREngine {
  private options: PDROptions;
  private state: PDRState;
  private sensorBuffer: SensorData[] = [];
  private smoothedAccel: { x: number; y: number; z: number } = { x: 0, y: 0, z: GRAVITY };
  private stepPeakValue: number = 0;
  private stepInProgress: boolean = false;
  private healingAttempts: number = 0;
  private lastCorrection: Point | null = null;
  private correctionConfidence: number = 1.0;
  private initialized: boolean = false;

  constructor() {
    this.options = { ...DEFAULT_OPTIONS };
    this.state = {
      position: { x: 0, y: 0 },
      heading: 0,
      velocity: { x: 0, y: 0 },
      stepCount: 0,
      lastStepTime: 0,
      confidence: 1.0,
    };
  }

  init(position: Point, options: Partial<PDROptions>): void {
    this.options = { ...this.options, ...options };
    this.state.position = { ...position };
    this.state.heading = 0;
    this.state.velocity = { x: 0, y: 0 };
    this.state.stepCount = 0;
    this.state.lastStepTime = 0;
    this.state.confidence = 1.0;
    this.sensorBuffer = [];
    this.healingAttempts = 0;
    this.lastCorrection = null;
    this.correctionConfidence = 1.0;
    this.initialized = true;

    this.sendStateUpdate();
  }

  processSensorData(data: SensorData): void {
    if (!this.initialized) return;

    this.sensorBuffer.push(data);
    if (this.sensorBuffer.length > 100) {
      this.sensorBuffer.shift();
    }

    this.updateSmoothedAccel(data.accelerometer);
    const magnitude = this.calculateAccelMagnitude(this.smoothedAccel);

    this.detectStep(magnitude, data.timestamp);

    if (data.compass) {
      this.updateHeading(data.compass.heading, data.compass.accuracy);
    }

    if (data.gyroscope) {
      this.updateHeadingFromGyro(data.gyroscope, data.timestamp);
    }

    this.state.confidence = this.calculateConfidence();

    this.checkHealingNeeded();
  }

  applyCorrection(position: Point, confidence: number): void {
    if (!this.initialized) return;

    const distanceToCorrection = this.distance(this.state.position, position);

    if (distanceToCorrection > 0) {
      const weight = confidence * this.correctionConfidence;
      this.state.position.x = this.lerp(this.state.position.x, position.x, weight);
      this.state.position.y = this.lerp(this.state.position.y, position.y, weight);
    }

    this.lastCorrection = { ...position };
    this.state.confidence = Math.max(this.state.confidence, confidence);
    this.healingAttempts = 0;

    this.sendStateUpdate();
  }

  reset(position: Point): void {
    this.init(position, {});
  }

  private updateSmoothedAccel(accel: { x: number; y: number; z: number }): void {
    this.smoothedAccel.x =
      LOW_PASS_ALPHA * accel.x + (1 - LOW_PASS_ALPHA) * this.smoothedAccel.x;
    this.smoothedAccel.y =
      LOW_PASS_ALPHA * accel.y + (1 - LOW_PASS_ALPHA) * this.smoothedAccel.y;
    this.smoothedAccel.z =
      LOW_PASS_ALPHA * accel.z + (1 - LOW_PASS_ALPHA) * this.smoothedAccel.z;
  }

  private calculateAccelMagnitude(accel: { x: number; y: number; z: number }): number {
    return Math.sqrt(accel.x * accel.x + accel.y * accel.y + accel.z * accel.z);
  }

  private detectStep(magnitude: number, timestamp: number): void {
    const delta = magnitude - GRAVITY;

    if (delta > STEP_THRESHOLD && !this.stepInProgress) {
      this.stepInProgress = true;
      this.stepPeakValue = delta;
    } else if (this.stepInProgress && delta < STEP_THRESHOLD * 0.3) {
      const timeSinceLastStep = timestamp - this.state.lastStepTime;

      if (timeSinceLastStep > STEP_MIN_INTERVAL) {
        this.onStepDetected(timestamp);
      }

      this.stepInProgress = false;
      this.stepPeakValue = 0;
    }

    if (this.stepInProgress && delta > this.stepPeakValue) {
      this.stepPeakValue = delta;
    }
  }

  private onStepDetected(timestamp: number): void {
    this.state.stepCount++;
    this.state.lastStepTime = timestamp;

    const directionVector = {
      x: Math.cos(this.state.heading),
      y: Math.sin(this.state.heading),
    };

    const stepDistance = this.estimateStepLength();
    const displacement = {
      x: directionVector.x * stepDistance,
      y: directionVector.y * stepDistance,
    };

    this.state.position.x += displacement.x;
    this.state.position.y += displacement.y;

    const response: PDRResponse = {
      type: 'STEP_DETECTED',
      stepCount: this.state.stepCount,
      position: { ...this.state.position },
    };
    ctx.postMessage(response);

    this.sendStateUpdate();
  }

  private estimateStepLength(): number {
    const variance = this.calculateAccelVariance();
    const baseLength = this.options.stepLength;

    const adjustment = 1.0 + (variance - 1.0) * 0.1;

    return baseLength * Math.max(0.5, Math.min(1.5, adjustment));
  }

  private calculateAccelVariance(): number {
    if (this.sensorBuffer.length < 10) return 1.0;

    const recentData = this.sensorBuffer.slice(-20);
    const magnitudes = recentData.map((d) =>
      this.calculateAccelMagnitude(d.accelerometer)
    );

    const mean = magnitudes.reduce((a, b) => a + b, 0) / magnitudes.length;
    const variance =
      magnitudes.reduce((a, b) => a + (b - mean) * (b - mean), 0) / magnitudes.length;

    return variance / (GRAVITY * GRAVITY);
  }

  private updateHeading(compassHeading: number, accuracy: number): void {
    let headingRad = ((90 - compassHeading) * Math.PI) / 180;
    while (headingRad < 0) headingRad += 2 * Math.PI;
    while (headingRad >= 2 * Math.PI) headingRad -= 2 * Math.PI;

    headingRad += this.options.compassBias;

    const alpha = Math.max(0.1, Math.min(0.5, accuracy / 100));
    this.state.heading = this.slerpAngle(this.state.heading, headingRad, alpha);
  }

  private updateHeadingFromGyro(
    gyro: { x: number; y: number; z: number },
    timestamp: number
  ): void {
    const lastData = this.sensorBuffer[this.sensorBuffer.length - 2];
    if (!lastData) return;

    const dt = (timestamp - lastData.timestamp) / 1000;

    const deltaHeading = gyro.z * dt;

    this.state.heading += deltaHeading;
    while (this.state.heading < 0) this.state.heading += 2 * Math.PI;
    while (this.state.heading >= 2 * Math.PI) this.state.heading -= 2 * Math.PI;
  }

  private calculateConfidence(): number {
    const stepVariance = this.calculateAccelVariance();
    const varianceFactor = 1.0 - Math.abs(stepVariance - 1.0) * 0.5;

    const bufferFactor = Math.min(1.0, this.sensorBuffer.length / 50);

    return Math.max(0, Math.min(1, varianceFactor * bufferFactor * this.correctionConfidence));
  }

  private checkHealingNeeded(): void {
    if (this.state.confidence < HEALING_CONFIDENCE_THRESHOLD) {
      if (this.healingAttempts < MAX_HEALING_ATTEMPTS) {
        this.attemptHealing();
      }
    }
  }

  private attemptHealing(): void {
    this.healingAttempts++;

    if (this.lastCorrection && this.healingAttempts <= 2) {
      const healingStrength = 0.1 * (1 - this.state.confidence);
      this.state.position.x = this.lerp(
        this.state.position.x,
        this.lastCorrection.x,
        healingStrength
      );
      this.state.position.y = this.lerp(
        this.state.position.y,
        this.lastCorrection.y,
        healingStrength
      );

      const response: PDRResponse = {
        type: 'HEALING_TRIGGERED',
        reason: `Low confidence (${this.state.confidence.toFixed(2)}), using last correction`,
      };
      ctx.postMessage(response);
    } else {
      const response: PDRResponse = {
        type: 'HEALING_TRIGGERED',
        reason: `Low confidence (${this.state.confidence.toFixed(2)}), waiting for external correction`,
      };
      ctx.postMessage(response);
    }

    this.sendStateUpdate();
  }

  private sendStateUpdate(): void {
    const response: PDRResponse = {
      type: 'STATE_UPDATE',
      state: {
        ...this.state,
        position: { ...this.state.position },
        velocity: { ...this.state.velocity },
      },
    };
    ctx.postMessage(response);
  }

  private distance(p1: Point, p2: Point): number {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  private lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
  }

  private slerpAngle(a: number, b: number, t: number): number {
    let diff = b - a;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    return a + diff * t;
  }
}

const pdrEngine = new PDREngine();

ctx.onmessage = (e: MessageEvent<PDRMessage>) => {
  const msg = e.data;

  switch (msg.type) {
    case 'INIT':
      pdrEngine.init(msg.position, msg.options);
      break;
    case 'SENSOR_DATA':
      pdrEngine.processSensorData(msg.data);
      break;
    case 'CORRECTION':
      pdrEngine.applyCorrection(msg.position, msg.confidence);
      break;
    case 'RESET':
      pdrEngine.reset(msg.position);
      break;
  }
};
