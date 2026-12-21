import React, { useEffect, useRef, useState } from 'react';
import { Check, Gamepad2, Gauge, RotateCcw, Sliders, X } from 'lucide-react';
import {
  inferPedalCalibration,
  WHEEL_COMMAND_OPTIONS,
  type InputManager,
} from '../sim/inputManager';
import type {
  PedalMappingMode,
  RawGamepadSnapshot,
  WheelCalibrationConfig,
  WheelCommand,
} from '../types/sim';

interface SteeringWheelModalProps {
  open: boolean;
  inputManager: InputManager;
  onClose: () => void;
}

interface AxisActivityInfo {
  baseline: number;
  peakVal: number;
  maxDelta: number;
  lastMovedAt: number;
}

function getStiffnessLabel(val: number): string {
  if (val < 0.85) return 'М’яка (швидкий відгук)';
  if (val <= 1.25) return 'Стандартна';
  return 'Жорстка (плавний натиск)';
}

export const SteeringWheelModal: React.FC<SteeringWheelModalProps> = ({
  open,
  inputManager,
  onClose,
}) => {
  const [config, setConfig] = useState<WheelCalibrationConfig>(() => ({
    ...inputManager.config,
    buttonBindings: { ...inputManager.config.buttonBindings },
  }));
  const [gamepads, setGamepads] = useState<RawGamepadSnapshot[]>([]);
  const [liveOutput, setLiveOutput] = useState({ steer: 0, throttle: 0, brake: 0 });
  const [axisActivity, setAxisActivity] = useState<Record<number, AxisActivityInfo>>({});
  const [lastPressedBtn, setLastPressedBtn] = useState<number | null>(null);

  const activityRef = useRef<Record<number, AxisActivityInfo>>({});
  const prevButtonsRef = useRef<boolean[]>([]);
  const trackedGamepadIdxRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setConfig({
      ...inputManager.config,
      buttonBindings: { ...inputManager.config.buttonBindings },
    });
    activityRef.current = {};
    setAxisActivity({});
    setLastPressedBtn(null);
    prevButtonsRef.current = [];
    trackedGamepadIdxRef.current = null;
  }, [open, inputManager]);

  useEffect(() => {
    if (!open) return;

    const interval = window.setInterval(() => {
      const list = inputManager.getConnectedGamepads();
      setGamepads(list);

      const polled = inputManager.poll(0.05);
      setLiveOutput({
        steer: polled.steer,
        throttle: polled.throttle,
        brake: polled.brake,
      });

      const activeGp =
        (config.preferredGamepadIndex !== null
          ? list.find((g) => g.index === config.preferredGamepadIndex)
          : list[0]) ?? list[0];

      if (!activeGp) return;

      // Initialize or reset baseline when device changes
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

      // Track live axis movement from baseline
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
        // Ignore POV hat float values > 1.08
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

      // Track button presses to highlight button on screen
      for (let b = 0; b < activeGp.buttons.length; b++) {
        const curr = activeGp.buttons[b];
        const prev = prevButtonsRef.current[b] ?? false;
        if (curr && !prev) {
          setLastPressedBtn(b);
        }
      }
      prevButtonsRef.current = [...activeGp.buttons];
    }, 50);

    return () => window.clearInterval(interval);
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

    // Also refresh resting offset of already bound pedals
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

    const act = activityRef.current[axisIdx];
    const currentVal = activeGp?.axes[axisIdx] ?? 0;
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
      // Clear duplicate binding of the same command on other buttons
      for (const [k, v] of Object.entries(nextBindings)) {
        if (Number(k) !== btnIdx && v === cmd) {
          nextBindings[Number(k)] = 'none';
        }
      }
    }
    nextBindings[btnIdx] = cmd;
    updateCfg({ buttonBindings: nextBindings });
  };

  const axisCount = activeGp ? activeGp.axes.length : 6;
  const buttonCount = activeGp ? Math.max(12, activeGp.buttons.length) : 12;
  const nowMs = Date.now();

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
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <Sliders className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-lg font-semibold tracking-wide text-white">
              Налаштування руля, педалей та кнопок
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

        <div className="space-y-6 p-6">
          {/* Device Status + Calibrated Output Bars */}
          <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-zinc-400">Підключений контролер / руль</div>
                <div className="mt-1 text-sm font-semibold text-white">
                  {activeGp
                    ? activeGp.id
                    : 'Руль не знайдено — натисніть будь-яку кнопку на рулі або покрутіть його'}
                </div>
              </div>

              {gamepads.length > 1 && (
                <select
                  value={config.preferredGamepadIndex ?? ''}
                  onChange={(e) =>
                    updateCfg({
                      preferredGamepadIndex: e.target.value === '' ? null : Number(e.target.value),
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

            {/* Live Calibrated Output Preview */}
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
          </div>

          {/* Interactive Visual Axis Scales with Highlight & One-Click Role Assignment */}
          {activeGp && (
            <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Шкали осей руля і педалей
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Натисніть педаль газу або гальма — відповідна шкала підсвітиться, і ви зможете
                    одразу обрати, що це за педаль.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={recaptureBaseline}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5 text-amber-400" />
                  <span>Оновити нуль (педалі відпущені)</span>
                </button>
              </div>

              <div className="space-y-2">
                {analogAxes.map(({ idx, val }) => {
                  const act = axisActivity[idx];
                  const baseVal = act?.baseline ?? val;
                  const currDelta = Math.abs(val - baseVal);
                  const recentlyMoved =
                    currDelta > 0.1 ||
                    (act !== undefined && act.maxDelta > 0.15 && nowMs - act.lastMovedAt < 3000);
                  const span = Math.abs(baseVal) > 0.55 ? 2.0 : 1.0;
                  const barPct = Math.min(100, (currDelta / span) * 100);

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
                      {/* Axis label & live visual scale bar */}
                      <div className="flex min-w-[220px] flex-1 items-center gap-3">
                        <div className="w-20 shrink-0">
                          <div className="text-xs font-semibold text-white">Вісь {idx}</div>
                          <div className="font-mono-num text-[11px] text-zinc-400">
                            {val.toFixed(2)}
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
                              style={{ width: `${Math.max(currDelta > 0.03 ? 4 : 0, barPct)}%` }}
                            />
                          </div>
                        </div>

                        {recentlyMoved && (
                          <span className="shrink-0 rounded-md bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-zinc-950">
                            АКТИВНА
                          </span>
                        )}
                      </div>

                      {/* Role assignment buttons */}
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
                  {ignoredHatAxes.map((h) => `Вісь ${h.idx} (${h.val.toFixed(2)})`).join(', ')} —
                  автоматично ігнорується для педалей.
                </div>
              )}
            </div>
          )}

          {/* Steering & Pedals Stiffness / Sensitivity Tuning */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Steering */}
            <div className="rounded-xl border border-white/10 bg-zinc-950/50 p-4 space-y-3">
              <div className="text-sm font-semibold text-white">Кермо</div>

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

              <label className="block text-xs text-zinc-400">
                Мертва зона:{' '}
                <span className="font-mono-num text-zinc-200">
                  {Math.round(config.steerDeadzone * 100)}%
                </span>
                <input
                  type="range"
                  min={0}
                  max={0.18}
                  step={0.01}
                  value={config.steerDeadzone}
                  onChange={(e) => updateCfg({ steerDeadzone: Number(e.target.value) })}
                  className="mt-1 w-full accent-amber-400"
                />
              </label>

              <label className="block text-xs text-zinc-400">
                Плавність центру:{' '}
                <span className="font-mono-num text-zinc-200">
                  {config.steerLinearity.toFixed(2)}
                </span>
                <input
                  type="range"
                  min={1.0}
                  max={2.2}
                  step={0.05}
                  value={config.steerLinearity}
                  onChange={(e) => updateCfg({ steerLinearity: Number(e.target.value) })}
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
                  {config.throttleStiffness.toFixed(2)} · {getStiffnessLabel(config.throttleStiffness)}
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
                  {config.brakeStiffness.toFixed(2)} · {getStiffnessLabel(config.brakeStiffness)}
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

          {/* Interactive Wheel Button Highlight & Command Binding */}
          <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Gamepad2 className="h-4 w-4 text-amber-400" />
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    Кнопки на рулі (наприклад A, B, X, Y, пелюстки)
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Натисніть будь-яку кнопку на рулі — вона підсвітиться, і ви зможете призначити їй
                    потрібну команду. Стандартні команди вже налаштовані.
                  </p>
                </div>
              </div>
            </div>

            {lastPressedBtn !== null && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400 bg-amber-400/12 px-4 py-2.5">
                <div className="text-xs font-semibold text-amber-300">
                  Ви щойно натиснули:{' '}
                  <span className="font-mono-num text-white">Кнопка #{lastPressedBtn}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-zinc-300">Призначити команду:</span>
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
                      onChange={(e) => assignButtonCommand(btnIdx, e.target.value as WheelCommand)}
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

          {/* Wheel rotation angle & Mouse Steering fallback */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-white/10 bg-zinc-950/50 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Gauge className="h-4 w-4 text-amber-400" />
                Кут повороту візуального руля
              </div>
              <div className="flex items-center gap-2 pt-1">
                {[270, 540, 900].map((deg) => (
                  <button
                    key={deg}
                    type="button"
                    onClick={() => updateCfg({ steerMaxAngleDeg: deg })}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      config.steerMaxAngleDeg === deg
                        ? 'bg-amber-400 text-zinc-950'
                        : 'bg-white/10 text-zinc-300 hover:bg-white/15'
                    }`}
                  >
                    {deg}°
                  </button>
                ))}
              </div>
            </div>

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
                Дозволяє плавно повертати кермо рухом миші по горизонталі, а газ/гальма — клавішами W/S.
              </p>
            </div>
          </div>

          {/* Keyboard Controls Reference */}
          <div className="rounded-xl border border-white/10 bg-zinc-950/50 p-4">
            <div className="text-xs font-semibold text-zinc-300 mb-2.5">
              Клавіші керування на клавіатурі
            </div>
            <div className="grid grid-cols-2 gap-y-1.5 gap-x-4 text-xs text-zinc-400 sm:grid-cols-3">
              <div><span className="font-mono-num text-zinc-100">W / S</span> — Газ / Гальма (Задній)</div>
              <div><span className="font-mono-num text-zinc-100">A / D</span> — Кермо вліво / вправо</div>
              <div><span className="font-mono-num text-zinc-100">Q / E</span> — Поворотники</div>
              <div><span className="font-mono-num text-zinc-100">L</span> — Фари</div>
              <div><span className="font-mono-num text-zinc-100">C</span> — Зміна камери</div>
              <div><span className="font-mono-num text-zinc-100">Пробіл</span> — Ручне гальмо</div>
              <div><span className="font-mono-num text-zinc-100">Z / X</span> — Передачі / Задній хід</div>
              <div><span className="font-mono-num text-zinc-100">H</span> — Клаксон</div>
              <div><span className="font-mono-num text-zinc-100">R</span> — Повернути авто на смугу</div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 px-6 py-4">
          <button
            type="button"
            onClick={() => {
              const reset = inputManager.resetConfig();
              setConfig({
                ...reset,
                buttonBindings: { ...reset.buttonBindings },
              });
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:bg-white/10 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Скинути за замовчуванням
          </button>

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
