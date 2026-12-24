import * as THREE from 'three';
import { unzipSync } from 'fflate';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { type GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CarCustomization } from '../types/sim';
import {
  createCarHeadlightRig,
  getSharedShadowTexture,
  type PlayerVehicleRig,
} from './vehicleModels';

let sharedDracoLoader: DRACOLoader | null = null;
let sharedGltfLoader: GLTFLoader | null = null;

function getDracoLoader(): DRACOLoader {
  if (!sharedDracoLoader) {
    const draco = new DRACOLoader();
    draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
    sharedDracoLoader = draco;
  }
  return sharedDracoLoader;
}

function getGltfLoader(): GLTFLoader {
  if (!sharedGltfLoader) {
    const loader = new GLTFLoader();
    loader.setDRACOLoader(getDracoLoader());
    sharedGltfLoader = loader;
  }
  return sharedGltfLoader;
}

function guessMimeType(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.gltf')) return 'model/gltf+json';
  if (lower.endsWith('.glb')) return 'model/gltf-binary';
  if (lower.endsWith('.bin')) return 'application/octet-stream';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'application/octet-stream';
}

function normalizeArchivePath(raw: string): string {
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  const clean = decoded.split('#')[0].split('?')[0].replace(/\\/g, '/').replace(/^(\.\/)+/, '');
  const parts: string[] = [];
  for (const seg of clean.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      parts.pop();
    } else {
      parts.push(seg);
    }
  }
  return parts.join('/').toLowerCase();
}

async function loadGltfOrZip(url: string): Promise<GLTF> {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Failed to fetch model (${resp.status})`);
  }
  const bytes = new Uint8Array(await resp.arrayBuffer());
  const isZip =
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05);

  if (!isZip) {
    return getGltfLoader().loadAsync(url);
  }

  const entries = unzipSync(bytes);
  const pathUrlMap = new Map<string, string>();
  const baseNameUrlMap = new Map<string, string>();
  const createdUrls: string[] = [];

  let mainEntryPath: string | null = null;
  let mainEntryDepth = Infinity;

  for (const [rawName, fileBytes] of Object.entries(entries)) {
    if (!fileBytes || fileBytes.length === 0) continue;
    if (rawName.endsWith('/')) continue;
    const norm = normalizeArchivePath(rawName);
    if (!norm || norm.includes('__macosx/') || norm.split('/').pop()?.startsWith('._')) {
      continue;
    }

    const copied = new Uint8Array(fileBytes.byteLength);
    copied.set(fileBytes);
    const blobUrl = URL.createObjectURL(new Blob([copied.buffer], { type: guessMimeType(norm) }));
    createdUrls.push(blobUrl);
    pathUrlMap.set(norm, blobUrl);

    const baseName = norm.split('/').pop() || norm;
    if (!baseNameUrlMap.has(baseName)) {
      baseNameUrlMap.set(baseName, blobUrl);
    }

    if (/\.(glb|gltf)$/i.test(norm)) {
      const depth = norm.split('/').length;
      if (
        !mainEntryPath ||
        depth < mainEntryDepth ||
        (depth === mainEntryDepth && norm.endsWith('.glb') && !mainEntryPath.endsWith('.glb'))
      ) {
        mainEntryPath = norm;
        mainEntryDepth = depth;
      }
    }
  }

  if (!mainEntryPath) {
    createdUrls.forEach((u) => URL.revokeObjectURL(u));
    throw new Error('No .gltf or .glb entry found inside archive');
  }

  const entryUrl = pathUrlMap.get(mainEntryPath)!;
  const entryBase = THREE.LoaderUtils.extractUrlBase(entryUrl);
  const entryDir = mainEntryPath.includes('/')
    ? mainEntryPath.slice(0, mainEntryPath.lastIndexOf('/') + 1)
    : '';

  const manager = new THREE.LoadingManager();
  manager.setURLModifier((requestedUrl: string) => {
    if (requestedUrl === entryUrl || requestedUrl.startsWith('data:')) {
      return requestedUrl;
    }
    if (!requestedUrl.startsWith(entryBase)) {
      return requestedUrl;
    }
    const relRaw = requestedUrl.slice(entryBase.length);
    const relNorm = normalizeArchivePath(relRaw);
    if (entryDir) {
      const withDir = normalizeArchivePath(entryDir + relRaw);
      const hitDir = pathUrlMap.get(withDir);
      if (hitDir) return hitDir;
    }
    const hitDirect = pathUrlMap.get(relNorm);
    if (hitDirect) return hitDirect;

    const relBase = relNorm.split('/').pop() || relNorm;
    const hitBase = baseNameUrlMap.get(relBase);
    if (hitBase) return hitBase;

    return requestedUrl;
  });

  const zipLoader = new GLTFLoader(manager);
  zipLoader.setDRACOLoader(getDracoLoader());

  try {
    return await zipLoader.loadAsync(entryUrl);
  } finally {
    window.setTimeout(() => {
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    }, 4500);
  }
}

function isLikelyFloorOrShadowMesh(mesh: THREE.Mesh, meshBox: THREE.Box3): boolean {
  const size = new THREE.Vector3();
  meshBox.getSize(size);
  const maxHoriz = Math.max(size.x, size.z);
  const minHoriz = Math.min(size.x, size.z);
  const nameLower = (mesh.name || '').toLowerCase();

  // Thin flat quads named shadow/ground/floor/plane/backdrop/grid
  if (
    /(shadow|ground|floor|backdrop|studio|pedestal|turntable|platform|plane|grid)/.test(
      nameLower,
    ) &&
    size.y < Math.max(0.08, maxHoriz * 0.03)
  ) {
    return true;
  }

  // Transparent or very dark flat plane larger than typical car parts
  if (size.y < 0.025 && maxHoriz > 2.2 && minHoriz > 1.4) {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const hasTransparentShadow = mats.some(
      (m) => m && (m.transparent || m.opacity < 0.92),
    );
    if (hasTransparentShadow) return true;
  }

  return false;
}

function measureVehicleBounds(root: THREE.Object3D): {
  carBox: THREE.Box3;
  wheelsBox: THREE.Box3;
} {
  root.updateMatrixWorld(true);
  const carBox = new THREE.Box3();
  const wheelsBox = new THREE.Box3();
  const fallbackBox = new THREE.Box3().setFromObject(root);
  const tempBox = new THREE.Box3();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.visible || !obj.geometry) return;
    obj.geometry.computeBoundingBox();
    if (!obj.geometry.boundingBox) return;

    tempBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
    if (tempBox.isEmpty()) return;

    if (isLikelyFloorOrShadowMesh(obj, tempBox)) {
      obj.visible = false;
      return;
    }

    carBox.union(tempBox);

    const nameLower = (obj.name || obj.parent?.name || '').toLowerCase();
    if (/(wheel|tyre|tire|rim|колес)/.test(nameLower)) {
      wheelsBox.union(tempBox);
    }
  });

  if (carBox.isEmpty()) {
    carBox.copy(fallbackBox);
  }
  return { carBox, wheelsBox };
}

interface PaintMatRecord {
  mat: THREE.MeshStandardMaterial;
  origColor: THREE.Color;
  origMap: THREE.Texture | null;
  origMetalness: number;
  origRoughness: number;
}

interface GlassMatRecord {
  mat: THREE.Material & {
    opacity: number;
    transparent: boolean;
    depthWrite: boolean;
    side: THREE.Side;
  };
  origOpacity: number;
  origTransparent: boolean;
  origSide: THREE.Side;
}

interface DoorHingeRecord {
  obj: THREE.Object3D;
  origParent: THREE.Object3D;
  hinge: THREE.Group;
  side: 'left' | 'right';
}

function isObjectDescendantOf(obj: THREE.Object3D, ancestor: THREE.Object3D | null): boolean {
  let p: THREE.Object3D | null = obj;
  while (p) {
    if (p === ancestor) return true;
    p = p.parent;
  }
  return false;
}

export async function loadCustomGlbVehicle(
  url: string,
  custom: CarCustomization,
): Promise<PlayerVehicleRig> {
  const gltf = await loadGltfOrZip(url);

  const root = new THREE.Group();
  root.name = 'Root';
  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'Chassis';
  root.add(bodyGroup);

  const transformPivot = new THREE.Group();
  transformPivot.name = 'Custom_GLB_TransformPivot';
  const baseHolder = new THREE.Group();
  baseHolder.name = 'Custom_GLB_BaseHolder';

  const rawModel = gltf.scene;
  baseHolder.add(rawModel);
  transformPivot.add(baseHolder);
  bodyGroup.add(transformPivot);

  // Measure real car meshes (stripping any baked shadow/floor quads)
  const { carBox: initialBox } = measureVehicleBounds(rawModel);
  const initialSize = new THREE.Vector3();
  initialBox.getSize(initialSize);

  // Auto-align long axis along Z so front/rear aligns with simulator heading
  if (initialSize.x > initialSize.z * 1.15) {
    rawModel.rotation.y += Math.PI / 2;
  }

  const { carBox: orientedBox } = measureVehicleBounds(rawModel);
  const orientedSize = new THREE.Vector3();
  orientedBox.getSize(orientedSize);

  // Normalize length to ~4.52m standard car proportions
  const targetLen = 4.52;
  const maxHoriz = Math.max(0.01, orientedSize.z, orientedSize.x);
  const scaleFactor = targetLen / maxHoriz;
  rawModel.scale.multiplyScalar(scaleFactor);

  const { carBox: scaledCarBox, wheelsBox: scaledWheelsBox } = measureVehicleBounds(rawModel);
  const scaledCenter = new THREE.Vector3();
  const scaledSize = new THREE.Vector3();
  scaledCarBox.getCenter(scaledCenter);
  scaledCarBox.getSize(scaledSize);

  // Prefer wheel contact bottom when wheels are present near the base of the car
  let groundMinY = scaledCarBox.min.y;
  if (
    !scaledWheelsBox.isEmpty() &&
    scaledWheelsBox.min.y >= scaledCarBox.min.y - 0.05 &&
    scaledWheelsBox.min.y <= scaledCarBox.min.y + 0.35
  ) {
    groundMinY = scaledWheelsBox.min.y;
  }

  // Center XZ on origin and rest bottom of tires flush on y = 0
  rawModel.position.x -= scaledCenter.x;
  rawModel.position.z -= scaledCenter.z;
  rawModel.position.y -= groundMinY;

  const baseChassisLength = Math.max(3.6, Math.min(8.5, scaledSize.z || 4.52));
  const baseChassisWidth = Math.max(1.5, Math.min(2.6, scaledSize.x || 1.98));
  const baseRoofHeight = Math.max(1.05, Math.min(3.2, scaledSize.y || 1.32));

  // Classify meshes, glass, seats/obstructions, paint materials, wheels, steering wheel, and doors
  const detectedWheels: THREE.Object3D[] = [];
  let detectedSteeringWheel: THREE.Object3D | null = null;
  const wheelBox = new THREE.Box3();
  const wheelCenter = new THREE.Vector3();
  const wheelWorldPos = new THREE.Vector3();

  const allVehicleMeshes: THREE.Mesh[] = [];
  const staticCockpitHideMeshes = new Set<THREE.Mesh>();
  const dynamicCockpitHideMeshes = new Set<THREE.Mesh>();
  const glassRecords = new Map<THREE.Material, GlassMatRecord>();
  const explicitPaintMats = new Set<THREE.MeshStandardMaterial>();
  const blockedPaintMats = new Set<THREE.Material>();
  const fallbackCandidateScores = new Map<THREE.MeshStandardMaterial, number>();
  const detectedDoorObjs: THREE.Object3D[] = [];

  const glassRegex =
    /glass|windshield|windscreen|window|parabrisas|vitre|fenetre|стекл|скло|лобов|glaze|visor/;
  const seatHideRegex =
    /seat|headrest|backrest|bolster|cushion|pillow|chair|сидін|крісл|підголов|driver|occupant|human|person|avatar|helmet|шолом/;
  const wheelRegex = /wheel|tyre|tire|rim|brake|caliper|disc|hub|disk|шини|диск|колес|alloy/;
  const lightRegex =
    /light|lamp|headlight|taillight|brake_light|blinker|indicator|turn|фара|стоп|ліхтар|drl|fog/;
  const trimInteriorRegex =
    /chrome|grill|grille|exhaust|pipe|muffler|mirror|wiper|logo|badge|emblem|plate|number|rubber|carbon|trim|plastic|underbody|undercarriage|chassis_bottom|suspension|axle|interior|cabin|dash|carpet|floor|steering|volant|pedal|console|roof_liner|салон|керм|решіт|хром|глушник/;
  const paintRegex =
    /paint|carpaint|car_paint|body|exterior|chassis|shell|bonnet|hood|fender|door|bumper|roof|trunk|spoiler|quarter|panel|кузов|фарб|lack|clearcoat|car_color|ext_color|primary/;

  rawModel.updateMatrixWorld(true);
  const meshBoxTmp = new THREE.Box3();
  const meshSizeTmp = new THREE.Vector3();

  rawModel.traverse((obj) => {
    const nameLower = (obj.name || '').toLowerCase();
    const parentLower = (obj.parent?.name || '').toLowerCase();
    const nodeCombo = `${nameLower} ${parentLower}`;

    if (!detectedSteeringWheel && /steer|volant|керм|руль/.test(nameLower)) {
      detectedSteeringWheel = obj;
    }

    // Collect door node candidates (skip small switches/handles, avoid tracking child if parent door is already tracked)
    if (
      /door|двер/.test(nameLower) &&
      !/(handle|sill|frame|jam|hinge|seal|trim|switch|button|ручк)/.test(nameLower) &&
      obj.parent
    ) {
      let ancestorTracked = false;
      let p: THREE.Object3D | null = obj.parent;
      while (p) {
        if (detectedDoorObjs.includes(p)) {
          ancestorTracked = true;
          break;
        }
        p = p.parent;
      }
      if (!ancestorTracked) {
        meshBoxTmp.setFromObject(obj);
        meshBoxTmp.getSize(meshSizeTmp);
        if (
          meshSizeTmp.z < baseChassisLength * 0.68 &&
          meshSizeTmp.x < baseChassisWidth * 0.68 &&
          Math.max(meshSizeTmp.x, meshSizeTmp.y, meshSizeTmp.z) > 0.28
        ) {
          detectedDoorObjs.push(obj);
        }
      }
    }

    if (/^(wheel|tyre|tire|rim|колес)/.test(nameLower) || /(fl|fr|rl|rr)$/.test(nameLower)) {
      if (obj.children.length > 0 || obj instanceof THREE.Mesh) {
        let ancestorTracked = false;
        let p = obj.parent;
        while (p) {
          if (detectedWheels.includes(p)) {
            ancestorTracked = true;
            break;
          }
          p = p.parent;
        }
        if (!ancestorTracked) {
          wheelBox.setFromObject(obj);
          wheelBox.getCenter(wheelCenter);
          obj.getWorldPosition(wheelWorldPos);
          if (wheelWorldPos.distanceTo(wheelCenter) < 0.18) {
            detectedWheels.push(obj);
          }
        }
      }
    }

    if (obj instanceof THREE.Mesh && obj.visible && obj.geometry) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      allVehicleMeshes.push(obj);

      meshBoxTmp.setFromObject(obj);
      meshBoxTmp.getSize(meshSizeTmp);
      const meshExtent = meshSizeTmp.x * meshSizeTmp.y + meshSizeTmp.y * meshSizeTmp.z + meshSizeTmp.x * meshSizeTmp.z;

      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const hasSeatName = seatHideRegex.test(nodeCombo);
      let hasSeatMat = false;

      for (const m of mats) {
        if (!m) continue;
        if ('envMapIntensity' in m && typeof m.envMapIntensity === 'number') {
          m.envMapIntensity = Math.max(1.2, m.envMapIntensity);
        }

        const matName = (m.name || '').toLowerCase();
        const fullName = `${nodeCombo} ${matName}`;

        if (seatHideRegex.test(matName)) {
          hasSeatMat = true;
        }

        const isGlassMat =
          glassRegex.test(fullName) ||
          (m.transparent && m.opacity < 0.88) ||
          ('transmission' in m && typeof (m as THREE.MeshPhysicalMaterial).transmission === 'number' && (m as THREE.MeshPhysicalMaterial).transmission > 0.12);

        if (isGlassMat) {
          blockedPaintMats.add(m);
          if (!glassRecords.has(m)) {
            const matAny = m as THREE.Material & {
              opacity: number;
              transparent: boolean;
              depthWrite: boolean;
              side: THREE.Side;
            };
            glassRecords.set(m, {
              mat: matAny,
              origOpacity: Math.min(0.68, matAny.opacity ?? 0.45),
              origTransparent: Boolean(matAny.transparent),
              origSide: matAny.side,
            });
            matAny.transparent = true;
            matAny.depthWrite = false;
            matAny.side = THREE.FrontSide;
            matAny.opacity = Math.min(0.45, matAny.opacity ?? 0.45);
          }
          continue;
        }

        if (!(m instanceof THREE.MeshStandardMaterial)) continue;

        const isEmissiveLight =
          lightRegex.test(fullName) ||
          (m.emissiveIntensity > 0.25 && m.emissive.getHex() !== 0x000000);
        const isBlockedCategory =
          wheelRegex.test(fullName) ||
          isEmissiveLight ||
          seatHideRegex.test(fullName) ||
          trimInteriorRegex.test(fullName);

        if (isBlockedCategory) {
          blockedPaintMats.add(m);
          continue;
        }

        if (paintRegex.test(fullName)) {
          explicitPaintMats.add(m);
        } else if (!m.transparent && m.opacity >= 0.92) {
          // Skip dull black matte underbody/tire materials in fallback candidates
          const lum = m.color.r * 0.299 + m.color.g * 0.587 + m.color.b * 0.114;
          const isDullDark = lum < 0.06 && (m.roughness ?? 0.5) > 0.65;
          if (!isDullDark) {
            fallbackCandidateScores.set(m, (fallbackCandidateScores.get(m) ?? 0) + meshExtent);
          }
        }
      }

      if (hasSeatName || hasSeatMat) {
        staticCockpitHideMeshes.add(obj);
      }
    }
  });

  // Build paint material records (prefer explicit paint names; fallback to dominant exterior shell material)
  const chosenPaintMats = new Set<THREE.MeshStandardMaterial>();
  for (const m of explicitPaintMats) {
    if (!blockedPaintMats.has(m)) chosenPaintMats.add(m);
  }
  if (chosenPaintMats.size === 0 && fallbackCandidateScores.size > 0) {
    const sorted = Array.from(fallbackCandidateScores.entries())
      .filter(([m]) => !blockedPaintMats.has(m))
      .sort((a, b) => b[1] - a[1]);
    if (sorted.length > 0) {
      chosenPaintMats.add(sorted[0][0]);
      // Also include secondary body panel material if similar footprint (>35% of largest)
      if (sorted.length > 1 && sorted[1][1] >= sorted[0][1] * 0.35) {
        chosenPaintMats.add(sorted[1][0]);
      }
    }
  }

  const paintRecords: PaintMatRecord[] = Array.from(chosenPaintMats).map((mat) => ({
    mat,
    origColor: mat.color.clone(),
    origMap: mat.map ?? null,
    origMetalness: mat.metalness ?? 0.35,
    origRoughness: mat.roughness ?? 0.34,
  }));

  // Door setup: check embedded GLTF door animations first, then fall back to detected door node hinges
  let doorMixer: THREE.AnimationMixer | null = null;
  let doorAction: THREE.AnimationAction | null = null;
  let doorClipDuration = 0;

  if (gltf.animations && gltf.animations.length > 0) {
    const doorClip =
      gltf.animations.find(
        (clip) =>
          /door|open|двер|port/.test((clip.name || '').toLowerCase()) ||
          clip.tracks.some((tr) => /door|двер/.test(tr.name.toLowerCase())),
      ) ?? null;
    if (doorClip && doorClip.duration > 0.02) {
      doorClipDuration = doorClip.duration;
      doorMixer = new THREE.AnimationMixer(rawModel);
      doorAction = doorMixer.clipAction(doorClip);
      doorAction.clampWhenFinished = true;
      doorAction.loop = THREE.LoopOnce;
      doorAction.play();
      doorAction.paused = true;
    }
  }

  const doorHinges: DoorHingeRecord[] = [];
  if (!doorAction && detectedDoorObjs.length > 0) {
    for (const doorObj of detectedDoorObjs) {
      if (!doorObj.parent) continue;
      const hinge = new THREE.Group();
      hinge.name = `DoorHinge_${doorObj.name || doorHinges.length}`;
      const nm = (doorObj.name || '').toLowerCase();
      const sideHint: 'left' | 'right' =
        /left|_l\b|\.l\b|fl\b|rl\b|driver/.test(nm)
          ? 'left'
          : /right|_r\b|\.r\b|fr\b|rr\b|pass/.test(nm)
            ? 'right'
            : 'left';
      doorHinges.push({
        obj: doorObj,
        origParent: doorObj.parent,
        hinge,
        side: sideHint,
      });
    }
  }

  let currentDoorRatio = 0;
  let cockpitModeActive = false;

  const applyDoorsRatio = (ratio: number) => {
    currentDoorRatio = THREE.MathUtils.clamp(ratio, 0, 1);
    if (doorMixer && doorAction && doorClipDuration > 0) {
      doorAction.time = currentDoorRatio * doorClipDuration;
      doorMixer.update(0);
      return;
    }
    for (const dh of doorHinges) {
      dh.hinge.rotation.y = dh.side === 'left' ? -currentDoorRatio * 0.96 : currentDoorRatio * 0.96;
    }
  };

  const applyCockpitViewMode = (active: boolean) => {
    cockpitModeActive = active;
    for (const rec of glassRecords.values()) {
      if (active) {
        rec.mat.transparent = true;
        rec.mat.opacity = Math.min(rec.origOpacity, 0.08);
      } else {
        rec.mat.transparent = rec.origTransparent || rec.origOpacity < 0.98;
        rec.mat.opacity = rec.origOpacity;
      }
    }
    for (const mesh of staticCockpitHideMeshes) {
      mesh.visible = !active;
    }
    for (const mesh of dynamicCockpitHideMeshes) {
      mesh.visible = !active;
    }
  };

  // Ground contact shadow
  const shadowGeo = new THREE.PlaneGeometry(baseChassisWidth + 0.6, baseChassisLength + 0.65);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowPlane = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: getSharedShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.78,
    }),
  );
  shadowPlane.position.y = 0.02;
  root.add(shadowPlane);

  // Headlight spotlights + long-range high beam + beam cones
  const {
    headlightLeft,
    headlightRight,
    headlightTargetLeft,
    headlightTargetRight,
    headlightHighBeam,
    headlightHighBeamTarget,
    headlightNearFill,
    headlightBeamGroup,
    headlightBeamMat,
  } = createCarHeadlightRig(bodyGroup, baseChassisWidth, baseChassisLength, 0);

  const exhaustSocketL = new THREE.Object3D();
  exhaustSocketL.position.set(-0.38, 0.25, baseChassisLength * 0.5 + 0.08);
  const exhaustSocketR = new THREE.Object3D();
  exhaustSocketR.position.set(0.38, 0.25, baseChassisLength * 0.5 + 0.08);
  bodyGroup.add(exhaustSocketL, exhaustSocketR);

  const axleZ = baseChassisLength * 0.31;
  const axleX = baseChassisWidth * 0.43;
  const wheelSockets: THREE.Object3D[] = [];
  for (const [wx, wz] of [
    [-axleX, -axleZ],
    [axleX, -axleZ],
    [-axleX, axleZ],
    [axleX, axleZ],
  ]) {
    const s = new THREE.Object3D();
    s.position.set(wx, 0.04, wz);
    root.add(s);
    wheelSockets.push(s);
  }

  const steeringWheel = new THREE.Group();
  if (detectedSteeringWheel) {
    steeringWheel.name = 'Steering_Wheel_Proxy';
  }
  const frontLeftPivot = new THREE.Group();
  const frontRightPivot = new THREE.Group();
  const doorLeftPivot = new THREE.Group();
  const doorRightPivot = new THREE.Group();
  const activeWing = new THREE.Group();

  const drlMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff });
  const brakeLights = new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0xef4444 });
  const headlightLenses = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xfffbeb });
  const leftBlinkerMat = new THREE.MeshStandardMaterial({ color: 0x92400e, emissive: 0xf59e0b });
  const rightBlinkerMat = new THREE.MeshStandardMaterial({ color: 0x92400e, emissive: 0xf59e0b });
  const dashLeftArrow = new THREE.MeshBasicMaterial({ color: 0x14532d });
  const dashRightArrow = new THREE.MeshBasicMaterial({ color: 0x14532d });

  const rig: PlayerVehicleRig = {
    root,
    bodyGroup,
    steeringWheel,
    frontLeftPivot,
    frontRightPivot,
    wheels: detectedWheels,
    calipers: [],
    doorLeftPivot,
    doorRightPivot,
    activeWing,
    aeroFlapsLeft: [],
    aeroFlapsRight: [],
    exhaustSocketL,
    exhaustSocketR,
    wheelSockets,
    drlMat,
    brakeLights,
    headlightLenses,
    leftBlinkerMat,
    rightBlinkerMat,
    dashLeftArrow,
    dashRightArrow,
    headlightLeft,
    headlightRight,
    headlightTargetLeft,
    headlightTargetRight,
    headlightHighBeam,
    headlightHighBeamTarget,
    headlightNearFill,
    headlightBeamGroup,
    headlightBeamMat,
    wheelRadius: 0.35,
    chassisLength: baseChassisLength,
    chassisWidth: baseChassisWidth,
    cockpitEyeY: Math.max(0.98, baseRoofHeight * 0.84),
    cockpitFwdZ: 0.05,
    cockpitDriverX: 0.36,
    hasDoors: Boolean(doorAction) || doorHinges.length > 0,
    setDoorsRatio: applyDoorsRatio,
    setCockpitViewMode: applyCockpitViewMode,
  };

  const raycaster = new THREE.Raycaster();
  const bodyInv = new THREE.Matrix4();
  const relMat = new THREE.Matrix4();
  const localBox = new THREE.Box3();
  const localSize = new THREE.Vector3();
  const localCenter = new THREE.Vector3();
  const worldRayOrig = new THREE.Vector3();
  const worldRayDir = new THREE.Vector3();
  const tmpPt = new THREE.Vector3();

  const applyCustomTransform = (c: CarCustomization) => {
    const rotY = c.customModelRotateY ?? 0;
    const scale = THREE.MathUtils.clamp(c.customModelScale ?? 1, 0.45, 2.2);
    const offsetY = THREE.MathUtils.clamp(c.customModelOffsetY ?? 0, -1.0, 1.5);

    // Detach doors temporarily & restore visibility so transforms and bounding probes are exact
    const prevCockpitMode = cockpitModeActive;
    if (prevCockpitMode) applyCockpitViewMode(false);

    if (doorHinges.length > 0) {
      for (const dh of doorHinges) {
        dh.hinge.rotation.y = 0;
        dh.hinge.updateMatrixWorld(true);
        if (dh.obj.parent === dh.hinge) {
          dh.origParent.attach(dh.obj);
        }
      }
    }

    transformPivot.rotation.y = rotY;
    transformPivot.scale.setScalar(scale);
    transformPivot.position.y = offsetY;

    // Paint color customization (factory color vs custom tinted metallic)
    const useOrigColor = c.customUseOriginalColor !== false;
    for (const pr of paintRecords) {
      if (useOrigColor) {
        pr.mat.color.copy(pr.origColor);
        pr.mat.map = pr.origMap;
        pr.mat.metalness = pr.origMetalness;
        pr.mat.roughness = pr.origRoughness;
      } else {
        pr.mat.color.set(c.color);
        if (pr.origMap) {
          pr.mat.map = null;
        }
        pr.mat.metalness = Math.max(pr.origMetalness, 0.36);
        pr.mat.roughness = Math.min(pr.origRoughness, 0.32);
      }
      pr.mat.needsUpdate = true;
    }

    root.updateMatrixWorld(true);
    bodyInv.copy(bodyGroup.matrixWorld).invert();

    // Compute exact car bounding box in bodyGroup-local space (-Z forward, +Y up)
    localBox.makeEmpty();
    const probeMeshes: THREE.Mesh[] = [];
    for (const mesh of allVehicleMeshes) {
      if (!mesh.visible || !mesh.geometry) continue;
      mesh.geometry.computeBoundingBox();
      if (!mesh.geometry.boundingBox) continue;
      relMat.multiplyMatrices(bodyInv, mesh.matrixWorld);
      meshBoxTmp.copy(mesh.geometry.boundingBox).applyMatrix4(relMat);
      if (meshBoxTmp.isEmpty()) continue;
      localBox.union(meshBoxTmp);
      if (!glassRecords.has(Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)) {
        probeMeshes.push(mesh);
      }
    }
    if (localBox.isEmpty()) {
      localBox.set(
        new THREE.Vector3(-baseChassisWidth * 0.5, 0, -baseChassisLength * 0.5),
        new THREE.Vector3(baseChassisWidth * 0.5, baseRoofHeight, baseChassisLength * 0.5),
      );
    }
    localBox.getSize(localSize);

    // Re-seat door hinges at each door's true front-outer vertical edge in oriented space
    if (doorHinges.length > 0) {
      for (const dh of doorHinges) {
        dh.obj.updateMatrixWorld(true);
        const dBox = new THREE.Box3();
        const dTmp = new THREE.Box3();
        dh.obj.traverse((child) => {
          if (child instanceof THREE.Mesh && child.visible && child.geometry) {
            child.geometry.computeBoundingBox();
            if (!child.geometry.boundingBox) return;
            relMat.multiplyMatrices(bodyInv, child.matrixWorld);
            dTmp.copy(child.geometry.boundingBox).applyMatrix4(relMat);
            dBox.union(dTmp);
          }
        });
        if (!dBox.isEmpty()) {
          const dCenter = new THREE.Vector3();
          dBox.getCenter(dCenter);
          const nm = (dh.obj.name || '').toLowerCase();
          if (/left|_l\b|\.l\b|fl\b|rl\b|driver/.test(nm)) dh.side = 'left';
          else if (/right|_r\b|\.r\b|fr\b|rr\b|pass/.test(nm)) dh.side = 'right';
          else dh.side = dCenter.x < 0 ? 'left' : 'right';

          const hingeLocalX = dh.side === 'left' ? dBox.min.x : dBox.max.x;
          const hingeLocalZ = dBox.min.z; // Front-most edge of the door (-Z is forward)
          dh.hinge.position.set(hingeLocalX, dCenter.y, hingeLocalZ);
          dh.hinge.rotation.set(0, 0, 0);
          bodyGroup.add(dh.hinge);
          bodyGroup.updateMatrixWorld(true);
          dh.hinge.attach(dh.obj);
        }
      }
      applyDoorsRatio(currentDoorRatio);
    }

    const l = Math.max(3.2, localSize.z || baseChassisLength * scale);
    const w = Math.max(1.4, localSize.x || baseChassisWidth * scale);
    rig.chassisLength = l;
    rig.chassisWidth = w;

    // Downward ray probe helper in bodyGroup-local space
    const probeTopY = (lx: number, lz: number): number | null => {
      worldRayOrig.set(lx, localBox.max.y + 1.2, lz).applyMatrix4(bodyGroup.matrixWorld);
      worldRayDir.set(0, -1, 0).transformDirection(bodyGroup.matrixWorld).normalize();
      raycaster.set(worldRayOrig, worldRayDir);
      raycaster.near = 0.05;
      raycaster.far = localSize.y + 2.5;
      const hits = raycaster.intersectObjects(probeMeshes, false);
      if (hits.length === 0) return null;
      tmpPt.copy(hits[0].point).applyMatrix4(bodyInv);
      return tmpPt.y;
    };

    // 1. Bumper camera: always cleanly 22cm ahead of frontmost geometry
    rig.bumperCamFwdZ = Math.max(1.15, -localBox.min.z) + 0.22;
    rig.bumperCamY = THREE.MathUtils.clamp(localBox.min.y + localSize.y * 0.29, 0.34, 0.74);

    // 2. Hood camera: raycast front hood centerline so camera sits cleanly over the hood
    const hoodSamples: number[] = [];
    const hoodMaxRoofCut = localBox.min.y + localSize.y * 0.78;
    for (let i = 0; i < 6; i++) {
      const zTest = THREE.MathUtils.lerp(localBox.min.z * 0.24, localBox.min.z * 0.76, i / 5);
      const hy = probeTopY(0, zTest);
      if (hy !== null && hy < hoodMaxRoofCut && hy > localBox.min.y + 0.25) {
        hoodSamples.push(hy);
      }
    }
    hoodSamples.sort((a, b) => a - b);
    const hoodSurfaceY =
      hoodSamples.length > 0
        ? hoodSamples[Math.floor(hoodSamples.length * 0.65)]
        : localBox.min.y + localSize.y * 0.56;
    rig.hoodCamY = THREE.MathUtils.clamp(
      hoodSurfaceY + 0.22,
      localBox.min.y + 0.68,
      localBox.max.y - 0.1,
    );
    rig.hoodCamFwdZ = THREE.MathUtils.clamp(-localBox.min.z * 0.34, 0.55, l * 0.38);

    // 3. Cockpit camera: anchor behind steering wheel if found, otherwise probe windshield-to-roof profile
    let driverXOffset = THREE.MathUtils.clamp(w * 0.18, 0.28, 0.44);
    let baseEyeLocalZ = -l * 0.02;
    let baseEyeY = localBox.min.y + localSize.y * 0.72;
    let placedByWheel = false;

    if (detectedSteeringWheel) {
      detectedSteeringWheel.updateMatrixWorld(true);
      const swBox = new THREE.Box3();
      const swTmp = new THREE.Box3();
      detectedSteeringWheel.traverse((child) => {
        if (child instanceof THREE.Mesh && child.geometry) {
          child.geometry.computeBoundingBox();
          if (!child.geometry.boundingBox) return;
          relMat.multiplyMatrices(bodyInv, child.matrixWorld);
          swTmp.copy(child.geometry.boundingBox).applyMatrix4(relMat);
          swBox.union(swTmp);
        }
      });
      if (!swBox.isEmpty()) {
        const swSize = new THREE.Vector3();
        swBox.getSize(swSize);
        swBox.getCenter(localCenter);
        if (swSize.x < 0.9 && swSize.y < 0.9 && localCenter.y > localBox.min.y + 0.35) {
          placedByWheel = true;
          driverXOffset =
            Math.abs(localCenter.x) > 0.1
              ? THREE.MathUtils.clamp(-localCenter.x, -w * 0.34, w * 0.34)
              : driverXOffset;
          baseEyeLocalZ = localCenter.z + 0.35;
          const roofAtDriver = probeTopY(-driverXOffset, baseEyeLocalZ) ?? localBox.max.y;
          baseEyeY = THREE.MathUtils.clamp(
            localCenter.y + 0.32,
            localBox.min.y + localSize.y * 0.56,
            roofAtDriver - 0.14,
          );
        }
      }
    }

    if (!placedByWheel) {
      const profile: { z: number; y: number }[] = [];
      let peakRoofY = localBox.min.y + localSize.y * 0.85;
      for (let i = 0; i < 14; i++) {
        const pz = THREE.MathUtils.lerp(localBox.min.z * 0.55, localBox.max.z * 0.36, i / 13);
        const py = probeTopY(-driverXOffset, pz);
        if (py !== null) {
          profile.push({ z: pz, y: py });
          if (py > peakRoofY) peakRoofY = py;
        }
      }
      const cabinThreshold = localBox.min.y + (peakRoofY - localBox.min.y) * 0.84;
      const roofStart = profile.find((p) => p.y >= cabinThreshold);
      const windshieldEdgeZ = roofStart ? roofStart.z : -l * 0.08;
      baseEyeLocalZ = THREE.MathUtils.clamp(windshieldEdgeZ + 0.34, -l * 0.14, l * 0.22);
      const roofAboveEye = probeTopY(-driverXOffset, baseEyeLocalZ) ?? peakRoofY;
      baseEyeY = THREE.MathUtils.clamp(
        roofAboveEye - 0.21,
        Math.max(hoodSurfaceY + 0.26, localBox.min.y + localSize.y * 0.62),
        peakRoofY - 0.13,
      );
    }

    rig.cockpitDriverX = driverXOffset;
    rig.cockpitFwdZ = THREE.MathUtils.clamp(
      -baseEyeLocalZ + (c.customCockpitFwdOffset ?? 0),
      -1.2,
      1.4,
    );
    rig.cockpitEyeY = THREE.MathUtils.clamp(
      baseEyeY + (c.customCockpitYOffset ?? 0),
      0.55,
      2.8,
    );

    // 4. Identify any solid interior/seat/headliner/shell obstruction within 0.44m of cockpit eye so view out the windshield is unobstructed
    dynamicCockpitHideMeshes.clear();
    const eyeLocalX = -driverXOffset;
    const eyeLocalY = rig.cockpitEyeY;
    const eyeLocalZFinal = -rig.cockpitFwdZ;
    const eyePadBox = new THREE.Box3(
      new THREE.Vector3(eyeLocalX - 0.32, eyeLocalY - 0.28, eyeLocalZFinal - 0.48),
      new THREE.Vector3(eyeLocalX + 0.32, eyeLocalY + 0.26, eyeLocalZFinal + 0.42),
    );

    for (const mesh of allVehicleMeshes) {
      if (!mesh.visible || !mesh.geometry || staticCockpitHideMeshes.has(mesh)) continue;
      if (isObjectDescendantOf(mesh, detectedSteeringWheel)) continue;
      const nm = (mesh.name || '').toLowerCase();
      if (/steer|volant|dash|panel|керм|прилад/.test(nm)) continue;

      const mat0 = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
      if (mat0 && glassRecords.has(mat0)) continue;

      mesh.geometry.computeBoundingBox();
      if (!mesh.geometry.boundingBox) continue;
      relMat.multiplyMatrices(bodyInv, mesh.matrixWorld);
      meshBoxTmp.copy(mesh.geometry.boundingBox).applyMatrix4(relMat);
      meshBoxTmp.getSize(meshSizeTmp);

      // Hide small/medium interior parts right around the driver eye (headrests, roof pillars, solid interior boxes)
      const isWholeExteriorShell =
        meshSizeTmp.z > l * 0.72 && meshSizeTmp.x > w * 0.72 && meshSizeTmp.y > localSize.y * 0.65;
      if (!isWholeExteriorShell && meshBoxTmp.intersectsBox(eyePadBox)) {
        // Keep low hood/dashboard parts below eye line visible
        if (meshBoxTmp.max.y > eyeLocalY - 0.1) {
          dynamicCockpitHideMeshes.add(mesh);
        }
      }
    }

    if (prevCockpitMode) applyCockpitViewMode(true);

    shadowPlane.scale.set(w / baseChassisWidth, 1, l / baseChassisLength);
    const hlY = Math.max(0.35, 0.62 * scale + offsetY);
    headlightLeft.position.set(-w * 0.34, hlY, -l * 0.51);
    headlightRight.position.set(w * 0.34, hlY, -l * 0.51);
    headlightHighBeam.position.set(0, hlY + 0.05, -l * 0.51);
    headlightNearFill.position.set(0, hlY + 0.14, -l * 0.51 - 1.65);
    const beamChildren = headlightBeamGroup.children;
    if (beamChildren[0]) beamChildren[0].position.set(-w * 0.34, hlY - 0.02, -l * 0.51 - 0.06);
    if (beamChildren[1]) beamChildren[1].position.set(w * 0.34, hlY - 0.02, -l * 0.51 - 0.06);
  };

  rig.updateCustomTransform = applyCustomTransform;
  applyCustomTransform(custom);

  return rig;
}
