import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Pause,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  VehicleAssetSheetRenderer,
  type VehicleMeshStats,
} from '../sim/vehicleAssetSheet';
import {
  CAR_COLOR_PRESETS,
  CAR_MODEL_OPTIONS,
  WHEEL_STYLE_OPTIONS,
} from '../sim/vehicleModels';
import { getVehiclePhysicsSpec } from '../sim/vehicleSpec';
import {
  MAX_GARAGE_CARS,
  type CarCustomization,
  type CarModelType,
  type GarageCarSlot,
} from '../types/sim';

interface VehicleAssetSheetModalProps {
  open: boolean;
  carCustomization: CarCustomization;
  garageSlots: GarageCarSlot[];
  onSelectBuiltInModel: (model: CarModelType) => void;
  onChangeCarCustomization: (next: CarCustomization) => void;
  onSelectGarageSlot: (slotId: string) => void;
  onUploadGarageFiles: (files: FileList) => void;
  onDeleteGarageSlot: (slotId: string) => void;
  onStartDrive?: () => void;
  onClose: () => void;
}

type LibraryMode = 'custom' | 'builtin';

export const VehicleAssetSheetModal: React.FC<VehicleAssetSheetModalProps> = ({
  open,
  carCustomization,
  garageSlots,
  onSelectBuiltInModel,
  onChangeCarCustomization,
  onSelectGarageSlot,
  onUploadGarageFiles,
  onDeleteGarageSlot,
  onStartDrive,
  onClose,
}) => {
  const [libraryTab, setLibraryTab] = useState<LibraryMode>(
    carCustomization.customModelId || garageSlots.length > 0 ? 'custom' : 'builtin',
  );
  const [autoRotate, setAutoRotate] = useState(true);
  const [stats, setStats] = useState<VehicleMeshStats | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const heroMountRef = useRef<HTMLDivElement | null>(null);
  const studioRef = useRef<VehicleAssetSheetRenderer | null>(null);
  const frontCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sideCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rearCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rear34CanvasRef = useRef<HTMLCanvasElement | null>(null);
  const topCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const wireframeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cockpitCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const wheelCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const multiUploadInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    if (carCustomization.customModelId) {
      setLibraryTab('custom');
    }
  }, [open, carCustomization.customModelId]);

  useEffect(() => {
    if (!open || !heroMountRef.current) return;
    setLoadError(null);

    const studio = new VehicleAssetSheetRenderer({
      heroMount: heroMountRef.current,
      onStats: (s) => setStats(s),
      onLoadError: (msg) => setLoadError(msg),
    });
    studioRef.current = studio;

    studio.setSheetCanvases({
      front: frontCanvasRef.current,
      side: sideCanvasRef.current,
      rear: rearCanvasRef.current,
      rear34: rear34CanvasRef.current,
      top: topCanvasRef.current,
      wireframe: wireframeCanvasRef.current,
      cockpit: cockpitCanvasRef.current,
      wheel: wheelCanvasRef.current,
    });
    studio.setAutoRotate(autoRotate);

    return () => {
      studio.dispose();
      studioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open || !studioRef.current) return;
    setLoadError(null);
    void studioRef.current.setVehicle(carCustomization);
  }, [open, carCustomization]);

  if (!open) return null;

  const isCustomActive = Boolean(carCustomization.customModelUrl);
  const spec = getVehiclePhysicsSpec(carCustomization.model);
  const activeSlotIndex = isCustomActive
    ? garageSlots.findIndex((s) => s.id === carCustomization.customModelId)
    : -1;
  const activeDisplayName = isCustomActive
    ? carCustomization.customModelName || 'Користувацька модель'
    : spec.displayName;
  const assetId = isCustomActive
    ? `GLB-SLOT-${String(activeSlotIndex >= 0 ? activeSlotIndex + 1 : 1).padStart(2, '0')}`
    : spec.assetId;
  const remainingSlots = Math.max(0, MAX_GARAGE_CARS - garageSlots.length);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-2 sm:p-4">
      <div className="flex h-full max-h-[96vh] w-full max-w-[1440px] flex-col overflow-hidden rounded-xl border border-slate-700/70 bg-[#12151a] text-zinc-100 shadow-2xl">
        {/* Top Studio Asset Sheet Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-700/70 bg-[#161a21] px-5 py-3">
          <div className="min-w-0">
            <h2 className="truncate font-display text-xl font-bold tracking-wide text-white sm:text-2xl">
              СТУДІЯ АВТО: {activeDisplayName}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono-num">
              <span>КОД АКТИВУ: {assetId}</span>
              <span aria-hidden="true">|</span>
              <span>КАТЕГОРІЯ: {isCustomActive ? 'ВЛАСНА 3D-МОДЕЛЬ' : 'СТАНДАРТНЕ АВТО'}</span>
              <span aria-hidden="true">|</span>
              <span>ГАРАЖ: {garageSlots.length} / {MAX_GARAGE_CARS} СЛОТІВ</span>
              <span aria-hidden="true">|</span>
              <span className="text-emerald-400">СТАН: ГОТОВЕ ДО ЗАЇЗДУ</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <input
              ref={multiUploadInputRef}
              type="file"
              accept=".glb,.gltf,.zip,.bin,.png,.jpg,.jpeg,.webp"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onUploadGarageFiles(e.target.files);
                  setLibraryTab('custom');
                }
                e.target.value = '';
              }}
            />

            <button
              type="button"
              disabled={remainingSlots === 0}
              onClick={() => multiUploadInputRef.current?.click()}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                remainingSlots === 0
                  ? 'border border-slate-700 bg-slate-800/60 text-slate-500 cursor-not-allowed'
                  : 'border border-amber-400/45 bg-amber-400/12 text-amber-200 hover:bg-amber-400/20'
              }`}
            >
              <Upload className="h-3.5 w-3.5 text-amber-400" />
              <span>
                {remainingSlots === 0
                  ? `Ліміт (${MAX_GARAGE_CARS}/${MAX_GARAGE_CARS})`
                  : `Додати авто (.glb / .zip) · вільно ${remainingSlots}`}
              </span>
            </button>

            {onStartDrive && (
              <button
                type="button"
                onClick={onStartDrive}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Поїхати на цьому авто</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#1d222b] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
              <span>Закрити</span>
            </button>
          </div>
        </header>

        {/* Scrollable Sheet Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3">
          {/* 10-Car Garage Strip + Built-In Selector */}
          <div className="rounded-lg border border-slate-700/70 bg-[#161a21] p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
              <div className="inline-flex items-center gap-1 rounded-lg bg-[#0f1216] p-1">
                <button
                  type="button"
                  onClick={() => setLibraryTab('custom')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    libraryTab === 'custom'
                      ? 'bg-amber-400 text-zinc-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Мої авто ({garageSlots.length}/{MAX_GARAGE_CARS})
                </button>
                <button
                  type="button"
                  onClick={() => setLibraryTab('builtin')}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    libraryTab === 'builtin'
                      ? 'bg-amber-400 text-zinc-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Стандартні авто ({CAR_MODEL_OPTIONS.length})
                </button>
              </div>

              <div className="text-xs text-slate-400">
                {libraryTab === 'custom'
                  ? 'Оберіть слот або додайте .glb, .zip архів (зі Sketchfab) чи .gltf + .bin разом.'
                  : 'Вбудовані 3D-моделі з підтримкою зміни кольору та дисків.'}
              </div>
            </div>

            {libraryTab === 'custom' ? (
              <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-5 lg:grid-cols-10">
                {Array.from({ length: MAX_GARAGE_CARS }).map((_, idx) => {
                  const slot = garageSlots[idx];
                  if (!slot) {
                    const isNextAddSlot = idx === garageSlots.length;
                    return (
                      <button
                        key={`empty-${idx}`}
                        type="button"
                        onClick={() => multiUploadInputRef.current?.click()}
                        className={`flex h-14 flex-col items-center justify-center gap-1 rounded-md border border-dashed px-2 text-center transition-colors cursor-pointer ${
                          isNextAddSlot
                            ? 'border-amber-400/45 bg-amber-400/5 text-amber-300 hover:bg-amber-400/12'
                            : 'border-slate-700/70 bg-[#12151a] text-slate-500 hover:border-slate-500 hover:text-slate-300'
                        }`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span className="font-mono-num text-[10px]">
                          Слот {String(idx + 1).padStart(2, '0')}
                        </span>
                      </button>
                    );
                  }

                  const selected =
                    carCustomization.customModelId === slot.id && Boolean(carCustomization.customModelUrl);
                  return (
                    <div
                      key={slot.id}
                      className={`group relative flex h-14 flex-col justify-between rounded-md border px-2 py-1.5 transition-colors ${
                        selected
                          ? 'border-amber-400 bg-amber-400/12 text-white'
                          : 'border-slate-700/80 bg-[#1b2028] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectGarageSlot(slot.id)}
                        className="flex h-full w-full flex-col justify-between text-left cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono-num text-[10px] text-slate-400">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          {selected && <Check className="h-3 w-3 text-amber-400 shrink-0" />}
                        </div>
                        <span className="truncate text-[11px] font-semibold">
                          {slot.name.replace(/\.(glb|gltf|zip)$/i, '')}
                        </span>
                      </button>
                      <button
                        type="button"
                        title="Видалити зі слота"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteGarageSlot(slot.id);
                        }}
                        className="absolute top-1 right-1 rounded p-0.5 text-slate-400 hover:bg-rose-500/25 hover:text-rose-300 opacity-80 group-hover:opacity-100 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {CAR_MODEL_OPTIONS.map((m) => {
                  const selected = !isCustomActive && carCustomization.model === m.value;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => onSelectBuiltInModel(m.value)}
                      className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-amber-400 bg-amber-400/12 text-white'
                          : 'border-slate-700/80 bg-[#1b2028] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold">{m.label}</div>
                        <div className="truncate text-[10px] text-slate-400">{m.desc}</div>
                      </div>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0 text-amber-400" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Vehicle Asset Sheet Main Grid (mirrors reference photo proportions) */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            {/* LEFT 8 COLS: HERO TURNTABLE + 4 BOTTOM PANELS */}
            <div className="flex flex-col gap-3 lg:col-span-8">
              {/* Hero Turntable Viewport */}
              <div className="relative overflow-hidden rounded-lg border border-slate-700/75 bg-[#161a1f]">
                {/* CAD Coordinate Corner Guides */}
                <div className="pointer-events-none absolute top-3 left-3 z-10 h-6 w-6 border-t border-l border-slate-500/70">
                  <span className="absolute -bottom-3.5 left-0 font-mono-num text-[9px] text-slate-400">
                    Z
                  </span>
                  <span className="absolute -top-1 left-7 font-mono-num text-[9px] text-slate-400">
                    X
                  </span>
                </div>
                <div className="pointer-events-none absolute top-3 right-3 z-10 h-6 w-6 border-t border-r border-slate-500/70">
                  <span className="absolute -bottom-3.5 right-0 font-mono-num text-[9px] text-slate-400">
                    Z
                  </span>
                  <span className="absolute -top-1 right-7 font-mono-num text-[9px] text-slate-400">
                    Y
                  </span>
                </div>

                {/* Live 3D Studio Turntable Canvas */}
                <div ref={heroMountRef} className="h-[310px] w-full sm:h-[390px] lg:h-[430px]" />

                {loadError && (
                  <div className="absolute inset-x-4 bottom-12 z-20 rounded-lg border border-rose-500/40 bg-rose-950/90 px-3 py-2 text-xs text-rose-200">
                    {loadError}
                  </div>
                )}

                {/* Subtle Hero Viewport Controls */}
                <div className="absolute bottom-2.5 right-2.5 z-10 flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-[#111419]/90 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !autoRotate;
                      setAutoRotate(next);
                      studioRef.current?.setAutoRotate(next);
                    }}
                    className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                      autoRotate
                        ? 'bg-sky-500 text-zinc-950 font-semibold'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {autoRotate ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                    <span>Автооберт</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => studioRef.current?.zoom(-0.65)}
                    title="Наблизити"
                    className="rounded p-1 text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => studioRef.current?.zoom(0.65)}
                    title="Віддалити"
                    className="rounded p-1 text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAutoRotate(false);
                      studioRef.current?.setAutoRotate(false);
                      studioRef.current?.resetHeroAngle();
                    }}
                    title="Скинути камеру"
                    className="rounded p-1 text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="pointer-events-none absolute bottom-3 left-3 z-10 text-[11px] text-slate-400">
                  Тягніть мишею або пальцем для 360°-огляду · Коліщатко — масштаб
                </div>
              </div>

              {/* Quick Live Calibration Strip when a Custom .GLB is Active */}
              {isCustomActive && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-400/35 bg-[#181d25] px-3.5 py-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-amber-300">Висота над асфальтом (Y):</span>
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
                      className="rounded bg-slate-800 px-2 py-0.5 font-bold text-white hover:bg-slate-700 cursor-pointer"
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
                      className="w-28 sm:w-36 accent-amber-400"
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
                      className="rounded bg-slate-800 px-2 py-0.5 font-bold text-white hover:bg-slate-700 cursor-pointer"
                    >
                      +
                    </button>
                    <span className="w-14 font-mono-num text-white">
                      {(carCustomization.customModelOffsetY ?? 0) >= 0 ? '+' : ''}
                      {(carCustomization.customModelOffsetY ?? 0).toFixed(2)} м
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-300">Масштаб:</span>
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
                      className="w-24 accent-amber-400"
                    />
                    <span className="w-11 font-mono-num text-white">
                      {(carCustomization.customModelScale ?? 1).toFixed(2)}×
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeCarCustomization({
                          ...carCustomization,
                          customModelRotateY:
                            ((carCustomization.customModelRotateY ?? 0) + Math.PI * 0.5) %
                            (Math.PI * 2),
                        })
                      }
                      className="inline-flex items-center gap-1 rounded border border-slate-600 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 cursor-pointer"
                    >
                      <RotateCw className="h-3 w-3 text-amber-400" />
                      <span>+90°</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeCarCustomization({
                          ...carCustomization,
                          customModelRotateY:
                            ((carCustomization.customModelRotateY ?? 0) + Math.PI) % (Math.PI * 2),
                        })
                      }
                      className="inline-flex items-center gap-1 rounded bg-amber-400 px-2.5 py-1 text-xs font-bold text-zinc-950 hover:bg-amber-300 cursor-pointer"
                    >
                      <RotateCw className="h-3 w-3" />
                      <span>Розвернути 180°</span>
                    </button>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-sky-300">Кабіна Z:</span>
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
                        className="w-20 accent-sky-400"
                      />
                      <span className="w-11 font-mono-num text-white">
                        {(carCustomization.customCockpitFwdOffset ?? 0) >= 0 ? '+' : ''}
                        {(carCustomization.customCockpitFwdOffset ?? 0).toFixed(2)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-sky-300">Кабіна Y:</span>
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
                        className="w-20 accent-sky-400"
                      />
                      <span className="w-11 font-mono-num text-white">
                        {(carCustomization.customCockpitYOffset ?? 0) >= 0 ? '+' : ''}
                        {(carCustomization.customCockpitYOffset ?? 0).toFixed(2)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        onChangeCarCustomization({
                          ...carCustomization,
                          customModelOffsetY: 0,
                          customModelScale: 1,
                          customModelRotateY: 0,
                          customCockpitFwdOffset: 0,
                          customCockpitYOffset: 0,
                        })
                      }
                      className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800 cursor-pointer"
                    >
                      Скинути
                    </button>
                  </div>
                </div>
              )}

              {/* Bottom 4 Panels (mirrors reference image bottom row) */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {/* 1. Interior Cockpit View */}
                <div className="overflow-hidden rounded-lg border border-slate-700/75 bg-[#161a21]">
                  <div className="border-b border-slate-700/70 bg-[#1d222a] px-3 py-1.5 text-xs font-semibold text-slate-200">
                    Вид із салону (Cockpit)
                  </div>
                  <div className="h-32 w-full bg-[#12151a]">
                    <canvas ref={cockpitCanvasRef} className="block h-full w-full" />
                  </div>
                </div>

                {/* 2. Wheel & Suspension Detail */}
                <div className="overflow-hidden rounded-lg border border-slate-700/75 bg-[#161a21]">
                  <div className="border-b border-slate-700/70 bg-[#1d222a] px-3 py-1.5 text-xs font-semibold text-slate-200">
                    Колесо та підвіска
                  </div>
                  <div className="h-32 w-full bg-[#12151a]">
                    <canvas ref={wheelCanvasRef} className="block h-full w-full" />
                  </div>
                </div>

                {/* 3. PBR Texture Sets & Color / Wheel Finish */}
                <div className="flex flex-col overflow-hidden rounded-lg border border-slate-700/75 bg-[#161a21]">
                  <div className="border-b border-slate-700/70 bg-[#1d222a] px-3 py-1.5 text-xs font-semibold text-slate-200">
                    PBR-текстури та фарба
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-2.5 gap-2">
                    <div className="grid grid-cols-3 gap-1.5 text-center text-[10px] text-slate-300">
                      <div>
                        <div
                          className="mx-auto h-7 w-full rounded border border-slate-600/80"
                          style={{
                            background: `linear-gradient(135deg, ${carCustomization.color}, #1e293b)`,
                          }}
                        />
                        <span className="mt-0.5 block">Albedo</span>
                      </div>
                      <div>
                        <div
                          className="mx-auto h-7 w-full rounded border border-slate-600/80"
                          style={{
                            background: 'linear-gradient(135deg, #818cf8, #6366f1 55%, #a5b4fc)',
                          }}
                        />
                        <span className="mt-0.5 block">Normal</span>
                      </div>
                      <div>
                        <div
                          className="mx-auto h-7 w-full rounded border border-slate-600/80"
                          style={{
                            background: 'linear-gradient(135deg, #334155, #e2e8f0 50%, #475569)',
                          }}
                        />
                        <span className="mt-0.5 block">Metallic</span>
                      </div>
                      <div>
                        <div
                          className="mx-auto h-7 w-full rounded border border-slate-600/80"
                          style={{
                            background: 'linear-gradient(135deg, #52525b, #a1a1aa, #3f3f46)',
                          }}
                        />
                        <span className="mt-0.5 block">Roughness</span>
                      </div>
                      <div>
                        <div
                          className="mx-auto h-7 w-full rounded border border-slate-600/80"
                          style={{
                            background: 'radial-gradient(circle, #f8fafc 30%, #64748b 95%)',
                          }}
                        />
                        <span className="mt-0.5 block">AO</span>
                      </div>
                      <div>
                        <div
                          className="mx-auto h-7 w-full rounded border border-slate-600/80"
                          style={{
                            background:
                              'radial-gradient(circle at 30% 50%, #ef4444 10%, #09090b 65%), radial-gradient(circle at 70% 50%, #f59e0b 10%, #09090b 65%)',
                          }}
                        />
                        <span className="mt-0.5 block">Emissive</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-slate-800 pt-1.5">
                      <div className="flex flex-wrap items-center gap-1">
                        {isCustomActive && (
                          <button
                            type="button"
                            onClick={() =>
                              onChangeCarCustomization({
                                ...carCustomization,
                                customUseOriginalColor: true,
                              })
                            }
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold cursor-pointer ${
                              carCustomization.customUseOriginalColor !== false
                                ? 'border-amber-400 bg-amber-400/20 text-amber-300'
                                : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            Заводський
                          </button>
                        )}
                        {CAR_COLOR_PRESETS.slice(0, 6).map((c) => {
                          const isColorActive =
                            (!isCustomActive || carCustomization.customUseOriginalColor === false) &&
                            carCustomization.color.toLowerCase() === c.hex.toLowerCase();
                          return (
                            <button
                              key={c.hex}
                              type="button"
                              title={c.name}
                              onClick={() =>
                                onChangeCarCustomization({
                                  ...carCustomization,
                                  color: c.hex,
                                  customUseOriginalColor: false,
                                })
                              }
                              className={`h-4 w-4 rounded-full border cursor-pointer ${
                                isColorActive ? 'border-amber-400 scale-110' : 'border-white/30'
                              }`}
                              style={{ backgroundColor: c.hex }}
                            />
                          );
                        })}
                        <input
                          type="color"
                          title="Свій колір"
                          value={carCustomization.color}
                          onChange={(e) =>
                            onChangeCarCustomization({
                              ...carCustomization,
                              color: e.target.value,
                              customUseOriginalColor: false,
                            })
                          }
                          className="h-4 w-6 cursor-pointer rounded border border-slate-600 bg-transparent"
                        />
                      </div>
                      {!isCustomActive && (
                        <select
                          aria-label="Стиль дисків"
                          value={carCustomization.wheelStyle}
                          onChange={(e) =>
                            onChangeCarCustomization({
                              ...carCustomization,
                              wheelStyle: e.target.value as CarCustomization['wheelStyle'],
                            })
                          }
                          className="rounded border border-slate-700 bg-[#0f1216] px-1.5 py-0.5 text-[10px] text-slate-200"
                        >
                          {WHEEL_STYLE_OPTIONS.map((w) => (
                            <option key={w.value} value={w.value}>
                              {w.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>
                </div>

                {/* 4. Game Optimization Data */}
                <div className="overflow-hidden rounded-lg border border-slate-700/75 bg-[#161a21]">
                  <div className="border-b border-slate-700/70 bg-[#1d222a] px-3 py-1.5 text-xs font-semibold text-slate-200">
                    Параметри оптимізації
                  </div>
                  <div className="space-y-1.5 p-2.5 text-[11px] leading-snug text-slate-300 font-mono-num">
                    <div>
                      Трикутники:{' '}
                      <strong className="text-white">
                        {stats ? stats.triangles.toLocaleString('uk-UA') : '—'} Tris
                      </strong>
                    </div>
                    <div>
                      Меші / Матеріали:{' '}
                      <strong className="text-white">
                        {stats ? `${stats.meshes} / ${stats.materials}` : '—'}
                      </strong>
                    </div>
                    <div>
                      Габарити:{' '}
                      <strong className="text-white">
                        {stats ? `${stats.lengthM}×${stats.widthM}×${stats.heightM} м` : '—'}
                      </strong>
                    </div>
                    {!isCustomActive && carCustomization.model === 'supercar' ? (
                      <div className="border-t border-slate-800 pt-1 text-[10px] text-slate-400">
                        LOD 0..3: 135k / 64k / 28k / 8.5k · Скелет: 18 кісток · AWD 30/70
                      </div>
                    ) : (
                      <div className="border-t border-slate-800 pt-1 text-[10px] text-slate-400">
                        Момент: {spec.maxTorqueNm} Н·м · КПП: 8-ст. АКП · Привід: {spec.drivetrain}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT 4 COLS: ORTHOGRAPHIC MULTI-VIEW & WIREFRAME GRID */}
            <div className="flex flex-col gap-3 lg:col-span-4">
              {/* Row 1: Front View + Side Profile View */}
              <div className="grid grid-cols-2 gap-3">
                <div className="overflow-hidden rounded-lg border border-slate-700/75 bg-[#161a21]">
                  <div className="border-b border-slate-700/70 bg-[#1d222a] px-2.5 py-1.5 text-[11px] font-semibold tracking-wide text-slate-200">
                    СПЕРЕДУ (FRONT)
                  </div>
                  <div className="h-32 w-full bg-[#12151a]">
                    <canvas ref={frontCanvasRef} className="block h-full w-full" />
                  </div>
                </div>

                <div className="overflow-hidden rounded-lg border border-slate-700/75 bg-[#161a21]">
                  <div className="border-b border-slate-700/70 bg-[#1d222a] px-2.5 py-1.5 text-[11px] font-semibold tracking-wide text-slate-200">
                    ЗБОКУ (ПРОФІЛЬ)
                  </div>
                  <div className="h-32 w-full bg-[#12151a]">
                    <canvas ref={sideCanvasRef} className="block h-full w-full" />
                  </div>
                </div>
              </div>

              {/* Row 2: Rear View + Rear 3/4 Angle */}
              <div className="grid grid-cols-2 gap-3">
                <div className="overflow-hidden rounded-lg border border-slate-700/75 bg-[#161a21]">
                  <div className="border-b border-slate-700/70 bg-[#1d222a] px-2.5 py-1.5 text-[11px] font-semibold tracking-wide text-slate-200">
                    ЗЗАДУ (REAR)
                  </div>
                  <div className="h-32 w-full bg-[#12151a]">
                    <canvas ref={rearCanvasRef} className="block h-full w-full" />
                  </div>
                </div>

                <div className="overflow-hidden rounded-lg border border-slate-700/75 bg-[#161a21]">
                  <div className="border-b border-slate-700/70 bg-[#1d222a] px-2.5 py-1.5 text-[11px] font-semibold tracking-wide text-slate-200">
                    ЗЗАДУ 3/4
                  </div>
                  <div className="h-32 w-full bg-[#12151a]">
                    <canvas ref={rear34CanvasRef} className="block h-full w-full" />
                  </div>
                </div>
              </div>

              {/* Row 3: Top-Down / Roof View */}
              <div className="overflow-hidden rounded-lg border border-slate-700/75 bg-[#161a21]">
                <div className="border-b border-slate-700/70 bg-[#1d222a] px-3 py-1.5 text-[11px] font-semibold tracking-wide text-slate-200">
                  ВИГЛЯД ЗВЕРХУ / ДАХ (TOP-DOWN)
                </div>
                <div className="h-36 w-full bg-[#12151a]">
                  <canvas ref={topCanvasRef} className="block h-full w-full" />
                </div>
              </div>

              {/* Row 4: Wireframe Mesh */}
              <div className="overflow-hidden rounded-lg border border-slate-700/75 bg-[#161a21]">
                <div className="border-b border-slate-700/70 bg-[#1d222a] px-3 py-1.5 text-[11px] font-semibold tracking-wide text-slate-200">
                  КАРКАСНА СІТКА (WIREFRAME MESH)
                </div>
                <div className="h-36 w-full bg-[#12151a]">
                  <canvas ref={wireframeCanvasRef} className="block h-full w-full" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
