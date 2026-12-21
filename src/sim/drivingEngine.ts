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
import { LANE_OFFSET, RoadNetwork, ROAD_HALF_WIDTH } from './roadSystem';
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
  d: number;
  dir: 1 | -1; // +1 right lane forward, -1 opposing lane
  speed: number; // m/s
  desiredSpeedFactor: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  isBraking: boolean;
}

// Pre-allocated math helpers for zero-GC render loop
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

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private road!: RoadNetwork;
  private world!: WorldEnvironment;
  private playerRig!: PlayerVehicleRig;
  private carCustomization: CarCustomization = { ...DEFAULT_CAR_CUSTOMIZATION };
  private trafficAgents: TrafficAgent[] = [];

  // Rearview mirrors (left, center, right)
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
  private carHeading = 0; // rad, 0 = -Z
  private carSpeed = 0; // m/s signed (+ forward, - reverse)
  private currentS = 0;
  private currentD = LANE_OFFSET;
  private gearIndex = 1; // 0 = R, 1..6 = gears 1..6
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

  // Driving training, score & traffic fines state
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
  private passedStopLines = new Map<number, number>(); // tl.id -> last signed deltaS
  private rewardedStops = new Set<number>();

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

    // Initialize Rearview Mirror cameras & render targets
    const rtOpts: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    };
    this.mirrorCenterCam = new THREE.PerspectiveCamera(62, 240 / 76, 0.3, 420);
    this.mirrorLeftCam = new THREE.PerspectiveCamera(54, 122 / 66, 0.3, 320);
    this.mirrorRightCam = new THREE.PerspectiveCamera(54, 122 / 66, 0.3, 320);
    this.mirrorCenterRT = new THREE.WebGLRenderTarget(
      this.isSoftwareGl ? 240 : 360,
      this.isSoftwareGl ? 76 : 114,
      rtOpts,
    );
    this.mirrorLeftRT = new THREE.WebGLRenderTarget(
      this.isSoftwareGl ? 120 : 196,
      this.isSoftwareGl ? 66 : 106,
      rtOpts,
    );
    this.mirrorRightRT = new THREE.WebGLRenderTarget(
      this.isSoftwareGl ? 120 : 196,
      this.isSoftwareGl ? 66 : 106,
      rtOpts,
    );

    const blitQuadGeo = new THREE.PlaneGeometry(2, 2);
    const uvAttr = blitQuadGeo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setX(i, 1 - uvAttr.getX(i)); // Horizontal mirror flip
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

    // Player car
    this.playerRig = createPlayerVehicle(this.carCustomization);
    this.scene.add(this.playerRig.root);

    // Spawn AI traffic
    this.spawnTraffic();

    // Place player on city avenue right lane
    this.resetPlayerCar();

    // Snap camera immediately on first frame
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
    const kinds: TrafficVehicleKind[] = ['sedan', 'hatchback', 'suv', 'van'];
    const totalLen = this.road.totalLength;

    // 10 vehicles in forward right lane (+1), 7 in opposing lane (-1)
    const fwdCount = 10;
    for (let i = 0; i < fwdCount; i++) {
      // Avoid spawning right on top of player start (s ~ cityStartS + 65)
      const s = this.road.wrapS(this.road.cityStartS + 140 + (i * (totalLen - 160)) / fwdCount);
      this.createTrafficAgent(i + 1, kinds[i % kinds.length], i, s, 1);
    }

    const oppCount = 7;
    for (let i = 0; i < oppCount; i++) {
      const s = this.road.wrapS(i * (totalLen / oppCount) + 45);
      this.createTrafficAgent(100 + i, kinds[(i + 2) % kinds.length], i + 3, s, -1);
    }
  }

  private createTrafficAgent(
    id: number,
    kind: TrafficVehicleKind,
    colorIndex: number,
    s: number,
    dir: 1 | -1,
  ): void {
    const rig = createTrafficVehicle(kind, colorIndex);
    const d = dir === 1 ? LANE_OFFSET : -LANE_OFFSET;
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
      d,
      dir,
      speed: sample.zone === 'city' ? 11.5 : 21.0,
      desiredSpeedFactor: 0.88 + ((id * 19) % 14) * 0.01,
      x: pos.x,
      y: pos.y,
      z: pos.z,
      heading,
      isBraking: false,
    });
  }

  public resetPlayerCar(): void {
    const startS = this.road.wrapS(this.road.cityStartS + 55);
    const sample = this.road.getSampleAtS(startS);
    const pos = sample.pos.clone().addScaledVector(sample.right, LANE_OFFSET);
    this.carX = pos.x;
    this.carY = pos.y;
    this.carZ = pos.z;
    this.carHeading = Math.atan2(-sample.tangent.x, -sample.tangent.z);
    this.carSpeed = 0;
    this.currentS = startS;
    this.currentD = LANE_OFFSET;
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
    this.snapCameraImmediate();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.audio.update(800, 0, 0, false);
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
    const speedKmh = Math.abs(impactSpeed) * 3.6;
    // Hard stop vehicle immediately on collision
    this.carSpeed = 0;
    this.bodyPitch = THREE.MathUtils.clamp(-0.075 * Math.sign(impactSpeed || 1), -0.08, 0.08);

    // Steering rack kickback impulse (jerks cockpit wheel & triggers physical FFB)
    const kickStrength = 10 + Math.min(16, Math.abs(impactSpeed) * 1.1);
    this.steerKickVel += (sideSign || 1) * kickStrength;
    this.impactShake = Math.min(1.0, 0.35 + Math.abs(impactSpeed) * 0.045);
    this.lastImpactAt = Date.now();

    const rumbleLevel = Math.min(1, 0.45 + Math.abs(impactSpeed) * 0.04);
    this.input.triggerForceFeedback(rumbleLevel, rumbleLevel * 0.85, 280);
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
      const wideScreen = w >= 1120;

      this.mirrorFrameCounter++;
      const renderAll = !this.isSoftwareGl;

      // Update Center rearview camera (behind roof line looking straight back)
      if (renderAll || this.mirrorFrameCounter % 2 === 0) {
        this.mirrorCenterCam.position.set(
          this.carX - fwdX * 1.45,
          this.carY + 1.56,
          this.carZ - fwdZ * 1.45,
        );
        this.mirrorCenterCam.lookAt(
          this.carX - fwdX * 48,
          this.carY + 1.05,
          this.carZ - fwdZ * 48,
        );
        this.renderer.setRenderTarget(this.mirrorCenterRT);
        this.renderer.clear();
        this.renderer.render(this.scene, this.mirrorCenterCam);
      }

      if (wideScreen && (renderAll || this.mirrorFrameCounter % 3 === 1)) {
        this.mirrorLeftCam.position.set(
          this.carX - rightX * 1.12 - fwdX * 0.45,
          this.carY + 1.02,
          this.carZ - rightZ * 1.12 - fwdZ * 0.45,
        );
        this.mirrorLeftCam.lookAt(
          this.carX - rightX * 4.8 - fwdX * 36,
          this.carY + 0.85,
          this.carZ - rightZ * 4.8 - fwdZ * 36,
        );
        this.renderer.setRenderTarget(this.mirrorLeftRT);
        this.renderer.clear();
        this.renderer.render(this.scene, this.mirrorLeftCam);
      }

      if (wideScreen && (renderAll || this.mirrorFrameCounter % 3 === 2)) {
        this.mirrorRightCam.position.set(
          this.carX + rightX * 1.12 - fwdX * 0.45,
          this.carY + 1.02,
          this.carZ + rightZ * 1.12 - fwdZ * 0.45,
        );
        this.mirrorRightCam.lookAt(
          this.carX + rightX * 4.8 - fwdX * 36,
          this.carY + 0.85,
          this.carZ + rightZ * 4.8 - fwdZ * 36,
        );
        this.renderer.setRenderTarget(this.mirrorRightRT);
        this.renderer.clear();
        this.renderer.render(this.scene, this.mirrorRightCam);
      }

      this.renderer.setRenderTarget(null);
    }

    // Main camera render
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, w, h);
    this.renderer.render(this.scene, this.camera);

    // Blit rearview mirrors on top-center matching CockpitHud frames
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

      if (w >= 1120) {
        const centerW = 240;
        const centerH = 76;
        const sideW = 122;
        const sideH = 66;
        const centerX = Math.round((w - centerW) * 0.5);
        blitMirror(this.mirrorLeftRT, centerX - sideW - 10, 19, sideW, sideH);
        blitMirror(this.mirrorCenterRT, centerX, 14, centerW, centerH);
        blitMirror(this.mirrorRightRT, centerX + centerW + 10, 19, sideW, sideH);
      } else {
        const centerW = 216;
        const centerH = 68;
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
    this.world.updateTrafficLightMeshes();

    // Update AI traffic even on start backdrop so world feels alive!
    this.updateTraffic(dt);

    const inputState = this.input.poll(dt);
    const events = this.input.consumeEvents();

    if (!this.paused) {
      if (events.toggleLeftBlinker) this.toggleLeftBlinker();
      if (events.toggleRightBlinker) this.toggleRightBlinker();
      if (events.toggleHeadlights) this.setHeadlights(!this.headlights);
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
        if (events.gearUp && this.gearIndex < 6) this.gearIndex++;
        if (events.gearDown && this.gearIndex > 0) this.gearIndex--;
      } else {
        // In auto mode, allow paddle/button gearDown when stopped to shift into Reverse (R), and gearUp back to D(1)
        if (events.gearDown && Math.abs(this.carSpeed) < 0.8 && this.gearIndex >= 1) {
          this.gearIndex = 0;
        } else if (events.gearUp && this.gearIndex === 0 && this.carSpeed > -0.8) {
          this.gearIndex = 1;
          this.brakeReleasedSinceStop = false;
        }
      }

      this.driveActiveSec += dt;
      this.updatePlayerPhysics(dt, inputState.steer, inputState.throttle, inputState.brake, inputState.handbrake);
      this.updateBlinkers(dt);
      this.evaluateDrivingRules(dt);
      this.audio.update(this.rpm, inputState.throttle, Math.abs(this.carSpeed) * 3.6, inputState.horn);
    } else {
      // Gentle idle animation on title backdrop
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

    // Automatic transmission shifting (with smooth R <-> D)
    let effectiveThrottle = throttleInput;
    let effectiveBrake = brakeInput;

    if (this.transmission === 'auto') {
      if (this.carSpeed > 0.45) {
        this.brakeReleasedSinceStop = false;
      } else if (Math.abs(this.carSpeed) <= 0.45 && brakeInput < 0.08) {
        this.brakeReleasedSinceStop = true;
      }

      if (this.gearIndex === 0) {
        // In reverse: Brake pedal accelerates backward, Gas pedal brakes & shifts to 1
        if (throttleInput > 0.1) {
          if (this.carSpeed > -0.6) {
            this.gearIndex = 1;
            this.brakeReleasedSinceStop = false;
          } else {
            effectiveBrake = throttleInput;
            effectiveThrottle = 0;
          }
        } else {
          effectiveThrottle = brakeInput;
          effectiveBrake = 0;
        }
      } else {
        if (
          this.carSpeed <= 0.35 &&
          this.brakeReleasedSinceStop &&
          brakeInput > 0.28 &&
          throttleInput < 0.05
        ) {
          this.gearIndex = 0; // Shift into Reverse only after releasing brake at a stop
          effectiveThrottle = brakeInput;
          effectiveBrake = 0;
        } else {
          // Automatic upshift / downshift based on speed
          if (speedKmh < 22) this.gearIndex = 1;
          else if (speedKmh < 42) this.gearIndex = 2;
          else if (speedKmh < 68) this.gearIndex = 3;
          else if (speedKmh < 96) this.gearIndex = 4;
          else if (speedKmh < 126) this.gearIndex = 5;
          else this.gearIndex = 6;
        }
      }
    }

    // Engine & braking longitudinal acceleration
    // Pressing gas harder directly increases both acceleration AND target speed up to maxSpeedKmh
    const maxSpeedKmhCfg = THREE.MathUtils.clamp(this.input.config.maxSpeedKmh || 140, 40, 220);
    const maxSpeedMs = maxSpeedKmhCfg / 3.6;

    let accel = 0;
    if (this.gearIndex === 0) {
      // Reverse
      accel -= effectiveThrottle * 5.4;
      if (this.carSpeed < -8.5) accel += 4.5;
      if (effectiveBrake > 0) accel += Math.min(absSpeed * 6, effectiveBrake * 14);
    } else {
      const ratio = GEAR_RATIOS[this.gearIndex - 1] ?? 1.0;
      if (effectiveThrottle > 0.015) {
        const targetCruiseMs = Math.pow(effectiveThrottle, 0.88) * maxSpeedMs;
        if (this.carSpeed < targetCruiseMs) {
          const speedGap = Math.max(0.2, (targetCruiseMs - this.carSpeed) / Math.max(5, maxSpeedMs));
          const baseForce = effectiveThrottle * (2.6 + ratio * 1.45) + speedGap * effectiveThrottle * 4.2;
          accel += Math.min(10.5, baseForce);
        } else {
          // Gentle engine braking above the throttle pedal's cruise speed
          accel -= Math.min(2.6, (this.carSpeed - targetCruiseMs) * 0.85);
        }
      }

      // Braking
      if (effectiveBrake > 0) {
        const brakeDecel = effectiveBrake * 14.5;
        if (this.carSpeed > 0.1) accel -= brakeDecel;
        else if (this.carSpeed < -0.1) accel += brakeDecel;
      }
    }

    if (handbrake) {
      const hb = 18.0;
      if (this.carSpeed > 0.2) accel -= hb;
      else if (this.carSpeed < -0.2) accel += hb;
      else this.carSpeed = 0;
    }

    // Rolling resistance + aerodynamic drag + engine braking
    const drag = 0.0014 * this.carSpeed * absSpeed + 0.26 * this.carSpeed;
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

    // Calculate RPM
    const gearRatio = this.gearIndex === 0 ? 3.5 : GEAR_RATIOS[this.gearIndex - 1];
    const targetRpm = Math.max(
      820,
      Math.min(6400, 820 + (absSpeed * gearRatio * 145) + effectiveThrottle * 850),
    );
    this.rpm = THREE.MathUtils.damp(this.rpm, targetRpm, 9, dt);

    // Steering wheel spring kickback decay
    const kickAccel = -125 * this.steerKickOffset - 12.5 * this.steerKickVel;
    this.steerKickVel += kickAccel * dt;
    this.steerKickOffset += this.steerKickVel * dt;
    if (Math.abs(this.steerKickOffset) < 0.0005 && Math.abs(this.steerKickVel) < 0.005) {
      this.steerKickOffset = 0;
      this.steerKickVel = 0;
    }
    this.impactShake = Math.max(0, this.impactShake - dt * 2.8);

    // Speed-sensitive steering (smooth at highway speed, nimble in city)
    this.visualSteer = THREE.MathUtils.damp(this.visualSteer, steerInput, 12, dt);
    const maxSteerAngle = THREE.MathUtils.lerp(0.54, 0.22, Math.min(1, speedKmh / 105));
    const frontWheelAngle = -this.visualSteer * maxSteerAngle + this.steerKickOffset * 0.28;

    // Ackermann bicycle turning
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

    // Track coordinate projection & guardrail / curb barrier collision
    const sd = this.road.worldToTrackSD(this.carX, this.carZ, this.currentS);
    this.currentS = sd.s;
    this.currentD = sd.d;

    this.collisionCooldown = Math.max(0, this.collisionCooldown - dt);

    // Countryside steel guardrails sit at ±(ROAD_HALF_WIDTH + 0.65); car half-width is ~0.95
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
      // City sidewalk outer curb limit
      const maxCityLateral = ROAD_HALF_WIDTH + 2.8;
      if (Math.abs(sd.d) > maxCityLateral) {
        const sign = Math.sign(sd.d);
        const excess = Math.abs(sd.d) - maxCityLateral;
        this.carX -= sd.sample.right.x * sign * excess;
        this.carZ -= sd.sample.right.z * sign * excess;
        this.currentD = sign * maxCityLateral;
        if (Math.abs(this.carSpeed) > 2.2) {
          this.triggerImpactFeedback(
            this.carSpeed,
            -sign,
            'city',
            'Наїзд на бордюр / тротуар',
            'ст. 122 ч.1 КУпАП',
            255,
            4,
          );
        } else {
          this.carSpeed = 0;
        }
      }
    }

    // Check collisions against static obstacles (buildings, trees, lamp poles, traffic lights, road signs)
    const carRadius = 1.28;
    for (const obs of this.world.obstacles) {
      if (obs.kind === 'circle') {
        const dx = this.carX - obs.x;
        const dz = this.carZ - obs.z;
        const minR = obs.radius + carRadius;
        const distSq = dx * dx + dz * dz;
        if (distSq < minR * minR) {
          const dist = Math.sqrt(distSq) || 0.01;
          const nx = dx / dist;
          const nz = dz / dist;
          const push = minR - dist;
          this.carX += nx * push;
          this.carZ += nz * push;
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
        }
      } else {
        // Oriented bounding box for city buildings
        const dx = this.carX - obs.x;
        const dz = this.carZ - obs.z;
        if (dx * dx + dz * dz > 900) continue;
        // Rotate into building local frame
        const lx = dx * obs.cos - dz * obs.sin;
        const lz = dx * obs.sin + dz * obs.cos;
        const ex = obs.halfW + carRadius;
        const ez = obs.halfD + carRadius;
        if (Math.abs(lx) < ex && Math.abs(lz) < ez) {
          const penX = ex - Math.abs(lx);
          const penZ = ez - Math.abs(lz);
          let pushLx = 0;
          let pushLz = 0;
          if (penX < penZ) pushLx = (Math.sign(lx) || 1) * penX;
          else pushLz = (Math.sign(lz) || 1) * penZ;
          // Rotate push back to world
          this.carX += pushLx * obs.cos + pushLz * obs.sin;
          this.carZ += -pushLx * obs.sin + pushLz * obs.cos;
          const lateralDot = (obs.x - this.carX) * rightX + (obs.z - this.carZ) * rightZ;
          const sideSign = lateralDot >= 0 ? -1 : 1;
          this.triggerImpactFeedback(
            this.carSpeed,
            sideSign,
            sd.sample.zone,
            'Зіткнення з будівлею',
            'ст. 124 КУпАП',
            850,
            10,
          );
        }
      }
    }

    // Ground height & road pitch alignment
    const onRoadSurface = Math.abs(this.currentD) <= ROAD_HALF_WIDTH + 0.6;
    const targetY = onRoadSurface
      ? sd.sample.pos.y
      : this.road.groundHeightAt(this.carX, this.carZ);
    this.carY = THREE.MathUtils.damp(this.carY, targetY, 18, dt);

    // Check collisions with AI traffic (hard stop + steering kickback)
    for (const agent of this.trafficAgents) {
      const dx = this.carX - agent.x;
      const dz = this.carZ - agent.z;
      const distSq = dx * dx + dz * dz;
      if (distSq < 12.5) {
        const aFwdX = -Math.sin(agent.heading);
        const aFwdZ = -Math.cos(agent.heading);
        const aRightX = Math.cos(agent.heading);
        const aRightZ = -Math.sin(agent.heading);

        const localZ = dx * aFwdX + dz * aFwdZ;
        const localX = dx * aRightX + dz * aRightZ;
        const minZ = agent.rig.length * 0.5 + 2.22;
        const minX = 1.92;

        if (Math.abs(localZ) < minZ && Math.abs(localX) < minX) {
          const overlapX = minX - Math.abs(localX);
          const overlapZ = minZ - Math.abs(localZ);
          if (overlapX < overlapZ) {
            const sgn = Math.sign(localX) || 1;
            this.carX += aRightX * sgn * overlapX * 0.95;
            this.carZ += aRightZ * sgn * overlapX * 0.95;
          } else {
            const sgn = Math.sign(localZ) || 1;
            this.carX += aFwdX * sgn * overlapZ * 0.95;
            this.carZ += aFwdZ * sgn * overlapZ * 0.95;
          }
          const impactSpd = Math.abs(this.carSpeed) + Math.abs(agent.speed) * 0.4;
          agent.speed = 0;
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
      }
    }

    // Visual wheel rotation & steering wheel spin (includes physical kickback!)
    const wRadius = this.playerRig.wheelRadius || 0.34;
    this.wheelSpinAngle += (this.carSpeed / wRadius) * dt;
    for (const w of this.playerRig.wheels) {
      w.rotation.x = -this.wheelSpinAngle;
    }
    this.playerRig.frontLeftPivot.rotation.y = frontWheelAngle;
    this.playerRig.frontRightPivot.rotation.y = frontWheelAngle;

    const maxWheelRad = THREE.MathUtils.degToRad(this.input.config.steerMaxAngleDeg * 0.5);
    this.playerRig.steeringWheel.rotation.z =
      -this.visualSteer * maxWheelRad + this.steerKickOffset * 1.45;

    // Suspension roll & pitch
    const targetRoll = THREE.MathUtils.clamp(-angularVel * (absSpeed * 0.008), -0.055, 0.055);
    const targetPitch = THREE.MathUtils.clamp(accel * 0.0035, -0.04, 0.04);
    this.bodyRoll = THREE.MathUtils.damp(this.bodyRoll, targetRoll, 10, dt);
    this.bodyPitch = THREE.MathUtils.damp(this.bodyPitch, targetPitch, 10, dt);

    // Road slope pitch
    const slopePitch = Math.asin(THREE.MathUtils.clamp(sd.sample.tangent.y, -0.25, 0.25));
    const facingDot = fwdX * sd.sample.tangent.x + fwdZ * sd.sample.tangent.z;

    this.playerRig.root.position.set(this.carX, this.carY, this.carZ);
    this.playerRig.root.rotation.set(0, this.carHeading, 0);
    this.playerRig.bodyGroup.rotation.set(
      this.bodyPitch + slopePitch * facingDot,
      0,
      this.bodyRoll,
    );

    // Brake light glow
    this.playerRig.brakeLights.emissiveIntensity =
      (effectiveBrake > 0.08 || handbrake) ? 2.4 : this.headlights ? 0.5 : 0.2;

    // Auto-cancel blinker after completing a turn
    if ((this.leftBlinker || this.rightBlinker) && Math.abs(this.visualSteer) < 0.08 && absSpeed > 4) {
      // keep active while steering or waiting, manual toggle clears
    }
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

    for (let i = 0; i < this.trafficAgents.length; i++) {
      const a = this.trafficAgents[i];
      const sample = this.road.getSampleAtS(a.s);

      // Desired cruising speed based on zone speed limit
      const zoneMaxMs = (sample.speedLimitKmh / 3.6) * a.desiredSpeedFactor;
      let targetSpeed = zoneMaxMs;

      // 1. Check distance to vehicle ahead in same direction
      let minGap = 999;
      for (let j = 0; j < this.trafficAgents.length; j++) {
        if (i === j) continue;
        const b = this.trafficAgents[j];
        if (b.dir !== a.dir) continue;
        const rawDelta =
          a.dir === 1
            ? this.road.signedDeltaS(a.s, b.s)
            : this.road.signedDeltaS(b.s, a.s);
        if (rawDelta > 0 && rawDelta < minGap) {
          minGap = rawDelta;
        }
      }

      // Also check player car if player is in front of this AI car in same lane
      const playerSameLane = Math.abs(this.currentD - a.d) < 1.85;
      if (playerSameLane) {
        const pDelta =
          a.dir === 1
            ? this.road.signedDeltaS(a.s, this.currentS)
            : this.road.signedDeltaS(this.currentS, a.s);
        if (pDelta > 0 && pDelta < minGap) {
          minGap = pDelta;
        }
      }

      if (minGap < 26) {
        const safeFactor = Math.max(0, (minGap - 8.5) / 17.5);
        targetSpeed = Math.min(targetSpeed, zoneMaxMs * safeFactor);
      }

      // 2. Check upcoming traffic lights
      for (const tl of this.road.trafficLights) {
        if (tl.state === 'green') continue;
        const stopS = a.dir === 1 ? tl.stopLineS : tl.oppStopLineS;
        const distToStop =
          a.dir === 1
            ? this.road.signedDeltaS(a.s, stopS)
            : this.road.signedDeltaS(stopS, a.s);
        if (distToStop > 0.5 && distToStop < 42) {
          const stopFactor = Math.max(0, (distToStop - 3.5) / 36);
          targetSpeed = Math.min(targetSpeed, zoneMaxMs * stopFactor);
        }
      }

      // Smooth acceleration / braking
      const prevSpeed = a.speed;
      if (targetSpeed < a.speed) {
        a.speed = Math.max(targetSpeed, a.speed - 7.5 * dt);
        a.isBraking = a.speed < prevSpeed - 0.02 || a.speed < 0.8;
      } else {
        a.speed = Math.min(targetSpeed, a.speed + 3.8 * dt);
        a.isBraking = a.speed < 0.5;
      }

      // Advance along spline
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

    // 1. Speed limit check (+6 km/h tolerance)
    if (speedKmh > limit + 6) {
      hasActiveViolation = true;
      this.speedViolationTimer += dt;
      if (this.speedViolationTimer > 1.4 && this.speedNoticeCooldown <= 0) {
        this.speedViolationTimer = 0;
        this.speedNoticeCooldown = 6.5;
        this.violationsCount++;
        const over = speedKmh - limit;
        const fineAmt = over > 50 ? 1700 : 340;
        const fineCode = over > 50 ? 'ст. 122 ч.4 КУпАП' : 'ст. 122 ч.1 КУпАП';
        const title =
          sample.zone === 'city'
            ? `Перевищення швидкості в місті (ліміт ${limit} км/год)`
            : `Перевищення швидкості на трасі (ліміт ${limit} км/год)`;
        this.score = Math.max(0, this.score - (over > 50 ? 6 : 3));
        this.addFine(fineCode, title, fineAmt, sample.zone, speedKmh);
        this.emitNotice(`${title} · Штраф ${fineAmt} ₴`, 'violation');
      }
    } else {
      this.speedViolationTimer = Math.max(0, this.speedViolationTimer - dt);
    }

    // 2. Lane discipline (oncoming lane check)
    if (this.currentD < -0.65 && speedKmh > 12) {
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

    // 3. Red light violation & clean stop reward
    for (const tl of this.road.trafficLights) {
      const deltaStop = this.road.signedDeltaS(this.currentS, tl.stopLineS);
      const prevDelta = this.passedStopLines.get(tl.id);

      // Reward clean stop on Red
      if (
        tl.state === 'red' &&
        deltaStop > 0.5 &&
        deltaStop < 16 &&
        speedKmh < 3 &&
        this.currentD > -0.5 &&
        !this.rewardedStops.has(tl.id)
      ) {
        this.rewardedStops.add(tl.id);
        this.score = Math.min(100, this.score + 2);
        this.emitNotice('Дотримання ПДР: зупинка на червоне світло (+2)', 'good');
      }
      if (tl.state === 'green') {
        this.rewardedStops.delete(tl.id);
      }

      // Detect crossing stop line forward while red
      if (prevDelta !== undefined && prevDelta > 0 && deltaStop <= 0 && Math.abs(deltaStop) < 6) {
        if (tl.state === 'red' && this.currentD > -0.5 && this.carSpeed > 2) {
          hasActiveViolation = true;
          this.violationsCount++;
          this.score = Math.max(0, this.score - 8);
          this.addFine('ст. 122 ч.2 КУпАП', 'Проїзд на червоне світло світлофора', 510, sample.zone, speedKmh);
          this.emitNotice('Проїзд на червоне світло! · Штраф 510 ₴', 'violation');
        }
      }
      this.passedStopLines.set(tl.id, deltaStop);
    }

    // 4. Safe following distance check
    const nearestAhead = this.getNearestTrafficAhead();
    if (nearestAhead < 7.0 && speedKmh > 36 && this.tailgateCooldown <= 0) {
      hasActiveViolation = true;
      this.tailgateCooldown = 6.5;
      this.violationsCount++;
      this.addFine('ст. 122 ч.1 КУпАП', 'Порушення безпечної дистанції', 170, sample.zone, speedKmh);
      this.emitNotice('Небезпечна дистанція · Штраф 170 ₴', 'warning');
    }

    // Clean driving streak recovery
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
      if (Math.abs(a.d - this.currentD) > 1.8) continue;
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

    if (this.cameraMode === 'cockpit') {
      // Driver eye position inside left-hand drive cabin (-0.36 X) with impact jolt
      this.camYawOffset = THREE.MathUtils.damp(this.camYawOffset, -steerInput * 0.11, 7, dt);
      const joltX = this.impactShake > 0 ? (Math.sin(this.elapsedSimSec * 65) * 0.055 * this.impactShake) : 0;
      const joltY = this.impactShake > 0 ? (Math.cos(this.elapsedSimSec * 52) * 0.045 * this.impactShake) : 0;
      _camPosTarget.set(
        this.carX - rightX * 0.36 + fwdX * -0.05 + joltX,
        this.carY + 1.18 + joltY,
        this.carZ - rightZ * 0.36 + fwdZ * -0.05,
      );
      const lookHeading = this.carHeading + this.camYawOffset;
      _camLookTarget.set(
        _camPosTarget.x - Math.sin(lookHeading) * 28,
        this.carY + 1.06 + this.bodyPitch * 4,
        _camPosTarget.z - Math.cos(lookHeading) * 28,
      );

      this.camera.position.copy(_camPosTarget);
      this.camera.lookAt(_camLookTarget);
      const targetFov = 63 + Math.min(7, (speedKmh / 120) * 7);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.cameraMode === 'hood') {
      _camPosTarget.set(
        this.carX + fwdX * 0.95,
        this.carY + 1.24,
        this.carZ + fwdZ * 0.95,
      );
      _camLookTarget.set(
        this.carX + fwdX * 32,
        this.carY + 0.95,
        this.carZ + fwdZ * 32,
      );
      this.camera.position.copy(_camPosTarget);
      this.camera.lookAt(_camLookTarget);
      const targetFov = 65 + Math.min(8, (speedKmh / 120) * 8);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 6, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.cameraMode === 'topdown') {
      // Overhead / bird's-eye view
      const heightOffset = 24 + Math.min(8, (speedKmh / 120) * 8);
      _camPosTarget.set(
        this.carX - fwdX * 4.5,
        this.carY + heightOffset,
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
      // Smooth third-person chase cam
      const chaseDist = 5.9 + Math.min(1.1, (speedKmh / 110) * 1.1);
      _camPosTarget.set(
        this.carX - fwdX * chaseDist,
        this.carY + 2.35,
        this.carZ - fwdZ * chaseDist,
      );
      _camLookTarget.set(
        this.carX + fwdX * 14,
        this.carY + 1.0,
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
