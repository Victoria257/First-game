import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CarCustomization } from '../types/sim';
import {
  createCarHeadlightRig,
  getSharedShadowTexture,
  type PlayerVehicleRig,
} from './vehicleModels';

let sharedGltfLoader: GLTFLoader | null = null;

function getGltfLoader(): GLTFLoader {
  if (!sharedGltfLoader) {
    const loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');
    loader.setDRACOLoader(draco);
    sharedGltfLoader = loader;
  }
  return sharedGltfLoader;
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

export async function loadCustomGlbVehicle(
  url: string,
  custom: CarCustomization,
): Promise<PlayerVehicleRig> {
  const loader = getGltfLoader();
  const gltf = await loader.loadAsync(url);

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

  // Enable shadows, automotive environment reflections, and collect wheel nodes
  const detectedWheels: THREE.Object3D[] = [];
  let detectedSteeringWheel: THREE.Object3D | null = null;
  const wheelBox = new THREE.Box3();
  const wheelCenter = new THREE.Vector3();
  const wheelWorldPos = new THREE.Vector3();

  rawModel.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.visible) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && 'envMapIntensity' in m && typeof m.envMapIntensity === 'number') {
          m.envMapIntensity = Math.max(1.2, m.envMapIntensity);
        }
      }
    }

    const nameLower = obj.name.toLowerCase();
    if (!detectedSteeringWheel && /steer|керм/.test(nameLower)) {
      detectedSteeringWheel = obj;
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
  });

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
  };

  const applyCustomTransform = (c: CarCustomization) => {
    const rotY = c.customModelRotateY ?? 0;
    const scale = THREE.MathUtils.clamp(c.customModelScale ?? 1, 0.45, 2.2);
    const offsetY = THREE.MathUtils.clamp(c.customModelOffsetY ?? 0, -1.0, 1.5);

    transformPivot.rotation.y = rotY;
    transformPivot.scale.setScalar(scale);
    transformPivot.position.y = offsetY;

    const rot90 = Math.abs(Math.sin(rotY)) > 0.7;
    const l = (rot90 ? baseChassisWidth : baseChassisLength) * scale;
    const w = (rot90 ? baseChassisLength : baseChassisWidth) * scale;

    rig.chassisLength = l;
    rig.chassisWidth = w;
    rig.cockpitEyeY = Math.max(0.98, baseRoofHeight * scale * 0.84 + offsetY);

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
