/**
 * centrifuge.js
 * Interactive pendulum-chime centrifuge drum, rotation mechanics,
 * speed calibration, and outer collector ring state.
 */

import {
  clamp,
  lerp,
  computeEffectiveK,
  RING_BOUNDS,
} from './physics.js';

export const MIN_RPM = 0;
export const MAX_RPM = 120;

export class Centrifuge {
  constructor(config) {
    this.id = config.id;
    this.label = config.label || config.id;
    this.x = config.x;
    this.y = config.y;
    this.baseRadius = config.baseRadius || 62;
    this.currentRadius = this.baseRadius;

    // Physical rotation state
    this.angle = config.initialAngle || 0;
    this.targetRPM = config.initialRPM ?? 0;
    this.actualRPM = 0;
    this.angularVelocity = 0; // signed rad/s
    this.direction = config.direction ?? 1; // 1 = CW, -1 = CCW
    this.requiredDirection = config.requiredDirection ?? 0; // 0 = any, 1 = CW, -1 = CCW
    this.isRunning = Boolean(config.autoStart);

    // Calibration & connections
    this.baffleCalibration = config.baffleCalibration ?? 1.0;
    this.connectedNodes = config.connectedNodes ? [...config.connectedNodes] : [];
    this.selected = false;

    // Mechanical state & feedback
    this.jamTimer = 0;
    this.integrity = 100;
    this.ringFlash = [0, 0, 0]; // positive = green/gold pulse, negative = red mis-sort pulse
    this.pendulumPhase = Math.random() * Math.PI * 2;
    this.chimePulse = 0;

    // Collector targets and collected counts
    this.targets = {
      copper: config.ores?.copper ?? 0,
      silver: config.ores?.silver ?? 0,
      gold: config.ores?.gold ?? 0,
    };
    this.collected = {
      copper: 0,
      silver: 0,
      gold: 0,
    };

    // Canvas interaction hitboxes (updated by renderer/UI)
    this.hitRadius = this.baseRadius * 2.12;
  }

  setTargetRPM(rpm) {
    this.targetRPM = clamp(Math.round(rpm), MIN_RPM, MAX_RPM);
  }

  adjustRPM(delta) {
    this.setTargetRPM(this.targetRPM + delta);
  }

  start() {
    this.isRunning = true;
    if (this.targetRPM < 15) {
      this.targetRPM = 64;
    }
    this.chimePulse = 1.0;
  }

  stop() {
    this.isRunning = false;
  }

  toggleRunning() {
    if (this.isRunning) {
      this.stop();
    } else {
      this.start();
    }
    return this.isRunning;
  }

  setDirection(dir) {
    this.direction = dir >= 0 ? 1 : -1;
  }

  toggleDirection() {
    this.direction = this.direction === 1 ? -1 : 1;
    this.chimePulse = 0.6;
    return this.direction;
  }

  triggerRingFlash(ringIndex, isGood) {
    if (ringIndex >= 0 && ringIndex < 3) {
      this.ringFlash[ringIndex] = isGood ? 1.0 : -1.0;
    }
  }

  triggerJam(duration = 0.9) {
    this.jamTimer = Math.max(this.jamTimer, duration);
  }

  /**
   * Computes the exact optimal [minRPM, maxRPM] band where Copper, Silver, and Gold
   * simultaneously stratify into Ring 0, Ring 1, and Ring 2 under current thermal conditions.
   */
  getEffectiveOptimalRange(thermalState) {
    const kEff = computeEffectiveK(this, thermalState);
    // From physics.js: r_eq = 0.30 + sqrt(density * omega^2 / kEff)
    // Copper (density=1.0) in [1.03, 1.33] -> omega^2 / kEff in [0.533, 1.061]
    // Silver (density=2.0) in [1.35, 1.67] -> omega^2 / kEff in [0.551, 0.938]
    // Gold   (density=3.2) in [1.69, 2.05] -> omega^2 / kEff in [0.604, 0.957]
    // Intersection of all 3 bands: omega^2 / kEff in [0.61, 0.92]
    const omegaMin = Math.sqrt(0.61 * kEff);
    const omegaMax = Math.sqrt(0.92 * kEff);
    const radToRpm = 60 / (Math.PI * 2);
    return {
      minRPM: Math.round(omegaMin * radToRpm),
      maxRPM: Math.round(omegaMax * radToRpm),
      centerRPM: Math.round(((omegaMin + omegaMax) * 0.5) * radToRpm),
    };
  }

  getSpeedStatus(thermalState) {
    if (this.jamTimer > 0) return 'JAMMED';
    if (!this.isRunning || this.actualRPM < 5) return 'IDLE';
    if (this.requiredDirection !== 0 && this.direction !== this.requiredDirection) {
      return 'WRONG_DIR';
    }
    const range = this.getEffectiveOptimalRange(thermalState);
    if (this.actualRPM < range.minRPM) return 'TOO_SLOW';
    if (this.actualRPM > range.maxRPM) return 'TOO_FAST';
    return 'OPTIMAL';
  }

  isComplete() {
    return (
      this.collected.copper >= this.targets.copper &&
      this.collected.silver >= this.targets.silver &&
      this.collected.gold >= this.targets.gold
    );
  }

  getTotalTargets() {
    return this.targets.copper + this.targets.silver + this.targets.gold;
  }

  getTotalCollected() {
    return this.collected.copper + this.collected.silver + this.collected.gold;
  }

  /**
   * Returns instantaneous centrifugal acceleration at the drum rim: a_c = omega^2 * r
   */
  getCentrifugalAccel() {
    return this.angularVelocity * this.angularVelocity * this.currentRadius;
  }

  /**
   * Returns rotational inertia multiplier based on drum size and remaining unsorted ore load.
   */
  getInertiaFactor() {
    const total = Math.max(1, this.getTotalTargets());
    const remainingRatio = clamp((total - this.getTotalCollected()) / total, 0, 1);
    const radiusScale = clamp(this.currentRadius / 62, 0.75, 1.3);
    return radiusScale * (0.85 + remainingRatio * 0.3);
  }

  getRingGeometry() {
    return RING_BOUNDS.map((b) => ({
      ...b,
      innerR: this.currentRadius * b.minNorm,
      outerR: this.currentRadius * b.maxNorm,
      centerR: this.currentRadius * b.centerNorm,
    }));
  }

  update(dt, thermalState) {
    // Thermal drum expansion/contraction
    const rMult = thermalState ? thermalState.radiusMultiplier : 1.0;
    const fMult = thermalState ? thermalState.frictionMultiplier : 1.0;
    this.currentRadius = lerp(this.currentRadius, this.baseRadius * rMult, Math.min(1, dt * 5));

    if (this.jamTimer > 0) {
      this.jamTimer = Math.max(0, this.jamTimer - dt);
    }

    if (this.chimePulse > 0) {
      this.chimePulse = Math.max(0, this.chimePulse - dt * 2.2);
    }

    for (let i = 0; i < 3; i++) {
      if (this.ringFlash[i] > 0) {
        this.ringFlash[i] = Math.max(0, this.ringFlash[i] - dt * 2.4);
      } else if (this.ringFlash[i] < 0) {
        this.ringFlash[i] = Math.min(0, this.ringFlash[i] + dt * 2.4);
      }
    }

    // Smooth mechanical spin-up / spin-down affected by thermal friction & drum inertia
    const desiredSignedRPM = this.isRunning ? this.targetRPM * this.direction : 0;
    const currentSignedRPM = this.angularVelocity * (60 / (Math.PI * 2));
    const inertia = this.getInertiaFactor();
    const responseRate = clamp(4.8 / (fMult * inertia), 2.0, 6.8);
    const nextSignedRPM = lerp(currentSignedRPM, desiredSignedRPM, Math.min(1, dt * responseRate));

    this.actualRPM = Math.abs(nextSignedRPM);
    this.angularVelocity = nextSignedRPM * ((Math.PI * 2) / 60);

    // Visual drum rotation angle driven directly by calculated angularVelocity
    this.angle += this.angularVelocity * dt;

    // Pendulum chime oscillation synced with operation
    const pendSpeed = this.isRunning ? 3.6 + this.actualRPM * 0.04 : 1.4;
    this.pendulumPhase += pendSpeed * dt;
  }
}
