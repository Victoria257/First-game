import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CarFront,
  Check,
  Code2,
  Copy,
  DoorOpen,
  Download,
  Eye,
  FileUp,
  Gamepad2,
  Gauge,
  Maximize2,
  Palette,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  Usb,
  X,
  Zap,
} from 'lucide-react';
import {
  inferPedalCalibration,
  WHEEL_COMMAND_OPTIONS,
  type FfbTelemetrySnapshot,
  type GamepadDiagnostics,
  type InputManager,
} from '../sim/inputManager';
import {
  CAR_COLOR_PRESETS,
  CAR_MODEL_OPTIONS,
  WHEEL_STYLE_OPTIONS,
} from '../sim/vehicleModels';
import { GTS_911_ASSET_JSON } from '../sim/vehicleSpec';
import type {
  CameraMode,
  CarCustomization,
  PedalMappingMode,
  RawGamepadSnapshot,
  TimeOfDay,
  TransmissionMode,
  WheelCalibrationConfig,
  WheelCommand,
} from '../types/sim';

export type ModalTab = 'wheel' | 'buttons' | 'car';

interface SteeringWheelModalProps {
  open: boolean;
  initialTab?: ModalTab;
  inputManager: InputManager;
  carCustomization: CarCustomization;
  cameraMode: CameraMode;
  timeOfDay: TimeOfDay;
  transmission: TransmissionMode;
  mirrorsEnabled: boolean;
  isFullscreen: boolean;
  tcEnabled: boolean;
  absEnabled: boolean;
  doorsOpen: boolean;
  onChangeCarCustomization: (next: CarCustomization) => void;
  onUploadCustomModelFile?: (file: File) => void;
  onUploadCustomModelFiles?: (files: FileList | File[]) => void;
  onCameraChange: (cam: CameraMode) => void;
  onTimeChange: (tod: TimeOfDay) => void;
  onTransmissionChange: (tr: TransmissionMode) => void;
  onToggleMirrors: () => void;
  onToggleTractionControl: () => void;
  onToggleAbs: () => void;
  onToggleDoors: () => void;
  onToggleFullscreen: () => void;
  onOpenShowcase?: () => void;
  onOpenGarage?: () => void;
  onClose: () => void;
}

interface AxisActivityInfo {
  baseline: number;
  peakVal: number;
  maxDelta: number;
  lastMovedAt: number;
}

function getStiffnessLabel(val: number): string {
  if (val < 0.85) return 'М’яка';
  if (val <= 1.25) return 'Стандарт';
  return 'Жорстка';
}

function getSteerCurveLabel(val: number): string {
  if (val <= 0.92) return 'Швидкий відгук';
  if (val <= 1.08) return 'Точно 1:1';
  return 'Плавніший центр';
}

export const SteeringWheelModal: React.FC<SteeringWheelModalProps> = ({
  open,
  initialTab = 'wheel',
  inputManager,
  carCustomization,
  cameraMode,
  timeOfDay,
  transmission: _transmission,
  mirrorsEnabled,
  isFullscreen,
  tcEnabled,
  absEnabled,
  doorsOpen,
  onChangeCarCustomization,
  onUploadCustomModelFile,
  onUploadCustomModelFiles,
  onCameraChange,
  onTimeChange,
  onTransmissionChange: _onTransmissionChange,
  onToggleMirrors,
  onToggleTractionControl,
  onToggleAbs,
  onToggleDoors,
  onToggleFullscreen,
  onOpenShowcase,
  onOpenGarage,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>(initialTab);
  const [config, setConfig] = useState<WheelCalibrationConfig>(() => ({
    ...inputManager.config,
    buttonBindings: { ...inputManager.config.buttonBindings },
  }));
  const [gamepads, setGamepads] = useState<RawGamepadSnapshot[]>([]);
  const [liveOutput, setLiveOutput] = useState({ steer: 0, throttle: 0, brake: 0 });
  const [axisActivity, setAxisActivity] = useState<Record<number, AxisActivityInfo>>({});
  const [lastPressedBtn, setLastPressedBtn] = useState<number | null>(null);
  const [ffbStatus, setFfbStatus] = useState<string | null>(null);
  const [hidName, setHidName] = useState<string | null>(() => inputManager.getWebHidDeviceName());
  const [showAssetJson, setShowAssetJson] = useState(false);
  const [copiedAssetJson, setCopiedAssetJson] = useState(false);
  const [configNotice, setConfigNotice] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<GamepadDiagnostics>(() =>
    inputManager.getGamepadDiagnostics(),
  );
  const [ffbTelemetry, setFfbTelemetry] = useState<FfbTelemetrySnapshot>(() =>
    inputManager.getFfbTelemetry(),
  );

  const activityRef = useRef<Record<number, AxisActivityInfo>>({});
  const prevButtonsRef = useRef<boolean[]>([]);
  const trackedGamepadIdxRef = useRef<number | null>(null);
  const glbInputRef = useRef<HTMLInputElement | null>(null);
  const configFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab);
    setConfig({
      ...inputManager.config,
      buttonBindings: { ...inputManager.config.buttonBindings },
    });
    activityRef.current = {};
    setAxisActivity({});
    setLastPressedBtn(null);
    setConfigNotice(null);
    prevButtonsRef.current = [];
    trackedGamepadIdxRef.current = null;
  }, [open, initialTab, inputManager]);

  useEffect(() => {
    if (!open) return;

    const scanNow = () => {
      const list = inputManager.getConnectedGamepads();
      setGamepads(list);
      setDiagnostics(inputManager.getGamepadDiagnostics());
      return list;
    };

    const onGpEvent = () => {
      scanNow();
    };
    window.addEventListener('gamepadconnected', onGpEvent);
    window.addEventListener('gamepaddisconnected', onGpEvent);

    const interval = window.setInterval(() => {
      const list = scanNow();

      const polled = inputManager.poll(0.05);
      setLiveOutput({
        steer: polled.steer,
        throttle: polled.throttle,
        brake: polled.brake,
      });
      setFfbTelemetry(inputManager.getFfbTelemetry());

      const activeGp =
        (config.preferredGamepadIndex !== null
          ? list.find((g) => g.index === config.preferredGamepadIndex)
          : list[0]) ?? list[0];

      if (!activeGp) return;

      if (trackedGamepadIdxRef.current !== activeGp.index) {
        trackedGamepadIdxRef.current = activeGp.index;
        const initRest = inputManager.getInitialRestAxes(activeGp.index) ?? activeGp.axes;
        const nextAct: Record<number, AxisActivityInfo> = {};
        activeGp.axes.forEach((val, idx) => {
          const b = initRest[idx] ?? val;
          nextAct[idx] = {
            baseline: b,
            peakVal: val,
            maxDelta: Math.abs(val - b),
            lastMovedAt: 0,
          };
        });
        activityRef.current = nextAct;
        setAxisActivity(nextAct);
        prevButtonsRef.current = [...activeGp.buttons];
        return;
      }

      const now = Date.now();
      let changed = false;
      const nextAct = { ...activityRef.current };

      for (let i = 0; i < activeGp.axes.length; i++) {
        const val = activeGp.axes[i];
        const prev = nextAct[i] ?? {
          baseline: val,
          peakVal: val,
          maxDelta: 0,
          lastMovedAt: 0,
        };
        if (!Number.isFinite(val) || Math.abs(val) > 1.08 || Math.abs(prev.baseline) > 1.08) {
          continue;
        }
        const delta = Math.abs(val - prev.baseline);
        const updated: AxisActivityInfo = { ...prev };
        if (delta > 0.08) {
          updated.lastMovedAt = now;
          changed = true;
        }
        if (delta > prev.maxDelta) {
          updated.maxDelta = delta;
          updated.peakVal = val;
          changed = true;
        }
        nextAct[i] = updated;
      }

      if (changed) {
        activityRef.current = nextAct;
        setAxisActivity(nextAct);
      }

      for (let b = 0; b < activeGp.buttons.length; b++) {
        const curr = activeGp.buttons[b];
        const prev = prevButtonsRef.current[b] ?? false;
        if (curr && !prev) {
          setLastPressedBtn(b);
        }
      }
      prevButtonsRef.current = [...activeGp.buttons];
    }, 50);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('gamepadconnected', onGpEvent);
      window.removeEventListener('gamepaddisconnected', onGpEvent);
    };
  }, [open, inputManager, config.preferredGamepadIndex]);

  if (!open) return null;

  const activeGp =
    (config.preferredGamepadIndex !== null
      ? gamepads.find((g) => g.index === config.preferredGamepadIndex)
      : gamepads[0]) ?? gamepads[0];

  const updateCfg = (patch: Partial<WheelCalibrationConfig>) => {
    const next: WheelCalibrationConfig = {
      ...config,
      ...patch,
      buttonBindings: {
        ...config.buttonBindings,
        ...(patch.buttonBindings ?? {}),
      },
    };
    setConfig(next);
    inputManager.saveConfig(next);
  };

  const recaptureBaseline = () => {
    if (!activeGp) return;
    inputManager.captureRestSnapshot(activeGp.index, activeGp.axes);
    const nextAct: Record<number, AxisActivityInfo> = {};
    activeGp.axes.forEach((val, idx) => {
      nextAct[idx] = {
        baseline: val,
        peakVal: val,
        maxDelta: 0,
        lastMovedAt: 0,
      };
    });
    activityRef.current = nextAct;
    setAxisActivity(nextAct);

    const patch: Partial<WheelCalibrationConfig> = {};
    if (
      activeGp.axes[config.throttleAxis] !== undefined &&
      Math.abs(activeGp.axes[config.throttleAxis]) <= 1.08
    ) {
      patch.throttleRestValue = activeGp.axes[config.throttleAxis];
    }
    if (
      activeGp.axes[config.brakeAxis] !== undefined &&
      Math.abs(activeGp.axes[config.brakeAxis]) <= 1.08
    ) {
      patch.brakeRestValue = activeGp.axes[config.brakeAxis];
    }
    if (Object.keys(patch).length > 0) {
      updateCfg(patch);
    }
  };

  const assignAxisRole = (axisIdx: number, role: 'steer' | 'throttle' | 'brake') => {
    if (role === 'steer') {
      updateCfg({ steerAxis: axisIdx });
      return;
    }

    if (!activeGp || activeGp.axes[axisIdx] === undefined) {
      if (role === 'throttle') {
        updateCfg({ throttleAxis: axisIdx });
      } else {
        updateCfg({ brakeAxis: axisIdx });
      }
      return;
    }

    const act = activityRef.current[axisIdx];
    const currentVal = activeGp.axes[axisIdx];
    const restVal = act?.baseline ?? currentVal;
    const currentDelta = Math.abs(currentVal - restVal);
    const movedVal =
      currentDelta > 0.12
        ? currentVal
        : act && act.maxDelta > 0.12
          ? act.peakVal
          : currentVal;

    const inferred = inferPedalCalibration(restVal, movedVal);

    if (role === 'throttle') {
      updateCfg({
        throttleAxis: axisIdx,
        throttleMode: inferred.mode,
        throttleRestValue: inferred.restValue,
        throttleInvert: inferred.invert,
        throttleCalibrated: true,
      });
    } else {
      updateCfg({
        brakeAxis: axisIdx,
        brakeMode: inferred.mode,
        brakeRestValue: inferred.restValue,
        brakeInvert: inferred.invert,
        brakeCalibrated: true,
      });
    }
  };

  const assignButtonCommand = (btnIdx: number, cmd: WheelCommand) => {
    const nextBindings: Record<number, WheelCommand> = { ...config.buttonBindings };
    if (cmd !== 'none') {
      for (const [k, v] of Object.entries(nextBindings)) {
        if (Number(k) !== btnIdx && v === cmd) {
          nextBindings[Number(k)] = 'none';
        }
      }
    }
    nextBindings[btnIdx] = cmd;
    updateCfg({ buttonBindings: nextBindings });
  };

  const axisCount = activeGp ? activeGp.axes.length : 8;
  const buttonCount = activeGp ? Math.max(12, activeGp.buttons.length) : 12;
  const nowMs = Date.now();

  const refreshGamepadsNow = () => {
    const list = inputManager.getConnectedGamepads();
    setGamepads(list);
    if (list.length > 0) {
      setConfigNotice(`Знайдено контролер: ${list[0].id}`);
    } else {
      setConfigNotice(
        'Контролер ще не прокинувся. Натисніть будь-яку кнопку на рулі, покрутіть кермо або натисніть педаль.',
      );
    }
  };

  const applyWheelPreset = (preset: 't248' | 'logitech' | 'xinput', label: string) => {
    const next = inputManager.applyPreset(preset);
    setConfig({
      ...next,
      buttonBindings: { ...next.buttonBindings },
    });
    setConfigNotice(`Застосовано профіль «${label}».`);
  };

  const handleExportConfig = () => {
    const json = inputManager.exportConfigJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'avtotrenazher-wheel-settings.json';
    a.click();
    URL.revokeObjectURL(url);
    setConfigNotice('Файл налаштувань збережено — його можна імпортувати на будь-якому комп’ютері.');
  };

  const handleImportConfigFile = async (file: File) => {
    try {
      const text = await file.text();
      const restored = inputManager.importConfigJson(text);
      setConfig({
        ...restored,
        buttonBindings: { ...restored.buttonBindings },
      });
      setConfigNotice(`Налаштування відновлено з файлу «${file.name}».`);
    } catch {
      setConfigNotice('Не вдалося прочитати файл налаштувань (.json). Перевірте формат.');
    }
  };

  const analogAxes: { idx: number; val: number }[] = [];
  const ignoredHatAxes: { idx: number; val: number }[] = [];
  if (activeGp) {
    activeGp.axes.forEach((val, idx) => {
      if (!Number.isFinite(val) || Math.abs(val) > 1.08) {
        ignoredHatAxes.push({ idx, val });
      } else {
        analogAxes.push({ idx, val });
      }
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl border border-white/10 bg-zinc-900 text-zinc-100 shadow-2xl">
        {/* Header + Tabs */}
        <div className="border-b border-white/10 px-6 pt-4 pb-0">
          <div className="flex items-center justify-between pb-3">
            <div className="flex items-center gap-3">
              <Sliders className="h-5 w-5 text-amber-400" />
              <h2 className="font-display text-lg font-semibold tracking-wide text-white">
                Налаштування руля, швидкості та авто
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-2 text-zinc-400 hover:bg-white/10 hover:text-white transition-colors"
              aria-label="Закрити"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                ['wheel', 'Руль, педалі та швидкість', Sliders],
                ['buttons', 'Кнопки руля та види камери', Gamepad2],
                ['car', 'Вибір авто, колір і колеса', CarFront],
              ] as [ModalTab, string, typeof Sliders][]
            ).map(([tabKey, label, Icon]) => (
              <button
                key={tabKey}
                type="button"
                onClick={() => setActiveTab(tabKey)}
                className={`inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors ${
                  activeTab === tabKey
                    ? 'border-amber-400 text-amber-300'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-6 p-6">
          {/* TAB 1: WHEEL, PEDAL SCALES, STIFFNESS & MAX SPEED */}
          {activeTab === 'wheel' && (
            <>
              {/* Device Status + Calibrated Output Bars */}
              <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-medium text-zinc-400">
                      Підключений контролер / руль
                    </div>
                    <div className="mt-1 text-sm font-semibold text-white">
                      {activeGp
                        ? activeGp.id
                        : diagnostics.blockedByPolicy
                          ? 'Доступ Gamepad API заблоковано політикою вікна — підключіть руль по USB (WebHID) або відкрийте в окремій вкладці'
                          : diagnostics.webHidConnected && !diagnostics.webHidReceivingInput
                            ? `WebHID підключено (${diagnostics.webHidName}) — покрутіть руль або натисніть педаль/кнопку`
                            : 'Руль не знайдено — натисніть будь-яку кнопку на рулі або покрутіть його'}
                    </div>
                    {!activeGp && (
                      <div className="mt-1 text-[11px] text-zinc-400">
                        Gamepad API:{' '}
                        {diagnostics.blockedByPolicy
                          ? 'заблоковано у вбудованому вікні'
                          : diagnostics.apiSupported
                            ? `${diagnostics.gamepadCount} пристроїв у браузері`
                            : 'не підтримується'}
                        {' · '}
                        WebHID:{' '}
                        {diagnostics.webHidConnected
                          ? `${diagnostics.webHidName} (${diagnostics.webHidReceivingInput ? 'сигнал є' : 'очікування сигналу'})`
                          : diagnostics.webHidSupported
                            ? 'готовий до прямого USB-підключення'
                            : 'недоступний'}
                      </div>
                    )}
                  </div>

                  {gamepads.length > 1 && (
                    <select
                      value={config.preferredGamepadIndex ?? ''}
                      onChange={(e) =>
                        updateCfg({
                          preferredGamepadIndex:
                            e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      className="rounded-lg border border-white/15 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-100"
                    >
                      <option value="">Автовибір пристрою</option>
                      {gamepads.map((g) => (
                        <option key={g.index} value={g.index}>
                          #{g.index}: {g.id.slice(0, 36)}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <div className="flex justify-between text-xs text-zinc-400 mb-1">
                      <span>Кермо (вісь {config.steerAxis})</span>
                      <span className="font-mono-num text-zinc-200">
                        {Math.round(liveOutput.steer * 100)}%
                      </span>
                    </div>
                    <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="absolute top-0 bottom-0 w-3 -ml-1.5 rounded-full bg-amber-400 transition-transform duration-75"
                        style={{ left: `${(liveOutput.steer * 0.5 + 0.5) * 100}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-zinc-400 mb-1">
                      <span>Газ (вісь {config.throttleAxis})</span>
                      <span className="font-mono-num text-emerald-400">
                        {Math.round(liveOutput.throttle * 100)}%
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-75"
                        style={{ width: `${liveOutput.throttle * 100}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-zinc-400 mb-1">
                      <span>Гальма (вісь {config.brakeAxis})</span>
                      <span className="font-mono-num text-rose-400">
                        {Math.round(liveOutput.brake * 100)}%
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full bg-rose-500 transition-all duration-75"
                        style={{ width: `${liveOutput.brake * 100}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                  <div className="max-w-xl text-xs leading-relaxed text-zinc-400">
                    {ffbStatus ??
                      (hidName
                        ? `WebHID підключено (${hidName}). Якщо стандартний руль не знаходиться, WebHID також читає руль і педалі напряму по USB.`
                        : 'Якщо на ноутбуці руль не визначається автоматично, натисніть «Підключити руль (WebHID / USB)» — це зчитує кермо й педалі напряму по USB.')}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {inputManager.isWebHidSupported() && (
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await inputManager.connectWebHidFfb();
                          setHidName(res.deviceName);
                          setFfbStatus(res.message);
                          setDiagnostics(inputManager.getGamepadDiagnostics());
                          setGamepads(inputManager.getConnectedGamepads());
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-400/15 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-400/25 transition-colors"
                      >
                        <Usb className="h-3.5 w-3.5" />
                        <span>
                          {hidName ? `WebHID: ${hidName.slice(0, 20)}` : 'Підключити руль (WebHID / USB)'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={async () => {
                        const res = await inputManager.triggerForceFeedbackDetailed(1.0, 0.95, 420, 1);
                        setFfbStatus(res.message);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-400/25 transition-colors"
                    >
                      <Zap className="h-3.5 w-3.5" />
                      <span>Перевірити віддачу руля</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Max Car Speed Limit Setting */}
              <div className="rounded-xl border border-amber-400/25 bg-zinc-950/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Gauge className="h-4 w-4 text-amber-400" />
                    <span className="text-sm font-semibold text-white">
                      Максимальна швидкість автомобіля
                    </span>
                  </div>
                  <span className="font-display text-lg font-bold text-amber-400 tabular-nums">
                    {config.maxSpeedKmh} км/год
                  </span>
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  Швидкість залежить від сили натискання педалі газу — чим сильніше тиск, тим швидше
                  розгін і вища швидкість до цієї межі.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <input
                    type="range"
                    min={40}
                    max={310}
                    step={5}
                    value={config.maxSpeedKmh}
                    onChange={(e) => updateCfg({ maxSpeedKmh: Number(e.target.value) })}
                    className="flex-1 min-w-[200px] accent-amber-400"
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[60, 90, 120, 160, 200, 260, 300].map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => updateCfg({ maxSpeedKmh: spd })}
                        className={`rounded-lg px-2.5 py-1 font-mono-num text-xs font-medium transition-colors ${
                          config.maxSpeedKmh === spd
                            ? 'bg-amber-400 text-zinc-950 font-semibold'
                            : 'bg-white/10 text-zinc-300 hover:bg-white/20'
                        }`}
                      >
                        {spd}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Interactive Visual Axis Scales (Always visible — works both live and pre-connection) */}
              <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Шкали осей руля і педалей
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      {activeGp
                        ? 'Натисніть педаль газу або гальма — відповідна шкала підсвітиться, і ви зможете одразу обрати її призначення.'
                        : 'Можна заздалегідь обрати осі або профіль руля, а після натискання педалі/кнопки з’являться живі шкали руху.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!activeGp && (
                      <button
                        type="button"
                        onClick={refreshGamepadsNow}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-400/25 transition-colors"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Оновити пошук руля</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={recaptureBaseline}
                      disabled={!activeGp}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-amber-400" />
                      <span>Оновити нуль (педалі відпущені)</span>
                    </button>
                  </div>
                </div>

                {/* Quick Presets + Transfer Notice */}
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-zinc-900/60 px-3 py-2">
                  <span className="text-[11px] font-medium text-zinc-400">
                    Швидкі профілі для нового ПК:
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyWheelPreset('t248', 'Thrustmaster T248')}
                      className="rounded-lg border border-sky-400/35 bg-sky-400/15 px-2.5 py-1 text-xs font-semibold text-sky-200 hover:bg-sky-400/25 transition-colors"
                    >
                      Thrustmaster T248
                    </button>
                    <button
                      type="button"
                      onClick={() => applyWheelPreset('logitech', 'Logitech G29 / G920')}
                      className="rounded-lg border border-white/15 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700 transition-colors"
                    >
                      Logitech G29 / G920
                    </button>
                    <button
                      type="button"
                      onClick={() => applyWheelPreset('xinput', 'Геймпад XInput')}
                      className="rounded-lg border border-white/15 bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700 transition-colors"
                    >
                      Геймпад XInput
                    </button>
                  </div>
                </div>

                {!activeGp && (
                  <div className="mb-3 rounded-xl border border-amber-400/25 bg-amber-400/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-100">
                    <div className="font-semibold text-amber-300">
                      Чому на ноутбуці пише «Руль не знайдено» і як підключити:
                    </div>
                    <ul className="mt-1 list-disc pl-4 space-y-0.5 text-zinc-200">
                      <li>
                        <span className="font-semibold">Живлення 220В і прямий USB:</span>{' '}
                        підключіть блок живлення руля в розетку (без нього рулі Thrustmaster /
                        Logitech не ініціалізуються) і вставляйте USB напряму в порт ноутбука, не в
                        хаб.
                      </li>
                      <li>
                        <span className="font-semibold">Режим PC та драйвер на ноуті:</span> на
                        новому ноутбуці встановіть офіційний драйвер руля для Windows (наприклад,
                        Thrustmaster T248) і перемкніть руль кнопкою <span className="font-semibold">MODE</span> у режим{' '}
                        <span className="font-semibold">PC</span>, після чого натисніть кнопку на
                        рулі або педаль.
                      </li>
                      <li>
                        <span className="font-semibold">Пряме підключення по USB (WebHID):</span>{' '}
                        натисніть кнопку <span className="font-semibold">«Підключити руль (WebHID / USB)»</span>{' '}
                        вгорі та оберіть свій руль у вікні браузера — це обходить обмеження Gamepad API.
                      </li>
                    </ul>
                  </div>
                )}

                {configNotice && (
                  <div className="mb-3 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs text-emerald-200">
                    {configNotice}
                  </div>
                )}

                <div className="space-y-2">
                  {(activeGp
                    ? analogAxes
                    : Array.from({ length: 8 }, (_, idx) => ({ idx, val: 0 }))
                  ).map(({ idx, val }) => {
                    const act = activeGp ? axisActivity[idx] : undefined;
                    const baseVal = act?.baseline ?? val;
                    const currDelta = activeGp ? Math.abs(val - baseVal) : 0;
                    const recentlyMoved =
                      Boolean(activeGp) &&
                      (currDelta > 0.1 ||
                        (act !== undefined &&
                          act.maxDelta > 0.15 &&
                          nowMs - act.lastMovedAt < 3000));
                    const span = Math.abs(baseVal) > 0.55 ? 2.0 : 1.0;
                    const barPct = activeGp ? Math.min(100, (currDelta / span) * 100) : 0;

                    const isSteer = config.steerAxis === idx;
                    const isThrottle = config.throttleAxis === idx;
                    const isBrake = config.brakeAxis === idx;

                    return (
                      <div
                        key={idx}
                        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
                          recentlyMoved
                            ? 'border-amber-400 bg-amber-400/12'
                            : isThrottle
                              ? 'border-emerald-500/40 bg-emerald-950/20'
                              : isBrake
                                ? 'border-rose-500/40 bg-rose-950/20'
                                : isSteer
                                  ? 'border-sky-500/40 bg-sky-950/20'
                                  : 'border-white/5 bg-zinc-900/70'
                        }`}
                      >
                        <div className="flex min-w-[220px] flex-1 items-center gap-3">
                          <div className="w-20 shrink-0">
                            <div className="text-xs font-semibold text-white">Вісь {idx}</div>
                            <div className="font-mono-num text-[11px] text-zinc-400">
                              {activeGp ? val.toFixed(2) : 'очікування'}
                            </div>
                          </div>

                          <div className="flex-1">
                            <div className="h-3 w-full overflow-hidden rounded-full bg-zinc-800">
                              <div
                                className={`h-full transition-all duration-75 ${
                                  recentlyMoved
                                    ? 'bg-amber-400'
                                    : isThrottle
                                      ? 'bg-emerald-500'
                                      : isBrake
                                        ? 'bg-rose-500'
                                        : 'bg-zinc-500'
                                }`}
                                style={{
                                  width: `${Math.max(currDelta > 0.03 ? 4 : 0, barPct)}%`,
                                }}
                              />
                            </div>
                          </div>

                          {recentlyMoved && (
                            <span className="shrink-0 rounded-md bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-zinc-950">
                              АКТИВНА
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => assignAxisRole(idx, 'steer')}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                              isSteer
                                ? 'bg-sky-500 text-zinc-950 font-semibold'
                                : 'bg-white/10 text-zinc-200 hover:bg-white/20'
                            }`}
                          >
                            {isSteer && <Check className="h-3 w-3" />}
                            <span>Кермо</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => assignAxisRole(idx, 'throttle')}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                              isThrottle
                                ? 'bg-emerald-500 text-zinc-950 font-semibold'
                                : 'bg-white/10 text-zinc-200 hover:bg-emerald-500/30'
                            }`}
                          >
                            {isThrottle && <Check className="h-3 w-3" />}
                            <span>Це Газ</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => assignAxisRole(idx, 'brake')}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                              isBrake
                                ? 'bg-rose-500 text-white font-semibold'
                                : 'bg-white/10 text-zinc-200 hover:bg-rose-500/30'
                            }`}
                          >
                            {isBrake && <Check className="h-3 w-3" />}
                            <span>Це Гальмо</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {ignoredHatAxes.length > 0 && (
                  <div className="mt-2.5 text-[11px] text-zinc-500">
                    Службова вісь хрестовини (POV):{' '}
                    {ignoredHatAxes.map((h) => `Вісь ${h.idx} (${h.val.toFixed(2)})`).join(', ')}
                  </div>
                )}
              </div>

              {/* Steering & Pedals Stiffness / Sensitivity Tuning */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {/* Steering */}
                <div className="rounded-xl border border-sky-500/25 bg-zinc-950/50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">Кермо (кут і відгук)</span>
                    <span className="font-mono-num text-xs text-sky-300">
                      {config.steerMaxAngleDeg}°
                    </span>
                  </div>

                  <label className="block text-xs text-zinc-400">
                    Вісь руля
                    <select
                      value={config.steerAxis}
                      onChange={(e) => updateCfg({ steerAxis: Number(e.target.value) })}
                      className="mt-1 w-full rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                    >
                      {Array.from({ length: Math.max(4, axisCount) }).map((_, i) => (
                        <option key={i} value={i}>
                          Вісь {i}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div>
                    <div className="text-xs text-zinc-400 mb-1.5">Кут повороту (має збігатися з ROT на рулі)</div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[360, 540, 720, 900].map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() => updateCfg({ steerMaxAngleDeg: deg })}
                          className={`rounded-lg py-1 font-mono-num text-xs font-medium transition-colors ${
                            config.steerMaxAngleDeg === deg
                              ? 'bg-sky-400 text-zinc-950 font-bold'
                              : 'bg-white/10 text-zinc-300 hover:bg-white/20'
                          }`}
                        >
                          {deg}°
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="block text-xs text-zinc-400">
                    Крива відгуку:{' '}
                    <span className="font-mono-num text-sky-300">
                      {config.steerLinearity.toFixed(2)} · {getSteerCurveLabel(config.steerLinearity)}
                    </span>
                    <input
                      type="range"
                      min={0.75}
                      max={1.6}
                      step={0.05}
                      value={config.steerLinearity}
                      onChange={(e) => updateCfg({ steerLinearity: Number(e.target.value) })}
                      className="mt-1 w-full accent-sky-400"
                    />
                  </label>

                  <label className="block text-xs text-zinc-400">
                    Згладжування дрібного тремтіння:{' '}
                    <span className="font-mono-num text-zinc-200">
                      {Math.round(Math.min(0.6, config.steerDamper ?? 0.1) * 100)}%
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={0.6}
                      step={0.05}
                      value={Math.min(0.6, config.steerDamper ?? 0.1)}
                      onChange={(e) => updateCfg({ steerDamper: Number(e.target.value) })}
                      className="mt-1 w-full accent-sky-400"
                    />
                  </label>

                  <label className="block text-xs text-zinc-400">
                    Мертва зона центру:{' '}
                    <span className="font-mono-num text-zinc-200">
                      {Math.round(config.steerDeadzone * 100)}%
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={0.15}
                      step={0.01}
                      value={config.steerDeadzone}
                      onChange={(e) => updateCfg({ steerDeadzone: Number(e.target.value) })}
                      className="mt-1 w-full accent-amber-400"
                    />
                  </label>

                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={config.steerInvert}
                      onChange={(e) => updateCfg({ steerInvert: e.target.checked })}
                      className="rounded accent-amber-400"
                    />
                    Інвертувати руль
                  </label>
                </div>

                {/* Throttle + Stiffness */}
                <div className="rounded-xl border border-emerald-500/25 bg-zinc-950/50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">Педаль газу</span>
                    <span className="font-mono-num text-xs text-emerald-400">
                      Вісь {config.throttleAxis}
                    </span>
                  </div>

                  <label className="block text-xs text-zinc-400">
                    Вісь педалі газу
                    <select
                      value={config.throttleAxis}
                      onChange={(e) => assignAxisRole(Number(e.target.value), 'throttle')}
                      className="mt-1 w-full rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                    >
                      {Array.from({ length: Math.max(8, axisCount) }).map((_, i) => (
                        <option key={i} value={i}>
                          Вісь {i}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-xs text-zinc-400">
                    Режим осі
                    <select
                      value={config.throttleMode}
                      onChange={(e) =>
                        updateCfg({
                          throttleMode: e.target.value as PedalMappingMode,
                          throttleCalibrated: true,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="rest_positive">Стандарт (+1 відпущено → -1 натиснуто)</option>
                      <option value="rest_negative">XInput (-1 відпущено → +1 натиснуто)</option>
                      <option value="zero_to_one">Від нуля в плюс (0 → +1)</option>
                      <option value="zero_to_minus_one">Від нуля в мінус (0 → -1)</option>
                      <option value="combined_split">Спільна вісь (Газ у мінус)</option>
                    </select>
                  </label>

                  <label className="block text-xs text-zinc-400">
                    Сила натиску (хід до 100%):{' '}
                    <span className="font-mono-num text-emerald-300">
                      {Math.round(config.throttleMaxPress * 100)}%
                    </span>
                    <input
                      type="range"
                      min={0.35}
                      max={1.0}
                      step={0.05}
                      value={config.throttleMaxPress}
                      onChange={(e) => updateCfg({ throttleMaxPress: Number(e.target.value) })}
                      className="mt-1 w-full accent-emerald-400"
                    />
                  </label>

                  <label className="block text-xs text-zinc-400">
                    Жорсткість газу:{' '}
                    <span className="font-mono-num text-zinc-200">
                      {config.throttleStiffness.toFixed(2)} ·{' '}
                      {getStiffnessLabel(config.throttleStiffness)}
                    </span>
                    <input
                      type="range"
                      min={0.5}
                      max={2.4}
                      step={0.05}
                      value={config.throttleStiffness}
                      onChange={(e) => updateCfg({ throttleStiffness: Number(e.target.value) })}
                      className="mt-1 w-full accent-emerald-400"
                    />
                  </label>

                  <label className="block text-xs text-zinc-400">
                    Мертва зона початку:{' '}
                    <span className="font-mono-num text-zinc-200">
                      {Math.round(config.throttleDeadzone * 100)}%
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={0.15}
                      step={0.01}
                      value={config.throttleDeadzone}
                      onChange={(e) => updateCfg({ throttleDeadzone: Number(e.target.value) })}
                      className="mt-1 w-full accent-emerald-400"
                    />
                  </label>

                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.throttleInvert}
                      onChange={(e) =>
                        updateCfg({ throttleInvert: e.target.checked, throttleCalibrated: true })
                      }
                      className="rounded accent-emerald-400"
                    />
                    Інвертувати газ
                  </label>
                </div>

                {/* Brake + Stiffness */}
                <div className="rounded-xl border border-rose-500/25 bg-zinc-950/50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">Педаль гальма</span>
                    <span className="font-mono-num text-xs text-rose-400">
                      Вісь {config.brakeAxis}
                    </span>
                  </div>

                  <label className="block text-xs text-zinc-400">
                    Вісь педалі гальма
                    <select
                      value={config.brakeAxis}
                      onChange={(e) => assignAxisRole(Number(e.target.value), 'brake')}
                      className="mt-1 w-full rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                    >
                      {Array.from({ length: Math.max(8, axisCount) }).map((_, i) => (
                        <option key={i} value={i}>
                          Вісь {i}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-xs text-zinc-400">
                    Режим осі
                    <select
                      value={config.brakeMode}
                      onChange={(e) =>
                        updateCfg({
                          brakeMode: e.target.value as PedalMappingMode,
                          brakeCalibrated: true,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="rest_positive">Стандарт (+1 відпущено → -1 натиснуто)</option>
                      <option value="rest_negative">XInput (-1 відпущено → +1 натиснуто)</option>
                      <option value="zero_to_one">Від нуля в плюс (0 → +1)</option>
                      <option value="zero_to_minus_one">Від нуля в мінус (0 → -1)</option>
                      <option value="combined_split">Спільна вісь (Гальма у плюс)</option>
                    </select>
                  </label>

                  <label className="block text-xs text-zinc-400">
                    Сила натиску (хід до 100%):{' '}
                    <span className="font-mono-num text-rose-300">
                      {Math.round(config.brakeMaxPress * 100)}%
                    </span>
                    <input
                      type="range"
                      min={0.35}
                      max={1.0}
                      step={0.05}
                      value={config.brakeMaxPress}
                      onChange={(e) => updateCfg({ brakeMaxPress: Number(e.target.value) })}
                      className="mt-1 w-full accent-rose-400"
                    />
                  </label>

                  <label className="block text-xs text-zinc-400">
                    Жорсткість гальма:{' '}
                    <span className="font-mono-num text-zinc-200">
                      {config.brakeStiffness.toFixed(2)} ·{' '}
                      {getStiffnessLabel(config.brakeStiffness)}
                    </span>
                    <input
                      type="range"
                      min={0.5}
                      max={2.4}
                      step={0.05}
                      value={config.brakeStiffness}
                      onChange={(e) => updateCfg({ brakeStiffness: Number(e.target.value) })}
                      className="mt-1 w-full accent-rose-400"
                    />
                  </label>

                  <label className="block text-xs text-zinc-400">
                    Мертва зона початку:{' '}
                    <span className="font-mono-num text-zinc-200">
                      {Math.round(config.brakeDeadzone * 100)}%
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={0.15}
                      step={0.01}
                      value={config.brakeDeadzone}
                      onChange={(e) => updateCfg({ brakeDeadzone: Number(e.target.value) })}
                      className="mt-1 w-full accent-rose-400"
                    />
                  </label>

                  <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.brakeInvert}
                      onChange={(e) =>
                        updateCfg({ brakeInvert: e.target.checked, brakeCalibrated: true })
                      }
                      className="rounded accent-rose-400"
                    />
                    Інвертувати гальма
                  </label>
                </div>
              </div>

              {/* Force Feedback (Віддача руля + жорсткість моторів T248) */}
              <div className="rounded-xl border border-amber-400/25 bg-zinc-950/70 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Zap className="h-4 w-4 text-amber-400" />
                    <div>
                      <div className="text-sm font-semibold text-white">
                        Віддача руля (Force Feedback) та фізичний опір
                      </div>
                      <div className="text-xs text-zinc-400">
                        Пружина повернення в центр, важкість повороту на швидкості та відбій на ямах/бордюрах
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                        ffbTelemetry.activeMethod === 'bridge'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : ffbTelemetry.activeMethod === 'webhid'
                            ? 'bg-sky-500/20 text-sky-300'
                            : ffbTelemetry.activeMethod === 'gamepad'
                              ? 'bg-amber-400/20 text-amber-300'
                              : 'bg-zinc-800 text-zinc-300'
                      }`}
                    >
                      Канал:{' '}
                      {ffbTelemetry.activeMethod === 'bridge'
                        ? 'DirectInput-міст'
                        : ffbTelemetry.activeMethod === 'webhid'
                          ? 'WebHID (USB)'
                          : ffbTelemetry.activeMethod === 'gamepad'
                            ? 'Gamepad Haptics'
                            : 'Немає DirectInput (браузер)'}
                    </span>

                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.ffbEnabled ?? true}
                        onChange={(e) => {
                          updateCfg({ ffbEnabled: e.target.checked });
                          if (!e.target.checked) inputManager.stopForceFeedback();
                        }}
                        className="h-4 w-4 accent-amber-400"
                      />
                      <span>Увімкнено</span>
                    </label>
                  </div>
                </div>

                {/* Live FFB Output Bars */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 rounded-xl border border-white/10 bg-zinc-900/60 p-3">
                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Зусилля / Опір</span>
                      <span className="font-mono-num text-amber-300">
                        {Math.round(ffbTelemetry.constantForce * 100)}%
                      </span>
                    </div>
                    <div className="relative h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="absolute top-0 bottom-0 w-2.5 -ml-1.25 rounded-full bg-amber-400 transition-transform duration-75"
                        style={{ left: `${(ffbTelemetry.constantForce * 0.5 + 0.5) * 100}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Пружина центру</span>
                      <span className="font-mono-num text-sky-300">
                        {Math.round(ffbTelemetry.spring * 100)}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full bg-sky-400 transition-all duration-75"
                        style={{ width: `${ffbTelemetry.spring * 100}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Демпфер ваги</span>
                      <span className="font-mono-num text-emerald-300">
                        {Math.round(ffbTelemetry.damper * 100)}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full bg-emerald-400 transition-all duration-75"
                        style={{ width: `${ffbTelemetry.damper * 100}%` }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-[11px] text-zinc-400 mb-1">
                      <span>Дорога / ABS</span>
                      <span className="font-mono-num text-rose-300">
                        {Math.round(ffbTelemetry.vibration * 100)}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full bg-rose-400 transition-all duration-75"
                        style={{ width: `${ffbTelemetry.vibration * 100}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* FFB Sliders */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="block text-xs text-zinc-400">
                    Загальна сила FFB:{' '}
                    <span className="font-mono-num text-amber-300">
                      {Math.round((config.ffbGain ?? 0.85) * 100)}%
                    </span>
                    <input
                      type="range"
                      min={0.1}
                      max={1.0}
                      step={0.05}
                      value={config.ffbGain ?? 0.85}
                      onChange={(e) => updateCfg({ ffbGain: Number(e.target.value) })}
                      className="mt-1 w-full accent-amber-400"
                    />
                  </label>

                  <label className="block text-xs text-zinc-400">
                    Пружина повернення:{' '}
                    <span className="font-mono-num text-sky-300">
                      {Math.round((config.ffbSpring ?? 0.8) * 100)}%
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1.0}
                      step={0.05}
                      value={config.ffbSpring ?? 0.8}
                      onChange={(e) => updateCfg({ ffbSpring: Number(e.target.value) })}
                      className="mt-1 w-full accent-sky-400"
                    />
                  </label>

                  <label className="block text-xs text-zinc-400">
                    Важкість / Демпфер:{' '}
                    <span className="font-mono-num text-emerald-300">
                      {Math.round((config.ffbDamper ?? 0.75) * 100)}%
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1.0}
                      step={0.05}
                      value={config.ffbDamper ?? 0.75}
                      onChange={(e) => updateCfg({ ffbDamper: Number(e.target.value) })}
                      className="mt-1 w-full accent-emerald-400"
                    />
                  </label>

                  <label className="block text-xs text-zinc-400">
                    Удари / Бордюри / ABS:{' '}
                    <span className="font-mono-num text-rose-300">
                      {Math.round((config.ffbRoadEffects ?? 0.65) * 100)}%
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1.0}
                      step={0.05}
                      value={config.ffbRoadEffects ?? 0.65}
                      onChange={(e) => updateCfg({ ffbRoadEffects: Number(e.target.value) })}
                      className="mt-1 w-full accent-rose-400"
                    />
                  </label>
                </div>

                {/* Directional Force Feedback Tests */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-zinc-400 mr-1">Перевірка моторів:</span>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await inputManager.testForceFeedbackMode('left');
                      setFfbStatus(res.message);
                      setFfbTelemetry(inputManager.getFfbTelemetry());
                    }}
                    className="rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors"
                  >
                    ◀ Потягнути вліво
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await inputManager.testForceFeedbackMode('spring');
                      setFfbStatus(res.message);
                      setFfbTelemetry(inputManager.getFfbTelemetry());
                    }}
                    className="rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 transition-colors"
                  >
                    Тест жорсткості центру
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await inputManager.testForceFeedbackMode('right');
                      setFfbStatus(res.message);
                      setFfbTelemetry(inputManager.getFfbTelemetry());
                    }}
                    className="rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors"
                  >
                    Потягнути вправо ▶
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await inputManager.testForceFeedbackMode('impact');
                      setFfbStatus(res.message);
                      setFfbTelemetry(inputManager.getFfbTelemetry());
                    }}
                    className="rounded-lg border border-amber-400/35 bg-amber-400/15 px-2.5 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/25 transition-colors"
                  >
                    Імітація удару
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await inputManager.testForceFeedbackMode('stop');
                      setFfbStatus(res.message);
                      setFfbTelemetry(inputManager.getFfbTelemetry());
                    }}
                    className="rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-400 hover:text-white transition-colors"
                  >
                    Скинути зусилля
                  </button>
                </div>

                {/* Honest Technical Guide for Thrustmaster T248 on Windows Chrome */}
                <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-3 text-xs leading-relaxed text-zinc-200 space-y-1.5">
                  <div className="font-semibold text-amber-300">
                    Чому на Thrustmaster T248 у браузері не працює фізична важкість і що реально допомагає:
                  </div>
                  <p>
                    1. <span className="font-semibold text-white">Обмеження браузерів на Windows:</span>{' '}
                    мотори T248 вмикаються <strong>тільки</strong> коли запущена нативна Windows-програма з{' '}
                    <em>DirectInput Force Feedback</em> (звичайні ПК-ігри або окремий ПК-міст). Chrome фізично не вміє вмикати пружину чи демпфер в T248 напряму, і зміна пунктів у <span className="font-mono-num">joy.cpl</span> цьому не допоможе — залиште в <span className="font-mono-num">joy.cpl</span> стандартне <em>«By the game»</em> і закрийте вікно тесту.
                  </p>
                  <p>
                    2. <span className="font-semibold text-white">Як прибрати зайву «легкість» прямо на рулі (кнопка MODE):</span>{' '}
                    натисніть <span className="font-mono-num text-amber-300">MODE</span> (відкриється{' '}
                    <span className="font-mono-num">PC / Xbox</span>), потім хрестовиною{' '}
                    <span className="font-semibold text-white">Вниз / Вгору</span> перейдіть до пункту{' '}
                    <span className="font-mono-num text-amber-300">ROT</span> і кнопками{' '}
                    <span className="font-semibold text-white">Вліво / Вправо</span> зменште кут з 900° на{' '}
                    <span className="font-semibold text-emerald-300">540° або 360°</span> (після чого ще раз{' '}
                    <span className="font-mono-num text-amber-300">MODE</span> для збереження, або комбінацією{' '}
                    <span className="font-mono-num">MODE + Вліво</span> на хрестовині). І виставте той самий кут у картці «Кермо» вище.
                  </p>
                  <label className="flex items-center gap-2 pt-1 text-[11px] text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(config.ffbBridgeEnabled)}
                      onChange={(e) => {
                        updateCfg({ ffbBridgeEnabled: e.target.checked });
                        inputManager.ensureBridgeConnection();
                      }}
                      className="rounded accent-sky-400"
                    />
                    <span>
                      Опціонально: підключатися до локального Windows DirectInput-моста (ws://127.0.0.1:24890)
                    </span>
                  </label>
                </div>
              </div>

              {/* Mouse Steering (fallback when no wheel connected) */}
              <div className="rounded-xl border border-white/10 bg-zinc-950/50 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-white">
                    Керування мишкою (якщо немає руля)
                  </span>
                  <input
                    type="checkbox"
                    checked={config.mouseSteering}
                    onChange={(e) => updateCfg({ mouseSteering: e.target.checked })}
                    className="h-4 w-4 accent-amber-400 cursor-pointer"
                  />
                </div>
                <p className="text-xs text-zinc-400">
                  Дозволяє плавно повертати кермо рухом миші, а газ/гальма — клавішами W/S.
                </p>
                {config.mouseSteering && (
                  <label className="block pt-1 text-xs text-zinc-400">
                    Чутливість миші:{' '}
                    <span className="font-mono-num text-zinc-200">
                      {config.mouseSensitivity.toFixed(2)}x
                    </span>
                    <input
                      type="range"
                      min={0.4}
                      max={2.2}
                      step={0.05}
                      value={config.mouseSensitivity}
                      onChange={(e) => updateCfg({ mouseSensitivity: Number(e.target.value) })}
                      className="mt-1 w-full accent-amber-400"
                    />
                  </label>
                )}
              </div>
            </>
          )}

          {/* TAB 2: WHEEL BUTTONS + ALL COMPUTER VIEW/HUD CONTROLS */}
          {activeTab === 'buttons' && (
            <>
              {/* Quick View & Mode Controls inside Modal (also bindable to wheel buttons) */}
              <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Camera className="h-4 w-4 text-amber-400" />
                  <span>Вид камери, дзеркала та режими (можна призначити на кнопки руля)</span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <div className="text-[11px] text-zinc-400 mb-1.5">Камера огляду</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          ['cockpit', 'Зсередини'],
                          ['bumper', 'Бампер'],
                          ['hood', 'Капот'],
                          ['chase', 'Зовні'],
                          ['orbit', 'Огляд 360°'],
                          ['topdown', 'Зверху'],
                        ] as [CameraMode, string][]
                      ).map(([mode, label]) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => onCameraChange(mode)}
                          className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                            cameraMode === mode
                              ? 'bg-amber-400 text-zinc-950 font-semibold'
                              : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] text-zinc-400 mb-1.5">Дзеркала та Повний екран</div>
                    <div className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={onToggleMirrors}
                        className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                          mirrorsEnabled
                            ? 'bg-sky-500 text-zinc-950'
                            : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Дзеркала: {mirrorsEnabled ? 'Увімк.' : 'Вимк.'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={onToggleFullscreen}
                        className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                          isFullscreen
                            ? 'bg-amber-400 text-zinc-950'
                            : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                        }`}
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                        <span>{isFullscreen ? 'Звичайний екран' : 'Повний екран (F)'}</span>
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] text-zinc-400 mb-1.5">Час доби</div>
                    <div className="flex gap-1">
                      {(
                        [
                          ['day', 'День'],
                          ['sunset', 'Вечір'],
                          ['night', 'Ніч'],
                        ] as [TimeOfDay, string][]
                      ).map(([tod, label]) => (
                        <button
                          key={tod}
                          type="button"
                          onClick={() => onTimeChange(tod)}
                          className={`flex-1 rounded-lg px-2 py-2 text-xs font-medium transition-colors ${
                            timeOfDay === tod
                              ? 'bg-amber-400 text-zinc-950 font-semibold'
                              : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] text-zinc-400 mb-1.5">Коробка передач</div>
                    <div className="rounded-lg bg-zinc-100 px-3 py-2 text-center text-xs font-semibold text-zinc-950">
                      Автомат (8-ст. PDK / АКП)
                    </div>
                    <p className="mt-1.5 text-[11px] text-zinc-400">
                      Z / X або пелюстки перемикають D ↔ R.
                    </p>
                  </div>
                </div>
              </div>

              {/* Interactive Wheel Button Highlight & Command Binding */}
              <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <Gamepad2 className="h-4 w-4 text-amber-400" />
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Призначення кнопок на рулі (A, B, X, Y, пелюстки, +/-)
                    </h3>
                    <p className="text-xs text-zinc-400">
                      Натисніть кнопку на рулі — вона підсвітиться, і ви зможете обрати для неї
                      будь-яку дію (камеру «Зверху/Капот/Зсередини», дзеркала, час доби, передачі,
                      поворотники тощо).
                    </p>
                  </div>
                </div>

                {lastPressedBtn !== null && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400 bg-amber-400/12 px-4 py-2.5">
                    <div className="text-xs font-semibold text-amber-300">
                      Щойно натиснуто:{' '}
                      <span className="font-mono-num text-white">Кнопка #{lastPressedBtn}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-zinc-300">Обрати команду:</span>
                      <select
                        value={config.buttonBindings[lastPressedBtn] ?? 'none'}
                        onChange={(e) =>
                          assignButtonCommand(lastPressedBtn, e.target.value as WheelCommand)
                        }
                        className="rounded-lg border border-amber-400/50 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white"
                      >
                        {WHEEL_COMMAND_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {Array.from({ length: buttonCount }).map((_, btnIdx) => {
                    const isHeld = activeGp?.buttons[btnIdx] ?? false;
                    const isLast = lastPressedBtn === btnIdx;
                    const assignedCmd = config.buttonBindings[btnIdx] ?? 'none';

                    return (
                      <div
                        key={btnIdx}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors ${
                          isHeld
                            ? 'border-emerald-400 bg-emerald-500/20'
                            : isLast
                              ? 'border-amber-400 bg-amber-400/12'
                              : assignedCmd !== 'none'
                                ? 'border-white/15 bg-zinc-900/90'
                                : 'border-white/5 bg-zinc-900/45'
                        }`}
                      >
                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1.5 font-mono-num text-xs font-bold ${
                              isHeld
                                ? 'bg-emerald-400 text-zinc-950'
                                : isLast
                                  ? 'bg-amber-400 text-zinc-950'
                                  : 'bg-zinc-800 text-zinc-200'
                            }`}
                          >
                            {btnIdx}
                          </span>
                          <span className="text-xs font-medium text-zinc-300">Кн.</span>
                        </div>

                        <select
                          value={assignedCmd}
                          onChange={(e) =>
                            assignButtonCommand(btnIdx, e.target.value as WheelCommand)
                          }
                          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-zinc-950 px-2 py-1 text-xs text-zinc-100"
                        >
                          {WHEEL_COMMAND_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Keyboard Controls Reference */}
              <div className="rounded-xl border border-white/10 bg-zinc-950/50 p-4">
                <div className="text-xs font-semibold text-zinc-300 mb-2.5">
                  Гарячі клавіші на клавіатурі
                </div>
                <div className="grid grid-cols-2 gap-y-1.5 gap-x-4 text-xs text-zinc-400 sm:grid-cols-3">
                  <div>
                    <span className="font-mono-num text-zinc-100">W / S</span> — Газ / Гальма (Задній)
                  </div>
                  <div>
                    <span className="font-mono-num text-zinc-100">A / D</span> — Кермо вліво / вправо
                  </div>
                  <div>
                    <span className="font-mono-num text-zinc-100">Q / E</span> — Поворотники
                  </div>
                  <div>
                    <span className="font-mono-num text-zinc-100">M</span> — Дзеркала заднього виду
                  </div>
                  <div>
                    <span className="font-mono-num text-zinc-100">C</span> — Зміна камери (вкл. Зверху)
                  </div>
                  <div>
                    <span className="font-mono-num text-zinc-100">L</span> — Фари
                  </div>
                  <div>
                    <span className="font-mono-num text-zinc-100">Пробіл</span> — Ручне гальмо
                  </div>
                  <div>
                    <span className="font-mono-num text-zinc-100">Z / X</span> — Режим R (Назад) / D (Вперед)
                  </div>
                  <div>
                    <span className="font-mono-num text-zinc-100">T</span> — Трекшн-контроль / Drift
                  </div>
                  <div>
                    <span className="font-mono-num text-zinc-100">G</span> — Відкрити / закрити двері
                  </div>
                  <div>
                    <span className="font-mono-num text-zinc-100">V</span> — Вийти / сісти в авто
                  </div>
                  <div>
                    <span className="font-mono-num text-zinc-100">R</span> — Повернути авто на старт
                  </div>
                  <div>
                    <span className="font-mono-num text-zinc-100">F</span> — Повний екран
                  </div>
                </div>
              </div>
            </>
          )}

          {/* TAB 3: CAR SELECTION, PAINT COLOR & WHEELS */}
          {activeTab === 'car' && (
            <div className="space-y-5">
              {/* Custom 3D Model (.glb / .gltf) Upload */}
              <div className="rounded-xl border border-amber-400/30 bg-zinc-950/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Upload className="h-4 w-4 text-amber-400" />
                      <span>Власна 3D-модель автомобіля (.glb / .gltf / .zip)</span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-400">
                      Завантажте .glb файл або цілий .zip архів (зі Sketchfab з .gltf + .bin +
                      текстурами) — масштаб і посадка вирівнюються автоматично.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={glbInputRef}
                      type="file"
                      accept=".glb,.gltf,.zip,.bin,.png,.jpg,.jpeg,.webp"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        const fileList = e.target.files;
                        if (!fileList || fileList.length === 0) {
                          e.target.value = '';
                          return;
                        }
                        if (onUploadCustomModelFiles) {
                          onUploadCustomModelFiles(fileList);
                          e.target.value = '';
                          return;
                        }
                        const file = fileList[0];
                        e.target.value = '';
                        if (onUploadCustomModelFile) {
                          onUploadCustomModelFile(file);
                          return;
                        }
                        const url = URL.createObjectURL(file);
                        onChangeCarCustomization({
                          ...carCustomization,
                          customModelUrl: url,
                          customModelName: file.name,
                          customModelRotateY: 0,
                          customModelOffsetY: 0,
                          customModelScale: 1,
                        });
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => glbInputRef.current?.click()}
                      className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300 transition-colors cursor-pointer"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      <span>
                        {carCustomization.customModelUrl
                          ? 'Завантажити іншу модель'
                          : 'Завантажити 3D-модель'}
                      </span>
                    </button>

                    {carCustomization.customModelUrl && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            onChangeCarCustomization({
                              ...carCustomization,
                              customModelRotateY:
                                ((carCustomization.customModelRotateY ?? 0) + Math.PI) % (Math.PI * 2),
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
                        >
                          <RotateCw className="h-3.5 w-3.5 text-amber-400" />
                          <span>Розвернути 180°</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onChangeCarCustomization({
                              ...carCustomization,
                              customModelUrl: undefined,
                              customModelName: undefined,
                              customModelRotateY: 0,
                              customModelOffsetY: 0,
                              customModelScale: 1,
                            });
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/25 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Прибрати</span>
                        </button>
                      </>
                    )}

                    {onOpenGarage && (
                      <button
                        type="button"
                        onClick={onOpenGarage}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-400/25 transition-colors cursor-pointer"
                      >
                        <CarFront className="h-3.5 w-3.5" />
                        <span>Гараж (до 20 авто)</span>
                      </button>
                    )}

                    {onOpenShowcase && (
                      <button
                        type="button"
                        onClick={onOpenShowcase}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 transition-colors cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Огляд 360°</span>
                      </button>
                    )}
                  </div>
                </div>

                {carCustomization.customModelUrl && (
                  <div className="mt-4 space-y-3 rounded-xl border border-emerald-500/30 bg-zinc-900/75 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-emerald-200">
                        Активна збережена модель:{' '}
                        <strong className="text-white">
                          {carCustomization.customModelName || 'model.glb'}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onChangeCarCustomization({
                            ...carCustomization,
                            customModelOffsetY: 0,
                            customModelScale: 1,
                            customModelRotateY: 0,
                          })
                        }
                        className="rounded-lg border border-white/10 bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:bg-zinc-700 cursor-pointer"
                      >
                        Скинути посадку і масштаб
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-white/10 bg-zinc-950/60 p-3 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-zinc-200">
                            Висота над асфальтом (посадка Y)
                          </span>
                          <span className="font-mono-num text-amber-300">
                            {(carCustomization.customModelOffsetY ?? 0) >= 0 ? '+' : ''}
                            {(carCustomization.customModelOffsetY ?? 0).toFixed(2)} м
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onChangeCarCustomization({
                                ...carCustomization,
                                customModelOffsetY: Number(
                                  Math.max(-1.0, (carCustomization.customModelOffsetY ?? 0) - 0.02).toFixed(2),
                                ),
                              })
                            }
                            className="rounded-md bg-zinc-800 px-2 py-1 text-xs font-bold text-zinc-200 hover:bg-zinc-700 cursor-pointer"
                          >
                            −
                          </button>
                          <input
                            type="range"
                            min={-0.6}
                            max={0.9}
                            step={0.01}
                            value={carCustomization.customModelOffsetY ?? 0}
                            onChange={(e) =>
                              onChangeCarCustomization({
                                ...carCustomization,
                                customModelOffsetY: Number(e.target.value),
                              })
                            }
                            className="flex-1 accent-amber-400"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onChangeCarCustomization({
                                ...carCustomization,
                                customModelOffsetY: Number(
                                  Math.min(1.5, (carCustomization.customModelOffsetY ?? 0) + 0.02).toFixed(2),
                                ),
                              })
                            }
                            className="rounded-md bg-zinc-800 px-2 py-1 text-xs font-bold text-zinc-200 hover:bg-zinc-700 cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                        <p className="text-[11px] text-zinc-400">
                          Підніміть слайдер у плюс, якщо колеса занурились в асфальт.
                        </p>
                      </div>

                      <div className="rounded-lg border border-white/10 bg-zinc-950/60 p-3 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-zinc-200">Масштаб і поворот моделі</span>
                          <span className="font-mono-num text-amber-300">
                            {(carCustomization.customModelScale ?? 1).toFixed(2)}×
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.55}
                          max={1.7}
                          step={0.02}
                          value={carCustomization.customModelScale ?? 1}
                          onChange={(e) =>
                            onChangeCarCustomization({
                              ...carCustomization,
                              customModelScale: Number(e.target.value),
                            })
                          }
                          className="w-full accent-amber-400"
                        />
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {(
                            [
                              [0, '0°'],
                              [Math.PI * 0.5, '90°'],
                              [Math.PI, '180°'],
                              [Math.PI * 1.5, '270°'],
                            ] as [number, string][]
                          ).map(([rad, degLabel]) => {
                            const active =
                              Math.abs(((carCustomization.customModelRotateY ?? 0) % (Math.PI * 2)) - rad) < 0.05;
                            return (
                              <button
                                key={degLabel}
                                type="button"
                                onClick={() =>
                                  onChangeCarCustomization({
                                    ...carCustomization,
                                    customModelRotateY: rad,
                                  })
                                }
                                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                                  active
                                    ? 'bg-amber-400 text-zinc-950 font-semibold'
                                    : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                                }`}
                              >
                                {degLabel}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div className="rounded-lg border border-white/10 bg-zinc-950/60 p-3 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-zinc-200">
                            Камера в кабіні Z (вперед/назад)
                          </span>
                          <span className="font-mono-num text-sky-300">
                            {(carCustomization.customCockpitFwdOffset ?? 0) >= 0 ? '+' : ''}
                            {(carCustomization.customCockpitFwdOffset ?? 0).toFixed(2)} м
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-0.6}
                          max={0.6}
                          step={0.02}
                          value={carCustomization.customCockpitFwdOffset ?? 0}
                          onChange={(e) =>
                            onChangeCarCustomization({
                              ...carCustomization,
                              customCockpitFwdOffset: Number(e.target.value),
                            })
                          }
                          className="w-full accent-sky-400"
                        />
                      </div>

                      <div className="rounded-lg border border-white/10 bg-zinc-950/60 p-3 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-zinc-200">
                            Камера в кабіні Y (висота очей)
                          </span>
                          <span className="font-mono-num text-sky-300">
                            {(carCustomization.customCockpitYOffset ?? 0) >= 0 ? '+' : ''}
                            {(carCustomization.customCockpitYOffset ?? 0).toFixed(2)} м
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-0.35}
                          max={0.45}
                          step={0.02}
                          value={carCustomization.customCockpitYOffset ?? 0}
                          onChange={(e) =>
                            onChangeCarCustomization({
                              ...carCustomization,
                              customCockpitYOffset: Number(e.target.value),
                            })
                          }
                          className="w-full accent-sky-400"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Car Model */}
              <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
                  <CarFront className="h-4 w-4 text-amber-400" />
                  <span>Модель автомобіля</span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {CAR_MODEL_OPTIONS.map((m) => {
                    const selected =
                      !carCustomization.customModelUrl && carCustomization.model === m.value;
                    return (
                      <button
                        key={m.value}
                        type="button"
                        onClick={() =>
                          onChangeCarCustomization({
                            ...carCustomization,
                            model: m.value,
                            customModelUrl: undefined,
                            customModelName: undefined,
                            customModelRotateY: 0,
                            customModelOffsetY: 0,
                            customModelScale: 1,
                            customUseOriginalColor: true,
                            customCockpitFwdOffset: 0,
                            customCockpitYOffset: 0,
                          })
                        }
                        className={`flex items-start justify-between rounded-xl border p-3.5 text-left transition-colors ${
                          selected
                            ? 'border-amber-400 bg-amber-400/12'
                            : 'border-white/10 bg-zinc-900/70 hover:bg-zinc-800/80'
                        }`}
                      >
                        <div>
                          <div className="text-sm font-semibold text-white">{m.label}</div>
                          <div className="mt-0.5 text-xs text-zinc-400">{m.desc}</div>
                        </div>
                        {selected && <Check className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Paint Color */}
              <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Palette className="h-4 w-4 text-amber-400" />
                    <span>Колір кузова</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {carCustomization.customModelUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          onChangeCarCustomization({
                            ...carCustomization,
                            customUseOriginalColor: true,
                          })
                        }
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                          carCustomization.customUseOriginalColor !== false
                            ? 'border-amber-400 bg-amber-400/20 text-amber-300'
                            : 'border-white/15 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
                        }`}
                      >
                        Заводський (оригінал)
                      </button>
                    )}
                    <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                      <span>Свій колір:</span>
                      <input
                        type="color"
                        value={carCustomization.color}
                        onChange={(e) =>
                          onChangeCarCustomization({
                            ...carCustomization,
                            color: e.target.value,
                            customUseOriginalColor: false,
                          })
                        }
                        className="h-7 w-10 cursor-pointer rounded border border-white/20 bg-transparent"
                      />
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {CAR_COLOR_PRESETS.map((preset) => {
                    const selected =
                      (!carCustomization.customModelUrl ||
                        carCustomization.customUseOriginalColor === false) &&
                      carCustomization.color.toLowerCase() === preset.hex.toLowerCase();
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        onClick={() =>
                          onChangeCarCustomization({
                            ...carCustomization,
                            color: preset.hex,
                            customUseOriginalColor: false,
                          })
                        }
                        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-amber-400 bg-amber-400/12'
                            : 'border-white/10 bg-zinc-900/70 hover:bg-zinc-800'
                        }`}
                      >
                        <span
                          className="h-5 w-5 shrink-0 rounded-full border border-white/25"
                          style={{ backgroundColor: preset.hex }}
                        />
                        <span className="truncate text-xs font-medium text-zinc-200">
                          {preset.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Wheel Style */}
              <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-4">
                <div className="text-sm font-semibold text-white mb-3">Диски та шини коліс</div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {WHEEL_STYLE_OPTIONS.map((w) => {
                    const selected = carCustomization.wheelStyle === w.value;
                    return (
                      <button
                        key={w.value}
                        type="button"
                        onClick={() =>
                          onChangeCarCustomization({ ...carCustomization, wheelStyle: w.value })
                        }
                        className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-colors ${
                          selected
                            ? 'border-amber-400 bg-amber-400/12 text-white'
                            : 'border-white/10 bg-zinc-900/70 text-zinc-300 hover:bg-zinc-800'
                        }`}
                      >
                        <span className="text-xs font-medium">{w.label}</span>
                        {selected && <Check className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Electronic Systems & Doors Showcase */}
              <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-white mb-3">
                  <ShieldCheck className="h-4 w-4 text-amber-400" />
                  <span>Системи стабілізації та огляд дверей</span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={onToggleTractionControl}
                    className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                      tcEnabled
                        ? 'border-emerald-500/40 bg-emerald-950/20 text-emerald-200'
                        : 'border-amber-400 bg-amber-400/15 text-amber-200'
                    }`}
                  >
                    <div className="text-xs font-semibold">
                      Трекшн (TC): {tcEnabled ? 'Увімкнено' : 'Вимкнено (DRIFT)'}
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-400">
                      Клавіша T — дозволяє контрольований занос
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleAbs}
                    className={`rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                      absEnabled
                        ? 'border-sky-500/40 bg-sky-950/20 text-sky-200'
                        : 'border-white/10 bg-zinc-900/70 text-zinc-300'
                    }`}
                  >
                    <div className="text-xs font-semibold">
                      ABS: {absEnabled ? 'Увімкнено' : 'Вимкнено'}
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-400">
                      Запобігає блокуванню коліс (4500 Н·м)
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleDoors}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                      doorsOpen
                        ? 'border-amber-400 bg-amber-400/15 text-amber-200'
                        : 'border-white/10 bg-zinc-900/70 text-zinc-200 hover:bg-zinc-800'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-semibold">
                        Двері: {doorsOpen ? 'Відчинено' : 'Зачинено'}
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-400">
                        Клавіша G (при зупинці)
                      </div>
                    </div>
                    <DoorOpen className="h-4 w-4 text-amber-400 shrink-0" />
                  </button>
                </div>
              </div>

              {/* Data Asset JSON (VE-911-992.2) */}
              <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Code2 className="h-4 w-4 text-amber-400" />
                    <span>Паспорт активу (Data Asset JSON · VE-911-992.2)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(
                          JSON.stringify(GTS_911_ASSET_JSON, null, 2),
                        );
                        setCopiedAssetJson(true);
                        window.setTimeout(() => setCopiedAssetJson(false), 1800);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors"
                    >
                      {copiedAssetJson ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-amber-400" />
                      )}
                      <span>{copiedAssetJson ? 'Скопійовано' : 'Копіювати JSON'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAssetJson((v) => !v)}
                      className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/20 transition-colors"
                    >
                      {showAssetJson ? 'Сховати' : 'Переглянути'}
                    </button>
                  </div>
                </div>
                {showAssetJson && (
                  <pre className="mt-3 max-h-60 overflow-auto rounded-xl border border-white/10 bg-zinc-900/90 p-3 font-mono-num text-[11px] leading-relaxed text-zinc-300">
                    {JSON.stringify(GTS_911_ASSET_JSON, null, 2)}
                  </pre>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-6 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const reset = inputManager.resetConfig();
                setConfig({
                  ...reset,
                  buttonBindings: { ...reset.buttonBindings },
                });
                setConfigNotice('Скинуто до стандартних налаштувань.');
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-white/10 transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Скинути за замовчуванням
            </button>

            <button
              type="button"
              onClick={handleExportConfig}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-zinc-800/80 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700 transition-colors"
            >
              <Download className="h-3.5 w-3.5 text-amber-400" />
              <span>Експорт (.json)</span>
            </button>

            <input
              ref={configFileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleImportConfigFile(file);
              }}
            />
            <button
              type="button"
              onClick={() => configFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-zinc-800/80 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700 transition-colors"
            >
              <FileUp className="h-3.5 w-3.5 text-sky-400" />
              <span>Імпорт (.json)</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-amber-400 px-5 py-2 text-sm font-semibold text-zinc-950 hover:bg-amber-300 transition-colors"
          >
            Готово до поїздки
          </button>
        </div>
      </div>
    </div>
  );
};
