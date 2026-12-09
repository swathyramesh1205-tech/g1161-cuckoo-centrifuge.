/**
 * physics.js
 * Centrifugal acceleration, radial density separation, and collision math
 * for G1161: Cuckoo Centrifuge.
 */

export const RING_BOUNDS = [
  { id: 'copper', index: 0, minNorm: 1.03, maxNorm: 1.33, centerNorm: 1.18 },
  { id: 'silver', index: 1, minNorm: 1.35, maxNorm: 1.67, centerNorm: 1.51 },
  { id: 'gold', index: 2, minNorm: 1.69, maxNorm: 2.05, centerNorm: 1.87 },
];

export const BASE_BAFFLE_K = 60.0;

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function normalizeAngle(angle) {
  const twoPi = Math.PI * 2;
  let a = angle % twoPi;
  if (a < 0) a += twoPi;
  return a;
}

export function angleInArc(angle, arcStart, arcEnd) {
  const a = normalizeAngle(angle);
  const s = normalizeAngle(arcStart);
  const e = normalizeAngle(arcEnd);
  if (s <= e) {
    return a >= s && a <= e;
  }
  return a >= s || a <= e;
}

/**
 * Computes physical centrifugal acceleration: a_c = omega^2 * r
 * @param {number} angularVelocity - rad/s
 * @param {number} radius - radial distance in pixels
 * @returns {number} outward centrifugal acceleration
 */
export function computeCentrifugalAcceleration(angularVelocity, radius) {
  return angularVelocity * angularVelocity * Math.max(radius, 4);
}

/**
 * Computes the effective baffle resistance constant modified by thermal expansion/contraction
 * and node calibration.
 */
export function computeEffectiveK(centrifuge, thermalState) {
  const baseCalibration = centrifuge.baffleCalibration || 1.0;
  const radiusMult = thermalState ? thermalState.radiusMultiplier : 1.0;
  const frictionMult = thermalState ? thermalState.frictionMultiplier : 1.0;
  return BASE_BAFFLE_K * baseCalibration * (frictionMult / radiusMult);
}

/**
 * Computes the normalized radial equilibrium r_eq / R_drum for a particle of given density
 * spinning at angularVelocity.
 * Physical model: outward centrifugal force ~ density * omega^2 * r_norm
 * balanced against quadratic baffle resistance ~ K_eff * (r_norm - 0.30)^2.
 */
export function computeTargetNormRadius(density, angularVelocity, effectiveK) {
  const omegaSq = angularVelocity * angularVelocity;
  if (omegaSq < 0.05) {
    return 0.45;
  }
  const drive = (density * omegaSq) / Math.max(effectiveK, 10);
  return 0.30 + Math.sqrt(drive);
}

/**
 * Returns which collector ring (0, 1, 2) a normalized radial distance falls into,
 * or -1 if inside the drum, or 3 if overshot beyond the outer rim.
 */
export function getRingIndexForNormRadius(rNorm) {
  if (rNorm < RING_BOUNDS[0].minNorm) return -1;
  for (let i = 0; i < RING_BOUNDS.length; i++) {
    if (rNorm >= RING_BOUNDS[i].minNorm && rNorm <= RING_BOUNDS[i].maxNorm) {
      return i;
    }
  }
  if (rNorm > RING_BOUNDS[2].maxNorm) return 3;
  // In narrow divider gap between rings: snap to nearest boundary if transitioning
  if (rNorm < RING_BOUNDS[1].minNorm) return 0;
  if (rNorm < RING_BOUNDS[2].minNorm) return 1;
  return 2;
}

/**
 * Updates a single ore particle's motion inside/around its centrifuge using
 * angular velocity, centrifugal acceleration a_c = omega^2 * r, density buoyancy,
 * drag, and cuckoo weight route collision checks.
 */
export function stepParticlePhysics(particle, centrifuge, thermalState, cuckooSystem, dt) {
  const cx = centrifuge.x;
  const cy = centrifuge.y;
  const drumR = centrifuge.currentRadius;

  let dx = particle.x - cx;
  let dy = particle.y - cy;
  let dist = Math.hypot(dx, dy);
  if (dist < 0.001) {
    dx = 1;
    dy = 0;
    dist = 1;
  }

  let theta = Math.atan2(dy, dx);
  const omega = centrifuge.angularVelocity; // signed rad/s
  const effectiveK = computeEffectiveK(centrifuge, thermalState);

  // Collected particles orbit gently in their designated ring slot
  if (particle.status === 'COLLECTED') {
    const slotRing = RING_BOUNDS[particle.ringIndex];
    const targetR = drumR * slotRing.centerNorm;
    const orbitSpeed = omega * 0.14 + centrifuge.direction * 0.28;
    theta += orbitSpeed * dt;
    const smoothR = lerp(dist, targetR, Math.min(1, dt * 8));
    particle.x = cx + Math.cos(theta) * smoothR;
    particle.y = cy + Math.sin(theta) * smoothR;
    particle.rotation += orbitSpeed * dt;
    return { event: null };
  }

  // Rebounding particles return quickly back into the central drum
  if (particle.status === 'REBOUNDING') {
    particle.reboundTimer -= dt;
    const targetR = drumR * Math.min(particle.homeNorm, 0.55);
    const nextR = lerp(dist, targetR, Math.min(1, dt * 5.5));
    theta += (omega * 0.55) * dt;
    particle.x = cx + Math.cos(theta) * nextR;
    particle.y = cy + Math.sin(theta) * nextR;
    particle.rotation += omega * dt;
    if (particle.reboundTimer <= 0 && nextR <= drumR * 0.65) {
      particle.status = 'DRUM';
    }
    return { event: null };
  }

  if (particle.misSortCooldown > 0) {
    particle.misSortCooldown = Math.max(0, particle.misSortCooldown - dt);
  }

  // Tangential swirl driven by drum angular velocity and viscous coupling
  const rNorm = dist / drumR;
  const swirlCoupling = rNorm < 1.0 ? 0.88 : 0.52;
  const tangentialOmega = omega * swirlCoupling;
  theta += tangentialOmega * dt;

  // When the rotor is stopped or braking, viscous baffles hold suspended particles from falling back inward
  if (!centrifuge.isRunning || Math.abs(omega) < 1.0) {
    particle.x = cx + Math.cos(theta) * dist;
    particle.y = cy + Math.sin(theta) * dist;
    particle.vx = 0;
    particle.vy = 0;
    return { event: null };
  }

  // Actual centrifugal acceleration: a_c = omega^2 * r
  const aCentrifugal = computeCentrifugalAcceleration(omega, dist);
  const targetNorm = computeTargetNormRadius(particle.density, omega, effectiveK);
  const targetR = clamp(targetNorm * drumR, drumR * 0.22, drumR * 2.25);

  // Radial force proportional to centrifugal acceleration & difference from equilibrium
  const radialError = targetR - dist;
  const dragScale = particle.dragFactor || 1.0;
  const accelGain =
    (0.24 + (aCentrifugal / Math.max(drumR * 48, 1)) * (0.32 + particle.density * 0.08)) /
    ((0.72 + particle.mass * 0.09) * dragScale);
  const radialVel = radialError * clamp(accelGain * 0.58, 0.22, 0.72);

  let nextR = dist + radialVel * dt;
  // Subtle harmonic jitter inside the drum when spinning
  if (Math.abs(omega) > 0.5 && rNorm < 0.98) {
    nextR += Math.sin(particle.seed * 7.3 + theta * 2.0) * 6.0 * dt;
  }

  // Check if trying to exit drum rim into collector rings (rNorm crossing >= 1.02)
  const nextNorm = nextR / drumR;

  // 1. Check required direction if centrifuge enforces CW or CCW
  if (nextNorm >= 1.02 && centrifuge.requiredDirection !== 0 && centrifuge.direction !== centrifuge.requiredDirection) {
    // Bounce softly at inner rim with warning event
    nextR = drumR * 0.92;
    particle.x = cx + Math.cos(theta) * nextR;
    particle.y = cy + Math.sin(theta) * nextR;
    return { event: 'WRONG_DIRECTION', x: particle.x, y: particle.y };
  }

  // 2. Check Cuckoo Weight Route Collision when particle crosses exit zone
  if (nextNorm >= 0.98 && cuckooSystem) {
    const blocked = cuckooSystem.checkRouteCollision(centrifuge.id, theta, nextNorm);
    if (blocked) {
      particle.status = 'REBOUNDING';
      particle.reboundTimer = 0.75;
      const bounceR = drumR * 0.82;
      particle.x = cx + Math.cos(theta) * bounceR;
      particle.y = cy + Math.sin(theta) * bounceR;
      return {
        event: 'CUCKOO_COLLISION',
        x: cx + Math.cos(theta) * drumR * 1.02,
        y: cy + Math.sin(theta) * drumR * 1.02,
        weight: blocked,
      };
    }
  }

  // Update status while separating radially
  if (nextNorm >= 0.98) {
    particle.status = 'SEPARATING';
  } else {
    particle.status = 'DRUM';
  }

  // Clamp position before evaluating ring capture
  nextR = clamp(nextR, drumR * 0.18, drumR * 2.15);
  particle.x = cx + Math.cos(theta) * nextR;
  particle.y = cy + Math.sin(theta) * nextR;
  particle.vx = -Math.sin(theta) * tangentialOmega * nextR;
  particle.vy = Math.cos(theta) * tangentialOmega * nextR;
  particle.rotation += (omega * 0.9 + radialVel * 0.02) * dt;

  // Evaluate ring capture once drum is near its target speed and particle settles at equilibrium
  const speedSettled = Math.abs(centrifuge.actualRPM - centrifuge.targetRPM) <= 4.5;
  const settledClose = Math.abs(targetR - nextR) < drumR * 0.09;
  const overshotOuter = nextNorm >= RING_BOUNDS[2].maxNorm + 0.03;

  if ((speedSettled && nextNorm >= RING_BOUNDS[0].minNorm && settledClose && Math.abs(omega) > 1.2) || overshotOuter) {
    const landedRing = getRingIndexForNormRadius(nextNorm);
    if (landedRing === particle.ringIndex) {
      particle.status = 'COLLECTED';
      return {
        event: 'COLLECTED_CORRECT',
        ringIndex: landedRing,
        x: particle.x,
        y: particle.y,
      };
    } else if (landedRing !== -1) {
      // Wrong collector ring or overshot outer wall! Rebound back to drum & penalize
      particle.status = 'REBOUNDING';
      particle.reboundTimer = 1.35;
      if (particle.misSortCooldown > 0) {
        return { event: null };
      }
      particle.misSortCooldown = 1.8;
      return {
        event: 'MIS_SORTED',
        landedRing,
        expectedRing: particle.ringIndex,
        x: particle.x,
        y: particle.y,
      };
    }
  }

  return { event: null };
}

/**
 * Applies soft pairwise separation impulses to particles inside the drum
 * so ore particles never overlap completely or get stuck.
 */
export function resolveParticleOverlap(particles, drumRadius) {
  const n = particles.length;
  for (let i = 0; i < n; i++) {
    const a = particles[i];
    if (a.status === 'COLLECTED') continue;
    for (let j = i + 1; j < n; j++) {
      const b = particles[j];
      if (b.status === 'COLLECTED' || a.centrifugeId !== b.centrifugeId) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = a.radius + b.radius + 2;
      const distSq = dx * dx + dy * dy;
      if (distSq > 0.0001 && distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        const push = (minDist - dist) * 0.35;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      } else if (distSq <= 0.0001) {
        a.x -= 2;
        b.x += 2;
      }
    }
  }
}
