import * as THREE from 'three';
import type {
  CameraMode,
  CarCustomization,
  DrivingTelemetry,
  InstructorNotice,
  TimeOfDay,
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
import { createRoadTextures } from './textures';
import {
  createPlayerVehicle,
  createTrafficVehicle,
  DEFAULT_CAR_CUSTOMIZATION,
  type PlayerVehicleRig,
  type TrafficVehicleKind,
  type TrafficVehicleRig,
} from './vehicleModels';
import { buildWorld, type WorldEnvironment } from './worldBuilder';

interface TrafficAgent {
  id: number;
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
}

const _camPosTarget = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _forwardVec = new THREE.Vector3();
const _sunTargetPos = new THREE.Vector3();

const GEAR_RATIOS = [3.6, 2.25, 1.52, 1.12, 0.88, 0.72]; // 1..6

export class DrivingEngine {
  private container: HTMLElement;
  private input: InputManager;
  private audio: AudioEngine;
  private onTelemetry: (t: DrivingTelemetry) => void;
  private onNotice: (n: InstructorNotice) => void;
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
  private world!: WorldEnvironment;
  private playerRig!: PlayerVehicleRig;
  private carCustomization: CarCustomization = { ...DEFAULT_CAR_CUSTOMIZATION };
  private trafficAgents: TrafficAgent[] = [];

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
  private rpm = 850;
  private transmission: TransmissionMode = 'auto';
  private cameraMode: CameraMode = 'cockpit';
  private timeOfDay: TimeOfDay = 'day';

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
  private camYawOffset = 0;
  private steerKickOffset = 0;
  private steerKickVel = 0;
  private impactShake = 0;
  private lastImpactAt = 0;
  private brakeReleasedSinceStop = false;

  // Driving training, score, parking & traffic fines state
  private distanceMeters = 0;
  private driveActiveSec = 0;
  private score = 100;
  private violationsCount = 0;
  private cleanStreakSec = 0;
  private noticeIdSeq = 1;
  private fineIdSeq = 1;
  private fines: TrafficFineRecord[] = [];
  private totalFinesUah = 0;
  private speedViolationTimer = 0;
  private oncomingViolationTimer = 0;
  private tailgateCooldown = 0;
  private collisionCooldown = 0;
  private speedNoticeCooldown = 0;
  private oncomingNoticeCooldown = 0;
  private passedStopLines = new Map<number, number>();
  private rewardedStops = new Set<number>();
  private prevRailStopDelta: number | undefined;
  private rewardedRailStop = false;
  private rewardedParkingZones = new Set<string>();

  private onResizeBound: () => void;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;

  constructor(opts: {
    container: HTMLElement;
    input: InputManager;
    audio: AudioEngine;
    initialCarCustomization?: CarCustomization;
    onTelemetry: (t: DrivingTelemetry) => void;
    onNotice: (n: InstructorNotice) => void;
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
    if (opts.initialCarCustomization) {
      this.carCustomization = { ...opts.initialCarCustomization };
    }
    this.onTelemetry = opts.onTelemetry;
    this.onNotice = opts.onNotice;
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

    this.road = new RoadNetwork();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const textures = createRoadTextures(maxAniso);

    this.world = buildWorld(this.scene, this.renderer, this.road, textures, this.isSoftwareGl);

    this.playerRig = createPlayerVehicle(this.carCustomization);
    this.scene.add(this.playerRig.root);

    this.spawnTraffic();
    this.resetPlayerCar();
    this.snapCameraImmediate();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    window.addEventListener('resize', this.onResizeBound);

    this.running = true;
    this.clock.start();
    this.tick();
  }

  private spawnTraffic(): void {
    const kinds: TrafficVehicleKind[] = [
      'sedan',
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

    rig.root.position.set(pos.x, pos.y, pos.z);
    rig.root.rotation.y = heading;
    this.scene.add(rig.root);

    this.trafficAgents.push({
      id,
      rig,
      s,
      baseD,
      d,
      dir,
      speed: sample.zone === 'city' ? 11.5 : 21.0,
      desiredSpeedFactor: kind === 'bus' ? 0.78 : 0.86 + ((id * 19) % 16) * 0.01,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      heading,
      isBraking: false,
      hitPauseTimer: 0,
    });
  }

  private clearTrafficAroundPlayer(backMeters = 36, forwardMeters = 52): void {
    for (const a of this.trafficAgents) {
      if (Math.abs(a.d - this.currentD) > 4.6) continue;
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
        a.y = pos.y;
        a.z = pos.z;
        a.heading = heading;
        a.speed = sample.zone === 'city' ? 8.5 : 14.0;
        a.rig.root.position.set(a.x, a.y, a.z);
        a.rig.root.rotation.set(Math.asin(THREE.MathUtils.clamp(fwd.y, -0.25, 0.25)), heading, 0);
      }
    }
  }

  public resetPlayerCar(): void {
    const startS = this.road.playerStartS;
    const sample = this.road.getSampleAtS(startS);
    const pos = sample.pos.clone().addScaledVector(sample.right, OUTER_LANE_OFFSET);
    this.carX = pos.x;
    this.carY = pos.y;
    this.carZ = pos.z;
    this.carHeading = Math.atan2(-sample.tangent.x, -sample.tangent.z);
    this.carSpeed = 0;
    this.currentS = startS;
    this.currentD = OUTER_LANE_OFFSET;
    this.gearIndex = 1;
    this.rpm = 850;
    this.bodyRoll = 0;
    this.bodyPitch = 0;
    this.visualSteer = 0;
    this.steerKickOffset = 0;
    this.steerKickVel = 0;
    this.impactShake = 0;
    this.brakeReleasedSinceStop = false;

    this.playerRig.root.position.set(this.carX, this.carY, this.carZ);
    this.playerRig.root.rotation.set(0, this.carHeading, 0);
    this.clearTrafficAroundPlayer(36, 52);
    this.snapCameraImmediate();
  }

  public setPaused(paused: boolean): void {
    const wasPaused = this.paused;
    this.paused = paused;
    if (paused) {
      this.audio.update(800, 0, 0, false);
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

  public setCarCustomization(custom: CarCustomization): void {
    this.carCustomization = { ...custom };
    if (!this.scene || !this.playerRig) return;

    const oldRoot = this.playerRig.root;
    this.scene.remove(oldRoot);
    oldRoot.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m.dispose());
        } else {
          obj.material.dispose();
        }
      }
    });

    this.playerRig = createPlayerVehicle(this.carCustomization);
    this.playerRig.root.position.set(this.carX, this.carY, this.carZ);
    this.playerRig.root.rotation.set(0, this.carHeading, 0);
    this.scene.add(this.playerRig.root);
    this.setHeadlights(this.headlights);
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.onCameraChange?.(mode);
  }

  public setTimeOfDay(tod: TimeOfDay): void {
    this.timeOfDay = tod;
    this.world.setTimeOfDay(tod);
    if (tod === 'night' && !this.headlights) {
      this.setHeadlights(true);
    }
  }

  public setTransmission(mode: TransmissionMode): void {
    this.transmission = mode;
  }

  public setHeadlights(on: boolean): void {
    this.headlights = on;
    const intensity = on ? (this.timeOfDay === 'night' ? 9.5 : 3.2) : 0;
    this.playerRig.headlightLeft.intensity = intensity;
    this.playerRig.headlightRight.intensity = intensity;
    this.playerRig.headlightLenses.emissiveIntensity = on ? 2.2 : 0.4;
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
    const dt = Math.min(rawDelta, 0.05);

    this.stepSimulation(dt);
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
    const showMirrors = this.mirrorsEnabled && this.hudActive && !this.paused;

    if (showMirrors) {
      const fwdX = -Math.sin(this.carHeading);
      const fwdZ = -Math.cos(this.carHeading);
      const rightX = Math.cos(this.carHeading);
      const rightZ = -Math.sin(this.carHeading);
      const wideScreen = w >= 1200;

      this.mirrorFrameCounter++;
      const renderAll = !this.isSoftwareGl;

      const eyeY = this.playerRig.cockpitEyeY ?? 1.18;
      const sideW = Math.max(1.12, this.playerRig.chassisWidth * 0.56);

      if (renderAll || this.mirrorFrameCounter % 2 === 0) {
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

      if (wideScreen && (renderAll || this.mirrorFrameCounter % 3 === 1)) {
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

      if (wideScreen && (renderAll || this.mirrorFrameCounter % 3 === 2)) {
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
        const order: CameraMode[] = ['cockpit', 'hood', 'chase', 'topdown'];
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
        const nextTr: TransmissionMode = this.transmission === 'auto' ? 'manual' : 'auto';
        this.setTransmission(nextTr);
        this.onTransmissionChange?.(nextTr);
      }
      if (events.toggleMute) {
        this.onToggleMute?.();
      }
      if (events.resetCar) {
        this.resetPlayerCar();
        this.emitNotice('Авто повернуто на міську смугу', 'info');
      }

      if (this.transmission === 'manual') {
        if (events.gearUp && this.gearIndex < 6) {
          this.gearIndex++;
          if (this.gearIndex === 1) this.emitNotice('Увімкнено 1-шу передачу (вперед)', 'info');
        }
        if (events.gearDown && this.gearIndex > 0) {
          if (this.gearIndex === 1 && this.carSpeed > 1.8) {
            this.emitNotice('Пригальмуйте перед увімкненням заднього ходу (R)', 'warning');
          } else {
            this.gearIndex--;
            if (this.gearIndex === 0) {
              this.emitNotice('Увімкнено задній хід (R) — натисніть газ для руху назад', 'info');
            }
          }
        }
      } else {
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
      }

      this.driveActiveSec += dt;
      this.updatePlayerPhysics(
        dt,
        inputState.steer,
        inputState.throttle,
        inputState.brake,
        inputState.handbrake,
      );
      this.updateBlinkers(dt);
      this.evaluateDrivingRules(dt);
      this.audio.update(this.rpm, inputState.throttle, Math.abs(this.carSpeed) * 3.6, inputState.horn);
    } else {
      this.updateBlinkers(dt);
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
    const absSpeed = Math.abs(this.carSpeed);
    const speedKmh = absSpeed * 3.6;

    // Throttle ALWAYS drives (forward in 1..6, reverse in R). Brake ALWAYS slows/stops.
    const effectiveThrottle = throttleInput;
    const effectiveBrake = brakeInput;

    if (this.transmission === 'auto' && this.gearIndex >= 1) {
      if (speedKmh < 22) this.gearIndex = 1;
      else if (speedKmh < 42) this.gearIndex = 2;
      else if (speedKmh < 68) this.gearIndex = 3;
      else if (speedKmh < 96) this.gearIndex = 4;
      else if (speedKmh < 126) this.gearIndex = 5;
      else this.gearIndex = 6;
    }

    const maxSpeedKmhCfg = THREE.MathUtils.clamp(this.input.config.maxSpeedKmh || 140, 40, 220);
    const maxSpeedMs = maxSpeedKmhCfg / 3.6;

    let accel = 0;
    if (this.gearIndex === 0) {
      // Reverse gear (R): Gas accelerates backward, Brake decelerates toward stop
      if (effectiveThrottle > 0.015) {
        const targetRevMs = -Math.pow(effectiveThrottle, 0.85) * 10.5;
        if (this.carSpeed > targetRevMs) {
          accel -= effectiveThrottle * 5.8 + Math.min(2.5, (this.carSpeed - targetRevMs) * 0.4);
        } else {
          accel += Math.min(3.0, (targetRevMs - this.carSpeed) * 0.9);
        }
      }
      if (effectiveBrake > 0.01) {
        const brakeDecel = effectiveBrake * 15.0;
        if (this.carSpeed < -0.08) accel += brakeDecel;
        else if (this.carSpeed > 0.08) accel -= brakeDecel;
      }
    } else {
      const ratio = GEAR_RATIOS[this.gearIndex - 1] ?? 1.0;
      if (effectiveThrottle > 0.015) {
        const targetCruiseMs = Math.pow(effectiveThrottle, 0.85) * maxSpeedMs;
        if (this.carSpeed < targetCruiseMs) {
          const gap = targetCruiseMs - this.carSpeed;
          const baseForce = effectiveThrottle * (3.2 + ratio * 1.25) + Math.min(4.5, gap * 0.45);
          accel += Math.min(11.0, baseForce);
        } else {
          accel -= Math.min(3.2, (this.carSpeed - targetCruiseMs) * 0.9);
        }
      }

      if (effectiveBrake > 0.01) {
        const brakeDecel = effectiveBrake * 14.5;
        if (this.carSpeed > 0.08) accel -= brakeDecel;
        else if (this.carSpeed < -0.08) accel += brakeDecel;
      }
    }

    if (handbrake) {
      const hb = 18.0;
      if (this.carSpeed > 0.2) accel -= hb;
      else if (this.carSpeed < -0.2) accel += hb;
      else this.carSpeed = 0;
    }

    const drag = 0.00045 * this.carSpeed * absSpeed + 0.035 * this.carSpeed;
    accel -= drag;

    this.carSpeed += accel * dt;
    if (
      Math.abs(this.carSpeed) < 0.08 &&
      effectiveThrottle < 0.05 &&
      (effectiveBrake > 0.05 || handbrake)
    ) {
      this.carSpeed = 0;
    }
    this.carSpeed = Math.max(-9.5, Math.min(maxSpeedMs, this.carSpeed));

    const gearRatio = this.gearIndex === 0 ? 3.5 : GEAR_RATIOS[this.gearIndex - 1];
    const targetRpm = Math.max(
      820,
      Math.min(6400, 820 + absSpeed * gearRatio * 145 + effectiveThrottle * 850),
    );
    this.rpm = THREE.MathUtils.damp(this.rpm, targetRpm, 9, dt);

    // Steering wheel spring kickback decay (noticeable oscillation on collision)
    const kickAccel = -95 * this.steerKickOffset - 8.2 * this.steerKickVel;
    this.steerKickVel += kickAccel * dt;
    this.steerKickOffset += this.steerKickVel * dt;
    if (Math.abs(this.steerKickOffset) < 0.0005 && Math.abs(this.steerKickVel) < 0.005) {
      this.steerKickOffset = 0;
      this.steerKickVel = 0;
    }
    this.impactShake = Math.max(0, this.impactShake - dt * 2.4);

    this.visualSteer = THREE.MathUtils.damp(this.visualSteer, steerInput, 12, dt);
    const maxSteerAngle = THREE.MathUtils.lerp(0.54, 0.22, Math.min(1, speedKmh / 105));
    const frontWheelAngle = -this.visualSteer * maxSteerAngle + this.steerKickOffset * 0.22;

    const wheelbase = 2.72;
    const angularVel = (this.carSpeed / wheelbase) * Math.tan(frontWheelAngle);
    this.carHeading += angularVel * dt;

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

    // Guardrails / city sidewalk curbs (allow open drive-in into parking/garage/mall on right side!)
    if (sd.sample.zone === 'countryside') {
      const guardrailLimit = ROAD_HALF_WIDTH - 0.15;
      if (Math.abs(sd.d) > guardrailLimit) {
        const sign = Math.sign(sd.d);
        const excess = Math.abs(sd.d) - guardrailLimit;
        this.carX -= sd.sample.right.x * sign * excess;
        this.carZ -= sd.sample.right.z * sign * excess;
        this.currentD = sign * guardrailLimit;
        const impactSpd = this.carSpeed;
        if (Math.abs(impactSpd) > 1.8) {
          this.triggerImpactFeedback(
            impactSpd,
            -sign,
            'countryside',
            'Удар у дорожній відбійник',
            'ст. 124 КУпАП',
            255,
            5,
          );
        } else {
          this.carSpeed = 0;
        }
      }
    } else {
      const maxRight = parkingZone ? parkingZone.dMax : ROAD_HALF_WIDTH + 2.8;
      const maxLeft = -(ROAD_HALF_WIDTH + 2.8);
      if (sd.d > maxRight || sd.d < maxLeft) {
        const sign = sd.d > maxRight ? 1 : -1;
        const limit = sd.d > maxRight ? maxRight : maxLeft;
        const excess = sd.d - limit;
        this.carX -= sd.sample.right.x * excess;
        this.carZ -= sd.sample.right.z * excess;
        this.currentD = limit;
        if (Math.abs(this.carSpeed) > 2.2) {
          this.triggerImpactFeedback(
            this.carSpeed,
            -sign,
            'city',
            parkingZone ? 'Виїзд за межі парковки' : 'Наїзд на бордюр / тротуар',
            'ст. 122 ч.1 КУпАП',
            255,
            4,
          );
        } else {
          this.carSpeed = 0;
        }
      }
    }

    // Static obstacles (tight 3-circle vehicle spine + smooth sliding escape)
    const pHalfL = (this.playerRig.chassisLength || 4.44) * 0.5;
    const pHalfW = (this.playerRig.chassisWidth || 1.92) * 0.5;
    const pCircleR = Math.max(0.76, pHalfW * 0.86);
    const pSpineSpan = Math.max(0.35, pHalfL - pCircleR * 0.92);
    const spineOffsets = [-pSpineSpan, 0, pSpineSpan];

    for (const obs of this.world.obstacles) {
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

    // Ground height alignment (includes flat driveways & parking aprons)
    const onRoadOrParking =
      Math.abs(this.currentD) <= ROAD_HALF_WIDTH + 0.6 ||
      (parkingZone !== null && this.currentD > 0 && this.currentD <= parkingZone.dMax + 0.5);
    const targetY = onRoadOrParking
      ? sd.sample.pos.y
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

            if (relVn < -1.25) {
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
            } else if (relVn < 0) {
              // Gentle grazing / sliding past — do not lock speed to zero
              agent.hitPauseTimer = Math.max(agent.hitPauseTimer, 0.8);
              this.carSpeed *= 0.96;
            }
          }
        }
      }
    }

    // Visual wheel rotation & steering wheel spin (includes strong kickback!)
    const wRadius = this.playerRig.wheelRadius || 0.34;
    this.wheelSpinAngle += (this.carSpeed / wRadius) * dt;
    for (const w of this.playerRig.wheels) {
      w.rotation.x = -this.wheelSpinAngle;
    }
    this.playerRig.frontLeftPivot.rotation.y = frontWheelAngle;
    this.playerRig.frontRightPivot.rotation.y = frontWheelAngle;

    const maxWheelRad = THREE.MathUtils.degToRad(this.input.config.steerMaxAngleDeg * 0.5);
    this.playerRig.steeringWheel.rotation.z =
      -this.visualSteer * maxWheelRad + this.steerKickOffset * 1.9;

    const targetRoll = THREE.MathUtils.clamp(-angularVel * (absSpeed * 0.008), -0.055, 0.055);
    const targetPitch = THREE.MathUtils.clamp(accel * 0.0035, -0.04, 0.04);
    this.bodyRoll = THREE.MathUtils.damp(this.bodyRoll, targetRoll, 10, dt);
    this.bodyPitch = THREE.MathUtils.damp(this.bodyPitch, targetPitch, 10, dt);

    const slopePitch = Math.asin(THREE.MathUtils.clamp(sd.sample.tangent.y, -0.25, 0.25));
    const facingDot = fwdX * sd.sample.tangent.x + fwdZ * sd.sample.tangent.z;

    this.playerRig.root.position.set(this.carX, this.carY, this.carZ);
    this.playerRig.root.rotation.set(0, this.carHeading, 0);
    this.playerRig.bodyGroup.rotation.set(
      this.bodyPitch + slopePitch * facingDot,
      0,
      this.bodyRoll,
    );

    this.playerRig.brakeLights.emissiveIntensity =
      effectiveBrake > 0.08 || handbrake ? 2.4 : this.headlights ? 0.5 : 0.2;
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

    for (let i = 0; i < this.trafficAgents.length; i++) {
      const a = this.trafficAgents[i];
      const sample = this.road.getSampleAtS(a.s);

      // Narrowing zone lane merge: outer lanes smoothly merge to inner lane
      const narrowFactor = this.road.getNarrowingFactorAtS(a.s);
      const targetD = THREE.MathUtils.lerp(
        a.baseD,
        Math.sign(a.baseD) * LANE_OFFSET,
        narrowFactor,
      );
      a.d = THREE.MathUtils.damp(a.d, targetD, 5, dt);

      const zoneMaxMs = (sample.speedLimitKmh / 3.6) * a.desiredSpeedFactor;
      let targetSpeed = zoneMaxMs;

      // 1. Distance to vehicle ahead in same direction & overlapping lateral path
      let minGap = 999;
      let aheadHalfLen = 2.6;
      for (let j = 0; j < this.trafficAgents.length; j++) {
        if (i === j) continue;
        const b = this.trafficAgents[j];
        if (b.dir !== a.dir) continue;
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
      a.y = pos.y;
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
    const sample = this.road.getSampleAtS(this.currentS);
    const speedKmh = Math.abs(this.carSpeed) * 3.6;
    const limit = sample.speedLimitKmh;

    this.speedNoticeCooldown = Math.max(0, this.speedNoticeCooldown - dt);
    this.oncomingNoticeCooldown = Math.max(0, this.oncomingNoticeCooldown - dt);
    this.tailgateCooldown = Math.max(0, this.tailgateCooldown - dt);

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

    // 2. Lane discipline (crossing double center line into oncoming lanes d < -0.5)
    if (this.currentD < -0.5 && speedKmh > 12) {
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

    // 3. Traffic Light red light violation & clean stop reward
    for (const tl of this.road.trafficLights) {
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
      if (Math.abs(a.d - this.currentD) > 2.0) continue;
      const ds = this.road.signedDeltaS(this.currentS, a.s);
      if (ds > 2 && ds < minD) minD = ds;
    }
    return minD;
  }

  private snapCameraImmediate(): void {
    this.updateCamera(10, 0);
  }

  private updateCamera(dt: number, steerInput: number): void {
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
    const driverXOffset = this.carCustomization.model === 'bus' ? 0.52 : 0.36;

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
      const targetFov = 63 + Math.min(7, (speedKmh / 120) * 7);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.cameraMode === 'hood') {
      const hoodFwd = Math.max(0.95, (this.playerRig.chassisLength || 4.4) * 0.38);
      _camPosTarget.set(
        this.carX + fwdX * hoodFwd + joltX,
        this.carY + eyeY + 0.06 + joltY,
        this.carZ + fwdZ * hoodFwd,
      );
      _camLookTarget.set(
        this.carX + fwdX * 32,
        this.carY + eyeY - 0.22,
        this.carZ + fwdZ * 32,
      );
      this.camera.position.copy(_camPosTarget);
      this.camera.lookAt(_camLookTarget);
      const targetFov = 65 + Math.min(8, (speedKmh / 120) * 8);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.cameraMode === 'topdown') {
      const heightOffset = 24 + Math.min(8, (speedKmh / 120) * 8);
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
    } else {
      const lenBonus = Math.max(0, (this.playerRig.chassisLength || 4.44) - 4.5) * 0.65;
      const chaseDist = 5.9 + lenBonus + Math.min(1.1, (speedKmh / 110) * 1.1);
      const chaseHeight = 2.35 + (this.carCustomization.model === 'bus' ? 1.15 : 0);
      _camPosTarget.set(
        this.carX - fwdX * chaseDist + joltX * 1.5,
        this.carY + chaseHeight + joltY * 1.5,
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

      const targetFov = 60 + Math.min(9, (speedKmh / 120) * 9);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private syncSunShadowToPlayer(): void {
    if (this.isSoftwareGl) return;
    _sunTargetPos.set(this.carX, this.carY, this.carZ);
    this.world.sunLight.target.position.copy(_sunTargetPos);
    const offset = this.timeOfDay === 'sunset' ? [-180, 65, 80] : [130, 190, 110];
    this.world.sunLight.position.set(
      this.carX + offset[0],
      this.carY + offset[1],
      this.carZ + offset[2],
    );
  }

  private publishTelemetry(inputState: ReturnType<InputManager['poll']>): void {
    const sample = this.road.getSampleAtS(this.currentS);
    const trafficDots: TrafficDot[] = this.trafficAgents.map((a) => ({
      x: a.x,
      z: a.z,
      heading: a.heading,
      isStopped: a.speed < 1.2,
    }));

    const rawLap = this.road.wrapS(this.currentS - this.road.playerStartS);
    const lapMeters =
      rawLap > this.road.totalLength - 18 && this.distanceMeters < 45 ? 0 : rawLap;
    const remainingMeters = Math.max(0, this.road.totalLength - lapMeters);

    this.onTelemetry({
      speedKmh: Math.round(Math.abs(this.carSpeed) * 3.6),
      rpm: Math.round(this.rpm),
      gear: this.gearIndex === 0 ? 'R' : String(this.gearIndex),
      steerAngle: this.visualSteer,
      throttle: inputState.throttle,
      brake: inputState.brake,
      zone: sample.zone,
      speedLimitKmh: sample.speedLimitKmh,
      maxSpeedKmh: this.input.config.maxSpeedKmh || 140,
      leftBlinker: this.leftBlinker,
      rightBlinker: this.rightBlinker,
      headlights: this.headlights,
      mirrorsEnabled: this.mirrorsEnabled,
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
      playerX: this.carX,
      playerZ: this.carZ,
      playerHeading: this.carHeading,
      laneOffsetMeters: this.currentD,
      nearestTrafficDist: Math.round(this.getNearestTrafficAhead()),
      wheelConnected: inputState.usingWheel,
      wheelName: inputState.wheelName,
      trafficDots,
      trafficLights: this.road.trafficLights.map((tl) => ({
        x: tl.pos.x,
        z: tl.pos.z,
        state: tl.state,
      })),
    });
  }

  public getRoadPathPoints(): { x: number; z: number; zone: 'city' | 'countryside' }[] {
    const pts: { x: number; z: number; zone: 'city' | 'countryside' }[] = [];
    for (let i = 0; i < this.road.samples.length; i += 6) {
      const s = this.road.samples[i];
      pts.push({ x: s.pos.x, z: s.pos.z, zone: s.zone });
    }
    return pts;
  }

  public getMapLandmarks(): { x: number; z: number; label: string; kind: 'parking' | 'mall' | 'garage' | 'rail' }[] {
    const list: { x: number; z: number; label: string; kind: 'parking' | 'mall' | 'garage' | 'rail' }[] = [];
    for (const pz of this.road.parkingZones) {
      list.push({
        x: pz.mapX,
        z: pz.mapZ,
        label: pz.shortTag,
        kind: pz.id === 'mall_parking' ? 'mall' : pz.id === 'house_garage' ? 'garage' : 'parking',
      });
    }
    list.push({
      x: this.road.railCrossing.pos.x,
      z: this.road.railCrossing.pos.z,
      label: 'ЖД',
      kind: 'rail',
    });
    return list;
  }

  public dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResizeBound);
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

    this.world.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
