/**
 * ui.js
 * Clockmaker Attic 2D Canvas renderer, real-time brass HUD,
 * DOM screen/modal management, and localStorage SaveSystem.
 */

import { clamp, RING_BOUNDS } from './physics.js';
import { ORE_TYPES, ORE_ORDER } from './oreSystem.js';
import { MIN_RPM, MAX_RPM } from './centrifuge.js';
import { CUCKOO_STATE } from './cuckoo.js';
import { THERMAL_PHASES } from './temperature.js';
import { HUD_LAYOUT } from './controls.js';
import { LEVELS } from './levels.js';

const SAVE_KEY = 'g1161_cuckoo_centrifuge_save_v1';

export class SaveSystem {
  static getDefaultSave() {
    return {
      unlockedLevel: 1,
      levels: {}, // { [num]: { completed: bool, bestScore: number, stars: number } }
      settings: {
        volume: 0.75,
        muted: false,
        showHints: true,
      },
    };
  }

  static load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return SaveSystem.getDefaultSave();
      const parsed = JSON.parse(raw);
      return {
        unlockedLevel: clamp(parsed.unlockedLevel || 1, 1, 5),
        levels: parsed.levels || {},
        settings: {
          volume: parsed.settings?.volume ?? 0.75,
          muted: Boolean(parsed.settings?.muted),
          showHints: parsed.settings?.showHints ?? true,
        },
      };
    } catch {
      return SaveSystem.getDefaultSave();
    }
  }

  static save(data) {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }

  static reset() {
    const fresh = SaveSystem.getDefaultSave();
    SaveSystem.save(fresh);
    return fresh;
  }
}

export class GameUI {
  constructor(engine) {
    this.engine = engine;
    this.bgTime = 0;
    this.elements = {
      loadingOverlay: document.getElementById('loadingOverlay'),
      loadingProgressBar: document.getElementById('loadingProgressBar'),
      menuOverlay: document.getElementById('menuOverlay'),
      menuSaveSummary: document.getElementById('menuSaveSummary'),
      levelSelectOverlay: document.getElementById('levelSelectOverlay'),
      levelGrid: document.getElementById('levelGrid'),
      howToPlayOverlay: document.getElementById('howToPlayOverlay'),
      settingsOverlay: document.getElementById('settingsOverlay'),
      creditsOverlay: document.getElementById('creditsOverlay'),
      pauseOverlay: document.getElementById('pauseOverlay'),
      levelCompleteOverlay: document.getElementById('levelCompleteOverlay'),
      completeLevelLabel: document.getElementById('completeLevelLabel'),
      completeStars: document.getElementById('completeStars'),
      completeScoreBreakdown: document.getElementById('completeScoreBreakdown'),
      gameOverOverlay: document.getElementById('gameOverOverlay'),
      gameOverReason: document.getElementById('gameOverReason'),
      gameOverStats: document.getElementById('gameOverStats'),
      victoryOverlay: document.getElementById('victoryOverlay'),
      victoryStars: document.getElementById('victoryStars'),
      victoryStats: document.getElementById('victoryStats'),
      volumeSlider: document.getElementById('volumeSlider'),
      volumeValueLabel: document.getElementById('volumeValueLabel'),
      muteCheckbox: document.getElementById('muteCheckbox'),
      tutorialHintsCheckbox: document.getElementById('tutorialHintsCheckbox'),
      srStatus: document.getElementById('srStatus'),
    };
    this.activeModal = null;
  }

  announceStatus(message) {
    if (this.elements.srStatus) {
      this.elements.srStatus.textContent = message;
    }
  }

  setLoadingProgress(pct) {
    if (this.elements.loadingProgressBar) {
      this.elements.loadingProgressBar.style.width = `${clamp(pct, 0, 100)}%`;
    }
  }

  hideAllOverlays() {
    const overlays = [
      'loadingOverlay',
      'menuOverlay',
      'levelSelectOverlay',
      'howToPlayOverlay',
      'settingsOverlay',
      'creditsOverlay',
      'pauseOverlay',
      'levelCompleteOverlay',
      'gameOverOverlay',
      'victoryOverlay',
    ];
    for (const key of overlays) {
      this.elements[key]?.classList.remove('active');
    }
  }

  syncOverlayForState(state, modal = null) {
    this.activeModal = modal;
    this.hideAllOverlays();

    if (state === 'LOADING') {
      this.elements.loadingOverlay?.classList.add('active');
      return;
    }

    if (modal === 'HOW_TO_PLAY') {
      this.elements.howToPlayOverlay?.classList.add('active');
      return;
    }
    if (modal === 'SETTINGS') {
      this.syncSettingsInputs();
      this.elements.settingsOverlay?.classList.add('active');
      return;
    }
    if (modal === 'CREDITS') {
      this.elements.creditsOverlay?.classList.add('active');
      return;
    }

    switch (state) {
      case 'MENU':
        this.updateMenuSummary();
        this.elements.menuOverlay?.classList.add('active');
        this.announceStatus('Main menu.');
        break;
      case 'LEVEL_SELECT':
        this.renderLevelSelect();
        this.elements.levelSelectOverlay?.classList.add('active');
        this.announceStatus('Level selection.');
        break;
      case 'PAUSED':
        this.elements.pauseOverlay?.classList.add('active');
        this.announceStatus('Game paused.');
        break;
      case 'LEVEL_COMPLETE':
        this.elements.levelCompleteOverlay?.classList.add('active');
        this.announceStatus('Stage separation complete.');
        break;
      case 'GAME_OVER':
        this.elements.gameOverOverlay?.classList.add('active');
        this.announceStatus('Game over.');
        break;
      case 'VICTORY':
        this.elements.victoryOverlay?.classList.add('active');
        this.announceStatus('All five stages complete! Victory!');
        break;
      case 'PLAYING':
      default:
        if (this.engine.currentLevel) {
          this.announceStatus(
            `Playing Stage ${this.engine.currentLevel.number}: ${this.engine.currentLevel.title}`
          );
        }
        break;
    }
  }

  updateMenuSummary() {
    const save = this.engine.saveData;
    const unlocked = save.unlockedLevel || 1;
    const totalStars = Object.values(save.levels || {}).reduce((acc, l) => acc + (l.stars || 0), 0);
    if (this.elements.menuSaveSummary) {
      this.elements.menuSaveSummary.textContent = `Progress: ${unlocked}/5 Stages Unlocked • ${totalStars}/15 ★`;
    }
  }

  syncSettingsInputs() {
    const settings = this.engine.saveData.settings;
    if (this.elements.volumeSlider) {
      this.elements.volumeSlider.value = Math.round(settings.volume * 100);
    }
    if (this.elements.volumeValueLabel) {
      this.elements.volumeValueLabel.textContent = `${Math.round(settings.volume * 100)}%`;
    }
    if (this.elements.muteCheckbox) {
      this.elements.muteCheckbox.checked = Boolean(settings.muted);
    }
    if (this.elements.tutorialHintsCheckbox) {
      this.elements.tutorialHintsCheckbox.checked = Boolean(settings.showHints);
    }
  }

  renderLevelSelect() {
    const grid = this.elements.levelGrid;
    if (!grid) return;
    const save = this.engine.saveData;
    grid.innerHTML = '';

    for (const lvl of LEVELS) {
      const unlocked = lvl.number <= (save.unlockedLevel || 1);
      const record = save.levels[lvl.number] || { completed: false, bestScore: 0, stars: 0 };
      const card = document.createElement('div');
      card.className = `level-card ${unlocked ? 'unlocked' : 'locked'}`;

      const starsStr = '★'.repeat(record.stars || 0) + '☆'.repeat(3 - (record.stars || 0));
      const perfDetail = record.completed
        ? `Best: ${record.bestScore || 0}${
            typeof record.bestTime === 'number' ? ` • ${record.bestTime}s` : ''
          }`
        : `Best: ${record.bestScore || 0}`;
      card.innerHTML = `
        <div>
          <div class="level-card-top">
            <span class="level-num">STAGE 0${lvl.number}</span>
            <span class="diff-badge ${lvl.difficultyClass}">${lvl.difficulty}</span>
          </div>
          <h3 class="level-title">${lvl.title}</h3>
          <p class="level-desc">${lvl.description}</p>
        </div>
        <div>
          <div class="level-meta">
            <span class="stars-inline" title="Earned Stars">${starsStr}</span>
            <span>${perfDetail}</span>
          </div>
          <div style="margin-top:10px; display:flex; justify-content:space-between; align-items:center;">
            ${
              record.completed
                ? '<span class="completed-pill">✓ COMPLETED</span>'
                : unlocked
                ? '<span class="muted-text">Ready</span>'
                : '<span class="muted-text">🔒 Locked</span>'
            }
            <button class="brass-btn small ${unlocked ? 'primary' : ''}" data-level="${lvl.number}" ${
              unlocked ? '' : 'disabled'
            }>
              ${unlocked ? (record.completed ? 'Replay' : 'Play') : 'Locked'}
            </button>
          </div>
        </div>
      `;

      const btn = card.querySelector('button[data-level]');
      if (btn && unlocked) {
        btn.addEventListener('click', () => {
          this.engine.effects.sound.playClick();
          this.engine.startLevel(lvl.number);
        });
      }
      grid.appendChild(card);
    }
  }

  showLevelComplete(result) {
    const starsStr = '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars);
    if (this.elements.completeLevelLabel) {
      this.elements.completeLevelLabel.textContent = `STAGE ${result.levelNumber}: ${result.levelTitle.toUpperCase()}`;
    }
    if (this.elements.completeStars) {
      this.elements.completeStars.textContent = starsStr;
    }
    if (this.elements.completeScoreBreakdown) {
      this.elements.completeScoreBreakdown.innerHTML = `
        <div class="score-row"><span>Ore Separation Points</span><span class="mono">+${result.baseScore}</span></div>
        <div class="score-row"><span>Speed &amp; Time Bonus</span><span class="mono">+${result.timeBonus}</span></div>
        <div class="score-row"><span>Integrity &amp; Hazard Bonus</span><span class="mono">+${result.integrityBonus}</span></div>
        <div class="score-row"><span>Mis-sort / Collision Penalties</span><span class="mono">-${result.penaltyTotal}</span></div>
        <div class="score-row"><span>Accuracy (${result.misSorts} mis-sorts)</span><span class="mono">${result.accuracy}%</span></div>
        <div class="score-row total"><span>FINAL SCORE (Best: ${result.bestScore})</span><span class="mono">${result.finalScore}</span></div>
      `;
    }
  }

  showGameOver(reason, stats) {
    if (this.elements.gameOverReason) {
      this.elements.gameOverReason.textContent = reason;
    }
    if (this.elements.gameOverStats) {
      this.elements.gameOverStats.innerHTML = `
        <div class="score-row"><span>Stage</span><span class="mono">0${stats.levelNumber} — ${stats.levelTitle}</span></div>
        <div class="score-row"><span>Ores Separated</span><span class="mono">${stats.collected} / ${stats.total}</span></div>
        <div class="score-row"><span>Attempt Score</span><span class="mono">${stats.score}</span></div>
      `;
    }
  }

  showVictory(result) {
    const starsStr = '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars);
    const totalStars = Object.values(this.engine.saveData.levels || {}).reduce(
      (sum, rec) => sum + (rec.stars || 0),
      0
    );
    const totalBest = Object.values(this.engine.saveData.levels || {}).reduce(
      (sum, rec) => sum + (rec.bestScore || 0),
      0
    );
    if (this.elements.victoryStars) {
      this.elements.victoryStars.textContent = starsStr;
    }
    if (this.elements.victoryStats) {
      this.elements.victoryStats.innerHTML = `
        <div class="score-row"><span>Stage 5 Score</span><span class="mono">${result.finalScore}</span></div>
        <div class="score-row"><span>Completion Time</span><span class="mono">${Math.round(result.elapsedTime)}s</span></div>
        <div class="score-row"><span>Total Workshop Stars</span><span class="mono">${totalStars} / 15 ★</span></div>
        <div class="score-row total"><span>Campaign Combined Best</span><span class="mono">${totalBest}</span></div>
      `;
    }
  }

  // ==================== 2D CANVAS RENDERING ====================

  renderCanvas(ctx, dt) {
    this.bgTime += dt;
    ctx.save();

    // Screen micro-shake on collisions
    const shake = this.engine.effects.screenShake;
    if (shake > 0.2) {
      const sx = (Math.random() - 0.5) * shake * 1.4;
      const sy = (Math.random() - 0.5) * shake * 1.4;
      ctx.translate(sx, sy);
    }

    this._renderClockmakerAttic(ctx);

    if (this.engine.state !== 'MENU' && this.engine.state !== 'LOADING' && this.engine.state !== 'LEVEL_SELECT') {
      this._renderMechanicalConnections(ctx);
      this._renderAuxiliaryNodes(ctx);
      this._renderCentrifuges(ctx);
      this._renderOreParticles(ctx);
      this._renderCuckoos(ctx);
      this.engine.effects.render(ctx);
      this._renderTopHUD(ctx);
      this._renderTutorialAndBanners(ctx);
      this._renderBottomDeckHUD(ctx);
    } else {
      // Ambient showcase gears/pendulums behind menu
      this._renderMenuBackdropMachinery(ctx);
      this.engine.effects.render(ctx);
    }

    ctx.restore();
  }

  _renderClockmakerAttic(ctx) {
    // Rich dark wooden attic gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, 720);
    bgGrad.addColorStop(0, '#130b06');
    bgGrad.addColorStop(0.5, '#22140c');
    bgGrad.addColorStop(1, '#110905');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 1280, 720);

    // Timber planks & rafters
    ctx.strokeStyle = 'rgba(10, 5, 2, 0.45)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= 1280; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 720);
      ctx.stroke();
    }

    // Slanted attic ceiling beams
    ctx.fillStyle = '#190e07';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(290, 0);
    ctx.lineTo(0, 180);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(1280, 0);
    ctx.lineTo(990, 0);
    ctx.lineTo(1280, 180);
    ctx.closePath();
    ctx.fill();

    // Warm amber gaslight glow pools
    const glow1 = ctx.createRadialGradient(640, 290, 40, 640, 320, 520);
    glow1.addColorStop(0, 'rgba(245, 158, 11, 0.14)');
    glow1.addColorStop(0.6, 'rgba(180, 83, 9, 0.06)');
    glow1.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, 1280, 720);

    // Thermal ambiance tint in thermal levels
    const thermal = this.engine.temperature.getStateSnapshot();
    if (thermal.enabled) {
      if (thermal.phase === THERMAL_PHASES.EXPANSION) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.06)';
        ctx.fillRect(0, 76, 1280, 514);
      } else if (thermal.phase === THERMAL_PHASES.CONTRACTION) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.06)';
        ctx.fillRect(0, 76, 1280, 514);
      }
    }

    // Large antique wall clock centered in background
    this._drawAntiqueWallClock(ctx, 640, 295, 138);

    // Hanging background pendulums left & right
    this._drawHangingPendulum(ctx, 115, 76, 220, Math.sin(this.bgTime * 1.65) * 0.22);
    this._drawHangingPendulum(ctx, 1165, 76, 220, Math.sin(this.bgTime * 1.65 + 1.2) * 0.22);

    // Background rotating brass gear clusters
    this._drawGear(ctx, 155, 495, 58, 14, this.bgTime * 0.35, 'rgba(148, 102, 34, 0.36)');
    this._drawGear(ctx, 232, 540, 36, 10, -this.bgTime * 0.56, 'rgba(184, 107, 53, 0.32)');
    this._drawGear(ctx, 1125, 495, 58, 14, -this.bgTime * 0.35, 'rgba(148, 102, 34, 0.36)');
    this._drawGear(ctx, 1048, 540, 36, 10, this.bgTime * 0.56, 'rgba(184, 107, 53, 0.32)');

    // Vertical brass-and-glass thermometer mounted on right attic wall
    this._drawAtticThermometer(ctx, thermal);

    // Workbench horizontal shelf line
    ctx.fillStyle = '#25150c';
    ctx.fillRect(0, 558, 1280, 34);
    ctx.strokeStyle = 'rgba(197, 143, 54, 0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 558);
    ctx.lineTo(1280, 558);
    ctx.stroke();
  }

  _drawAtticThermometer(ctx, thermal) {
    const tx = 1238;
    const topY = 175;
    const tubeH = 185;
    const norm = this.engine.temperature.getNormalizedTemp();
    const mercuryColor =
      thermal.phase === THERMAL_PHASES.EXPANSION
        ? '#f97316'
        : thermal.phase === THERMAL_PHASES.CONTRACTION
        ? '#38bdf8'
        : '#fbbf24';

    ctx.save();
    // Brass wall plate
    ctx.fillStyle = 'rgba(34, 20, 11, 0.88)';
    ctx.strokeStyle = '#9a7130';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(tx - 16, topY - 16, 32, tubeH + 54, 10);
    ctx.fill();
    ctx.stroke();

    // Glass tube
    ctx.fillStyle = '#0e0805';
    ctx.beginPath();
    ctx.roundRect(tx - 5, topY, 10, tubeH, 5);
    ctx.fill();

    // Mercury level
    const fillH = Math.max(12, norm * (tubeH - 8));
    ctx.fillStyle = mercuryColor;
    ctx.shadowColor = mercuryColor;
    ctx.shadowBlur = thermal.enabled ? 8 : 3;
    ctx.beginPath();
    ctx.roundRect(tx - 3.5, topY + tubeH - fillH, 7, fillH + 4, 3);
    ctx.fill();

    // Bulb
    ctx.beginPath();
    ctx.arc(tx, topY + tubeH + 12, 11, 0, Math.PI * 2);
    ctx.fill();

    // Degree tick marks
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(245, 233, 207, 0.45)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 5; i++) {
      const yy = topY + (i / 5) * (tubeH - 10) + 5;
      ctx.beginPath();
      ctx.moveTo(tx - 10, yy);
      ctx.lineTo(tx - 6, yy);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawAntiqueWallClock(ctx, cx, cy, r) {
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = '#c58f36';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#1b110a';
    ctx.fill();

    // Hour ticks
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 16), cy + Math.sin(a) * (r - 16));
      ctx.lineTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5));
      ctx.lineWidth = i % 3 === 0 ? 4 : 2;
      ctx.stroke();
    }

    // Animated clock hands
    const minAngle = this.bgTime * 0.12 - Math.PI / 2;
    const hrAngle = this.bgTime * 0.02 - Math.PI / 2;
    ctx.strokeStyle = '#f0c469';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(hrAngle) * (r * 0.52), cy + Math.sin(hrAngle) * (r * 0.52));
    ctx.stroke();

    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(minAngle) * (r * 0.78), cy + Math.sin(minAngle) * (r * 0.78));
    ctx.stroke();
    ctx.restore();
  }

  _drawHangingPendulum(ctx, px, py, length, angle) {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.globalAlpha = 0.5;
    // Shadow
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(4, 0);
    ctx.lineTo(4, length);
    ctx.stroke();
    // Brass rod
    ctx.strokeStyle = '#b4802f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, length);
    ctx.stroke();
    // Bob
    const grad = ctx.createRadialGradient(-4, length - 4, 2, 0, length, 20);
    grad.addColorStop(0, '#fde047');
    grad.addColorStop(1, '#7a5218');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, length, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawGear(ctx, gx, gy, radius, teeth, angle, color) {
    ctx.save();
    ctx.translate(gx, gy);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;

    ctx.beginPath();
    const outer = radius + 6;
    const inner = radius - 3;
    for (let i = 0; i < teeth * 2; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const a = (i / (teeth * 2)) * Math.PI * 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#160d07';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _renderMenuBackdropMachinery(ctx) {
    this._drawGear(ctx, 640, 360, 120, 18, this.bgTime * 0.25, 'rgba(197, 143, 54, 0.22)');
    this._drawGear(ctx, 455, 360, 74, 12, -this.bgTime * 0.41, 'rgba(217, 119, 54, 0.2)');
    this._drawGear(ctx, 825, 360, 74, 12, -this.bgTime * 0.41, 'rgba(217, 119, 54, 0.2)');
  }

  _renderMechanicalConnections(ctx) {
    const centrifuges = this.engine.centrifuges;
    const drawnPairs = new Set();

    // Pipe connections between centrifuges
    for (const c of centrifuges) {
      for (const targetId of c.connectedNodes) {
        const other = centrifuges.find((n) => n.id === targetId);
        if (!other) continue;
        const pairKey = [c.id, other.id].sort().join('--');
        if (drawnPairs.has(pairKey)) continue;
        drawnPairs.add(pairKey);

        this._drawBrassPipe(ctx, c.x, c.y, other.x, other.y, c.isRunning && other.isRunning);
        // Meshing coupler gear halfway between nodes
        const mx = (c.x + other.x) * 0.5;
        const my = (c.y + other.y) * 0.5;
        const spin = (c.angle - other.angle) * 0.5;
        this._drawGear(ctx, mx, my, 24, 10, spin, '#8e6223');
      }
    }

    // Auxiliary manifold connections (Levels 1 & 2)
    const aux = this.engine.currentLevel?.auxiliaryNodes || [];
    for (const node of aux) {
      const target = centrifuges.find((n) => n.id === node.connectedTo);
      if (target) {
        this._drawBrassPipe(ctx, node.x, node.y, target.x, target.y, target.isRunning);
      }
    }
  }

  _drawBrassPipe(ctx, x1, y1, x2, y2, active) {
    ctx.save();
    ctx.strokeStyle = '#3b2414';
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = active ? '#c58f36' : '#6e4a1b';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    if (active) {
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.55)';
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 14]);
      ctx.lineDashOffset = -this.bgTime * 48;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _renderAuxiliaryNodes(ctx) {
    const aux = this.engine.currentLevel?.auxiliaryNodes || [];
    for (const node of aux) {
      ctx.save();
      ctx.translate(node.x, node.y);
      this._drawGear(ctx, 0, 0, 34, 10, this.bgTime * 0.7, '#7a5218');
      ctx.fillStyle = '#26170d';
      ctx.strokeStyle = '#c58f36';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f5e9cf';
      ctx.font = '600 12px "Cinzel", serif';
      ctx.textAlign = 'center';
      ctx.fillText(node.label, 0, 44);
      ctx.restore();
    }
  }

  _renderCentrifuges(ctx) {
    const thermal = this.engine.temperature.getStateSnapshot();

    for (let idx = 0; idx < this.engine.centrifuges.length; idx++) {
      const c = this.engine.centrifuges[idx];
      const rings = c.getRingGeometry();
      const status = c.getSpeedStatus(thermal);

      ctx.save();

      // Selection halo
      if (c.selected) {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.currentRadius * 2.18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Draw outer collector rings from outermost (Gold) to innermost (Copper)
      const ringColors = [
        { fill: 'rgba(224, 122, 60, 0.14)', border: '#d97736', label: 'Cu' },
        { fill: 'rgba(203, 213, 225, 0.14)', border: '#94a3b8', label: 'Ag' },
        { fill: 'rgba(251, 191, 36, 0.14)', border: '#eab308', label: 'Au' },
      ];

      for (let r = 2; r >= 0; r--) {
        const rg = rings[r];
        const rc = ringColors[r];
        const flash = c.ringFlash[r];

        ctx.beginPath();
        ctx.arc(c.x, c.y, rg.outerR, 0, Math.PI * 2);
        ctx.arc(c.x, c.y, rg.innerR, 0, Math.PI * 2, true);
        ctx.fillStyle =
          flash > 0
            ? `rgba(34, 197, 94, ${0.18 + flash * 0.32})`
            : flash < 0
            ? `rgba(239, 68, 68, ${0.2 + Math.abs(flash) * 0.35})`
            : rc.fill;
        ctx.fill();

        ctx.strokeStyle = flash < 0 ? '#ef4444' : rc.border;
        ctx.lineWidth = flash !== 0 ? 3 : 1.8;
        ctx.beginPath();
        ctx.arc(c.x, c.y, rg.outerR, 0, Math.PI * 2);
        ctx.stroke();

        // Calibration notches orbiting gently on collector ring dividers
        ctx.save();
        ctx.strokeStyle = rc.border;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 1.5;
        const tickOffset = this.bgTime * 0.25 * (r % 2 === 0 ? 1 : -1);
        for (let t = 0; t < 8; t++) {
          const ta = tickOffset + (t / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(c.x + Math.cos(ta) * (rg.outerR - 4), c.y + Math.sin(ta) * (rg.outerR - 4));
          ctx.lineTo(c.x + Math.cos(ta) * rg.outerR, c.y + Math.sin(ta) * rg.outerR);
          ctx.stroke();
        }
        ctx.restore();

        // Subtle ring element badge at bottom of each collector band
        ctx.fillStyle = rc.border;
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(rc.label, c.x, c.y + rg.centerR + 3);
      }

      // Cuckoo danger zone sectors drawn on collector perimeter
      for (const w of this.engine.cuckoo.weights) {
        if (w.centrifugeId !== c.id) continue;
        if (w.state === CUCKOO_STATE.CLEAR) continue;
        ctx.save();
        ctx.beginPath();
        ctx.arc(
          c.x,
          c.y,
          c.currentRadius * 1.55,
          w.blockedAngleCenter - w.blockedHalfArc,
          w.blockedAngleCenter + w.blockedHalfArc
        );
        ctx.strokeStyle =
          w.state === CUCKOO_STATE.BLOCKING
            ? 'rgba(239, 68, 68, 0.8)'
            : 'rgba(245, 158, 11, 0.55)';
        ctx.lineWidth = c.currentRadius * 0.95;
        ctx.stroke();
        ctx.restore();
      }

      // Rotating Density Drum
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.angle);

      // Outer drum rim
      const drumGrad = ctx.createRadialGradient(0, 0, 6, 0, 0, c.currentRadius);
      drumGrad.addColorStop(0, '#3a2315');
      drumGrad.addColorStop(0.75, '#25150c');
      drumGrad.addColorStop(1, '#58371c');
      ctx.fillStyle = drumGrad;
      ctx.beginPath();
      ctx.arc(0, 0, c.currentRadius, 0, Math.PI * 2);
      ctx.fill();

      // Status-colored rim glow
      ctx.strokeStyle =
        status === 'OPTIMAL'
          ? '#22c55e'
          : status === 'WRONG_DIR' || status === 'JAMMED'
          ? '#ef4444'
          : status === 'TOO_FAST'
          ? '#f97316'
          : '#d4a24c';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Rotating internal baffles / spokes (clearly show angular velocity!)
      ctx.strokeStyle = 'rgba(212, 162, 76, 0.5)';
      ctx.lineWidth = 3;
      for (let s = 0; s < 6; s++) {
        const a = (s / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 12, Math.sin(a) * 12);
        ctx.lineTo(Math.cos(a) * (c.currentRadius - 4), Math.sin(a) * (c.currentRadius - 4));
        ctx.stroke();
      }

      // Direction arrow notch on drum rim
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(c.currentRadius - 7, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Central rotating shaft
      ctx.fillStyle = '#d4a24c';
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2b180a';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      // Pendulum-chime underneath the centrifuge
      const pendSwing = Math.sin(c.pendulumPhase) * (c.isRunning ? 0.35 : 0.1);
      ctx.save();
      ctx.translate(c.x, c.y + c.currentRadius * 2.05);
      ctx.rotate(pendSwing);
      ctx.strokeStyle = '#c58f36';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, 26);
      ctx.stroke();
      ctx.fillStyle = c.chimePulse > 0 ? '#fde047' : '#d4a24c';
      ctx.beginPath();
      ctx.arc(0, 28, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Labels & live readout above centrifuge
      ctx.textAlign = 'center';
      ctx.fillStyle = c.selected ? '#fde047' : '#f5e9cf';
      ctx.font = '700 13px "Cinzel", serif';
      ctx.fillText(`${idx + 1}. ${c.label}`, c.x, c.y - c.currentRadius * 2.15 - 14);

      const statusColor =
        status === 'OPTIMAL'
          ? '#4ade80'
          : status === 'IDLE'
          ? '#cbd5e1'
          : status === 'TOO_SLOW'
          ? '#fbbf24'
          : '#f87171';
      ctx.fillStyle = statusColor;
      ctx.font = '700 11px "JetBrains Mono", monospace';
      const dirTxt = c.direction === 1 ? 'CW' : 'CCW';
      ctx.fillText(
        `${Math.round(c.actualRPM)} RPM (${dirTxt}) • ${status.replace('_', ' ')}`,
        c.x,
        c.y - c.currentRadius * 2.15 + 2
      );

      ctx.restore();
    }
  }

  _renderOreParticles(ctx) {
    for (const p of this.engine.oreSystem.particles) {
      // Motion trail during radial separation or rebound
      if (p.trail && p.trail.length > 1) {
        ctx.save();
        for (let i = 0; i < p.trail.length - 1; i++) {
          const pt = p.trail[i];
          const alpha = ((i + 1) / p.trail.length) * 0.35;
          ctx.fillStyle = p.status === 'REBOUNDING' ? `rgba(239, 68, 68, ${alpha})` : p.highlight;
          ctx.globalAlpha = p.status === 'REBOUNDING' ? 1 : alpha;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, p.radius * (0.35 + (i / p.trail.length) * 0.45), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);

      // Glow when actively separating or collected
      if (p.status === 'SEPARATING' || p.status === 'COLLECTED') {
        ctx.shadowColor = p.highlight;
        ctx.shadowBlur = p.status === 'COLLECTED' ? 8 : 12;
      }

      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.status === 'REBOUNDING' ? '#ef4444' : p.stroke;
      ctx.lineWidth = 1.6;

      // Distinct silhouettes by ore type: Cu = hex/round, Ag = diamond, Au = octagon nugget
      ctx.beginPath();
      if (p.type === 'copper') {
        ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      } else if (p.type === 'silver') {
        ctx.moveTo(0, -p.radius * 1.15);
        ctx.lineTo(p.radius * 1.05, 0);
        ctx.lineTo(0, p.radius * 1.15);
        ctx.lineTo(-p.radius * 1.05, 0);
        ctx.closePath();
      } else {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const rr = i % 2 === 0 ? p.radius * 1.12 : p.radius * 0.92;
          if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();

      // Clear element symbol label on each particle
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#1b0f07';
      ctx.font = '700 8px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.symbol, 0, 0.5);
      ctx.restore();
    }
  }

  _renderCuckoos(ctx) {
    for (const w of this.engine.cuckoo.weights) {
      ctx.save();

      // Cuckoo clock wooden housing
      const mx = w.mountX;
      const my = w.mountY;
      ctx.fillStyle = '#3b2112';
      ctx.strokeStyle = w.state === CUCKOO_STATE.BLOCKING ? '#ef4444' : '#c58f36';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(mx - 28, my + 24);
      ctx.lineTo(mx - 28, my - 10);
      ctx.lineTo(mx, my - 30);
      ctx.lineTo(mx + 28, my - 10);
      ctx.lineTo(mx + 28, my + 24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Little clock dial on housing + live countdown progress arc
      const cycleInfo = w.getCycleProgress();
      ctx.fillStyle = '#f5e9cf';
      ctx.beginPath();
      ctx.arc(mx, my + 8, 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle =
        w.state === CUCKOO_STATE.BLOCKING
          ? '#ef4444'
          : w.state === CUCKOO_STATE.WARNING
          ? '#f59e0b'
          : '#22c55e';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(
        mx,
        my + 8,
        12.5,
        -Math.PI / 2,
        -Math.PI / 2 + cycleInfo.clearRatio * Math.PI * 2
      );
      ctx.stroke();

      // Rotating clock hand on dial
      const dialAngle = -Math.PI / 2 + cycleInfo.totalRatio * Math.PI * 2;
      ctx.strokeStyle = '#1b0f07';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(mx, my + 8);
      ctx.lineTo(mx + Math.cos(dialAngle) * 7.5, my + 8 + Math.sin(dialAngle) * 7.5);
      ctx.stroke();

      // Cuckoo bird peeking out on WARNING or BLOCKING
      if (w.birdPeek > 0.05) {
        ctx.fillStyle = w.state === CUCKOO_STATE.BLOCKING ? '#ef4444' : '#fbbf24';
        ctx.beginPath();
        ctx.arc(mx + w.birdPeek * 18, my - 8, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.moveTo(mx + w.birdPeek * 18 + 5, my - 10);
        ctx.lineTo(mx + w.birdPeek * 18 + 12, my - 8);
        ctx.lineTo(mx + w.birdPeek * 18 + 5, my - 6);
        ctx.closePath();
        ctx.fill();
      }

      // Chain / rod connecting mount to swinging weight
      ctx.strokeStyle = '#9a7130';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(mx, my + 24);
      ctx.lineTo(w.currentX, w.currentY);
      ctx.stroke();

      // Heavy Brass Pine-Cone / Bell Cuckoo Weight
      ctx.translate(w.currentX, w.currentY);
      ctx.rotate(w.swingAngle);
      ctx.fillStyle =
        w.hitFlash > 0
          ? '#ffffff'
          : w.state === CUCKOO_STATE.BLOCKING
          ? '#ef4444'
          : w.state === CUCKOO_STATE.WARNING
          ? '#f59e0b'
          : '#b4802f';
      ctx.strokeStyle = '#29170a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-12, -16);
      ctx.lineTo(12, -16);
      ctx.lineTo(16, 12);
      ctx.lineTo(0, 24);
      ctx.lineTo(-16, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }
  }

  _drawBrassPanel(ctx, x, y, w, h, borderColor = '#c58f36') {
    ctx.save();
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, 'rgba(42, 25, 14, 0.94)');
    grad.addColorStop(1, 'rgba(20, 12, 7, 0.96)');
    ctx.fillStyle = grad;
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  _drawHudButton(ctx, rect, label, active = false, danger = false) {
    ctx.save();
    ctx.fillStyle = danger
      ? '#6b1d1d'
      : active
      ? '#d4a24c'
      : '#342013';
    ctx.strokeStyle = active ? '#fde68a' : '#c58f36';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = active ? '#1b0f07' : '#f5e9cf';
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, rect.x + rect.w * 0.5, rect.y + rect.h * 0.5 + 1);
    ctx.restore();
  }

  _renderTopHUD(ctx) {
    const lvl = this.engine.currentLevel;
    const thermal = this.engine.temperature.getStateSnapshot();
    const cuckooStatus = this.engine.cuckoo.getActiveStatusText();

    // Top bar backing
    this._drawBrassPanel(ctx, 16, 10, 1248, 56);

    // 1. Level info
    ctx.fillStyle = '#f0c469';
    ctx.font = '700 15px "Cinzel", serif';
    ctx.textAlign = 'left';
    ctx.fillText(`STAGE 0${lvl.number}: ${lvl.title.toUpperCase()}`, 30, 33);

    const active = this.engine.getSelectedCentrifuge();
    ctx.fillStyle = '#c8b694';
    ctx.font = '500 11px "Inter", sans-serif';
    ctx.fillText(
      `Active Node: ${active ? active.label : '-'} • Integrity: ${Math.round(this.engine.integrity)}%`,
      30,
      52
    );

    // 2. Timer & Score
    const timeLeft = Math.max(0, Math.ceil(this.engine.timeRemaining));
    const mins = Math.floor(timeLeft / 60);
    const secs = String(timeLeft % 60).padStart(2, '0');
    ctx.textAlign = 'center';
    ctx.fillStyle = timeLeft <= 25 ? '#f87171' : '#f5e9cf';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText(`⏱ ${mins}:${secs}`, 445, 38);

    ctx.fillStyle = '#fde047';
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.fillText(`SCORE ${this.engine.score}`, 585, 38);

    // 3. Temperature Gauge
    const tempColor =
      thermal.phase === THERMAL_PHASES.EXPANSION
        ? '#f97316'
        : thermal.phase === THERMAL_PHASES.CONTRACTION
        ? '#38bdf8'
        : '#86efac';
    ctx.fillStyle = tempColor;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillText(`${Math.round(thermal.currentTemp)}°C`, 718, 31);
    const radiusDeltaPct = Math.round((thermal.radiusMultiplier - 1) * 100);
    const shiftLabel = thermal.enabled
      ? `${thermal.phase} (${radiusDeltaPct >= 0 ? '+' : ''}${radiusDeltaPct}% R)`
      : 'STABLE (0% R)';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillText(shiftLabel, 718, 49);

    // 4. Cuckoo Weight Warning Pill
    const hasCuckoo = this.engine.cuckoo.weights.length > 0;
    const isWarn = cuckooStatus.includes('WARNING');
    const isBlock = cuckooStatus.includes('BLOCKED');
    ctx.fillStyle = isBlock ? '#ef4444' : isWarn ? '#fbbf24' : '#94a3b8';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillText(hasCuckoo ? cuckooStatus : 'NO CUCKOO HAZARDS', 935, 38);

    // 5. Top-right Quick Buttons (Pause, Restart, Mute)
    this._drawHudButton(ctx, HUD_LAYOUT.pauseBtn, '⏸');
    this._drawHudButton(ctx, HUD_LAYOUT.restartBtn, '↻');
    this._drawHudButton(ctx, HUD_LAYOUT.muteBtn, this.engine.effects.sound.muted ? '🔇' : '🔊');

    // Compact collector ring clarity legend under left top bar
    ctx.save();
    this._drawBrassPanel(ctx, 16, 74, 178, 72, 'rgba(197, 143, 54, 0.5)');
    ctx.textAlign = 'left';
    ctx.font = '700 10px "Cinzel", serif';
    ctx.fillStyle = '#f0c469';
    ctx.fillText('COLLECTOR RINGS', 26, 90);
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillStyle = '#e07a3c';
    ctx.fillText('● Cu: Inner  (Low ρ)', 26, 106);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('◆ Ag: Middle (Med ρ)', 26, 121);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('⬡ Au: Outer  (High ρ)', 26, 136);
    ctx.restore();
  }

  _renderTutorialAndBanners(ctx) {
    const lvl = this.engine.currentLevel;
    const thermal = this.engine.temperature.getStateSnapshot();

    // Thermal phase change alert banner
    if (thermal.enabled && thermal.phaseBannerTimer > 0) {
      ctx.save();
      const isHot = thermal.phase === THERMAL_PHASES.EXPANSION;
      this._drawBrassPanel(ctx, 410, 74, 460, 36, isHot ? '#f97316' : '#38bdf8');
      ctx.fillStyle = isHot ? '#fdba74' : '#7dd3fc';
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        isHot
          ? '🔥 THERMAL EXPANSION: Drum widened — LOWER RPM!'
          : '❄ THERMAL CONTRACTION: Higher friction — RAISE RPM!',
        640,
        97
      );
      ctx.restore();
      return;
    }

    // Tutorial / Live Hint banner (can be toggled in Settings)
    if (this.engine.saveData.settings.showHints && lvl?.tutorialSteps?.length) {
      let msg = lvl.tutorialSteps[0];
      if (lvl.number === 1) {
        const active = this.engine.getSelectedCentrifuge();
        const status = active ? active.getSpeedStatus(thermal) : 'IDLE';
        if (!active?.isRunning) msg = lvl.tutorialSteps[0];
        else if (status !== 'OPTIMAL') msg = lvl.tutorialSteps[1];
        else msg = lvl.tutorialSteps[2];
      } else if (lvl.tutorialSteps.length > 1) {
        const idx = Math.floor(this.bgTime / 6) % lvl.tutorialSteps.length;
        msg = lvl.tutorialSteps[idx];
      }

      ctx.save();
      this._drawBrassPanel(ctx, 210, 74, 860, 34, 'rgba(212, 162, 76, 0.7)');
      ctx.fillStyle = '#fde68a';
      ctx.font = '600 12px "Inter", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(msg, 640, 95);
      ctx.restore();
    }
  }

  _renderBottomDeckHUD(ctx) {
    const active = this.engine.getSelectedCentrifuge();
    const thermal = this.engine.temperature.getStateSnapshot();
    const deck = HUD_LAYOUT.deck;

    this._drawBrassPanel(ctx, deck.x, deck.y, deck.w, deck.h);

    // LEFT: Node selector & Angular Velocity telemetry
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f0c469';
    ctx.font = '700 12px "Cinzel", serif';
    ctx.fillText('CENTRIFUGE NODES & TELEMETRY', 28, 610);

    if (active) {
      const opt = active.getEffectiveOptimalRange(thermal);
      const accel = Math.round(active.getCentrifugalAccel());
      ctx.fillStyle = '#f5e9cf';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillText(
        `${Math.round(active.actualRPM)} RPM | ω:${active.angularVelocity.toFixed(2)} | a:${accel}`,
        28,
        629
      );
      ctx.fillStyle = '#86efac';
      ctx.font = '600 11px "JetBrains Mono", monospace';
      ctx.fillText(
        `Optimal: ${opt.minRPM}–${opt.maxRPM} RPM${
          active.requiredDirection === 1
            ? ' (CW Req)'
            : active.requiredDirection === -1
            ? ' (CCW Req)'
            : ''
        }`,
        28,
        645
      );
    }

    // Node tabs
    const tb = HUD_LAYOUT.nodeTabBase;
    for (let i = 0; i < this.engine.centrifuges.length; i++) {
      const c = this.engine.centrifuges[i];
      const rect = { x: tb.x + i * (tb.w + tb.gap), y: tb.y, w: tb.w, h: tb.h };
      const done = c.isComplete();
      this._drawHudButton(
        ctx,
        rect,
        `${i + 1}:${c.id}${done ? ' ✓' : ''}`,
        c.selected
      );
    }

    // CENTER: Speed Slider + Buttons
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f0c469';
    ctx.font = '700 12px "Cinzel", serif';
    ctx.fillText('DRUM SPEED CONTROL (A/D or Drag)', 382, 612);

    if (active) {
      const tr = HUD_LAYOUT.sliderTrack;
      const opt = active.getEffectiveOptimalRange(thermal);

      // Slider track background
      ctx.fillStyle = '#140b06';
      ctx.strokeStyle = '#7a5218';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(tr.x, tr.y, tr.w, tr.h, 7);
      ctx.fill();
      ctx.stroke();

      // Optimal green zone band on slider track!
      const optStartRatio = (opt.minRPM - MIN_RPM) / (MAX_RPM - MIN_RPM);
      const optEndRatio = (opt.maxRPM - MIN_RPM) / (MAX_RPM - MIN_RPM);
      ctx.fillStyle = 'rgba(34, 197, 94, 0.5)';
      ctx.fillRect(
        tr.x + optStartRatio * tr.w,
        tr.y + 2,
        (optEndRatio - optStartRatio) * tr.w,
        tr.h - 4
      );

      // Target RPM knob
      const targetRatio = (active.targetRPM - MIN_RPM) / (MAX_RPM - MIN_RPM);
      const knobX = tr.x + targetRatio * tr.w;
      const knobY = tr.y + tr.h * 0.5;
      ctx.fillStyle = '#fde047';
      ctx.strokeStyle = '#29170a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(knobX, knobY, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`Target: ${active.targetRPM} RPM`, tr.x + tr.w * 0.5, 634);

      this._drawHudButton(ctx, HUD_LAYOUT.btnMinus, '-');
      this._drawHudButton(ctx, HUD_LAYOUT.btnPlus, '+');
      this._drawHudButton(
        ctx,
        HUD_LAYOUT.btnToggleRun,
        active.isRunning ? 'STOP [Space]' : 'START [Space]',
        active.isRunning
      );
      this._drawHudButton(
        ctx,
        HUD_LAYOUT.btnToggleDir,
        active.direction === 1 ? '↻ CW [R]' : '↺ CCW [R]',
        false,
        active.requiredDirection !== 0 && active.direction !== active.requiredDirection
      );
    }

    // RIGHT: Ore Separation Progress & Remaining Objectives
    const rx = 944;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f0c469';
    ctx.font = '700 12px "Cinzel", serif';
    ctx.fillText('COLLECTOR RING PROGRESS', rx, 610);

    let totalTarget = 0;
    let totalDone = 0;
    const totals = { copper: [0, 0], silver: [0, 0], gold: [0, 0] };
    for (const c of this.engine.centrifuges) {
      for (const k of ORE_ORDER) {
        totals[k][0] += c.collected[k];
        totals[k][1] += c.targets[k];
        totalDone += c.collected[k];
        totalTarget += c.targets[k];
      }
    }

    ORE_ORDER.forEach((key, i) => {
      const def = ORE_TYPES[key];
      const [got, req] = totals[key];
      const y = 626 + i * 22;
      ctx.fillStyle = def.color;
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.fillText(`${def.symbol}`, rx, y + 10);

      const barX = rx + 28;
      const barW = 205;
      ctx.fillStyle = '#140b06';
      ctx.fillRect(barX, y, barW, 12);
      ctx.fillStyle = def.color;
      const pct = req > 0 ? clamp(got / req, 0, 1) : 1;
      ctx.fillRect(barX, y, barW * pct, 12);
      ctx.strokeStyle = 'rgba(197, 143, 54, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(barX, y, barW, 12);

      ctx.fillStyle = '#f5e9cf';
      ctx.fillText(`${got}/${req}`, barX + barW + 10, y + 10);
    });

    ctx.fillStyle = '#fde68a';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillText(`Remaining: ${Math.max(0, totalTarget - totalDone)} ores`, rx, 700);
  }
}
