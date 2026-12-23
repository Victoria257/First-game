import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CarFront,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Flag,
  History,
  Lightbulb,
  Maximize2,
  Minimize2,
  Moon,
  ReceiptText,
  RotateCcw,
  RotateCw,
  Sliders,
  Sun,
  Sunset,
  Trash2,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CameraMode,
  DrivingTelemetry,
  InstructorNotice,
  TimeOfDay,
  TrackId,
  TransmissionMode,
} from '../types/sim';

export interface MapLandmark {
  x: number;
  z: number;
  label: string;
  kind: 'parking' | 'mall' | 'garage' | 'rail' | 'courtyard' | 'deadend' | 'intersection';
}

interface CockpitHudProps {
  telemetry: DrivingTelemetry;
  notices: InstructorNotice[];
  roadPath: { x: number; z: number; zone: 'city' | 'countryside' }[];
  mapLandmarks?: MapLandmark[];
  cameraMode: CameraMode;
  timeOfDay: TimeOfDay;
  transmission: TransmissionMode;
  mirrorsEnabled: boolean;
  isFullscreen: boolean;
  muted: boolean;
  hasCustomModel?: boolean;
  historyCount?: number;
  onCameraChange: (cam: CameraMode) => void;
  onTimeChange: (tod: TimeOfDay) => void;
  onTransmissionChange: (t: TransmissionMode) => void;
  onToggleMirrors: () => void;
  onToggleFullscreen: () => void;
  onToggleMute: () => void;
  onToggleHeadlights: () => void;
  onToggleLeftBlinker: () => void;
  onToggleRightBlinker: () => void;
  onToggleTractionControl: () => void;
  onToggleAbs: () => void;
  onOpenWheelSetup: (tab?: 'wheel' | 'buttons' | 'car') => void;
  onOpenHistory?: () => void;
  onSwitchTrack?: (trackId: TrackId) => void;
  onFlipCustomModel?: () => void;
  onOrbitPreset?: (preset: 'front34' | 'front' | 'side' | 'rear' | 'top') => void;
  onZoomOrbit?: (delta: number) => void;
  onResetCar: () => void;
  onClearFines: () => void;
}

export const CockpitHud: React.FC<CockpitHudProps> = ({
  telemetry,
  notices,
  roadPath,
  mapLandmarks = [],
  cameraMode,
  timeOfDay,
  transmission: _transmission,
  mirrorsEnabled,
  isFullscreen,
  muted,
  hasCustomModel = false,
  historyCount = 0,
  onCameraChange,
  onTimeChange,
  onTransmissionChange: _onTransmissionChange,
  onToggleMirrors,
  onToggleFullscreen,
  onToggleMute,
  onToggleHeadlights,
  onToggleLeftBlinker,
  onToggleRightBlinker,
  onToggleTractionControl,
  onToggleAbs,
  onOpenWheelSetup,
  onOpenHistory,
  onSwitchTrack,
  onFlipCustomModel,
  onOrbitPreset,
  onZoomOrbit,
  onResetCar,
  onClearFines,
}) => {
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [finesExpanded, setFinesExpanded] = useState(true);
  const [impactFlash, setImpactFlash] = useState(false);
  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!telemetry.lastImpactAt) return;
    setImpactFlash(true);
    const t = window.setTimeout(() => setImpactFlash(false), 320);
    return () => window.clearTimeout(t);
  }, [telemetry.lastImpactAt]);

  useEffect(() => {
    const canvas = mapCanvasRef.current;
    if (!canvas || roadPath.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of roadPath) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const pad = 18;
    const spanX = Math.max(100, maxX - minX);
    const spanZ = Math.max(100, maxZ - minZ);
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const midX = (minX + maxX) * 0.5;
    const midZ = (minZ + maxZ) * 0.5;

    const toMap = (wx: number, wz: number): [number, number] => [
      w * 0.5 + (wx - midX) * scale,
      h * 0.5 + (wz - midZ) * scale,
    ];

    // Draw wider 4-lane road loop
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 0; i < roadPath.length; i++) {
      const a = roadPath[i];
      const b = roadPath[(i + 1) % roadPath.length];
      const [ax, ay] = toMap(a.x, a.z);
      const [bx, by] = toMap(b.x, b.z);
      ctx.strokeStyle = telemetry.unlimitedSpeed
        ? '#38bdf8'
        : a.zone === 'city'
          ? '#60a5fa'
          : '#94a3b8';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }

    // Special map landmarks (Garage, Courtyard, Street P, Dead-end, Mall, Railway)
    ctx.font = 'bold 8.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const lm of mapLandmarks) {
      const [lx, ly] = toMap(lm.x, lm.z);
      ctx.fillStyle =
        lm.kind === 'rail'
          ? '#ef4444'
          : lm.kind === 'mall'
            ? '#a855f7'
            : lm.kind === 'garage'
              ? '#10b981'
              : lm.kind === 'courtyard'
                ? '#14b8a6'
                : lm.kind === 'deadend'
                  ? '#f59e0b'
                  : '#3b82f6';
      const boxW = Math.max(20, lm.label.length * 6 + 6);
      ctx.fillRect(lx - boxW * 0.5, ly - 6, boxW, 12);
      ctx.fillStyle = lm.kind === 'deadend' ? '#09090b' : '#ffffff';
      ctx.fillText(lm.label, lx, ly + 0.5);
    }

    // Traffic lights
    for (const tl of telemetry.trafficLights) {
      const [tx, ty] = toMap(tl.x, tl.z);
      ctx.fillStyle =
        tl.state === 'red' ? '#ef4444' : tl.state === 'yellow' ? '#facc15' : '#22c55e';
      ctx.beginPath();
      ctx.arc(tx, ty, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Traffic vehicles
    for (const td of telemetry.trafficDots) {
      const [tx, ty] = toMap(td.x, td.z);
      ctx.fillStyle = td.isStopped ? '#f97316' : '#f4f4f5';
      ctx.beginPath();
      ctx.arc(tx, ty, 2.7, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player heading arrow
    const [px, py] = toMap(telemetry.playerX, telemetry.playerZ);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-telemetry.playerHeading);
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3.4);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [telemetry, roadPath, mapLandmarks]);

  const latestNotice = notices[notices.length - 1];
  // Ukrainian legal threshold: +20 km/h tolerance (city 50 -> >70 km/h triggers fine); disabled on speed_circuit
  const isSpeeding =
    !telemetry.unlimitedSpeed && telemetry.speedKmh > telemetry.speedLimitKmh + 20;
  const maxRpm = Math.max(3000, telemetry.maxRpm || 6500);
  const rpmRatio = Math.min(1, telemetry.rpm / maxRpm);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4">
      {/* Impact Flash Border */}
      {impactFlash && (
        <div className="pointer-events-none fixed inset-0 z-40 border-4 border-rose-500/85 bg-rose-600/20 transition-opacity duration-150" />
      )}

      {/* Enlarged Rearview Mirrors Overlay Bezels */}
      {mirrorsEnabled && (
        <div className="pointer-events-none fixed top-[14px] left-1/2 z-10 -translate-x-1/2 flex items-start gap-[10px]">
          {/* Left Side Mirror (wide screens >= 1200px) */}
          <div className="hidden min-[1200px]:flex relative mt-[7px] h-[84px] w-[156px] items-end justify-center rounded-xl border-2 border-zinc-700/90 bg-transparent shadow-2xl overflow-hidden">
            <span className="mb-0.5 rounded bg-black/65 px-1.5 py-0.2 text-[9px] font-semibold tracking-wide text-zinc-200">
              ЛІВЕ
            </span>
          </div>

          {/* Center Interior Rearview Mirror */}
          <div className="relative flex h-[86px] w-[272px] min-[1200px]:h-[98px] min-[1200px]:w-[312px] items-end justify-center rounded-xl border-2 border-zinc-700/95 bg-transparent shadow-2xl overflow-hidden">
            <span className="mb-0.5 rounded bg-black/65 px-2 py-0.2 text-[9px] font-semibold tracking-wide text-zinc-200">
              ДЗЕРКАЛО ЗАДНЬОГО ВИДУ
            </span>
          </div>

          {/* Right Side Mirror (wide screens >= 1200px) */}
          <div className="hidden min-[1200px]:flex relative mt-[7px] h-[84px] w-[156px] items-end justify-center rounded-xl border-2 border-zinc-700/90 bg-transparent shadow-2xl overflow-hidden">
            <span className="mb-0.5 rounded bg-black/65 px-1.5 py-0.2 text-[9px] font-semibold tracking-wide text-zinc-200">
              ПРАВЕ
            </span>
          </div>
        </div>
      )}

      {/* Top Row: Left Cluster + Center Notice + Right GPS Map & Fines */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left Automotive Speed, Distance & Rule Cluster */}
        <div className="pointer-events-auto rounded-2xl border border-white/10 bg-zinc-950/90 px-4 py-3 shadow-xl">
          <div className="flex items-center gap-4">
            {telemetry.unlimitedSpeed ? (
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-4 border-zinc-500 bg-white font-display text-xl font-bold text-zinc-950"
                title="Швидкісний трек — без обмежень швидкості"
              >
                ∞
              </div>
            ) : (
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-4 border-red-600 bg-white font-display text-lg font-bold text-zinc-950"
                title={`Знак ${telemetry.speedLimitKmh} (штраф понад ${telemetry.speedLimitKmh + 20} км/год)`}
              >
                {telemetry.speedLimitKmh}
              </div>
            )}

            <div className="flex items-baseline gap-2.5">
              <span
                className={`font-display text-4xl font-bold leading-none tabular-nums ${
                  isSpeeding ? 'text-rose-400' : 'text-white'
                }`}
              >
                {telemetry.speedKmh}
              </span>
              <span className="text-xs font-medium text-zinc-400">
                км/год
                <span className="block font-mono-num text-[10px] text-zinc-500">
                  {telemetry.unlimitedSpeed ? '∞ безліміт' : `макс ${telemetry.maxSpeedKmh}`}
                </span>
              </span>
            </div>

            <div className="h-9 w-px bg-white/10" />

            <div className="flex flex-col items-center">
              <span className="text-[11px] text-zinc-400">Пер.</span>
              <span className="font-display text-xl font-bold leading-tight text-amber-400">
                {telemetry.gear}
              </span>
            </div>
          </div>

          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full transition-all duration-75 ${
                rpmRatio > 0.85 ? 'bg-rose-500' : 'bg-amber-400'
              }`}
              style={{ width: `${rpmRatio * 100}%` }}
            />
          </div>

          {/* Track Distance Telemetry: Total / Driven / Remaining */}
          <div className="mt-2 flex items-center justify-between gap-3 border-b border-white/10 pb-1.5 text-[11px] text-zinc-300 font-mono-num">
            <span>
              Траса <strong className="text-white">{telemetry.trackLengthKm.toFixed(2)} км</strong>
            </span>
            <span>
              Проїхав <strong className="text-emerald-400">{telemetry.distanceKm.toFixed(2)} км</strong>
            </span>
            <span>
              Залиш. <strong className="text-amber-300">{telemetry.remainingKm.toFixed(2)} км</strong>
            </span>
          </div>

          <div className="mt-2 flex items-center justify-between gap-3 text-xs text-zinc-400">
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="font-medium text-zinc-200">
                {telemetry.unlimitedSpeed
                  ? 'Трек · Безліміт'
                  : telemetry.zone === 'city'
                    ? 'Місто'
                    : 'За містом'}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Оцінка{' '}
                <strong
                  className={`font-mono-num ${
                    telemetry.score >= 85
                      ? 'text-emerald-400'
                      : telemetry.score >= 60
                        ? 'text-amber-400'
                        : 'text-rose-400'
                  }`}
                >
                  {telemetry.score}
                </strong>
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleTractionControl}
                title="Трекшн-контроль TC / Дрифт (T)"
                className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] font-bold transition-colors ${
                  telemetry.tcEnabled
                    ? 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                    : 'bg-amber-400 text-zinc-950'
                }`}
              >
                {telemetry.tcEnabled ? 'TC' : 'DRIFT'}
              </button>
              <button
                type="button"
                onClick={onToggleAbs}
                title="Антиблокувальна система (ABS)"
                className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] font-bold transition-colors ${
                  telemetry.absEnabled
                    ? 'bg-sky-500/20 text-sky-300'
                    : 'bg-zinc-800 text-zinc-500'
                }`}
              >
                ABS
              </button>
              <button
                type="button"
                onClick={onToggleLeftBlinker}
                title="Лівий поворот (Q)"
                className={`rounded px-1.5 py-0.5 font-mono-num text-xs transition-colors ${
                  telemetry.leftBlinker
                    ? 'bg-emerald-500/25 text-emerald-300'
                    : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                ◀
              </button>
              <button
                type="button"
                onClick={onToggleHeadlights}
                title="Фари (L)"
                className={`rounded p-1 transition-colors ${
                  telemetry.headlights
                    ? 'bg-amber-400/20 text-amber-300'
                    : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                <Lightbulb className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onToggleRightBlinker}
                title="Правий поворот (E)"
                className={`rounded px-1.5 py-0.5 font-mono-num text-xs transition-colors ${
                  telemetry.rightBlinker
                    ? 'bg-emerald-500/25 text-emerald-300'
                    : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                ▶
              </button>
            </div>
          </div>

          {(telemetry.downforceKg >= 8 ||
            telemetry.activeWingRatio > 0.08 ||
            telemetry.airbrakeActive ||
            telemetry.isDrifting) && (
            <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-white/10 pt-1.5 text-[10px] font-mono-num">
              <span className="text-zinc-400">
                Притиск: <strong className="text-sky-300">{telemetry.downforceKg} кг</strong>
              </span>
              <div className="flex items-center gap-1.5">
                {telemetry.activeWingRatio > 0.1 && (
                  <span className="rounded bg-sky-500/20 px-1.5 py-0.2 text-sky-300">
                    КРИЛО
                  </span>
                )}
                {telemetry.airbrakeActive && (
                  <span className="rounded bg-rose-500/25 px-1.5 py-0.2 text-rose-300">
                    AIRBRAKE
                  </span>
                )}
                {telemetry.isDrifting && (
                  <span className="rounded bg-amber-400/25 px-1.5 py-0.2 text-amber-300">
                    DRIFT
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Top-Center Calm Instructor Notification (positioned cleanly below enlarged mirror) */}
        <div className={`flex flex-1 justify-center ${mirrorsEnabled ? 'mt-[114px]' : 'pt-1'}`}>
          {latestNotice && (
            <div
              className={`rounded-xl border px-4 py-2 text-sm font-medium shadow-lg transition-opacity duration-200 ${
                latestNotice.severity === 'violation'
                  ? 'border-rose-500/40 bg-zinc-950/92 text-rose-300'
                  : latestNotice.severity === 'warning'
                    ? 'border-amber-500/40 bg-zinc-950/92 text-amber-300'
                    : latestNotice.severity === 'good'
                      ? 'border-emerald-500/40 bg-zinc-950/92 text-emerald-300'
                      : 'border-white/15 bg-zinc-950/92 text-zinc-200'
              }`}
            >
              {latestNotice.message}
            </div>
          )}
        </div>

        {/* Top-Right Column: Enlarged GPS Mini-Map + Табло штрафів ПДР */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="hidden sm:flex flex-col items-end rounded-2xl border border-white/10 bg-zinc-950/90 p-2.5 shadow-xl">
            <canvas ref={mapCanvasRef} width={256} height={184} className="rounded-lg bg-zinc-900/80" />
            <div className="mt-1.5 flex w-full items-center justify-between px-1 text-[11px] text-zinc-400">
              <span className="truncate max-w-[140px]">
                {telemetry.wheelConnected ? 'Руль активний' : 'Клавіатура'}
              </span>
              <span className="font-mono-num text-zinc-300">
                {telemetry.laneOffsetMeters < -0.5 ? 'Зустрічна' : 'Смуга ОК'}
              </span>
            </div>
          </div>

          <div className="w-72 rounded-2xl border border-white/10 bg-zinc-950/92 shadow-xl overflow-hidden">
            <button
              type="button"
              onClick={() => setFinesExpanded((v) => !v)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-left hover:bg-white/5 transition-colors"
            >
              <div className="flex items-center gap-2">
                <ReceiptText
                  className={`h-4 w-4 ${
                    telemetry.totalFinesUah > 0 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                />
                <div>
                  <div className="text-xs font-semibold text-zinc-100">Табло штрафів</div>
                  <div className="text-[11px] text-zinc-400">
                    Порушень:{' '}
                    <span className="font-mono-num text-zinc-200">{telemetry.violationsCount}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <span
                  className={`font-display text-base font-bold tabular-nums ${
                    telemetry.totalFinesUah > 0 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {telemetry.totalFinesUah} ₴
                </span>
                {finesExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
                )}
              </div>
            </button>

            {finesExpanded && (
              <div className="border-t border-white/10 px-3 py-2">
                {telemetry.fines.length === 0 ? (
                  <div className="py-2 text-center text-xs text-zinc-400">
                    Порушень не зафіксовано
                  </div>
                ) : (
                  <>
                    <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5">
                      {telemetry.fines.map((fine) => (
                        <div
                          key={fine.id}
                          className="flex items-start justify-between gap-2 border-b border-white/5 pb-1.5 last:border-b-0 last:pb-0"
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-zinc-100">
                              {fine.title}
                            </div>
                            <div className="text-[10px] text-zinc-400 font-mono-num">
                              {fine.timeLabel} · {fine.zone === 'city' ? 'Місто' : 'Траса'} ·{' '}
                              {fine.speedKmh} км/год · {fine.code}
                            </div>
                          </div>
                          <span className="shrink-0 font-mono-num text-xs font-semibold text-rose-400">
                            +{fine.amountUah} ₴
                          </span>
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={onClearFines}
                      className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-white/5 py-1.5 text-[11px] font-medium text-zinc-300 hover:bg-white/10 hover:text-white transition-colors"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Очистити табло</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Center Collapsible Control Dock */}
      <div className="flex flex-col items-center">
        {cameraMode === 'orbit' && (
          <div className="pointer-events-auto mb-2 flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-zinc-950/92 px-3 py-1.5 text-xs shadow-xl">
            <span className="mr-1 text-[11px] text-zinc-400">
              Тягніть по екрану для обертання 360°:
            </span>
            {(
              [
                ['front34', '3/4'],
                ['front', 'Спереду'],
                ['side', 'Збоку'],
                ['rear', 'Ззаду'],
                ['top', 'Зверху'],
              ] as ['front34' | 'front' | 'side' | 'rear' | 'top', string][]
            ).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                onClick={() => onOrbitPreset?.(preset)}
                className="rounded-lg bg-zinc-800 px-2 py-1 text-[11px] font-medium text-zinc-200 hover:bg-amber-400 hover:text-zinc-950 transition-colors"
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onZoomOrbit?.(-0.7)}
              title="Наблизити"
              className="rounded-lg bg-zinc-800 p-1 text-zinc-200 hover:bg-zinc-700"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onZoomOrbit?.(0.7)}
              title="Віддалити"
              className="rounded-lg bg-zinc-800 p-1 text-zinc-200 hover:bg-zinc-700"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/10 bg-zinc-950/90 px-3 py-1 text-xs font-medium text-zinc-300 hover:text-white transition-colors"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              <span>Показати панель</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              <span>Приховати панель</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto max-w-[96vw] rounded-2xl border border-white/10 bg-zinc-950/92 px-3 py-2.5 shadow-2xl">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <div className="flex items-center gap-1 rounded-xl bg-zinc-900 p-1">
                <Camera className="ml-1.5 mr-1 h-3.5 w-3.5 text-zinc-400" />
                {(
                  [
                    ['cockpit', 'Кабіна'],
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
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      cameraMode === mode
                        ? 'bg-zinc-100 text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={onToggleMirrors}
                title="Дзеркала заднього виду (M)"
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  mirrorsEnabled
                    ? 'bg-sky-500/20 border border-sky-400/40 text-sky-300'
                    : 'bg-zinc-900 text-zinc-400 hover:text-white'
                }`}
              >
                {mirrorsEnabled ? (
                  <Eye className="h-3.5 w-3.5" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
                <span>Дзеркала</span>
              </button>

              <div className="flex items-center gap-1 rounded-xl bg-zinc-900 p-1">
                {(
                  [
                    ['day', 'День', Sun],
                    ['sunset', 'Вечір', Sunset],
                    ['night', 'Ніч', Moon],
                  ] as [TimeOfDay, string, typeof Sun][]
                ).map(([tod, label, Icon]) => (
                  <button
                    key={tod}
                    type="button"
                    onClick={() => onTimeChange(tod)}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      timeOfDay === tod
                        ? 'bg-amber-400 text-zinc-950'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              <div className="flex items-center rounded-xl bg-zinc-900 p-1">
                <span className="rounded-lg bg-zinc-100 px-2.5 py-1 text-xs font-semibold text-zinc-950 whitespace-nowrap">
                  Автомат (АКП)
                </span>
              </div>

              <button
                type="button"
                onClick={() => onOpenWheelSetup('car')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap transition-colors"
              >
                <CarFront className="h-3.5 w-3.5 text-amber-400" />
                <span>Гараж і авто</span>
              </button>

              {hasCustomModel && onFlipCustomModel && (
                <button
                  type="button"
                  onClick={onFlipCustomModel}
                  title="Розвернути завантажену 3D-модель на 180°"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-2.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-300 whitespace-nowrap transition-colors"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  <span>Розвернути 180°</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenWheelSetup('wheel')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400/15 border border-amber-400/30 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-400/25 whitespace-nowrap transition-colors"
              >
                <Sliders className="h-3.5 w-3.5" />
                <span>Налаштування руля</span>
              </button>

              {onSwitchTrack && (
                <div className="flex items-center gap-1 rounded-xl bg-zinc-900 p-1">
                  <Flag className="ml-1.5 mr-0.5 h-3.5 w-3.5 text-amber-400" />
                  <button
                    type="button"
                    onClick={() => onSwitchTrack('city_highway')}
                    className={`rounded-lg px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      telemetry.trackId === 'city_highway'
                        ? 'bg-amber-400 text-zinc-950 font-semibold'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Місто і Траса
                  </button>
                  <button
                    type="button"
                    onClick={() => onSwitchTrack('speed_circuit')}
                    className={`rounded-lg px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors ${
                      telemetry.trackId === 'speed_circuit'
                        ? 'bg-sky-400 text-zinc-950 font-semibold'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Трек ∞
                  </button>
                </div>
              )}

              {onOpenHistory && (
                <button
                  type="button"
                  onClick={onOpenHistory}
                  title="Історія заїздів та штрафів"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 border border-white/10 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 whitespace-nowrap transition-colors"
                >
                  <History className="h-3.5 w-3.5 text-amber-400" />
                  <span>Історія{historyCount > 0 ? ` (${historyCount})` : ''}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onResetCar}
                title="Повернути авто на старт, стерти поточні штрафи та записати заїзд в історію (R)"
                className="inline-flex items-center gap-1 rounded-xl bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white whitespace-nowrap transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>На старт</span>
              </button>

              <button
                type="button"
                onClick={onToggleFullscreen}
                title="Повний екран (F)"
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  isFullscreen
                    ? 'bg-amber-400/20 border border-amber-400/40 text-amber-300'
                    : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white'
                }`}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
                <span className="hidden md:inline">Екран</span>
              </button>

              <button
                type="button"
                onClick={onToggleMute}
                title={muted ? 'Увімкнути звук' : 'Вимкнути звук'}
                className="rounded-xl bg-zinc-900 p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>

            <div className="mt-2 grid grid-cols-3 gap-2 px-1">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <span>Гальма</span>
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full bg-rose-500"
                    style={{ width: `${telemetry.brake * 100}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <span>Кермо</span>
                <div className="relative h-1 flex-1 overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="absolute top-0 bottom-0 w-2 -ml-1 rounded-full bg-amber-400"
                    style={{ left: `${(telemetry.steerAngle * 0.5 + 0.5) * 100}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <span>Газ</span>
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full bg-emerald-500"
                    style={{ width: `${telemetry.throttle * 100}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
