/**
 * temperature.js
 * Manages ambient temperature cycles, thermal expansion, and thermal contraction
 * affecting drum dimensions, viscous friction, and optimal centrifuge RPM.
 */

import { clamp, lerp } from './physics.js';

export const THERMAL_PHASES = {
  STABLE: 'STABLE',
  EXPANSION: 'EXPANSION',
  CONTRACTION: 'CONTRACTION',
};

export class TemperatureSystem {
  constructor() {
    this.enabled = false;
    this.ambientTemp = 22; // Celsius
    this.currentTemp = 22;
    this.minTemp = 8;
    this.maxTemp = 44;
    this.cyclePeriod = 26; // seconds per full thermal wave
    this.elapsed = 0;
    this.phase = THERMAL_PHASES.STABLE;
    this.previousPhase = THERMAL_PHASES.STABLE;
    this.radiusMultiplier = 1.0;
    this.frictionMultiplier = 1.0;
    this.phaseBannerTimer = 0;
  }

  /**
   * Configures thermal cycle parameters from a level definition.
   */
  configure(config = {}) {
    this.enabled = Boolean(config.enabled);
    this.ambientTemp = config.ambientTemp ?? 22;
    this.minTemp = config.minTemp ?? 6;
    this.maxTemp = config.maxTemp ?? 44;
    this.cyclePeriod = config.cyclePeriod ?? 26;
    this.phaseOffset = config.phaseOffset ?? 0;
    this.elapsed = 0;
    this.currentTemp = this.ambientTemp;
    this.phase = THERMAL_PHASES.STABLE;
    this.previousPhase = THERMAL_PHASES.STABLE;
    this.radiusMultiplier = 1.0;
    this.frictionMultiplier = 1.0;
    this.phaseBannerTimer = 0;
    this._recomputeDerived();
  }

  /**
   * Advances temperature smoothly over dt seconds.
   * Returns { phaseChanged, newPhase } so callers can play audio/visual alerts.
   */
  update(dt) {
    if (this.phaseBannerTimer > 0) {
      this.phaseBannerTimer = Math.max(0, this.phaseBannerTimer - dt);
    }

    if (!this.enabled) {
      this.currentTemp = lerp(this.currentTemp, this.ambientTemp, Math.min(1, dt * 4));
      this.phase = THERMAL_PHASES.STABLE;
      this._recomputeDerived();
      return { phaseChanged: false, newPhase: this.phase };
    }

    this.elapsed += dt;
    const wave = Math.sin((this.elapsed / this.cyclePeriod) * Math.PI * 2 + this.phaseOffset);
    const mid = (this.maxTemp + this.minTemp) * 0.5;
    const amp = (this.maxTemp - this.minTemp) * 0.5;
    const targetTemp = mid + wave * amp;
    this.currentTemp = lerp(this.currentTemp, targetTemp, Math.min(1, dt * 2.5));

    this.previousPhase = this.phase;
    if (this.currentTemp >= this.ambientTemp + 6) {
      this.phase = THERMAL_PHASES.EXPANSION;
    } else if (this.currentTemp <= this.ambientTemp - 6) {
      this.phase = THERMAL_PHASES.CONTRACTION;
    } else {
      this.phase = THERMAL_PHASES.STABLE;
    }

    this._recomputeDerived();

    const phaseChanged =
      this.phase !== this.previousPhase && this.phase !== THERMAL_PHASES.STABLE;
    if (phaseChanged) {
      this.phaseBannerTimer = 2.6;
    }

    return { phaseChanged, newPhase: this.phase };
  }

  _recomputeDerived() {
    // Delta from ambient 22°C normalized to roughly [-1, +1]
    const delta = clamp((this.currentTemp - this.ambientTemp) / 22, -1, 1);
    // Hot -> expands drum up to +13%, lowers fluid viscosity/friction down to 0.80
    // Cold -> contracts drum down to -11%, increases friction up to 1.24
    this.radiusMultiplier = 1.0 + delta * 0.13;
    this.frictionMultiplier = 1.0 - delta * 0.21;
  }

  getNormalizedTemp() {
    return clamp((this.currentTemp - this.minTemp) / Math.max(1, this.maxTemp - this.minTemp), 0, 1);
  }

  getPhaseLabel() {
    switch (this.phase) {
      case THERMAL_PHASES.EXPANSION:
        return 'EXPANSION (Lower RPM)';
      case THERMAL_PHASES.CONTRACTION:
        return 'CONTRACTION (Raise RPM)';
      default:
        return 'AMBIENT STABLE';
    }
  }

  getShortPhase() {
    return this.phase;
  }

  getStateSnapshot() {
    return {
      enabled: this.enabled,
      currentTemp: this.currentTemp,
      ambientTemp: this.ambientTemp,
      minTemp: this.minTemp,
      maxTemp: this.maxTemp,
      phase: this.phase,
      radiusMultiplier: this.radiusMultiplier,
      frictionMultiplier: this.frictionMultiplier,
      phaseBannerTimer: this.phaseBannerTimer,
    };
  }
}
