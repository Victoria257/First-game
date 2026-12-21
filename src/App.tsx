import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CarFront,
  Eye,
  Pause,
  Play,
  RotateCw,
  Sliders,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CockpitHud, type MapLandmark } from './components/CockpitHud';
import { SteeringWheelModal, type ModalTab } from './components/SteeringWheelModal';
import { AudioEngine } from './sim/audioEngine';
import { DrivingEngine } from './sim/drivingEngine';
import { InputManager } from './sim/inputManager';
import { DEFAULT_CAR_CUSTOMIZATION } from './sim/vehicleModels';
import type {
  CameraMode,
  CarCustomization,
  DrivingTelemetry,
  InstructorNotice,
  TimeOfDay,
  TransmissionMode,
} from './types/sim';

const CAR_STORAGE_KEY = 'avtotrenazher_car_custom_v2';

function loadCarCustomization(): CarCustomization {
  try {
    const raw = localStorage.getItem(CAR_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CAR_CUSTOMIZATION };
    const parsed = JSON.parse(raw) as Partial<CarCustomization>;
    return {
      ...DEFAULT_CAR_CUSTOMIZATION,
      ...parsed,
      customModelUrl: undefined,
      customModelName: undefined,
      customModelRotateY: 0,
    };
  } catch {
    return { ...DEFAULT_CAR_CUSTOMIZATION };
  }
}

const INITIAL_TELEMETRY: DrivingTelemetry = {
  speedKmh: 0,
  rpm: 850,
  maxRpm: 6400,
  gear: 'D1',
  steerAngle: 0,
  throttle: 0,
  brake: 0,
  zone: 'city',
  speedLimitKmh: 50,
  maxSpeedKmh: 140,
  leftBlinker: false,
  rightBlinker: false,
  headlights: false,
  mirrorsEnabled: true,
  tcEnabled: true,
  absEnabled: true,
  doorsOpen: false,
  activeWingRatio: 0,
  airbrakeActive: false,
  aeroFlapsRatio: 0,
  downforceKg: 0,
  isDrifting: false,
  assetId: 'VE-911-992.2',
  distanceKm: 0,
  trackLengthKm: 2.68,
  lapDrivenKm: 0,
  remainingKm: 2.68,
  score: 100,
  violationsCount: 0,
  cleanStreakSec: 0,
  totalFinesUah: 0,
  fines: [],
  lastImpactAt: 0,
  playerX: 0,
  playerZ: 0,
  playerHeading: 0,
  laneOffsetMeters: 5.9,
  nearestTrafficDist: 999,
  wheelConnected: false,
  wheelName: null,
  trafficDots: [],
  trafficLights: [],
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DrivingEngine | null>(null);
  const inputRef = useRef<InputManager | null>(null);
  const audioRef = useRef<AudioEngine | null>(null);

  const [started, setStarted] = useState(false);
  const [showcaseOpen, setShowcaseOpen] = useState(false);
  const [showcaseAutoRotate, setShowcaseAutoRotate] = useState(true);
  const [wheelModalOpen, setWheelModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<ModalTab>('wheel');
  const [contextLost, setContextLost] = useState(false);

  const [telemetry, setTelemetry] = useState<DrivingTelemetry>(INITIAL_TELEMETRY);
  const [notices, setNotices] = useState<InstructorNotice[]>([]);
  const [roadPath, setRoadPath] = useState<
    { x: number; z: number; zone: 'city' | 'countryside' }[]
  >([]);
  const [mapLandmarks, setMapLandmarks] = useState<MapLandmark[]>([]);

  const [cameraMode, setCameraMode] = useState<CameraMode>('cockpit');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('day');
  const [transmission, setTransmission] = useState<TransmissionMode>('auto');
  const [mirrorsEnabled, setMirrorsEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [carCustomization, setCarCustomization] = useState<CarCustomization>(loadCarCustomization);
  const customGlbInputRef = useRef<HTMLInputElement | null>(null);
  const activeBlobUrlRef = useRef<string | null>(null);
  const savedCameraRef = useRef<CameraMode>('cockpit');

  const handleToggleFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial inside sandboxed iframes
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const input = new InputManager();
    const audio = new AudioEngine();
    inputRef.current = input;
    audioRef.current = audio;

    const initialCar = loadCarCustomization();

    const engine = new DrivingEngine({
      container,
      input,
      audio,
      initialCarCustomization: initialCar,
      onTelemetry: (t) => setTelemetry(t),
      onNotice: (n) => {
        setNotices((prev) => [...prev.slice(-3), n]);
      },
      onContextLostChange: (lost) => setContextLost(lost),
      onCameraChange: (cam) => setCameraMode(cam),
      onTimeOfDayChange: (tod) => setTimeOfDay(tod),
      onTransmissionChange: (tr) => setTransmission(tr),
      onMirrorsChange: (en) => setMirrorsEnabled(en),
      onToggleFullscreen: () => {
        void handleToggleFullscreen();
      },
      onToggleMute: () => {
        setMuted((prev) => {
          const next = !prev;
          audio.setMuted(next);
          return next;
        });
      },
    });

    engineRef.current = engine;
    setRoadPath(engine.getRoadPathPoints());
    setMapLandmarks(engine.getMapLandmarks());

    return () => {
      if (activeBlobUrlRef.current) {
        URL.revokeObjectURL(activeBlobUrlRef.current);
        activeBlobUrlRef.current = null;
      }
      engine.dispose();
      input.dispose();
      audio.dispose();
      engineRef.current = null;
      inputRef.current = null;
      audioRef.current = null;
    };
  }, [handleToggleFullscreen]);

  useEffect(() => {
    if (notices.length === 0) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setNotices((prev) => prev.filter((n) => now - n.timestamp < 3800));
    }, 500);
    return () => window.clearInterval(timer);
  }, [notices.length]);

  useEffect(() => {
    engineRef.current?.setPaused(!started || wheelModalOpen || showcaseOpen);
    engineRef.current?.setHudActive(started && !wheelModalOpen && !showcaseOpen);
  }, [started, wheelModalOpen, showcaseOpen]);

  const enterShowcase360 = () => {
    savedCameraRef.current = cameraMode === 'orbit' ? 'cockpit' : cameraMode;
    setWheelModalOpen(false);
    setShowcaseOpen(true);
    setShowcaseAutoRotate(true);
    setCameraMode('orbit');
    engineRef.current?.setCameraMode('orbit');
    engineRef.current?.setOrbitViewPreset('front34');
    engineRef.current?.setOrbitAutoRotate(true);
  };

  const exitShowcase360 = (startDrive = false) => {
    setShowcaseOpen(false);
    engineRef.current?.setOrbitAutoRotate(false);
    if (startDrive) {
      const restore = savedCameraRef.current;
      setCameraMode(restore);
      engineRef.current?.setCameraMode(restore);
      audioRef.current?.init();
      setStarted(true);
    } else if (!started) {
      const restore = savedCameraRef.current;
      setCameraMode(restore);
      engineRef.current?.setCameraMode(restore);
    }
  };

  const handleStartDrive = () => {
    audioRef.current?.init();
    if (showcaseOpen) {
      exitShowcase360(true);
      return;
    }
    setStarted(true);
  };

  const handleCameraChange = (cam: CameraMode) => {
    setCameraMode(cam);
    engineRef.current?.setCameraMode(cam);
  };

  const handleTimeChange = (tod: TimeOfDay) => {
    setTimeOfDay(tod);
    engineRef.current?.setTimeOfDay(tod);
  };

  const handleTransmissionChange = (_tr: TransmissionMode) => {
    setTransmission('auto');
    engineRef.current?.setTransmission('auto');
  };

  const handleToggleMirrors = () => {
    const next = !mirrorsEnabled;
    setMirrorsEnabled(next);
    engineRef.current?.setMirrorsEnabled(next);
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    audioRef.current?.setMuted(next);
  };

  const handleCarCustomizationChange = (next: CarCustomization) => {
    const prevUrl = activeBlobUrlRef.current;
    if (prevUrl && prevUrl !== next.customModelUrl) {
      URL.revokeObjectURL(prevUrl);
    }
    activeBlobUrlRef.current =
      next.customModelUrl && next.customModelUrl.startsWith('blob:')
        ? next.customModelUrl
        : null;

    setCarCustomization(next);
    try {
      const toPersist: CarCustomization = {
        model: next.model,
        color: next.color,
        wheelStyle: next.wheelStyle,
      };
      localStorage.setItem(CAR_STORAGE_KEY, JSON.stringify(toPersist));
    } catch {
      // Ignore quota errors
    }
    engineRef.current?.setCarCustomization(next);
  };

  const handleFlipCustomModel = () => {
    if (!carCustomization.customModelUrl) return;
    handleCarCustomizationChange({
      ...carCustomization,
      customModelRotateY: carCustomization.customModelRotateY === Math.PI ? 0 : Math.PI,
    });
  };

  const openModal = (tab: ModalTab = 'wheel') => {
    audioRef.current?.init();
    setModalTab(tab);
    setWheelModalOpen(true);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-zinc-950">
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {started && !wheelModalOpen && !showcaseOpen && (
        <CockpitHud
          telemetry={telemetry}
          notices={notices}
          roadPath={roadPath}
          mapLandmarks={mapLandmarks}
          cameraMode={cameraMode}
          timeOfDay={timeOfDay}
          transmission={transmission}
          mirrorsEnabled={mirrorsEnabled}
          isFullscreen={isFullscreen}
          muted={muted}
          hasCustomModel={Boolean(carCustomization.customModelUrl)}
          onCameraChange={handleCameraChange}
          onTimeChange={handleTimeChange}
          onTransmissionChange={handleTransmissionChange}
          onToggleMirrors={handleToggleMirrors}
          onToggleFullscreen={() => {
            void handleToggleFullscreen();
          }}
          onToggleMute={handleToggleMute}
          onToggleHeadlights={() => engineRef.current?.setHeadlights(!telemetry.headlights)}
          onToggleLeftBlinker={() => engineRef.current?.toggleLeftBlinker()}
          onToggleRightBlinker={() => engineRef.current?.toggleRightBlinker()}
          onToggleTractionControl={() =>
            engineRef.current?.setTractionControl(!telemetry.tcEnabled)
          }
          onToggleAbs={() => engineRef.current?.setAbsEnabled(!telemetry.absEnabled)}
          onOpenWheelSetup={(tab) => openModal(tab ?? 'wheel')}
          onFlipCustomModel={handleFlipCustomModel}
          onOrbitPreset={(preset) => engineRef.current?.setOrbitViewPreset(preset)}
          onZoomOrbit={(delta) => engineRef.current?.zoomOrbit(delta)}
          onResetCar={() => engineRef.current?.resetPlayerCar()}
          onClearFines={() => engineRef.current?.clearFines()}
        />
      )}

      {/* Unobstructed 360-degree 3D Model Showcase Bar */}
      {showcaseOpen && !wheelModalOpen && (
        <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => exitShowcase360(false)}
              className="pointer-events-auto inline-flex items-center gap-2 rounded-xl border border-white/15 bg-zinc-950/90 px-4 py-2 text-xs font-semibold text-zinc-100 hover:bg-zinc-900 shadow-lg cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4 text-amber-400" />
              <span>{started ? 'Повернутися до їзди' : 'Назад у меню'}</span>
            </button>

            <div className="pointer-events-auto rounded-xl border border-white/10 bg-zinc-950/90 px-3.5 py-2 text-xs text-zinc-200 shadow-lg">
              Огляд 360° — тягніть мишкою або пальцем, коліщатко — наближення
            </div>

            {!started && (
              <button
                type="button"
                onClick={() => exitShowcase360(true)}
                className="pointer-events-auto inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-300 shadow-lg cursor-pointer"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Почати поїздку</span>
              </button>
            )}
          </div>

          <div className="flex justify-center">
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/15 bg-zinc-950/92 px-4 py-2.5 shadow-2xl">
              <div className="flex items-center gap-1 rounded-xl bg-zinc-900 p-1">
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
                    onClick={() => {
                      setShowcaseAutoRotate(false);
                      engineRef.current?.setOrbitViewPreset(preset);
                    }}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-amber-400 hover:text-zinc-950 transition-colors cursor-pointer"
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  const next = !showcaseAutoRotate;
                  setShowcaseAutoRotate(next);
                  engineRef.current?.setOrbitAutoRotate(next);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  showcaseAutoRotate
                    ? 'bg-sky-500 text-zinc-950'
                    : 'bg-zinc-900 border border-white/10 text-zinc-200 hover:bg-zinc-800'
                }`}
              >
                {showcaseAutoRotate ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>Автооберт</span>
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.zoomOrbit(-0.7)}
                title="Наблизити"
                className="rounded-xl bg-zinc-900 border border-white/10 p-2 text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.zoomOrbit(0.7)}
                title="Віддалити"
                className="rounded-xl bg-zinc-900 border border-white/10 p-2 text-zinc-200 hover:bg-zinc-800 cursor-pointer"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => customGlbInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5 text-amber-400" />
                <span>Завантажити .glb</span>
              </button>

              {carCustomization.customModelUrl && (
                <>
                  <button
                    type="button"
                    onClick={handleFlipCustomModel}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-300 transition-colors cursor-pointer"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>Розвернути 180°</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleCarCustomizationChange({
                        ...carCustomization,
                        customModelUrl: undefined,
                        customModelName: undefined,
                        customModelRotateY: 0,
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Скинути</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <input
        ref={customGlbInputRef}
        type="file"
        accept=".glb,.gltf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          const url = URL.createObjectURL(file);
          handleCarCustomizationChange({
            ...carCustomization,
            customModelUrl: url,
            customModelName: file.name,
            customModelRotateY: 0,
          });
        }}
      />

      {!started && !wheelModalOpen && !showcaseOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/55 p-6">
          <div className="w-full max-w-xl rounded-3xl border border-white/15 bg-zinc-950/94 p-8 shadow-2xl">
            <div className="flex items-center gap-3 text-amber-400">
              <CarFront className="h-6 w-6" />
              <span className="text-xs font-semibold tracking-wider uppercase text-amber-400">
                Симулятор реальної їзди
              </span>
            </div>

            <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              АвтоТренажер: Місто і Траса
            </h1>

            <p className="mt-3 text-sm leading-relaxed text-zinc-300">
              Широка 4-смугова траса з міською вулицею (будинок із заїздом у гараж, паркувальні
              місця, ТРЦ «АВТОМОЛ» з парковкою, світлофори) та заміською ділянкою (звуження з 2
              смуг в 1 і залізничний переїзд зі шлагбаумом і потягом).
            </p>

            <div className="mt-5 rounded-xl border border-white/10 bg-zinc-900/90 px-4 py-3 text-xs text-zinc-300">
              {telemetry.wheelConnected && telemetry.wheelName ? (
                <span>
                  Підключено пристрій:{' '}
                  <strong className="text-emerald-400">{telemetry.wheelName}</strong>
                </span>
              ) : (
                <span>
                  Щоб підключити руль — покрутіть його або натисніть педаль, чи налаштуйте осі в
                  меню нижче. Для клавіатури: <strong className="text-white">W/A/S/D</strong>.
                </span>
              )}
            </div>

            {carCustomization.customModelUrl && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/30 px-3.5 py-2.5">
                <div className="text-xs text-emerald-200">
                  Завантажено 3D-модель:{' '}
                  <strong className="text-white">
                    {carCustomization.customModelName || 'model.glb'}
                  </strong>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleFlipCustomModel}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-300 transition-colors cursor-pointer"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>Розвернути 180°</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleCarCustomizationChange({
                        ...carCustomization,
                        customModelUrl: undefined,
                        customModelName: undefined,
                        customModelRotateY: 0,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/15 px-2.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/25 transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Прибрати</span>
                  </button>
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleStartDrive}
                className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-6 py-3 text-sm font-bold text-zinc-950 hover:bg-amber-300 transition-colors cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Почати поїздку</span>
              </button>

              <button
                type="button"
                onClick={() => openModal('wheel')}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-zinc-900 px-4 py-3 text-sm font-semibold text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <Sliders className="h-4 w-4 text-amber-400" />
                <span>Налаштувати руль і педалі</span>
              </button>

              <button
                type="button"
                onClick={() => openModal('car')}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-zinc-900 px-4 py-3 text-sm font-semibold text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <CarFront className="h-4 w-4 text-amber-400" />
                <span>Авто, колір і колеса</span>
              </button>

              <button
                type="button"
                onClick={enterShowcase360}
                className="inline-flex items-center gap-2 rounded-xl border border-sky-400/35 bg-sky-500/15 px-4 py-3 text-sm font-semibold text-sky-200 hover:bg-sky-500/25 transition-colors cursor-pointer"
              >
                <Eye className="h-4 w-4 text-sky-300" />
                <span>Огляд 360°</span>
              </button>

              <button
                type="button"
                onClick={() => customGlbInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-400/12 px-4 py-3 text-sm font-semibold text-amber-200 hover:bg-amber-400/20 transition-colors cursor-pointer"
              >
                <Upload className="h-4 w-4 text-amber-400" />
                <span>
                  {carCustomization.customModelName
                    ? `Змінити: ${carCustomization.customModelName.slice(0, 16)}`
                    : 'Завантажити 3D-модель (.glb)'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {inputRef.current && (
        <SteeringWheelModal
          open={wheelModalOpen}
          initialTab={modalTab}
          inputManager={inputRef.current}
          carCustomization={carCustomization}
          cameraMode={cameraMode}
          timeOfDay={timeOfDay}
          transmission={transmission}
          mirrorsEnabled={mirrorsEnabled}
          isFullscreen={isFullscreen}
          tcEnabled={telemetry.tcEnabled}
          absEnabled={telemetry.absEnabled}
          doorsOpen={telemetry.doorsOpen}
          onChangeCarCustomization={handleCarCustomizationChange}
          onCameraChange={handleCameraChange}
          onTimeChange={handleTimeChange}
          onTransmissionChange={handleTransmissionChange}
          onToggleMirrors={handleToggleMirrors}
          onToggleTractionControl={() =>
            engineRef.current?.setTractionControl(!telemetry.tcEnabled)
          }
          onToggleAbs={() => engineRef.current?.setAbsEnabled(!telemetry.absEnabled)}
          onToggleDoors={() => engineRef.current?.toggleDoors()}
          onToggleFullscreen={() => {
            void handleToggleFullscreen();
          }}
          onOpenShowcase={enterShowcase360}
          onClose={() => setWheelModalOpen(false)}
        />
      )}

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/95 p-6 text-center">
          <div className="max-w-md rounded-2xl border border-white/10 bg-zinc-900 p-6">
            <h2 className="font-display text-xl font-bold text-white">
              Відновлення 3D-рендерингу
            </h2>
            <p className="mt-2 text-sm text-zinc-400">
              Контекст WebGL було тимчасово призупинено браузером. Очікуємо відновлення...
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
