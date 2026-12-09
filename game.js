/**
 * game.js
 * Application entry point: initializes GameEngine, wires all DOM menu/modal buttons,
 * configures audio & progression controls, and launches the main loop.
 */

import { GameEngine, GAME_STATES } from './gameEngine.js';

function bindUIButtons(engine) {
  const click = () => engine.effects.sound.playClick();

  // Main Menu buttons
  document.getElementById('btnStartGame')?.addEventListener('click', () => {
    click();
    // Start the highest unlocked stage (or Stage 1 on a fresh save)
    const startStage = engine.saveData.unlockedLevel || 1;
    engine.startLevel(startStage);
  });

  document.getElementById('btnLevelSelect')?.addEventListener('click', () => {
    click();
    engine.goToLevelSelect();
  });

  document.getElementById('btnHowToPlay')?.addEventListener('click', () => {
    click();
    engine.openModal('HOW_TO_PLAY');
  });

  document.getElementById('btnSettings')?.addEventListener('click', () => {
    click();
    engine.openModal('SETTINGS');
  });

  document.getElementById('btnCredits')?.addEventListener('click', () => {
    click();
    engine.openModal('CREDITS');
  });

  // Level Select Back
  document.getElementById('btnLevelSelectBack')?.addEventListener('click', () => {
    click();
    engine.goToMainMenu();
  });

  // Modal Close buttons
  document.getElementById('btnHowToPlayClose')?.addEventListener('click', () => {
    click();
    engine.closeModal();
  });

  document.getElementById('btnSettingsClose')?.addEventListener('click', () => {
    click();
    engine.closeModal();
  });

  document.getElementById('btnCreditsClose')?.addEventListener('click', () => {
    click();
    engine.closeModal();
  });

  // Settings controls
  const volumeSlider = document.getElementById('volumeSlider');
  const volumeLabel = document.getElementById('volumeValueLabel');
  volumeSlider?.addEventListener('input', (e) => {
    const val = Number(e.target.value);
    if (volumeLabel) volumeLabel.textContent = `${val}%`;
    engine.setVolume(val / 100);
  });

  document.getElementById('muteCheckbox')?.addEventListener('change', (e) => {
    engine.setMuted(Boolean(e.target.checked));
  });

  document.getElementById('tutorialHintsCheckbox')?.addEventListener('change', (e) => {
    engine.setShowHints(Boolean(e.target.checked));
  });

  document.getElementById('btnResetProgress')?.addEventListener('click', () => {
    click();
    engine.resetSaveProgress();
  });

  // Pause Menu buttons
  document.getElementById('btnResume')?.addEventListener('click', () => {
    click();
    engine.resumeGame();
  });

  document.getElementById('btnPauseRestart')?.addEventListener('click', () => {
    click();
    engine.restartLevel();
  });

  document.getElementById('btnPauseSettings')?.addEventListener('click', () => {
    click();
    engine.openModal('SETTINGS');
  });

  document.getElementById('btnPauseLevelSelect')?.addEventListener('click', () => {
    click();
    engine.goToLevelSelect();
  });

  document.getElementById('btnPauseMainMenu')?.addEventListener('click', () => {
    click();
    engine.goToMainMenu();
  });

  // Level Complete buttons
  document.getElementById('btnNextLevel')?.addEventListener('click', () => {
    click();
    const next = Math.min(5, (engine.currentLevel?.number || 1) + 1);
    engine.startLevel(next);
  });

  document.getElementById('btnReplayLevel')?.addEventListener('click', () => {
    click();
    engine.restartLevel();
  });

  document.getElementById('btnCompleteMenu')?.addEventListener('click', () => {
    click();
    engine.goToMainMenu();
  });

  // Game Over buttons
  document.getElementById('btnRetry')?.addEventListener('click', () => {
    click();
    engine.restartLevel();
  });

  document.getElementById('btnGameOverMenu')?.addEventListener('click', () => {
    click();
    engine.goToMainMenu();
  });

  // Victory buttons
  document.getElementById('btnVictoryReplay')?.addEventListener('click', () => {
    click();
    engine.startLevel(5);
  });

  document.getElementById('btnVictoryLevelSelect')?.addEventListener('click', () => {
    click();
    engine.goToLevelSelect();
  });

  document.getElementById('btnVictoryMenu')?.addEventListener('click', () => {
    click();
    engine.goToMainMenu();
  });
}

window.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('gameCanvas');
  if (!canvas) return;

  const engine = new GameEngine(canvas);
  bindUIButtons(engine);
  engine.startLoop();

  // Expose read/inspection handle for automated QA verification
  window.__G1161__ = {
    engine,
    GAME_STATES,
  };
});
