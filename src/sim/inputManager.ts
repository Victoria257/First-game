import type {
  ControlInputState,
  PedalMappingMode,
  RawGamepadSnapshot,
  WheelCalibrationConfig,
} from '../types/sim';

const STORAGE_KEY = 'avtotrenazher_wheel_config_v1';

export const DEFAULT_WHEEL_CONFIG: WheelCalibrationConfig = {
  enabled: true,
  preferredGamepadIndex: null,
  steerAxis: 0,
  steerInvert: false,
  steerDeadzone: 0.03,
  steerLinearity: 1.35,
  steerMaxAngleDeg: 540,
  throttleAxis: 1,
  throttleInvert: false,
  throttleMode: 'rest_positive',
  brakeAxis: 2,
  brakeInvert: false,
  brakeMode: 'rest_positive',
  mouseSteering: false,
  mouseSensitivity: 1.0,
  btnLeftBlinker: 4,
  btnRightBlinker: 5,
  btnHeadlights: 2,
  btnCamera: 3,
  btnHorn: 0,
  btnGearUp: 6,
  btnGearDown: 7,
  btnHandbrake: 1,
};

export interface DiscreteInputEvents {
  toggleLeftBlinker: boolean;
  toggleRightBlinker: boolean;
  toggleHeadlights: boolean;
  cycleCamera: boolean;
  gearUp: boolean;
  gearDown: boolean;
  resetCar: boolean;
}

export class InputManager {
  public config: WheelCalibrationConfig;
  private keys = new Set<string>();
  private prevGamepadButtons: boolean[] = [];
  private mouseSteerNormalized = 0;
  private keySteerSmooth = 0;
  private keyThrottleSmooth = 0;
  private keyBrakeSmooth = 0;
  private pendingEvents: DiscreteInputEvents = {
    toggleLeftBlinker: false,
    toggleRightBlinker: false,
    toggleHeadlights: false,
    cycleCamera: false,
    gearUp: false,
    gearDown: false,
    resetCar: false,
  };

  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onMouseMoveBound: (e: MouseEvent) => void;
  private onBlurBound: () => void;

  constructor() {
    this.config = this.loadConfig();
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onMouseMoveBound = this.handleMouseMove.bind(this);
    this.onBlurBound = this.handleBlur.bind(this);

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('blur', this.onBlurBound);
  }

  private loadConfig(): WheelCalibrationConfig {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_WHEEL_CONFIG };
      return { ...DEFAULT_WHEEL_CONFIG, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_WHEEL_CONFIG };
    }
  }

  public saveConfig(next: WheelCalibrationConfig): void {
    this.config = { ...next };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.config));
    } catch {
      // Ignore storage quota issues
    }
  }

  public resetConfig(): WheelCalibrationConfig {
    this.saveConfig({ ...DEFAULT_WHEEL_CONFIG });
    return this.config;
  }

  private handleBlur(): void {
    this.keys.clear();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

    const code = e.code;
    if (!e.repeat) {
      if (code === 'KeyQ') this.pendingEvents.toggleLeftBlinker = true;
      if (code === 'KeyE') this.pendingEvents.toggleRightBlinker = true;
      if (code === 'KeyL') this.pendingEvents.toggleHeadlights = true;
      if (code === 'KeyC') this.pendingEvents.cycleCamera = true;
      if (code === 'KeyX' || code === 'BracketRight' || code === 'Period') {
        this.pendingEvents.gearUp = true;
      }
      if (code === 'KeyZ' || code === 'BracketLeft' || code === 'Comma') {
        this.pendingEvents.gearDown = true;
      }
      if (code === 'KeyR') this.pendingEvents.resetCar = true;
    }

    this.keys.add(code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handleMouseMove(e: MouseEvent): void {
    if (!this.config.mouseSteering) return;
    const halfW = window.innerWidth * 0.5;
    if (halfW <= 0) return;
    const norm = ((e.clientX - halfW) / (halfW * 0.65)) * this.config.mouseSensitivity;
    this.mouseSteerNormalized = Math.max(-1, Math.min(1, norm));
  }

  public getConnectedGamepads(): RawGamepadSnapshot[] {
    if (!navigator.getGamepads) return [];
    const pads = navigator.getGamepads();
    const list: RawGamepadSnapshot[] = [];
    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (!gp || !gp.connected) continue;
      list.push({
        index: gp.index,
        id: gp.id,
        axes: Array.from(gp.axes),
        buttons: gp.buttons.map((b) => b.pressed || b.value > 0.5),
      });
    }
    return list;
  }

  private pickActiveGamepadRaw(): Gamepad | null {
    if (!this.config.enabled || !navigator.getGamepads) return null;
    const pads = navigator.getGamepads();
    if (this.config.preferredGamepadIndex !== null) {
      const p = pads[this.config.preferredGamepadIndex];
      if (p && p.connected) return p;
    }
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (
        p &&
        p.connected &&
        /wheel|logitech|g29|g920|g923|thrustmaster|fanatec|t150|t300|driving|sim/i.test(p.id)
      ) {
        return p;
      }
    }
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.connected) return p;
    }
    return null;
  }

  public triggerForceFeedback(strong = 0.85, weak = 0.65, durationMs = 240): void {
    const gp = this.pickActiveGamepadRaw();
    if (!gp) return;
    try {
      const actuator = (gp as unknown as {
        vibrationActuator?: {
          playEffect?: (
            type: string,
            params: {
              startDelay?: number;
              duration: number;
              weakMagnitude: number;
              strongMagnitude: number;
            },
          ) => Promise<void>;
        };
        hapticActuators?: Array<{ pulse?: (value: number, duration: number) => Promise<boolean> }>;
      }).vibrationActuator;

      if (actuator?.playEffect) {
        void actuator.playEffect('dual-rumble', {
          startDelay: 0,
          duration: durationMs,
          weakMagnitude: Math.min(1, Math.max(0, weak)),
          strongMagnitude: Math.min(1, Math.max(0, strong)),
        });
        return;
      }

      const haptics = (gp as unknown as {
        hapticActuators?: Array<{ pulse?: (value: number, duration: number) => Promise<boolean> }>;
      }).hapticActuators;
      if (haptics && haptics[0]?.pulse) {
        void haptics[0].pulse(Math.min(1, Math.max(strong, weak)), durationMs);
      }
    } catch {
      // Hardware FFB unsupported by driver
    }
  }

  private pickActiveGamepad(): RawGamepadSnapshot | null {
    if (!this.config.enabled) return null;
    const list = this.getConnectedGamepads();
    if (list.length === 0) return null;
    if (this.config.preferredGamepadIndex !== null) {
      const preferred = list.find((g) => g.index === this.config.preferredGamepadIndex);
      if (preferred) return preferred;
    }
    // Prefer wheel-named devices if multiple are plugged in
    const wheel = list.find((g) =>
      /wheel|logitech|g29|g920|g923|thrustmaster|fanatec|t150|t300|driving|sim/i.test(g.id),
    );
    return wheel ?? list[0];
  }

  private mapPedal(raw: number, mode: PedalMappingMode, invert: boolean, isThrottle: boolean): number {
    let val = raw;
    if (invert) val = -val;

    let out = 0;
    switch (mode) {
      case 'rest_positive':
        // +1 at rest -> -1 full press
        out = (1 - val) * 0.5;
        break;
      case 'rest_negative':
        // -1 at rest -> +1 full press
        out = (val + 1) * 0.5;
        break;
      case 'zero_to_one':
        out = Math.max(0, val);
        break;
      case 'combined_split':
        out = isThrottle ? Math.max(0, -val) : Math.max(0, val);
        break;
    }
    // Small pedal deadzone
    if (out < 0.025) return 0;
    return Math.min(1, Math.max(0, (out - 0.025) / 0.975));
  }

  private mapSteering(raw: number): number {
    let v = this.config.steerInvert ? -raw : raw;
    const dz = this.config.steerDeadzone;
    if (Math.abs(v) <= dz) return 0;
    const sign = Math.sign(v);
    const scaled = (Math.abs(v) - dz) / Math.max(0.01, 1 - dz);
    const curved = Math.pow(Math.min(1, scaled), this.config.steerLinearity);
    return sign * curved;
  }

  public consumeEvents(): DiscreteInputEvents {
    const copy = { ...this.pendingEvents };
    this.pendingEvents.toggleLeftBlinker = false;
    this.pendingEvents.toggleRightBlinker = false;
    this.pendingEvents.toggleHeadlights = false;
    this.pendingEvents.cycleCamera = false;
    this.pendingEvents.gearUp = false;
    this.pendingEvents.gearDown = false;
    this.pendingEvents.resetCar = false;
    return copy;
  }

  public poll(dt: number): ControlInputState {
    const gp = this.pickActiveGamepad();

    // Process gamepad rising-edge buttons
    let gpHorn = false;
    let gpHandbrake = false;
    if (gp) {
      const checkEdge = (btnIdx: number): boolean => {
        if (btnIdx < 0 || btnIdx >= gp.buttons.length) return false;
        const curr = gp.buttons[btnIdx];
        const prev = this.prevGamepadButtons[btnIdx] ?? false;
        return curr && !prev;
      };

      if (checkEdge(this.config.btnLeftBlinker)) this.pendingEvents.toggleLeftBlinker = true;
      if (checkEdge(this.config.btnRightBlinker)) this.pendingEvents.toggleRightBlinker = true;
      if (checkEdge(this.config.btnHeadlights)) this.pendingEvents.toggleHeadlights = true;
      if (checkEdge(this.config.btnCamera)) this.pendingEvents.cycleCamera = true;
      if (checkEdge(this.config.btnGearUp)) this.pendingEvents.gearUp = true;
      if (checkEdge(this.config.btnGearDown)) this.pendingEvents.gearDown = true;

      gpHorn = gp.buttons[this.config.btnHorn] ?? false;
      gpHandbrake = gp.buttons[this.config.btnHandbrake] ?? false;
      this.prevGamepadButtons = [...gp.buttons];
    } else {
      this.prevGamepadButtons = [];
    }

    // Keyboard target values
    const kLeft = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const kRight = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const kGas = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const kBrake = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const kHandbrake = this.keys.has('Space');
    const kHorn = this.keys.has('KeyH');

    const kSteerTarget = (kRight ? 1 : 0) - (kLeft ? 1 : 0);
    const steerRate = kSteerTarget === 0 ? 5.2 : 3.2;
    this.keySteerSmooth +=
      (kSteerTarget - this.keySteerSmooth) * Math.min(1, dt * steerRate);
    if (Math.abs(this.keySteerSmooth) < 0.005 && kSteerTarget === 0) {
      this.keySteerSmooth = 0;
    }

    const kGasTarget = kGas ? 1 : 0;
    const kBrakeTarget = kBrake ? 1 : 0;
    this.keyThrottleSmooth +=
      (kGasTarget - this.keyThrottleSmooth) * Math.min(1, dt * 8);
    this.keyBrakeSmooth +=
      (kBrakeTarget - this.keyBrakeSmooth) * Math.min(1, dt * 10);

    // Combine wheel + keyboard + optional mouse steering
    let steer = this.keySteerSmooth;
    let throttle = this.keyThrottleSmooth;
    let brake = this.keyBrakeSmooth;
    let usingWheel = false;

    if (this.config.mouseSteering && !kLeft && !kRight) {
      steer = this.mouseSteerNormalized;
    }

    if (gp) {
      usingWheel = true;
      const rawSteer = gp.axes[this.config.steerAxis] ?? 0;
      const gpSteer = this.mapSteering(rawSteer);
      if (Math.abs(gpSteer) > 0.001 || (!kLeft && !kRight && !this.config.mouseSteering)) {
        steer = gpSteer;
      }

      if (gp.axes.length > this.config.throttleAxis) {
        const rawT = gp.axes[this.config.throttleAxis] ?? 0;
        const gpT = this.mapPedal(rawT, this.config.throttleMode, this.config.throttleInvert, true);
        if (!kGas) throttle = gpT;
      }
      if (gp.axes.length > this.config.brakeAxis) {
        const rawB = gp.axes[this.config.brakeAxis] ?? 0;
        const gpB = this.mapPedal(rawB, this.config.brakeMode, this.config.brakeInvert, false);
        if (!kBrake) brake = gpB;
      }
    }

    return {
      steer: Math.max(-1, Math.min(1, steer)),
      throttle: Math.max(0, Math.min(1, throttle)),
      brake: Math.max(0, Math.min(1, brake)),
      handbrake: kHandbrake || gpHandbrake,
      horn: kHorn || gpHorn,
      usingWheel,
      wheelName: gp ? gp.id : null,
    };
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('blur', this.onBlurBound);
  }
}
