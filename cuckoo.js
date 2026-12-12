/**
 * cuckoo.js
 * Moving cuckoo clock weight obstacles, pendulum-based route blockages,
 * warning telegraphs, and mechanical collision checks.
 */

import { angleInArc, clamp } from './physics.js';

export const CUCKOO_STATE = {
  CLEAR: 'CLEAR',
  WARNING: 'WARNING',
  BLOCKING: 'BLOCKING',
};

export class CuckooWeight {
  constructor(config) {
    this.id = config.id;
    this.label = config.label || 'Cuckoo Pendulum';
    this.centrifugeId = config.centrifugeId;
    this.mountX = config.mountX;
    this.mountY = config.mountY;
    this.targetX = config.targetX;
    this.targetY = config.targetY;

    // Route arc on the target centrifuge that gets blocked when weight swings down
    this.blockedAngleCenter = config.blockedAngleCenter ?? 0; // radians
    this.blockedHalfArc = config.blockedHalfArc ?? 0.55; // radians (~63 deg sector)
    this.cycleDuration = config.cycleDuration ?? 8.5; // total period in seconds
    this.warningDuration = config.warningDuration ?? 1.4;
    this.blockDuration = config.blockDuration ?? 2.3;
    this.phaseOffset = config.phaseOffset ?? 0;

    this.elapsed = this.phaseOffset;
    this.state = CUCKOO_STATE.CLEAR;
    this.previousState = CUCKOO_STATE.CLEAR;
    this.dropProgress = 0; // 0 = retracted up in cuckoo clock, 1 = fully blocking route
    this.swingAngle = 0;
    this.birdPeek = 0;
    this.hitFlash = 0;
    this.currentX = this.mountX;
    this.currentY = this.mountY;
  }

  update(dt) {
    this.elapsed += dt;
    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt * 3);
    }

    const t = ((this.elapsed % this.cycleDuration) + this.cycleDuration) % this.cycleDuration;
    const clearTime = Math.max(1.5, this.cycleDuration - this.warningDuration - this.blockDuration);

    this.previousState = this.state;

    if (t < clearTime) {
      this.state = CUCKOO_STATE.CLEAR;
      this.dropProgress = Math.max(0, this.dropProgress - dt * 3.2);
      this.birdPeek = Math.max(0, this.birdPeek - dt * 4);
    } else if (t < clearTime + this.warningDuration) {
      this.state = CUCKOO_STATE.WARNING;
      const warnRatio = (t - clearTime) / this.warningDuration;
      this.dropProgress = clamp(warnRatio * 0.32, 0, 0.35);
      this.birdPeek = clamp(warnRatio * 1.4, 0, 1);
    } else {
      this.state = CUCKOO_STATE.BLOCKING;
      const blockRatio = (t - clearTime - this.warningDuration) / this.blockDuration;
      const arch = Math.sin(clamp(blockRatio, 0, 1) * Math.PI);
      this.dropProgress = clamp(0.4 + arch * 0.65, 0.4, 1.0);
      this.birdPeek = 1.0;
    }

    this.swingAngle = Math.sin(this.elapsed * 3.2) * (this.state === CUCKOO_STATE.BLOCKING ? 0.22 : 0.08);
    this.currentX = this.mountX + (this.targetX - this.mountX) * this.dropProgress + Math.sin(this.swingAngle) * 18;
    this.currentY = this.mountY + (this.targetY - this.mountY) * this.dropProgress;

    return {
      enteredWarning: this.state === CUCKOO_STATE.WARNING && this.previousState !== CUCKOO_STATE.WARNING,
      enteredBlocking: this.state === CUCKOO_STATE.BLOCKING && this.previousState !== CUCKOO_STATE.BLOCKING,
    };
  }

  isBlockingAngle(centrifugeId, theta) {
    if (this.centrifugeId !== centrifugeId) return false;
    if (this.state !== CUCKOO_STATE.BLOCKING) return false;
    return angleInArc(
      theta,
      this.blockedAngleCenter - this.blockedHalfArc,
      this.blockedAngleCenter + this.blockedHalfArc
    );
  }

  triggerCollisionFlash() {
    this.hitFlash = 1.0;
  }

  /**
   * Returns 0..1 progress through the clear window before the next WARNING/BLOCKING drop.
   */
  getCycleProgress() {
    const t = ((this.elapsed % this.cycleDuration) + this.cycleDuration) % this.cycleDuration;
    const clearTime = Math.max(1.5, this.cycleDuration - this.warningDuration - this.blockDuration);
    return {
      totalRatio: t / this.cycleDuration,
      clearRatio: clamp(t / clearTime, 0, 1),
      secondsUntilWarn: Math.max(0, clearTime - t),
    };
  }
}

export class CuckooSystem {
  constructor() {
    this.weights = [];
  }

  configure(configs = []) {
    this.weights = configs.map((cfg) => new CuckooWeight(cfg));
  }

  reset() {
    for (const w of this.weights) {
      w.elapsed = w.phaseOffset;
      w.state = CUCKOO_STATE.CLEAR;
      w.previousState = CUCKOO_STATE.CLEAR;
      w.dropProgress = 0;
      w.hitFlash = 0;
    }
  }

  update(dt) {
    const alerts = {
      warningTriggered: false,
      blockingTriggered: false,
      anyWarning: false,
      anyBlocking: false,
    };

    for (const w of this.weights) {
      const res = w.update(dt);
      if (res.enteredWarning) alerts.warningTriggered = true;
      if (res.enteredBlocking) alerts.blockingTriggered = true;
      if (w.state === CUCKOO_STATE.WARNING) alerts.anyWarning = true;
      if (w.state === CUCKOO_STATE.BLOCKING) alerts.anyBlocking = true;
    }

    return alerts;
  }

  checkRouteCollision(centrifugeId, theta, rNorm) {
    if (rNorm < 0.96 || rNorm > 2.15) return null;
    for (const w of this.weights) {
      if (w.isBlockingAngle(centrifugeId, theta)) {
        w.triggerCollisionFlash();
        return w;
      }
    }
    return null;
  }

  getActiveStatusText() {
    if (this.weights.length === 0) return 'NONE';
    const blocking = this.weights.filter((w) => w.state === CUCKOO_STATE.BLOCKING);
    if (blocking.length > 0) {
      return `ROUTE BLOCKED (${blocking.map((w) => w.centrifugeId).join(', ')})`;
    }
    const warning = this.weights.filter((w) => w.state === CUCKOO_STATE.WARNING);
    if (warning.length > 0) {
      return `CUCKOO WARNING (${warning.map((w) => w.centrifugeId).join(', ')})`;
    }
    return 'ROUTES CLEAR';
  }
}
