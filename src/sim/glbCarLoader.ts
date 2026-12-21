import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CarCustomization } from '../types/sim';
import { getSharedShadowTexture, type PlayerVehicleRig } from './vehicleModels';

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

  const modelHolder = new THREE.Group();
  modelHolder.name = 'Custom_GLB_Holder';
  const rawModel = gltf.scene;
  modelHolder.add(rawModel);

  // Inspect initial bounds & normalize orientation along -Z forward
  rawModel.updateMatrixWorld(true);
  const initialBox = new THREE.Box3().setFromObject(rawModel);
  const initialSize = new THREE.Vector3();
  initialBox.getSize(initialSize);

  // If the uploaded car lies along X instead of Z, rotate 90 deg so it faces Z
  if (initialSize.x > initialSize.z * 1.15) {
    rawModel.rotation.y += Math.PI / 2;
  }
  if (custom.customModelRotateY) {
    rawModel.rotation.y += custom.customModelRotateY;
  }

  rawModel.updateMatrixWorld(true);
  const orientedBox = new THREE.Box3().setFromObject(rawModel);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  orientedBox.getSize(size);
  orientedBox.getCenter(center);

  // Normalize length to ~4.52m standard sedan/coupe scale
  const targetLen = 4.52;
  const maxHoriz = Math.max(0.01, size.z, size.x);
  const scaleFactor = targetLen / maxHoriz;
  rawModel.scale.multiplyScalar(scaleFactor);

  rawModel.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(rawModel);
  const scaledCenter = new THREE.Vector3();
  const scaledSize = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  scaledBox.getSize(scaledSize);

  rawModel.position.x -= scaledCenter.x;
  rawModel.position.z -= scaledCenter.z;
  rawModel.position.y -= scaledBox.min.y;

  const chassisLength = Math.max(3.6, Math.min(8.5, scaledSize.z || 4.52));
  const chassisWidth = Math.max(1.5, Math.min(2.6, scaledSize.x || 1.98));
  const roofHeight = Math.max(1.05, Math.min(3.2, scaledSize.y || 1.32));

  // Enable shadows and rich automotive reflections on loaded materials
  const detectedWheels: THREE.Object3D[] = [];
  let detectedSteeringWheel: THREE.Object3D | null = null;
  const wheelBox = new THREE.Box3();
  const wheelCenter = new THREE.Vector3();
  const wheelWorldPos = new THREE.Vector3();

  rawModel.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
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

  bodyGroup.add(modelHolder);

  // Ground contact shadow
  const shadowGeo = new THREE.PlaneGeometry(chassisWidth + 0.6, chassisLength + 0.65);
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

  // Headlight spotlights + sockets
  const headlightLeft = new THREE.SpotLight(0xfff7ed, 0, 80, Math.PI / 4.6, 0.55, 1.35);
  headlightLeft.position.set(-chassisWidth * 0.34, 0.62, -chassisLength * 0.51);
  const headlightTargetLeft = new THREE.Object3D();
  headlightTargetLeft.position.set(-0.9, 0.0, -24);
  bodyGroup.add(headlightLeft, headlightTargetLeft);
  headlightLeft.target = headlightTargetLeft;

  const headlightRight = new THREE.SpotLight(0xfff7ed, 0, 80, Math.PI / 4.6, 0.55, 1.35);
  headlightRight.position.set(chassisWidth * 0.34, 0.62, -chassisLength * 0.51);
  const headlightTargetRight = new THREE.Object3D();
  headlightTargetRight.position.set(0.9, 0.0, -24);
  bodyGroup.add(headlightRight, headlightTargetRight);
  headlightRight.target = headlightTargetRight;

  const exhaustSocketL = new THREE.Object3D();
  exhaustSocketL.position.set(-0.38, 0.25, chassisLength * 0.5 + 0.08);
  const exhaustSocketR = new THREE.Object3D();
  exhaustSocketR.position.set(0.38, 0.25, chassisLength * 0.5 + 0.08);
  bodyGroup.add(exhaustSocketL, exhaustSocketR);

  const axleZ = chassisLength * 0.31;
  const axleX = chassisWidth * 0.43;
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

  // Fallback rig hooks so all physics, doors, blinkers, and cameras operate cleanly
  const steeringWheel = new THREE.Group();
  if (detectedSteeringWheel) {
    // Wrap or leave safe dummy if pivot offsets differ in arbitrary GLBs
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

  return {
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
    wheelRadius: 0.35,
    chassisLength,
    chassisWidth,
    cockpitEyeY: Math.max(0.98, roofHeight * 0.84),
    cockpitFwdZ: 0.05,
  };
}
