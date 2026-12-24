import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CarCustomization } from '../types/sim';
import { loadCustomGlbVehicle } from './glbCarLoader';
import { createPlayerVehicle, type PlayerVehicleRig } from './vehicleModels';

export type AssetSheetViewKey =
  | 'front'
  | 'side'
  | 'rear'
  | 'rear34'
  | 'top'
  | 'wireframe'
  | 'cockpit'
  | 'wheel';

export interface VehicleMeshStats {
  triangles: number;
  meshes: number;
  materials: number;
  lengthM: number;
  widthM: number;
  heightM: number;
}

export type SheetViewCanvases = Partial<Record<AssetSheetViewKey, HTMLCanvasElement | null>>;

function detectSoftwareGl(): boolean {
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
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

function measureRigStats(rig: PlayerVehicleRig): VehicleMeshStats {
  let triangles = 0;
  let meshes = 0;
  const mats = new Set<THREE.Material>();

  rig.bodyGroup.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rig.bodyGroup);
  const size = new THREE.Vector3();
  box.getSize(size);

  rig.bodyGroup.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.visible || !obj.geometry) return;
    meshes++;
    const idx = obj.geometry.index;
    const pos = obj.geometry.attributes.position;
    if (idx) {
      triangles += Math.floor(idx.count / 3);
    } else if (pos) {
      triangles += Math.floor(pos.count / 3);
    }
    const objMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of objMats) {
      if (m) mats.add(m);
    }
  });

  return {
    triangles,
    meshes,
    materials: mats.size,
    lengthM: Number((size.z || rig.chassisLength).toFixed(2)),
    widthM: Number((size.x || rig.chassisWidth).toFixed(2)),
    heightM: Number((size.y || 1.32).toFixed(2)),
  };
}

function buildStudioEnvironment(scene: THREE.Scene, isSoftwareGl: boolean): THREE.Group {
  const studioGroup = new THREE.Group();

  scene.background = new THREE.Color(0x161a1f);
  scene.fog = new THREE.Fog(0x161a1f, 16, 48);

  const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.75);
  studioGroup.add(hemi);

  const keyLight = new THREE.DirectionalLight(0xfff5e6, 2.3);
  keyLight.position.set(6.5, 9.5, 6.0);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 28;
    keyLight.shadow.camera.left = -4.5;
    keyLight.shadow.camera.right = 4.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  studioGroup.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.9);
  fillLight.position.set(-7.5, 4.2, -5.0);
  studioGroup.add(fillLight);

  const rimLight = new THREE.DirectionalLight(0xf8fafc, 1.15);
  rimLight.position.set(0, 5.2, -8.5);
  studioGroup.add(rimLight);

  // Subtle floor disc & calibrated grid turntable
  const floorGeo = new THREE.CircleGeometry(14, 64);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x1c2128,
    roughness: 0.62,
    metalness: 0.18,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = -0.004;
  floor.receiveShadow = true;
  studioGroup.add(floor);

  const ringGeo = new THREE.RingGeometry(2.85, 2.91, 96);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x526071,
    transparent: true,
    opacity: 0.72,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.002;
  studioGroup.add(ring);

  const outerRingGeo = new THREE.RingGeometry(3.35, 3.38, 96);
  outerRingGeo.rotateX(-Math.PI / 2);
  const outerRing = new THREE.Mesh(outerRingGeo, ringMat);
  outerRing.position.y = 0.002;
  studioGroup.add(outerRing);

  const grid = new THREE.GridHelper(16, 32, 0x3b4452, 0x262d36);
  grid.position.y = 0.001;
  studioGroup.add(grid);

  // CAD axis hairlines (Red X, Blue Z)
  const axisXMat = new THREE.LineBasicMaterial({ color: 0xb91c1c, transparent: true, opacity: 0.6 });
  const axisXGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-4.2, 0.003, 0),
    new THREE.Vector3(4.2, 0.003, 0),
  ]);
  studioGroup.add(new THREE.Line(axisXGeo, axisXMat));

  const axisZMat = new THREE.LineBasicMaterial({ color: 0x2563eb, transparent: true, opacity: 0.6 });
  const axisZGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0.003, -4.2),
    new THREE.Vector3(0, 0.003, 4.2),
  ]);
  studioGroup.add(new THREE.Line(axisZGeo, axisZMat));

  scene.add(studioGroup);
  return studioGroup;
}

export class VehicleAssetSheetRenderer {
  private heroMount: HTMLElement;
  private isSoftwareGl: boolean;
  private heroRenderer: THREE.WebGLRenderer;
  private sheetRenderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private heroCamera: THREE.PerspectiveCamera;
  private sheetCamera: THREE.PerspectiveCamera;
  private envTex: THREE.Texture;
  private cockpitFillLight: THREE.PointLight;

  private activeRig: PlayerVehicleRig | null = null;
  private sheetCanvases: SheetViewCanvases = {};
  private onStats?: (stats: VehicleMeshStats) => void;
  private onLoadError?: (msg: string) => void;

  private loadSeq = 0;
  private currentCustom: CarCustomization | null = null;
  private autoRotate = true;
  private orbitYaw = -Math.PI * 0.24;
  private orbitPitch = 0.22;
  private orbitDist = 5.15;
  private isDragging = false;
  private activePointerId: number | null = null;
  private lastX = 0;
  private lastY = 0;

  private disposed = false;
  private frameId = 0;
  private sheetTimer = 0;
  private clock = new THREE.Clock();

  private onResizeBound: () => void;
  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerMoveBound: (e: PointerEvent) => void;
  private onPointerUpBound: (e: PointerEvent) => void;
  private onWheelBound: (e: WheelEvent) => void;

  constructor(opts: {
    heroMount: HTMLElement;
    onStats?: (stats: VehicleMeshStats) => void;
    onLoadError?: (msg: string) => void;
  }) {
    this.heroMount = opts.heroMount;
    this.onStats = opts.onStats;
    this.onLoadError = opts.onLoadError;
    this.isSoftwareGl = detectSoftwareGl();

    const w = Math.max(1, this.heroMount.clientWidth);
    const h = Math.max(1, this.heroMount.clientHeight);

    this.heroRenderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.heroRenderer.outputColorSpace = THREE.SRGBColorSpace;
    this.heroRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.heroRenderer.toneMappingExposure = 1.12;
    this.heroRenderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.heroRenderer.setSize(w, h);
    this.heroRenderer.shadowMap.enabled = !this.isSoftwareGl;
    this.heroRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.heroRenderer.domElement.style.display = 'block';
    this.heroRenderer.domElement.style.width = '100%';
    this.heroRenderer.domElement.style.height = '100%';
    this.heroRenderer.domElement.style.touchAction = 'none';
    this.heroMount.appendChild(this.heroRenderer.domElement);

    // Single lightweight offscreen renderer for baking the 8 technical sheet sub-views
    this.sheetRenderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.sheetRenderer.outputColorSpace = THREE.SRGBColorSpace;
    this.sheetRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.sheetRenderer.toneMappingExposure = 1.12;
    this.sheetRenderer.setPixelRatio(1);
    this.sheetRenderer.setSize(480, 300);

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.heroRenderer);
    this.envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTex;
    pmrem.dispose();

    buildStudioEnvironment(this.scene, this.isSoftwareGl);

    this.cockpitFillLight = new THREE.PointLight(0xffffff, 0, 4.5);
    this.scene.add(this.cockpitFillLight);

    this.heroCamera = new THREE.PerspectiveCamera(36, w / h, 0.1, 80);
    this.sheetCamera = new THREE.PerspectiveCamera(26, 480 / 300, 0.08, 80);

    this.onResizeBound = this.handleResize.bind(this);
    this.onPointerDownBound = (e: PointerEvent) => {
      this.activePointerId = e.pointerId;
      this.isDragging = true;
      this.autoRotate = false;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    };
    this.onPointerMoveBound = (e: PointerEvent) => {
      if (!this.isDragging || this.activePointerId !== e.pointerId) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.orbitYaw -= dx * 0.0085;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.006, 0.04, 1.15);
    };
    this.onPointerUpBound = (e: PointerEvent) => {
      if (this.activePointerId === e.pointerId) {
        this.isDragging = false;
        this.activePointerId = null;
      }
    };
    this.onWheelBound = (e: WheelEvent) => {
      this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.0035, 3.0, 9.5);
    };

    window.addEventListener('resize', this.onResizeBound);
    this.heroRenderer.domElement.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerUpBound);
    this.heroRenderer.domElement.addEventListener('wheel', this.onWheelBound, { passive: true });

    this.clock.start();
    this.tick();
  }

  public setSheetCanvases(canvases: SheetViewCanvases): void {
    this.sheetCanvases = canvases;
    if (this.activeRig) {
      this.scheduleSheetBake(20);
    }
  }

  public setAutoRotate(enabled: boolean): void {
    this.autoRotate = enabled;
  }

  public zoom(delta: number): void {
    this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + delta, 3.0, 9.5);
  }

  public resetHeroAngle(): void {
    this.orbitYaw = -Math.PI * 0.24;
    this.orbitPitch = 0.22;
    this.orbitDist = 5.15;
  }

  public async setVehicle(custom: CarCustomization): Promise<void> {
    const prevUrl = this.currentCustom?.customModelUrl;
    this.currentCustom = { ...custom };

    if (
      custom.customModelUrl &&
      prevUrl === custom.customModelUrl &&
      this.activeRig?.updateCustomTransform
    ) {
      this.activeRig.updateCustomTransform(custom);
      this.onStats?.(measureRigStats(this.activeRig));
      this.scheduleSheetBake(85);
      return;
    }

    const seq = ++this.loadSeq;
    let nextRig: PlayerVehicleRig;
    try {
      if (custom.customModelUrl) {
        nextRig = await loadCustomGlbVehicle(custom.customModelUrl, custom);
      } else {
        nextRig = createPlayerVehicle(custom);
      }
    } catch {
      if (this.disposed || seq !== this.loadSeq) return;
      this.onLoadError?.('Не вдалося відобразити 3D-модель у студії');
      return;
    }

    if (this.disposed || seq !== this.loadSeq) {
      disposeObjectTree(nextRig.root);
      return;
    }

    if (this.activeRig) {
      this.scene.remove(this.activeRig.root);
      disposeObjectTree(this.activeRig.root);
    }
    this.activeRig = nextRig;
    this.activeRig.headlightLenses.emissiveIntensity = 1.1;
    this.activeRig.drlMat.emissiveIntensity = 1.65;
    this.activeRig.brakeLights.emissiveIntensity = 0.75;
    this.scene.add(this.activeRig.root);

    this.onStats?.(measureRigStats(this.activeRig));
    this.scheduleSheetBake(25);
  }

  private scheduleSheetBake(delayMs = 50): void {
    if (this.disposed) return;
    window.clearTimeout(this.sheetTimer);
    this.sheetTimer = window.setTimeout(() => {
      if (!this.disposed) {
        this.bakeSheetViews();
      }
    }, delayMs);
  }

  private bakeSheetViews(): void {
    const rig = this.activeRig;
    if (!rig || this.disposed) return;

    const len = Math.max(3.4, rig.chassisLength || 4.5);
    const width = Math.max(1.5, rig.chassisWidth || 1.96);
    const eyeY = rig.cockpitEyeY || 1.12;
    const midY = Math.max(0.55, eyeY * 0.56);

    const drawToTarget = (
      key: AssetSheetViewKey,
      pos: [number, number, number],
      look: [number, number, number],
      fov: number,
      upVec: [number, number, number] = [0, 1, 0],
    ) => {
      const target = this.sheetCanvases[key];
      if (!target) return;
      const tw = Math.max(160, target.clientWidth || 320);
      const th = Math.max(100, target.clientHeight || 200);
      if (target.width !== tw || target.height !== th) {
        target.width = tw;
        target.height = th;
      }

      this.sheetRenderer.setSize(tw, th, false);
      this.sheetCamera.fov = fov;
      this.sheetCamera.aspect = tw / th;
      this.sheetCamera.up.set(upVec[0], upVec[1], upVec[2]);
      this.sheetCamera.position.set(pos[0], pos[1], pos[2]);
      this.sheetCamera.lookAt(look[0], look[1], look[2]);
      this.sheetCamera.updateProjectionMatrix();

      this.sheetRenderer.render(this.scene, this.sheetCamera);
      const ctx = target.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, tw, th);
        ctx.drawImage(this.sheetRenderer.domElement, 0, 0, tw, th);
      }
    };

    // 1. Front View
    drawToTarget('front', [0, midY + 0.08, -len * 1.48], [0, midY, 0], 25);

    // 2. Side Profile View (shows exact tire contact with ground line y = 0!)
    drawToTarget('side', [-len * 1.72, midY + 0.05, 0], [0, midY * 0.95, 0], 23);

    // 3. Rear View
    drawToTarget('rear', [0, midY + 0.12, len * 1.48], [0, midY, 0], 25);

    // 4. Rear 3/4 Tail View
    drawToTarget('rear34', [-width * 1.45, midY + 0.58, len * 1.25], [0, midY * 0.88, 0], 28);

    // 5. Top-Down / Roof View
    drawToTarget('top', [0, len * 1.85, 0.01], [0, 0, 0], 26, [-1, 0, 0]);

    // 6. Interior Cockpit View
    const drvX = -(rig.cockpitDriverX ?? 0.34);
    const eyeZ = -(rig.cockpitFwdZ ?? -0.05);
    rig.setCockpitViewMode?.(true);
    this.cockpitFillLight.position.set(drvX * 0.4, eyeY + 0.16, eyeZ + 0.2);
    this.cockpitFillLight.intensity = 2.4;
    drawToTarget(
      'cockpit',
      [drvX, eyeY, eyeZ],
      [drvX * 0.85, eyeY - 0.14, eyeZ - 1.4],
      58,
    );
    this.cockpitFillLight.intensity = 0;
    rig.setCockpitViewMode?.(false);

    // 7. Wheel & Suspension Detail (front-left wheel close-up)
    const wheelZ = -len * 0.31;
    drawToTarget(
      'wheel',
      [-width * 0.5 - 1.45, 0.42, wheelZ - 0.18],
      [-width * 0.43, 0.36, wheelZ],
      28,
    );

    // 8. Wireframe Mesh
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0xdbe3ed,
      wireframe: true,
    });
    const prevOverride = this.scene.overrideMaterial;
    this.scene.overrideMaterial = wireMat;
    drawToTarget('wireframe', [-len * 0.92, midY + 0.65, -len * 0.98], [0, midY * 0.85, 0], 32);
    this.scene.overrideMaterial = prevOverride;
    wireMat.dispose();
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.heroMount.clientWidth);
    const h = Math.max(1, this.heroMount.clientHeight);
    this.heroCamera.aspect = w / h;
    this.heroCamera.updateProjectionMatrix();
    this.heroRenderer.setSize(w, h);
    this.scheduleSheetBake(120);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.heroRenderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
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
    if (this.disposed) return;
    const dt = Math.min(0.05, this.clock.getDelta());

    if (this.autoRotate && !this.isDragging) {
      this.orbitYaw += dt * 0.34;
    }

    const rig = this.activeRig;
    const targetY = rig ? Math.max(0.45, (rig.cockpitEyeY || 1.1) * 0.54) : 0.62;
    const horiz = Math.cos(this.orbitPitch) * this.orbitDist;
    const vert = Math.sin(this.orbitPitch) * this.orbitDist;

    this.heroCamera.position.set(
      Math.sin(this.orbitYaw) * horiz,
      targetY + vert,
      -Math.cos(this.orbitYaw) * horiz,
    );
    this.heroCamera.lookAt(0, targetY, 0);
    this.heroRenderer.render(this.scene, this.heroCamera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    window.clearTimeout(this.sheetTimer);
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResizeBound);
    this.heroRenderer.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerUpBound);
    this.heroRenderer.domElement.removeEventListener('wheel', this.onWheelBound);

    if (this.activeRig) {
      this.scene.remove(this.activeRig.root);
      disposeObjectTree(this.activeRig.root);
      this.activeRig = null;
    }
    disposeObjectTree(this.scene);
    this.envTex.dispose();

    this.sheetRenderer.dispose();
    this.heroRenderer.dispose();
    if (this.heroRenderer.domElement.parentNode === this.heroMount) {
      this.heroMount.removeChild(this.heroRenderer.domElement);
    }
  }
}
