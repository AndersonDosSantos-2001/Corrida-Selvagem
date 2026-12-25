const PREVENT_SCROLL_CODES = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
]);

const CTRL_PREVENT_CODES = new Set([
  'KeyA',
  'KeyD',
  'KeyS',
  'KeyF',
  'KeyC',
  'KeyQ',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

const MOBILE_UA_PATTERN = /android|iphone|ipad|ipod|mobile/i;

export function detectTouchDevice() {
  if (typeof window === 'undefined') return false;
  const hasCoarsePointer = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  const isMobileUA = MOBILE_UA_PATTERN.test(navigator.userAgent || '');
  return hasCoarsePointer || isMobileUA;
}

export class InputManager {
  constructor({ autoAccelerate = detectTouchDevice() } = {}) {
    this.keys = new Set();
    this.touch = {
      left: false,
      right: false,
      accelerate: false,
      brake: false,
      jump: false,
      drift: false,
      driftBoost: false,
      useItem: false,
    };
    this.autoAccelerate = Boolean(autoAccelerate);
    this.prevJump = false;
    this.prevDrift = false;
    this.prevDriftBoost = false;
    this.prevUseItem = false;
    this._queuedItemUse = false;
    this.gamepadDriftShoulder = null; // 'l1' | 'r1' | null

    // Objetos pré-alocados para Zero-Allocation no loop 60 FPS
    this._gpState = {
      throttle: 0,
      brake: 0,
      steer: 0,
      jump: false,
      driftHold: false,
      driftBoost: false,
      useItem: false,
    };
    this._state = {
      throttle: 0,
      brake: 0,
      steer: 0,
      jump: false,
      jumpJustPressed: false,
      driftHold: false,
      driftJustPressed: false,
      driftBoostJustPressed: false,
      useItemJustPressed: false,
    };

    this._onKeyDown = (event) => {
      const ctrlHeld =
        event.ctrlKey ||
        this.keys.has('ControlLeft') ||
        this.keys.has('ControlRight');

      if (
        PREVENT_SCROLL_CODES.has(event.code) ||
        (ctrlHeld && CTRL_PREVENT_CODES.has(event.code))
      ) {
        event.preventDefault();
      }
      this.keys.add(event.code);
    };

    this._onKeyUp = (event) => {
      this.keys.delete(event.code);
    };

    this._onWindowBlur = () => {
      this.keys.clear();
      this.resetTouch();
    };

    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onWindowBlur);
  }

  setTouchState(key, active) {
    if (key in this.touch) {
      this.touch[key] = Boolean(active);
    }
  }

  queueItemUse() {
    this._queuedItemUse = true;
  }

  resetTouch() {
    this.touch.left = false;
    this.touch.right = false;
    this.touch.accelerate = false;
    this.touch.brake = false;
    this.touch.jump = false;
    this.touch.drift = false;
    this.touch.driftBoost = false;
    this.touch.useItem = false;
  }

  setAutoAccelerate(enabled) {
    this.autoAccelerate = Boolean(enabled);
  }

  _readGamepad() {
    const result = this._gpState;
    result.throttle = 0;
    result.brake = 0;
    result.steer = 0;
    result.jump = false;
    result.driftHold = false;
    result.driftBoost = false;
    result.useItem = false;

    if (typeof navigator === 'undefined' || !navigator.getGamepads) {
      return result;
    }

    let pads;
    try {
      pads = navigator.getGamepads();
    } catch {
      return result;
    }
    if (!pads) return result;

    for (let i = 0; i < pads.length; i += 1) {
      const pad = pads[i];
      if (!pad || !pad.connected) continue;

      const axisX = pad.axes?.[0] ?? 0;
      if (Math.abs(axisX) > 0.18) {
        const normalized = (Math.abs(axisX) - 0.18) / (1 - 0.18);
        result.steer = -Math.sign(axisX) * Math.min(1, normalized);
      }
      if (pad.buttons?.[14]?.pressed) result.steer = 1;
      if (pad.buttons?.[15]?.pressed) result.steer = -1;

      const r2 = pad.buttons?.[7]?.value ?? 0;
      const dpadUp = pad.buttons?.[12]?.pressed ? 1 : 0;
      result.throttle = Math.max(r2, dpadUp);

      const l2 = pad.buttons?.[6]?.value ?? 0;
      result.brake = l2;

      // Pulo exclusivo no botão A (buttons[0]); Drift dedicado em L1/R1 (sem pular!);
      // Ombro oposto ou B/O para Turbo de Drift; X ou Y para Usar Item
      const btnA = Boolean(pad.buttons?.[0]?.pressed);
      const btnB = Boolean(pad.buttons?.[1]?.pressed);
      const btnX = Boolean(pad.buttons?.[2]?.pressed);
      const btnY = Boolean(pad.buttons?.[3]?.pressed);
      const l1 = Boolean(pad.buttons?.[4]?.pressed);
      const r1 = Boolean(pad.buttons?.[5]?.pressed);

      if (!l1 && !r1) {
        this.gamepadDriftShoulder = null;
      } else if (this.gamepadDriftShoulder === null) {
        this.gamepadDriftShoulder = l1 ? 'l1' : 'r1';
      }

      const holdingDrift =
        (this.gamepadDriftShoulder === 'l1' && l1) ||
        (this.gamepadDriftShoulder === 'r1' && r1);
      const oppositeTrigger =
        (this.gamepadDriftShoulder === 'l1' && r1) ||
        (this.gamepadDriftShoulder === 'r1' && l1);

      result.jump = btnA;
      result.driftHold = holdingDrift;
      result.driftBoost = oppositeTrigger || btnB;
      result.useItem = btnY || btnX;
      break;
    }

    return result;
  }

  getState() {
    const kbThrottle =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    const kbBrake =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    const kbLeft =
      this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    const kbRight =
      this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;

    // Desktop separado: Espaço = Pular puro; Ctrl ou C = Drift; Shift/E/K = Turbo; F/Q/Enter = Item
    const kbJump = this.keys.has('Space');
    const kbDrift =
      this.keys.has('ControlLeft') ||
      this.keys.has('ControlRight') ||
      this.keys.has('KeyC');
    const kbDriftBoost =
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.keys.has('KeyE') ||
      this.keys.has('KeyK');
    const kbUseItem =
      this.keys.has('KeyF') ||
      this.keys.has('KeyQ') ||
      this.keys.has('Enter');

    const gp = this._readGamepad();

    const touchLeft = this.touch.left ? 1 : 0;
    const touchRight = this.touch.right ? 1 : 0;
    const touchBrake = this.touch.brake ? 1 : 0;
    const touchThrottle = this.touch.accelerate ? 1 : 0;
    const touchJump = this.touch.jump;
    const touchDrift = this.touch.drift;
    const touchDriftBoost = this.touch.driftBoost;
    const touchUseItem = this.touch.useItem;

    const brake = Math.max(kbBrake, touchBrake, gp.brake);
    const manualThrottle = Math.max(kbThrottle, touchThrottle, gp.throttle);
    const throttle =
      brake > 0.1
        ? 0
        : this.autoAccelerate
          ? Math.max(1, manualThrottle)
          : manualThrottle;

    let steer = kbLeft - kbRight + (touchLeft - touchRight);
    if (steer === 0 && Math.abs(gp.steer) > 0.01) {
      steer = gp.steer;
    }
    if (steer < -1) steer = -1;
    else if (steer > 1) steer = 1;

    const jump = Boolean(kbJump || touchJump || gp.jump);
    const jumpJustPressed = jump && !this.prevJump;
    this.prevJump = jump;

    const driftHold = Boolean(kbDrift || touchDrift || gp.driftHold);
    const driftJustPressed = driftHold && !this.prevDrift;
    this.prevDrift = driftHold;

    const driftBoostPressed = Boolean(kbDriftBoost || touchDriftBoost || gp.driftBoost);
    const driftBoostJustPressed = driftBoostPressed && !this.prevDriftBoost;
    this.prevDriftBoost = driftBoostPressed;

    const useItemPressed = Boolean(kbUseItem || touchUseItem || gp.useItem);
    const useItemJustPressed =
      (useItemPressed && !this.prevUseItem) || this._queuedItemUse;
    this.prevUseItem = useItemPressed;
    this._queuedItemUse = false;

    const out = this._state;
    out.throttle = throttle;
    out.brake = brake;
    out.steer = steer;
    out.jump = jump;
    out.jumpJustPressed = jumpJustPressed;
    out.driftHold = driftHold;
    out.driftJustPressed = driftJustPressed;
    out.driftBoostJustPressed = driftBoostJustPressed;
    out.useItemJustPressed = useItemJustPressed;
    return out;
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onWindowBlur);
    this.keys.clear();
    this.resetTouch();
  }
}
