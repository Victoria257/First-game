import type {
  ControlInputState,
  PedalMappingMode,
  RawGamepadSnapshot,
  WheelCalibrationConfig,
  WheelCommand,
} from '../types/sim';

const STORAGE_KEY = 'avtotrenazher_wheel_config_v2';

export const WHEEL_COMMAND_OPTIONS: { value: WheelCommand; label: string }[] = [
  { value: 'none', label: '— Не призначено —' },
  { value: 'leftBlinker', label: 'Лівий поворотник' },
  { value: 'rightBlinker', label: 'Правий поворотник' },
  { value: 'headlights', label: 'Фари (увімкн./вимкн.)' },
  { value: 'toggleMirrors', label: 'Дзеркала заднього виду (вкл/викл)' },
  { value: 'toggleFullscreen', label: 'Повний екран (вкл/викл)' },
  { value: 'camera', label: 'Перемикати вид камери (по колу)' },
  { value: 'cameraCockpit', label: 'Вид: Зсередини (Кабіна)' },
  { value: 'cameraHood', label: 'Вид: Капот' },
  { value: 'cameraChase', label: 'Вид: Зовні (За авто)' },
  { value: 'cameraTopDown', label: 'Вид: Зверху' },
  { value: 'cycleTimeOfDay', label: 'Час доби (День / Вечір / Ніч)' },
  { value: 'toggleTransmission', label: 'Коробка передач (Автомат / Ручна)' },
  { value: 'toggleMute', label: 'Звук (увімкн./вимкн.)' },
  { value: 'horn', label: 'Клаксон' },
  { value: 'handbrake', label: 'Ручне гальмо' },
  { value: 'gearUp', label: 'Передача + / Вперед (D)' },
  { value: 'gearDown', label: 'Передача - / Задній хід (R)' },
  { value: 'resetCar', label: 'Повернути авто на старт' },
];

export const DEFAULT_BUTTON_BINDINGS: Record<number, WheelCommand> = {
  0: 'horn', // A / нижня кнопка
  1: 'handbrake', // B / права кнопка
  2: 'headlights', // X / ліва кнопка
  3: 'camera', // Y / верхня кнопка
  4: 'leftBlinker', // Лівий підрульовий перемикач / LB
  5: 'rightBlinker', // Правий підрульовий перемикач / RB
  6: 'gearDown', // - / View
  7: 'gearUp', // + / Menu
  8: 'resetCar', // Додаткова кнопка повернення
  9: 'toggleMirrors', // Дзеркала заднього виду
  10: 'cycleTimeOfDay', // Час доби
  11: 'toggleTransmission', // Автомат / Ручна КП
};

export const DEFAULT_WHEEL_CONFIG: WheelCalibrationConfig = {
  enabled: true,
  preferredGamepadIndex: null,
  steerAxis: 0,
  steerInvert: false,
  steerDeadzone: 0.03,
  steerLinearity: 1.35,
  steerMaxAngleDeg: 540,
  maxSpeedKmh: 140,
  throttleAxis: 1,
  throttleInvert: false,
  throttleMode: 'rest_positive',
  throttleCalibrated: false,
  throttleRestValue: 1,
  throttleDeadzone: 0.03,
  throttleMaxPress: 1.0,
  throttleStiffness: 1.0,
  brakeAxis: 5,
  brakeInvert: false,
  brakeMode: 'rest_positive',
  brakeCalibrated: false,
  brakeRestValue: 1,
  brakeDeadzone: 0.03,
  brakeMaxPress: 0.85,
  brakeStiffness: 1.15,
  mouseSteering: false,
  mouseSensitivity: 1.0,
  buttonBindings: { ...DEFAULT_BUTTON_BINDINGS },
};

export interface DiscreteInputEvents {
  toggleLeftBlinker: boolean;
  toggleRightBlinker: boolean;
  toggleHeadlights: boolean;
  toggleMirrors: boolean;
  toggleFullscreen: boolean;
  cycleCamera: boolean;
  setCamera: 'cockpit' | 'hood' | 'chase' | 'topdown' | null;
  cycleTimeOfDay: boolean;
  toggleTransmission: boolean;
  toggleMute: boolean;
  gearUp: boolean;
  gearDown: boolean;
  resetCar: boolean;
}

export function inferPedalCalibration(
  restVal: number,
  movedVal: number,
): { mode: PedalMappingMode; restValue: number; invert: boolean } {
  const delta = movedVal - restVal;
  if (restVal > 0.55 && delta < -0.1) {
    return { mode: 'rest_positive', restValue: restVal, invert: false };
  }
  if (restVal < -0.55 && delta > 0.1) {
    return { mode: 'rest_negative', restValue: restVal, invert: false };
  }
  if (delta >= 0) {
    return { mode: 'zero_to_one', restValue: restVal, invert: false };
  }
  return { mode: 'zero_to_minus_one', restValue: restVal, invert: false };
}

export class InputManager {
  public config: WheelCalibrationConfig;
  private keys = new Set<string>();
  private prevGamepadButtons: boolean[] = [];
  private initialAxisRest = new Map<number, number[]>();
  private mouseSteerNormalized = 0;
  private keySteerSmooth = 0;
  private keyThrottleSmooth = 0;
  private keyBrakeSmooth = 0;
  private pendingEvents: DiscreteInputEvents = {
    toggleLeftBlinker: false,
    toggleRightBlinker: false,
    toggleHeadlights: false,
    toggleMirrors: false,
    toggleFullscreen: false,
    cycleCamera: false,
    setCamera: null,
    cycleTimeOfDay: false,
    toggleTransmission: false,
    toggleMute: false,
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
      if (!raw) {
        return {
          ...DEFAULT_WHEEL_CONFIG,
          buttonBindings: { ...DEFAULT_BUTTON_BINDINGS },
        };
      }
      const parsed = JSON.parse(raw) as Partial<WheelCalibrationConfig>;
      return {
        ...DEFAULT_WHEEL_CONFIG,
        ...parsed,
        buttonBindings: {
          ...DEFAULT_BUTTON_BINDINGS,
          ...(parsed.buttonBindings ?? {}),
        },
      };
    } catch {
      return {
        ...DEFAULT_WHEEL_CONFIG,
        buttonBindings: { ...DEFAULT_BUTTON_BINDINGS },
      };
    }
  }

  public saveConfig(next: WheelCalibrationConfig): void {
    this.config = {
      ...next,
      buttonBindings: { ...next.buttonBindings },
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.config));
    } catch {
      // Ignore storage quota issues
    }
  }

  public resetConfig(): WheelCalibrationConfig {
    const fresh: WheelCalibrationConfig = {
      ...DEFAULT_WHEEL_CONFIG,
      buttonBindings: { ...DEFAULT_BUTTON_BINDINGS },
    };
    this.saveConfig(fresh);
    return this.config;
  }

  public captureRestSnapshot(gamepadIndex: number, axes: number[]): void {
    this.initialAxisRest.set(gamepadIndex, [...axes]);
  }

  public getInitialRestAxes(gamepadIndex: number): number[] | undefined {
    return this.initialAxisRest.get(gamepadIndex);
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
      if (code === 'KeyM') this.pendingEvents.toggleMirrors = true;
      if (code === 'KeyF') this.pendingEvents.toggleFullscreen = true;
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
      const axesArr = Array.from(gp.axes);
      if (!this.initialAxisRest.has(gp.index)) {
        this.initialAxisRest.set(gp.index, [...axesArr]);
      }
      list.push({
        index: gp.index,
        id: gp.id,
        axes: axesArr,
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
        /wheel|logitech|g29|g920|g923|thrustmaster|fanatec|t150|t300|tmx|t128|driving|sim|b696/i.test(
          p.id,
        )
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

  public triggerForceFeedback(strong = 0.95, weak = 0.75, durationMs = 320): boolean {
    if (!navigator.getGamepads) return false;
    const pads = navigator.getGamepads();
    const candidates: Gamepad[] = [];
    const primary = this.pickActiveGamepadRaw();
    if (primary) candidates.push(primary);
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.connected && !candidates.includes(p)) {
        candidates.push(p);
      }
    }

    let triggered = false;
    const sVal = Math.min(1, Math.max(0.15, strong));
    const wVal = Math.min(1, Math.max(0.1, weak));

    for (const gp of candidates) {
      try {
        const gpAny = gp as unknown as {
          vibrationActuator?: {
            effects?: string[];
            playEffect?: (
              type: string,
              params: {
                startDelay?: number;
                duration: number;
                weakMagnitude: number;
                strongMagnitude: number;
                leftTrigger?: number;
                rightTrigger?: number;
              },
            ) => Promise<string | void>;
          };
          hapticActuators?: Array<{ pulse?: (value: number, duration: number) => Promise<boolean> }>;
        };

        const actuator = gpAny.vibrationActuator;
        if (actuator?.playEffect) {
          triggered = true;
          void actuator
            .playEffect('dual-rumble', {
              startDelay: 0,
              duration: durationMs,
              weakMagnitude: wVal,
              strongMagnitude: sVal,
            })
            .catch(() => {});

          if (!actuator.effects || actuator.effects.includes('trigger-rumble')) {
            void actuator
              .playEffect('trigger-rumble', {
                startDelay: 0,
                duration: Math.round(durationMs * 0.75),
                weakMagnitude: wVal,
                strongMagnitude: sVal,
                leftTrigger: sVal,
                rightTrigger: wVal,
              })
              .catch(() => {});
          }

          // Secondary kick shudder for stronger tactile collision bump
          window.setTimeout(() => {
            void actuator
              .playEffect?.('dual-rumble', {
                startDelay: 0,
                duration: Math.round(durationMs * 0.45),
                weakMagnitude: Math.min(1, wVal * 0.8),
                strongMagnitude: Math.min(1, sVal * 0.7),
              })
              .catch(() => {});
          }, 80);
        }

        if (gpAny.hapticActuators && gpAny.hapticActuators.length > 0) {
          for (const ha of gpAny.hapticActuators) {
            if (ha?.pulse) {
              triggered = true;
              void ha.pulse(sVal, durationMs).catch(() => {});
            }
          }
        }
      } catch {
        // Hardware FFB unsupported by driver
      }
    }
    return triggered;
  }

  private pickActiveGamepad(): RawGamepadSnapshot | null {
    if (!this.config.enabled) return null;
    const list = this.getConnectedGamepads();
    if (list.length === 0) return null;
    if (this.config.preferredGamepadIndex !== null) {
      const preferred = list.find((g) => g.index === this.config.preferredGamepadIndex);
      if (preferred) return preferred;
    }
    const wheel = list.find((g) =>
      /wheel|logitech|g29|g920|g923|thrustmaster|fanatec|t150|t300|tmx|t128|driving|sim|b696/i.test(
        g.id,
      ),
    );
    return wheel ?? list[0];
  }

  private mapPedal(
    raw: number,
    mode: PedalMappingMode,
    invert: boolean,
    isThrottle: boolean,
    calibrated: boolean,
    restValue: number,
    deadzone: number,
    maxPress: number,
    stiffness: number,
    initialRestVal: number | undefined,
  ): number {
    if (!Number.isFinite(raw) || Math.abs(raw) > 1.08) return 0;

    if (!calibrated && initialRestVal !== undefined && Math.abs(initialRestVal) <= 1.08) {
      const deltaFromInit = Math.abs(raw - initialRestVal);
      if (deltaFromInit < Math.max(0.05, deadzone)) {
        return 0;
      }
      const modeMatchesInit =
        (mode === 'rest_positive' && initialRestVal > 0.5) ||
        (mode === 'rest_negative' && initialRestVal < -0.5) ||
        ((mode === 'zero_to_one' || mode === 'zero_to_minus_one' || mode === 'combined_split') &&
          Math.abs(initialRestVal) < 0.35);

      if (!modeMatchesInit) {
        let autoOut = 0;
        if (initialRestVal > 0.5) autoOut = Math.max(0, (initialRestVal - raw) / (initialRestVal + 1));
        else if (initialRestVal < -0.5)
          autoOut = Math.max(0, (raw - initialRestVal) / (1 - initialRestVal));
        else autoOut = Math.min(1, deltaFromInit);

        if (autoOut <= deadzone) return 0;
        const span = Math.max(0.08, maxPress - deadzone);
        const linear = Math.min(1, Math.max(0, (autoOut - deadzone) / span));
        return Math.pow(linear, Math.max(0.35, Math.min(2.8, stiffness)));
      }
    }

    const val = invert ? -raw : raw;
    const rest = calibrated
      ? invert
        ? -restValue
        : restValue
      : mode === 'rest_positive'
        ? 1
        : mode === 'rest_negative'
          ? -1
          : 0;

    let out = 0;
    switch (mode) {
      case 'rest_positive': {
        const denom = Math.max(0.45, rest + 1);
        out = (rest - val) / denom;
        break;
      }
      case 'rest_negative': {
        const denom = Math.max(0.45, 1 - rest);
        out = (val - rest) / denom;
        break;
      }
      case 'zero_to_one': {
        const denom = Math.max(0.35, 1 - rest);
        out = (val - rest) / denom;
        break;
      }
      case 'zero_to_minus_one': {
        const denom = Math.max(0.35, 1 + rest);
        out = (rest - val) / denom;
        break;
      }
      case 'combined_split':
        out = isThrottle ? Math.max(0, rest - val) : Math.max(0, val - rest);
        break;
    }

    out = Math.min(1, Math.max(0, out));
    if (out <= deadzone) return 0;

    const span = Math.max(0.08, maxPress - deadzone);
    const linear = Math.min(1, Math.max(0, (out - deadzone) / span));
    return Math.pow(linear, Math.max(0.35, Math.min(2.8, stiffness)));
  }

  private mapSteering(raw: number): number {
    if (!Number.isFinite(raw) || Math.abs(raw) > 1.08) return 0;
    const v = this.config.steerInvert ? -raw : raw;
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
    this.pendingEvents.toggleMirrors = false;
    this.pendingEvents.toggleFullscreen = false;
    this.pendingEvents.cycleCamera = false;
    this.pendingEvents.setCamera = null;
    this.pendingEvents.cycleTimeOfDay = false;
    this.pendingEvents.toggleTransmission = false;
    this.pendingEvents.toggleMute = false;
    this.pendingEvents.gearUp = false;
    this.pendingEvents.gearDown = false;
    this.pendingEvents.resetCar = false;
    return copy;
  }

  private fireDiscreteCommand(cmd: WheelCommand): void {
    switch (cmd) {
      case 'leftBlinker':
        this.pendingEvents.toggleLeftBlinker = true;
        break;
      case 'rightBlinker':
        this.pendingEvents.toggleRightBlinker = true;
        break;
      case 'headlights':
        this.pendingEvents.toggleHeadlights = true;
        break;
      case 'toggleMirrors':
        this.pendingEvents.toggleMirrors = true;
        break;
      case 'toggleFullscreen':
        this.pendingEvents.toggleFullscreen = true;
        break;
      case 'camera':
        this.pendingEvents.cycleCamera = true;
        break;
      case 'cameraCockpit':
        this.pendingEvents.setCamera = 'cockpit';
        break;
      case 'cameraHood':
        this.pendingEvents.setCamera = 'hood';
        break;
      case 'cameraChase':
        this.pendingEvents.setCamera = 'chase';
        break;
      case 'cameraTopDown':
        this.pendingEvents.setCamera = 'topdown';
        break;
      case 'cycleTimeOfDay':
        this.pendingEvents.cycleTimeOfDay = true;
        break;
      case 'toggleTransmission':
        this.pendingEvents.toggleTransmission = true;
        break;
      case 'toggleMute':
        this.pendingEvents.toggleMute = true;
        break;
      case 'gearUp':
        this.pendingEvents.gearUp = true;
        break;
      case 'gearDown':
        this.pendingEvents.gearDown = true;
        break;
      case 'resetCar':
        this.pendingEvents.resetCar = true;
        break;
      case 'horn':
      case 'handbrake':
      case 'none':
        break;
    }
  }

  public poll(dt: number): ControlInputState {
    const gp = this.pickActiveGamepad();

    let gpHorn = false;
    let gpHandbrake = false;
    if (gp) {
      const bindings = this.config.buttonBindings;
      for (let idx = 0; idx < gp.buttons.length; idx++) {
        const curr = gp.buttons[idx];
        const prev = this.prevGamepadButtons[idx] ?? false;
        const cmd = bindings[idx] ?? 'none';
        if (cmd === 'none') continue;

        if (cmd === 'horn' && curr) gpHorn = true;
        if (cmd === 'handbrake' && curr) gpHandbrake = true;

        if (curr && !prev) {
          this.fireDiscreteCommand(cmd);
        }
      }
      this.prevGamepadButtons = [...gp.buttons];
    } else {
      this.prevGamepadButtons = [];
    }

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

    let steer = this.keySteerSmooth;
    let throttle = this.keyThrottleSmooth;
    let brake = this.keyBrakeSmooth;
    let usingWheel = false;

    if (this.config.mouseSteering && !kLeft && !kRight) {
      steer = this.mouseSteerNormalized;
    }

    if (gp) {
      usingWheel = true;
      const initRest = this.initialAxisRest.get(gp.index);
      const rawSteer = gp.axes[this.config.steerAxis] ?? 0;
      const gpSteer = this.mapSteering(rawSteer);
      if (Math.abs(gpSteer) > 0.001 || (!kLeft && !kRight && !this.config.mouseSteering)) {
        steer = gpSteer;
      }

      if (gp.axes.length > this.config.throttleAxis) {
        const rawT = gp.axes[this.config.throttleAxis] ?? 0;
        const gpT = this.mapPedal(
          rawT,
          this.config.throttleMode,
          this.config.throttleInvert,
          true,
          this.config.throttleCalibrated,
          this.config.throttleRestValue,
          this.config.throttleDeadzone,
          this.config.throttleMaxPress,
          this.config.throttleStiffness,
          initRest?.[this.config.throttleAxis],
        );
        if (!kGas) throttle = gpT;
      }
      if (gp.axes.length > this.config.brakeAxis) {
        const rawB = gp.axes[this.config.brakeAxis] ?? 0;
        const gpB = this.mapPedal(
          rawB,
          this.config.brakeMode,
          this.config.brakeInvert,
          false,
          this.config.brakeCalibrated,
          this.config.brakeRestValue,
          this.config.brakeDeadzone,
          this.config.brakeMaxPress,
          this.config.brakeStiffness,
          initRest?.[this.config.brakeAxis],
        );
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
