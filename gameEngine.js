/**
 * gameEngine.js
 * Core simulation orchestrator, state machine, scoring, progression,
 * pause/resume/restart handling, and requestAnimationFrame loop.
 */

import { Centrifuge } from './centrifuge.js';
import { OreSystem } from './oreSystem.js';
import { TemperatureSystem, THERMAL_PHASES } from './temperature.js';
import { CuckooSystem } from './cuckoo.js';
import { ControlsManager } from './controls.js';
import { EffectsSystem } from './effects.js';
import { GameUI, SaveSystem } from './ui.js';
import { getLevelByNumber } from './levels.js';
import { clamp } from './physics.js';

export const GAME_STATES = {
  LOADING: 'LOADING',
  MENU: 'MENU',
  LEVEL_SELECT: 'LEVEL_SELECT',
  PLAYING: 'PLAYING',
  PAUSED: 'PAUSED',
  LEVEL_COMPLETE: 'LEVEL_COMPLETE',
  GAME_OVER: 'GAME_OVER',
  VICTORY: 'VICTORY',
};

export class GameEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');

    this.saveData = SaveSystem.load();
    this.state = GAME_STATES.LOADING;
    this.activeModal = null;
    this.modalReturnState = GAME_STATES.MENU;

    this.temperature = new TemperatureSystem();
    this.oreSystem = new OreSystem();
    this.cuckoo = new CuckooSystem();
    this.effects = new EffectsSystem();
    this.ui = new GameUI(this);
    this.controls = new ControlsManager(canvas, this);

    // Apply saved audio settings
    this.effects.sound.setVolume(this.saveData.settings.volume);
    this.effects.sound.setMuted(this.saveData.settings.muted);

    // Gameplay session state
    this.currentLevel = null;
    this.centrifuges = [];
    this.selectedIndex = 0;
    this.score = 0;
    this.baseScore = 0;
    this.penaltyTotal = 0;
    this.misSorts = 0;
    this.cuckooCollisions = 0;
    this.integrity = 100;
    this.elapsedTime = 0;
    this.timeRemaining = 180;
    this.warnCooldown = 0;
    this.victoryFireworkTimer = 0;

    this._rafId = null;
    this._lastTimestamp = 0;
    this._loadingProgress = 0;
  }

  startLoop() {
    if (this._rafId !== null) return;
    this._lastTimestamp = performance.now();
    this.ui.syncOverlayForState(this.state);

    const tick = (now) => {
      const rawDt = (now - this._lastTimestamp) / 1000;
      this._lastTimestamp = now;
      const dt = clamp(rawDt, 0.001, 0.05);

      this.update(dt);
      this.render(dt);
      this._rafId = requestAnimationFrame(tick);
    };
    this._rafId = requestAnimationFrame(tick);
  }

  stopLoop() {
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  setState(newState, modal = null) {
    this.state = newState;
    this.activeModal = modal;
    this.ui.syncOverlayForState(newState, modal);
  }

  openModal(modalName) {
    this.modalReturnState = this.state;
    this.activeModal = modalName;
    this.ui.syncOverlayForState(this.state, modalName);
  }

  closeModal() {
    this.activeModal = null;
    this.ui.syncOverlayForState(this.state, null);
  }

  startLevel(levelNumber) {
    const levelDef = getLevelByNumber(levelNumber);
    this.currentLevel = levelDef;
    this.restartLevel();
  }

  restartLevel() {
    if (!this.currentLevel) {
      this.currentLevel = getLevelByNumber(1);
    }
    const lvl = this.currentLevel;

    this.centrifuges = lvl.centrifuges.map((cfg) => new Centrifuge(cfg));
    this.selectedIndex = 0;
    if (this.centrifuges[0]) {
      this.centrifuges[0].selected = true;
    }

    this.oreSystem.reset();
    for (const c of this.centrifuges) {
      this.oreSystem.spawnForCentrifuge(c);
    }

    this.temperature.configure(lvl.temperature);
    this.cuckoo.configure(lvl.cuckoos);
    this.effects.resetGameplayFX();

    this.score = 0;
    this.baseScore = 0;
    this.penaltyTotal = 0;
    this.misSorts = 0;
    this.cuckooCollisions = 0;
    this.integrity = 100;
    this.elapsedTime = 0;
    this.timeRemaining = lvl.timeLimit;
    this.warnCooldown = 0;
    this.syncBonusTimer = 0;

    this.setState(GAME_STATES.PLAYING);
  }

  pauseGame() {
    if (this.state !== GAME_STATES.PLAYING) return;
    this.effects.sound.updateAmbientSpin(0, false, 0);
    this.setState(GAME_STATES.PAUSED);
  }

  resumeGame() {
    if (this.state !== GAME_STATES.PAUSED) return;
    this.setState(GAME_STATES.PLAYING);
  }

  goToMainMenu() {
    this.effects.sound.updateAmbientSpin(0, false, 0);
    this.setState(GAME_STATES.MENU);
  }

  goToLevelSelect() {
    this.effects.sound.updateAmbientSpin(0, false, 0);
    this.setState(GAME_STATES.LEVEL_SELECT);
  }

  selectCentrifuge(index) {
    if (index < 0 || index >= this.centrifuges.length) return;
    this.selectedIndex = index;
    this.centrifuges.forEach((c, i) => {
      c.selected = i === index;
    });
  }

  getSelectedCentrifuge() {
    return this.centrifuges[this.selectedIndex] || null;
  }

  toggleMute() {
    this.setMuted(!this.saveData.settings.muted);
  }

  setMuted(flag) {
    this.saveData.settings.muted = Boolean(flag);
    this.effects.sound.setMuted(this.saveData.settings.muted);
    SaveSystem.save(this.saveData);
    this.ui.syncSettingsInputs();
  }

  setVolume(val01) {
    this.saveData.settings.volume = clamp(val01, 0, 1);
    this.effects.sound.setVolume(this.saveData.settings.volume);
    SaveSystem.save(this.saveData);
  }

  setShowHints(flag) {
    this.saveData.settings.showHints = Boolean(flag);
    SaveSystem.save(this.saveData);
  }

  resetSaveProgress() {
    this.saveData = SaveSystem.reset();
    this.effects.sound.setVolume(this.saveData.settings.volume);
    this.effects.sound.setMuted(this.saveData.settings.muted);
    this.ui.updateMenuSummary();
    this.ui.syncSettingsInputs();
    this.ui.renderLevelSelect();
  }

  update(dt) {
    // Loading screen smooth transition
    if (this.state === GAME_STATES.LOADING) {
      this._loadingProgress = Math.min(100, this._loadingProgress + dt * 115);
      this.ui.setLoadingProgress(this._loadingProgress);
      if (this._loadingProgress >= 100) {
        this.setState(GAME_STATES.MENU);
      }
      this.effects.update(dt);
      return;
    }

    // Celebrate victory with periodic fireworks
    if (this.state === GAME_STATES.VICTORY) {
      this.victoryFireworkTimer += dt;
      if (this.victoryFireworkTimer >= 0.75) {
        this.victoryFireworkTimer = 0;
        this.effects.emitVictoryFireworks();
      }
      this.effects.update(dt);
      return;
    }

    // Freeze simulation completely when PAUSED or in menus/modals
    if (this.state !== GAME_STATES.PLAYING) {
      this.effects.sound.updateAmbientSpin(0, false, dt);
      if (this.state === GAME_STATES.MENU || this.state === GAME_STATES.LEVEL_SELECT) {
        this.effects.update(dt);
      }
      return;
    }

    // Active PLAYING simulation
    if (this.warnCooldown > 0) {
      this.warnCooldown = Math.max(0, this.warnCooldown - dt);
    }

    this.controls.update(dt);
    this.elapsedTime += dt;
    this.timeRemaining -= dt;

    if (this.timeRemaining <= 0) {
      this.timeRemaining = 0;
      this._triggerGameOver('The antique chronometer ran down before ore separation finished.');
      return;
    }

    // 1. Update Temperature
    const thermalEvent = this.temperature.update(dt);
    const thermalState = this.temperature.getStateSnapshot();
    if (thermalEvent.phaseChanged) {
      this.effects.sound.playThermalShift(thermalEvent.newPhase === THERMAL_PHASES.EXPANSION);
    }
    if (thermalState.enabled && thermalState.phase !== THERMAL_PHASES.STABLE && Math.random() < dt * 4.5) {
      const cSample = this.centrifuges[Math.floor(Math.random() * this.centrifuges.length)];
      if (cSample) {
        this.effects.emitThermalVapor(
          cSample.x,
          cSample.y - cSample.currentRadius * 0.85,
          thermalState.phase === THERMAL_PHASES.EXPANSION
        );
      }
    }

    // 2. Update Centrifuges & ambient hum
    let totalRPM = 0;
    for (const c of this.centrifuges) {
      c.update(dt, thermalState);
      totalRPM += c.actualRPM;
    }
    const avgRPM = this.centrifuges.length ? totalRPM / this.centrifuges.length : 0;
    this.effects.sound.updateAmbientSpin(avgRPM, true, dt);

    // 2b. Multi-node Gear Synchronization Bonus
    if (this.centrifuges.length > 1) {
      const incompleteNodes = this.centrifuges.filter((c) => !c.isComplete());
      const allOptimal =
        incompleteNodes.length > 1 &&
        incompleteNodes.every((c) => c.getSpeedStatus(thermalState) === 'OPTIMAL');
      if (allOptimal) {
        this.syncBonusTimer += dt;
        if (this.syncBonusTimer >= 3.0) {
          this.syncBonusTimer = 0;
          this.baseScore += 20;
          this.score = Math.max(0, this.baseScore - this.penaltyTotal);
          const midX = incompleteNodes.reduce((s, c) => s + c.x, 0) / incompleteNodes.length;
          const midY = incompleteNodes.reduce((s, c) => s + c.y, 0) / incompleteNodes.length;
          this.effects.sound.playSyncBonus();
          this.effects.emitSparks(midX, midY, '#fde047', 10, 85);
          this.effects.emitPopup(midX, midY - 24, '+20 GEAR SYNC!', '#fde047');
        }
      } else {
        this.syncBonusTimer = Math.max(0, this.syncBonusTimer - dt * 0.5);
      }
    }

    // 3. Update Cuckoo Weight Obstacles
    const cuckooAlerts = this.cuckoo.update(dt);
    if (cuckooAlerts.warningTriggered) {
      this.effects.sound.playCuckooWarning();
    }

    // 4. Update Ore Particles & Separation Physics
    const events = this.oreSystem.update(dt, this.centrifuges, thermalState, this.cuckoo);
    this._processOreEvents(events, thermalState);

    // 5. Update Effects
    this.effects.update(dt);

    // 6. Check Integrity Failure
    if (this.integrity <= 0) {
      this.integrity = 0;
      this._triggerGameOver('Repeated cuckoo weight collisions jammed and overloaded the centrifuge.');
      return;
    }

    // 7. Check Level Completion
    if (this.centrifuges.length > 0 && this.centrifuges.every((c) => c.isComplete())) {
      this._handleLevelComplete();
    }
  }

  _processOreEvents(events, thermalState) {
    for (const ev of events) {
      const { event, particle, centrifuge, x, y } = ev;

      if (event === 'COLLECTED_CORRECT') {
        centrifuge.collected[particle.type] += 1;
        centrifuge.triggerRingFlash(particle.ringIndex, true);
        const isOptimal = centrifuge.getSpeedStatus(thermalState) === 'OPTIMAL';
        const pts = particle.points + (isOptimal ? 25 : 0);
        this.baseScore += pts;
        this.score = Math.max(0, this.baseScore - this.penaltyTotal);

        this.effects.sound.playOreCollected(particle.ringIndex);
        this.effects.emitSparks(x, y, particle.highlight, 14, 110);
        this.effects.emitPopup(x, y - 10, `+${pts}`, '#4ade80');
      } else if (event === 'MIS_SORTED') {
        centrifuge.triggerRingFlash(ev.landedRing < 3 ? ev.landedRing : 2, false);
        this.misSorts += 1;
        const penalty = 25;
        this.penaltyTotal += penalty;
        this.score = Math.max(0, this.baseScore - this.penaltyTotal);

        if (this.warnCooldown <= 0) {
          this.effects.sound.playMisSort();
          this.warnCooldown = 0.25;
        }
        this.effects.emitSparks(x, y, '#ef4444', 10, 95);
        this.effects.emitPopup(x, y - 10, `-${penalty} MIS-SORT`, '#f87171');
      } else if (event === 'CUCKOO_COLLISION') {
        const now = this.elapsedTime;
        const lastHit = centrifuge._lastCuckooHitTime ?? -10;
        centrifuge.triggerJam(0.55);

        if (now - lastHit >= 1.1) {
          centrifuge._lastCuckooHitTime = now;
          this.cuckooCollisions += 1;
          const penalty = 35;
          this.penaltyTotal += penalty;
          this.score = Math.max(0, this.baseScore - this.penaltyTotal);
          this.integrity = Math.max(0, this.integrity - 12);

          this.effects.sound.playCollision();
          this.effects.triggerShake(7);
          this.effects.emitSparks(x, y, '#fbbf24', 18, 160);
          this.effects.emitPopup(x, y - 14, 'CUCKOO JAM! -12%', '#ef4444');
        }
      } else if (event === 'WRONG_DIRECTION') {
        if (this.warnCooldown <= 0) {
          this.effects.sound.playMisSort();
          this.effects.emitPopup(centrifuge.x, centrifuge.y - centrifuge.currentRadius - 12, 'REVERSE DIR [R]!', '#fbbf24');
          this.warnCooldown = 0.9;
        }
      }
    }
  }

  _handleLevelComplete() {
    this.effects.sound.updateAmbientSpin(0, false, 0);
    const lvl = this.currentLevel;

    const totalOres = this.centrifuges.reduce((s, c) => s + c.getTotalTargets(), 0);
    const timeBonus = Math.max(0, Math.round(this.timeRemaining * 8));
    const integrityBonus = Math.round(this.integrity * 5);
    const finalScore = Math.max(100, this.baseScore + timeBonus + integrityBonus - this.penaltyTotal);
    const accuracy = Math.round((totalOres / Math.max(1, totalOres + this.misSorts)) * 100);

    let stars = 1;
    if (accuracy >= 86 && this.cuckooCollisions <= 1 && this.elapsedTime <= lvl.targetTimeForBonus) {
      stars = 3;
    } else if (accuracy >= 68 && this.cuckooCollisions <= 3) {
      stars = 2;
    }

    // Persist progress to localStorage
    const prev = this.saveData.levels[lvl.number] || {
      completed: false,
      bestScore: 0,
      stars: 0,
      bestAccuracy: 0,
      bestTime: null,
    };
    const bestScore = Math.max(prev.bestScore || 0, finalScore);
    const bestStars = Math.max(prev.stars || 0, stars);
    const bestAccuracy = Math.max(prev.bestAccuracy || 0, accuracy);
    const runTime = Math.round(this.elapsedTime);
    const bestTime =
      typeof prev.bestTime === 'number' ? Math.min(prev.bestTime, runTime) : runTime;

    this.saveData.levels[lvl.number] = {
      completed: true,
      bestScore,
      stars: bestStars,
      bestAccuracy,
      bestTime,
    };
    this.saveData.unlockedLevel = Math.max(
      this.saveData.unlockedLevel || 1,
      Math.min(5, lvl.number + 1)
    );
    SaveSystem.save(this.saveData);

    const result = {
      levelNumber: lvl.number,
      levelTitle: lvl.title,
      baseScore: this.baseScore,
      timeBonus,
      integrityBonus,
      penaltyTotal: this.penaltyTotal,
      finalScore,
      bestScore,
      stars,
      accuracy,
      misSorts: this.misSorts,
      elapsedTime: this.elapsedTime,
    };

    if (lvl.number === 5) {
      this.effects.sound.playVictory();
      this.effects.emitVictoryFireworks();
      this.ui.showVictory(result);
      this.setState(GAME_STATES.VICTORY);
    } else {
      this.effects.sound.playLevelComplete();
      this.ui.showLevelComplete(result);
      this.setState(GAME_STATES.LEVEL_COMPLETE);
    }
  }

  _triggerGameOver(reason) {
    this.effects.sound.updateAmbientSpin(0, false, 0);
    this.effects.sound.playGameOver();

    const collected = this.centrifuges.reduce((s, c) => s + c.getTotalCollected(), 0);
    const total = this.centrifuges.reduce((s, c) => s + c.getTotalTargets(), 0);

    this.ui.showGameOver(reason, {
      levelNumber: this.currentLevel.number,
      levelTitle: this.currentLevel.title,
      collected,
      total,
      score: this.score,
    });
    this.setState(GAME_STATES.GAME_OVER);
  }

  render(dt) {
    this.ui.renderCanvas(this.ctx, dt);
  }
}
