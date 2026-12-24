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
  { value: 'cameraBumper', label: 'Вид: Бампер (Спорт)' },
  { value: 'cameraHood', label: 'Вид: Капот' },
  { value: 'cameraChase', label: 'Вид: Зовні (За авто)' },
  { value: 'cameraOrbit', label: 'Вид: Огляд 360° (З усіх сторін)' },
  { value: 'cameraTopDown', label: 'Вид: Зверху' },
  { value: 'cycleTimeOfDay', label: 'Час доби (День / Вечір / Ніч)' },
  { value: 'toggleTractionControl', label: 'Трекшн-контроль TC / Дрифт' },
  { value: 'toggleDoors', label: 'Відкрити / закрити двері' },
  { value: 'toggleMute', label: 'Звук (увімкн./вимкн.)' },
  { value: 'horn', label: 'Клаксон' },
  { value: 'handbrake', label: 'Ручне гальмо' },
  { value: 'gearUp', label: 'Режим вперед (D)' },
  { value: 'gearDown', label: 'Задній хід (R)' },
  { value: 'resetCar', label: 'Повернути авто на старт' },
  { value: 'toggleExitCar', label: 'Вийти з авто / Сісти в авто (V)' },
  { value: 'cycleJailPose', label: 'Сісти на лавку / ліжко (B)' },
  { value: 'acceptTaxiOrder', label: 'Таксі: Прийняти замовлення (Y)' },
  { value: 'toggleTaxiAction', label: 'Таксі: Посадити / висадити пасажира (P)' },
];

export const DEFAULT_BUTTON_BINDINGS: Record<number, WheelCommand> = {
  0: 'horn', // A / нижня кнопка
  1: 'handbrake', // B / права кнопка
  2: 'headlights', // X / ліва кнопка
  3: 'camera', // Y / верхня кнопка
  4: 'leftBlinker', // Лівий підрульовий перемикач / LB
  5: 'rightBlinker', // Правий підрульовий перемикач / RB
  6: 'gearDown', // - / View -> R
  7: 'gearUp', // + / Menu -> D
  8: 'resetCar', // Додаткова кнопка повернення
  9: 'toggleMirrors', // Дзеркала заднього виду
  10: 'cycleTimeOfDay', // Час доби
  11: 'toggleTractionControl', // Трекшн-контроль TC / Дрифт
};

export const DEFAULT_WHEEL_CONFIG: WheelCalibrationConfig = {
  enabled: true,
  preferredGamepadIndex: null,
  steerAxis: 0,
  steerInvert: false,
  steerDeadzone: 0.02,
  steerLinearity: 1.0,
  steerStiffness: 1.0,
  steerDamper: 0.1,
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
  ffbEnabled: true,
  ffbGain: 0.85,
  ffbSpring: 0.8,
  ffbDamper: 0.75,
  ffbRoadEffects: 0.65,
  ffbBridgeEnabled: false,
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
  setCamera: 'cockpit' | 'bumper' | 'hood' | 'chase' | 'orbit' | 'topdown' | null;
  cycleTimeOfDay: boolean;
  toggleTransmission: boolean;
  toggleTractionControl: boolean;
  toggleDoors: boolean;
  toggleMute: boolean;
  gearUp: boolean;
  gearDown: boolean;
  resetCar: boolean;
  toggleExitCar: boolean;
  cycleJailPose: boolean;
  acceptTaxiOrder: boolean;
  declineTaxiOrder: boolean;
  toggleTaxiAction: boolean;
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

interface HIDReportItemLike {
  reportSize?: number;
  reportCount?: number;
  logicalMinimum?: number;
  logicalMaximum?: number;
  isConstant?: boolean;
  isArray?: boolean;
  usages?: number[];
  usageMinimum?: number;
  usageMaximum?: number;
}

interface HIDReportInfoLike {
  reportId?: number;
  items?: HIDReportItemLike[];
}

interface HIDCollectionInfoLike {
  usagePage?: number;
  usage?: number;
  inputReports?: HIDReportInfoLike[];
  outputReports?: HIDReportInfoLike[];
  featureReports?: HIDReportInfoLike[];
}

interface HIDInputReportEventLike {
  reportId: number;
  data: DataView;
}

interface HIDDeviceLike {
  opened: boolean;
  vendorId: number;
  productId: number;
  productName?: string;
  collections?: HIDCollectionInfoLike[];
  open(): Promise<void>;
  close(): Promise<void>;
  sendReport(reportId: number, data: BufferSource): Promise<void>;
  addEventListener?(type: string, listener: (e: HIDInputReportEventLike) => void): void;
  removeEventListener?(type: string, listener: (e: HIDInputReportEventLike) => void): void;
}

interface NavigatorWithHID extends Navigator {
  hid?: {
    requestDevice(options: {
      filters: Array<{ vendorId?: number; productId?: number; usagePage?: number; usage?: number }>;
    }): Promise<HIDDeviceLike[]>;
    getDevices(): Promise<HIDDeviceLike[]>;
  };
}

export interface ForceFeedbackResult {
  ok: boolean;
  method: 'webhid' | 'bridge' | 'gamepad' | 'none';
  message: string;
}

export interface FfbSimulationState {
  speedKmh: number;
  steerInput: number; // -1 .. +1
  driftIntensity: number; // 0 .. 1
  lateralLoad: number; // -1 .. +1
  onRoughSurface: boolean;
  absActive: boolean;
  paused: boolean;
}

export interface FfbTelemetrySnapshot {
  enabled: boolean;
  activeMethod: 'webhid' | 'bridge' | 'gamepad' | 'driver_only';
  hidWriteStatus: 'idle' | 'ok' | 'blocked';
  bridgeConnected: boolean;
  constantForce: number; // -1 .. +1
  spring: number; // 0 .. 1
  damper: number; // 0 .. 1
  vibration: number; // 0 .. 1
  lastError: string | null;
}

export interface GamepadDiagnostics {
  apiSupported: boolean;
  blockedByPolicy: boolean;
  inIframe: boolean;
  gamepadCount: number;
  webHidSupported: boolean;
  webHidConnected: boolean;
  webHidName: string | null;
  webHidReceivingInput: boolean;
  webHidAxesCount: number;
  lastError: string | null;
}

interface HidDecodedField {
  kind: 'axis' | 'hat' | 'button';
  bitOffset: number;
  bitSize: number;
  signed: boolean;
  logicalMin: number;
  logicalMax: number;
  orderKey: number;
}

function readHidBits(data: DataView, bitOffset: number, bitSize: number, signed: boolean): number {
  let val = 0;
  for (let i = 0; i < bitSize; i++) {
    const bitPos = bitOffset + i;
    const byteIdx = bitPos >> 3;
    if (byteIdx >= data.byteLength) break;
    const bitInByte = bitPos & 7;
    if ((data.getUint8(byteIdx) >> bitInByte) & 1) {
      val |= 1 << i;
    }
  }
  if (signed && bitSize > 0 && bitSize < 32) {
    const signBit = 1 << (bitSize - 1);
    if (val & signBit) {
      val -= 1 << bitSize;
    }
  } else if (!signed && bitSize === 32) {
    val = val >>> 0;
  }
  return val;
}

export class InputManager {
  public config: WheelCalibrationConfig;
  private keys = new Set<string>();
  private prevGamepadButtons: boolean[] = [];
  private initialAxisRest = new Map<number, number[]>();
  private hidDevice: HIDDeviceLike | null = null;
  private hidSnapshot: RawGamepadSnapshot | null = null;
  private hidLastInputAt = 0;
  private hidReportMap = new Map<number, HidDecodedField[]>();
  private onHidInputReportBound: ((e: HIDInputReportEventLike) => void) | null = null;
  private gamepadBlockedByPolicy = false;
  private lastGamepadError: string | null = null;
  private mouseSteerNormalized = 0;
  private keySteerSmooth = 0;
  private keyThrottleSmooth = 0;
  private keyBrakeSmooth = 0;
  private wheelSteerSmoothed = 0;
  private prevSteerForFfb = 0;
  private steerAngularVel = 0;
  private hidInitialized = false;
  private hidWriteBusy = false;
  private hidWriteStatus: 'idle' | 'ok' | 'blocked' = 'idle';
  private hidLastError: string | null = null;
  private ffbLastDispatchAt = 0;
  private ffbLastRumbleAt = 0;
  private ffbActiveIdleSent = true;
  private ffbTestHoldUntil = 0;
  private ffbTelemetry: FfbTelemetrySnapshot = {
    enabled: true,
    activeMethod: 'driver_only',
    hidWriteStatus: 'idle',
    bridgeConnected: false,
    constantForce: 0,
    spring: 0,
    damper: 0,
    vibration: 0,
    lastError: null,
  };
  private bridgeWs: WebSocket | null = null;
  private bridgeLastAttemptAt = 0;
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
    toggleTractionControl: false,
    toggleDoors: false,
    toggleMute: false,
    gearUp: false,
    gearDown: false,
    resetCar: false,
    toggleExitCar: false,
    cycleJailPose: false,
    acceptTaxiOrder: false,
    declineTaxiOrder: false,
    toggleTaxiAction: false,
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
    void this.tryAutoAttachWebHid();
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

  public applyPreset(preset: 't248' | 'logitech' | 'xinput'): WheelCalibrationConfig {
    const base: WheelCalibrationConfig = {
      ...this.config,
      buttonBindings: { ...this.config.buttonBindings },
    };

    if (preset === 't248') {
      base.steerAxis = 0;
      base.steerInvert = false;
      base.steerMaxAngleDeg = 900;
      base.steerLinearity = 1.0;
      base.steerStiffness = 1.0;
      base.steerDamper = 0.08;
      base.throttleAxis = 1;
      base.throttleMode = 'rest_positive';
      base.throttleInvert = false;
      base.throttleRestValue = 1;
      base.throttleCalibrated = false;
      base.brakeAxis = 5;
      base.brakeMode = 'rest_positive';
      base.brakeInvert = false;
      base.brakeRestValue = 1;
      base.brakeCalibrated = false;
      base.ffbEnabled = true;
      base.ffbGain = 0.9;
      base.ffbSpring = 0.85;
      base.ffbDamper = 0.8;
      base.ffbRoadEffects = 0.7;
    } else if (preset === 'logitech') {
      base.steerAxis = 0;
      base.steerInvert = false;
      base.steerMaxAngleDeg = 900;
      base.steerLinearity = 1.0;
      base.steerStiffness = 1.0;
      base.steerDamper = 0.08;
      base.throttleAxis = 1;
      base.throttleMode = 'rest_positive';
      base.throttleInvert = false;
      base.throttleRestValue = 1;
      base.throttleCalibrated = false;
      base.brakeAxis = 2;
      base.brakeMode = 'rest_positive';
      base.brakeInvert = false;
      base.brakeRestValue = 1;
      base.brakeCalibrated = false;
      base.ffbEnabled = true;
      base.ffbGain = 0.85;
      base.ffbSpring = 0.8;
      base.ffbDamper = 0.75;
      base.ffbRoadEffects = 0.65;
    } else {
      base.steerAxis = 0;
      base.steerInvert = false;
      base.steerMaxAngleDeg = 540;
      base.steerLinearity = 1.25;
      base.steerStiffness = 1.1;
      base.steerDamper = 0.25;
      base.throttleAxis = 5;
      base.throttleMode = 'rest_negative';
      base.throttleInvert = false;
      base.throttleRestValue = -1;
      base.throttleCalibrated = false;
      base.brakeAxis = 4;
      base.brakeMode = 'rest_negative';
      base.brakeInvert = false;
      base.brakeRestValue = -1;
      base.brakeCalibrated = false;
      base.ffbEnabled = true;
      base.ffbGain = 0.75;
      base.ffbSpring = 0.55;
      base.ffbDamper = 0.4;
      base.ffbRoadEffects = 0.7;
    }

    this.saveConfig(base);
    return this.config;
  }

  public exportConfigJson(): string {
    return JSON.stringify(this.config, null, 2);
  }

  public importConfigJson(rawJson: string): WheelCalibrationConfig {
    const parsed = JSON.parse(rawJson) as Partial<WheelCalibrationConfig>;
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Невірний формат файлу налаштувань.');
    }
    const merged: WheelCalibrationConfig = {
      ...DEFAULT_WHEEL_CONFIG,
      ...parsed,
      buttonBindings: {
        ...DEFAULT_BUTTON_BINDINGS,
        ...(parsed.buttonBindings ?? {}),
      },
    };
    this.saveConfig(merged);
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
    this.stopForceFeedback();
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
      if (code === 'KeyT') this.pendingEvents.toggleTractionControl = true;
      if (code === 'KeyG') this.pendingEvents.toggleDoors = true;
      if (code === 'KeyX' || code === 'BracketRight' || code === 'Period') {
        this.pendingEvents.gearUp = true;
      }
      if (code === 'KeyZ' || code === 'BracketLeft' || code === 'Comma') {
        this.pendingEvents.gearDown = true;
      }
      if (code === 'KeyR') this.pendingEvents.resetCar = true;
      if (code === 'KeyV') this.pendingEvents.toggleExitCar = true;
      if (code === 'KeyB') this.pendingEvents.cycleJailPose = true;
      if (code === 'KeyY') this.pendingEvents.acceptTaxiOrder = true;
      if (code === 'KeyN') this.pendingEvents.declineTaxiOrder = true;
      if (code === 'KeyP') this.pendingEvents.toggleTaxiAction = true;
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

  public getGamepadDiagnostics(): GamepadDiagnostics {
    let rawCount = 0;
    const apiSupported = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function';
    if (apiSupported) {
      try {
        const pads = navigator.getGamepads();
        for (let i = 0; i < pads.length; i++) {
          if (pads[i]?.connected) rawCount++;
        }
        this.gamepadBlockedByPolicy = false;
        this.lastGamepadError = null;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.lastGamepadError = msg;
        if (/policy|permission|security/i.test(msg)) {
          this.gamepadBlockedByPolicy = true;
        }
      }
    }

    let inIframe = false;
    try {
      inIframe = window.self !== window.top;
    } catch {
      inIframe = true;
    }

    const receiving =
      this.hidSnapshot !== null && Date.now() - this.hidLastInputAt < 30000;

    return {
      apiSupported,
      blockedByPolicy: this.gamepadBlockedByPolicy,
      inIframe,
      gamepadCount: rawCount,
      webHidSupported: this.isWebHidSupported(),
      webHidConnected: this.hidDevice !== null,
      webHidName: this.getWebHidDeviceName(),
      webHidReceivingInput: receiving,
      webHidAxesCount: this.hidSnapshot?.axes.length ?? 0,
      lastError: this.lastGamepadError,
    };
  }

  private buildHidReportMap(dev: HIDDeviceLike): void {
    this.hidReportMap.clear();
    const collections = dev.collections ?? [];

    for (const col of collections) {
      for (const rep of col.inputReports ?? []) {
        const rid = rep.reportId ?? 0;
        if (this.hidReportMap.has(rid)) continue;
        const fields: HidDecodedField[] = [];
        let bitOffset = 0;

        for (const item of rep.items ?? []) {
          const size = Math.max(1, item.reportSize ?? 8);
          const count = Math.max(1, item.reportCount ?? 1);
          const lMin = item.logicalMinimum ?? 0;
          const lMax = item.logicalMaximum ?? (size >= 16 ? 65535 : 255);
          const signed = lMin < 0;

          if (item.isConstant) {
            bitOffset += size * count;
            continue;
          }

          for (let c = 0; c < count; c++) {
            let fullUsage = 0;
            if (item.usages && item.usages.length > 0) {
              fullUsage = item.usages[Math.min(c, item.usages.length - 1)] ?? 0;
            } else if (item.usageMinimum !== undefined) {
              fullUsage = item.usageMinimum + c;
            }

            const usagePage = (fullUsage >>> 16) & 0xffff;
            const usageId = fullUsage & 0xffff;

            if (usagePage === 0x09 || (size === 1 && lMax <= 1)) {
              fields.push({
                kind: 'button',
                bitOffset,
                bitSize: size,
                signed: false,
                logicalMin: lMin,
                logicalMax: lMax,
                orderKey: usageId || fields.length,
              });
            } else if (usagePage === 0x01 && usageId === 0x39) {
              fields.push({
                kind: 'hat',
                bitOffset,
                bitSize: size,
                signed,
                logicalMin: lMin,
                logicalMax: lMax,
                orderKey: 999,
              });
            } else if (
              size >= 8 &&
              (usagePage === 0x01 || usagePage === 0x02 || usagePage === 0)
            ) {
              fields.push({
                kind: 'axis',
                bitOffset,
                bitSize: size,
                signed,
                logicalMin: lMin,
                logicalMax: lMax,
                orderKey: usageId || bitOffset,
              });
            }

            bitOffset += size;
          }
        }

        if (fields.length > 0) {
          this.hidReportMap.set(rid, fields);
        }
      }
    }
  }

  private handleHidInputReport(e: HIDInputReportEventLike): void {
    const devName = this.getWebHidDeviceName() ?? 'USB Wheel';
    const fields = this.hidReportMap.get(e.reportId) ?? this.hidReportMap.get(0);
    const axes: number[] = [];
    const buttons: boolean[] = [];

    if (fields && fields.length > 0) {
      for (const f of fields) {
        const raw = readHidBits(e.data, f.bitOffset, f.bitSize, f.signed);
        if (f.kind === 'button') {
          buttons.push(raw > 0);
        } else if (f.kind === 'hat') {
          axes.push(1.3);
        } else {
          const span = Math.max(1, f.logicalMax - f.logicalMin);
          const norm = ((raw - f.logicalMin) / span) * 2 - 1;
          axes.push(Math.max(-1, Math.min(1, norm)));
        }
      }
    } else if (e.data.byteLength >= 4) {
      // Fallback for vendor-specific wheel reports without standard desktop descriptor items
      const pairCount = Math.min(8, Math.floor(e.data.byteLength / 2));
      for (let i = 0; i < pairCount; i++) {
        const u16 = e.data.getUint16(i * 2, true);
        axes.push((u16 / 65535) * 2 - 1);
      }
    }

    if (axes.length === 0 && buttons.length === 0) return;

    this.hidLastInputAt = Date.now();
    this.hidSnapshot = {
      index: 99,
      id: `[WebHID] ${devName}`,
      axes,
      buttons,
    };
    if (!this.initialAxisRest.has(99)) {
      this.initialAxisRest.set(99, [...axes]);
    }
  }

  private async attachHidDevice(dev: HIDDeviceLike): Promise<void> {
    if (this.hidDevice && this.onHidInputReportBound && this.hidDevice !== dev) {
      this.hidDevice.removeEventListener?.('inputreport', this.onHidInputReportBound);
    }

    if (!dev.opened) {
      await dev.open();
    }
    this.hidDevice = dev;
    this.hidInitialized = false;
    this.hidWriteStatus = 'idle';
    this.hidLastError = null;
    this.buildHidReportMap(dev);

    if (this.onHidInputReportBound) {
      dev.removeEventListener?.('inputreport', this.onHidInputReportBound);
    }
    this.onHidInputReportBound = (ev: HIDInputReportEventLike) => {
      this.handleHidInputReport(ev);
    };
    dev.addEventListener?.('inputreport', this.onHidInputReportBound);
  }

  private async tryAutoAttachWebHid(): Promise<void> {
    const nav = navigator as NavigatorWithHID;
    if (!nav.hid?.getDevices) return;
    try {
      const granted = await nav.hid.getDevices();
      const preferred =
        granted.find((d) => d.vendorId === 0x044f || d.vendorId === 0x046d || d.vendorId === 0x0eb7) ??
        granted[0];
      if (preferred) {
        await this.attachHidDevice(preferred);
      }
    } catch {
      // Ignore silent auto-reconnect errors
    }
  }

  public getConnectedGamepads(): RawGamepadSnapshot[] {
    const list: RawGamepadSnapshot[] = [];
    if (navigator.getGamepads) {
      try {
        const pads = navigator.getGamepads();
        this.gamepadBlockedByPolicy = false;
        this.lastGamepadError = null;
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
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        this.lastGamepadError = msg;
        if (/policy|permission|security/i.test(msg)) {
          this.gamepadBlockedByPolicy = true;
        }
      }
    }

    if (this.hidSnapshot && (list.length === 0 || Date.now() - this.hidLastInputAt < 30000)) {
      list.push({
        index: this.hidSnapshot.index,
        id: this.hidSnapshot.id,
        axes: [...this.hidSnapshot.axes],
        buttons: [...this.hidSnapshot.buttons],
      });
    }

    return list;
  }

  private pickActiveGamepadRaw(): Gamepad | null {
    if (!this.config.enabled || !navigator.getGamepads) return null;
    try {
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
          /wheel|logitech|g29|g920|g923|thrustmaster|fanatec|t150|t300|tmx|t128|t248|driving|sim|b696/i.test(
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
    } catch {
      // Ignore policy blocks
    }
    return null;
  }

  public isWebHidSupported(): boolean {
    return typeof navigator !== 'undefined' && Boolean((navigator as NavigatorWithHID).hid);
  }

  public getWebHidDeviceName(): string | null {
    if (!this.hidDevice) return null;
    const vid = this.hidDevice.vendorId.toString(16).padStart(4, '0');
    const pid = this.hidDevice.productId.toString(16).padStart(4, '0');
    return this.hidDevice.productName || `HID ${vid}:${pid}`;
  }

  private getReportByteLength(rep: HIDReportInfoLike): number {
    const bits = (rep.items ?? []).reduce(
      (sum, item) => sum + (item.reportSize ?? 8) * (item.reportCount ?? 1),
      0,
    );
    if (bits > 0) return Math.max(1, Math.ceil(bits / 8));
    return rep.reportId === 0x60 ? 63 : 8;
  }

  public async connectWebHidFfb(): Promise<{
    ok: boolean;
    deviceName: string | null;
    message: string;
  }> {
    const nav = navigator as NavigatorWithHID;
    if (!nav.hid) {
      return {
        ok: false,
        deviceName: null,
        message: 'WebHID недоступний у цьому браузері (потрібен Chrome або Edge по HTTPS).',
      };
    }

    try {
      const devices = await nav.hid.requestDevice({
        filters: [
          { vendorId: 0x044f, productId: 0xb696 }, // Thrustmaster T248
          { vendorId: 0x044f }, // Thrustmaster wheels
          { vendorId: 0x046d }, // Logitech wheels
          { vendorId: 0x0eb7 }, // Fanatec wheels
          { vendorId: 0x346e }, // Moza wheels
          { vendorId: 0x11ff }, // PXN wheels
          { usagePage: 0x01, usage: 0x04 }, // Generic HID Joystick / Racing Wheel
          { usagePage: 0x01, usage: 0x05 }, // Generic HID Gamepad
          { usagePage: 0x01, usage: 0x08 }, // Multi-axis Controller
          { usagePage: 0x0f }, // USB HID Physical Interface Device (PID FFB)
        ],
      });

      const dev = devices[0];
      if (!dev) {
        return {
          ok: false,
          deviceName: null,
          message: 'Пристрій не обрано у вікні браузера.',
        };
      }

      await this.attachHidDevice(dev);

      const collections = dev.collections ?? [];
      const hasPid = collections.some((c) => c.usagePage === 0x0f);
      const outReports = collections.flatMap((c) => c.outputReports ?? []);
      const inReports = collections.flatMap((c) => c.inputReports ?? []);
      const hasTm60 = outReports.some((r) => r.reportId === 0x60);
      const devName = this.getWebHidDeviceName();

      if (inReports.length > 0) {
        return {
          ok: true,
          deviceName: devName,
          message: `Підключено ${devName} через прямий USB (WebHID). Покрутіть руль або натисніть педаль — осі мають з’явитися автоматично.`,
        };
      }

      if (outReports.length === 0) {
        return {
          ok: true,
          deviceName: devName,
          message: `Підключено ${devName}, але Windows не відкрив вихідних каналів для браузера.`,
        };
      }

      if (hasPid || hasTm60) {
        return {
          ok: true,
          deviceName: devName,
          message: `Підключено ${devName} (знайдено FFB-канал: ${hasPid ? 'HID PID' : 'Thrustmaster 0x60'}). Натисніть «Перевірити віддачу руля».`,
        };
      }

      const ids = outReports.map((r) => `0x${(r.reportId ?? 0).toString(16)}`).join(', ');
      return {
        ok: true,
        deviceName: devName,
        message: `Підключено ${devName} (звіти ${ids}). Якщо осі ще не з’явилися, натисніть кнопку на рулі або перевірте драйвер Windows.`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        deviceName: null,
        message: `Не вдалося відкрити WebHID: ${msg}`,
      };
    }
  }

  private async trySendWebHidPulse(
    strength: number,
    durationMs: number,
    dirSign: number,
  ): Promise<{ sent: boolean; hasFfbChannel: boolean; summary?: string; reason?: string }> {
    let dev = this.hidDevice;
    const nav = navigator as NavigatorWithHID;
    if (!dev && nav.hid?.getDevices) {
      try {
        const granted = await nav.hid.getDevices();
        if (granted.length > 0) {
          dev = granted[0];
          this.hidDevice = dev;
        }
      } catch {
        // Ignore auto-probe error
      }
    }

    if (!dev) {
      return { sent: false, hasFfbChannel: false, reason: 'no_hid' };
    }

    try {
      if (!dev.opened) {
        await dev.open();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { sent: false, hasFfbChannel: false, reason: `open_failed:${msg}` };
    }

    const collections = dev.collections ?? [];
    const pidCollection = collections.find((c) => c.usagePage === 0x0f);
    const outReports = [
      ...(pidCollection?.outputReports ?? []),
      ...collections.flatMap((c) => (c === pidCollection ? [] : c.outputReports ?? [])),
    ];

    if (outReports.length === 0) {
      return { sent: false, hasFfbChannel: false, reason: 'no_output_reports' };
    }

    const hasPid = Boolean(pidCollection && (pidCollection.outputReports?.length ?? 0) > 0);
    const hasTm60 = outReports.some((r) => r.reportId === 0x60);
    const hasFfbChannel = hasPid || hasTm60;

    const sgn = dirSign >= 0 ? 1 : -1;
    const mag = Math.round(Math.min(127, Math.max(28, strength * 127))) * sgn;
    const lo = mag & 0xff;
    const hi = (mag >> 8) & 0xff;
    const gainByte = Math.round(Math.min(255, Math.max(110, strength * 255)));

    let anySent = false;
    let lastError = '';
    const sentDetails: string[] = [];

    const triedIds = new Set<number>();
    for (const rep of outReports) {
      const rid = rep.reportId ?? 0;
      if (triedIds.has(rid)) continue;
      triedIds.add(rid);

      const byteLen = this.getReportByteLength(rep);
      const makeBuf = (bytes: number[]): Uint8Array<ArrayBuffer> => {
        const buf = new Uint8Array(new ArrayBuffer(byteLen));
        for (let k = 0; k < Math.min(bytes.length, byteLen); k++) {
          buf[k] = bytes[k];
        }
        return buf;
      };

      try {
        if (dev.vendorId === 0x044f && rid === 0x60) {
          // Thrustmaster vendor FFB report 0x60 (gain + open + constant-force pulse, then restore autocenter)
          await dev.sendReport(rid, makeBuf([0x43, gainByte]));
          await dev.sendReport(rid, makeBuf([0x01, 0x05]));
          await dev.sendReport(rid, makeBuf([0x00, 0x01, lo, hi, 0x00, 0x00]));
          window.setTimeout(() => {
            void dev?.sendReport(rid, makeBuf([0x00, 0x01, 0x00, 0x00, 0x00, 0x00])).catch(() => {});
            void dev?.sendReport(rid, makeBuf([0x01, 0x04])).catch(() => {});
          }, durationMs);
        } else {
          const startBytes =
            rid === 0x0d || rid === 0x0a
              ? [gainByte]
              : [0x01, lo, hi, 0x00, 0x00, 0x00, 0x00];
          await dev.sendReport(rid, makeBuf(startBytes));
          window.setTimeout(() => {
            const stopBytes =
              rid === 0x0d || rid === 0x0a
                ? [0x00]
                : [0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00];
            void dev?.sendReport(rid, makeBuf(stopBytes)).catch(() => {});
          }, durationMs);
        }
        anySent = true;
        sentDetails.push(`0x${rid.toString(16)}(${byteLen}B)`);
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }
    }

    if (anySent) {
      return { sent: true, hasFfbChannel, summary: sentDetails.join(', ') };
    }
    return { sent: false, hasFfbChannel, reason: lastError || 'blocked_by_os_driver' };
  }

  public getFfbTelemetry(): FfbTelemetrySnapshot {
    return { ...this.ffbTelemetry };
  }

  public ensureBridgeConnection(): void {
    if (!this.config.ffbBridgeEnabled) {
      if (this.bridgeWs) {
        try {
          this.bridgeWs.close();
        } catch {
          // ignore
        }
        this.bridgeWs = null;
      }
      return;
    }
    if (
      this.bridgeWs &&
      (this.bridgeWs.readyState === WebSocket.OPEN ||
        this.bridgeWs.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    const now = Date.now();
    if (now - this.bridgeLastAttemptAt < 5000) return;
    this.bridgeLastAttemptAt = now;
    try {
      const ws = new WebSocket('ws://127.0.0.1:24890');
      ws.onopen = () => {
        this.ffbTelemetry.bridgeConnected = true;
      };
      ws.onclose = () => {
        this.ffbTelemetry.bridgeConnected = false;
        if (this.bridgeWs === ws) this.bridgeWs = null;
      };
      ws.onerror = () => {
        this.ffbTelemetry.bridgeConnected = false;
      };
      this.bridgeWs = ws;
    } catch {
      this.ffbTelemetry.bridgeConnected = false;
    }
  }

  private async writeContinuousWebHidFfb(
    constantForce: number,
    spring: number,
    damper: number,
  ): Promise<void> {
    const dev = this.hidDevice;
    if (!dev || !dev.opened || this.hidWriteBusy) return;

    const collections = dev.collections ?? [];
    const pidCollection = collections.find((c) => c.usagePage === 0x0f);
    const tmReport = collections
      .flatMap((c) => c.outputReports ?? [])
      .find((r) => r.reportId === 0x60);
    const pidReport = pidCollection?.outputReports?.[0];
    const targetReport = tmReport ?? pidReport;
    if (!targetReport) return;

    const rid = targetReport.reportId ?? 0;
    const byteLen = this.getReportByteLength(targetReport);
    const makeBuf = (bytes: number[]): Uint8Array<ArrayBuffer> => {
      const buf = new Uint8Array(new ArrayBuffer(byteLen));
      for (let k = 0; k < Math.min(bytes.length, byteLen); k++) {
        buf[k] = bytes[k];
      }
      return buf;
    };

    const gainByte = Math.round(Math.min(255, Math.max(0, this.config.ffbGain * 255)));
    const signedForce = Math.round(Math.max(-1, Math.min(1, constantForce)) * 127);
    const lo = signedForce & 0xff;
    const hi = (signedForce >> 8) & 0xff;
    const springByte = Math.round(Math.max(0, Math.min(1, spring)) * 255);
    const damperByte = Math.round(Math.max(0, Math.min(1, damper)) * 255);

    this.hidWriteBusy = true;
    try {
      if (dev.vendorId === 0x044f && rid === 0x60) {
        if (!this.hidInitialized) {
          await dev.sendReport(rid, makeBuf([0x43, gainByte]));
          await dev.sendReport(rid, makeBuf([0x01, 0x05]));
          this.hidInitialized = true;
        }
        await dev.sendReport(rid, makeBuf([0x00, 0x01, lo, hi, springByte, damperByte]));
      } else {
        await dev.sendReport(rid, makeBuf([0x01, lo, hi, springByte, damperByte, 0x00, 0x00]));
      }
      this.hidWriteStatus = 'ok';
      this.hidLastError = null;
    } catch (err) {
      this.hidWriteStatus = 'blocked';
      this.hidLastError = err instanceof Error ? err.message : String(err);
    } finally {
      this.hidWriteBusy = false;
    }
  }

  public stopForceFeedback(): void {
    this.ffbTestHoldUntil = 0;
    this.ffbTelemetry.constantForce = 0;
    this.ffbTelemetry.spring = 0;
    this.ffbTelemetry.damper = 0;
    this.ffbTelemetry.vibration = 0;

    if (this.bridgeWs && this.bridgeWs.readyState === WebSocket.OPEN) {
      try {
        this.bridgeWs.send(
          JSON.stringify({
            type: 'ffb',
            gain: 0,
            spring: 0,
            damper: 0,
            constantForce: 0,
            vibration: 0,
            maxAngleDeg: this.config.steerMaxAngleDeg,
          }),
        );
      } catch {
        // ignore
      }
    }

    if (!this.ffbActiveIdleSent && this.hidDevice?.opened && this.hidDevice.vendorId !== 0x044f) {
      this.ffbActiveIdleSent = true;
      void this.writeContinuousWebHidFfb(0, 0, 0);
    }
  }

  public updateForceFeedback(dt: number, sim: FfbSimulationState): void {
    const enabled = Boolean(this.config.ffbEnabled);
    this.ffbTelemetry.enabled = enabled;
    const bridgeOpen = this.bridgeWs?.readyState === WebSocket.OPEN;
    this.ffbTelemetry.bridgeConnected = Boolean(bridgeOpen);
    this.ffbTelemetry.hidWriteStatus = this.hidWriteStatus;
    this.ffbTelemetry.lastError = this.hidLastError;

    if (this.config.ffbBridgeEnabled) {
      this.ensureBridgeConnection();
    }

    if (Date.now() < this.ffbTestHoldUntil) {
      return;
    }

    if (!enabled || sim.paused) {
      this.stopForceFeedback();
      return;
    }

    const gain = Math.max(0.1, Math.min(1, this.config.ffbGain ?? 0.85));
    const speedFactor = Math.min(1, Math.max(0, sim.speedKmh) / 95);

    // Speed-sensitive centering spring + steering damper stiffness
    const spring = Math.min(
      1,
      (0.24 + speedFactor * 0.76) * (this.config.ffbSpring ?? 0.8) * gain,
    );
    const damper = Math.min(
      1,
      (0.28 + (this.config.steerDamper ?? 0.45) * 0.55) * (this.config.ffbDamper ?? 0.75) * gain,
    );

    // Constant aligning torque + velocity damping resistance + drift countersteer pull
    const springPull = -sim.steerInput * spring * 0.72;
    const dampingTorque = -Math.max(-0.55, Math.min(0.55, this.steerAngularVel * 0.14)) * damper;
    const lateralAlign = -sim.lateralLoad * (0.45 + speedFactor * 0.35) * gain;
    const constantForce = Math.max(-1, Math.min(1, springPull * 0.65 + lateralAlign * 0.55 + dampingTorque));

    const roughTerm = sim.onRoughSurface && sim.speedKmh > 6 ? 0.55 : 0;
    const absTerm = sim.absActive && sim.speedKmh > 12 ? 0.65 : 0;
    const driftTerm = sim.driftIntensity * 0.45;
    const vibration = Math.min(
      1,
      Math.max(roughTerm, absTerm, driftTerm) * (this.config.ffbRoadEffects ?? 0.65) * gain,
    );

    this.ffbTelemetry.constantForce = constantForce;
    this.ffbTelemetry.spring = spring;
    this.ffbTelemetry.damper = damper;
    this.ffbTelemetry.vibration = vibration;
    this.ffbTelemetry.activeMethod = bridgeOpen
      ? 'bridge'
      : this.hidDevice && this.hidWriteStatus === 'ok'
        ? 'webhid'
        : 'driver_only';

    const now = performance.now();
    if (now - this.ffbLastDispatchAt >= 36) {
      this.ffbLastDispatchAt = now;
      this.ffbActiveIdleSent = false;

      if (bridgeOpen && this.bridgeWs) {
        try {
          this.bridgeWs.send(
            JSON.stringify({
              type: 'ffb',
              gain,
              spring,
              damper,
              constantForce,
              vibration,
              maxAngleDeg: this.config.steerMaxAngleDeg,
            }),
          );
        } catch {
          // ignore
        }
      }

      // Do not send continuous WebHID FFB frames to Thrustmaster (0x044f) when no DirectInput bridge is used,
      // because opening 0x60 FFB mode in Chrome disables the wheel's built-in hardware centering stiffness.
      if (this.hidDevice?.opened && this.hidWriteStatus !== 'blocked' && this.hidDevice.vendorId !== 0x044f) {
        void this.writeContinuousWebHidFfb(constantForce, spring, damper);
      }
    }

    if (
      vibration > 0.2 &&
      now - this.ffbLastRumbleAt >= 120 &&
      typeof navigator.getGamepads === 'function'
    ) {
      this.ffbLastRumbleAt = now;
      const gp = this.pickActiveGamepadRaw();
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
          ) => Promise<string | void>;
        };
      } | null)?.vibrationActuator;
      if (actuator?.playEffect) {
        this.ffbTelemetry.activeMethod = bridgeOpen ? 'bridge' : 'gamepad';
        void actuator
          .playEffect('dual-rumble', {
            startDelay: 0,
            duration: 95,
            weakMagnitude: Math.min(1, vibration),
            strongMagnitude: Math.min(1, vibration * 0.78),
          })
          .catch(() => {});
      }
    }
    void dt;
  }

  public async testForceFeedbackMode(
    mode: 'left' | 'right' | 'spring' | 'impact' | 'stop',
  ): Promise<ForceFeedbackResult> {
    if (mode === 'stop') {
      this.stopForceFeedback();
      return {
        ok: true,
        method: this.bridgeWs?.readyState === WebSocket.OPEN ? 'bridge' : 'none',
        message: 'Зусилля віддачі (FFB) скинуто в нуль.',
      };
    }

    const gain = Math.max(0.25, this.config.ffbGain ?? 0.85);
    const dir = mode === 'left' ? -1 : 1;
    const cf = mode === 'spring' ? 0 : dir * gain * (mode === 'impact' ? 1 : 0.75);
    const sp = mode === 'spring' ? gain : this.config.ffbSpring * gain;
    const dm = mode === 'spring' ? gain : this.config.ffbDamper * gain;
    const vib = mode === 'impact' ? gain : 0;

    this.ffbTestHoldUntil = Date.now() + 750;
    this.ffbTelemetry.constantForce = cf;
    this.ffbTelemetry.spring = sp;
    this.ffbTelemetry.damper = dm;
    this.ffbTelemetry.vibration = vib;

    if (this.bridgeWs && this.bridgeWs.readyState === WebSocket.OPEN) {
      try {
        this.bridgeWs.send(
          JSON.stringify({
            type: 'ffb',
            gain,
            spring: sp,
            damper: dm,
            constantForce: cf,
            vibration: vib,
            maxAngleDeg: this.config.steerMaxAngleDeg,
          }),
        );
        return {
          ok: true,
          method: 'bridge',
          message: `Тест «${mode}» надіслано через локальний DirectInput-міст!`,
        };
      } catch {
        // fallback below
      }
    }

    if (mode === 'spring') {
      const hidRes = await this.trySendWebHidPulse(gain * 0.85, 520, 1);
      if (hidRes.sent && hidRes.hasFfbChannel) {
        return {
          ok: true,
          method: 'webhid',
          message: `Сигнал (${hidRes.summary}) надіслано. Увага: на Windows драйвер Thrustmaster T248 зазвичай ігнорує FFB із браузера без локального DirectInput-моста.`,
        };
      }
    }

    return this.triggerForceFeedbackDetailed(
      gain,
      mode === 'impact' ? gain : gain * 0.7,
      mode === 'impact' ? 380 : 500,
      dir,
    );
  }

  public async triggerForceFeedbackDetailed(
    strong = 0.95,
    weak = 0.75,
    durationMs = 320,
    dirSign = 1,
  ): Promise<ForceFeedbackResult> {
    const sVal = Math.min(1, Math.max(0.15, strong));
    const wVal = Math.min(1, Math.max(0.1, weak));

    if (this.bridgeWs && this.bridgeWs.readyState === WebSocket.OPEN) {
      try {
        this.bridgeWs.send(
          JSON.stringify({
            type: 'ffb',
            gain: this.config.ffbGain,
            spring: this.config.ffbSpring,
            damper: this.config.ffbDamper,
            constantForce: dirSign * sVal,
            vibration: wVal,
            maxAngleDeg: this.config.steerMaxAngleDeg,
          }),
        );
        return {
          ok: true,
          method: 'bridge',
          message: 'Імпульс віддачі надіслано на руль через локальний DirectInput-міст!',
        };
      } catch {
        // fallback to WebHID/Gamepad
      }
    }

    // 1. Try direct WebHID Force Feedback first (needed for Thrustmaster T248 / steering wheels)
    const hidRes = await this.trySendWebHidPulse(sVal, durationMs, dirSign);
    if (hidRes.sent) {
      const devLabel = this.getWebHidDeviceName() ?? 'B696';
      if (hidRes.hasFfbChannel) {
        this.hidWriteStatus = 'ok';
        return {
          ok: true,
          method: 'webhid',
          message: `Імпульс (${hidRes.summary}) надіслано на ${devLabel}. Якщо фізичний руль не реагує — на Windows Chrome не підтримує DirectInput FFB без локального ПК-моста.`,
        };
      }
      this.hidWriteStatus = 'blocked';
      return {
        ok: false,
        method: 'none',
        message: `${devLabel} не відкриває FFB-канал моторів у браузері (${hidRes.summary}). Браузер Chrome на Windows не має доступу до DirectInput FFB Thrustmaster.`,
      };
    }

    // 2. Fallback to standard browser Gamepad API vibrationActuator (XInput / DualSense / some wheels)
    if (navigator.getGamepads) {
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
            await actuator.playEffect('dual-rumble', {
              startDelay: 0,
              duration: durationMs,
              weakMagnitude: wVal,
              strongMagnitude: sVal,
            });
            return {
              ok: true,
              method: 'gamepad',
              message: 'Сигнал вібрації (Gamepad API) надіслано на пристрій!',
            };
          }

          if (gpAny.hapticActuators && gpAny.hapticActuators.length > 0) {
            for (const ha of gpAny.hapticActuators) {
              if (ha?.pulse) {
                await ha.pulse(sVal, durationMs);
                return {
                  ok: true,
                  method: 'gamepad',
                  message: 'Сигнал вібрації (Haptic API) надіслано на пристрій!',
                };
              }
            }
          }
        } catch {
          // Gamepad actuator unsupported or declined
        }
      }
    }

    if (hidRes.reason && hidRes.reason !== 'no_hid') {
      this.hidWriteStatus = 'blocked';
      return {
        ok: false,
        method: 'none',
        message:
          'Windows блокує запис у мотори руля з браузера Chrome: Thrustmaster T248 приймає FFB лише від програм із DirectInput (не з веб-браузера).',
      };
    }

    return {
      ok: false,
      method: 'none',
      message:
        'Chrome на Windows не передає DirectInput FFB на мотори Thrustmaster T248 — у браузері фізичний опір руля не керується без локального ПК-моста DirectInput.',
    };
  }

  public triggerForceFeedback(
    strong = 0.95,
    weak = 0.75,
    durationMs = 320,
    dirSign = 1,
  ): boolean {
    void this.triggerForceFeedbackDetailed(strong, weak, durationMs, dirSign);
    return this.hidDevice !== null;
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
      /wheel|logitech|g29|g920|g923|thrustmaster|fanatec|t150|t300|tmx|t128|t248|driving|sim|b696|webhid/i.test(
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
    const exp = Math.max(0.75, Math.min(1.85, this.config.steerLinearity ?? 1.0));
    const curved = Math.pow(Math.min(1, scaled), exp);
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
    this.pendingEvents.toggleTractionControl = false;
    this.pendingEvents.toggleDoors = false;
    this.pendingEvents.toggleMute = false;
    this.pendingEvents.gearUp = false;
    this.pendingEvents.gearDown = false;
    this.pendingEvents.resetCar = false;
    this.pendingEvents.toggleExitCar = false;
    this.pendingEvents.cycleJailPose = false;
    this.pendingEvents.acceptTaxiOrder = false;
    this.pendingEvents.declineTaxiOrder = false;
    this.pendingEvents.toggleTaxiAction = false;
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
      case 'cameraBumper':
        this.pendingEvents.setCamera = 'bumper';
        break;
      case 'cameraHood':
        this.pendingEvents.setCamera = 'hood';
        break;
      case 'cameraChase':
        this.pendingEvents.setCamera = 'chase';
        break;
      case 'cameraOrbit':
        this.pendingEvents.setCamera = 'orbit';
        break;
      case 'cameraTopDown':
        this.pendingEvents.setCamera = 'topdown';
        break;
      case 'cycleTimeOfDay':
        this.pendingEvents.cycleTimeOfDay = true;
        break;
      case 'toggleTransmission':
        // Automatic transmission only
        break;
      case 'toggleTractionControl':
        this.pendingEvents.toggleTractionControl = true;
        break;
      case 'toggleDoors':
        this.pendingEvents.toggleDoors = true;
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
      case 'toggleExitCar':
        this.pendingEvents.toggleExitCar = true;
        break;
      case 'cycleJailPose':
        this.pendingEvents.cycleJailPose = true;
        break;
      case 'acceptTaxiOrder':
        this.pendingEvents.acceptTaxiOrder = true;
        break;
      case 'toggleTaxiAction':
        this.pendingEvents.toggleTaxiAction = true;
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
      const gpSteerTarget = this.mapSteering(rawSteer);
      const damper = Math.max(0, Math.min(0.65, this.config.steerDamper ?? 0.1));
      if (damper <= 0.02) {
        this.wheelSteerSmoothed = gpSteerTarget;
      } else {
        const rackRate = Math.max(14, 34 - damper * 28);
        this.wheelSteerSmoothed +=
          (gpSteerTarget - this.wheelSteerSmoothed) * Math.min(1, Math.max(0.01, dt) * rackRate);
        if (Math.abs(this.wheelSteerSmoothed) < 0.002 && gpSteerTarget === 0) {
          this.wheelSteerSmoothed = 0;
        }
      }

      if (
        Math.abs(this.wheelSteerSmoothed) > 0.001 ||
        (!kLeft && !kRight && !this.config.mouseSteering)
      ) {
        steer = this.wheelSteerSmoothed;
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

    const clampedSteer = Math.max(-1, Math.min(1, steer));
    const safeDt = Math.max(0.004, dt);
    const instantVel = (clampedSteer - this.prevSteerForFfb) / safeDt;
    this.steerAngularVel += (instantVel - this.steerAngularVel) * Math.min(1, safeDt * 12);
    this.prevSteerForFfb = clampedSteer;

    return {
      steer: clampedSteer,
      throttle: Math.max(0, Math.min(1, throttle)),
      brake: Math.max(0, Math.min(1, brake)),
      handbrake: kHandbrake || gpHandbrake,
      horn: kHorn || gpHorn,
      usingWheel,
      wheelName: gp ? gp.id : null,
    };
  }

  public dispose(): void {
    this.stopForceFeedback();
    if (this.bridgeWs) {
      try {
        this.bridgeWs.close();
      } catch {
        // ignore
      }
      this.bridgeWs = null;
    }
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('blur', this.onBlurBound);
    if (this.hidDevice && this.onHidInputReportBound) {
      this.hidDevice.removeEventListener?.('inputreport', this.onHidInputReportBound);
    }
  }
}
