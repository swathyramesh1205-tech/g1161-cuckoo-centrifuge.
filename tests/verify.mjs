/**
 * tests/verify.mjs
 * Automated Node.js ES-module verification suite for G1161: Cuckoo Centrifuge.
 * Run: node tests/verify.mjs
 */

import assert from 'node:assert/strict';
import {
  computeCentrifugalAcceleration,
  computeTargetNormRadius,
  BASE_BAFFLE_K,
} from '../physics.js';
import { TemperatureSystem } from '../temperature.js';
import { Centrifuge } from '../centrifuge.js';
import { OreSystem, ORE_TYPES } from '../oreSystem.js';
import { CuckooSystem, CUCKOO_STATE } from '../cuckoo.js';
import { LEVELS } from '../levels.js';

console.log('Running G1161: Cuckoo Centrifuge automated verification suite...');

// 1. Centrifugal acceleration and radial density ordering
assert.equal(computeCentrifugalAcceleration(5, 40), 1000);
const cuR = computeTargetNormRadius(ORE_TYPES.copper.density, 6.7, BASE_BAFFLE_K);
const agR = computeTargetNormRadius(ORE_TYPES.silver.density, 6.7, BASE_BAFFLE_K);
const auR = computeTargetNormRadius(ORE_TYPES.gold.density, 6.7, BASE_BAFFLE_K);
assert.ok(cuR < agR && agR < auR, 'Higher-density ores must stratify farther outward');

// 2. Centrifuge telemetry & angular momentum inertia
const c1 = new Centrifuge(LEVELS[0].centrifuges[0]);
const initialInertia = c1.getInertiaFactor();
c1.setTargetRPM(64);
c1.start();
for (let i = 0; i < 90; i++) c1.update(1 / 60, null);
assert.ok(c1.getCentrifugalAccel() > 2500, 'Centrifugal acceleration must reflect active RPM');
c1.collected.copper = c1.targets.copper;
c1.collected.silver = c1.targets.silver;
assert.ok(c1.getInertiaFactor() < initialInertia, 'Inertia should lighten as ores separate');

// 3. Thermal expansion and contraction optimal RPM shift
const temp = new TemperatureSystem();
temp.configure(LEVELS[1].temperature);
const cThermal = new Centrifuge(LEVELS[1].centrifuges[0]);
const ambientOpt = cThermal.getEffectiveOptimalRange(temp.getStateSnapshot());
temp.currentTemp = 44;
temp._recomputeDerived();
const hotOpt = cThermal.getEffectiveOptimalRange(temp.getStateSnapshot());
temp.currentTemp = 6;
temp._recomputeDerived();
const coldOpt = cThermal.getEffectiveOptimalRange(temp.getStateSnapshot());
assert.ok(hotOpt.centerRPM < ambientOpt.centerRPM, 'Expansion must lower optimal RPM');
assert.ok(coldOpt.centerRPM > ambientOpt.centerRPM, 'Contraction must raise optimal RPM');

// 4. Full 5-stage simulation
for (const lvl of LEVELS) {
  const tSys = new TemperatureSystem();
  tSys.configure(lvl.temperature);
  const cSys = new CuckooSystem();
  cSys.configure(lvl.cuckoos);
  const oSys = new OreSystem();
  const nodes = lvl.centrifuges.map((cfg) => new Centrifuge(cfg));
  nodes.forEach((n) => oSys.spawnForCentrifuge(n));

  for (const n of nodes) {
    if (n.requiredDirection !== 0) n.setDirection(n.requiredDirection);
    const opt = n.getEffectiveOptimalRange(tSys.getStateSnapshot());
    n.setTargetRPM(opt.centerRPM);
    n.start();
  }

  let misSorts = 0;
  let collisions = 0;
  const dt = 1 / 60;

  for (let step = 0; step < 60 * 35; step++) {
    tSys.update(dt);
    const tSnap = tSys.getStateSnapshot();
    cSys.update(dt);

    for (const n of nodes) {
      const hasHazard = cSys.weights.some(
        (w) => w.centrifugeId === n.id && w.state !== CUCKOO_STATE.CLEAR
      );
      if (hasHazard && n.isRunning) n.stop();
      else if (!hasHazard && !n.isRunning) n.start();

      const opt = n.getEffectiveOptimalRange(tSnap);
      n.setTargetRPM(opt.centerRPM);
      n.update(dt, tSnap);
    }

    const events = oSys.update(dt, nodes, tSnap, cSys);
    for (const ev of events) {
      if (ev.event === 'COLLECTED_CORRECT') {
        ev.centrifuge.collected[ev.particle.type] += 1;
      } else if (ev.event === 'MIS_SORTED') {
        misSorts++;
      } else if (ev.event === 'CUCKOO_COLLISION') {
        collisions++;
      }
    }

    if (nodes.every((n) => n.isComplete())) {
      console.log(
        `  Stage ${lvl.number} (${lvl.title}): PASS in ${(step / 60).toFixed(1)}s (misSorts=${misSorts}, collisions=${collisions})`
      );
      break;
    }
  }

  assert.ok(nodes.every((n) => n.isComplete()), `Stage ${lvl.number} failed to complete`);
}

// 5. Overspeed mis-sort recovery & rebound
const testC = new Centrifuge(LEVELS[0].centrifuges[0]);
const testOre = new OreSystem();
testOre.spawnForCentrifuge(testC);
testC.setTargetRPM(115);
testC.start();
let sawMisSort = false;
for (let i = 0; i < 60 * 6; i++) {
  testC.update(1 / 60, null);
  const evs = testOre.update(1 / 60, [testC], null, null);
  if (evs.some((e) => e.event === 'MIS_SORTED')) sawMisSort = true;
}
assert.ok(sawMisSort, 'Overspeed (115 RPM) must trigger MIS_SORTED');

// 6. Cuckoo countdown & collision geometry
const cuck = new CuckooSystem();
cuck.configure(LEVELS[3].cuckoos);
const westW = cuck.weights[0];
const prog = westW.getCycleProgress();
assert.ok(prog.clearRatio >= 0 && prog.clearRatio <= 1, 'Cycle progress ratio must stay in [0, 1]');
westW.state = CUCKOO_STATE.BLOCKING;
assert.ok(cuck.checkRouteCollision('West', 0, 1.05) !== null, 'Blocked sector must collide');
assert.equal(cuck.checkRouteCollision('West', Math.PI, 1.05), null, 'Opposite sector must be clear');

console.log('ALL VERIFICATION CHECKS PASSED!');
