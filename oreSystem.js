/**
 * oreSystem.js
 * Mixed ore particle generation, density definitions, radial separation tracking,
 * and collector ring scoring events.
 */

import { stepParticlePhysics, resolveParticleOverlap } from './physics.js';

export const ORE_TYPES = {
  copper: {
    id: 'copper',
    name: 'Copper Ore',
    symbol: 'Cu',
    density: 1.0,
    mass: 1.0,
    color: '#e07a3c',
    highlight: '#fdba74',
    stroke: '#7c2d12',
    ringIndex: 0,
    points: 100,
  },
  silver: {
    id: 'silver',
    name: 'Silver Ore',
    symbol: 'Ag',
    density: 2.0,
    mass: 2.0,
    color: '#cbd5e1',
    highlight: '#f8fafc',
    stroke: '#475569',
    ringIndex: 1,
    points: 120,
  },
  gold: {
    id: 'gold',
    name: 'Gold Ore',
    symbol: 'Au',
    density: 3.2,
    mass: 3.2,
    color: '#fbbf24',
    highlight: '#fef08a',
    stroke: '#92400e',
    ringIndex: 2,
    points: 150,
  },
};

export const ORE_ORDER = ['copper', 'silver', 'gold'];

export class OreParticle {
  constructor({ id, typeKey, centrifugeId, x, y, angle, homeNorm, radius }) {
    const def = ORE_TYPES[typeKey];
    this.id = id;
    this.type = typeKey;
    this.symbol = def.symbol;
    this.name = def.name;
    this.density = def.density;
    this.mass = def.mass;
    this.color = def.color;
    this.highlight = def.highlight;
    this.stroke = def.stroke;
    this.ringIndex = def.ringIndex;
    this.points = def.points;

    this.centrifugeId = centrifugeId;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.rotation = angle;
    this.radius = radius || (typeKey === 'copper' ? 6.5 : typeKey === 'silver' ? 7.2 : 8.0);
    this.homeNorm = homeNorm;
    this.dragFactor = 0.72 + Math.random() * 0.68;
    this.status = 'DRUM'; // DRUM | SEPARATING | COLLECTED | REBOUNDING
    this.reboundTimer = 0;
    this.misSortCooldown = 0;
    this.trail = [];
    this.seed = Math.random() * 100;
  }
}

export class OreSystem {
  constructor() {
    this.particles = [];
    this.nextId = 1;
  }

  reset() {
    this.particles = [];
    this.nextId = 1;
  }

  /**
   * Generates mixed ore particles distributed safely inside a centrifuge drum.
   */
  spawnForCentrifuge(centrifuge) {
    const counts = centrifuge.targets;
    const typesToSpawn = [];
    for (const key of ORE_ORDER) {
      const count = counts[key] || 0;
      for (let i = 0; i < count; i++) {
        typesToSpawn.push(key);
      }
    }

    // Shuffle ore mixture deterministically-ish for balanced drum placement
    for (let i = typesToSpawn.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [typesToSpawn[i], typesToSpawn[j]] = [typesToSpawn[j], typesToSpawn[i]];
    }

    const total = typesToSpawn.length;
    typesToSpawn.forEach((typeKey, idx) => {
      const ringLayer = 0.32 + ((idx % 3) * 0.19);
      const angle = (idx / Math.max(total, 1)) * Math.PI * 2 + Math.random() * 0.3;
      const r = centrifuge.baseRadius * ringLayer;
      const x = centrifuge.x + Math.cos(angle) * r;
      const y = centrifuge.y + Math.sin(angle) * r;

      this.particles.push(
        new OreParticle({
          id: `ore_${this.nextId++}`,
          typeKey,
          centrifugeId: centrifuge.id,
          x,
          y,
          angle,
          homeNorm: ringLayer,
          radius: centrifuge.baseRadius < 52 ? 5.6 : 6.8,
        })
      );
    });
  }

  /**
   * Steps all particles across all centrifuges and returns gameplay events
   * (collections, mis-sorts, cuckoo collisions, direction errors).
   */
  update(dt, centrifuges, thermalState, cuckooSystem) {
    const events = [];
    const centrifugeMap = new Map(centrifuges.map((c) => [c.id, c]));

    for (const p of this.particles) {
      const centrifuge = centrifugeMap.get(p.centrifugeId);
      if (!centrifuge) continue;

      const result = stepParticlePhysics(p, centrifuge, thermalState, cuckooSystem, dt);

      if (p.status === 'SEPARATING' || p.status === 'REBOUNDING') {
        p.trail.push({ x: p.x, y: p.y });
        if (p.trail.length > 6) {
          p.trail.shift();
        }
      } else if (p.trail.length > 0) {
        p.trail.length = 0;
      }

      if (result.event) {
        events.push({
          ...result,
          particle: p,
          centrifuge,
        });
      }
    }

    // Keep particles inside drums collision-safe without overlapping into a single point
    for (const c of centrifuges) {
      const localParticles = this.particles.filter((p) => p.centrifugeId === c.id);
      resolveParticleOverlap(localParticles, c.currentRadius);
    }

    return events;
  }

  getParticlesForCentrifuge(centrifugeId) {
    return this.particles.filter((p) => p.centrifugeId === centrifugeId);
  }
}
