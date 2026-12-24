import * as THREE from 'three';
import type {
  CameraMode,
  CarCustomization,
  CarModelType,
  DriveHistoryEntry,
  DrivingTelemetry,
  InstructorNotice,
  JailPose,
  RacePhase,
  RacerStanding,
  TaxiOrderPhase,
  TaxiOrderSnapshot,
  TimeOfDay,
  TrackId,
  TrackRaceMode,
  TrafficDot,
  TrafficFineRecord,
  TransmissionMode,
  ZoneType,
} from '../types/sim';
import type { AudioEngine } from './audioEngine';
import type { InputManager } from './inputManager';
import {
  LANE_OFFSET,
  OUTER_LANE_OFFSET,
  RoadNetwork,
  ROAD_HALF_WIDTH,
} from './roadSystem';
import { createRoadTextures, type RoadTextures } from './textures';
import {
  createPlayerVehicle,
  createRaceSportsCar,
  createTrafficVehicle,
  DEFAULT_CAR_CUSTOMIZATION,
  type PlayerVehicleRig,
  type TrafficVehicleKind,
  type TrafficVehicleRig,
} from './vehicleModels';
import { loadCustomGlbVehicle } from './glbCarLoader';
import { getVehiclePhysicsSpec, type VehiclePhysicsSpec } from './vehicleSpec';
import { buildWorld, PRISON_CELL_CENTER, type BenchSpot, type WorldEnvironment } from './worldBuilder';
import {
  animateHumanWalk,
  createHumanMesh,
  createTaxiMarkerRig,
  createTaxiPassengerMesh,
  setHumanPose,
  setHumanTaxiUniform,
  type HumanRig,
  type TaxiBeaconRig,
} from './characterAndPedestrians';

interface TrafficAgent {
  id: number;
  kind?: TrafficVehicleKind;
  rig: TrafficVehicleRig;
  s: number;
  baseD: number; // Preferred lane offset (+2.1, +5.9, -2.1, -5.9)
  d: number; // Dynamic lateral offset (merges inward in narrowingZone)
  dir: 1 | -1;
  speed: number;
  desiredSpeedFactor: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  isBraking: boolean;
  hitPauseTimer: number;
  isRival?: boolean;
  rivalId?: 'rival_1' | 'rival_2';
  rivalName?: string;
  rivalCarLabel?: string;
  rivalColor?: string;
  racerLapMeters?: number;
  raceFinished?: boolean;
  raceFinishTimeSec?: number | null;
  raceFinishPlace?: 1 | 2 | 3 | null;
  rivalMaxSpeedMs?: number;
  rivalAccelRate?: number;
  isRoundabout?: boolean;
  roundaboutAngle?: number;
  roundaboutRadius?: number;
}

interface FlameParticle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
}

interface SmokeParticle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
}

const _camPosTarget = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _forwardVec = new THREE.Vector3();
const _sunTargetPos = new THREE.Vector3();
const _socketWorldPos = new THREE.Vector3();

export class DrivingEngine {
  private container: HTMLElement;
  private input: InputManager;
  private audio: AudioEngine;
  private onTelemetry: (t: DrivingTelemetry) => void;
  private onNotice: (n: InstructorNotice) => void;
  private onArchiveSession?: (entry: DriveHistoryEntry) => void;
  private onContextLostChange?: (lost: boolean) => void;
  private onCameraChange?: (cam: CameraMode) => void;
  private onTimeOfDayChange?: (tod: TimeOfDay) => void;
  private onTransmissionChange?: (tr: TransmissionMode) => void;
  private onMirrorsChange?: (enabled: boolean) => void;
  private onToggleMute?: () => void;
  private onToggleFullscreen?: () => void;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private road!: RoadNetwork;
  private textures!: RoadTextures;
  private world!: WorldEnvironment;
  private playerRig!: PlayerVehicleRig;
  private playerHumanRig!: HumanRig;
  private initialTrackId: TrackId = 'city_highway';
  private trackRaceMode: TrackRaceMode = 'race_3';
  private carCustomization: CarCustomization = { ...DEFAULT_CAR_CUSTOMIZATION };
  private currentSpec: VehiclePhysicsSpec = getVehiclePhysicsSpec(DEFAULT_CAR_CUSTOMIZATION.model);
  private modelLoadSeq = 0;
  private trafficAgents: TrafficAgent[] = [];

  // Speed Circuit Race / Time-Trial state
  private racePhase: RacePhase = 'idle';
  private raceCountdownTimer = 0;
  private raceGoBannerTimer = 0;
  private raceLastBeep = 4;
  private raceElapsedSec = 0;
  private bestSoloLapSec: number | null = null;
  private playerRaceMeters = 0;
  private prevRacePlayerS = 0;
  private playerFinished = false;
  private playerFinishTimeSec: number | null = null;
  private playerFinishPlace: 1 | 2 | 3 | null = null;
  private finishedOrderCount = 0;

  // VFX Pools (Exhaust shift flames, tire smoke, asphalt skidmarks)
  private vfxGroup!: THREE.Group;
  private flamePool: FlameParticle[] = [];
  private flameCursor = 0;
  private smokePool: SmokeParticle[] = [];
  private smokeCursor = 0;
  private smokeEmitAccum = 0;
  private skidPool: THREE.Mesh[] = [];
  private skidCursor = 0;
  private skidEmitAccum = 0;

  // Enlarged Rearview mirrors (left, center, right)
  private mirrorsEnabled = true;
  private hudActive = false;
  private mirrorFrameCounter = 0;
  private mirrorLeftCam!: THREE.PerspectiveCamera;
  private mirrorCenterCam!: THREE.PerspectiveCamera;
  private mirrorRightCam!: THREE.PerspectiveCamera;
  private mirrorLeftRT!: THREE.WebGLRenderTarget;
  private mirrorCenterRT!: THREE.WebGLRenderTarget;
  private mirrorRightRT!: THREE.WebGLRenderTarget;
  private mirrorBlitScene!: THREE.Scene;
  private mirrorBlitCam!: THREE.OrthographicCamera;
  private mirrorBlitMat!: THREE.MeshBasicMaterial;

  private isSoftwareGl = false;
  private frameId = 0;
  private running = false;
  private paused = true;
  private clock = new THREE.Clock();
  private elapsedSimSec = 0;
  private telemetryAccum = 0;

  // Player vehicle state
  private carX = 0;
  private carY = 0;
  private carZ = 0;
  private carHeading = 0;
  private carSpeed = 0;
  private currentS = 0;
  private currentD = OUTER_LANE_OFFSET;
  private gearIndex = 1;
  private prevGearIndex = 1;
  private pdkShiftTimer = 0;
  private rpm = 850;
  private transmission: TransmissionMode = 'auto';
  private cameraMode: CameraMode = 'cockpit';
  private timeOfDay: TimeOfDay = 'day';

  // On-foot character, Prison & Impound state
  private isOnFoot = false;
  private charX = 0;
  private charY = 0;
  private charZ = 0;
  private charHeading = 0;
  private charWalkPhase = 0;
  private isJailed = false;
  private jailRemainingSec = 0;
  private jailReason = '';
  private jailPose: JailPose = 'standing';
  private impoundActive = false;
  private isSittingOnBench = false;
  private activeBenchSpot: BenchSpot | null = null;

  // Taxi Driver Career mode state
  private taxiMode = false;
  private preTaxiCarModel: CarModelType | null = null;
  private taxiEarningsUah = 0;
  private taxiTripsCompleted = 0;
  private taxiOrderSeq = 1;
  private taxiOrderPhase: TaxiOrderPhase = 'idle';
  private taxiOrder: TaxiOrderSnapshot | null = null;
  private taxiOfferCooldown = 2.0;
  private taxiGroup!: THREE.Group;
  private taxiWaitingSpots: Array<{
    id: string;
    label: string;
    x: number;
    z: number;
    rig: HumanRig;
    ring: TaxiBeaconRig;
  }> = [];
  private taxiDropoffBeacon: TaxiBeaconRig | null = null;
  private taxiActionNoticeKey = '';
  private taxiRouteCache: Array<{ x: number; z: number }> = [];
  private taxiRouteCacheAt = -999;
  private taxiRouteCacheKey = '';

  // Active Aero, Safety & Doors
  private tcEnabled = true;
  private absEnabled = true;
  private doorsOpen = false;
  private doorAnimRatio = 0;
  private lastCockpitModeActive = false;
  private activeWingRatio = 0;
  private airbrakeActive = false;
  private aeroFlapsRatio = 0;
  private downforceKg = 0;
  private isDrifting = false;
  private driftSlipAngle = 0;
  private driftSlipIntensity = 0;

  // Lights & Blinkers
  private leftBlinker = false;
  private rightBlinker = false;
  private blinkerTimer = 0;
  private blinkerPhaseOn = false;
  private headlights = false;

  // Visual suspension/wheel smoothing & steering kickback
  private visualSteer = 0;
  private wheelSpinAngle = 0;
  private bodyRoll = 0;
  private bodyPitch = 0;
  private bodyBounce = 0;
  private camYawOffset = 0;
  private steerKickOffset = 0;
  private steerKickVel = 0;
  private impactShake = 0;
  private lastImpactAt = 0;
  private brakeReleasedSinceStop = false;

  // 360-degree Orbit inspection camera state
  private orbitYaw = Math.PI * 0.24;
  private orbitPitch = 0.24;
  private orbitDistance = 5.3;
  private orbitAutoRotate = false;
  private isDraggingOrbit = false;
  private orbitLastPointerX = 0;
  private orbitLastPointerY = 0;
  private activeOrbitPointerId: number | null = null;

  // Driving training, score, parking & traffic fines state
  private distanceMeters = 0;
  private driveActiveSec = 0;
  private sessionStartedAt = Date.now();
  private sessionTopSpeedKmh = 0;
  private score = 100;
  private violationsCount = 0;
  private cleanStreakSec = 0;
  private noticeIdSeq = 1;
  private fineIdSeq = 1;
  private fines: TrafficFineRecord[] = [];
  private totalFinesUah = 0;
  private speedViolationTimer = 0;
  private oncomingViolationTimer = 0;
  private doubleLineStraddleTimer = 0;
  private doubleSolidCooldown = 0;
  private wrongLaneTurnCooldown = 0;
  private prevTrackD: number | null = null;
  private prevTrackS: number | null = null;
  private turnOriginD: number | null = null;
  private tailgateCooldown = 0;
  private collisionCooldown = 0;
  private policeCutoffCooldown = 0;
  private grassViolationCooldown = 0;
  private speedNoticeCooldown = 0;
  private oncomingNoticeCooldown = 0;
  private passedStopLines = new Map<number, number>();
  private rewardedStops = new Set<number>();
  private passedSecStopLines = new Map<string, number>();
  private rewardedSecStops = new Set<string>();
  private prevRailStopDelta: number | undefined;
  private rewardedRailStop = false;
  private rewardedParkingZones = new Set<string>();

  private onResizeBound: () => void;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;
  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerUpBound: (e: PointerEvent) => void;
  private onWheelBound: (e: WheelEvent) => void;

  constructor(opts: {
    container: HTMLElement;
    input: InputManager;
    audio: AudioEngine;
    initialTrackId?: TrackId;
    initialTrackRaceMode?: TrackRaceMode;
    initialCarCustomization?: CarCustomization;
    onTelemetry: (t: DrivingTelemetry) => void;
    onNotice: (n: InstructorNotice) => void;
    onArchiveSession?: (entry: DriveHistoryEntry) => void;
    onContextLostChange?: (lost: boolean) => void;
    onCameraChange?: (cam: CameraMode) => void;
    onTimeOfDayChange?: (tod: TimeOfDay) => void;
    onTransmissionChange?: (tr: TransmissionMode) => void;
    onMirrorsChange?: (enabled: boolean) => void;
    onToggleMute?: () => void;
    onToggleFullscreen?: () => void;
  }) {
    this.container = opts.container;
    this.input = opts.input;
    this.audio = opts.audio;
    if (opts.initialTrackId) {
      this.initialTrackId = opts.initialTrackId;
    }
    if (opts.initialTrackRaceMode) {
      this.trackRaceMode = opts.initialTrackRaceMode;
    }
    if (opts.initialCarCustomization) {
      this.carCustomization = { ...opts.initialCarCustomization };
      this.currentSpec = getVehiclePhysicsSpec(this.carCustomization.model);
    }
    try {
      const savedWallet = localStorage.getItem('avto_trenazher_wallet_v1');
      if (savedWallet) {
        const parsed = JSON.parse(savedWallet) as { totalEarnedUah?: number; tripsCompleted?: number };
        if (typeof parsed.totalEarnedUah === 'number' && Number.isFinite(parsed.totalEarnedUah)) {
          this.taxiEarningsUah = Math.max(0, Math.round(parsed.totalEarnedUah));
        }
        if (typeof parsed.tripsCompleted === 'number' && Number.isFinite(parsed.tripsCompleted)) {
          this.taxiTripsCompleted = Math.max(0, Math.round(parsed.tripsCompleted));
        }
      }
    } catch {
      // Ignore storage errors in restricted contexts
    }
    this.onTelemetry = opts.onTelemetry;
    this.onNotice = opts.onNotice;
    this.onArchiveSession = opts.onArchiveSession;
    this.onContextLostChange = opts.onContextLostChange;
    this.onCameraChange = opts.onCameraChange;
    this.onTimeOfDayChange = opts.onTimeOfDayChange;
    this.onTransmissionChange = opts.onTransmissionChange;
    this.onMirrorsChange = opts.onMirrorsChange;
    this.onToggleMute = opts.onToggleMute;
    this.onToggleFullscreen = opts.onToggleFullscreen;

    this.onResizeBound = this.handleResize.bind(this);
    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.onContextLostChange?.(true);
    };
    this.onContextRestoredBound = () => {
      this.onContextLostChange?.(false);
    };
    this.onPointerDownBound = (e: PointerEvent) => {
      if (this.cameraMode !== 'orbit') return;
      this.activeOrbitPointerId = e.pointerId;
      this.isDraggingOrbit = true;
      this.orbitAutoRotate = false;
      this.orbitLastPointerX = e.clientX;
      this.orbitLastPointerY = e.clientY;
    };
    this.onPointerMoveBound = (e: PointerEvent) => {
      if (!this.isDraggingOrbit || this.activeOrbitPointerId !== e.pointerId) return;
      const dx = e.clientX - this.orbitLastPointerX;
      const dy = e.clientY - this.orbitLastPointerY;
      this.orbitLastPointerX = e.clientX;
      this.orbitLastPointerY = e.clientY;
      this.orbitYaw -= dx * 0.0085;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.006, 0.04, 1.18);
    };
    this.onPointerUpBound = (e: PointerEvent) => {
      if (this.activeOrbitPointerId === e.pointerId) {
        this.isDraggingOrbit = false;
        this.activeOrbitPointerId = null;
      }
    };
    this.onWheelBound = (e: WheelEvent) => {
      if (this.cameraMode !== 'orbit') return;
      this.orbitDistance = THREE.MathUtils.clamp(this.orbitDistance + e.deltaY * 0.004, 2.8, 11.5);
    };

    this.initScene();
  }

  private detectSoftwareGl(): boolean {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  }

  private initScene(): void {
    this.isSoftwareGl = this.detectSoftwareGl();

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(64, width / height, 0.12, 950);

    // Enlarged Rearview Mirror cameras & render targets (312x98 center, 156x84 side)
    const rtOpts: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    };
    this.mirrorCenterCam = new THREE.PerspectiveCamera(62, 312 / 98, 0.3, 440);
    this.mirrorLeftCam = new THREE.PerspectiveCamera(54, 156 / 84, 0.3, 340);
    this.mirrorRightCam = new THREE.PerspectiveCamera(54, 156 / 84, 0.3, 340);
    this.mirrorCenterRT = new THREE.WebGLRenderTarget(
      this.isSoftwareGl ? 312 : 460,
      this.isSoftwareGl ? 98 : 145,
      rtOpts,
    );
    this.mirrorLeftRT = new THREE.WebGLRenderTarget(
      this.isSoftwareGl ? 156 : 240,
      this.isSoftwareGl ? 84 : 128,
      rtOpts,
    );
    this.mirrorRightRT = new THREE.WebGLRenderTarget(
      this.isSoftwareGl ? 156 : 240,
      this.isSoftwareGl ? 84 : 128,
      rtOpts,
    );

    const blitQuadGeo = new THREE.PlaneGeometry(2, 2);
    const uvAttr = blitQuadGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setX(i, 1 - uvAttr.getX(i));
    }
    uvAttr.needsUpdate = true;
    this.mirrorBlitMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      depthTest: false,
      depthWrite: false,
    });
    this.mirrorBlitScene = new THREE.Scene();
    this.mirrorBlitScene.add(new THREE.Mesh(blitQuadGeo, this.mirrorBlitMat));
    this.mirrorBlitCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.road = new RoadNetwork(this.initialTrackId);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createRoadTextures(maxAniso);

    this.world = buildWorld(
      this.scene,
      this.renderer,
      this.road,
      this.textures,
      this.isSoftwareGl,
    );

    this.playerRig = createPlayerVehicle(this.carCustomization);
    this.scene.add(this.playerRig.root);
    this.playerHumanRig = createHumanMesh({
      shirtColor: 0x2563eb,
      pantsColor: 0x1e293b,
      hairColor: 0x231810,
      hasCap: true,
    });
    this.playerHumanRig.root.visible = false;
    this.scene.add(this.playerHumanRig.root);
    this.taxiGroup = new THREE.Group();
    this.scene.add(this.taxiGroup);
    this.initVfxPools();

    this.spawnTraffic();
    this.resetPlayerCar(false);
    this.snapCameraImmediate();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.onResizeBound);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerUpBound);
    this.renderer.domElement.addEventListener('wheel', this.onWheelBound, { passive: true });

    this.running = true;
    this.clock.start();
    this.tick();
  }

  private initVfxPools(): void {
    this.vfxGroup = new THREE.Group();
    this.scene.add(this.vfxGroup);

    const flameGeo = new THREE.SphereGeometry(0.11, 8, 6);
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xff7b1c : 0x60a5fa,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(flameGeo, mat);
      mesh.visible = false;
      this.vfxGroup.add(mesh);
      this.flamePool.push({ mesh, mat, life: 0, maxLife: 0.14, vx: 0, vy: 0, vz: 0 });
    }

    const smokeGeo = new THREE.DodecahedronGeometry(0.28, 0);
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xd4d4d8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(smokeGeo, mat);
      mesh.visible = false;
      this.vfxGroup.add(mesh);
      this.smokePool.push({ mesh, mat, life: 0, maxLife: 0.65, vx: 0, vy: 0, vz: 0 });
    }

    const skidGeo = new THREE.PlaneGeometry(0.32, 0.95);
    skidGeo.rotateX(-Math.PI * 0.5);
    for (let i = 0; i < 80; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x18181b,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const mesh = new THREE.Mesh(skidGeo, mat);
      mesh.visible = false;
      this.vfxGroup.add(mesh);
      this.skidPool.push(mesh);
    }
  }

  private spawnExhaustFlame(socket: THREE.Object3D): void {
    socket.getWorldPosition(_socketWorldPos);
    const p = this.flamePool[this.flameCursor];
    this.flameCursor = (this.flameCursor + 1) % this.flamePool.length;
    p.mesh.position.copy(_socketWorldPos);
    p.mesh.scale.set(0.85, 0.85, 1.8);
    p.mesh.rotation.y = this.carHeading;
    p.mesh.visible = true;
    p.life = 0.15;
    p.maxLife = 0.15;
    p.mat.opacity = 0.95;
    const backX = Math.sin(this.carHeading);
    const backZ = Math.cos(this.carHeading);
    p.vx = backX * 3.5;
    p.vy = 0.35;
    p.vz = backZ * 3.5;
  }

  private spawnTireSmoke(socket: THREE.Object3D, intensity: number): void {
    socket.getWorldPosition(_socketWorldPos);
    const p = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % this.smokePool.length;
    p.mesh.position.set(
      _socketWorldPos.x + (Math.random() - 0.5) * 0.18,
      _socketWorldPos.y + 0.14,
      _socketWorldPos.z + (Math.random() - 0.5) * 0.18,
    );
    p.mesh.scale.setScalar(0.55 + intensity * 0.45);
    p.mesh.visible = true;
    p.life = 0.65;
    p.maxLife = 0.65;
    p.mat.opacity = Math.min(0.45, 0.22 + intensity * 0.25);
    p.vx = (Math.random() - 0.5) * 0.8;
    p.vy = 0.85 + Math.random() * 0.55;
    p.vz = (Math.random() - 0.5) * 0.8;
  }

  private spawnSkidMark(socket: THREE.Object3D): void {
    socket.getWorldPosition(_socketWorldPos);
    const mesh = this.skidPool[this.skidCursor];
    this.skidCursor = (this.skidCursor + 1) % this.skidPool.length;
    mesh.position.set(_socketWorldPos.x, this.carY + 0.022, _socketWorldPos.z);
    mesh.rotation.set(0, this.carHeading + this.driftSlipAngle * 0.65, 0);
    mesh.visible = true;
  }

  private updateVfxPools(dt: number): void {
    for (let i = 0; i < this.flamePool.length; i++) {
      const p = this.flamePool[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      const ratio = p.life / p.maxLife;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.setScalar(0.55 + ratio * 0.9);
      p.mat.opacity = ratio * 0.95;
    }

    for (let i = 0; i < this.smokePool.length; i++) {
      const p = this.smokePool[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      const ratio = p.life / p.maxLife;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const grow = 1.0 + (1 - ratio) * 2.1;
      p.mesh.scale.setScalar(grow);
      p.mat.opacity = ratio * 0.34;
    }
  }

  private clearAllTrafficAgents(): void {
    for (const a of this.trafficAgents) {
      this.scene.remove(a.rig.root);
      this.disposeRigTree(a.rig.root);
    }
    this.trafficAgents = [];
  }

  private spawnTraffic(): void {
    if (this.road.trackId === 'speed_circuit') {
      if (this.trackRaceMode === 'solo_time') {
        // Solo time-trial: completely open track without other drivers
        return;
      }

      // 3-car side-by-side grid race: 2 GT sport rivals + player
      const startS = this.road.playerStartS;
      const rivals = [
        {
          id: 901,
          rivalId: 'rival_1' as const,
          rivalName: 'Пілот #7',
          rivalCarLabel: 'GT3 Червоний #7',
          rivalColor: '#ef4444',
          baseD: 0.0,
          bodyColor: 0xdc2626,
          stripeColor: 0xf8fafc,
          caliperColor: 0xfacc15,
          raceNumber: '7',
          maxSpeedMs: 206 / 3.6,
          accelRate: 11.4,
        },
        {
          id: 902,
          rivalId: 'rival_2' as const,
          rivalName: 'Пілот #21',
          rivalCarLabel: 'GT3 Синій #21',
          rivalColor: '#38bdf8',
          baseD: -4.2,
          bodyColor: 0x0284c7,
          stripeColor: 0xbef264,
          caliperColor: 0xef4444,
          raceNumber: '21',
          maxSpeedMs: 215 / 3.6,
          accelRate: 10.9,
        },
      ];

      for (const rv of rivals) {
        const rig = createRaceSportsCar({
          bodyColor: rv.bodyColor,
          stripeColor: rv.stripeColor,
          caliperColor: rv.caliperColor,
          raceNumber: rv.raceNumber,
        });
        const sample = this.road.getSampleAtS(startS);
        const pos = sample.pos.clone().addScaledVector(sample.right, rv.baseD);
        const heading = Math.atan2(-sample.tangent.x, -sample.tangent.z);
        rig.root.position.set(pos.x, pos.y + 0.1, pos.z);
        rig.root.rotation.y = heading;
        this.scene.add(rig.root);

        this.trafficAgents.push({
          id: rv.id,
          rig,
          s: startS,
          baseD: rv.baseD,
          d: rv.baseD,
          dir: 1,
          speed: 0,
          desiredSpeedFactor: 1,
          x: pos.x,
          y: pos.y + 0.1,
          z: pos.z,
          heading,
          isBraking: false,
          hitPauseTimer: 0,
          isRival: true,
          rivalId: rv.rivalId,
          rivalName: rv.rivalName,
          rivalCarLabel: rv.rivalCarLabel,
          rivalColor: rv.rivalColor,
          racerLapMeters: 0,
          raceFinished: false,
          raceFinishTimeSec: null,
          raceFinishPlace: null,
          rivalMaxSpeedMs: rv.maxSpeedMs,
          rivalAccelRate: rv.accelRate,
        });
      }
      return;
    }

    const kinds: TrafficVehicleKind[] = [
      'sedan',
      'police',
      'supercar',
      'hatchback',
      'suv',
      'taxi',
      'pickup',
      'police',
      'van',
      'bus',
    ];
    const totalLen = this.road.totalLength;

    // Forward inner lane (+2.1) and forward outer lane (+5.9)
    const fwdCount = 14;
    for (let i = 0; i < fwdCount; i++) {
      const s = this.road.wrapS(this.road.playerStartS + 95 + (i * (totalLen - 140)) / fwdCount);
      const laneD = i % 2 === 0 ? OUTER_LANE_OFFSET : LANE_OFFSET;
      this.createTrafficAgent(i + 1, kinds[i % kinds.length], i, s, laneD, 1);
    }

    // Opposing inner lane (-2.1) and opposing outer lane (-5.9)
    const oppCount = 10;
    for (let i = 0; i < oppCount; i++) {
      const s = this.road.wrapS(i * (totalLen / oppCount) + 55);
      const laneD = i % 2 === 0 ? -OUTER_LANE_OFFSET : -LANE_OFFSET;
      this.createTrafficAgent(100 + i, kinds[(i + 3) % kinds.length], i + 2, s, laneD, -1);
    }

    // Circulating vehicles inside the 2-lane Roundabout
    if (this.road.roundabout) {
      const rb = this.road.roundabout;
      const rbSpecs: { id: number; kind: TrafficVehicleKind; colorIdx: number; radius: number; angle: number }[] = [
        { id: 301, kind: 'sedan', colorIdx: 2, radius: 13.8, angle: 0.4 },
        { id: 302, kind: 'hatchback', colorIdx: 5, radius: 19.0, angle: Math.PI + 0.5 },
      ];
      for (const spec of rbSpecs) {
        const rig = createTrafficVehicle(spec.kind, spec.colorIdx);
        const rx = rb.x + Math.cos(spec.angle) * spec.radius;
        const rz = rb.z + Math.sin(spec.angle) * spec.radius;
        const heading = -spec.angle;
        rig.root.position.set(rx, 0.1, rz);
        rig.root.rotation.y = heading;
        this.scene.add(rig.root);

        this.trafficAgents.push({
          id: spec.id,
          kind: spec.kind,
          rig,
          s: 0,
          baseD: 0,
          d: 0,
          dir: 1,
          speed: spec.radius > 16 ? 8.8 : 8.2,
          desiredSpeedFactor: 1,
          x: rx,
          y: 0.1,
          z: rz,
          heading,
          isBraking: false,
          hitPauseTimer: 0,
          isRoundabout: true,
          roundaboutAngle: spec.angle,
          roundaboutRadius: spec.radius,
        });
      }
    }
  }

  private createTrafficAgent(
    id: number,
    kind: TrafficVehicleKind,
    colorIndex: number,
    s: number,
    baseD: number,
    dir: 1 | -1,
  ): void {
    const rig = createTrafficVehicle(kind, colorIndex);
    const factor = this.road.getNarrowingFactorAtS(s);
    const d = THREE.MathUtils.lerp(baseD, Math.sign(baseD) * LANE_OFFSET, factor);
    const sample = this.road.getSampleAtS(s);
    const pos = sample.pos.clone().addScaledVector(sample.right, d);
    const fwd = dir === 1 ? sample.tangent : sample.tangent.clone().negate();
    const heading = Math.atan2(-fwd.x, -fwd.z);

    rig.root.position.set(pos.x, pos.y + 0.1, pos.z);
    rig.root.rotation.y = heading;
    this.scene.add(rig.root);

    this.trafficAgents.push({
      id,
      kind,
      rig,
      s,
      baseD,
      d,
      dir,
      speed: sample.zone === 'city' ? 11.5 : 21.0,
      desiredSpeedFactor: kind === 'bus' ? 0.78 : 0.86 + ((id * 19) % 16) * 0.01,
      x: pos.x,
      y: pos.y + 0.1,
      z: pos.z,
      heading,
      isBraking: false,
      hitPauseTimer: 0,
    });
  }

  private clearTrafficAroundPlayer(backMeters = 36, forwardMeters = 52): void {
    if (this.road.trackId === 'speed_circuit') return;
    const inRightDriveway = this.currentD > ROAD_HALF_WIDTH;
    for (const a of this.trafficAgents) {
      if (a.isRoundabout) continue;
      const sameLateralCorridor = inRightDriveway
        ? a.d > 0
        : Math.abs(a.d - this.currentD) <= 4.6;
      if (!sameLateralCorridor) continue;
      const delta = this.road.signedDeltaS(this.currentS, a.s);
      if (delta >= -backMeters && delta <= forwardMeters) {
        const shiftOffset =
          delta >= 0
            ? forwardMeters + 18 + (a.id % 5) * 10
            : -(backMeters + 22 + (a.id % 5) * 10);
        a.s = this.road.wrapS(this.currentS + shiftOffset);
        const factor = this.road.getNarrowingFactorAtS(a.s);
        a.d = THREE.MathUtils.lerp(a.baseD, Math.sign(a.baseD) * LANE_OFFSET, factor);
        const sample = this.road.getSampleAtS(a.s);
        const pos = sample.pos.clone().addScaledVector(sample.right, a.d);
        const fwd = a.dir === 1 ? sample.tangent : sample.tangent.clone().negate();
        const heading = Math.atan2(-fwd.x, -fwd.z);
        a.x = pos.x;
        a.y = pos.y + 0.1;
        a.z = pos.z;
        a.heading = heading;
        a.speed = sample.zone === 'city' ? 8.5 : 14.0;
        a.rig.root.position.set(a.x, a.y, a.z);
        a.rig.root.rotation.set(Math.asin(THREE.MathUtils.clamp(fwd.y, -0.25, 0.25)), heading, 0);
      }
    }
  }

  private archiveCurrentSession(): void {
    if (!this.road) return;
    if (this.distanceMeters <= 4 && this.fines.length === 0 && this.driveActiveSec <= 4) {
      return;
    }
    this.onArchiveSession?.({
      id: `run_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      startedAt: this.sessionStartedAt,
      endedAt: Date.now(),
      trackId: this.road.trackId,
      trackLabel: this.road.trackLabel,
      durationSec: Math.max(1, Math.round(this.driveActiveSec)),
      distanceKm: Number((this.distanceMeters / 1000).toFixed(2)),
      topSpeedKmh: this.sessionTopSpeedKmh,
      score: this.score,
      violationsCount: this.violationsCount,
      totalFinesUah: this.totalFinesUah,
      fines: [...this.fines],
    });
  }

  public getTrackId(): TrackId {
    return this.road.trackId;
  }

  public getTrackRaceMode(): TrackRaceMode {
    return this.trackRaceMode;
  }

  public setTrackRaceMode(mode: TrackRaceMode): void {
    if (this.trackRaceMode === mode) return;
    this.trackRaceMode = mode;
    if (this.road.trackId === 'speed_circuit') {
      const shouldArchive = this.distanceMeters > 30;
      this.clearAllTrafficAgents();
      this.spawnTraffic();
      this.resetPlayerCar(shouldArchive);
      this.emitNotice(
        mode === 'solo_time'
          ? 'Трек: без гравців, з відліком часу'
          : 'Трек: гонка 3 спорткарів — старт по сигналу!',
        'good',
      );
    } else {
      this.publishTelemetry(this.input.poll(0));
    }
  }

  public setTrack(trackId: TrackId, raceMode?: TrackRaceMode): void {
    if (raceMode) {
      this.trackRaceMode = raceMode;
    }
    if (this.road.trackId === trackId) {
      this.clearAllTrafficAgents();
      this.spawnTraffic();
      this.resetPlayerCar(true);
      return;
    }
    this.archiveCurrentSession();
    this.clearAllTrafficAgents();

    for (const m of this.skidPool) {
      m.visible = false;
    }

    this.clearTaxiVisuals();
    this.world.dispose();
    this.road = new RoadNetwork(trackId);
    this.world = buildWorld(
      this.scene,
      this.renderer,
      this.road,
      this.textures,
      this.isSoftwareGl,
    );
    this.world.setTimeOfDay(this.timeOfDay);
    this.spawnTraffic();
    this.resetPlayerCar(false);

    if (trackId !== 'city_highway' && this.taxiMode) {
      this.taxiMode = false;
      this.taxiOrderPhase = 'idle';
      this.taxiOrder = null;
      setHumanTaxiUniform(this.playerHumanRig, false);
    } else if (trackId === 'city_highway' && this.taxiMode) {
      this.initTaxiVisuals();
    }

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    this.emitNotice(`Обрано трасу: ${this.road.trackLabel}`, 'good');
  }

  public setTaxiMode(enabled: boolean): void {
    if (this.taxiMode === enabled) return;
    this.taxiMode = enabled;
    setHumanTaxiUniform(this.playerHumanRig, enabled);

    if (enabled) {
      if (this.road.trackId !== 'city_highway') {
        this.setTrack('city_highway', this.trackRaceMode);
      }
      if (!this.carCustomization.customModelUrl && this.carCustomization.model !== 'taxi') {
        this.preTaxiCarModel = this.carCustomization.model;
        this.setCarCustomization({
          ...this.carCustomization,
          model: 'taxi',
          color: '#eab308',
        });
      }
      this.taxiOrderPhase = 'idle';
      this.taxiOrder = null;
      this.taxiOfferCooldown = 1.0;
      this.initTaxiVisuals();
      this.emitNotice(
        'Режим Таксиста активовано! Одягнено форму таксиста — очікуйте замовлення.',
        'good',
      );
    } else {
      this.taxiOrderPhase = 'idle';
      this.taxiOrder = null;
      this.clearTaxiVisuals();
      if (this.preTaxiCarModel && !this.carCustomization.customModelUrl) {
        const restoreModel = this.preTaxiCarModel;
        this.preTaxiCarModel = null;
        this.setCarCustomization({
          ...this.carCustomization,
          model: restoreModel,
        });
      }
      this.emitNotice('Режим Таксиста вимкнено', 'info');
    }
    this.publishTelemetry(this.input.poll(0));
  }

  public acceptTaxiOrder(): void {
    if (!this.taxiMode || this.taxiOrderPhase !== 'offered' || !this.taxiOrder) return;
    this.taxiOrderPhase = 'to_pickup';
    this.taxiActionNoticeKey = '';
    this.taxiRouteCacheKey = '';
    for (const spot of this.taxiWaitingSpots) {
      const isPickup = spot.id === this.taxiOrder.pickupId;
      spot.ring.ringMat.color.setHex(isPickup ? 0xf59e0b : 0x38bdf8);
      spot.ring.markerMat.color.setHex(isPickup ? 0xf59e0b : 0x38bdf8);
      spot.ring.markerMat.emissive.setHex(isPickup ? 0xf59e0b : 0x38bdf8);
      spot.ring.root.visible = true;
    }
    this.emitNotice(
      `Замовлення прийнято! Заберіть пасажира: ${this.taxiOrder.pickupLabel}`,
      'good',
    );
    this.publishTelemetry(this.input.poll(0));
  }

  public declineTaxiOrder(): void {
    if (!this.taxiMode || this.taxiOrderPhase !== 'offered') return;
    this.taxiOrderPhase = 'idle';
    this.taxiOrder = null;
    this.taxiOfferCooldown = 2.8;
    this.taxiActionNoticeKey = '';
    this.taxiRouteCacheKey = '';
    this.taxiRouteCache = [];
    this.emitNotice('Замовлення відхилено — пошук нового пасажира...', 'info');
    this.publishTelemetry(this.input.poll(0));
  }

  private getTaxiGroundY(x: number, z: number): number {
    const extra = this.road.getExtraDrivableRectAt(x, z);
    if (extra) return extra.y;
    const sd = this.road.worldToTrackSD(x, z);
    if (Math.abs(sd.d) <= 26) return sd.sample.pos.y + 0.1;
    return 0.1;
  }

  private clearTaxiVisuals(): void {
    if (this.taxiGroup) {
      while (this.taxiGroup.children.length > 0) {
        const ch = this.taxiGroup.children[0];
        this.taxiGroup.remove(ch);
        this.disposeRigTree(ch);
      }
    }
    this.taxiWaitingSpots = [];
    this.taxiDropoffBeacon = null;
  }

  private initTaxiVisuals(): void {
    this.clearTaxiVisuals();
    if (!this.taxiMode || this.road.trackId !== 'city_highway' || this.road.taxiLocations.length < 2) {
      return;
    }

    this.taxiDropoffBeacon = createTaxiMarkerRig(0x22c55e);
    this.taxiDropoffBeacon.root.visible = false;
    this.taxiGroup.add(this.taxiDropoffBeacon.root);

    // Spawn 4 waiting passengers across major parking hubs (Park, Airport, Station, Ferry)
    const preferredIds = ['park', 'airport', 'station', 'ferry'];
    let idx = 0;
    for (const loc of this.road.taxiLocations) {
      if (!preferredIds.includes(loc.id)) continue;
      this.spawnTaxiWaitingSpot(loc, idx++);
    }
  }

  private spawnTaxiWaitingSpot(
    loc: { id: string; label: string; x: number; z: number },
    paletteIdx: number,
  ): void {
    const gy = this.getTaxiGroundY(loc.x, loc.z);
    const rig = createTaxiPassengerMesh(paletteIdx);
    rig.root.position.set(loc.x + 1.8, gy, loc.z + 1.2);
    rig.root.rotation.y = Math.PI * 0.8;
    this.taxiGroup.add(rig.root);

    const ring = createTaxiMarkerRig(0xfacc15);
    ring.root.position.set(loc.x, gy, loc.z);
    this.taxiGroup.add(ring.root);

    this.taxiWaitingSpots.push({
      id: loc.id,
      label: loc.label,
      x: loc.x,
      z: loc.z,
      rig,
      ring,
    });
  }

  private updateTaxiCareer(dt: number): void {
    if (!this.taxiMode || this.road.trackId !== 'city_highway') return;

    // Animate waiting passenger beacons & hand waving
    for (const spot of this.taxiWaitingSpots) {
      spot.ring.markerMesh.rotation.y += dt * 2.2;
      spot.ring.markerMesh.position.y = 3.1 + Math.sin(this.elapsedSimSec * 3.0 + spot.x) * 0.25;
      if (spot.rig.root.visible) {
        spot.rig.rightArmPivot.rotation.z = -0.35 - Math.abs(Math.sin(this.elapsedSimSec * 4.2)) * 0.45;
      }
    }
    if (this.taxiDropoffBeacon && this.taxiDropoffBeacon.root.visible) {
      this.taxiDropoffBeacon.markerMesh.rotation.y += dt * 2.6;
      this.taxiDropoffBeacon.markerMesh.position.y = 3.2 + Math.sin(this.elapsedSimSec * 3.4) * 0.28;
    }

    if (this.isJailed) return;

    if (this.taxiOrderPhase === 'idle') {
      this.taxiOfferCooldown -= dt;
      if (this.taxiOfferCooldown <= 0 && this.taxiWaitingSpots.length > 0 && this.road.taxiLocations.length >= 2) {
        const pickupSpot =
          this.taxiWaitingSpots[Math.floor(this.taxiOrderSeq % this.taxiWaitingSpots.length)];
        const dropCandidates = this.road.taxiLocations.filter((l) => l.id !== pickupSpot.id);
        const dropLoc =
          dropCandidates[(this.taxiOrderSeq * 2 + 1) % dropCandidates.length] ?? dropCandidates[0];
        const distM = Math.hypot(dropLoc.x - pickupSpot.x, dropLoc.z - pickupSpot.z);
        const routePts = this.road.computeDrivingRoute(
          pickupSpot.x,
          pickupSpot.z,
          dropLoc.x,
          dropLoc.z,
        );
        let routeDistM = 0;
        for (let i = 1; i < routePts.length; i++) {
          routeDistM += Math.hypot(
            routePts[i].x - routePts[i - 1].x,
            routePts[i].z - routePts[i - 1].z,
          );
        }
        const effectiveDistM = routeDistM > distM ? routeDistM : distM;
        const distanceKm = Number(Math.max(0.25, effectiveDistM / 1000).toFixed(2));
        const fareUah = Math.max(95, Math.round(80 + distM * 0.35)) * 3;

        this.taxiOrder = {
          id: this.taxiOrderSeq++,
          pickupId: pickupSpot.id,
          pickupLabel: pickupSpot.label,
          dropoffId: dropLoc.id,
          dropoffLabel: dropLoc.label,
          pickupX: pickupSpot.x,
          pickupZ: pickupSpot.z,
          dropoffX: dropLoc.x,
          dropoffZ: dropLoc.z,
          fareUah,
          distanceKm,
        };
        this.taxiOrderPhase = 'offered';
        this.emitNotice(
          `Нове замовлення таксі: ${pickupSpot.label} → ${dropLoc.label} (+${fareUah} ₴)`,
          'info',
        );
      }
      return;
    }

    if (this.taxiOrderPhase === 'to_pickup' && this.taxiOrder && !this.isOnFoot) {
      const ready = this.getTaxiActionReady();
      if (ready === 'pickup') {
        const key = `pickup:${this.taxiOrder.id}`;
        if (this.taxiActionNoticeKey !== key) {
          this.taxiActionNoticeKey = key;
          this.audio.playAlertChime(false);
          this.emitNotice(
            `Ви на паркувальному місці біля «${this.taxiOrder.pickupLabel}» — натисніть «Посадити пасажира (P)»`,
            'info',
          );
        }
      }
      return;
    }

    if (this.taxiOrderPhase === 'to_dropoff' && this.taxiOrder && !this.isOnFoot) {
      const ready = this.getTaxiActionReady();
      if (ready === 'dropoff') {
        const key = `dropoff:${this.taxiOrder.id}`;
        if (this.taxiActionNoticeKey !== key) {
          this.taxiActionNoticeKey = key;
          this.audio.playAlertChime(false);
          this.emitNotice(
            `Ви на місці висадки «${this.taxiOrder.dropoffLabel}» — натисніть «Висадити пасажира (P)»`,
            'info',
          );
        }
      }
    }
  }

  public getTaxiActionReady(): 'pickup' | 'dropoff' | null {
    if (!this.taxiMode || !this.taxiOrder || this.isOnFoot || this.isJailed) return null;
    const speedKmh = Math.abs(this.carSpeed) * 3.6;
    if (speedKmh >= 10) return null;

    if (this.taxiOrderPhase === 'to_pickup') {
      const dist = Math.hypot(this.carX - this.taxiOrder.pickupX, this.carZ - this.taxiOrder.pickupZ);
      return dist <= 14.0 ? 'pickup' : null;
    }
    if (this.taxiOrderPhase === 'to_dropoff') {
      const dist = Math.hypot(this.carX - this.taxiOrder.dropoffX, this.carZ - this.taxiOrder.dropoffZ);
      return dist <= 14.5 ? 'dropoff' : null;
    }
    return null;
  }

  public triggerTaxiAction(): void {
    if (!this.taxiMode || !this.taxiOrder || this.isJailed) return;
    if (this.isOnFoot) {
      this.emitNotice('Спершу сядьте в таксі (клавіша V), щоб посадити чи висадити пасажира.', 'warning');
      return;
    }

    const speedKmh = Math.abs(this.carSpeed) * 3.6;
    if (this.taxiOrderPhase === 'to_pickup') {
      const dist = Math.hypot(this.carX - this.taxiOrder.pickupX, this.carZ - this.taxiOrder.pickupZ);
      if (dist > 14.0) {
        this.emitNotice(
          `Під’їдьте ближче на паркувальне місце «П» (${Math.round(dist)} м до точки посадки).`,
          'warning',
        );
        return;
      }
      if (speedKmh >= 10) {
        this.emitNotice('Повністю зупиніться на парковці, щоб посадити пасажира!', 'warning');
        return;
      }

      this.taxiOrderPhase = 'to_dropoff';
      this.taxiActionNoticeKey = '';
      this.taxiRouteCacheKey = '';
      const pickedSpot = this.taxiWaitingSpots.find((s) => s.id === this.taxiOrder?.pickupId);
      if (pickedSpot) {
        pickedSpot.rig.root.visible = false;
        pickedSpot.ring.root.visible = false;
      }
      if (this.taxiDropoffBeacon) {
        const gy = this.getTaxiGroundY(this.taxiOrder.dropoffX, this.taxiOrder.dropoffZ);
        this.taxiDropoffBeacon.root.position.set(this.taxiOrder.dropoffX, gy, this.taxiOrder.dropoffZ);
        this.taxiDropoffBeacon.root.visible = true;
      }
      this.audio.playAlertChime(false);
      this.emitNotice(
        `Пасажир сів у таксі! Веземо на парковку: ${this.taxiOrder.dropoffLabel}`,
        'good',
      );
      this.publishTelemetry(this.input.poll(0));
      return;
    }

    if (this.taxiOrderPhase === 'to_dropoff') {
      const dist = Math.hypot(this.carX - this.taxiOrder.dropoffX, this.carZ - this.taxiOrder.dropoffZ);
      if (dist > 14.5) {
        this.emitNotice(
          `Заїдьте на парковку призначення «Ф» (${Math.round(dist)} м до місця висадки).`,
          'warning',
        );
        return;
      }
      if (speedKmh >= 10) {
        this.emitNotice('Повністю зупиніться на парковці перед висадкою пасажира!', 'warning');
        return;
      }

      const earned = this.taxiOrder.fareUah;
      this.taxiEarningsUah += earned;
      this.taxiTripsCompleted++;
      try {
        localStorage.setItem(
          'avto_trenazher_wallet_v1',
          JSON.stringify({
            totalEarnedUah: this.taxiEarningsUah,
            tripsCompleted: this.taxiTripsCompleted,
          }),
        );
      } catch {
        // Ignore storage errors
      }
      this.score = Math.min(100, this.score + 4);
      if (this.taxiDropoffBeacon) {
        this.taxiDropoffBeacon.root.visible = false;
      }

      const oldIdx = this.taxiWaitingSpots.findIndex((s) => s.id === this.taxiOrder?.pickupId);
      if (oldIdx >= 0) {
        const oldSpot = this.taxiWaitingSpots[oldIdx];
        this.taxiGroup.remove(oldSpot.rig.root, oldSpot.ring.root);
        this.disposeRigTree(oldSpot.rig.root);
        this.disposeRigTree(oldSpot.ring.root);
        this.taxiWaitingSpots.splice(oldIdx, 1);
      }
      const activeIds = new Set(this.taxiWaitingSpots.map((s) => s.id));
      const freeLocs = this.road.taxiLocations.filter(
        (l) => !activeIds.has(l.id) && l.id !== this.taxiOrder?.dropoffId,
      );
      const nextLoc =
        freeLocs[this.taxiTripsCompleted % Math.max(1, freeLocs.length)] ??
        this.road.taxiLocations[0];
      if (nextLoc) {
        this.spawnTaxiWaitingSpot(nextLoc, this.taxiOrderSeq + this.taxiTripsCompleted);
      }

      this.taxiOrderPhase = 'idle';
      this.taxiOrder = null;
      this.taxiOfferCooldown = 2.0;
      this.taxiActionNoticeKey = '';
      this.taxiRouteCacheKey = '';
      this.taxiRouteCache = [];
      this.audio.playFinishFanfare();
      this.emitNotice(
        `Пасажира висаджено на парковці! Зароблено +${earned} ₴ (всього ${this.taxiEarningsUah} ₴)`,
        'good',
      );
      this.publishTelemetry(this.input.poll(0));
    }
  }

  public setJailPose(pose: JailPose): void {
    if (!this.isJailed) return;
    this.jailPose = pose;
    setHumanPose(this.playerHumanRig, pose);
    const bed = this.world.prisonBedPos;
    if (pose === 'sitting') {
      this.charX = bed.x - 0.36;
      this.charY = bed.y - 0.44;
      this.charZ = bed.z;
      this.charHeading = Math.PI * 0.5;
      this.emitNotice('Ви сіли на тюремне ліжко', 'info');
    } else if (pose === 'lying') {
      this.charX = bed.x;
      this.charY = bed.y + 0.13;
      this.charZ = bed.z - 0.84;
      this.charHeading = 0;
      this.emitNotice('Ви лягли на ліжко в камері', 'info');
    } else {
      this.charX = bed.x - 0.96;
      this.charY = this.world.prisonCellPos.y;
      this.charZ = bed.z;
      this.charHeading = Math.PI * 0.5;
      this.emitNotice('Ви встали з ліжка', 'info');
    }
    this.playerHumanRig.root.position.set(this.charX, this.charY, this.charZ);
    this.playerHumanRig.root.rotation.y = this.charHeading + Math.PI;
    this.publishTelemetry(this.input.poll(0));
  }

  private findNearestBench(maxDist = 2.6): BenchSpot | null {
    if (this.road.trackId !== 'city_highway' || !this.isOnFoot || this.isJailed) return null;
    let best: BenchSpot | null = null;
    let bestD = maxDist;
    for (const b of this.world.benches) {
      const d = Math.hypot(this.charX - b.x, this.charZ - b.z);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  public toggleSitOnBench(): void {
    if (this.isJailed || !this.isOnFoot) return;
    if (this.isSittingOnBench) {
      const b = this.activeBenchSpot;
      this.isSittingOnBench = false;
      this.activeBenchSpot = null;
      setHumanPose(this.playerHumanRig, 'standing');
      if (b) {
        const fwdX = Math.sin(b.rotY);
        const fwdZ = Math.cos(b.rotY);
        this.charX = b.x + fwdX * 0.78;
        this.charY = b.yBase;
        this.charZ = b.z + fwdZ * 0.78;
      }
      this.playerHumanRig.root.position.set(this.charX, this.charY, this.charZ);
      this.playerHumanRig.root.rotation.y = this.charHeading + Math.PI;
      this.emitNotice('Ви встали з лавки', 'info');
      this.publishTelemetry(this.input.poll(0));
      return;
    }

    const bench = this.findNearestBench(2.6);
    if (!bench) {
      this.emitNotice('Підійдіть ближче до лавки в парку або біля будинку, щоб сісти (B)', 'warning');
      return;
    }

    const fwdX = Math.sin(bench.rotY);
    const fwdZ = Math.cos(bench.rotY);
    this.isSittingOnBench = true;
    this.activeBenchSpot = bench;
    this.charX = bench.x + fwdX * 0.08;
    this.charY = bench.yBase + 0.13;
    this.charZ = bench.z + fwdZ * 0.08;
    this.charHeading = bench.rotY + Math.PI;
    setHumanPose(this.playerHumanRig, 'sitting');
    this.playerHumanRig.root.position.set(this.charX, this.charY, this.charZ);
    this.playerHumanRig.root.rotation.y = this.charHeading + Math.PI;
    this.emitNotice(`Ви сіли: ${bench.label} (W або B — встати)`, 'good');
    this.publishTelemetry(this.input.poll(0));
  }

  public cycleJailPose(): void {
    if (this.isJailed) {
      const next: JailPose =
        this.jailPose === 'standing' ? 'sitting' : this.jailPose === 'sitting' ? 'lying' : 'standing';
      this.setJailPose(next);
      return;
    }
    if (this.isOnFoot) {
      this.toggleSitOnBench();
    }
  }

  public toggleExitCar(): void {
    if (this.isJailed) {
      this.emitNotice('Ви відбуваєте покарання в камері! Дочекайтесь завершення таймера.', 'warning');
      return;
    }
    if (this.road.trackId === 'speed_circuit' && this.racePhase === 'countdown') {
      return;
    }
    if (!this.isOnFoot) {
      if (Math.abs(this.carSpeed) > 1.8) {
        this.emitNotice('Зупиніть авто, щоб вийти!', 'warning');
        return;
      }
      this.carSpeed = 0;
      this.isOnFoot = true;
      this.isSittingOnBench = false;
      this.activeBenchSpot = null;
      setHumanPose(this.playerHumanRig, 'standing');
      const rightX = Math.cos(this.carHeading);
      const rightZ = -Math.sin(this.carHeading);
      this.charX = this.carX - rightX * 1.55;
      this.charY = this.carY;
      this.charZ = this.carZ - rightZ * 1.55;
      this.charHeading = this.carHeading;
      this.charWalkPhase = 0;
      this.playerHumanRig.root.position.set(this.charX, this.charY, this.charZ);
      this.playerHumanRig.root.rotation.y = this.charHeading + Math.PI;
      this.playerHumanRig.root.visible = true;
      animateHumanWalk(this.playerHumanRig, 0, 0);
      this.emitNotice('Ви вийшли з авто (W/A/S/D — ходити, B — лавка, V — сісти в авто)', 'info');
      this.snapCameraImmediate();
    } else {
      const dist = Math.hypot(this.charX - this.carX, this.charZ - this.carZ);
      if (dist > 4.8 || Math.abs(this.charY - this.carY) > 2.2) {
        this.emitNotice('Підійдіть ближче до свого авто, щоб сісти (V)', 'warning');
        return;
      }
      this.isOnFoot = false;
      this.isSittingOnBench = false;
      this.activeBenchSpot = null;
      setHumanPose(this.playerHumanRig, 'standing');
      this.playerHumanRig.root.visible = false;
      if (this.impoundActive) {
        this.impoundActive = false;
        this.emitNotice('Ви забрали своє авто зі Штрафмайданчика та сіли за кермо!', 'good');
      } else {
        this.emitNotice('Ви сіли за кермо авто', 'good');
      }
      this.snapCameraImmediate();
    }
    this.publishTelemetry(this.input.poll(0));
  }

  private enterPrison(reason: string, durationSec: number): void {
    const impactSpeedKmh = Math.round(Math.abs(this.carSpeed) * 3.6);
    this.carSpeed = 0;
    this.violationsCount++;
    this.score = Math.max(0, this.score - 35);
    const isPolice = /поліц/i.test(reason);
    const fineCode = /підріз/i.test(reason) ? 'ст. 122 ч.5 КУпАП' : 'ст. 286 ККУ';
    const fineTitle = isPolice
      ? `${reason} (авто на штрафмайданчик)`
      : 'Наїзд на пішохода на переході (взяття під варту)';
    this.addFine(fineCode, fineTitle, isPolice ? 8500 : 17000, 'city', impactSpeedKmh);

    this.isJailed = true;
    this.jailRemainingSec = durationSec;
    this.jailReason = reason;
    this.jailPose = 'standing';
    this.impoundActive = false;
    this.isSittingOnBench = false;
    this.activeBenchSpot = null;
    this.isOnFoot = true;
    setHumanPose(this.playerHumanRig, 'standing');

    const p = this.world.prisonCellPos;
    this.charX = p.x;
    this.charY = p.y;
    this.charZ = p.z;
    this.charHeading = 0; // Face toward iron bars (-Z)
    this.charWalkPhase = 0;
    this.playerHumanRig.root.position.set(this.charX, this.charY, this.charZ);
    this.playerHumanRig.root.rotation.y = this.charHeading + Math.PI;
    this.playerHumanRig.root.visible = true;
    animateHumanWalk(this.playerHumanRig, 0, 0);

    // Move player vehicle to the Impound Lot (Штрафмайданчик) if on city_highway
    if (this.road.trackId === 'city_highway') {
      const imp = this.world.impoundSpotPos;
      this.carX = imp.x;
      this.carY = imp.y;
      this.carZ = imp.z;
      this.carHeading = imp.heading;
      this.playerRig.root.position.set(this.carX, this.carY, this.carZ);
      this.playerRig.root.rotation.set(0, this.carHeading, 0);
    }

    this.impactShake = 1.0;
    this.audio.playBump(1.0);
    this.emitNotice(`${reason.toUpperCase()}! Тюрма на 5 хвилин!`, 'violation');
    this.snapCameraImmediate();
  }

  private releaseFromPrison(): void {
    this.isJailed = false;
    this.jailRemainingSec = 0;
    this.jailReason = '';
    this.jailPose = 'standing';
    setHumanPose(this.playerHumanRig, 'standing');

    if (this.road.trackId === 'city_highway') {
      const ex = this.world.prisonExitPos;
      const imp = this.world.impoundSpotPos;
      this.carX = imp.x;
      this.carY = imp.y;
      this.carZ = imp.z;
      this.carHeading = imp.heading;
      this.carSpeed = 0;
      this.playerRig.root.position.set(this.carX, this.carY, this.carZ);
      this.playerRig.root.rotation.set(0, this.carHeading, 0);

      this.isOnFoot = true;
      this.impoundActive = true;
      this.charX = ex.x;
      this.charY = ex.y;
      this.charZ = ex.z;
      this.charHeading = Math.PI * 0.5; // Facing West toward Штрафмайданчик
      this.charWalkPhase = 0;
      this.playerHumanRig.root.position.set(this.charX, this.charY, this.charZ);
      this.playerHumanRig.root.rotation.y = this.charHeading + Math.PI;
      this.playerHumanRig.root.visible = true;
      animateHumanWalk(this.playerHumanRig, 0, 0);
      this.snapCameraImmediate();
      this.emitNotice(
        'Вас випустили з в’язниці! Ідіть пішки на Штрафмайданчик за своїм авто (V біля машини).',
        'good',
      );
    } else {
      this.isOnFoot = false;
      this.playerHumanRig.root.visible = false;
      this.resetPlayerCar(false);
      this.emitNotice('Термін ув\'язнення завершено — вас звільнено до авто!', 'good');
    }
  }

  public resetPlayerCar(archivePrevious = true): void {
    if (this.isJailed && archivePrevious) {
      this.emitNotice('Неможливо виїхати на старт під час відбування строку в тюрмі!', 'warning');
      return;
    }
    this.isJailed = false;
    this.jailRemainingSec = 0;
    this.jailReason = '';
    this.jailPose = 'standing';
    this.impoundActive = false;
    this.isSittingOnBench = false;
    this.activeBenchSpot = null;
    this.isOnFoot = false;
    if (this.playerHumanRig) {
      setHumanPose(this.playerHumanRig, 'standing');
      this.playerHumanRig.root.visible = false;
    }

    if (archivePrevious) {
      this.archiveCurrentSession();
    }

    // Clear all current fines & session counters for a fresh start
    this.fines = [];
    this.totalFinesUah = 0;
    this.violationsCount = 0;
    this.score = 100;
    this.cleanStreakSec = 0;
    this.distanceMeters = 0;
    this.driveActiveSec = 0;
    this.sessionStartedAt = Date.now();
    this.sessionTopSpeedKmh = 0;
    this.speedViolationTimer = 0;
    this.speedNoticeCooldown = 0;
    this.oncomingNoticeCooldown = 0;
    this.tailgateCooldown = 0;
    this.collisionCooldown = 0;
    this.grassViolationCooldown = 0;
    this.passedStopLines.clear();
    this.rewardedStops.clear();
    this.passedSecStopLines.clear();
    this.rewardedSecStops.clear();
    this.taxiRouteCacheKey = '';
    this.prevRailStopDelta = undefined;
    this.rewardedRailStop = false;
    this.rewardedParkingZones.clear();

    const garageZone = this.road.parkingZones.find((z) => z.id === 'house_garage');
    const startS = garageZone ? this.road.wrapS(garageZone.centerS + 5.0) : this.road.playerStartS;
    const startD = garageZone
      ? 16.6
      : this.road.trackId === 'speed_circuit'
        ? this.trackRaceMode === 'race_3'
          ? 4.2
          : 0.0
        : OUTER_LANE_OFFSET;
    const sample = this.road.getSampleAtS(startS);
    const pos = sample.pos.clone().addScaledVector(sample.right, startD);
    const fwd = garageZone ? sample.right.clone().negate() : sample.tangent;

    this.carX = pos.x;
    this.carY = pos.y + 0.1;
    this.carZ = pos.z;
    this.carHeading = Math.atan2(-fwd.x, -fwd.z);
    this.carSpeed = 0;
    this.currentS = startS;
    this.currentD = startD;
    this.prevTrackD = null;
    this.prevTrackS = null;
    this.turnOriginD = null;
    this.doubleLineStraddleTimer = 0;
    this.doubleSolidCooldown = 0;
    this.wrongLaneTurnCooldown = 0;
    this.oncomingViolationTimer = 0;
    this.gearIndex = 1;
    this.prevGearIndex = 1;
    this.pdkShiftTimer = 0;
    this.rpm = this.currentSpec.idleRpm;
    this.bodyRoll = 0;
    this.bodyPitch = 0;
    this.bodyBounce = 0;
    this.activeWingRatio = 0;
    this.airbrakeActive = false;
    this.aeroFlapsRatio = 0;
    this.downforceKg = 0;
    this.isDrifting = false;
    this.driftSlipAngle = 0;
    this.driftSlipIntensity = 0;
    this.doorsOpen = false;
    this.doorAnimRatio = 0;
    this.visualSteer = 0;
    this.steerKickOffset = 0;
    this.steerKickVel = 0;
    this.impactShake = 0;
    this.brakeReleasedSinceStop = false;

    // Reset race / time-trial state & line up rival sports cars on the grid
    this.prevRacePlayerS = startS;
    this.playerRaceMeters = 0;
    this.playerFinished = false;
    this.playerFinishTimeSec = null;
    this.playerFinishPlace = null;
    this.finishedOrderCount = 0;
    this.raceElapsedSec = 0;

    if (this.road.trackId === 'speed_circuit') {
      this.racePhase = 'countdown';
      this.raceCountdownTimer = 3.25;
      this.raceGoBannerTimer = 0;
      this.raceLastBeep = 4;

      const gridLaneSlots = [0.0, -4.2];
      let rivalIdx = 0;
      for (const a of this.trafficAgents) {
        if (!a.isRival) continue;
        const slotD = gridLaneSlots[rivalIdx % gridLaneSlots.length];
        rivalIdx++;
        a.s = startS;
        a.baseD = slotD;
        a.d = slotD;
        a.speed = 0;
        a.hitPauseTimer = 0;
        a.racerLapMeters = 0;
        a.raceFinished = false;
        a.raceFinishTimeSec = null;
        a.raceFinishPlace = null;
        const rPos = sample.pos.clone().addScaledVector(sample.right, slotD);
        const rHead = Math.atan2(-sample.tangent.x, -sample.tangent.z);
        a.x = rPos.x;
        a.y = rPos.y + 0.1;
        a.z = rPos.z;
        a.heading = rHead;
        a.rig.root.position.set(a.x, a.y, a.z);
        a.rig.root.rotation.set(0, rHead, 0);
      }
    } else {
      this.racePhase = 'idle';
      this.raceCountdownTimer = 0;
      this.raceGoBannerTimer = 0;
      this.raceLastBeep = 4;
    }

    this.playerRig.root.position.set(this.carX, this.carY, this.carZ);
    this.playerRig.root.rotation.set(0, this.carHeading, 0);
    this.clearTrafficAroundPlayer(36, 52);
    this.snapCameraImmediate();
    this.publishTelemetry(this.input.poll(0));
  }

  public setPaused(paused: boolean): void {
    const wasPaused = this.paused;
    this.paused = paused;
    if (paused) {
      this.audio.update(this.currentSpec.idleRpm, 0, 0, false, 0, this.currentSpec.redlineRpm);
    } else if (wasPaused) {
      this.clearTrafficAroundPlayer(34, 48);
    }
  }

  public setHudActive(active: boolean): void {
    this.hudActive = active;
  }

  public setMirrorsEnabled(enabled: boolean): void {
    this.mirrorsEnabled = enabled;
    this.onMirrorsChange?.(enabled);
  }

  private disposeRigTree(rigRoot: THREE.Object3D): void {
    rigRoot.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m) continue;
          for (const val of Object.values(m)) {
            if (val instanceof THREE.Texture && !val.userData?.shared) {
              val.dispose();
            }
          }
          m.dispose();
        }
      }
    });
  }

  private swapPlayerRig(nextRig: PlayerVehicleRig): void {
    if (!this.scene) return;
    if (this.playerRig) {
      const oldRoot = this.playerRig.root;
      this.scene.remove(oldRoot);
      this.disposeRigTree(oldRoot);
    }
    this.playerRig = nextRig;
    this.playerRig.root.position.set(this.carX, this.carY, this.carZ);
    this.playerRig.root.rotation.set(0, this.carHeading, 0);
    this.scene.add(this.playerRig.root);
    this.setHeadlights(this.headlights);
    this.playerRig.setCockpitViewMode?.(this.lastCockpitModeActive);
    if (this.playerRig.setDoorsRatio) {
      this.playerRig.setDoorsRatio(this.doorAnimRatio);
    } else {
      this.playerRig.doorLeftPivot.rotation.y = -this.doorAnimRatio * 1.02;
      this.playerRig.doorRightPivot.rotation.y = this.doorAnimRatio * 1.02;
    }
  }

  public setCarCustomization(custom: CarCustomization): void {
    const prevUrl = this.carCustomization.customModelUrl;
    const prevRot = this.carCustomization.customModelRotateY ?? 0;
    this.carCustomization = { ...custom };
    this.currentSpec = getVehiclePhysicsSpec(custom.model);
    if (!this.scene || !this.playerRig) return;

    if (
      custom.customModelUrl &&
      prevUrl === custom.customModelUrl &&
      this.playerRig.updateCustomTransform
    ) {
      this.playerRig.updateCustomTransform(custom);
      this.playerRig.setCockpitViewMode?.(this.lastCockpitModeActive);
      this.playerRig.setDoorsRatio?.(this.doorAnimRatio);
      if (prevRot !== (custom.customModelRotateY ?? 0)) {
        const deg = Math.round(((custom.customModelRotateY ?? 0) * 180) / Math.PI) % 360;
        this.emitNotice(`Модель повернуто на ${deg}°`, 'good');
      }
      return;
    }

    const seq = ++this.modelLoadSeq;

    if (custom.customModelUrl) {
      const label = custom.customModelName || '3D-модель';
      this.emitNotice(`Завантаження моделі ${label}...`, 'info');
      void loadCustomGlbVehicle(custom.customModelUrl, custom)
        .then((rig) => {
          if (!this.running || seq !== this.modelLoadSeq) {
            this.disposeRigTree(rig.root);
            return;
          }
          this.swapPlayerRig(rig);
          this.emitNotice(`3D-модель завантажено: ${label}`, 'good');
        })
        .catch(() => {
          if (!this.running || seq !== this.modelLoadSeq) return;
          this.emitNotice('Не вдалося завантажити .glb/.gltf файл. Перевірте формат.', 'warning');
        });
      return;
    }

    const nextRig = createPlayerVehicle(this.carCustomization);
    this.swapPlayerRig(nextRig);
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.renderer.domElement.style.touchAction = mode === 'orbit' ? 'none' : 'auto';
    if (mode !== 'orbit') {
      this.orbitAutoRotate = false;
      this.isDraggingOrbit = false;
    }
    this.onCameraChange?.(mode);
  }

  public setOrbitAutoRotate(enabled: boolean): void {
    this.orbitAutoRotate = enabled;
  }

  public setOrbitViewPreset(preset: 'front34' | 'front' | 'side' | 'rear' | 'top'): void {
    this.orbitAutoRotate = false;
    if (preset === 'front') {
      this.orbitYaw = 0;
      this.orbitPitch = 0.16;
      this.orbitDistance = 5.0;
    } else if (preset === 'side') {
      this.orbitYaw = Math.PI * 0.5;
      this.orbitPitch = 0.15;
      this.orbitDistance = 5.4;
    } else if (preset === 'rear') {
      this.orbitYaw = Math.PI;
      this.orbitPitch = 0.18;
      this.orbitDistance = 5.0;
    } else if (preset === 'top') {
      this.orbitYaw = Math.PI * 0.25;
      this.orbitPitch = 1.05;
      this.orbitDistance = 6.2;
    } else {
      this.orbitYaw = Math.PI * 0.24;
      this.orbitPitch = 0.24;
      this.orbitDistance = 5.3;
    }
  }

  public zoomOrbit(delta: number): void {
    this.orbitDistance = THREE.MathUtils.clamp(this.orbitDistance + delta, 2.8, 11.5);
  }

  public setTimeOfDay(tod: TimeOfDay): void {
    this.timeOfDay = tod;
    this.world.setTimeOfDay(tod);
    this.setHeadlights(tod === 'night' ? true : this.headlights);
  }

  public setTransmission(_mode: TransmissionMode): void {
    // Automatic transmission only
    this.transmission = 'auto';
  }

  public setTractionControl(enabled: boolean): void {
    this.tcEnabled = enabled;
    this.emitNotice(
      enabled
        ? 'Трекшн-контроль (TC) увімкнено — стабільне зчеплення'
        : 'Трекшн-контроль (TC) вимкнено — режим Drift активний',
      enabled ? 'info' : 'warning',
    );
  }

  public setAbsEnabled(enabled: boolean): void {
    this.absEnabled = enabled;
    this.emitNotice(enabled ? 'ABS увімкнено' : 'ABS вимкнено', 'info');
  }

  public toggleDoors(): void {
    if (this.playerRig?.hasDoors === false) {
      this.emitNotice('У цій 3D-моделі немає окремих дверей або анімації відкривання', 'warning');
      return;
    }
    if (!this.doorsOpen && Math.abs(this.carSpeed) * 3.6 > 8) {
      this.emitNotice('Зупиніться, щоб відчинити двері', 'warning');
      return;
    }
    this.doorsOpen = !this.doorsOpen;
    this.emitNotice(this.doorsOpen ? 'Двері відчинено' : 'Двері зачинено', 'info');
  }

  public getPhysicsSpec(): VehiclePhysicsSpec {
    return this.currentSpec;
  }

  public setHeadlights(on: boolean): void {
    this.headlights = on;
    const isNight = this.timeOfDay === 'night';
    const isSunset = this.timeOfDay === 'sunset';
    const mainIntensity = on ? (isNight ? 125 : isSunset ? 42 : 12) : 0;
    const highBeamIntensity = on ? (isNight ? 190 : isSunset ? 55 : 14) : 0;
    const nearFillIntensity = on ? (isNight ? 20 : isSunset ? 7 : 2) : 0;

    this.playerRig.headlightLeft.intensity = mainIntensity;
    this.playerRig.headlightRight.intensity = mainIntensity;
    this.playerRig.headlightHighBeam.intensity = highBeamIntensity;
    this.playerRig.headlightNearFill.intensity = nearFillIntensity;
    this.playerRig.headlightBeamGroup.visible = on && (isNight || isSunset);
    this.playerRig.headlightBeamMat.opacity = isNight ? 0.085 : 0.025;
    this.playerRig.headlightLenses.emissiveIntensity = on ? (isNight ? 3.8 : 2.6) : 0.4;
    this.playerRig.drlMat.emissiveIntensity = on || isNight ? 2.6 : 1.45;
  }

  public toggleLeftBlinker(): void {
    this.leftBlinker = !this.leftBlinker;
    if (this.leftBlinker) this.rightBlinker = false;
    this.blinkerTimer = 0;
    this.blinkerPhaseOn = this.leftBlinker;
    if (this.leftBlinker) this.audio.playBlinkerTick(true);
  }

  public toggleRightBlinker(): void {
    this.rightBlinker = !this.rightBlinker;
    if (this.rightBlinker) this.leftBlinker = false;
    this.blinkerTimer = 0;
    this.blinkerPhaseOn = this.rightBlinker;
    if (this.rightBlinker) this.audio.playBlinkerTick(true);
  }

  public clearFines(): void {
    this.fines = [];
    this.totalFinesUah = 0;
    this.violationsCount = 0;
    this.score = 100;
    this.cleanStreakSec = 0;
    this.speedViolationTimer = 0;
    this.oncomingViolationTimer = 0;
    this.doubleLineStraddleTimer = 0;
    this.emitNotice('Табло штрафів очищено — чистий старт', 'good');
  }

  private formatDriveTime(): string {
    const total = Math.floor(this.driveActiveSec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  private addFine(
    code: string,
    title: string,
    amountUah: number,
    zone: ZoneType,
    speedKmh: number,
  ): void {
    const rec: TrafficFineRecord = {
      id: this.fineIdSeq++,
      code,
      title,
      amountUah,
      zone,
      speedKmh: Math.round(speedKmh),
      timeLabel: this.formatDriveTime(),
    };
    this.fines = [rec, ...this.fines].slice(0, 40);
    this.totalFinesUah += amountUah;
  }

  private triggerImpactFeedback(
    impactSpeed: number,
    sideSign: number,
    zone: ZoneType,
    reason: string,
    fineCode: string,
    fineAmount: number,
    scorePenalty: number,
  ): void {
    const absImp = Math.abs(impactSpeed);
    const speedKmh = absImp * 3.6;

    // Immediate hard stop + physical heading kick from off-center collision
    this.carSpeed = 0;
    const sgn = sideSign || 1;
    this.carHeading += sgn * Math.min(0.16, 0.03 + absImp * 0.006);
    this.bodyPitch = THREE.MathUtils.clamp(-0.08 * Math.sign(impactSpeed || 1), -0.09, 0.09);

    // Strong steering rack kickback impulse (visibly jerks cockpit wheel & triggers hardware FFB)
    const kickStrength = 18 + Math.min(26, absImp * 1.6);
    this.steerKickVel += sgn * kickStrength;
    this.impactShake = Math.min(1.0, 0.45 + absImp * 0.055);
    this.lastImpactAt = Date.now();

    const rumbleLevel = Math.min(1, 0.55 + absImp * 0.045);
    this.input.triggerForceFeedback(rumbleLevel, rumbleLevel * 0.9, 360, sgn);
    this.audio.playBump(rumbleLevel);

    if (this.collisionCooldown <= 0 && speedKmh > 4) {
      this.collisionCooldown = 2.0;
      this.violationsCount++;
      this.score = Math.max(0, this.score - scorePenalty);
      this.cleanStreakSec = 0;
      this.addFine(fineCode, reason, fineAmount, zone, speedKmh);
      this.emitNotice(`${reason} · Штраф ${fineAmount} ₴`, 'violation');
    }
  }

  private emitNotice(message: string, severity: InstructorNotice['severity']): void {
    this.onNotice({
      id: this.noticeIdSeq++,
      message,
      severity,
      timestamp: Date.now(),
    });
    if (severity === 'violation') {
      this.audio.playAlertChime(true);
    } else if (severity === 'good') {
      this.audio.playAlertChime(false);
    }
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (!this.running) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.ALREADY_SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (!this.running) return;
    const rawDelta = this.clock.getDelta();
    const totalDt = Math.min(rawDelta, 0.2);
    const subSteps = Math.max(1, Math.min(6, Math.ceil(totalDt / 0.033)));
    const subDt = totalDt / subSteps;

    for (let s = 0; s < subSteps; s++) {
      this.stepSimulation(subDt);
    }
    this.renderFrame();

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private renderFrame(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const showMirrors =
      this.mirrorsEnabled && this.hudActive && !this.paused && !this.isOnFoot && !this.isJailed;

    if (showMirrors) {
      const fwdX = -Math.sin(this.carHeading);
      const fwdZ = -Math.cos(this.carHeading);
      const rightX = Math.cos(this.carHeading);
      const rightZ = -Math.sin(this.carHeading);
      const wideScreen = w >= 1200;

      this.mirrorFrameCounter++;
      const renderCenter = !this.isSoftwareGl
        ? this.mirrorFrameCounter % 2 === 0
        : this.mirrorFrameCounter % 3 === 0;
      const renderLeft = !this.isSoftwareGl
        ? this.mirrorFrameCounter % 4 === 1
        : this.mirrorFrameCounter % 6 === 1;
      const renderRight = !this.isSoftwareGl
        ? this.mirrorFrameCounter % 4 === 3
        : this.mirrorFrameCounter % 6 === 4;

      const eyeY = this.playerRig.cockpitEyeY ?? 1.18;
      const sideW = Math.max(1.12, this.playerRig.chassisWidth * 0.56);

      if (renderCenter) {
        this.mirrorCenterCam.position.set(
          this.carX - fwdX * (this.playerRig.chassisLength * 0.35),
          this.carY + eyeY + 0.38,
          this.carZ - fwdZ * (this.playerRig.chassisLength * 0.35),
        );
        this.mirrorCenterCam.lookAt(
          this.carX - fwdX * 48,
          this.carY + eyeY - 0.12,
          this.carZ - fwdZ * 48,
        );
        this.renderer.setRenderTarget(this.mirrorCenterRT);
        this.renderer.clear();
        this.renderer.render(this.scene, this.mirrorCenterCam);
      }

      if (wideScreen && renderLeft) {
        this.mirrorLeftCam.position.set(
          this.carX - rightX * sideW - fwdX * 0.35,
          this.carY + eyeY - 0.16,
          this.carZ - rightZ * sideW - fwdZ * 0.35,
        );
        this.mirrorLeftCam.lookAt(
          this.carX - rightX * 4.8 - fwdX * 36,
          this.carY + eyeY - 0.3,
          this.carZ - rightZ * 4.8 - fwdZ * 36,
        );
        this.renderer.setRenderTarget(this.mirrorLeftRT);
        this.renderer.clear();
        this.renderer.render(this.scene, this.mirrorLeftCam);
      }

      if (wideScreen && renderRight) {
        this.mirrorRightCam.position.set(
          this.carX + rightX * sideW - fwdX * 0.35,
          this.carY + eyeY - 0.16,
          this.carZ + rightZ * sideW - fwdZ * 0.35,
        );
        this.mirrorRightCam.lookAt(
          this.carX + rightX * 4.8 - fwdX * 36,
          this.carY + eyeY - 0.3,
          this.carZ + rightZ * 4.8 - fwdZ * 36,
        );
        this.renderer.setRenderTarget(this.mirrorRightRT);
        this.renderer.clear();
        this.renderer.render(this.scene, this.mirrorRightCam);
      }

      this.renderer.setRenderTarget(null);
    }

    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, w, h);
    this.renderer.render(this.scene, this.camera);

    // Blit enlarged rearview mirrors matching CockpitHud bezels
    if (showMirrors) {
      this.renderer.autoClear = false;
      this.renderer.setScissorTest(true);

      const blitMirror = (
        rt: THREE.WebGLRenderTarget,
        cssX: number,
        cssTop: number,
        cssW: number,
        cssH: number,
      ) => {
        const glY = h - cssTop - cssH;
        this.renderer.setViewport(cssX, glY, cssW, cssH);
        this.renderer.setScissor(cssX, glY, cssW, cssH);
        this.mirrorBlitMat.map = rt.texture;
        this.renderer.clearDepth();
        this.renderer.render(this.mirrorBlitScene, this.mirrorBlitCam);
      };

      if (w >= 1200) {
        const centerW = 312;
        const centerH = 98;
        const sideW = 156;
        const sideH = 84;
        const centerX = Math.round((w - centerW) * 0.5);
        blitMirror(this.mirrorLeftRT, centerX - sideW - 10, 21, sideW, sideH);
        blitMirror(this.mirrorCenterRT, centerX, 14, centerW, centerH);
        blitMirror(this.mirrorRightRT, centerX + centerW + 10, 21, sideW, sideH);
      } else {
        const centerW = 272;
        const centerH = 86;
        const centerX = Math.round((w - centerW) * 0.5);
        blitMirror(this.mirrorCenterRT, centerX, 14, centerW, centerH);
      }

      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, w, h);
      this.renderer.autoClear = true;
    }
  }

  private stepSimulation(dt: number): void {
    this.elapsedSimSec += dt;
    this.road.updateTrafficLights(this.elapsedSimSec);
    this.road.updateRailwayCrossing(this.elapsedSimSec);
    this.world.updateTrafficLightMeshes();
    this.world.updateRailwayMeshes();

    this.updateTraffic(dt);

    const inputState = this.input.poll(dt);
    const events = this.input.consumeEvents();

    if (!this.paused) {
      this.world.updatePedestrians(dt);
      this.updateTaxiCareer(dt);

      if (this.isJailed) {
        this.jailRemainingSec = Math.max(0, this.jailRemainingSec - dt);
        if (this.jailRemainingSec <= 0) {
          this.releaseFromPrison();
        }
      }

      if (events.toggleLeftBlinker) this.toggleLeftBlinker();
      if (events.toggleRightBlinker) this.toggleRightBlinker();
      if (events.toggleHeadlights) this.setHeadlights(!this.headlights);
      if (events.toggleFullscreen) {
        this.onToggleFullscreen?.();
      }
      if (events.toggleMirrors) {
        const nextMirrors = !this.mirrorsEnabled;
        this.setMirrorsEnabled(nextMirrors);
        this.emitNotice(
          nextMirrors ? 'Дзеркала заднього виду увімкнено' : 'Дзеркала заднього виду вимкнено',
          'info',
        );
      }
      if (events.setCamera) {
        this.setCameraMode(events.setCamera);
      } else if (events.cycleCamera) {
        const order: CameraMode[] = ['cockpit', 'bumper', 'hood', 'chase', 'orbit', 'topdown'];
        const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
        this.setCameraMode(next);
      }
      if (events.cycleTimeOfDay) {
        const order: TimeOfDay[] = ['day', 'sunset', 'night'];
        const nextTod = order[(order.indexOf(this.timeOfDay) + 1) % order.length];
        this.setTimeOfDay(nextTod);
        this.onTimeOfDayChange?.(nextTod);
      }
      if (events.toggleTransmission) {
        this.setTransmission('auto');
        this.onTransmissionChange?.('auto');
      }
      if (events.toggleTractionControl) {
        this.setTractionControl(!this.tcEnabled);
      }
      if (events.toggleDoors) {
        this.toggleDoors();
      }
      if (events.toggleExitCar) {
        this.toggleExitCar();
      }
      if (events.cycleJailPose) {
        this.cycleJailPose();
      }
      if (events.acceptTaxiOrder) {
        this.acceptTaxiOrder();
      }
      if (events.declineTaxiOrder) {
        this.declineTaxiOrder();
      }
      if (events.toggleTaxiAction) {
        this.triggerTaxiAction();
      }
      if (events.toggleMute) {
        this.onToggleMute?.();
      }
      if (events.resetCar) {
        if (this.isJailed) {
          this.emitNotice('Неможливо повернутись на старт під час відбування строку в тюрмі!', 'warning');
        } else {
          this.resetPlayerCar(true);
          this.emitNotice(
            this.road.trackId === 'speed_circuit'
              ? 'Старт треку — табло штрафів очищено та збережено в історію'
              : 'Авто на старті — штрафи очищено та збережено в історію',
            'good',
          );
        }
      }

      if (!this.isOnFoot) {
        // Automatic transmission with D (1..8) / R (0) selector
        if (events.gearDown && this.gearIndex >= 1) {
          if (this.carSpeed < 1.8) {
            this.gearIndex = 0;
            this.emitNotice('Увімкнено задній хід (R) — натисніть газ для руху назад', 'info');
          } else {
            this.emitNotice('Зупиніться, щоб увімкнути задній хід (R)', 'warning');
          }
        } else if (events.gearUp && this.gearIndex === 0) {
          if (this.carSpeed > -1.8) {
            this.gearIndex = 1;
            this.brakeReleasedSinceStop = false;
            this.emitNotice('Увімкнено передній хід (D)', 'info');
          } else {
            this.emitNotice('Пригальмуйте перед перемиканням уперед (D)', 'warning');
          }
        }

        this.driveActiveSec += dt;

        if (this.road.trackId === 'speed_circuit') {
          if (this.racePhase === 'countdown') {
            this.raceCountdownTimer -= dt;
            const step = Math.ceil(Math.max(0, this.raceCountdownTimer));
            if (step < this.raceLastBeep && step >= 1 && step <= 3) {
              this.raceLastBeep = step;
              this.audio.playCountdownBeep(false);
            }
            if (this.raceCountdownTimer <= 0) {
              this.raceCountdownTimer = 0;
              this.racePhase = 'racing';
              this.raceGoBannerTimer = 1.25;
              this.audio.playCountdownBeep(true);
              this.emitNotice(
                this.trackRaceMode === 'race_3'
                  ? 'СТАРТ! Гонка 3 спорткарів розпочалась!'
                  : 'СТАРТ! Відлік часу пішов!',
                'good',
              );
            }
          } else if (this.racePhase === 'racing' || this.racePhase === 'finished') {
            this.raceElapsedSec += dt;
            if (this.raceGoBannerTimer > 0) {
              this.raceGoBannerTimer = Math.max(0, this.raceGoBannerTimer - dt);
            }
          }
        }

        this.updatePlayerPhysics(
          dt,
          inputState.steer,
          inputState.throttle,
          inputState.brake,
          inputState.handbrake,
        );

        if (this.road.trackId === 'speed_circuit') {
          const ds = this.road.signedDeltaS(this.prevRacePlayerS, this.currentS);
          if (Math.abs(ds) < 120 && this.racePhase !== 'countdown') {
            this.playerRaceMeters += ds;
          }
          this.prevRacePlayerS = this.currentS;

          const raceTargetMeters = this.road.totalLength + 4.8;
          if (
            this.racePhase === 'racing' &&
            !this.playerFinished &&
            this.playerRaceMeters >= raceTargetMeters
          ) {
            this.playerFinished = true;
            this.playerFinishTimeSec = this.raceElapsedSec;
            this.finishedOrderCount++;
            this.playerFinishPlace = Math.min(3, this.finishedOrderCount) as 1 | 2 | 3;
            this.racePhase = 'finished';
            this.audio.playFinishFanfare();

            const m = Math.floor(this.playerFinishTimeSec / 60);
            const s = (this.playerFinishTimeSec % 60).toFixed(2).padStart(5, '0');
            const timeStr = `${String(m).padStart(2, '0')}:${s}`;

            if (this.trackRaceMode === 'solo_time') {
              const isBest =
                this.bestSoloLapSec === null || this.playerFinishTimeSec < this.bestSoloLapSec;
              if (isBest) {
                this.bestSoloLapSec = this.playerFinishTimeSec;
              }
              this.emitNotice(
                isBest
                  ? `Фініш! Новий рекорд кола: ${timeStr}`
                  : `Фініш! Час кола: ${timeStr}`,
                'good',
              );
            } else {
              this.emitNotice(
                `Фініш! Ваше місце: ${this.playerFinishPlace}-е · Час ${timeStr}`,
                this.playerFinishPlace === 1 ? 'good' : 'info',
              );
            }
          }
        }

        this.sessionTopSpeedKmh = Math.max(
          this.sessionTopSpeedKmh,
          Math.round(Math.abs(this.carSpeed) * 3.6),
        );
        this.updateVfxPools(dt);
        this.updateBlinkers(dt);
        this.evaluateDrivingRules(dt);
        this.audio.update(
          this.rpm,
          inputState.throttle,
          Math.abs(this.carSpeed) * 3.6,
          inputState.horn,
          this.driftSlipIntensity,
          this.currentSpec.redlineRpm,
        );

        const speedKmhNow = Math.abs(this.carSpeed) * 3.6;
        const onCurbShoulder =
          Math.abs(this.currentD) > ROAD_HALF_WIDTH - 0.12 &&
          Math.abs(this.currentD) < ROAD_HALF_WIDTH + 0.55;
        this.input.updateForceFeedback(dt, {
          speedKmh: speedKmhNow,
          steerInput: this.visualSteer,
          driftIntensity: this.driftSlipIntensity,
          lateralLoad: THREE.MathUtils.clamp((this.carSpeed / 26) * this.visualSteer, -1, 1),
          onRoughSurface: onCurbShoulder || this.impactShake > 0.08,
          absActive: this.absEnabled && inputState.brake > 0.72 && speedKmhNow > 18,
          paused: false,
        });
      } else {
        this.updateCharacterPhysics(dt, inputState.steer, inputState.throttle, inputState.brake);
        this.updateBlinkers(dt);
        this.audio.update(this.currentSpec.idleRpm, 0, 0, false, 0, this.currentSpec.redlineRpm);
        this.input.stopForceFeedback();
      }
    } else {
      this.updateBlinkers(dt);
      this.input.stopForceFeedback();
    }

    this.doorAnimRatio = THREE.MathUtils.damp(this.doorAnimRatio, this.doorsOpen ? 1 : 0, 7.5, dt);
    if (this.playerRig.setDoorsRatio) {
      this.playerRig.setDoorsRatio(this.doorAnimRatio);
    } else {
      this.playerRig.doorLeftPivot.rotation.y = -this.doorAnimRatio * 1.02;
      this.playerRig.doorRightPivot.rotation.y = this.doorAnimRatio * 1.02;
    }

    this.updateCamera(dt, inputState.steer);
    this.syncSunShadowToPlayer();

    this.telemetryAccum += dt;
    if (this.telemetryAccum >= 0.06) {
      this.telemetryAccum = 0;
      this.publishTelemetry(inputState);
    }
  }

  private updatePlayerPhysics(
    dt: number,
    steerInput: number,
    throttleInput: number,
    brakeInput: number,
    handbrake: boolean,
  ): void {
    const spec = this.currentSpec;
    const absSpeed = Math.abs(this.carSpeed);
    const speedKmh = absSpeed * 3.6;
    const wheelR = this.playerRig.wheelRadius || 0.345;

    // Holding car stationary during race start countdown while allowing launch RPM revving
    if (this.road.trackId === 'speed_circuit' && this.racePhase === 'countdown') {
      this.carSpeed = 0;
      const revTarget = THREE.MathUtils.clamp(
        spec.idleRpm + throttleInput * 4600,
        spec.idleRpm,
        spec.redlineRpm * 0.85,
      );
      this.rpm = THREE.MathUtils.damp(this.rpm, revTarget, 12, dt);
      this.visualSteer = THREE.MathUtils.damp(this.visualSteer, steerInput, 12, dt);
      const frontAngle = -this.visualSteer * 0.45;
      this.playerRig.frontLeftPivot.rotation.y = frontAngle;
      this.playerRig.frontRightPivot.rotation.y = frontAngle;
      const maxWheelRad = THREE.MathUtils.degToRad(this.input.config.steerMaxAngleDeg * 0.5);
      this.playerRig.steeringWheel.rotation.z = -this.visualSteer * maxWheelRad;
      this.playerRig.brakeLights.emissiveIntensity = brakeInput > 0.08 || handbrake ? 2.45 : 0.45;
      return;
    }

    // Throttle ALWAYS drives (forward in D 1..8, reverse in R). Brake ALWAYS slows/stops.
    const effectiveThrottle = throttleInput;
    const effectiveBrake = brakeInput;

    const maxSpeedKmhCfg = THREE.MathUtils.clamp(this.input.config.maxSpeedKmh || 140, 40, 310);
    const effectiveMaxSpeedKmh = this.road.unlimitedSpeed
      ? Math.max(maxSpeedKmhCfg, 260)
      : maxSpeedKmhCfg;
    const maxSpeedMs = effectiveMaxSpeedKmh / 3.6;

    // PDK / Automatic gearbox shifting across spec.gearRatios (8-speed PDK on GTS-911!)
    if (this.pdkShiftTimer > 0) {
      this.pdkShiftTimer = Math.max(0, this.pdkShiftTimer - dt);
    }

    const totalGears = spec.gearRatios.length;
    if (this.gearIndex >= 1) {
      const wheelRpm = (absSpeed / (2 * Math.PI * wheelR)) * 60;
      const currRatio = spec.gearRatios[Math.min(this.gearIndex - 1, totalGears - 1)] ?? 1;
      const currEngineRpm = wheelRpm * currRatio * spec.finalDrive;

      const upshiftRpm = THREE.MathUtils.lerp(
        spec.redlineRpm * 0.45,
        spec.redlineRpm * 0.92,
        effectiveThrottle,
      );
      const downshiftRpm = THREE.MathUtils.lerp(
        spec.idleRpm * 1.45,
        spec.redlineRpm * 0.48,
        effectiveThrottle,
      );

      this.prevGearIndex = this.gearIndex;
      if (currEngineRpm > upshiftRpm && this.gearIndex < totalGears && this.pdkShiftTimer <= 0) {
        this.gearIndex++;
        this.pdkShiftTimer = spec.shiftTimeSec;
        if (effectiveThrottle > 0.45 && currEngineRpm > 4200) {
          this.audio.playShiftPop(effectiveThrottle);
          this.spawnExhaustFlame(this.playerRig.exhaustSocketL);
          this.spawnExhaustFlame(this.playerRig.exhaustSocketR);
        }
      } else if (currEngineRpm < downshiftRpm && this.gearIndex > 1 && this.pdkShiftTimer <= 0) {
        this.gearIndex--;
        this.pdkShiftTimer = spec.shiftTimeSec;
      }
    }

    // Active Aero & Dynamic Downforce (up to 150 kg at 250 km/h on GTS-911)
    this.airbrakeActive =
      spec.airbrakeEnabled && speedKmh > 85 && (effectiveBrake > 0.2 || handbrake);
    let targetWing = 0;
    if (spec.hasActiveAero) {
      if (this.airbrakeActive || speedKmh >= spec.wingDeploySpeedKmh) {
        targetWing = 1;
      } else if (speedKmh > spec.wingDeploySpeedKmh * 0.8) {
        targetWing =
          (speedKmh - spec.wingDeploySpeedKmh * 0.8) / (spec.wingDeploySpeedKmh * 0.2);
      }
    }
    this.activeWingRatio = THREE.MathUtils.damp(this.activeWingRatio, targetWing, 7, dt);

    const wingLiftBonus = 1 + this.activeWingRatio * 0.35 + (this.airbrakeActive ? 0.28 : 0);
    this.downforceKg =
      spec.downforceMaxKgAt250 * Math.pow(speedKmh / 250, 2) * wingLiftBonus;
    const gripFactor =
      ((spec.tireFrictionFront + spec.tireFrictionRear) * 0.5) *
      (1 + this.downforceKg / Math.max(800, spec.massKg));

    // Engine torque curve + PDK power delivery
    const activeRatio =
      this.gearIndex === 0
        ? Math.abs(spec.reverseRatio)
        : (spec.gearRatios[Math.min(this.gearIndex - 1, totalGears - 1)] ?? 1);
    const rpmNorm = THREE.MathUtils.clamp(
      (this.rpm - spec.idleRpm) / Math.max(1000, spec.redlineRpm - spec.idleRpm),
      0,
      1,
    );
    const torqueCurve = 0.72 + Math.sin(rpmNorm * Math.PI * 0.82) * 0.28;
    const shiftCut = this.pdkShiftTimer > 0 ? 0.35 : 1.0;

    // Normalized powertrain thrust scaled with realistic torque/mass ratio
    const wheelForceAccel =
      ((spec.maxTorqueNm * torqueCurve * activeRatio * spec.finalDrive * 0.36) /
        (wheelR * spec.massKg)) *
      shiftCut;

    let accel = 0;
    if (this.gearIndex === 0) {
      // Reverse gear (R): Gas accelerates backward, Brake decelerates toward stop
      if (effectiveThrottle > 0.015) {
        const targetRevMs = -Math.pow(effectiveThrottle, 0.85) * 11.0;
        if (this.carSpeed > targetRevMs) {
          accel -=
            effectiveThrottle * Math.min(8.5, Math.max(5.5, wheelForceAccel * 0.45)) +
            Math.min(2.5, (this.carSpeed - targetRevMs) * 0.4);
        } else {
          accel += Math.min(3.0, (targetRevMs - this.carSpeed) * 0.9);
        }
      }
      if (effectiveBrake > 0.01) {
        const brakeDecel = effectiveBrake * (spec.brakeTorqueNm / (wheelR * spec.massKg)) * 1.45;
        if (this.carSpeed < -0.08) accel += brakeDecel;
        else if (this.carSpeed > 0.08) accel -= brakeDecel;
      }
    } else {
      if (effectiveThrottle > 0.015) {
        const targetCruiseMs = Math.pow(effectiveThrottle, 0.85) * maxSpeedMs;
        if (this.carSpeed < targetCruiseMs) {
          const gap = targetCruiseMs - this.carSpeed;
          const baseForce =
            effectiveThrottle * Math.min(13.8, Math.max(4.4, wheelForceAccel)) * gripFactor * 0.85 +
            Math.min(4.2, gap * 0.42);
          accel += Math.min(14.8, baseForce);
        } else {
          accel -= Math.min(3.4, (this.carSpeed - targetCruiseMs) * 0.95);
        }
      }

      if (effectiveBrake > 0.01) {
        const absPenalty = !this.absEnabled && effectiveBrake > 0.86 && speedKmh > 40 ? 0.78 : 1.0;
        const baseBrakeDecel =
          effectiveBrake *
          Math.max(12.5, (spec.brakeTorqueNm / (wheelR * spec.massKg)) * 1.65) *
          absPenalty;
        const airbrakeDrag = this.airbrakeActive ? 3.2 * (speedKmh / 180) : 0;
        const totalBrake = baseBrakeDecel + airbrakeDrag;
        if (this.carSpeed > 0.08) accel -= totalBrake;
        else if (this.carSpeed < -0.08) accel += totalBrake;
      }
    }

    if (handbrake) {
      const hb = 17.5;
      if (this.carSpeed > 0.2) accel -= hb;
      else if (this.carSpeed < -0.2) accel += hb;
      else this.carSpeed = 0;
    }

    // Aerodynamic drag (Cd = 0.30 on GTS-911) + rolling resistance
    const aeroDragDecel =
      (0.5 * 1.225 * spec.dragCoefficient * 2.12 * this.carSpeed * absSpeed) / spec.massKg;
    const rollingDrag = 0.032 * this.carSpeed;
    accel -= aeroDragDecel + rollingDrag;

    this.carSpeed += accel * dt;
    if (
      Math.abs(this.carSpeed) < 0.08 &&
      effectiveThrottle < 0.05 &&
      (effectiveBrake > 0.05 || handbrake)
    ) {
      this.carSpeed = 0;
    }
    this.carSpeed = Math.max(-10.5, Math.min(maxSpeedMs, this.carSpeed));

    // Wheel-coupled Engine RPM + Active Cooling Flaps (open > 4000 RPM)
    const wheelRpmNow = (Math.abs(this.carSpeed) / (2 * Math.PI * wheelR)) * 60;
    const coupledRpm = wheelRpmNow * activeRatio * spec.finalDrive;
    const targetRpm = THREE.MathUtils.clamp(
      Math.max(spec.idleRpm + effectiveThrottle * 950, coupledRpm + effectiveThrottle * 320),
      spec.idleRpm,
      spec.redlineRpm,
    );
    this.rpm = THREE.MathUtils.damp(this.rpm, targetRpm, 11, dt);

    const targetFlaps =
      spec.hasActiveAero && (this.rpm >= spec.frontFlapsCoolingRpm || speedKmh > 145) ? 1 : 0;
    this.aeroFlapsRatio = THREE.MathUtils.damp(this.aeroFlapsRatio, targetFlaps, 8, dt);

    // Steering wheel spring kickback decay (noticeable oscillation on collision)
    const kickAccel = -95 * this.steerKickOffset - 8.2 * this.steerKickVel;
    this.steerKickVel += kickAccel * dt;
    this.steerKickOffset += this.steerKickVel * dt;
    if (Math.abs(this.steerKickOffset) < 0.0005 && Math.abs(this.steerKickVel) < 0.005) {
      this.steerKickOffset = 0;
      this.steerKickVel = 0;
    }
    this.impactShake = Math.max(0, this.impactShake - dt * 2.4);

    const steerDamper = THREE.MathUtils.clamp(this.input.config.steerDamper ?? 0.1, 0, 0.65);
    const steerDampLambda = THREE.MathUtils.clamp(16 - steerDamper * 7, 9, 18);
    this.visualSteer = THREE.MathUtils.damp(this.visualSteer, steerInput, steerDampLambda, dt);
    const maxSteerAngle = THREE.MathUtils.lerp(0.54, 0.23, Math.min(1, speedKmh / 145));
    const frontWheelAngle = -this.visualSteer * maxSteerAngle + this.steerKickOffset * 0.22;

    // Drift & Traction Control physics (AWD 30/70 rear bias / RWD allows controlled oversteer when TC OFF)
    const canOversteer = spec.drivetrain !== 'FWD' && speedKmh > 22 && this.carSpeed > 0;
    const driftTrigger =
      canOversteer &&
      ((!this.tcEnabled && effectiveThrottle > 0.52 && Math.abs(steerInput) > 0.24) ||
        (handbrake && Math.abs(steerInput) > 0.2));

    let targetDriftAngle = 0;
    if (driftTrigger) {
      const rearBias = spec.torqueSplitRear;
      targetDriftAngle = -Math.sign(steerInput) * Math.min(0.32, 0.14 + rearBias * 0.18);
      this.isDrifting = true;
      this.driftSlipIntensity = THREE.MathUtils.damp(this.driftSlipIntensity, 0.95, 8, dt);
    } else {
      this.isDrifting = Math.abs(this.driftSlipAngle) > 0.05;
      this.driftSlipIntensity = THREE.MathUtils.damp(
        this.driftSlipIntensity,
        !this.absEnabled && effectiveBrake > 0.85 && speedKmh > 35 ? 0.65 : 0,
        7,
        dt,
      );
    }
    this.driftSlipAngle = THREE.MathUtils.damp(this.driftSlipAngle, targetDriftAngle, 5.5, dt);

    const wheelbase = 2.72;
    const driftYawBoost = this.isDrifting ? 1.28 : 1.0;
    const angularVel = (this.carSpeed / wheelbase) * Math.tan(frontWheelAngle) * driftYawBoost;
    this.carHeading += angularVel * dt;

    // Tire smoke & asphalt skidmarks VFX from Wheel Sockets
    const smokeActive =
      this.driftSlipIntensity > 0.18 || (handbrake && speedKmh > 18) || (!this.absEnabled && effectiveBrake > 0.85 && speedKmh > 38);
    if (smokeActive) {
      this.smokeEmitAccum += dt;
      this.skidEmitAccum += dt;
      if (this.smokeEmitAccum >= 0.045) {
        this.smokeEmitAccum = 0;
        this.spawnTireSmoke(this.playerRig.wheelSockets[2], this.driftSlipIntensity);
        this.spawnTireSmoke(this.playerRig.wheelSockets[3], this.driftSlipIntensity);
      }
      if (this.skidEmitAccum >= 0.032) {
        this.skidEmitAccum = 0;
        this.spawnSkidMark(this.playerRig.wheelSockets[2]);
        this.spawnSkidMark(this.playerRig.wheelSockets[3]);
      }
    }

    const fwdX = -Math.sin(this.carHeading);
    const fwdZ = -Math.cos(this.carHeading);
    const rightX = Math.cos(this.carHeading);
    const rightZ = -Math.sin(this.carHeading);
    this.carX += fwdX * this.carSpeed * dt;
    this.carZ += fwdZ * this.carSpeed * dt;
    this.distanceMeters += Math.abs(this.carSpeed) * dt;

    const sd = this.road.worldToTrackSD(this.carX, this.carZ, this.currentS);
    this.currentS = sd.s;
    this.currentD = sd.d;

    this.collisionCooldown = Math.max(0, this.collisionCooldown - dt);

    const parkingZone = this.road.getParkingZoneAtS(sd.s);
    const drivableBounds = this.road.getDrivableBoundsAt(sd.s, sd.d);
    const extraRect = this.road.getExtraDrivableRectAt(this.carX, this.carZ);
    const secInfo = this.road.getSecondarySurfaceInfo(this.carX, this.carZ);
    const onSecondaryOrExtra =
      this.road.trackId === 'city_highway' &&
      (extraRect !== null || secInfo.signedDist <= 14.0);

    const ugInfo = this.road.getUndergroundSurfaceAt(this.carX, this.carZ);
    const inUndergroundRampOrHall =
      ugInfo.inRamp || ugInfo.inBasement || (ugInfo.inZone && this.carY < -0.4);

    // Racing track barriers stay solid on speed_circuit; on city_highway the car can drive freely onto grass/curbs (with a fine instead of crashing)
    if (this.road.trackId === 'speed_circuit') {
      const guardrailLimit = ROAD_HALF_WIDTH + 0.35;
      const maxLeftC = -guardrailLimit;
      const maxRightC = guardrailLimit;
      if (sd.d > maxRightC || sd.d < maxLeftC) {
        const limit = sd.d > maxRightC ? maxRightC : maxLeftC;
        const excess = sd.d - limit;
        this.carX -= sd.sample.right.x * excess;
        this.carZ -= sd.sample.right.z * excess;
        this.currentD = limit;
        const impactSpd = this.carSpeed;
        if (Math.abs(impactSpd) > 1.8) {
          this.carSpeed *= 0.45;
          this.impactShake = Math.min(1.0, 0.35 + Math.abs(impactSpd) * 0.03);
          this.lastImpactAt = Date.now();
          this.audio.playBump(0.5);
        } else {
          this.carSpeed = 0;
        }
      }
    } else if (!inUndergroundRampOrHall) {
      // Keep Ferry Pier harbor water edge safe so the car does not drive into the sea
      if (extraRect && extraRect.id === 'ferry' && this.carZ < extraRect.zMin + 1.2) {
        this.carZ = extraRect.zMin + 1.2;
        this.carSpeed *= 0.55;
      }

      // Soft outer world boundary around the entire map (well outside the full highway loop & airport)
      const worldXMin = -580;
      const worldXMax = 580;
      const worldZMin = -450;
      const worldZMax = 515;
      let hitWorldEdge = false;
      if (this.carX < worldXMin) {
        this.carX = worldXMin;
        hitWorldEdge = true;
      } else if (this.carX > worldXMax) {
        this.carX = worldXMax;
        hitWorldEdge = true;
      }
      if (this.carZ < worldZMin) {
        this.carZ = worldZMin;
        hitWorldEdge = true;
      } else if (this.carZ > worldZMax) {
        this.carZ = worldZMax;
        hitWorldEdge = true;
      }
      if (hitWorldEdge) {
        this.carSpeed *= 0.6;
      }
    }

    // Static obstacles (tight 3-circle vehicle spine + smooth sliding escape + elevation filter)
    const pHalfL = (this.playerRig.chassisLength || 4.44) * 0.5;
    const pHalfW = (this.playerRig.chassisWidth || 1.92) * 0.5;
    const pCircleR = Math.max(0.76, pHalfW * 0.86);
    const pSpineSpan = Math.max(0.35, pHalfL - pCircleR * 0.92);
    const spineOffsets = [-pSpineSpan, 0, pSpineSpan];

    for (const obs of this.world.obstacles) {
      if (obs.minY !== undefined && this.carY + 1.55 < obs.minY) continue;
      if (obs.maxY !== undefined && this.carY > obs.maxY) continue;
      if (obs.kind === 'circle') {
        const maxDist = obs.radius + pHalfL + 0.5;
        const cdx = this.carX - obs.x;
        const cdz = this.carZ - obs.z;
        if (cdx * cdx + cdz * cdz > maxDist * maxDist) continue;

        for (const off of spineOffsets) {
          const px = this.carX + fwdX * off;
          const pz = this.carZ + fwdZ * off;
          const dx = px - obs.x;
          const dz = pz - obs.z;
          const minR = obs.radius + pCircleR;
          const distSq = dx * dx + dz * dz;
          if (distSq < minR * minR) {
            const dist = Math.sqrt(distSq) || 0.01;
            const nx = dx / dist;
            const nz = dz / dist;
            const push = minR - dist + 0.025;
            this.carX += nx * push;
            this.carZ += nz * push;
            const vn = this.carSpeed * (fwdX * nx + fwdZ * nz);
            if (vn < -1.25) {
              const lateralDot = (obs.x - this.carX) * rightX + (obs.z - this.carZ) * rightZ;
              const sideSign = lateralDot >= 0 ? -1 : 1;
              this.triggerImpactFeedback(
                this.carSpeed,
                sideSign,
                sd.sample.zone,
                `Зіткнення з перешкодою (${obs.label})`,
                'ст. 124 КУпАП',
                850,
                10,
              );
            } else if (vn < 0) {
              this.carSpeed *= 0.96;
            }
          }
        }
      } else {
        const dxCenter = this.carX - obs.x;
        const dzCenter = this.carZ - obs.z;
        if (dxCenter * dxCenter + dzCenter * dzCenter > 1600) continue;

        for (const off of spineOffsets) {
          const px = this.carX + fwdX * off;
          const pz = this.carZ + fwdZ * off;
          const dx = px - obs.x;
          const dz = pz - obs.z;
          const lx = dx * obs.cos - dz * obs.sin;
          const lz = dx * obs.sin + dz * obs.cos;
          const clampedX = THREE.MathUtils.clamp(lx, -obs.halfW, obs.halfW);
          const clampedZ = THREE.MathUtils.clamp(lz, -obs.halfD, obs.halfD);
          const diffLx = lx - clampedX;
          const diffLz = lz - clampedZ;
          const distSq = diffLx * diffLx + diffLz * diffLz;

          if (distSq < pCircleR * pCircleR) {
            let sepLx = 0;
            let sepLz = 0;
            let push = 0;
            if (distSq > 0.0001) {
              const dist = Math.sqrt(distSq);
              sepLx = diffLx / dist;
              sepLz = diffLz / dist;
              push = pCircleR - dist + 0.025;
            } else {
              const penX = obs.halfW - Math.abs(lx);
              const penZ = obs.halfD - Math.abs(lz);
              if (penX < penZ) {
                sepLx = Math.sign(lx) || 1;
                push = penX + pCircleR + 0.025;
              } else {
                sepLz = Math.sign(lz) || 1;
                push = penZ + pCircleR + 0.025;
              }
            }
            const nx = sepLx * obs.cos + sepLz * obs.sin;
            const nz = -sepLx * obs.sin + sepLz * obs.cos;
            this.carX += nx * push;
            this.carZ += nz * push;

            const vn = this.carSpeed * (fwdX * nx + fwdZ * nz);
            if (vn < -1.25) {
              const lateralDot = (obs.x - this.carX) * rightX + (obs.z - this.carZ) * rightZ;
              const sideSign = lateralDot >= 0 ? -1 : 1;
              this.triggerImpactFeedback(
                this.carSpeed,
                sideSign,
                sd.sample.zone,
                `Зіткнення (${obs.label})`,
                'ст. 124 КУпАП',
                850,
                10,
              );
            } else if (vn < 0) {
              this.carSpeed *= 0.96;
            }
          }
        }
      }
    }

    // Animated Railway Crossing Barrier & Train Collision
    if (this.road.hasRailCrossing) {
      const rc = this.road.railCrossing;
      const distFromRailS = this.road.signedDeltaS(this.currentS, rc.s);
      if (
        rc.barrierClosedRatio > 0.55 &&
        Math.abs(distFromRailS) > 2.2 &&
        Math.abs(distFromRailS) < 4.5 &&
        Math.abs(this.currentD) < ROAD_HALF_WIDTH
      ) {
        const pushDir = distFromRailS >= 0 ? -1 : 1;
        this.carX += rc.tangent.x * pushDir * 1.4;
        this.carZ += rc.tangent.z * pushDir * 1.4;
        this.triggerImpactFeedback(
          this.carSpeed || 3.5,
          pushDir,
          'countryside',
          'Удар у залізничний шлагбаум!',
          'ст. 123 ч.2 КУпАП',
          850,
          12,
        );
      }

      if (rc.trainVisible && Math.abs(distFromRailS) < 3.6) {
        const dxT = this.carX - this.world.trainWorldPos.x;
        const dzT = this.carZ - this.world.trainWorldPos.z;
        if (dxT * dxT + dzT * dzT < 130) {
          const pushDir = distFromRailS >= 0 ? -1 : 1;
          this.carX += rc.tangent.x * pushDir * 3.8;
          this.carZ += rc.tangent.z * pushDir * 3.8;
          this.triggerImpactFeedback(
            Math.max(8, Math.abs(this.carSpeed)),
            1,
            'countryside',
            'Зіткнення з потягом на переїзді!',
            'ст. 123 ч.2 КУпАП',
            1700,
            20,
          );
        }
      }
    }

    // Ground height alignment (asphalt/driveway/corridor top surface sits at sample.pos.y + 0.10m)
    const inSideCorridor =
      drivableBounds !== null &&
      ((drivableBounds.isIntersection &&
        this.currentD >= drivableBounds.dMin - 0.5 &&
        this.currentD <= drivableBounds.dMax + 0.5) ||
        (!drivableBounds.isIntersection &&
          this.currentD > 0 &&
          this.currentD <= drivableBounds.dMax + 0.5));
    const onSecondaryForHeight =
      this.road.trackId === 'city_highway' &&
      this.road.getSecondarySurfaceInfo(this.carX, this.carZ).signedDist <= 2.5;
    const onRoadOrParking =
      Math.abs(this.currentD) <= ROAD_HALF_WIDTH + 0.6 ||
      (sd.sample.zone === 'city' && Math.abs(this.currentD) <= ROAD_HALF_WIDTH + 2.9) ||
      (parkingZone !== null && this.currentD > 0 && this.currentD <= parkingZone.dMax + 0.5) ||
      inSideCorridor ||
      onSecondaryForHeight;
    const targetY = ugInfo.inZone
      ? ugInfo.y
      : extraRect
        ? extraRect.y
        : onRoadOrParking
          ? (onSecondaryForHeight && Math.abs(this.currentD) > ROAD_HALF_WIDTH ? 0.1 : sd.sample.pos.y + 0.1)
          : this.road.groundHeightAt(this.carX, this.carZ);
    this.carY = THREE.MathUtils.damp(this.carY, targetY, 18, dt);

    // Collisions with AI traffic (tight multi-circle spine matching real fender contours + smooth bypass)
    for (const agent of this.trafficAgents) {
      const dx = this.carX - agent.x;
      const dz = this.carZ - agent.z;
      const maxCheckR = agent.rig.length * 0.5 + pHalfL + 1.2;
      if (dx * dx + dz * dz >= maxCheckR * maxCheckR) continue;

      const aFwdX = -Math.sin(agent.heading);
      const aFwdZ = -Math.cos(agent.heading);
      const aR = Math.max(0.74, agent.rig.width * 0.43);
      const aHalfL = agent.rig.length * 0.5;
      const aSpan = Math.max(0.35, aHalfL - aR * 0.92);
      const aOffsets =
        agent.rig.length > 6.5 ? [-aSpan, -aSpan * 0.34, aSpan * 0.34, aSpan] : [-aSpan, 0, aSpan];

      const minR = pCircleR + aR;
      const minRSq = minR * minR;

      for (const pOff of spineOffsets) {
        const px = this.carX + fwdX * pOff;
        const pz = this.carZ + fwdZ * pOff;

        for (const aOff of aOffsets) {
          const ax = agent.x + aFwdX * aOff;
          const az = agent.z + aFwdZ * aOff;
          const cdx = px - ax;
          const cdz = pz - az;
          const dSq = cdx * cdx + cdz * cdz;
          if (dSq < minRSq) {
            const d = Math.sqrt(dSq) || 0.01;
            const nx = cdx / d;
            const nz = cdz / d;
            const push = minR - d + 0.03;
            this.carX += nx * push;
            this.carZ += nz * push;

            const relVn =
              this.carSpeed * (fwdX * nx + fwdZ * nz) -
              agent.speed * (aFwdX * nx + aFwdZ * nz);

            if (relVn < -1.1) {
              if (this.road.unlimitedSpeed) {
                // Wheel-to-wheel track racing bump: physical knock & slow down without halting or PDD fine
                this.carSpeed *= 0.76;
                agent.speed *= 0.76;
                this.impactShake = Math.min(0.8, 0.25 + Math.abs(relVn) * 0.03);
                this.lastImpactAt = Date.now();
                this.audio.playBump(0.45);
              } else if (agent.kind === 'police' && !this.isJailed) {
                agent.speed = 0;
                agent.hitPauseTimer = 3.0;
                this.enterPrison('Зіткнення з патрульним авто поліції (ст. 286 ККУ)', 300);
                return;
              } else {
                const impactSpd = Math.abs(this.carSpeed) + Math.abs(agent.speed) * 0.4;
                agent.speed = 0;
                agent.hitPauseTimer = 1.8;
                const lateralDot = (agent.x - this.carX) * rightX + (agent.z - this.carZ) * rightZ;
                const sideSign = lateralDot >= 0 ? -1 : 1;
                this.triggerImpactFeedback(
                  impactSpd,
                  sideSign,
                  sd.sample.zone,
                  'ДТП! Зіткнення з транспортом',
                  'ст. 124 КУпАП',
                  850,
                  10,
                );
              }
            } else if (relVn < 0) {
              // Gentle grazing / sliding past — do not lock speed to zero
              if (!this.road.unlimitedSpeed) {
                agent.hitPauseTimer = Math.max(agent.hitPauseTimer, 0.8);
              }
              this.carSpeed *= 0.96;
            }
          }
        }
      }
    }

    // Pedestrian collision check -> immediate arrest & 5-minute prison sentence!
    if (!this.isJailed && !this.isOnFoot && Math.abs(this.carSpeed) > 1.2 && this.carY > -1.0) {
      for (const ped of this.world.pedestrians) {
        if (ped.hitCooldownSec > 0) continue;
        const dxCenter = this.carX - ped.worldX;
        const dzCenter = this.carZ - ped.worldZ;
        if (dxCenter * dxCenter + dzCenter * dzCenter > (pHalfL + 1.1) * (pHalfL + 1.1)) continue;
        let hit = false;
        const hitR = pCircleR + 0.42;
        for (const pOff of spineOffsets) {
          const px = this.carX + fwdX * pOff;
          const pz = this.carZ + fwdZ * pOff;
          const pdx = px - ped.worldX;
          const pdz = pz - ped.worldZ;
          if (pdx * pdx + pdz * pdz < hitR * hitR) {
            hit = true;
            break;
          }
        }
        if (hit) {
          ped.hitCooldownSec = 6.0;
          this.enterPrison('Збиття пішохода на пішохідному переході (ст. 286 ККУ)', 300);
          return;
        }
      }
    }

    // Visual wheel rotation & steering wheel spin (calipers steer with front pivots without spinning!)
    this.wheelSpinAngle += (this.carSpeed / wheelR) * dt;
    for (const w of this.playerRig.wheels) {
      w.rotation.x = -this.wheelSpinAngle;
    }
    this.playerRig.frontLeftPivot.rotation.y = frontWheelAngle;
    this.playerRig.frontRightPivot.rotation.y = frontWheelAngle;

    const maxWheelRad = THREE.MathUtils.degToRad(this.input.config.steerMaxAngleDeg * 0.5);
    this.playerRig.steeringWheel.rotation.z =
      -this.visualSteer * maxWheelRad + this.steerKickOffset * 1.9;

    // Suspension squat/dive/roll tuned to front/rear spring rates & travel
    const avgSpring = (spec.springRateFrontNm + spec.springRateRearNm) * 0.5;
    const springScale = THREE.MathUtils.clamp(45000 / avgSpring, 0.48, 1.25);
    const targetRoll = THREE.MathUtils.clamp(
      -angularVel * (absSpeed * 0.0075) * springScale,
      -0.052,
      0.052,
    );
    const targetPitch = THREE.MathUtils.clamp(accel * 0.0032 * springScale, -0.042, 0.042);
    this.bodyRoll = THREE.MathUtils.damp(this.bodyRoll, targetRoll, 11, dt);
    this.bodyPitch = THREE.MathUtils.damp(this.bodyPitch, targetPitch, 11, dt);

    const downforceCompression = Math.min(
      spec.suspensionTravelM * 0.45,
      (this.downforceKg * 9.81) / (spec.springRateFrontNm + spec.springRateRearNm),
    );
    this.bodyBounce = THREE.MathUtils.damp(this.bodyBounce, -downforceCompression, 10, dt);

    const facingDot = fwdX * sd.sample.tangent.x + fwdZ * sd.sample.tangent.z;
    const slopePitch = ugInfo.inRamp
      ? Math.atan(ugInfo.slopeZ) * fwdZ
      : Math.asin(THREE.MathUtils.clamp(sd.sample.tangent.y, -0.25, 0.25)) * facingDot;

    this.playerRig.root.position.set(this.carX, this.carY, this.carZ);
    this.playerRig.root.rotation.set(0, this.carHeading, 0);
    this.playerRig.bodyGroup.position.y = this.bodyBounce;
    this.playerRig.bodyGroup.rotation.set(
      this.bodyPitch + slopePitch,
      this.driftSlipAngle,
      this.bodyRoll,
    );

    // 18-Bone Rig Animations: Active Wing + Airbrake, Front Aero Flaps, Doors
    if (spec.hasActiveAero) {
      this.playerRig.activeWing.position.y = 0.94 + this.activeWingRatio * 0.11;
      this.playerRig.activeWing.position.z = 2.02 + this.activeWingRatio * 0.08;
      this.playerRig.activeWing.rotation.x = this.airbrakeActive
        ? -0.44
        : this.activeWingRatio * -0.08;

      for (const flap of this.playerRig.aeroFlapsLeft) {
        flap.rotation.y = this.aeroFlapsRatio * 0.56;
      }
      for (const flap of this.playerRig.aeroFlapsRight) {
        flap.rotation.y = -this.aeroFlapsRatio * 0.56;
      }
    }

    if (this.doorsOpen && speedKmh > 8) {
      this.doorsOpen = false;
      this.emitNotice('Двері автоматично зачинено на швидкості', 'info');
    }

    // Continuous Rear LED Lightbar: 5x emissive jump under braking (0.45 -> 2.35)
    const isBrakingNow = effectiveBrake > 0.08 || handbrake;
    const baseTailGlow = spec.hasActiveAero ? 0.45 : this.headlights ? 0.5 : 0.22;
    this.playerRig.brakeLights.emissiveIntensity = isBrakingNow ? 2.45 : baseTailGlow;
  }

  private updateBlinkers(dt: number): void {
    if (!this.leftBlinker && !this.rightBlinker) {
      this.playerRig.leftBlinkerMat.emissiveIntensity = 0;
      this.playerRig.rightBlinkerMat.emissiveIntensity = 0;
      this.playerRig.dashLeftArrow.color.setHex(0x14532d);
      this.playerRig.dashRightArrow.color.setHex(0x14532d);
      return;
    }

    this.blinkerTimer += dt;
    if (this.blinkerTimer >= 0.42) {
      this.blinkerTimer = 0;
      this.blinkerPhaseOn = !this.blinkerPhaseOn;
      if (!this.paused) {
        this.audio.playBlinkerTick(this.blinkerPhaseOn);
      }
    }

    const glow = this.blinkerPhaseOn ? 2.6 : 0;
    this.playerRig.leftBlinkerMat.emissiveIntensity = this.leftBlinker ? glow : 0;
    this.playerRig.rightBlinkerMat.emissiveIntensity = this.rightBlinker ? glow : 0;
    this.playerRig.dashLeftArrow.color.setHex(
      this.leftBlinker && this.blinkerPhaseOn ? 0x22c55e : 0x14532d,
    );
    this.playerRig.dashRightArrow.color.setHex(
      this.rightBlinker && this.blinkerPhaseOn ? 0x22c55e : 0x14532d,
    );
  }

  private updateTraffic(dt: number): void {
    const totalLen = this.road.totalLength;
    const isNight = this.timeOfDay === 'night';
    const rc = this.road.railCrossing;
    const raceTargetMeters = totalLen + 4.8;

    for (let i = 0; i < this.trafficAgents.length; i++) {
      const a = this.trafficAgents[i];
      const sample = this.road.getSampleAtS(a.s);

      if (a.isRoundabout && this.road.roundabout) {
        const rb = this.road.roundabout;
        const radius = a.roundaboutRadius ?? 16.5;
        let angle = a.roundaboutAngle ?? 0;
        let targetSpeed = radius > 16 ? 8.8 : 8.2;

        if (a.hitPauseTimer > 0) {
          a.hitPauseTimer = Math.max(0, a.hitPauseTimer - dt);
          targetSpeed = 0;
        } else {
          const playerR = Math.hypot(this.carX - rb.x, this.carZ - rb.z);
          if (playerR <= rb.outerRadius + 2.5 && Math.abs(playerR - radius) < 3.5) {
            const pAng = Math.atan2(this.carZ - rb.z, this.carX - rb.x);
            // Counter-clockwise means decreasing angle
            let deltaCcw = (angle - pAng) % (Math.PI * 2);
            if (deltaCcw < 0) deltaCcw += Math.PI * 2;
            const arcDist = deltaCcw * radius;
            if (arcDist > 2.0 && arcDist < 22.0) {
              targetSpeed = Math.min(targetSpeed, Math.max(0, ((arcDist - 6.5) / 14) * targetSpeed));
            }
          }
        }

        const prevSpd = a.speed;
        if (targetSpeed < a.speed) {
          a.speed = Math.max(targetSpeed, a.speed - 14.0 * dt);
        } else {
          a.speed = Math.min(targetSpeed, a.speed + 4.2 * dt);
        }
        a.isBraking = a.speed < prevSpd - 0.05 || a.speed < 0.8;

        angle = (angle - (a.speed / radius) * dt + Math.PI * 2) % (Math.PI * 2);
        a.roundaboutAngle = angle;
        a.x = rb.x + Math.cos(angle) * radius;
        a.y = 0.1;
        a.z = rb.z + Math.sin(angle) * radius;
        a.heading = -angle;

        a.rig.root.position.set(a.x, a.y, a.z);
        a.rig.root.rotation.set(0, a.heading, 0);
        for (const w of a.rig.wheels) {
          w.rotation.x -= (a.speed / 0.34) * dt;
        }
        a.rig.brakeMat.emissiveIntensity = a.isBraking ? 2.1 : isNight ? 0.5 : 0.25;
        a.rig.headlightMat.emissiveIntensity = isNight ? 2.2 : 0.7;
        continue;
      }

      if (a.isRival) {
        // Hold rivals stationary while paused or during start countdown signal
        if (this.paused || this.racePhase === 'countdown') {
          a.speed = 0;
          a.isBraking = true;
          a.rig.brakeMat.emissiveIntensity = 1.65;
          a.rig.headlightMat.emissiveIntensity = isNight ? 2.2 : 1.0;
          continue;
        }

        // Corner speed estimation by looking ahead along track tangent
        const ahead1 = this.road.getSampleAtS(a.s + 42);
        const ahead2 = this.road.getSampleAtS(a.s + 88);
        const dot1 = sample.tangent.x * ahead1.tangent.x + sample.tangent.z * ahead1.tangent.z;
        const dot2 = sample.tangent.x * ahead2.tangent.x + sample.tangent.z * ahead2.tangent.z;
        const curv = Math.max(0, Math.max(1 - dot1, (1 - dot2) * 0.72));
        const maxCruise = a.raceFinished ? 34 : (a.rivalMaxSpeedMs ?? 57);
        let targetSpeed = THREE.MathUtils.clamp(maxCruise - curv * 76, 26, maxCruise);

        // Find forward clearance in current lane and try overtaking in [-4.2, 0, 4.2] if blocked
        const checkLaneMinGap = (laneD: number): { ahead: number; behind: number } => {
          let ahead = 999;
          let behind = 999;
          for (let j = 0; j < this.trafficAgents.length; j++) {
            if (i === j) continue;
            const b = this.trafficAgents[j];
            if (Math.abs(b.d - laneD) > 2.25) continue;
            const ds = this.road.signedDeltaS(a.s, b.s);
            if (ds >= 0 && ds < ahead) ahead = ds;
            else if (ds < 0 && -ds < behind) behind = -ds;
          }
          if (Math.abs(this.currentD - laneD) < 2.35) {
            const dsP = this.road.signedDeltaS(a.s, this.currentS);
            if (dsP >= 0 && dsP < ahead) ahead = dsP;
            else if (dsP < 0 && -dsP < behind) behind = -dsP;
          }
          return { ahead, behind };
        };

        const curClear = checkLaneMinGap(a.d);
        if (curClear.ahead < 26 && dot1 > 0.92) {
          const candidateLanes = [-4.2, 0.0, 4.2];
          let bestLane = a.baseD;
          let bestGap = curClear.ahead;
          for (const cand of candidateLanes) {
            if (Math.abs(cand - a.d) < 1.2) continue;
            const c = checkLaneMinGap(cand);
            if (c.behind > 7.5 && c.ahead > bestGap + 6) {
              bestGap = c.ahead;
              bestLane = cand;
            }
          }
          a.baseD = bestLane;
        }

        a.d = THREE.MathUtils.damp(a.d, a.baseD, 2.8, dt);

        const stopGap = 7.2;
        if (curClear.ahead < 28) {
          const safeFactor = Math.max(0.25, (curClear.ahead - stopGap) / 22);
          targetSpeed = Math.min(targetSpeed, maxCruise * safeFactor);
        }

        const prevSpeed = a.speed;
        const accelRate = a.rivalAccelRate ?? 10.8;
        if (targetSpeed < a.speed) {
          a.speed = Math.max(targetSpeed, a.speed - 17.5 * dt);
          a.isBraking = a.speed < prevSpeed - 0.05;
        } else {
          a.speed = Math.min(targetSpeed, a.speed + accelRate * dt);
          a.isBraking = false;
        }

        if (curClear.ahead <= 5.5) {
          a.speed = Math.min(a.speed, 4.0);
          a.isBraking = true;
        }

        a.s = (a.s + a.speed * dt + totalLen) % totalLen;
        a.racerLapMeters = (a.racerLapMeters ?? 0) + a.speed * dt;
        if (
          (this.racePhase === 'racing' || this.racePhase === 'finished') &&
          !a.raceFinished &&
          a.racerLapMeters >= raceTargetMeters
        ) {
          a.raceFinished = true;
          this.finishedOrderCount++;
          a.raceFinishTimeSec = this.raceElapsedSec;
          a.raceFinishPlace = Math.min(3, this.finishedOrderCount) as 1 | 2 | 3;
        }

        const nextSample = this.road.getSampleAtS(a.s);
        const pos = nextSample.pos.clone().addScaledVector(nextSample.right, a.d);
        const fwd = nextSample.tangent;
        const heading = Math.atan2(-fwd.x, -fwd.z);

        a.x = pos.x;
        a.y = pos.y + 0.1;
        a.z = pos.z;
        a.heading = heading;

        a.rig.root.position.set(a.x, a.y, a.z);
        a.rig.root.rotation.set(Math.asin(THREE.MathUtils.clamp(fwd.y, -0.25, 0.25)), heading, 0);

        for (const w of a.rig.wheels) {
          w.rotation.x -= (a.speed / 0.36) * dt;
        }
        a.rig.brakeMat.emissiveIntensity = a.isBraking ? 2.3 : isNight ? 0.65 : 0.4;
        a.rig.headlightMat.emissiveIntensity = isNight ? 2.4 : 1.1;
        continue;
      }

      // Narrowing zone lane merge: outer lanes smoothly merge to inner lane
      const narrowFactor = this.road.getNarrowingFactorAtS(a.s);
      const targetD = THREE.MathUtils.lerp(
        a.baseD,
        Math.sign(a.baseD) * LANE_OFFSET,
        narrowFactor,
      );
      a.d = THREE.MathUtils.damp(a.d, targetD, 5, dt);

      const effectiveLimitKmh = sample.speedLimitKmh > 0 ? sample.speedLimitKmh : 165;
      const zoneMaxMs = (effectiveLimitKmh / 3.6) * a.desiredSpeedFactor;
      let targetSpeed = zoneMaxMs;

      // 1. Distance to vehicle ahead in same direction & overlapping lateral path
      let minGap = 999;
      let aheadHalfLen = 2.6;
      for (let j = 0; j < this.trafficAgents.length; j++) {
        if (i === j) continue;
        const b = this.trafficAgents[j];
        if (b.isRoundabout || b.dir !== a.dir) continue;
        if (Math.abs(a.d - b.d) > 2.45) continue;
        const rawDelta =
          a.dir === 1
            ? this.road.signedDeltaS(a.s, b.s)
            : this.road.signedDeltaS(b.s, a.s);
        if (rawDelta > 0 && rawDelta < minGap) {
          minGap = rawDelta;
          aheadHalfLen = b.rig.length * 0.5;
        }
      }

      const playerDeltaAhead =
        a.dir === 1
          ? this.road.signedDeltaS(a.s, this.currentS)
          : this.road.signedDeltaS(this.currentS, a.s);
      if (Math.abs(this.currentD - a.d) < 2.6 && playerDeltaAhead > 0 && playerDeltaAhead < minGap) {
        minGap = playerDeltaAhead;
        aheadHalfLen = (this.playerRig.chassisLength || 4.44) * 0.5;
      }

      const stopGap = a.rig.length * 0.5 + aheadHalfLen + 4.2;
      if (minGap < 64) {
        const safeFactor = Math.max(0, (minGap - stopGap) / 42);
        targetSpeed = Math.min(targetSpeed, zoneMaxMs * safeFactor);
      }

      // While paused on Start Screen, keep AI traffic safely clear of player's start zone
      if (this.paused && a.dir === 1 && Math.abs(this.currentD - a.d) < 3.6) {
        const relToPlayer = this.road.signedDeltaS(this.currentS, a.s);
        if (relToPlayer > -38 && relToPlayer < 45) {
          targetSpeed = 0;
          a.speed = 0;
        }
      }

      // 2. Upcoming traffic lights
      for (const tl of this.road.trafficLights) {
        if (tl.state === 'green') continue;
        const stopS = a.dir === 1 ? tl.stopLineS : tl.oppStopLineS;
        const distToStop =
          a.dir === 1
            ? this.road.signedDeltaS(a.s, stopS)
            : this.road.signedDeltaS(stopS, a.s);
        if (distToStop > 0.5 && distToStop < 48) {
          const stopFactor = Math.max(0, (distToStop - 3.8) / 38);
          targetSpeed = Math.min(targetSpeed, zoneMaxMs * stopFactor);
        }
      }

      // 3. Upcoming Railway Crossing when warning/closed
      if (rc.state !== 'open') {
        const railStopS = a.dir === 1 ? rc.stopLineS : rc.oppStopLineS;
        const distToRail =
          a.dir === 1
            ? this.road.signedDeltaS(a.s, railStopS)
            : this.road.signedDeltaS(railStopS, a.s);
        if (distToRail > 0.5 && distToRail < 58) {
          const stopFactor = Math.max(0, (distToRail - 3.5) / 44);
          targetSpeed = Math.min(targetSpeed, zoneMaxMs * stopFactor);
        }
      }

      const prevSpeed = a.speed;
      if (targetSpeed < a.speed) {
        a.speed = Math.max(targetSpeed, a.speed - 16.5 * dt);
        a.isBraking = a.speed < prevSpeed - 0.02 || a.speed < 0.8;
      } else {
        a.speed = Math.min(targetSpeed, a.speed + 3.8 * dt);
        a.isBraking = a.speed < 0.5;
      }

      // Hard safety clamp & post-collision brief pause
      if (a.hitPauseTimer > 0) {
        a.hitPauseTimer = Math.max(0, a.hitPauseTimer - dt);
        targetSpeed = 0;
        a.speed = 0;
        a.isBraking = true;
      } else if (minGap <= stopGap) {
        a.speed = 0;
        a.isBraking = true;
      }

      a.s = (a.s + a.dir * a.speed * dt + totalLen) % totalLen;
      const nextSample = this.road.getSampleAtS(a.s);
      const pos = nextSample.pos.clone().addScaledVector(nextSample.right, a.d);
      const fwd = a.dir === 1 ? nextSample.tangent : nextSample.tangent.clone().negate();
      const heading = Math.atan2(-fwd.x, -fwd.z);

      a.x = pos.x;
      a.y = pos.y + 0.1;
      a.z = pos.z;
      a.heading = heading;

      a.rig.root.position.set(a.x, a.y, a.z);
      a.rig.root.rotation.set(Math.asin(THREE.MathUtils.clamp(fwd.y, -0.25, 0.25)), heading, 0);

      for (const w of a.rig.wheels) {
        w.rotation.x -= (a.speed / 0.34) * dt;
      }
      a.rig.brakeMat.emissiveIntensity = a.isBraking ? 2.1 : isNight ? 0.5 : 0.25;
      a.rig.headlightMat.emissiveIntensity = isNight ? 2.2 : 0.7;
    }
  }

  private evaluateDrivingRules(dt: number): void {
    if (this.road.unlimitedSpeed) {
      return;
    }

    const sample = this.road.getSampleAtS(this.currentS);
    const speedKmh = Math.abs(this.carSpeed) * 3.6;
    const limit = sample.speedLimitKmh;

    this.speedNoticeCooldown = Math.max(0, this.speedNoticeCooldown - dt);
    this.oncomingNoticeCooldown = Math.max(0, this.oncomingNoticeCooldown - dt);
    this.doubleSolidCooldown = Math.max(0, this.doubleSolidCooldown - dt);
    this.wrongLaneTurnCooldown = Math.max(0, this.wrongLaneTurnCooldown - dt);
    this.tailgateCooldown = Math.max(0, this.tailgateCooldown - dt);
    this.policeCutoffCooldown = Math.max(0, this.policeCutoffCooldown - dt);
    this.grassViolationCooldown = Math.max(0, this.grassViolationCooldown - dt);

    let hasActiveViolation = false;

    // 1. Speed limit check with +20 km/h legal tolerance (City 50+20 = >70 km/h; Highway 90+20 = >110 km/h)
    if (speedKmh > limit + 20) {
      hasActiveViolation = true;
      this.speedViolationTimer += dt;
      if (this.speedViolationTimer > 1.2 && this.speedNoticeCooldown <= 0) {
        this.speedViolationTimer = 0;
        this.speedNoticeCooldown = 6.5;
        this.violationsCount++;
        const over = speedKmh - limit;
        const fineAmt = over > 50 ? 1700 : 340;
        const fineCode = over > 50 ? 'ст. 122 ч.4 КУпАП' : 'ст. 122 ч.1 КУпАП';
        const title =
          sample.zone === 'city'
            ? `Перевищення >${limit + 20} км/год у місті (ліміт ${limit})`
            : `Перевищення >${limit + 20} км/год на трасі (ліміт ${limit})`;
        this.score = Math.max(0, this.score - (over > 50 ? 6 : 3));
        this.addFine(fineCode, title, fineAmt, sample.zone, speedKmh);
        this.emitNotice(`${title} · Штраф ${fineAmt} ₴`, 'violation');
      }
    } else {
      this.speedViolationTimer = Math.max(0, this.speedViolationTimer - dt);
    }

    // 2. Crossing or riding the double solid center line (d = 0) — exempt near traffic-light intersections & east merge
    const secInfoNow = this.road.getSecondarySurfaceInfo(this.carX, this.carZ);
    const onExtraZone = this.road.getExtraDrivableRectAt(this.carX, this.carZ) !== null;
    const onSecondaryRoad =
      this.road.trackId === 'city_highway' &&
      (onExtraZone || (Math.abs(this.currentD) > ROAD_HALF_WIDTH - 0.5 && secInfoNow.signedDist <= 2.4));
    const doubleSolidExempt = this.road.isDoubleSolidExemptAtS(this.currentS);

    const carFwdX = -Math.sin(this.carHeading);
    const carFwdZ = -Math.cos(this.carHeading);
    const facingDot = carFwdX * sample.tangent.x + carFwdZ * sample.tangent.z;
    const latSin = carFwdX * sample.right.x + carFwdZ * sample.right.z;

    const prevTrackDSnapshot = this.prevTrackD;
    const continuousMove =
      this.prevTrackS !== null && Math.abs(this.road.signedDeltaS(this.currentS, this.prevTrackS)) < 25;
    const crossedDoubleSolid =
      !onSecondaryRoad &&
      !doubleSolidExempt &&
      prevTrackDSnapshot !== null &&
      continuousMove &&
      speedKmh > 8 &&
      ((prevTrackDSnapshot > 0.22 && this.currentD <= -0.22) ||
        (prevTrackDSnapshot < -0.22 && this.currentD >= 0.22));
    if (!onSecondaryRoad && !doubleSolidExempt && Math.abs(this.currentD) < 0.52 && speedKmh > 10) {
      hasActiveViolation = true;
      this.doubleLineStraddleTimer += dt;
    } else {
      this.doubleLineStraddleTimer = 0;
    }
    if ((crossedDoubleSolid || this.doubleLineStraddleTimer > 0.35) && this.doubleSolidCooldown <= 0) {
      hasActiveViolation = true;
      this.doubleSolidCooldown = 5.5;
      this.doubleLineStraddleTimer = 0;
      this.oncomingNoticeCooldown = Math.max(this.oncomingNoticeCooldown, 2.8);
      this.violationsCount++;
      this.score = Math.max(0, this.score - 4);
      this.addFine(
        'ст. 122 ч.1 КУпАП',
        'Перетин подвійної суцільної лінії розмітки',
        340,
        sample.zone,
        speedKmh,
      );
      this.emitNotice('Перетин подвійної суцільної лінії! · Штраф 340 ₴', 'violation');
    }

    // 2a. Dangerous cut-off of a moving police patrol car -> 5-minute prison sentence!
    if (!onSecondaryRoad && !this.isJailed && this.policeCutoffCooldown <= 0 && speedKmh > 14) {
      for (const agent of this.trafficAgents) {
        if (agent.isRoundabout || agent.kind !== 'police' || agent.speed < 4.2) continue;
        const dsInFrontOfPolice =
          agent.dir === 1
            ? this.road.signedDeltaS(agent.s, this.currentS)
            : this.road.signedDeltaS(this.currentS, agent.s);
        if (
          dsInFrontOfPolice > 2.2 &&
          dsInFrontOfPolice < 13.5 &&
          Math.abs(this.currentD - agent.d) < 2.25
        ) {
          const movedIntoPoliceLane =
            prevTrackDSnapshot !== null &&
            Math.abs(prevTrackDSnapshot - agent.d) > Math.abs(this.currentD - agent.d) + 0.03 &&
            Math.abs(latSin) > 0.14;
          const tightSpeedCut =
            this.carSpeed * agent.dir * Math.sign(facingDot || 1) < agent.speed - 2.2 &&
            dsInFrontOfPolice < 9.5 &&
            Math.abs(latSin) > 0.09;
          if (movedIntoPoliceLane || tightSpeedCut) {
            this.policeCutoffCooldown = 6.0;
            this.prevTrackD = this.currentD;
            this.prevTrackS = this.currentS;
            this.enterPrison('Небезпечне підрізання патрульного авто поліції (ст. 122 ч.5 ККУ)', 300);
            return;
          }
        }
      }
    }

    this.prevTrackD = this.currentD;
    this.prevTrackS = this.currentS;

    // 2b. Sustained driving against traffic direction (allows legal 180° U-turn into opposite carriageway!)
    const turningAcrossInExempt = doubleSolidExempt && Math.abs(latSin) > 0.32;
    const wrongWayOnLeft =
      this.currentD < -0.6 && this.currentD >= -ROAD_HALF_WIDTH - 0.5 && facingDot > 0.2;
    const wrongWayOnRight =
      this.currentD > 0.6 && this.currentD <= ROAD_HALF_WIDTH + 0.5 && facingDot < -0.2;
    if (
      !onSecondaryRoad &&
      !turningAcrossInExempt &&
      (wrongWayOnLeft || wrongWayOnRight) &&
      speedKmh > 12
    ) {
      hasActiveViolation = true;
      this.oncomingViolationTimer += dt;
      if (this.oncomingViolationTimer > 1.1 && this.oncomingNoticeCooldown <= 0) {
        this.oncomingViolationTimer = 0;
        this.oncomingNoticeCooldown = 5.5;
        this.violationsCount++;
        this.score = Math.max(0, this.score - 4);
        this.addFine('ст. 122 ч.2 КУпАП', 'Виїзд на смугу зустрічного руху', 510, sample.zone, speedKmh);
        this.emitNotice('Виїзд на зустрічну смугу! · Штраф 510 ₴', 'violation');
      }
    } else {
      this.oncomingViolationTimer = 0;
    }

    // 2c. Turning not from the proper outermost lane (ПДР п. 10.4)
    if (!onSecondaryRoad && this.carSpeed > 2.2 && facingDot > 0.3) {
      if (Math.abs(latSin) < 0.24 && this.currentD > 0.2 && this.currentD <= ROAD_HALF_WIDTH) {
        this.turnOriginD = this.currentD;
      } else if (this.currentD > ROAD_HALF_WIDTH + 3.0 || this.currentD < -0.5) {
        this.turnOriginD = null;
      } else if (this.turnOriginD !== null && this.wrongLaneTurnCooldown <= 0) {
        const rightTurnFromInnerLane =
          this.turnOriginD < 3.85 &&
          (latSin > 0.5 || (this.currentD > ROAD_HALF_WIDTH - 0.35 && latSin > 0.34));
        const leftTurnFromOuterLane = this.turnOriginD > 4.45 && latSin < -0.52;

        if (rightTurnFromInnerLane) {
          hasActiveViolation = true;
          this.wrongLaneTurnCooldown = 5.5;
          this.turnOriginD = null;
          this.violationsCount++;
          this.score = Math.max(0, this.score - 5);
          this.addFine(
            'ст. 122 ч.2 КУпАП',
            'Поворот праворуч не з крайньої правої смуги',
            510,
            sample.zone,
            speedKmh,
          );
          this.emitNotice('Поворот праворуч не з крайньої смуги! · Штраф 510 ₴', 'violation');
        } else if (leftTurnFromOuterLane) {
          hasActiveViolation = true;
          this.wrongLaneTurnCooldown = 5.5;
          this.turnOriginD = null;
          this.violationsCount++;
          this.score = Math.max(0, this.score - 5);
          this.addFine(
            'ст. 122 ч.2 КУпАП',
            'Поворот ліворуч (розворот) не з крайньої лівої смуги',
            510,
            sample.zone,
            speedKmh,
          );
          this.emitNotice('Поворот ліворуч не з крайньої смуги! · Штраф 510 ₴', 'violation');
        }
      }
    } else {
      this.turnOriginD = null;
    }

    // 3. Traffic Light red light violation & clean stop reward (forward direction; resets on U-turn/secondary)
    for (const tl of this.road.trafficLights) {
      if (onSecondaryRoad || facingDot < 0.25) {
        this.passedStopLines.delete(tl.id);
        continue;
      }
      const deltaStop = this.road.signedDeltaS(this.currentS, tl.stopLineS);
      const prevDelta = this.passedStopLines.get(tl.id);

      if (
        tl.state === 'red' &&
        deltaStop > 0.5 &&
        deltaStop < 16 &&
        speedKmh < 3 &&
        this.currentD > -0.5 &&
        this.currentD <= ROAD_HALF_WIDTH + 0.5 &&
        !this.rewardedStops.has(tl.id)
      ) {
        this.rewardedStops.add(tl.id);
        this.score = Math.min(100, this.score + 2);
        this.emitNotice('Дотримання ПДР: зупинка на червоне світло (+2)', 'good');
      }
      if (tl.state === 'green') {
        this.rewardedStops.delete(tl.id);
      }

      if (prevDelta !== undefined && prevDelta > 0 && deltaStop <= 0 && Math.abs(deltaStop) < 6) {
        if (
          tl.state === 'red' &&
          this.currentD > -0.5 &&
          this.currentD <= ROAD_HALF_WIDTH + 0.5 &&
          this.carSpeed > 2
        ) {
          hasActiveViolation = true;
          this.violationsCount++;
          this.score = Math.max(0, this.score - 8);
          this.addFine('ст. 122 ч.2 КУпАП', 'Проїзд на червоне світло світлофора', 510, sample.zone, speedKmh);
          this.emitNotice('Проїзд на червоне світло! · Штраф 510 ₴', 'violation');
        }
      }
      this.passedStopLines.set(tl.id, deltaStop);
    }

    // 3b. Secondary intersection traffic lights compliance & stop reward
    if (this.road.trackId === 'city_highway' && this.road.secondaryTrafficLights.length > 0) {
      for (const stl of this.road.secondaryTrafficLights) {
        const toPX = this.carX - stl.stopX;
        const toPZ = this.carZ - stl.stopZ;
        const deltaStop = -(toPX * stl.dirX + toPZ * stl.dirZ);
        const latD = toPX * (-stl.dirZ) + toPZ * stl.dirX;
        const approachDot =
          (-Math.sin(this.carHeading)) * stl.dirX +
          (-Math.cos(this.carHeading)) * stl.dirZ;

        if (
          !onSecondaryRoad ||
          approachDot < 0.45 ||
          latD < -0.5 ||
          latD > 5.8 ||
          Math.abs(deltaStop) > 22
        ) {
          this.passedSecStopLines.delete(stl.id);
          continue;
        }

        const node = this.road.trafficLights.find((n) => n.id === stl.groupId);
        const sigState = (stl.useCrossState ? node?.crossState : node?.state) ?? 'green';
        const prevDelta = this.passedSecStopLines.get(stl.id);

        if (
          sigState === 'red' &&
          deltaStop > 0.4 &&
          deltaStop < 14 &&
          speedKmh < 3 &&
          !this.rewardedSecStops.has(stl.id)
        ) {
          this.rewardedSecStops.add(stl.id);
          this.score = Math.min(100, this.score + 2);
          this.emitNotice('Дотримання ПДР: зупинка на світлофорі перехрестя (+2)', 'good');
        }
        if (sigState === 'green') {
          this.rewardedSecStops.delete(stl.id);
        }

        if (prevDelta !== undefined && prevDelta > 0 && deltaStop <= 0 && Math.abs(deltaStop) < 5) {
          if (sigState === 'red' && this.carSpeed > 2) {
            hasActiveViolation = true;
            this.violationsCount++;
            this.score = Math.max(0, this.score - 8);
            this.addFine(
              'ст. 122 ч.2 КУпАП',
              'Проїзд перехрестя на червоне світло світлофора',
              510,
              sample.zone,
              speedKmh,
            );
            this.emitNotice('Проїзд перехрестя на червоне світло! · Штраф 510 ₴', 'violation');
          }
        }
        this.passedSecStopLines.set(stl.id, deltaStop);
      }
    }

    // 5. Driving onto grass / sidewalk / shoulder -> keep driving smoothly, issue fine with cooldown
    if (this.road.trackId === 'city_highway' && !this.isOnFoot) {
      const ugCheck = this.road.getUndergroundSurfaceAt(this.carX, this.carZ);
      const extraCheck = this.road.getExtraDrivableRectAt(this.carX, this.carZ);
      const secCheck = this.road.getSecondarySurfaceInfo(this.carX, this.carZ);
      const drivableCheck = this.road.getDrivableBoundsAt(this.currentS, this.currentD);
      const parkingCheck = this.road.getParkingZoneAtS(this.currentS);
      const onMainAsphalt = Math.abs(this.currentD) <= ROAD_HALF_WIDTH + 0.65;
      const onDrivableArm =
        drivableCheck !== null &&
        (drivableCheck.isIntersection
          ? this.currentD >= drivableCheck.dMin - 0.5 && this.currentD <= drivableCheck.dMax + 0.5
          : this.currentD > 0 && this.currentD <= drivableCheck.dMax + 0.5);
      const onParkingApron =
        parkingCheck !== null && this.currentD > 0 && this.currentD <= parkingCheck.dMax + 0.6;
      const onSecondaryAsphalt = secCheck.signedDist <= 2.35;
      const onGrassOrShoulder =
        !ugCheck.inZone &&
        !extraCheck &&
        !onMainAsphalt &&
        !onDrivableArm &&
        !onParkingApron &&
        !onSecondaryAsphalt;

      if (onGrassOrShoulder && speedKmh > 6) {
        hasActiveViolation = true;
        if (this.grassViolationCooldown <= 0) {
          this.grassViolationCooldown = 5.0;
          this.violationsCount++;
          this.score = Math.max(0, this.score - 4);
          const grassTitle =
            sample.zone === 'city'
              ? 'Їзда по газону / тротуару'
              : 'З’їзд на траву / узбіччя';
          this.addFine('ст. 122 ч.1 КУпАП', grassTitle, 255, sample.zone, speedKmh);
          this.emitNotice(`${grassTitle}! · Штраф 255 ₴`, 'violation');
        }
      }
    }

    // 4. Railway Crossing signal compliance & reward
    const rc = this.road.railCrossing;
    const railStopDelta = this.road.signedDeltaS(this.currentS, rc.stopLineS);
    if (
      (rc.state === 'warning' || rc.state === 'closed') &&
      railStopDelta > 0.5 &&
      railStopDelta < 18 &&
      speedKmh < 3 &&
      this.currentD > -0.5 &&
      !this.rewardedRailStop
    ) {
      this.rewardedRailStop = true;
      this.score = Math.min(100, this.score + 2);
      this.emitNotice('Зупинка перед залізничним переїздом (+2)', 'good');
    }
    if (rc.state === 'open') {
      this.rewardedRailStop = false;
    }
    if (
      this.prevRailStopDelta !== undefined &&
      this.prevRailStopDelta > 0 &&
      railStopDelta <= 0 &&
      Math.abs(railStopDelta) < 6
    ) {
      if ((rc.state === 'closed' || rc.barrierClosedRatio > 0.3) && this.carSpeed > 2) {
        hasActiveViolation = true;
        this.violationsCount++;
        this.score = Math.max(0, this.score - 10);
        this.addFine(
          'ст. 123 ч.2 КУпАП',
          'Проїзд залізничного переїзду на заборонний сигнал',
          850,
          'countryside',
          speedKmh,
        );
        this.emitNotice('Проїзд залізничного переїзду на червоне! · Штраф 850 ₴', 'violation');
      }
    }
    this.prevRailStopDelta = railStopDelta;

    // 5. Successful Parking detection (House Garage, Street Parking, Mall Parking Lot)
    const pz = this.road.getParkingZoneAtS(this.currentS);
    if (
      pz &&
      speedKmh < 1.5 &&
      !this.rewardedParkingZones.has(pz.id) &&
      (pz.id !== 'house_garage' || this.distanceMeters > 40) &&
      this.currentD >= pz.parkCheckDMin &&
      this.currentD <= pz.parkCheckDMax &&
      this.road.isSWithinSpan(this.currentS, pz.parkCheckSMin, pz.parkCheckSMax)
    ) {
      this.rewardedParkingZones.add(pz.id);
      this.score = Math.min(100, this.score + 3);
      this.emitNotice(`Успішне паркування: ${pz.label} (+3)`, 'good');
    }

    // 6. Safe following distance check
    const nearestAhead = this.getNearestTrafficAhead();
    if (nearestAhead < 7.0 && speedKmh > 36 && this.tailgateCooldown <= 0) {
      hasActiveViolation = true;
      this.tailgateCooldown = 6.5;
      this.violationsCount++;
      this.addFine('ст. 122 ч.1 КУпАП', 'Порушення безпечної дистанції', 170, sample.zone, speedKmh);
      this.emitNotice('Небезпечна дистанція · Штраф 170 ₴', 'warning');
    }

    if (hasActiveViolation) {
      this.cleanStreakSec = 0;
    } else if (speedKmh > 15) {
      this.cleanStreakSec += dt;
      if (this.cleanStreakSec >= 12) {
        this.cleanStreakSec = 0;
        if (this.score < 100) {
          this.score = Math.min(100, this.score + 1);
        }
      }
    }
  }

  private getNearestTrafficAhead(): number {
    let minD = 999;
    for (const a of this.trafficAgents) {
      if (a.isRoundabout) continue;
      if (Math.abs(a.d - this.currentD) > 2.0) continue;
      const ds = this.road.signedDeltaS(this.currentS, a.s);
      if (ds > 2 && ds < minD) minD = ds;
    }
    return minD;
  }

  private updateCharacterPhysics(
    dt: number,
    steerInput: number,
    throttleInput: number,
    brakeInput: number,
  ): void {
    const moveAxis = throttleInput - brakeInput;
    if (this.isJailed && this.jailPose !== 'standing') {
      if (Math.abs(moveAxis) > 0.15) {
        this.setJailPose('standing');
      } else {
        setHumanPose(this.playerHumanRig, this.jailPose);
        this.playerHumanRig.root.position.set(this.charX, this.charY, this.charZ);
        this.playerHumanRig.root.rotation.y = this.charHeading + Math.PI;
        return;
      }
    }
    if (!this.isJailed && this.isSittingOnBench) {
      if (Math.abs(moveAxis) > 0.15) {
        this.toggleSitOnBench();
      } else {
        setHumanPose(this.playerHumanRig, 'sitting');
        this.playerHumanRig.root.position.set(this.charX, this.charY, this.charZ);
        this.playerHumanRig.root.rotation.y = this.charHeading + Math.PI;
        return;
      }
    }

    this.charHeading -= steerInput * 2.55 * dt;
    const walkSpeed = this.isJailed ? 2.5 : 4.2;
    const speed = moveAxis * walkSpeed;

    const fwdX = -Math.sin(this.charHeading);
    const fwdZ = -Math.cos(this.charHeading);
    this.charX += fwdX * speed * dt;
    this.charZ += fwdZ * speed * dt;

    const charR = 0.38;
    for (const obs of this.world.obstacles) {
      if (obs.minY !== undefined && this.charY + 1.65 < obs.minY) continue;
      if (obs.maxY !== undefined && this.charY > obs.maxY) continue;
      if (obs.kind === 'circle') {
        const dx = this.charX - obs.x;
        const dz = this.charZ - obs.z;
        const minR = obs.radius + charR;
        const dSq = dx * dx + dz * dz;
        if (dSq < minR * minR) {
          const d = Math.sqrt(dSq) || 0.01;
          this.charX = obs.x + (dx / d) * minR;
          this.charZ = obs.z + (dz / d) * minR;
        }
      } else {
        const dx = this.charX - obs.x;
        const dz = this.charZ - obs.z;
        if (dx * dx + dz * dz > 1600) continue;
        const lx = dx * obs.cos - dz * obs.sin;
        const lz = dx * obs.sin + dz * obs.cos;
        const clampedX = THREE.MathUtils.clamp(lx, -obs.halfW, obs.halfW);
        const clampedZ = THREE.MathUtils.clamp(lz, -obs.halfD, obs.halfD);
        const diffLx = lx - clampedX;
        const diffLz = lz - clampedZ;
        const dSq = diffLx * diffLx + diffLz * diffLz;
        if (dSq < charR * charR) {
          let sepLx = 0;
          let sepLz = 0;
          let push = 0;
          if (dSq > 0.0001) {
            const d = Math.sqrt(dSq);
            sepLx = diffLx / d;
            sepLz = diffLz / d;
            push = charR - d + 0.02;
          } else {
            const penX = obs.halfW - Math.abs(lx);
            const penZ = obs.halfD - Math.abs(lz);
            if (penX < penZ) {
              sepLx = Math.sign(lx) || 1;
              push = penX + charR + 0.02;
            } else {
              sepLz = Math.sign(lz) || 1;
              push = penZ + charR + 0.02;
            }
          }
          this.charX += (sepLx * obs.cos + sepLz * obs.sin) * push;
          this.charZ += (-sepLx * obs.sin + sepLz * obs.cos) * push;
        }
      }
    }

    if (this.isJailed) {
      this.charY = this.world.prisonCellPos.y;
    } else {
      // Keep character outside parked car body
      const carDx = this.charX - this.carX;
      const carDz = this.charZ - this.carZ;
      if (carDx * carDx + carDz * carDz < 1.35 * 1.35 && Math.abs(this.charY - this.carY) < 1.8) {
        const d = Math.hypot(carDx, carDz) || 0.01;
        this.charX = this.carX + (carDx / d) * 1.36;
        this.charZ = this.carZ + (carDz / d) * 1.36;
      }

      const ug = this.road.getUndergroundSurfaceAt(this.charX, this.charZ);
      const extraCharRect = this.road.getExtraDrivableRectAt(this.charX, this.charZ);
      let targetY = 0.12;
      if (ug.inZone) {
        targetY = ug.y;
      } else if (extraCharRect) {
        targetY = extraCharRect.y + 0.02;
      } else {
        const sd = this.road.worldToTrackSD(this.charX, this.charZ);
        const onSec = this.road.isNearSecondaryRoad(this.charX, this.charZ, 3.2);
        if (Math.abs(sd.d) <= ROAD_HALF_WIDTH + 3.2 || onSec) {
          targetY = Math.abs(sd.d) > ROAD_HALF_WIDTH + 6 ? 0.12 : sd.sample.pos.y + 0.12;
        } else {
          targetY = Math.max(-0.1, this.road.groundHeightAt(this.charX, this.charZ));
        }
      }
      this.charY = THREE.MathUtils.damp(this.charY, targetY, 18, dt);
    }

    if (Math.abs(moveAxis) > 0.05) {
      this.charWalkPhase += dt * Math.abs(speed) * 3.4;
    }
    animateHumanWalk(this.playerHumanRig, this.charWalkPhase, Math.abs(moveAxis));
    this.playerHumanRig.root.position.set(this.charX, this.charY, this.charZ);
    this.playerHumanRig.root.rotation.y = this.charHeading + Math.PI;
  }

  private snapCameraImmediate(): void {
    this.updateCamera(10, 0);
  }

  private updateCamera(dt: number, steerInput: number): void {
    const cockpitNow = !this.isJailed && !this.isOnFoot && this.cameraMode === 'cockpit';
    if (cockpitNow !== this.lastCockpitModeActive) {
      this.lastCockpitModeActive = cockpitNow;
      this.playerRig.setCockpitViewMode?.(cockpitNow);
    }

    if (this.isJailed) {
      const cx = PRISON_CELL_CENTER.x;
      const cz = PRISON_CELL_CENTER.z;
      if (this.jailPose === 'sitting' || this.jailPose === 'lying') {
        const bed = this.world.prisonBedPos;
        _camPosTarget.set(cx - 1.55, 1.85, cz - 0.55);
        _camLookTarget.set(bed.x - 0.1, bed.y + (this.jailPose === 'lying' ? 0.12 : 0.45), bed.z);
      } else {
        const fwdX = -Math.sin(this.charHeading);
        const fwdZ = -Math.cos(this.charHeading);
        const camX = THREE.MathUtils.clamp(this.charX - fwdX * 2.1, cx - 2.75, cx + 2.75);
        const camZ = THREE.MathUtils.clamp(this.charZ - fwdZ * 2.1, cz - 2.75, cz + 2.75);
        _camPosTarget.set(camX, this.charY + 1.95, camZ);
        _camLookTarget.set(this.charX + fwdX * 1.4, this.charY + 1.25, this.charZ + fwdZ * 1.4);
      }
      const dampLambda = dt > 1 ? 100 : 10;
      this.camera.position.lerp(_camPosTarget, Math.min(1, dt * dampLambda));
      this.camera.lookAt(_camLookTarget);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 64, 6, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.isOnFoot) {
      const fwdX = -Math.sin(this.charHeading);
      const fwdZ = -Math.cos(this.charHeading);
      const rightX = Math.cos(this.charHeading);
      const rightZ = -Math.sin(this.charHeading);
      const ugChar = this.road.getUndergroundSurfaceAt(this.charX, this.charZ);
      if (this.cameraMode === 'topdown') {
        _camPosTarget.set(this.charX, this.charY + 20, this.charZ - 2.5);
        _camLookTarget.set(this.charX, this.charY + 0.8, this.charZ);
      } else if (this.isSittingOnBench) {
        _camPosTarget.set(
          this.charX + fwdX * 2.4 + rightX * 1.35,
          this.charY + 1.48,
          this.charZ + fwdZ * 2.4 + rightZ * 1.35,
        );
        _camLookTarget.set(this.charX, this.charY + 0.68, this.charZ);
      } else {
        const rawCamY = this.charY + 1.95;
        const clampedCamY =
          ugChar.inBasement || this.charY < -0.5 ? Math.min(rawCamY, -0.78) : rawCamY;
        _camPosTarget.set(this.charX - fwdX * 3.4, clampedCamY, this.charZ - fwdZ * 3.4);
        _camLookTarget.set(this.charX + fwdX * 4.5, this.charY + 1.28, this.charZ + fwdZ * 4.5);
      }
      const dampLambda = dt > 1 ? 100 : 11;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camPosTarget.x, dampLambda, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camPosTarget.y, dampLambda, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camPosTarget.z, dampLambda, dt);
      this.camera.lookAt(_camLookTarget);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 62, 6, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    const fwdX = -Math.sin(this.carHeading);
    const fwdZ = -Math.cos(this.carHeading);
    const rightX = Math.cos(this.carHeading);
    const rightZ = -Math.sin(this.carHeading);
    _forwardVec.set(fwdX, 0, fwdZ);

    const speedKmh = Math.abs(this.carSpeed) * 3.6;
    const joltX =
      this.impactShake > 0 ? Math.sin(this.elapsedSimSec * 65) * 0.085 * this.impactShake : 0;
    const joltY =
      this.impactShake > 0 ? Math.cos(this.elapsedSimSec * 52) * 0.065 * this.impactShake : 0;

    const eyeY = this.playerRig.cockpitEyeY ?? 1.18;
    const eyeFwdZ = this.playerRig.cockpitFwdZ ?? -0.05;
    const driverXOffset =
      this.playerRig.cockpitDriverX ?? (this.carCustomization.model === 'bus' ? 0.52 : 0.36);
    const ugCam = this.road.getUndergroundSurfaceAt(this.carX, this.carZ);
    const inUndergroundCeilingZone = ugCam.inBasement || this.carY < -0.6;

    if (this.cameraMode === 'cockpit') {
      this.camYawOffset = THREE.MathUtils.damp(this.camYawOffset, -steerInput * 0.11, 7, dt);
      _camPosTarget.set(
        this.carX - rightX * driverXOffset + fwdX * eyeFwdZ + joltX,
        this.carY + eyeY + joltY,
        this.carZ - rightZ * driverXOffset + fwdZ * eyeFwdZ,
      );
      const lookHeading = this.carHeading + this.camYawOffset;
      _camLookTarget.set(
        _camPosTarget.x - Math.sin(lookHeading) * 28,
        this.carY + eyeY - 0.12 + this.bodyPitch * 4,
        _camPosTarget.z - Math.cos(lookHeading) * 28,
      );

      this.camera.position.copy(_camPosTarget);
      this.camera.lookAt(_camLookTarget);
      const targetFov = 63 + Math.min(9, (speedKmh / 180) * 9);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.cameraMode === 'bumper') {
      // Cam_Bumper: low front splitter perspective for high-speed GT sensation
      const bumperFwd =
        this.playerRig.bumperCamFwdZ ?? Math.max(1.8, (this.playerRig.chassisLength || 4.52) * 0.51);
      const bumperY = this.playerRig.bumperCamY ?? 0.48;
      _camPosTarget.set(
        this.carX + fwdX * bumperFwd + joltX,
        this.carY + bumperY + joltY,
        this.carZ + fwdZ * bumperFwd,
      );
      _camLookTarget.set(
        this.carX + fwdX * 36,
        this.carY + Math.max(0.32, bumperY - 0.04) + this.bodyPitch * 2.5,
        this.carZ + fwdZ * 36,
      );
      this.camera.position.copy(_camPosTarget);
      this.camera.lookAt(_camLookTarget);
      const targetFov = 68 + Math.min(11, (speedKmh / 200) * 11);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.cameraMode === 'hood') {
      const hoodFwd =
        this.playerRig.hoodCamFwdZ ?? Math.max(0.95, (this.playerRig.chassisLength || 4.4) * 0.38);
      const hoodY = this.playerRig.hoodCamY ?? eyeY + 0.06;
      _camPosTarget.set(
        this.carX + fwdX * hoodFwd + joltX,
        this.carY + hoodY + joltY,
        this.carZ + fwdZ * hoodFwd,
      );
      _camLookTarget.set(
        this.carX + fwdX * 32,
        this.carY + hoodY - 0.24,
        this.carZ + fwdZ * 32,
      );
      this.camera.position.copy(_camPosTarget);
      this.camera.lookAt(_camLookTarget);
      const targetFov = 65 + Math.min(9, (speedKmh / 160) * 9);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.cameraMode === 'topdown') {
      const heightOffset = inUndergroundCeilingZone ? 3.2 : 24 + Math.min(8, (speedKmh / 140) * 8);
      _camPosTarget.set(
        this.carX - fwdX * 4.5 + joltX * 2,
        this.carY + heightOffset + joltY * 2,
        this.carZ - fwdZ * 4.5,
      );
      _camLookTarget.set(
        this.carX + fwdX * 7.5,
        this.carY,
        this.carZ + fwdZ * 7.5,
      );
      const dampLambda = dt > 1 ? 100 : 8;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camPosTarget.x, dampLambda, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camPosTarget.y, dampLambda, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camPosTarget.z, dampLambda, dt);
      this.camera.lookAt(_camLookTarget);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 58, 6, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.cameraMode === 'orbit') {
      if (this.orbitAutoRotate && !this.isDraggingOrbit) {
        this.orbitYaw += dt * 0.45;
      }
      const lenScale = Math.max(1.0, (this.playerRig.chassisLength || 4.52) / 4.52);
      const dist = this.orbitDistance * lenScale;
      const horizDist = Math.cos(this.orbitPitch) * dist;
      const vertDist = Math.sin(this.orbitPitch) * dist;
      const dirX = rightX * Math.sin(this.orbitYaw) + fwdX * Math.cos(this.orbitYaw);
      const dirZ = rightZ * Math.sin(this.orbitYaw) + fwdZ * Math.cos(this.orbitYaw);
      const centerY = this.carCustomization.model === 'bus' ? 1.25 : 0.72;
      const rawOrbitY = this.carY + centerY + vertDist + joltY;

      _camPosTarget.set(
        this.carX + dirX * horizDist + joltX,
        inUndergroundCeilingZone ? Math.min(rawOrbitY, -0.78) : rawOrbitY,
        this.carZ + dirZ * horizDist,
      );
      _camLookTarget.set(this.carX, this.carY + centerY, this.carZ);

      const dampLambda = dt > 1 || this.isDraggingOrbit ? 30 : 12;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camPosTarget.x, dampLambda, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camPosTarget.y, dampLambda, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camPosTarget.z, dampLambda, dt);
      this.camera.lookAt(_camLookTarget);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 52, 6, dt);
      this.camera.updateProjectionMatrix();
    } else {
      const lenBonus = Math.max(0, (this.playerRig.chassisLength || 4.44) - 4.5) * 0.65;
      const chaseDist = 5.9 + lenBonus + Math.min(1.2, (speedKmh / 140) * 1.2);
      const chaseHeight = 2.35 + (this.carCustomization.model === 'bus' ? 1.15 : 0);
      const rawChaseY = this.carY + chaseHeight + joltY * 1.5;
      _camPosTarget.set(
        this.carX - fwdX * chaseDist + joltX * 1.5,
        inUndergroundCeilingZone ? Math.min(rawChaseY, -0.78) : rawChaseY,
        this.carZ - fwdZ * chaseDist,
      );
      _camLookTarget.set(
        this.carX + fwdX * 14,
        this.carY + (this.carCustomization.model === 'bus' ? 1.55 : 1.0),
        this.carZ + fwdZ * 14,
      );
      const dampLambda = dt > 1 ? 100 : 10;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camPosTarget.x, dampLambda, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camPosTarget.y, dampLambda, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camPosTarget.z, dampLambda, dt);
      this.camera.lookAt(_camLookTarget);

      const targetFov = 60 + Math.min(10, (speedKmh / 160) * 10);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private syncSunShadowToPlayer(): void {
    if (this.isSoftwareGl) return;
    const focusX = this.isOnFoot ? this.charX : this.carX;
    const focusY = this.isOnFoot ? this.charY : this.carY;
    const focusZ = this.isOnFoot ? this.charZ : this.carZ;
    _sunTargetPos.set(focusX, focusY, focusZ);
    this.world.sunLight.target.position.copy(_sunTargetPos);
    const offset = this.timeOfDay === 'sunset' ? [-180, 65, 80] : [130, 190, 110];
    this.world.sunLight.position.set(
      focusX + offset[0],
      focusY + offset[1],
      focusZ + offset[2],
    );
  }

  private publishTelemetry(inputState: ReturnType<InputManager['poll']>): void {
    const sample = this.road.getSampleAtS(this.currentS);
    const trafficDots: TrafficDot[] = this.trafficAgents.map((a) => ({
      x: a.x,
      z: a.z,
      heading: a.heading,
      isStopped: a.speed < 1.2,
      isRival: a.isRival,
      color: a.rivalColor,
    }));

    const isSpeedCircuit = this.road.trackId === 'speed_circuit';
    const raceTargetMeters = this.road.totalLength + 4.8;
    const rawLap = this.road.wrapS(this.currentS - this.road.playerStartS);
    const lapMeters = isSpeedCircuit
      ? Math.max(0, Math.min(raceTargetMeters, this.playerRaceMeters))
      : rawLap > this.road.totalLength - 18 && this.distanceMeters < 45
        ? 0
        : rawLap;
    const remainingMeters = Math.max(
      0,
      (isSpeedCircuit ? raceTargetMeters : this.road.totalLength) - lapMeters,
    );

    const standings: RacerStanding[] = [];
    if (isSpeedCircuit && this.trackRaceMode === 'race_3') {
      const rawEntries: RacerStanding[] = [
        {
          id: 'player',
          name: 'Ви (Гравець)',
          carLabel: this.carCustomization.customModelName || this.currentSpec.displayName,
          color: '#f59e0b',
          place: 1,
          progressRatio: Math.min(1, Math.max(0, this.playerRaceMeters / raceTargetMeters)),
          distanceMeters: Math.round(Math.max(0, this.playerRaceMeters)),
          speedKmh: Math.round(Math.abs(this.carSpeed) * 3.6),
          finished: this.playerFinished,
          finishTimeSec: this.playerFinishTimeSec,
          isPlayer: true,
        },
      ];

      for (const a of this.trafficAgents) {
        if (!a.isRival || !a.rivalId) continue;
        const dist = Math.max(0, a.racerLapMeters ?? 0);
        rawEntries.push({
          id: a.rivalId,
          name: a.rivalName || 'Суперник',
          carLabel: a.rivalCarLabel || 'GT3 Спорткар',
          color: a.rivalColor || '#ef4444',
          place: 2,
          progressRatio: Math.min(1, dist / raceTargetMeters),
          distanceMeters: Math.round(dist),
          speedKmh: Math.round(Math.abs(a.speed) * 3.6),
          finished: Boolean(a.raceFinished),
          finishTimeSec: a.raceFinishTimeSec ?? null,
          isPlayer: false,
        });
      }

      rawEntries.sort((a, b) => {
        if (a.finished && b.finished) {
          return (a.finishTimeSec ?? 9999) - (b.finishTimeSec ?? 9999);
        }
        if (a.finished !== b.finished) return a.finished ? -1 : 1;
        return b.distanceMeters - a.distanceMeters;
      });
      rawEntries.forEach((r, idx) => {
        r.place = (idx + 1) as 1 | 2 | 3;
      });
      standings.push(...rawEntries);
    }

    const countdownNum =
      isSpeedCircuit && this.racePhase === 'countdown'
        ? Math.max(1, Math.min(3, Math.ceil(this.raceCountdownTimer)))
        : isSpeedCircuit && this.racePhase === 'racing' && this.raceGoBannerTimer > 0
          ? 0
          : -1;

    const activeX = this.isOnFoot ? this.charX : this.carX;
    const activeZ = this.isOnFoot ? this.charZ : this.carZ;
    const ugNow = this.road.getUndergroundSurfaceAt(activeX, activeZ);
    const inUndergroundParking =
      !this.isJailed && (ugNow.inBasement || ugNow.inRamp || (this.isOnFoot ? this.charY : this.carY) < -0.45);
    const canEnterCar =
      this.isOnFoot &&
      !this.isJailed &&
      Math.hypot(this.charX - this.carX, this.charZ - this.carZ) <= 4.8 &&
      Math.abs(this.charY - this.carY) < 2.2;

    const imp = this.world.impoundSpotPos;
    const impoundDistMeters = this.impoundActive
      ? Math.round(Math.hypot(activeX - imp.x, activeZ - imp.z))
      : 0;
    const taxiDistMeters =
      this.taxiOrderPhase === 'to_pickup' && this.taxiOrder
        ? Math.round(Math.hypot(this.carX - this.taxiOrder.pickupX, this.carZ - this.taxiOrder.pickupZ))
        : this.taxiOrderPhase === 'to_dropoff' && this.taxiOrder
          ? Math.round(Math.hypot(this.carX - this.taxiOrder.dropoffX, this.carZ - this.taxiOrder.dropoffZ))
          : 0;

    let laneStatus: DrivingTelemetry['laneStatus'] = 'ok';
    if (inUndergroundParking) {
      laneStatus = 'underground';
    } else if (this.road.trackId === 'city_highway') {
      const secNow = this.road.getSecondarySurfaceInfo(this.carX, this.carZ);
      const extraNow = this.road.getExtraDrivableRectAt(this.carX, this.carZ);
      if (extraNow || (Math.abs(this.currentD) > ROAD_HALF_WIDTH - 0.5 && secNow.signedDist <= 2.5)) {
        laneStatus = secNow.inRoundabout ? 'roundabout' : 'secondary';
      } else {
        const fDot =
          (-Math.sin(this.carHeading)) * sample.tangent.x +
          (-Math.cos(this.carHeading)) * sample.tangent.z;
        if (
          (this.currentD < -0.5 && fDot > 0.2) ||
          (this.currentD > 0.5 && fDot < -0.2)
        ) {
          laneStatus = 'oncoming';
        }
      }
    }

    this.onTelemetry({
      trackId: this.road.trackId,
      trackLabel: this.road.trackLabel,
      unlimitedSpeed: this.road.unlimitedSpeed,
      trackRaceMode: this.trackRaceMode,
      racePhase: isSpeedCircuit ? this.racePhase : 'idle',
      raceCountdown: countdownNum,
      raceElapsedSec: this.raceElapsedSec,
      bestSoloLapSec: this.bestSoloLapSec,
      playerFinishPlace: this.playerFinishPlace,
      standings,
      speedKmh: this.isOnFoot ? 0 : Math.round(Math.abs(this.carSpeed) * 3.6),
      rpm: this.isOnFoot ? 0 : Math.round(this.rpm),
      maxRpm: this.currentSpec.redlineRpm,
      gear: this.gearIndex === 0 ? 'R' : `D${this.gearIndex}`,
      steerAngle: this.visualSteer,
      throttle: inputState.throttle,
      brake: inputState.brake,
      zone: sample.zone,
      speedLimitKmh: sample.speedLimitKmh,
      maxSpeedKmh: this.road.unlimitedSpeed
        ? Math.max(this.input.config.maxSpeedKmh || 140, 260)
        : this.input.config.maxSpeedKmh || 140,
      leftBlinker: this.leftBlinker,
      rightBlinker: this.rightBlinker,
      headlights: this.headlights,
      mirrorsEnabled: this.mirrorsEnabled,
      tcEnabled: this.tcEnabled,
      absEnabled: this.absEnabled,
      doorsOpen: this.doorsOpen,
      activeWingRatio: this.activeWingRatio,
      airbrakeActive: this.airbrakeActive,
      aeroFlapsRatio: this.aeroFlapsRatio,
      downforceKg: Math.round(this.downforceKg),
      isDrifting: this.isDrifting,
      assetId: this.currentSpec.assetId,
      distanceKm: Number((this.distanceMeters / 1000).toFixed(2)),
      trackLengthKm: Number((this.road.totalLength / 1000).toFixed(2)),
      lapDrivenKm: Number((lapMeters / 1000).toFixed(2)),
      remainingKm: Number((remainingMeters / 1000).toFixed(2)),
      score: this.score,
      violationsCount: this.violationsCount,
      cleanStreakSec: Math.floor(this.cleanStreakSec),
      totalFinesUah: this.totalFinesUah,
      fines: this.fines,
      lastImpactAt: this.lastImpactAt,
      playerX: activeX,
      playerZ: activeZ,
      playerHeading: this.isOnFoot ? this.charHeading : this.carHeading,
      carX: this.carX,
      carZ: this.carZ,
      carHeading: this.carHeading,
      isOnFoot: this.isOnFoot,
      canEnterCar,
      isSittingOnBench: this.isSittingOnBench,
      nearBenchLabel: this.isSittingOnBench ? null : (this.findNearestBench(2.6)?.label ?? null),
      inUndergroundParking,
      isJailed: this.isJailed,
      jailRemainingSec: Math.ceil(this.jailRemainingSec),
      jailReason: this.jailReason,
      jailPose: this.jailPose,
      impoundActive: this.impoundActive,
      impoundX: imp.x,
      impoundZ: imp.z,
      impoundDistMeters,
      taxiMode: this.taxiMode,
      taxiEarningsUah: this.taxiEarningsUah,
      taxiTripsCompleted: this.taxiTripsCompleted,
      taxiOrderPhase: this.taxiOrderPhase,
      taxiOrder: this.taxiOrder,
      taxiDistMeters,
      taxiActionReady: this.getTaxiActionReady(),
      taxiRoutePath: this.getComputedTaxiRoutePath(),
      taxiWaitingSpots: this.taxiWaitingSpots.map((s) => ({
        id: s.id,
        label: s.label,
        x: s.x,
        z: s.z,
      })),
      taxiMapSpots: this.road.taxiLocations,
      laneOffsetMeters: this.currentD,
      laneStatus,
      nearestTrafficDist: Math.round(this.getNearestTrafficAhead()),
      wheelConnected: inputState.usingWheel,
      wheelName: inputState.wheelName,
      trafficDots,
      trafficLights: [
        ...this.road.trafficLights.map((tl) => ({
          x: tl.pos.x,
          z: tl.pos.z,
          state: tl.state,
        })),
        ...this.road.secondaryTrafficLights.map((stl) => {
          const node = this.road.trafficLights.find((n) => n.id === stl.groupId);
          return {
            x: stl.poleX,
            z: stl.poleZ,
            state: (stl.useCrossState ? node?.crossState : node?.state) ?? 'green',
          };
        }),
      ],
    });
  }

  private getComputedTaxiRoutePath(): Array<{ x: number; z: number }> {
    if (
      !this.taxiMode ||
      this.road.trackId !== 'city_highway' ||
      !this.taxiOrder ||
      (this.taxiOrderPhase !== 'to_pickup' && this.taxiOrderPhase !== 'to_dropoff')
    ) {
      return [];
    }
    const targetX =
      this.taxiOrderPhase === 'to_pickup' ? this.taxiOrder.pickupX : this.taxiOrder.dropoffX;
    const targetZ =
      this.taxiOrderPhase === 'to_pickup' ? this.taxiOrder.pickupZ : this.taxiOrder.dropoffZ;
    const cacheKey = `${this.taxiOrder.id}:${this.taxiOrderPhase}`;
    if (
      cacheKey !== this.taxiRouteCacheKey ||
      this.elapsedSimSec - this.taxiRouteCacheAt >= 0.35
    ) {
      this.taxiRouteCacheKey = cacheKey;
      this.taxiRouteCacheAt = this.elapsedSimSec;
      this.taxiRouteCache = this.road.computeDrivingRoute(
        this.isOnFoot ? this.charX : this.carX,
        this.isOnFoot ? this.charZ : this.carZ,
        targetX,
        targetZ,
        this.isOnFoot ? undefined : this.carHeading,
      );
    }
    return this.taxiRouteCache;
  }

  public getFinishLineMapSpec(): { x: number; z: number; heading: number } | null {
    return this.road.getStartFinishLine();
  }

  public getRoadPathPoints(): { x: number; z: number; zone: 'city' | 'countryside' }[] {
    const pts: { x: number; z: number; zone: 'city' | 'countryside' }[] = [];
    for (let i = 0; i < this.road.samples.length; i += 6) {
      const s = this.road.samples[i];
      pts.push({ x: s.pos.x, z: s.pos.z, zone: s.zone });
    }
    return pts;
  }

  public getSecondaryMapPaths(): { x: number; z: number }[][] {
    const paths = this.road.secondaryPolylines.map((p) => p.points);
    if (this.road.trackId === 'city_highway') {
      // South intersection connector legs linking main avenue (z=220) cleanly to Southern Avenue & Airport Road (z=305)
      paths.push(
        [
          { x: -90, z: 220 },
          { x: -90, z: 305 },
        ],
        [
          { x: 165, z: 220 },
          { x: 165, z: 305 },
        ],
      );
    }
    return paths;
  }

  public getRoundaboutMapSpec(): {
    x: number;
    z: number;
    innerRadius: number;
    outerRadius: number;
  } | null {
    return this.road.roundabout;
  }

  public getMapLandmarks(): {
    x: number;
    z: number;
    label: string;
    kind:
      | 'parking'
      | 'mall'
      | 'garage'
      | 'rail'
      | 'courtyard'
      | 'deadend'
      | 'intersection'
      | 'roundabout';
  }[] {
    const list: {
      x: number;
      z: number;
      label: string;
      kind:
        | 'parking'
        | 'mall'
        | 'garage'
        | 'rail'
        | 'courtyard'
        | 'deadend'
        | 'intersection'
        | 'roundabout';
    }[] = [];
    for (const pz of this.road.parkingZones) {
      list.push({
        x: pz.mapX,
        z: pz.mapZ,
        label: pz.shortTag,
        kind: pz.id === 'mall_parking' ? 'mall' : pz.id === 'house_garage' ? 'garage' : 'parking',
      });
    }
    for (const sc of this.road.sideCorridors) {
      if (sc.kind === 'courtyard' || sc.kind === 'deadend') {
        list.push({
          x: sc.mapX,
          z: sc.mapZ,
          label: sc.shortTag,
          kind: sc.kind,
        });
      }
    }
    if (this.road.roundabout) {
      list.push({
        x: this.road.roundabout.x,
        z: this.road.roundabout.z,
        label: 'Круг',
        kind: 'roundabout',
      });
    }
    if (this.road.hasRailCrossing) {
      list.push({
        x: this.road.railCrossing.pos.x,
        z: this.road.railCrossing.pos.z,
        label: 'ЖД',
        kind: 'rail',
      });
    }
    return list;
  }

  public dispose(): void {
    this.running = false;
    this.modelLoadSeq++;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResizeBound);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerUpBound);
    this.renderer.domElement.removeEventListener('wheel', this.onWheelBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestoredBound);

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });
    this.mirrorBlitScene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    this.mirrorLeftRT.dispose();
    this.mirrorCenterRT.dispose();
    this.mirrorRightRT.dispose();

    this.clearTaxiVisuals();
    this.world.dispose();
    if (this.textures) {
      this.textures.asphaltCity.dispose();
      this.textures.asphaltCityBreak.dispose();
      this.textures.asphaltCityOpen.dispose();
      this.textures.asphaltSecondary.dispose();
      this.textures.asphaltHighway.dispose();
      this.textures.asphaltHighwayBreak.dispose();
      this.textures.asphaltTrack.dispose();
      this.textures.sidewalk.dispose();
      this.textures.grass.dispose();
      this.textures.crosswalk.dispose();
      this.textures.mallSign.dispose();
      this.textures.gantrySign.dispose();
      this.textures.buildingFacades.forEach((t) => t.dispose());
      Object.values(this.textures.signs).forEach((t) => t.dispose());
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
