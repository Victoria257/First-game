import React, { useEffect, useRef, useState } from 'react';
import { Gauge, RotateCcw, Sliders, X } from 'lucide-react';
import type { InputManager } from '../sim/inputManager';
import type {
  PedalMappingMode,
  RawGamepadSnapshot,
  WheelCalibrationConfig,
} from '../types/sim';

interface SteeringWheelModalProps {
  open: boolean;
  inputManager: InputManager;
  onClose: () => void;
}

type DetectTarget = 'steer' | 'throttle' | 'brake' | null;

export const SteeringWheelModal: React.FC<SteeringWheelModalProps> = ({
  open,
  inputManager,
  onClose,
}) => {
  const [config, setConfig] = useState<WheelCalibrationConfig>(() => ({
    ...inputManager.config,
  }));
  const [gamepads, setGamepads] = useState<RawGamepadSnapshot[]>([]);
  const [liveOutput, setLiveOutput] = useState({ steer: 0, throttle: 0, brake: 0 });
  const [detectTarget, setDetectTarget] = useState<DetectTarget>(null);
  const baselineAxesRef = useRef<number[]>([]);

  useEffect(() => {
    if (!open) return;
    setConfig({ ...inputManager.config });

    const interval = window.setInterval(() => {
      const list = inputManager.getConnectedGamepads();
      setGamepads(list);
      const polled = inputManager.poll(0.05);
      setLiveOutput({
        steer: polled.steer,
        throttle: polled.throttle,
        brake: polled.brake,
      });

      // Handle live auto-detection of axis movement
      if (detectTarget && list.length > 0) {
        const activeGp =
          (config.preferredGamepadIndex !== null
            ? list.find((g) => g.index === config.preferredGamepadIndex)
            : list[0]) ?? list[0];
        const base = baselineAxesRef.current;
        if (activeGp && base.length === activeGp.axes.length) {
          let bestIdx = -1;
          let bestDelta = 0.28; // minimum movement threshold
          for (let i = 0; i < activeGp.axes.length; i++) {
            const delta = Math.abs(activeGp.axes[i] - base[i]);
            if (delta > bestDelta) {
              bestDelta = delta;
              bestIdx = i;
            }
          }
          if (bestIdx !== -1) {
            const restVal = base[bestIdx];
            const movedVal = activeGp.axes[bestIdx];
            const next = { ...config };

            if (detectTarget === 'steer') {
              next.steerAxis = bestIdx;
            } else {
              // Infer pedal mapping mode from rest value
              let mode: PedalMappingMode = 'rest_positive';
              if (restVal > 0.65 && movedVal < restVal - 0.25) {
                mode = 'rest_positive';
              } else if (restVal < -0.65 && movedVal > restVal + 0.25) {
                mode = 'rest_negative';
              } else if (Math.abs(restVal) < 0.2 && movedVal > 0.25) {
                mode = 'zero_to_one';
              } else if (Math.abs(restVal) < 0.2 && movedVal < -0.25) {
                mode = 'combined_split';
              }

              if (detectTarget === 'throttle') {
                next.throttleAxis = bestIdx;
                next.throttleMode = mode;
              } else {
                next.brakeAxis = bestIdx;
                next.brakeMode = mode;
              }
            }
            setConfig(next);
            inputManager.saveConfig(next);
            setDetectTarget(null);
          }
        }
      }
    }, 50);

    return () => window.clearInterval(interval);
  }, [open, inputManager, detectTarget, config]);

  if (!open) return null;

  const updateCfg = (patch: Partial<WheelCalibrationConfig>) => {
    const next = { ...config, ...patch };
    setConfig(next);
    inputManager.saveConfig(next);
  };

  const startAutoDetect = (target: DetectTarget) => {
    const active =
      (config.preferredGamepadIndex !== null
        ? gamepads.find((g) => g.index === config.preferredGamepadIndex)
        : gamepads[0]) ?? gamepads[0];
    if (!active) return;
    baselineAxesRef.current = [...active.axes];
    setDetectTarget(target);
  };

  const activeGp =
    (config.preferredGamepadIndex !== null
      ? gamepads.find((g) => g.index === config.preferredGamepadIndex)
      : gamepads[0]) ?? gamepads[0];

  const axisCount = activeGp ? activeGp.axes.length : 4;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/10 bg-zinc-900 text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div className="flex items-center gap-3">
            <Sliders className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-lg font-semibold tracking-wide text-white">
              Налаштування руля, педалей та керування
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
          {/* Device Detection Status */}
          <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-zinc-400">Підключений контролер / руль</div>
                <div className="mt-1 text-sm font-semibold text-white">
                  {activeGp
                    ? activeGp.id
                    : 'Руль або геймпад не знайдено — натисніть будь-яку кнопку чи покрутіть рулем'}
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
                  <span>Кермо (калібровано)</span>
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
                  <span>Газ</span>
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
                  <span>Гальма</span>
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

            {/* Raw axes readout when wheel is plugged in */}
            {activeGp && (
              <div className="mt-4 border-t border-white/10 pt-3">
                <div className="text-xs text-zinc-400 mb-2">
                  Сирі осі пристрою (рухайте рулем або педалями для перевірки):
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {activeGp.axes.map((val, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs border border-white/5"
                    >
                      <span className="text-zinc-400">Вісь {idx}</span>
                      <span className="font-mono-num text-zinc-100">{val.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Steering & Pedals Axis Binding */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {/* Steering */}
            <div className="rounded-xl border border-white/10 bg-zinc-950/50 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-white">Кермо</span>
                {activeGp && (
                  <button
                    type="button"
                    onClick={() => startAutoDetect(detectTarget === 'steer' ? null : 'steer')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      detectTarget === 'steer'
                        ? 'bg-amber-500 text-zinc-950'
                        : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                    }`}
                  >
                    {detectTarget === 'steer' ? 'Крутіть руль...' : 'Авто-вибір'}
                  </button>
                )}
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

              <label className="block text-xs text-zinc-400">
                Мертва зона: <span className="font-mono-num text-zinc-200">{Math.round(config.steerDeadzone * 100)}%</span>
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
                Плавність центру: <span className="font-mono-num text-zinc-200">{config.steerLinearity.toFixed(2)}</span>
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

              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.steerInvert}
                  onChange={(e) => updateCfg({ steerInvert: e.target.checked })}
                  className="rounded accent-amber-400"
                />
                Інвертувати руль
              </label>
            </div>

            {/* Throttle */}
            <div className="rounded-xl border border-white/10 bg-zinc-950/50 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-white">Педаль газу</span>
                {activeGp && (
                  <button
                    type="button"
                    onClick={() => startAutoDetect(detectTarget === 'throttle' ? null : 'throttle')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      detectTarget === 'throttle'
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                    }`}
                  >
                    {detectTarget === 'throttle' ? 'Натисніть газ...' : 'Авто-вибір'}
                  </button>
                )}
              </div>

              <label className="block text-xs text-zinc-400">
                Вісь газу
                <select
                  value={config.throttleAxis}
                  onChange={(e) => updateCfg({ throttleAxis: Number(e.target.value) })}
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
                Режим осі педалі
                <select
                  value={config.throttleMode}
                  onChange={(e) =>
                    updateCfg({ throttleMode: e.target.value as PedalMappingMode })
                  }
                  className="mt-1 w-full rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="rest_positive">Стандарт руля (+1 відпущено → -1 натиснуто)</option>
                  <option value="rest_negative">XInput (-1 відпущено → +1 натиснуто)</option>
                  <option value="zero_to_one">Діапазон 0 → +1</option>
                  <option value="combined_split">Спільна вісь (Газ у мінус)</option>
                </select>
              </label>

              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={config.throttleInvert}
                  onChange={(e) => updateCfg({ throttleInvert: e.target.checked })}
                  className="rounded accent-emerald-400"
                />
                Інвертувати газ
              </label>
            </div>

            {/* Brake */}
            <div className="rounded-xl border border-white/10 bg-zinc-950/50 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-white">Педаль гальма</span>
                {activeGp && (
                  <button
                    type="button"
                    onClick={() => startAutoDetect(detectTarget === 'brake' ? null : 'brake')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      detectTarget === 'brake'
                        ? 'bg-rose-500 text-white'
                        : 'bg-white/10 text-zinc-200 hover:bg-white/15'
                    }`}
                  >
                    {detectTarget === 'brake' ? 'Натисніть гальма...' : 'Авто-вибір'}
                  </button>
                )}
              </div>

              <label className="block text-xs text-zinc-400">
                Вісь гальма
                <select
                  value={config.brakeAxis}
                  onChange={(e) => updateCfg({ brakeAxis: Number(e.target.value) })}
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
                Режим осі педалі
                <select
                  value={config.brakeMode}
                  onChange={(e) => updateCfg({ brakeMode: e.target.value as PedalMappingMode })}
                  className="mt-1 w-full rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1.5 text-xs text-white"
                >
                  <option value="rest_positive">Стандарт руля (+1 відпущено → -1 натиснуто)</option>
                  <option value="rest_negative">XInput (-1 відпущено → +1 натиснуто)</option>
                  <option value="zero_to_one">Діапазон 0 → +1</option>
                  <option value="combined_split">Спільна вісь (Гальма у плюс)</option>
                </select>
              </label>

              <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={config.brakeInvert}
                  onChange={(e) => updateCfg({ brakeInvert: e.target.checked })}
                  className="rounded accent-rose-400"
                />
                Інвертувати гальма
              </label>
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
                <span className="text-sm font-semibold text-white">Керування мишкою (якщо немає руля)</span>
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

          {/* Keyboard & Wheel Controls Reference */}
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
              <div><span className="font-mono-num text-zinc-100">Z / X</span> — Передачі (ручна КП)</div>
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
              setConfig(reset);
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
