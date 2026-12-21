import * as THREE from 'three';
import type { CarCustomization, CarModelType, WheelStyleType } from '../types/sim';

export const CAR_MODEL_OPTIONS: { value: CarModelType; label: string; desc: string }[] = [
  { value: 'sedan', label: 'Седан', desc: 'Класичний комфортний автомобіль' },
  { value: 'sport', label: 'Спорткупе', desc: 'Низька посадка, спойлер, широка колія' },
  { value: 'suv', label: 'Кросовер SUV', desc: 'Високий кліренс, рейлінги, масивний кузов' },
  { value: 'hatchback', label: 'Хетчбек', desc: 'Компактний міський формат, зручний огляд' },
];

export const CAR_COLOR_PRESETS: { name: string; hex: string }[] = [
  { name: 'Синій металік', hex: '#254b7c' },
  { name: 'Червоний', hex: '#b91c1c' },
  { name: 'Перлинний білий', hex: '#e4e4e7' },
  { name: 'Графіт', hex: '#27272a' },
  { name: 'Смарагдовий', hex: '#15803d' },
  { name: 'Бурштиновий', hex: '#d97706' },
  { name: 'Сріблястий', hex: '#94a3b8' },
  { name: 'Фіолетовий', hex: '#6d28d9' },
];

export const WHEEL_STYLE_OPTIONS: { value: WheelStyleType; label: string }[] = [
  { value: 'classic', label: 'Класичні (срібло)' },
  { value: 'sport', label: 'Спорт (чорні спиці)' },
  { value: 'chrome', label: 'Хром (люкс)' },
  { value: 'offroad', label: 'Позашляхові (протектор)' },
];

export const DEFAULT_CAR_CUSTOMIZATION: CarCustomization = {
  model: 'sedan',
  color: '#254b7c',
  wheelStyle: 'classic',
};

export interface PlayerVehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  steeringWheel: THREE.Group;
  frontLeftPivot: THREE.Group;
  frontRightPivot: THREE.Group;
  wheels: THREE.Object3D[];
  brakeLights: THREE.MeshStandardMaterial;
  headlightLenses: THREE.MeshStandardMaterial;
  leftBlinkerMat: THREE.MeshStandardMaterial;
  rightBlinkerMat: THREE.MeshStandardMaterial;
  dashLeftArrow: THREE.MeshBasicMaterial;
  dashRightArrow: THREE.MeshBasicMaterial;
  headlightLeft: THREE.SpotLight;
  headlightRight: THREE.SpotLight;
  headlightTargetLeft: THREE.Object3D;
  headlightTargetRight: THREE.Object3D;
  wheelRadius: number;
}

export type TrafficVehicleKind =
  | 'sedan'
  | 'hatchback'
  | 'suv'
  | 'van'
  | 'pickup'
  | 'police'
  | 'taxi'
  | 'bus';

export interface TrafficVehicleRig {
  root: THREE.Group;
  wheels: THREE.Object3D[];
  brakeMat: THREE.MeshStandardMaterial;
  headlightMat: THREE.MeshStandardMaterial;
  length: number;
  width: number;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 128, 18, 64, 128, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.6, 'rgba(0,0,0,0.28)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let sharedShadowTex: THREE.CanvasTexture | null = null;
function getShadowTex(): THREE.CanvasTexture {
  if (!sharedShadowTex) sharedShadowTex = createContactShadowTexture();
  return sharedShadowTex;
}

function createStyledWheel(
  radius = 0.34,
  width = 0.23,
  style: WheelStyleType = 'classic',
): THREE.Group {
  const group = new THREE.Group();

  const isOffroad = style === 'offroad';
  const isSport = style === 'sport';
  const isChrome = style === 'chrome';

  const tireColor = isOffroad ? 0x141416 : 0x18181b;
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, isOffroad ? 16 : 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({
    color: tireColor,
    roughness: isOffroad ? 0.94 : 0.85,
    metalness: 0.05,
  });
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  group.add(tire);

  const rimRadiusRatio = isOffroad ? 0.52 : isSport ? 0.7 : isChrome ? 0.68 : 0.62;
  const rimColor = isSport ? 0x27272a : isChrome ? 0xf4f4f5 : isOffroad ? 0x3f3f46 : 0xd4d4d8;
  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    roughness: isChrome ? 0.08 : isSport ? 0.32 : 0.24,
    metalness: isChrome ? 0.98 : 0.84,
  });

  const rimGeo = new THREE.CylinderGeometry(
    radius * rimRadiusRatio,
    radius * rimRadiusRatio,
    width + 0.015,
    18,
  );
  rimGeo.rotateZ(Math.PI / 2);
  group.add(new THREE.Mesh(rimGeo, rimMat));

  const spokeCount = isSport ? 5 : isChrome ? 6 : isOffroad ? 4 : 5;
  const spokeColor = isSport ? 0xf59e0b : isChrome ? 0xffffff : isOffroad ? 0x71717a : 0x52525b;
  const spokeMat = new THREE.MeshStandardMaterial({
    color: spokeColor,
    roughness: 0.25,
    metalness: 0.85,
  });
  const spokeLen = radius * rimRadiusRatio * 1.78;
  const spokeGeo = new THREE.BoxGeometry(width + 0.024, spokeLen, isSport ? 0.026 : 0.038);
  for (let i = 0; i < spokeCount; i++) {
    const spoke = new THREE.Mesh(spokeGeo, spokeMat);
    spoke.rotation.x = (i * Math.PI) / spokeCount;
    group.add(spoke);
  }

  const hubGeo = new THREE.CylinderGeometry(radius * 0.2, radius * 0.2, width + 0.034, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const hubMat = new THREE.MeshStandardMaterial({
    color: isSport ? 0xdc2626 : 0x27272a,
    roughness: 0.35,
    metalness: 0.75,
  });
  group.add(new THREE.Mesh(hubGeo, hubMat));

  return group;
}

export function createPlayerVehicle(
  custom: CarCustomization = DEFAULT_CAR_CUSTOMIZATION,
): PlayerVehicleRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const model = custom.model;
  const wheelStyle = custom.wheelStyle;

  const isSuv = model === 'suv';
  const isSport = model === 'sport';
  const isHatch = model === 'hatchback';

  const bodyLift = isSuv ? 0.14 : isSport ? -0.04 : 0;
  const chassisWidth = isSport ? 1.94 : isSuv ? 1.94 : 1.86;
  const chassisLength = isHatch ? 3.92 : isSport ? 4.46 : isSuv ? 4.54 : 4.38;
  const chassisHeight = isSuv ? 0.56 : isSport ? 0.42 : 0.46;

  // Ground contact shadow
  const shadowGeo = new THREE.PlaneGeometry(chassisWidth + 0.5, chassisLength + 0.5);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getShadowTex(),
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.position.y = 0.02;
  root.add(shadowPlane);

  const paintColor = new THREE.Color(custom.color || DEFAULT_CAR_CUSTOMIZATION.color);
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintColor,
    metalness: 0.62,
    roughness: 0.25,
    clearcoat: 1.0,
    clearcoatRoughness: 0.12,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.75,
    metalness: 0.15,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe4e4e7,
    roughness: 0.18,
    metalness: 0.92,
  });

  const plateMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });

  // 1. Lower sculpted chassis & sills
  const chassis = new THREE.Mesh(
    new THREE.BoxGeometry(chassisWidth, chassisHeight, chassisLength),
    paintMat,
  );
  chassis.position.set(0, 0.5 + bodyLift, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  bodyGroup.add(chassis);

  // Wheel arch fender flares
  const flareGeo = new THREE.BoxGeometry(chassisWidth + 0.08, 0.2, 0.86);
  const frontFlare = new THREE.Mesh(flareGeo, isSuv ? darkTrimMat : paintMat);
  frontFlare.position.set(0, 0.46 + bodyLift, isHatch ? -1.24 : -1.38);
  const rearFlare = new THREE.Mesh(flareGeo, isSuv ? darkTrimMat : paintMat);
  rearFlare.position.set(0, 0.46 + bodyLift, isHatch ? 1.24 : 1.38);
  bodyGroup.add(frontFlare, rearFlare);

  // Front & rear bumpers + license plates
  const frontZ = -chassisLength * 0.475;
  const rearZ = chassisLength * 0.475;
  const frontBumper = new THREE.Mesh(
    new THREE.BoxGeometry(chassisWidth - 0.02, 0.26, 0.34),
    darkTrimMat,
  );
  frontBumper.position.set(0, 0.36 + bodyLift, frontZ);
  bodyGroup.add(frontBumper);

  const rearBumper = new THREE.Mesh(
    new THREE.BoxGeometry(chassisWidth - 0.02, 0.28, 0.32),
    darkTrimMat,
  );
  rearBumper.position.set(0, 0.37 + bodyLift, rearZ);
  bodyGroup.add(rearBumper);

  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.03), plateMat);
  frontPlate.position.set(0, 0.38 + bodyLift, -chassisLength * 0.5 - 0.02);
  const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.03), plateMat);
  rearPlate.position.set(0, 0.44 + bodyLift, chassisLength * 0.5 + 0.02);
  bodyGroup.add(frontPlate, rearPlate);

  // Front grille
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.22, 0.06), chromeMat);
  grille.position.set(0, 0.51 + bodyLift, -chassisLength * 0.5 - 0.01);
  bodyGroup.add(grille);

  // 2. Hood & Trunk/Rear Deck
  const hoodLen = isHatch ? 1.15 : isSport ? 1.48 : 1.38;
  const hoodZ = -chassisLength * 0.5 + hoodLen * 0.5 + 0.06;
  const hood = new THREE.Mesh(new THREE.BoxGeometry(chassisWidth - 0.12, 0.14, hoodLen), paintMat);
  hood.position.set(0, 0.74 + bodyLift, hoodZ);
  hood.rotation.x = isSport ? 0.08 : 0.055;
  hood.castShadow = true;
  bodyGroup.add(hood);

  if (!isHatch && !isSuv) {
    const trunk = new THREE.Mesh(new THREE.BoxGeometry(chassisWidth - 0.12, 0.16, 0.85), paintMat);
    trunk.position.set(0, 0.78 + bodyLift, chassisLength * 0.38);
    trunk.castShadow = true;
    bodyGroup.add(trunk);
  }

  // Sport rear wing spoiler
  if (isSport) {
    const wingBlade = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth - 0.14, 0.05, 0.26),
      darkTrimMat,
    );
    wingBlade.position.set(0, 1.02 + bodyLift, chassisLength * 0.44);
    wingBlade.rotation.x = -0.12;
    wingBlade.castShadow = true;
    bodyGroup.add(wingBlade);

    const strutGeo = new THREE.BoxGeometry(0.06, 0.18, 0.12);
    const strutL = new THREE.Mesh(strutGeo, darkTrimMat);
    strutL.position.set(-0.56, 0.91 + bodyLift, chassisLength * 0.44);
    const strutR = new THREE.Mesh(strutGeo, darkTrimMat);
    strutR.position.set(0.56, 0.91 + bodyLift, chassisLength * 0.44);
    bodyGroup.add(strutL, strutR);
  }

  // 3. Cabin Pillars & Roof
  const roofHeight = isSuv ? 1.54 + bodyLift : isSport ? 1.29 + bodyLift : 1.39 + bodyLift;
  const roofLen = isHatch || isSuv ? 2.15 : isSport ? 1.52 : 1.68;
  const roofZ = isHatch || isSuv ? 0.45 : 0.16;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(chassisWidth - 0.36, 0.09, roofLen), paintMat);
  roof.position.set(0, roofHeight, roofZ);
  roof.castShadow = true;
  bodyGroup.add(roof);

  if (isSuv) {
    const railGeo = new THREE.BoxGeometry(0.06, 0.06, roofLen - 0.25);
    const railL = new THREE.Mesh(railGeo, chromeMat);
    railL.position.set(-0.66, roofHeight + 0.07, roofZ);
    const railR = new THREE.Mesh(railGeo, chromeMat);
    railR.position.set(0.66, roofHeight + 0.07, roofZ);
    bodyGroup.add(railL, railR);
  }

  // A-Pillars
  const aPillarH = roofHeight - (0.76 + bodyLift) + 0.08;
  const aPillarGeo = new THREE.BoxGeometry(0.07, aPillarH, 0.08);
  const aPillarL = new THREE.Mesh(aPillarGeo, darkTrimMat);
  aPillarL.position.set(-(chassisWidth * 0.39), (roofHeight + 0.75 + bodyLift) * 0.5, -0.78);
  aPillarL.rotation.x = 0.56;
  aPillarL.rotation.z = -0.14;
  bodyGroup.add(aPillarL);

  const aPillarR = new THREE.Mesh(aPillarGeo, darkTrimMat);
  aPillarR.position.set(chassisWidth * 0.39, (roofHeight + 0.75 + bodyLift) * 0.5, -0.78);
  aPillarR.rotation.x = 0.56;
  aPillarR.rotation.z = 0.14;
  bodyGroup.add(aPillarR);

  // C-Pillars
  const cPillarZ = isHatch || isSuv ? chassisLength * 0.42 : 1.14;
  const cPillarGeo = new THREE.BoxGeometry(0.09, aPillarH * 0.92, 0.14);
  const cPillarL = new THREE.Mesh(cPillarGeo, paintMat);
  cPillarL.position.set(-(chassisWidth * 0.395), (roofHeight + 0.79 + bodyLift) * 0.5, cPillarZ);
  cPillarL.rotation.x = isHatch || isSuv ? -0.3 : -0.58;
  bodyGroup.add(cPillarL);

  const cPillarR = new THREE.Mesh(cPillarGeo, paintMat);
  cPillarR.position.set(chassisWidth * 0.395, (roofHeight + 0.79 + bodyLift) * 0.5, cPillarZ);
  cPillarR.rotation.x = isHatch || isSuv ? -0.3 : -0.58;
  bodyGroup.add(cPillarR);

  // Translucent windshield
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(chassisWidth - 0.42, 0.78), glassMat);
  windshield.position.set(0, 1.09 + bodyLift * 0.5, -0.78);
  windshield.rotation.x = -0.96;
  bodyGroup.add(windshield);

  // Interior rearview mirror + Side mirrors
  const interiorMirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.065, 0.045), darkTrimMat);
  interiorMirror.position.set(0, roofHeight - 0.11, -0.42);
  bodyGroup.add(interiorMirror);

  const mirrorHousingGeo = new THREE.BoxGeometry(0.22, 0.12, 0.14);
  const leftMirror = new THREE.Mesh(mirrorHousingGeo, paintMat);
  leftMirror.position.set(-(chassisWidth * 0.52), 0.89 + bodyLift, -0.62);
  bodyGroup.add(leftMirror);

  const rightMirror = new THREE.Mesh(mirrorHousingGeo, paintMat);
  rightMirror.position.set(chassisWidth * 0.52, 0.89 + bodyLift, -0.62);
  bodyGroup.add(rightMirror);

  // 4. Cockpit Dashboard & Animated 3D Steering Wheel
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0x1c1d22,
    roughness: 0.88,
    metalness: 0.05,
  });
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.24, 0.48), dashMat);
  dash.position.set(0, 0.77 + bodyLift * 0.4, -0.58);
  bodyGroup.add(dash);

  const binnacle = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.24), darkTrimMat);
  binnacle.position.set(-0.36, 0.9 + bodyLift * 0.4, -0.56);
  bodyGroup.add(binnacle);

  const clusterFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.38, 0.11),
    new THREE.MeshBasicMaterial({ color: 0x0b1220 }),
  );
  clusterFace.position.set(-0.36, 0.9 + bodyLift * 0.4, -0.435);
  bodyGroup.add(clusterFace);

  const dashLeftArrow = new THREE.MeshBasicMaterial({ color: 0x14532d });
  const dashRightArrow = new THREE.MeshBasicMaterial({ color: 0x14532d });
  const arrowGeo = new THREE.PlaneGeometry(0.032, 0.024);
  const leftArrowMesh = new THREE.Mesh(arrowGeo, dashLeftArrow);
  leftArrowMesh.position.set(-0.46, 0.93 + bodyLift * 0.4, -0.433);
  bodyGroup.add(leftArrowMesh);

  const rightArrowMesh = new THREE.Mesh(arrowGeo, dashRightArrow);
  rightArrowMesh.position.set(-0.26, 0.93 + bodyLift * 0.4, -0.433);
  bodyGroup.add(rightArrowMesh);

  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.28, 12), darkTrimMat);
  column.rotation.x = Math.PI / 2 - 0.35;
  column.position.set(-0.36, 0.84 + bodyLift * 0.4, -0.42);
  bodyGroup.add(column);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(-0.36, 0.89 + bodyLift * 0.4, -0.3);
  steeringWheel.rotation.x = -0.34;
  bodyGroup.add(steeringWheel);

  const wheelRimMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.62,
    metalness: 0.1,
  });
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.021, 14, 36), wheelRimMat);
  steeringWheel.add(wheelRim);

  const topStripe = new THREE.Mesh(
    new THREE.TorusGeometry(0.175, 0.0225, 10, 8, 0.22),
    new THREE.MeshStandardMaterial({ color: isSport ? 0xef4444 : 0xf59e0b, roughness: 0.45 }),
  );
  topStripe.rotation.z = Math.PI / 2 - 0.11;
  steeringWheel.add(topStripe);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.036, 20), darkTrimMat);
  hub.rotation.x = Math.PI / 2;
  steeringWheel.add(hub);

  const spokeMat = new THREE.MeshStandardMaterial({
    color: 0x71717a,
    roughness: 0.3,
    metalness: 0.8,
  });
  const spokeHoriz = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.032, 0.018), spokeMat);
  steeringWheel.add(spokeHoriz);
  const spokeVert = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.16, 0.018), spokeMat);
  spokeVert.position.y = -0.08;
  steeringWheel.add(spokeVert);

  // 5. Lights (Headlights, Brake lights, Turn signals)
  const headlightLenses = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xfffbeb,
    emissiveIntensity: 0.6,
    roughness: 0.1,
  });
  const hlGeo = new THREE.BoxGeometry(0.32, 0.12, 0.08);
  const hlL = new THREE.Mesh(hlGeo, headlightLenses);
  hlL.position.set(-0.65, 0.56 + bodyLift, -chassisLength * 0.495);
  bodyGroup.add(hlL);
  const hlR = new THREE.Mesh(hlGeo, headlightLenses);
  hlR.position.set(0.65, 0.56 + bodyLift, -chassisLength * 0.495);
  bodyGroup.add(hlR);

  const brakeLights = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.35,
    roughness: 0.2,
  });
  const tlGeo = new THREE.BoxGeometry(0.34, 0.12, 0.06);
  const tlL = new THREE.Mesh(tlGeo, brakeLights);
  tlL.position.set(-0.64, 0.6 + bodyLift, chassisLength * 0.495);
  bodyGroup.add(tlL);
  const tlR = new THREE.Mesh(tlGeo, brakeLights);
  tlR.position.set(0.64, 0.6 + bodyLift, chassisLength * 0.495);
  bodyGroup.add(tlR);

  const leftBlinkerMat = new THREE.MeshStandardMaterial({
    color: 0x92400e,
    emissive: 0xf59e0b,
    emissiveIntensity: 0,
  });
  const rightBlinkerMat = new THREE.MeshStandardMaterial({
    color: 0x92400e,
    emissive: 0xf59e0b,
    emissiveIntensity: 0,
  });
  const blGeo = new THREE.BoxGeometry(0.12, 0.09, 0.08);
  const blFL = new THREE.Mesh(blGeo, leftBlinkerMat);
  blFL.position.set(-(chassisWidth * 0.45), 0.56 + bodyLift, -chassisLength * 0.492);
  bodyGroup.add(blFL);
  const blRL = new THREE.Mesh(blGeo, leftBlinkerMat);
  blRL.position.set(-(chassisWidth * 0.45), 0.6 + bodyLift, chassisLength * 0.492);
  bodyGroup.add(blRL);

  const blFR = new THREE.Mesh(blGeo, rightBlinkerMat);
  blFR.position.set(chassisWidth * 0.45, 0.56 + bodyLift, -chassisLength * 0.492);
  bodyGroup.add(blFR);
  const blRR = new THREE.Mesh(blGeo, rightBlinkerMat);
  blRR.position.set(chassisWidth * 0.45, 0.6 + bodyLift, chassisLength * 0.492);
  bodyGroup.add(blRR);

  const headlightLeft = new THREE.SpotLight(0xfff7ed, 0, 75, Math.PI / 4.8, 0.55, 1.4);
  headlightLeft.position.set(-0.65, 0.62 + bodyLift, -chassisLength * 0.51);
  const headlightTargetLeft = new THREE.Object3D();
  headlightTargetLeft.position.set(-0.9, 0.0, -24);
  bodyGroup.add(headlightLeft, headlightTargetLeft);
  headlightLeft.target = headlightTargetLeft;

  const headlightRight = new THREE.SpotLight(0xfff7ed, 0, 75, Math.PI / 4.8, 0.55, 1.4);
  headlightRight.position.set(0.65, 0.62 + bodyLift, -chassisLength * 0.51);
  const headlightTargetRight = new THREE.Object3D();
  headlightTargetRight.position.set(0.9, 0.0, -24);
  bodyGroup.add(headlightRight, headlightTargetRight);
  headlightRight.target = headlightTargetRight;

  // 6. Four Wheels
  const wheelRadius =
    wheelStyle === 'offroad' ? 0.39 : isSuv ? 0.38 : isSport ? 0.34 : 0.34;
  const wheelWidth = isSport || wheelStyle === 'offroad' ? 0.27 : 0.23;
  const axleZ = isHatch ? 1.24 : 1.38;
  const axleX = chassisWidth * 0.47;

  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(-axleX, wheelRadius, -axleZ);
  const flWheel = createStyledWheel(wheelRadius, wheelWidth, wheelStyle);
  frontLeftPivot.add(flWheel);
  root.add(frontLeftPivot);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(axleX, wheelRadius, -axleZ);
  const frWheel = createStyledWheel(wheelRadius, wheelWidth, wheelStyle);
  frontRightPivot.add(frWheel);
  root.add(frontRightPivot);

  const rlWheel = createStyledWheel(wheelRadius, wheelWidth, wheelStyle);
  rlWheel.position.set(-axleX, wheelRadius, axleZ);
  root.add(rlWheel);

  const rrWheel = createStyledWheel(wheelRadius, wheelWidth, wheelStyle);
  rrWheel.position.set(axleX, wheelRadius, axleZ);
  root.add(rrWheel);

  return {
    root,
    bodyGroup,
    steeringWheel,
    frontLeftPivot,
    frontRightPivot,
    wheels: [flWheel, frWheel, rlWheel, rrWheel],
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
    wheelRadius,
  };
}

const TRAFFIC_COLORS = [
  0xd4d4d8, // Silver
  0xf4f4f5, // Pearl White
  0x27272a, // Graphite
  0x991b1b, // Crimson
  0x1e3a5f, // Navy
  0x2f5233, // Forest Green
  0xb45309, // Copper
  0x475569, // Slate
];

export function createTrafficVehicle(
  kind: TrafficVehicleKind,
  colorIndex: number,
): TrafficVehicleRig {
  const root = new THREE.Group();

  const bodyColor =
    kind === 'police'
      ? 0xf8fafc
      : kind === 'taxi'
        ? 0xfacc15
        : kind === 'bus'
          ? 0x1d4ed8
          : TRAFFIC_COLORS[colorIndex % TRAFFIC_COLORS.length];

  const isHeavy = kind === 'van' || kind === 'bus';
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: bodyColor,
    metalness: isHeavy ? 0.25 : 0.62,
    roughness: isHeavy ? 0.42 : 0.26,
    clearcoat: isHeavy ? 0.35 : 0.92,
    clearcoatRoughness: 0.14,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.78,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe4e4e7,
    roughness: 0.18,
    metalness: 0.9,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x111827,
    roughness: 0.08,
    metalness: 0.65,
    clearcoat: 1.0,
  });

  const plateMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });

  const length =
    kind === 'bus'
      ? 8.4
      : kind === 'pickup'
        ? 5.15
        : kind === 'van'
          ? 5.05
          : kind === 'suv'
            ? 4.65
            : kind === 'sedan' || kind === 'police' || kind === 'taxi'
              ? 4.45
              : 3.92;
  const width = kind === 'bus' ? 2.28 : kind === 'van' || kind === 'pickup' ? 1.98 : 1.86;

  // Ground shadow
  const shadowGeo = new THREE.PlaneGeometry(width + 0.5, length + 0.5);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowPlane = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: getShadowTex(),
      transparent: true,
      depthWrite: false,
      opacity: 0.64,
    }),
  );
  shadowPlane.position.y = 0.02;
  root.add(shadowPlane);

  if (kind === 'bus') {
    // Realistic city/intercity passenger bus
    const lowerBus = new THREE.Mesh(new THREE.BoxGeometry(width, 1.08, length), paintMat);
    lowerBus.position.y = 0.94;
    lowerBus.castShadow = true;
    lowerBus.receiveShadow = true;
    root.add(lowerBus);

    // White accent stripe
    const busStripe = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.02, 0.22, length - 0.1),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }),
    );
    busStripe.position.y = 1.32;
    root.add(busStripe);

    // Panoramic window band
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(width - 0.02, 0.92, length - 0.22), glassMat);
    winBand.position.y = 1.92;
    root.add(winBand);

    // Roof + AC pods
    const busRoof = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.08, 0.22, length - 0.12),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 }),
    );
    busRoof.position.y = 2.48;
    busRoof.castShadow = true;
    root.add(busRoof);

    const acPod = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.18, 2.1), chromeMat);
    acPod.position.set(0, 2.66, 0.4);
    root.add(acPod);

    // Destination LED board
    const destBoard = new THREE.Mesh(
      new THREE.BoxGeometry(1.25, 0.2, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x09090b, emissive: 0xf59e0b, emissiveIntensity: 0.85 }),
    );
    destBoard.position.set(0, 2.26, -length * 0.5 + 0.04);
    root.add(destBoard);
  } else if (kind === 'pickup') {
    // Realistic crew-cab pickup truck
    const frameH = 0.58;
    const lower = new THREE.Mesh(new THREE.BoxGeometry(width, frameH, length), paintMat);
    lower.position.y = 0.36 + frameH * 0.5;
    lower.castShadow = true;
    lower.receiveShadow = true;
    root.add(lower);

    // Crew cab forward
    const cab = new THREE.Mesh(new THREE.BoxGeometry(width - 0.22, 0.58, 1.85), glassMat);
    cab.position.set(0, 1.2, -0.45);
    cab.castShadow = true;
    root.add(cab);

    const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(width - 0.24, 0.09, 1.68), paintMat);
    cabRoof.position.set(0, 1.52, -0.42);
    root.add(cabRoof);

    // Open rear cargo bed walls + rollbar
    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(width - 0.26, 0.06, 1.65), trimMat);
    bedFloor.position.set(0, 0.94, 1.48);
    root.add(bedFloor);

    const sideWallGeo = new THREE.BoxGeometry(0.12, 0.22, 1.72);
    const bedL = new THREE.Mesh(sideWallGeo, paintMat);
    bedL.position.set(-(width * 0.5 - 0.07), 1.03, 1.5);
    const bedR = new THREE.Mesh(sideWallGeo, paintMat);
    bedR.position.set(width * 0.5 - 0.07, 1.03, 1.5);
    root.add(bedL, bedR);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.32, 0.08), chromeMat);
    grille.position.set(0, 0.66, -length * 0.5 - 0.01);
    root.add(grille);
  } else {
    // Detailed Sedan / Police / Taxi / SUV / Hatchback / Van
    const bodyH = kind === 'van' ? 0.65 : kind === 'suv' ? 0.55 : 0.46;
    const lower = new THREE.Mesh(new THREE.BoxGeometry(width, bodyH, length), paintMat);
    lower.position.y = 0.32 + bodyH * 0.5;
    lower.castShadow = true;
    lower.receiveShadow = true;
    root.add(lower);

    // Sculpted hood & grille
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.18, 0.06), chromeMat);
    grille.position.set(0, 0.52, -length * 0.5 - 0.01);
    root.add(grille);

    const cabinLen =
      kind === 'van'
        ? length * 0.78
        : kind === 'suv'
          ? length * 0.62
          : kind === 'hatchback'
            ? length * 0.64
            : length * 0.52;
    const cabinH = kind === 'van' ? 1.02 : kind === 'suv' ? 0.6 : 0.49;
    const cabinZ =
      kind === 'van'
        ? 0.42
        : kind === 'sedan' || kind === 'police' || kind === 'taxi'
          ? 0.16
          : 0.3;

    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.24, cabinH, cabinLen),
      kind === 'van' ? paintMat : glassMat,
    );
    cabin.position.set(0, 0.32 + bodyH + cabinH * 0.5 - 0.04, cabinZ);
    cabin.castShadow = true;
    root.add(cabin);

    // Body-colored B/C pillars & roof cap for realistic window framing
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(width - 0.28, 0.09, cabinLen - 0.08), paintMat);
    roofCap.position.set(0, 0.32 + bodyH + cabinH - 0.02, cabinZ);
    root.add(roofCap);

    // Side mirrors
    const mirrorGeo = new THREE.BoxGeometry(0.18, 0.1, 0.12);
    const mL = new THREE.Mesh(mirrorGeo, paintMat);
    mL.position.set(-(width * 0.53), 0.32 + bodyH + 0.06, -0.55);
    const mR = new THREE.Mesh(mirrorGeo, paintMat);
    mR.position.set(width * 0.53, 0.32 + bodyH + 0.06, -0.55);
    root.add(mL, mR);

    if (kind === 'van') {
      const vanWindshield = new THREE.Mesh(new THREE.BoxGeometry(width - 0.22, 0.52, 0.08), glassMat);
      vanWindshield.position.set(0, 1.32, -length * 0.31);
      vanWindshield.rotation.x = 0.25;
      root.add(vanWindshield);
    }

    // Ukrainian Police Car Patrol Livery + Blue/Red Lightbar
    if (kind === 'police') {
      const blueStripe = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.02, 0.16, length * 0.68),
        new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35 }),
      );
      blueStripe.position.set(0, 0.56, 0.1);
      root.add(blueStripe);

      const yellowStripe = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.025, 0.07, length * 0.62),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 }),
      );
      yellowStripe.position.set(0, 0.68, 0.1);
      root.add(yellowStripe);

      const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.07, 0.24), trimMat);
      barBase.position.set(0, 1.32, 0.15);
      const blueBeacon = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.1, 0.2),
        new THREE.MeshStandardMaterial({
          color: 0x2563eb,
          emissive: 0x3b82f6,
          emissiveIntensity: 1.6,
        }),
      );
      blueBeacon.position.set(-0.32, 1.39, 0.15);
      const redBeacon = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.1, 0.2),
        new THREE.MeshStandardMaterial({
          color: 0xdc2626,
          emissive: 0xef4444,
          emissiveIntensity: 1.4,
        }),
      );
      redBeacon.position.set(0.32, 1.39, 0.15);
      root.add(barBase, blueBeacon, redBeacon);
    }

    // Taxi Checker Stripe & Illuminated Roof Sign
    if (kind === 'taxi') {
      const sideStripe = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.02, 0.12, length * 0.56),
        trimMat,
      );
      sideStripe.position.set(0, 0.58, 0.12);
      root.add(sideStripe);

      const taxiTopper = new THREE.Mesh(
        new THREE.BoxGeometry(0.56, 0.16, 0.24),
        new THREE.MeshStandardMaterial({
          color: 0xfef08a,
          emissive: 0xfacc15,
          emissiveIntensity: 1.1,
        }),
      );
      taxiTopper.position.set(0, 1.38, 0.05);
      root.add(taxiTopper);
    }
  }

  // Front & rear bumpers + license plates
  const fBump = new THREE.Mesh(new THREE.BoxGeometry(width + 0.02, 0.22, 0.22), trimMat);
  fBump.position.set(0, 0.34, -length * 0.5 + 0.06);
  const rBump = new THREE.Mesh(new THREE.BoxGeometry(width + 0.02, 0.22, 0.22), trimMat);
  rBump.position.set(0, 0.34, length * 0.5 - 0.06);
  const fPlate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.03), plateMat);
  fPlate.position.set(0, 0.36, -length * 0.5 - 0.02);
  const rPlate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.03), plateMat);
  rPlate.position.set(0, 0.4, length * 0.5 + 0.02);
  root.add(fBump, rBump, fPlate, rPlate);

  // Headlights & Brake lights
  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 0.7,
  });
  const hlGeo = new THREE.BoxGeometry(0.3, 0.12, 0.06);
  const hlL = new THREE.Mesh(hlGeo, headlightMat);
  hlL.position.set(-width * 0.34, 0.56, -length * 0.5 - 0.01);
  const hlR = new THREE.Mesh(hlGeo, headlightMat);
  hlR.position.set(width * 0.34, 0.56, -length * 0.5 - 0.01);
  root.add(hlL, hlR);

  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.3,
  });
  const blGeo = new THREE.BoxGeometry(0.34, 0.13, 0.06);
  const blL = new THREE.Mesh(blGeo, brakeMat);
  blL.position.set(-width * 0.33, 0.58, length * 0.5 + 0.01);
  const blR = new THREE.Mesh(blGeo, brakeMat);
  blR.position.set(width * 0.33, 0.58, length * 0.5 + 0.01);
  root.add(blL, blR);

  // 4 Wheels
  const wheelR = kind === 'bus' ? 0.45 : kind === 'suv' || kind === 'van' || kind === 'pickup' ? 0.37 : 0.33;
  const axleZ = length * 0.32;
  const axleX = width * 0.47;

  const wFL = createStyledWheel(wheelR, 0.23, kind === 'pickup' ? 'offroad' : 'classic');
  wFL.position.set(-axleX, wheelR, -axleZ);
  const wFR = createStyledWheel(wheelR, 0.23, kind === 'pickup' ? 'offroad' : 'classic');
  wFR.position.set(axleX, wheelR, -axleZ);
  const wRL = createStyledWheel(wheelR, 0.23, kind === 'pickup' ? 'offroad' : 'classic');
  wRL.position.set(-axleX, wheelR, axleZ);
  const wRR = createStyledWheel(wheelR, 0.23, kind === 'pickup' ? 'offroad' : 'classic');
  wRR.position.set(axleX, wheelR, axleZ);
  root.add(wFL, wFR, wRL, wRR);

  return {
    root,
    wheels: [wFL, wFR, wRL, wRR],
    brakeMat,
    headlightMat,
    length,
    width,
  };
}
