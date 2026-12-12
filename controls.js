/**
 * controls.js
 * Unified Mouse & Keyboard input controller with accurate logical 1280x720
 * coordinate conversion, slider dragging, button hit-testing, and debounce safety.
 */

import { clamp } from './physics.js';
import { MIN_RPM, MAX_RPM } from './centrifuge.js';

export const HUD_LAYOUT = {
  // Top Bar quick buttons
  pauseBtn: { x: 1094, y: 16, w: 50, h: 42 },
  restartBtn: { x: 1152, y: 16, w: 50, h: 42 },
  muteBtn: { x: 1210, y: 16, w: 50, h: 42 },

  // Bottom Control Deck (y: 590..708)
  deck: { x: 16, y: 590, w: 1248, h: 118 },
  sliderTrack: { x: 432, y: 656, w: 290, h: 14 },
  btnMinus: { x: 382, y: 644, w: 38, h: 36 },
  btnPlus: { x: 734, y: 644, w: 38, h: 36 },
  btnToggleRun: { x: 790, y: 616, w: 130, h: 40 },
  btnToggleDir: { x: 790, y: 662, w: 130, h: 34 },
  nodeTabBase: { x: 28, y: 654, w: 94, h: 34, gap: 8 },
};

function pointInRect(px, py, rect) {
  return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}

export class ControlsManager {
  constructor(canvas, engine) {
    this.canvas = canvas;
    this.engine = engine;
    this.keysDown = new Set();
    this.isDraggingSlider = false;
    this.hoverControl = null;
    this.focusIndex = 0; // Keyboard control navigation: 0=speed, 1=start/stop, 2=direction
    this.lastClickTime = 0;

    this._bindEvents();
  }

  screenToLogical(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    const x = ((clientX - rect.left) / rect.width) * 1280;
    const y = ((clientY - rect.top) / rect.height) * 720;
    return { x, y };
  }

  _bindEvents() {
    this._onMouseDown = (e) => this.handlePointerDown(e.clientX, e.clientY, e.button);
    this._onMouseMove = (e) => this.handlePointerMove(e.clientX, e.clientY);
    this._onMouseUp = () => this.handlePointerUp();

    this._onTouchStart = (e) => {
      if (e.touches.length > 0) {
        const t = e.touches[0];
        this.handlePointerDown(t.clientX, t.clientY, 0);
      }
    };
    this._onTouchMove = (e) => {
      if (this.isDraggingSlider && e.touches.length > 0) {
        e.preventDefault();
        const t = e.touches[0];
        this.handlePointerMove(t.clientX, t.clientY);
      }
    };
    this._onTouchEnd = () => this.handlePointerUp();

    this._onKeyDown = (e) => this.handleKeyDown(e);
    this._onKeyUp = (e) => this.handleKeyUp(e);
    this._onWheel = (e) => this.handleWheel(e);

    this.canvas.addEventListener('mousedown', this._onMouseDown);
    this.canvas.addEventListener('wheel', this._onWheel, { passive: false });
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mouseup', this._onMouseUp);

    this.canvas.addEventListener('touchstart', this._onTouchStart, { passive: true });
    window.addEventListener('touchmove', this._onTouchMove, { passive: false });
    window.addEventListener('touchend', this._onTouchEnd);

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
  }

  destroy() {
    this.canvas.removeEventListener('mousedown', this._onMouseDown);
    this.canvas.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mouseup', this._onMouseUp);
    this.canvas.removeEventListener('touchstart', this._onTouchStart);
    window.removeEventListener('touchmove', this._onTouchMove);
    window.removeEventListener('touchend', this._onTouchEnd);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
  }

  _rpmFromSliderX(lx) {
    const tr = HUD_LAYOUT.sliderTrack;
    const ratio = clamp((lx - tr.x) / tr.w, 0, 1);
    return Math.round(MIN_RPM + ratio * (MAX_RPM - MIN_RPM));
  }

  handlePointerDown(clientX, clientY, button = 0) {
    if (button !== 0) return;
    if (this.engine.state !== 'PLAYING') return;

    // Prevent accidental rapid double-click glitches (< 80ms)
    const now = performance.now();
    if (now - this.lastClickTime < 80) return;
    this.lastClickTime = now;

    this.engine.effects.sound.unlock();
    const { x, y } = this.screenToLogical(clientX, clientY);

    // Top HUD buttons
    if (pointInRect(x, y, HUD_LAYOUT.pauseBtn)) {
      this.engine.effects.sound.playClick();
      this.engine.pauseGame();
      return;
    }
    if (pointInRect(x, y, HUD_LAYOUT.restartBtn)) {
      this.engine.effects.sound.playClick();
      this.engine.restartLevel();
      return;
    }
    if (pointInRect(x, y, HUD_LAYOUT.muteBtn)) {
      this.engine.toggleMute();
      return;
    }

    const active = this.engine.getSelectedCentrifuge();

    // Slider track drag
    const expandedSlider = {
      x: HUD_LAYOUT.sliderTrack.x - 10,
      y: HUD_LAYOUT.sliderTrack.y - 16,
      w: HUD_LAYOUT.sliderTrack.w + 20,
      h: HUD_LAYOUT.sliderTrack.h + 32,
    };
    if (active && pointInRect(x, y, expandedSlider)) {
      this.isDraggingSlider = true;
      active.setTargetRPM(this._rpmFromSliderX(x));
      this.engine.effects.sound.playClick();
      return;
    }

    // - / + RPM buttons
    if (active && pointInRect(x, y, HUD_LAYOUT.btnMinus)) {
      active.adjustRPM(-4);
      this.engine.effects.sound.playClick();
      return;
    }
    if (active && pointInRect(x, y, HUD_LAYOUT.btnPlus)) {
      active.adjustRPM(4);
      this.engine.effects.sound.playClick();
      return;
    }

    // Start / Stop button
    if (active && pointInRect(x, y, HUD_LAYOUT.btnToggleRun)) {
      const started = active.toggleRunning();
      this.engine.effects.sound.playStartup(started);
      return;
    }

    // Direction CW / CCW button
    if (active && pointInRect(x, y, HUD_LAYOUT.btnToggleDir)) {
      active.toggleDirection();
      this.engine.effects.sound.playClick();
      return;
    }

    // Node selector tabs in bottom-left deck
    const tabBase = HUD_LAYOUT.nodeTabBase;
    for (let i = 0; i < this.engine.centrifuges.length; i++) {
      const rect = {
        x: tabBase.x + i * (tabBase.w + tabBase.gap),
        y: tabBase.y,
        w: tabBase.w,
        h: tabBase.h,
      };
      if (pointInRect(x, y, rect)) {
        this.engine.selectCentrifuge(i);
        this.engine.effects.sound.playClick();
        return;
      }
    }

    // Direct click on any Centrifuge machine in the attic playfield
    for (let i = 0; i < this.engine.centrifuges.length; i++) {
      const c = this.engine.centrifuges[i];
      const dist = Math.hypot(x - c.x, y - c.y);
      if (dist <= c.hitRadius) {
        this.engine.selectCentrifuge(i);
        this.engine.effects.sound.playClick();
        return;
      }
    }
  }

  handlePointerMove(clientX, clientY) {
    if (this.engine.state !== 'PLAYING') {
      this.canvas.style.cursor = 'default';
      return;
    }

    const { x, y } = this.screenToLogical(clientX, clientY);
    const active = this.engine.getSelectedCentrifuge();

    if (this.isDraggingSlider && active) {
      active.setTargetRPM(this._rpmFromSliderX(x));
      this.canvas.style.cursor = 'grabbing';
      return;
    }

    // Hover feedback
    let interactive =
      pointInRect(x, y, HUD_LAYOUT.pauseBtn) ||
      pointInRect(x, y, HUD_LAYOUT.restartBtn) ||
      pointInRect(x, y, HUD_LAYOUT.muteBtn) ||
      pointInRect(x, y, HUD_LAYOUT.btnMinus) ||
      pointInRect(x, y, HUD_LAYOUT.btnPlus) ||
      pointInRect(x, y, HUD_LAYOUT.btnToggleRun) ||
      pointInRect(x, y, HUD_LAYOUT.btnToggleDir);

    if (!interactive) {
      const expandedSlider = {
        x: HUD_LAYOUT.sliderTrack.x - 8,
        y: HUD_LAYOUT.sliderTrack.y - 12,
        w: HUD_LAYOUT.sliderTrack.w + 16,
        h: HUD_LAYOUT.sliderTrack.h + 24,
      };
      if (pointInRect(x, y, expandedSlider)) {
        this.canvas.style.cursor = 'grab';
        return;
      }
      for (const c of this.engine.centrifuges) {
        if (Math.hypot(x - c.x, y - c.y) <= c.hitRadius) {
          interactive = true;
          break;
        }
      }
      const tabBase = HUD_LAYOUT.nodeTabBase;
      for (let i = 0; i < this.engine.centrifuges.length; i++) {
        const rect = {
          x: tabBase.x + i * (tabBase.w + tabBase.gap),
          y: tabBase.y,
          w: tabBase.w,
          h: tabBase.h,
        };
        if (pointInRect(x, y, rect)) {
          interactive = true;
          break;
        }
      }
    }

    this.canvas.style.cursor = interactive ? 'pointer' : 'default';
  }

  handlePointerUp() {
    this.isDraggingSlider = false;
  }

  handleWheel(e) {
    if (this.engine.state !== 'PLAYING') return;
    const active = this.engine.getSelectedCentrifuge();
    if (!active) return;

    e.preventDefault();
    this.engine.effects.sound.unlock();
    const step = e.shiftKey ? 1 : 2;
    const dir = e.deltaY < 0 ? 1 : -1;
    active.adjustRPM(dir * step);
  }

  handleKeyDown(e) {
    const code = e.code;

    // Allow Escape / P to toggle pause/resume cleanly
    if (code === 'Escape' || code === 'KeyP') {
      if (this.engine.state === 'PLAYING') {
        e.preventDefault();
        this.engine.pauseGame();
      } else if (this.engine.state === 'PAUSED') {
        e.preventDefault();
        this.engine.resumeGame();
      }
      return;
    }

    if (this.engine.state !== 'PLAYING') return;

    this.engine.effects.sound.unlock();
    const active = this.engine.getSelectedCentrifuge();
    if (!active) return;

    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(code)) {
      e.preventDefault();
    }

    // Prevent key repeat on toggle actions
    if (!e.repeat) {
      if (code === 'Space') {
        const started = active.toggleRunning();
        this.engine.effects.sound.playStartup(started);
        return;
      }
      if (code === 'KeyR' && e.shiftKey) {
        this.engine.effects.sound.playClick();
        this.engine.restartLevel();
        return;
      }
      if (code === 'KeyR' && !e.shiftKey) {
        active.toggleDirection();
        this.engine.effects.sound.playClick();
        return;
      }
      if (code === 'Digit1') {
        this.engine.selectCentrifuge(0);
        this.engine.effects.sound.playClick();
        return;
      }
      if (code === 'Digit2') {
        this.engine.selectCentrifuge(1);
        this.engine.effects.sound.playClick();
        return;
      }
      if (code === 'Digit3') {
        this.engine.selectCentrifuge(2);
        this.engine.effects.sound.playClick();
        return;
      }
      if (code === 'Tab' || code === 'ArrowUp' || code === 'KeyW') {
        const count = this.engine.centrifuges.length;
        if (count > 1) {
          const next = (this.engine.selectedIndex + 1) % count;
          this.engine.selectCentrifuge(next);
          this.engine.effects.sound.playClick();
        }
        return;
      }
      if (code === 'ArrowDown' || code === 'KeyS') {
        const count = this.engine.centrifuges.length;
        if (count > 1) {
          const prev = (this.engine.selectedIndex - 1 + count) % count;
          this.engine.selectCentrifuge(prev);
          this.engine.effects.sound.playClick();
        }
        return;
      }
    }

    this.keysDown.add(code);
  }

  handleKeyUp(e) {
    this.keysDown.delete(e.code);
  }

  /**
   * Continuous smooth keyboard speed ramping per frame.
   */
  update(dt) {
    if (this.engine.state !== 'PLAYING') {
      this.keysDown.clear();
      return;
    }
    const active = this.engine.getSelectedCentrifuge();
    if (!active) return;

    let delta = 0;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) {
      delta -= 42 * dt;
    }
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) {
      delta += 42 * dt;
    }
    if (delta !== 0) {
      active._keyAccum = (active._keyAccum || 0) + delta;
      if (Math.abs(active._keyAccum) >= 1) {
        const step = Math.trunc(active._keyAccum);
        active.adjustRPM(step);
        active._keyAccum -= step;
      }
    } else {
      active._keyAccum = 0;
    }
  }
}
