import { useCallback, useEffect, useRef, useState } from 'react';
import { zipSync } from 'fflate';
import {
  ArrowLeft,
  CarFront,
  Eye,
  Flag,
  History,
  Pause,
  Play,
  RotateCw,
  Sliders,
  Timer,
  Trash2,
  Upload,
  User,
  Users,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { CockpitHud, type MapLandmark } from './components/CockpitHud';
import { DriveHistoryModal } from './components/DriveHistoryModal';
import { SteeringWheelModal, type ModalTab } from './components/SteeringWheelModal';
import { VehicleAssetSheetModal } from './components/VehicleAssetSheetModal';
import { AudioEngine } from './sim/audioEngine';
import {
  deleteGarageModelBlob,
  loadGarageModelBlob,
  migrateLegacyCustomModel,
  saveGarageModelBlob,
} from './sim/customModelStorage';
import { DrivingEngine } from './sim/drivingEngine';
import { InputManager } from './sim/inputManager';
import { DEFAULT_CAR_CUSTOMIZATION } from './sim/vehicleModels';
import {
  MAX_GARAGE_CARS,
  type CameraMode,
  type CarCustomization,
  type CarModelType,
  type DriveHistoryEntry,
  type DrivingTelemetry,
  type GarageCarSlot,
  type InstructorNotice,
  type TimeOfDay,
  type TrackId,
  type TrackRaceMode,
  type TransmissionMode,
} from './types/sim';

const CAR_STORAGE_KEY = 'avtotrenazher_car_custom_v2';
const GARAGE_SLOTS_STORAGE_KEY = 'avtotrenazher_garage_slots_v1';
const TRACK_STORAGE_KEY = 'avtotrenazher_track_v1';
const TRACK_RACE_MODE_STORAGE_KEY = 'avtotrenazher_track_race_mode_v1';
const DRIVE_HISTORY_STORAGE_KEY = 'avtotrenazher_drive_history_v1';

function loadSavedTrackId(): TrackId {
  try {
    const raw = localStorage.getItem(TRACK_STORAGE_KEY);
    return raw === 'speed_circuit' ? 'speed_circuit' : 'city_highway';
  } catch {
    return 'city_highway';
  }
}

function loadSavedTrackRaceMode(): TrackRaceMode {
  try {
    const raw = localStorage.getItem(TRACK_RACE_MODE_STORAGE_KEY);
    return raw === 'solo_time' ? 'solo_time' : 'race_3';
  } catch {
    return 'race_3';
  }
}

function loadDriveHistory(): DriveHistoryEntry[] {
  try {
    const raw = localStorage.getItem(DRIVE_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 50).filter((e): e is DriveHistoryEntry => Boolean(e && e.id));
  } catch {
    return [];
  }
}

function saveDriveHistory(entries: DriveHistoryEntry[]): void {
  try {
    localStorage.setItem(DRIVE_HISTORY_STORAGE_KEY, JSON.stringify(entries.slice(0, 50)));
  } catch {
    // Ignore storage quota errors
  }
}

function loadCarCustomization(): CarCustomization {
  try {
    const raw = localStorage.getItem(CAR_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CAR_CUSTOMIZATION };
    const parsed = JSON.parse(raw) as Partial<CarCustomization>;
    return {
      ...DEFAULT_CAR_CUSTOMIZATION,
      ...parsed,
      customModelUrl: undefined,
      customModelRotateY: typeof parsed.customModelRotateY === 'number' ? parsed.customModelRotateY : 0,
      customModelOffsetY: typeof parsed.customModelOffsetY === 'number' ? parsed.customModelOffsetY : 0,
      customModelScale: typeof parsed.customModelScale === 'number' ? parsed.customModelScale : 1,
      customUseOriginalColor:
        typeof parsed.customUseOriginalColor === 'boolean' ? parsed.customUseOriginalColor : true,
      customCockpitFwdOffset:
        typeof parsed.customCockpitFwdOffset === 'number' ? parsed.customCockpitFwdOffset : 0,
      customCockpitYOffset:
        typeof parsed.customCockpitYOffset === 'number' ? parsed.customCockpitYOffset : 0,
    };
  } catch {
    return { ...DEFAULT_CAR_CUSTOMIZATION };
  }
}

function loadGarageSlots(): GarageCarSlot[] {
  try {
    const raw = localStorage.getItem(GARAGE_SLOTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_GARAGE_CARS).filter((s): s is GarageCarSlot => Boolean(s && s.id && s.name));
  } catch {
    return [];
  }
}

function saveGarageSlotsToStorage(slots: GarageCarSlot[]): void {
  try {
    localStorage.setItem(GARAGE_SLOTS_STORAGE_KEY, JSON.stringify(slots.slice(0, MAX_GARAGE_CARS)));
  } catch {
    // Ignore storage quota errors
  }
}

const INITIAL_TELEMETRY: DrivingTelemetry = {
  trackId: 'city_highway',
  trackLabel: 'Місто і Траса (ПДР)',
  unlimitedSpeed: false,
  trackRaceMode: 'race_3',
  racePhase: 'idle',
  raceCountdown: -1,
  raceElapsedSec: 0,
  bestSoloLapSec: null,
  playerFinishPlace: null,
  standings: [],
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
  trackLengthKm: 2.74,
  lapDrivenKm: 0,
  remainingKm: 2.74,
  score: 100,
  violationsCount: 0,
  cleanStreakSec: 0,
  totalFinesUah: 0,
  fines: [],
  lastImpactAt: 0,
  playerX: 0,
  playerZ: 0,
  playerHeading: 0,
  carX: 0,
  carZ: 0,
  carHeading: 0,
  isOnFoot: false,
  canEnterCar: false,
  isSittingOnBench: false,
  nearBenchLabel: null,
  inUndergroundParking: false,
  isJailed: false,
  jailRemainingSec: 0,
  jailReason: null,
  jailPose: 'standing',
  impoundActive: false,
  impoundX: 121,
  impoundZ: 274,
  impoundDistMeters: 0,
  taxiMode: false,
  taxiEarningsUah: 0,
  taxiTripsCompleted: 0,
  taxiOrderPhase: 'idle',
  taxiOrder: null,
  taxiDistMeters: 0,
  taxiActionReady: null,
  taxiRoutePath: [],
  taxiWaitingSpots: [],
  taxiMapSpots: [],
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
  const [garageOpen, setGarageOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [wheelModalOpen, setWheelModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<ModalTab>('wheel');
  const [contextLost, setContextLost] = useState(false);

  const [selectedTrack, setSelectedTrack] = useState<TrackId>(loadSavedTrackId);
  const [trackRaceMode, setTrackRaceMode] = useState<TrackRaceMode>(loadSavedTrackRaceMode);
  const [taxiModeSelected, setTaxiModeSelected] = useState(false);
  const [driveHistory, setDriveHistory] = useState<DriveHistoryEntry[]>(loadDriveHistory);
  const [telemetry, setTelemetry] = useState<DrivingTelemetry>(INITIAL_TELEMETRY);
  const [notices, setNotices] = useState<InstructorNotice[]>([]);
  const [roadPath, setRoadPath] = useState<
    { x: number; z: number; zone: 'city' | 'countryside' }[]
  >([]);
  const [secondaryPaths, setSecondaryPaths] = useState<{ x: number; z: number }[][]>([]);
  const [roundaboutMap, setRoundaboutMap] = useState<{
    x: number;
    z: number;
    innerRadius: number;
    outerRadius: number;
  } | null>(null);
  const [finishLineMap, setFinishLineMap] = useState<{
    x: number;
    z: number;
    heading: number;
  } | null>(null);
  const [mapLandmarks, setMapLandmarks] = useState<MapLandmark[]>([]);

  const [cameraMode, setCameraMode] = useState<CameraMode>('cockpit');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('day');
  const [transmission, setTransmission] = useState<TransmissionMode>('auto');
  const [mirrorsEnabled, setMirrorsEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [carCustomization, setCarCustomization] = useState<CarCustomization>(loadCarCustomization);
  const [garageSlots, setGarageSlots] = useState<GarageCarSlot[]>(loadGarageSlots);
  const customGlbInputRef = useRef<HTMLInputElement | null>(null);
  const slotBlobUrlsRef = useRef<Map<string, string>>(new Map());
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
    const initialTrack = loadSavedTrackId();
    const initialRaceMode = loadSavedTrackRaceMode();

    const engine = new DrivingEngine({
      container,
      input,
      audio,
      initialTrackId: initialTrack,
      initialTrackRaceMode: initialRaceMode,
      initialCarCustomization: initialCar,
      onTelemetry: (t) => setTelemetry(t),
      onNotice: (n) => {
        setNotices((prev) => [...prev.slice(-3), n]);
      },
      onArchiveSession: (entry) => {
        setDriveHistory((prev) => {
          const next = [entry, ...prev].slice(0, 50);
          saveDriveHistory(next);
          return next;
        });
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

    let cancelled = false;

    engineRef.current = engine;
    setRoadPath(engine.getRoadPathPoints());
    setSecondaryPaths(engine.getSecondaryMapPaths());
    setRoundaboutMap(engine.getRoundaboutMapSpec());
    setFinishLineMap(engine.getFinishLineMapSpec());
    setMapLandmarks(engine.getMapLandmarks());

    void (async () => {
      let slots = loadGarageSlots();
      const savedPrefs = loadCarCustomization();

      const migrated = await migrateLegacyCustomModel();
      if (cancelled) return;
      if (migrated && slots.length < MAX_GARAGE_CARS) {
        const newSlot: GarageCarSlot = {
          id: migrated.id,
          name: migrated.name,
          rotateY: savedPrefs.customModelRotateY ?? 0,
          offsetY: savedPrefs.customModelOffsetY ?? 0,
          scale: savedPrefs.customModelScale ?? 1,
          addedAt: migrated.updatedAt,
          customColor: savedPrefs.color,
          useOriginalColor: savedPrefs.customUseOriginalColor ?? true,
          cockpitFwdOffset: savedPrefs.customCockpitFwdOffset ?? 0,
          cockpitYOffset: savedPrefs.customCockpitYOffset ?? 0,
        };
        slots = [newSlot, ...slots].slice(0, MAX_GARAGE_CARS);
        saveGarageSlotsToStorage(slots);
        setGarageSlots(slots);

        const url = URL.createObjectURL(migrated.blob);
        slotBlobUrlsRef.current.set(newSlot.id, url);
        const restored: CarCustomization = {
          ...savedPrefs,
          customModelId: newSlot.id,
          customModelUrl: url,
          customModelName: newSlot.name,
          customModelRotateY: newSlot.rotateY,
          customModelOffsetY: newSlot.offsetY,
          customModelScale: newSlot.scale,
          customUseOriginalColor: newSlot.useOriginalColor ?? true,
          customCockpitFwdOffset: newSlot.cockpitFwdOffset ?? 0,
          customCockpitYOffset: newSlot.cockpitYOffset ?? 0,
        };
        setCarCustomization(restored);
        engine.setCarCustomization(restored);
        return;
      }

      const targetSlot = savedPrefs.customModelId
        ? slots.find((s) => s.id === savedPrefs.customModelId)
        : undefined;
      if (!targetSlot) return;

      const stored = await loadGarageModelBlob(targetSlot.id);
      if (cancelled || !stored) return;
      const url = URL.createObjectURL(stored.blob);
      slotBlobUrlsRef.current.set(targetSlot.id, url);
      const restored: CarCustomization = {
        ...savedPrefs,
        color: targetSlot.customColor ?? savedPrefs.color,
        customModelId: targetSlot.id,
        customModelUrl: url,
        customModelName: targetSlot.name,
        customModelRotateY: targetSlot.rotateY,
        customModelOffsetY: targetSlot.offsetY,
        customModelScale: targetSlot.scale,
        customUseOriginalColor: targetSlot.useOriginalColor ?? savedPrefs.customUseOriginalColor ?? true,
        customCockpitFwdOffset: targetSlot.cockpitFwdOffset ?? savedPrefs.customCockpitFwdOffset ?? 0,
        customCockpitYOffset: targetSlot.cockpitYOffset ?? savedPrefs.customCockpitYOffset ?? 0,
      };
      setCarCustomization(restored);
      engine.setCarCustomization(restored);
    })();

    return () => {
      cancelled = true;
      for (const url of slotBlobUrlsRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      slotBlobUrlsRef.current.clear();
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
    engineRef.current?.setPaused(
      !started || wheelModalOpen || showcaseOpen || garageOpen || historyOpen,
    );
    engineRef.current?.setHudActive(
      started && !wheelModalOpen && !showcaseOpen && !garageOpen && !historyOpen,
    );
  }, [started, wheelModalOpen, showcaseOpen, garageOpen, historyOpen]);

  const handleTrackChange = (nextTrackId: TrackId) => {
    setSelectedTrack(nextTrackId);
    if (nextTrackId !== 'city_highway') {
      setTaxiModeSelected(false);
    }
    try {
      localStorage.setItem(TRACK_STORAGE_KEY, nextTrackId);
    } catch {
      // Ignore storage error
    }
    const engine = engineRef.current;
    if (engine) {
      engine.setTrack(nextTrackId, trackRaceMode);
      setRoadPath(engine.getRoadPathPoints());
      setSecondaryPaths(engine.getSecondaryMapPaths());
      setRoundaboutMap(engine.getRoundaboutMapSpec());
      setFinishLineMap(engine.getFinishLineMapSpec());
      setMapLandmarks(engine.getMapLandmarks());
    }
  };

  const handleToggleTaxiMode = (enabled: boolean) => {
    setTaxiModeSelected(enabled);
    const engine = engineRef.current;
    if (!engine) return;
    if (enabled && selectedTrack !== 'city_highway') {
      setSelectedTrack('city_highway');
      try {
        localStorage.setItem(TRACK_STORAGE_KEY, 'city_highway');
      } catch {
        // Ignore storage error
      }
      engine.setTaxiMode(true);
      setRoadPath(engine.getRoadPathPoints());
      setSecondaryPaths(engine.getSecondaryMapPaths());
      setRoundaboutMap(engine.getRoundaboutMapSpec());
      setFinishLineMap(engine.getFinishLineMapSpec());
      setMapLandmarks(engine.getMapLandmarks());
      return;
    }
    engine.setTaxiMode(enabled);
  };

  const handleTrackRaceModeChange = (nextMode: TrackRaceMode) => {
    setTrackRaceMode(nextMode);
    try {
      localStorage.setItem(TRACK_RACE_MODE_STORAGE_KEY, nextMode);
    } catch {
      // Ignore storage error
    }
    engineRef.current?.setTrackRaceMode(nextMode);
  };

  const handleResetToStart = () => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.resetPlayerCar(true);
    setNotices((prev) => [
      ...prev.slice(-3),
      {
        id: Date.now(),
        message: 'Штрафи очищено, заїзд збережено в історію',
        severity: 'good',
        timestamp: Date.now(),
      },
    ]);
  };

  const handleClearHistory = () => {
    setDriveHistory([]);
    saveDriveHistory([]);
  };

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
    setCarCustomization(next);

    if (next.customModelId) {
      setGarageSlots((prev) => {
        const idx = prev.findIndex((s) => s.id === next.customModelId);
        if (idx === -1) return prev;
        const updated = [...prev];
        updated[idx] = {
          ...updated[idx],
          rotateY: next.customModelRotateY ?? 0,
          offsetY: next.customModelOffsetY ?? 0,
          scale: next.customModelScale ?? 1,
          customColor: next.color,
          useOriginalColor: next.customUseOriginalColor ?? true,
          cockpitFwdOffset: next.customCockpitFwdOffset ?? 0,
          cockpitYOffset: next.customCockpitYOffset ?? 0,
        };
        saveGarageSlotsToStorage(updated);
        return updated;
      });
    }

    try {
      const toPersist: CarCustomization = {
        model: next.model,
        color: next.color,
        wheelStyle: next.wheelStyle,
        customModelId: next.customModelUrl ? next.customModelId : undefined,
        customModelName: next.customModelUrl ? next.customModelName : undefined,
        customModelRotateY: next.customModelUrl ? (next.customModelRotateY ?? 0) : 0,
        customModelOffsetY: next.customModelUrl ? (next.customModelOffsetY ?? 0) : 0,
        customModelScale: next.customModelUrl ? (next.customModelScale ?? 1) : 1,
        customUseOriginalColor: next.customModelUrl ? (next.customUseOriginalColor ?? true) : true,
        customCockpitFwdOffset: next.customModelUrl ? (next.customCockpitFwdOffset ?? 0) : 0,
        customCockpitYOffset: next.customModelUrl ? (next.customCockpitYOffset ?? 0) : 0,
      };
      localStorage.setItem(CAR_STORAGE_KEY, JSON.stringify(toPersist));
    } catch {
      // Ignore quota errors
    }
    engineRef.current?.setCarCustomization(next);
  };

  const handleSelectBuiltInModel = (model: CarModelType) => {
    handleCarCustomizationChange({
      ...carCustomization,
      model,
      customModelId: undefined,
      customModelUrl: undefined,
      customModelName: undefined,
      customModelRotateY: 0,
      customModelOffsetY: 0,
      customModelScale: 1,
      customUseOriginalColor: true,
      customCockpitFwdOffset: 0,
      customCockpitYOffset: 0,
    });
  };

  const handleSelectGarageSlot = async (slotId: string) => {
    const slot = garageSlots.find((s) => s.id === slotId);
    if (!slot) return;

    let url = slotBlobUrlsRef.current.get(slotId);
    if (!url) {
      const stored = await loadGarageModelBlob(slotId);
      if (!stored) {
        setNotices((prev) => [
          ...prev.slice(-3),
          {
            id: Date.now(),
            message: `Не вдалося знайти збережений файл ${slot.name}. Додайте його повторно.`,
            severity: 'warning',
            timestamp: Date.now(),
          },
        ]);
        return;
      }
      url = URL.createObjectURL(stored.blob);
      slotBlobUrlsRef.current.set(slotId, url);
    }

    handleCarCustomizationChange({
      ...carCustomization,
      color: slot.customColor ?? carCustomization.color,
      customModelId: slot.id,
      customModelUrl: url,
      customModelName: slot.name,
      customModelRotateY: slot.rotateY,
      customModelOffsetY: slot.offsetY,
      customModelScale: slot.scale,
      customUseOriginalColor: slot.useOriginalColor ?? true,
      customCockpitFwdOffset: slot.cockpitFwdOffset ?? 0,
      customCockpitYOffset: slot.cockpitYOffset ?? 0,
    });
  };

  const handleUploadGarageFiles = async (files: FileList | File[]) => {
    const allFiles = Array.from(files);
    const standalone = allFiles.filter((f) => /\.(glb|zip)$/i.test(f.name));
    const gltfFiles = allFiles.filter((f) => /\.gltf$/i.test(f.name));
    const companionFiles = allFiles.filter((f) =>
      /\.(bin|png|jpe?g|webp|ktx2|tga)$/i.test(f.name),
    );
    const txtFiles = allFiles.filter((f) => /\.txt$/i.test(f.name));

    const prepared: Array<{ name: string; blob: Blob }> = standalone.map((f) => ({
      name: f.name,
      blob: f,
    }));

    if (gltfFiles.length > 0) {
      let niceName = gltfFiles[0].name;
      if (/^scene\.gltf$/i.test(niceName) && txtFiles.length > 0) {
        try {
          const txt = await txtFiles[0].text();
          const m = txt.match(/title:\s*(.+)/i);
          if (m && m[1]?.trim()) {
            niceName = `${m[1].trim()}.zip`;
          }
        } catch {
          // Ignore license read failure
        }
      }

      if (companionFiles.length > 0) {
        const archiveEntries: Record<string, Uint8Array> = {};
        for (const f of [...gltfFiles, ...companionFiles]) {
          const relKey = (f.webkitRelativePath || f.name).replace(/\\/g, '/');
          archiveEntries[relKey] = new Uint8Array(await f.arrayBuffer());
        }
        const zipped = zipSync(archiveEntries, { level: 0 });
        const zipCopy = new Uint8Array(zipped.byteLength);
        zipCopy.set(zipped);
        prepared.push({
          name: niceName.replace(/\.gltf$/i, '.zip'),
          blob: new Blob([zipCopy.buffer], { type: 'application/zip' }),
        });
      } else {
        for (const gltfFile of gltfFiles) {
          let needsExternal = false;
          try {
            const parsed = JSON.parse(await gltfFile.text()) as {
              buffers?: Array<{ uri?: string }>;
              images?: Array<{ uri?: string }>;
            };
            const extBuf = (parsed.buffers ?? []).some(
              (b) => b.uri && !b.uri.startsWith('data:'),
            );
            const extImg = (parsed.images ?? []).some(
              (img) => img.uri && !img.uri.startsWith('data:'),
            );
            needsExternal = extBuf || extImg;
          } catch {
            needsExternal = false;
          }

          if (needsExternal) {
            setNotices((prev) => [
              ...prev.slice(-3),
              {
                id: Date.now(),
                message:
                  'Цей .gltf потребує файл .bin/текстури — завантажте .zip архів цілком або оберіть .gltf разом із .bin!',
                severity: 'warning',
                timestamp: Date.now(),
              },
            ]);
          } else {
            prepared.push({ name: gltfFile.name, blob: gltfFile });
          }
        }
      }
    } else if (standalone.length === 0 && companionFiles.length > 0) {
      setNotices((prev) => [
        ...prev.slice(-3),
        {
          id: Date.now(),
          message: 'Додайте головний файл .glb, .gltf (разом з .bin) або цілий .zip архів авто.',
          severity: 'warning',
          timestamp: Date.now(),
        },
      ]);
      return;
    }

    if (prepared.length === 0) return;

    const freeCount = Math.max(0, MAX_GARAGE_CARS - garageSlots.length);
    if (freeCount === 0) {
      setNotices((prev) => [
        ...prev.slice(-3),
        {
          id: Date.now(),
          message: `У гаражі вже максимум ${MAX_GARAGE_CARS} авто. Видаліть одне, щоб додати нове.`,
          severity: 'warning',
          timestamp: Date.now(),
        },
      ]);
      return;
    }

    const accepted = prepared.slice(0, freeCount);
    const createdSlots: GarageCarSlot[] = [];
    let lastUrl = '';

    accepted.forEach((item, i) => {
      const id = `car_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`;
      const url = URL.createObjectURL(item.blob);
      slotBlobUrlsRef.current.set(id, url);
      lastUrl = url;
      createdSlots.push({
        id,
        name: item.name,
        rotateY: 0,
        offsetY: 0,
        scale: 1,
        addedAt: Date.now() + i,
        useOriginalColor: true,
        cockpitFwdOffset: 0,
        cockpitYOffset: 0,
      });
      void saveGarageModelBlob(id, item.name, item.blob).catch(() => {
        setNotices((prev) => [
          ...prev.slice(-3),
          {
            id: Date.now(),
            message: 'Браузер обмежив пам’ять для збереження 3D-файлу після перезавантаження.',
            severity: 'warning',
            timestamp: Date.now(),
          },
        ]);
      });
    });

    const nextSlots = [...garageSlots, ...createdSlots].slice(0, MAX_GARAGE_CARS);
    setGarageSlots(nextSlots);
    saveGarageSlotsToStorage(nextSlots);

    const lastSlot = createdSlots[createdSlots.length - 1];
    handleCarCustomizationChange({
      ...carCustomization,
      customModelId: lastSlot.id,
      customModelUrl: lastUrl,
      customModelName: lastSlot.name,
      customModelRotateY: 0,
      customModelOffsetY: 0,
      customModelScale: 1,
      customUseOriginalColor: true,
      customCockpitFwdOffset: 0,
      customCockpitYOffset: 0,
    });
  };

  const handleDeleteGarageSlot = (slotId: string) => {
    const url = slotBlobUrlsRef.current.get(slotId);
    if (url) {
      URL.revokeObjectURL(url);
      slotBlobUrlsRef.current.delete(slotId);
    }
    void deleteGarageModelBlob(slotId);

    const nextSlots = garageSlots.filter((s) => s.id !== slotId);
    setGarageSlots(nextSlots);
    saveGarageSlotsToStorage(nextSlots);

    if (carCustomization.customModelId === slotId) {
      if (nextSlots.length > 0) {
        const fallbackSlot = nextSlots[0];
        const fallbackUrl = slotBlobUrlsRef.current.get(fallbackSlot.id);
        if (fallbackUrl) {
          handleCarCustomizationChange({
            ...carCustomization,
            color: fallbackSlot.customColor ?? carCustomization.color,
            customModelId: fallbackSlot.id,
            customModelUrl: fallbackUrl,
            customModelName: fallbackSlot.name,
            customModelRotateY: fallbackSlot.rotateY,
            customModelOffsetY: fallbackSlot.offsetY,
            customModelScale: fallbackSlot.scale,
            customUseOriginalColor: fallbackSlot.useOriginalColor ?? true,
            customCockpitFwdOffset: fallbackSlot.cockpitFwdOffset ?? 0,
            customCockpitYOffset: fallbackSlot.cockpitYOffset ?? 0,
          });
        } else {
          void loadGarageModelBlob(fallbackSlot.id).then((stored) => {
            if (!stored) {
              handleSelectBuiltInModel(carCustomization.model);
              return;
            }
            const u = URL.createObjectURL(stored.blob);
            slotBlobUrlsRef.current.set(fallbackSlot.id, u);
            handleCarCustomizationChange({
              ...carCustomization,
              color: fallbackSlot.customColor ?? carCustomization.color,
              customModelId: fallbackSlot.id,
              customModelUrl: u,
              customModelName: fallbackSlot.name,
              customModelRotateY: fallbackSlot.rotateY,
              customModelOffsetY: fallbackSlot.offsetY,
              customModelScale: fallbackSlot.scale,
              customUseOriginalColor: fallbackSlot.useOriginalColor ?? true,
              customCockpitFwdOffset: fallbackSlot.cockpitFwdOffset ?? 0,
              customCockpitYOffset: fallbackSlot.cockpitYOffset ?? 0,
            });
          });
        }
      } else {
        handleSelectBuiltInModel(carCustomization.model);
      }
    }
  };

  const handleUploadCustomModelFile = (file: File) => {
    handleUploadGarageFiles([file]);
  };

  const handleFlipCustomModel = () => {
    if (!carCustomization.customModelUrl) return;
    const current = carCustomization.customModelRotateY ?? 0;
    const nextRot = (current + Math.PI) % (Math.PI * 2);
    handleCarCustomizationChange({
      ...carCustomization,
      customModelRotateY: nextRot,
    });
  };

  const handleRotateCustomModel90 = () => {
    if (!carCustomization.customModelUrl) return;
    const current = carCustomization.customModelRotateY ?? 0;
    const nextRot = (current + Math.PI * 0.5) % (Math.PI * 2);
    handleCarCustomizationChange({
      ...carCustomization,
      customModelRotateY: nextRot,
    });
  };

  const openModal = (tab: ModalTab = 'wheel') => {
    audioRef.current?.init();
    setModalTab(tab);
    setWheelModalOpen(true);
  };

  const openGarage = () => {
    audioRef.current?.init();
    setWheelModalOpen(false);
    setShowcaseOpen(false);
    setGarageOpen(true);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-zinc-950">
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {started && !wheelModalOpen && !showcaseOpen && !garageOpen && !historyOpen && (
        <CockpitHud
          telemetry={telemetry}
          notices={notices}
          roadPath={roadPath}
          secondaryPaths={secondaryPaths}
          roundaboutMap={roundaboutMap}
          finishLineMap={finishLineMap}
          mapLandmarks={mapLandmarks}
          cameraMode={cameraMode}
          timeOfDay={timeOfDay}
          transmission={transmission}
          mirrorsEnabled={mirrorsEnabled}
          isFullscreen={isFullscreen}
          muted={muted}
          hasCustomModel={Boolean(carCustomization.customModelUrl)}
          historyCount={driveHistory.length}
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
          onOpenWheelSetup={(tab) => (tab === 'car' ? openGarage() : openModal(tab ?? 'wheel'))}
          onOpenHistory={() => setHistoryOpen(true)}
          onSwitchTrack={handleTrackChange}
          onChangeTrackRaceMode={handleTrackRaceModeChange}
          onFlipCustomModel={handleFlipCustomModel}
          onOrbitPreset={(preset) => engineRef.current?.setOrbitViewPreset(preset)}
          onZoomOrbit={(delta) => engineRef.current?.zoomOrbit(delta)}
          onToggleExitCar={() => engineRef.current?.toggleExitCar()}
          onToggleSitOnBench={() => engineRef.current?.toggleSitOnBench()}
          onToggleDoors={() => engineRef.current?.toggleDoors()}
          onToggleTaxiMode={() => handleToggleTaxiMode(!telemetry.taxiMode)}
          onAcceptTaxiOrder={() => engineRef.current?.acceptTaxiOrder()}
          onDeclineTaxiOrder={() => engineRef.current?.declineTaxiOrder()}
          onTriggerTaxiAction={() => engineRef.current?.triggerTaxiAction()}
          onSetJailPose={(pose) => engineRef.current?.setJailPose(pose)}
          onResetCar={handleResetToStart}
          onClearFines={() => engineRef.current?.clearFines()}
        />
      )}

      {/* Unobstructed 360-degree 3D Model Showcase Bar */}
      {showcaseOpen && !wheelModalOpen && !garageOpen && (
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

          <div className="flex flex-col items-center gap-2">
            {carCustomization.customModelUrl && (
              <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-amber-400/35 bg-zinc-950/94 px-4 py-2.5 shadow-2xl">
                <div className="flex items-center gap-2 text-xs text-zinc-200">
                  <span className="font-semibold text-amber-300">Висота над асфальтом:</span>
                  <button
                    type="button"
                    onClick={() =>
                      handleCarCustomizationChange({
                        ...carCustomization,
                        customModelOffsetY: Number(
                          Math.max(-1.0, (carCustomization.customModelOffsetY ?? 0) - 0.02).toFixed(2),
                        ),
                      })
                    }
                    className="rounded-lg bg-zinc-800 px-2 py-1 text-xs font-bold text-zinc-100 hover:bg-zinc-700 cursor-pointer"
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
                      handleCarCustomizationChange({
                        ...carCustomization,
                        customModelOffsetY: Number(e.target.value),
                      })
                    }
                    className="w-28 sm:w-36 accent-amber-400"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      handleCarCustomizationChange({
                        ...carCustomization,
                        customModelOffsetY: Number(
                          Math.min(1.5, (carCustomization.customModelOffsetY ?? 0) + 0.02).toFixed(2),
                        ),
                      })
                    }
                    className="rounded-lg bg-zinc-800 px-2 py-1 text-xs font-bold text-zinc-100 hover:bg-zinc-700 cursor-pointer"
                  >
                    +
                  </button>
                  <span className="w-14 text-right font-mono-num text-xs text-white">
                    {(carCustomization.customModelOffsetY ?? 0) >= 0 ? '+' : ''}
                    {(carCustomization.customModelOffsetY ?? 0).toFixed(2)} м
                  </span>
                </div>

                <div className="h-4 w-px bg-white/10 hidden sm:block" />

                <div className="flex items-center gap-2 text-xs text-zinc-200">
                  <span className="font-semibold text-zinc-300">Масштаб:</span>
                  <input
                    type="range"
                    min={0.55}
                    max={1.7}
                    step={0.02}
                    value={carCustomization.customModelScale ?? 1}
                    onChange={(e) =>
                      handleCarCustomizationChange({
                        ...carCustomization,
                        customModelScale: Number(e.target.value),
                      })
                    }
                    className="w-24 sm:w-28 accent-amber-400"
                  />
                  <span className="w-11 text-right font-mono-num text-xs text-white">
                    {(carCustomization.customModelScale ?? 1).toFixed(2)}×
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleRotateCustomModel90}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-zinc-900 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-800 cursor-pointer"
                >
                  <RotateCw className="h-3 w-3 text-amber-400" />
                  <span>+90°</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    handleCarCustomizationChange({
                      ...carCustomization,
                      customModelOffsetY: 0,
                      customModelScale: 1,
                      customModelRotateY: 0,
                    })
                  }
                  className="rounded-lg bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-300 hover:bg-zinc-700 cursor-pointer"
                >
                  Скинути позицію
                </button>
              </div>
            )}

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
                <span>Завантажити .glb / .zip</span>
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
                      carCustomization.customModelId
                        ? handleDeleteGarageSlot(carCustomization.customModelId)
                        : handleSelectBuiltInModel(carCustomization.model)
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Прибрати</span>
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
        accept=".glb,.gltf,.zip,.bin,.png,.jpg,.jpeg,.webp"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleUploadGarageFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {!started && !wheelModalOpen && !showcaseOpen && !garageOpen && !historyOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/55 p-4 sm:p-6 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-3xl border border-white/15 bg-zinc-950/94 p-6 sm:p-8 shadow-2xl">
            <div className="flex items-center gap-3 text-amber-400">
              <CarFront className="h-6 w-6" />
              <span className="text-xs font-semibold tracking-wider uppercase text-amber-400">
                Симулятор реальної їзди
              </span>
            </div>

            <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              АвтоТренажер: Місто і Траса
            </h1>

            <p className="mt-2.5 text-sm leading-relaxed text-zinc-300">
              {selectedTrack === 'speed_circuit' ? (
                <>
                  Швидкісний кільцевий трек завдовжки{' '}
                  <strong className="text-sky-300">{telemetry.trackLengthKm.toFixed(2)} км</strong>{' '}
                  без жодних обмежень швидкості та штрафів ПДР — широкі віражі, поребрики та
                  вільний обгін.
                </>
              ) : (
                <>
                  Кільцева 4-смугова траса завдовжки{' '}
                  <strong className="text-amber-300">
                    {telemetry.trackLengthKm.toFixed(2)} км
                  </strong>
                  : місто з перехрестями (поворот ліворуч і розворот біля світлофорів), виїзд на
                  паралельну вулицю з круговим рухом і з’їздом на трасу, двір, тупик, парковки, ТРЦ
                  «АВТОМОЛ» та залізничний переїзд.
                </>
              )}
            </p>

            {/* Track Selector */}
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handleTrackChange('city_highway')}
                className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
                  selectedTrack === 'city_highway'
                    ? 'border-amber-400 bg-amber-400/12'
                    : 'border-white/10 bg-zinc-900/75 hover:border-white/25'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                    <Flag className="h-3.5 w-3.5 text-amber-400" />
                    Місто і Траса (ПДР)
                  </span>
                  {selectedTrack === 'city_highway' && (
                    <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-zinc-950">
                      Обрано
                    </span>
                  )}
                </div>
                <span className="mt-1 text-[11px] text-zinc-400">
                  Перехрестя, двір, тупик, світлофори, парковки, ЖД переїзд та контроль штрафів
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleTrackChange('speed_circuit')}
                className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
                  selectedTrack === 'speed_circuit'
                    ? 'border-sky-400 bg-sky-400/12'
                    : 'border-white/10 bg-zinc-900/75 hover:border-white/25'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-white text-[11px] font-bold text-zinc-950">
                      ∞
                    </span>
                    Швидкісний трек (Безліміт)
                  </span>
                  {selectedTrack === 'speed_circuit' && (
                    <span className="rounded bg-sky-400 px-1.5 py-0.5 text-[10px] font-bold text-zinc-950">
                      Обрано
                    </span>
                  )}
                </div>
                <span className="mt-1 text-[11px] text-zinc-400">
                  Вільна швидкість без лімітів, арка Старт/Фініш, поребрики та 2 режими заїзду
                </span>
              </button>
            </div>

            {selectedTrack === 'speed_circuit' && (
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => handleTrackRaceModeChange('solo_time')}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                    trackRaceMode === 'solo_time'
                      ? 'border-emerald-400 bg-emerald-400/12'
                      : 'border-white/10 bg-zinc-900/70 hover:border-white/25'
                  }`}
                >
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-400/20 text-emerald-300">
                    <Timer className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <User className="h-3 w-3 text-emerald-300" />
                      <span>1. Без гравців · На час</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      Порожній трек без суперників, старт по сигналу 3-2-1 і точний секундомір кола
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleTrackRaceModeChange('race_3')}
                  className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                    trackRaceMode === 'race_3'
                      ? 'border-sky-400 bg-sky-400/12'
                      : 'border-white/10 bg-zinc-900/70 hover:border-white/25'
                  }`}
                >
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-sky-400/20 text-sky-300">
                    <Users className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <span>2. З гравцями · Гонка 3 авто</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      Ви та 2 спорткари GT3 поруч на старті: сигнал старту, відлік часу, 1-й / 2-й / 3-й фініш
                    </p>
                  </div>
                </button>
              </div>
            )}

            {/* Taxi Driver Career Toggle */}
            <div className="mt-3">
              <button
                type="button"
                onClick={() => handleToggleTaxiMode(!taxiModeSelected)}
                className={`flex w-full items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
                  taxiModeSelected
                    ? 'border-yellow-400 bg-yellow-400/14'
                    : 'border-white/10 bg-zinc-900/75 hover:border-white/25'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-display text-xs font-black ${
                      taxiModeSelected
                        ? 'bg-yellow-400 text-zinc-950'
                        : 'bg-zinc-800 text-yellow-400'
                    }`}
                  >
                    ТАКСІ
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white">
                      Робота Таксистом · Пасажири, Замовлення та Заробіток (₴)
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      Персонаж у формі таксиста, таксі-авто, замовлення на Аеропорт, ЖД Вокзал,
                      Паром та місто з відображенням пасажирів на карті
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    taxiModeSelected
                      ? 'bg-yellow-400 text-zinc-950'
                      : 'bg-zinc-800 text-zinc-300'
                  }`}
                >
                  {taxiModeSelected ? 'Увімкнено' : 'Вимкнено'}
                </span>
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-white/10 bg-zinc-900/90 px-4 py-3 text-xs text-zinc-300">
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
              <div className="mt-4 space-y-2.5 rounded-xl border border-emerald-500/35 bg-emerald-950/30 px-3.5 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-emerald-200">
                    Збережена 3D-модель ({garageSlots.length}/{MAX_GARAGE_CARS}):{' '}
                    <strong className="text-white">
                      {carCustomization.customModelName || 'model.glb'}
                    </strong>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={openGarage}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/20 px-2.5 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/30 transition-colors cursor-pointer"
                    >
                      <Sliders className="h-3.5 w-3.5" />
                      <span>Студія і висота</span>
                    </button>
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
                        carCustomization.customModelId
                          ? handleDeleteGarageSlot(carCustomization.customModelId)
                          : handleSelectBuiltInModel(carCustomization.model)
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/15 px-2.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/25 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Прибрати</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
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
                <span>Руль і педалі</span>
              </button>

              <button
                type="button"
                onClick={openGarage}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-zinc-900 px-4 py-3 text-sm font-semibold text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <CarFront className="h-4 w-4 text-amber-400" />
                <span>Гараж ({garageSlots.length}/{MAX_GARAGE_CARS})</span>
              </button>

              <button
                type="button"
                onClick={() => setHistoryOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-zinc-900 px-4 py-3 text-sm font-semibold text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                <History className="h-4 w-4 text-amber-400" />
                <span>Історія заїздів ({driveHistory.length})</span>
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
                <span>Додати авто (.glb / .zip)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <DriveHistoryModal
        open={historyOpen}
        entries={driveHistory}
        onClearHistory={handleClearHistory}
        onClose={() => setHistoryOpen(false)}
      />

      <VehicleAssetSheetModal
        open={garageOpen}
        carCustomization={carCustomization}
        garageSlots={garageSlots}
        onSelectBuiltInModel={handleSelectBuiltInModel}
        onChangeCarCustomization={handleCarCustomizationChange}
        onSelectGarageSlot={(slotId) => {
          void handleSelectGarageSlot(slotId);
        }}
        onUploadGarageFiles={(fileList) => {
          void handleUploadGarageFiles(fileList);
        }}
        onDeleteGarageSlot={handleDeleteGarageSlot}
        onStartDrive={() => {
          setGarageOpen(false);
          if (!started) handleStartDrive();
        }}
        onClose={() => setGarageOpen(false)}
      />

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
          onUploadCustomModelFile={handleUploadCustomModelFile}
          onUploadCustomModelFiles={(fileList) => {
            void handleUploadGarageFiles(fileList);
          }}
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
          onOpenGarage={openGarage}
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
