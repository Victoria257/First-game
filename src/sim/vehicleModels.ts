import * as THREE from 'three';
import type { CarCustomization, CarModelType, WheelStyleType } from '../types/sim';

export const CAR_MODEL_OPTIONS: { value: CarModelType; label: string; desc: string }[] = [
  {
    value: 'supercar',
    label: 'Porsche 911 Turbo S',
    desc: 'Спорткар купе 911, LED-оптика, 4 вихлопи, керамічні гальма',
  },
  { value: 'sedan', label: 'Седан (Бізнес)', desc: 'Класичний обтічний седан із м’якою підвіскою' },
  { value: 'sport', label: 'Спорткупе GT', desc: 'Низька посадка, антикрило, широка колія' },
  { value: 'suv', label: 'Кросовер SUV', desc: 'Високий кліренс, рейлінги, масивний кузов' },
  { value: 'hatchback', label: 'Хетчбек', desc: 'Компактний міський формат, зручний огляд' },
  { value: 'pickup', label: 'Пікап 4x4', desc: 'Висока рама, кабіна та відкритий кузов' },
  { value: 'police', label: 'Поліція (Патруль)', desc: 'Патрульна ліврея та проблискові маячки' },
  { value: 'taxi', label: 'Таксі', desc: 'Шашечки та плафон TAXI на даху' },
  { value: 'bus', label: 'Автобус', desc: 'Панорамний салон, висока посадка водія' },
];

export const CAR_COLOR_PRESETS: { name: string; hex: string }[] = [
  { name: 'Титановий GT', hex: '#7b828c' },
  { name: 'Синій металік', hex: '#254b7c' },
  { name: 'Червоний', hex: '#b91c1c' },
  { name: 'Перлинний білий', hex: '#e4e4e7' },
  { name: 'Графіт', hex: '#27272a' },
  { name: 'Смарагдовий', hex: '#15803d' },
  { name: 'Бурштиновий', hex: '#d97706' },
  { name: 'Сріблястий', hex: '#94a3b8' },
];

export const WHEEL_STYLE_OPTIONS: { value: WheelStyleType; label: string }[] = [
  { value: 'classic', label: 'Класичні (срібло)' },
  { value: 'sport', label: 'Спорт (багатоспицеві)' },
  { value: 'chrome', label: 'Хром (люкс)' },
  { value: 'offroad', label: 'Позашляхові (протектор)' },
];

export const DEFAULT_CAR_CUSTOMIZATION: CarCustomization = {
  model: 'sedan',
  color: '#7b828c',
  wheelStyle: 'sport',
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
  chassisLength: number;
  chassisWidth: number;
  cockpitEyeY: number;
  cockpitFwdZ: number;
}

export type TrafficVehicleKind =
  | 'supercar'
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
  grad.addColorStop(0, 'rgba(0,0,0,0.68)');
  grad.addColorStop(0.62, 'rgba(0,0,0,0.32)');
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

const plateTextureCache = new Map<string, THREE.CanvasTexture>();
function getPlateTexture(text: string): THREE.CanvasTexture {
  const cached = plateTextureCache.get(text);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(0, 0, 30, 64);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(6, 12, 18, 12);
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);
  ctx.fillStyle = '#09090b';
  ctx.font = 'bold 34px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 144, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  plateTextureCache.set(text, tex);
  return tex;
}

function createExtrudedProfile(
  points: [number, number][],
  depth: number,
  bevelThickness = 0.08,
  bevelSize = 0.06,
  bevelSegments = 3,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const innerDepth = Math.max(0.05, depth - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    steps: 1,
    depth: innerDepth,
    bevelEnabled: bevelThickness > 0,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments: 8,
  });
  geo.translate(0, 0, -innerDepth * 0.5);
  // Maps shape X -> +Z (car length: -front to +rear), shape Y -> +Y (up), extrude Z -> -X (car width)
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createStyledWheel(
  radius = 0.34,
  width = 0.23,
  style: WheelStyleType = 'classic',
  caliperColor = 0xeab308,
): THREE.Group {
  const group = new THREE.Group();

  const isOffroad = style === 'offroad';
  const isSport = style === 'sport';
  const isChrome = style === 'chrome';

  // Tire carcass + chamfered shoulder ring
  const tireColor = isOffroad ? 0x141416 : 0x18181b;
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, isOffroad ? 18 : 28);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({
    color: tireColor,
    roughness: isOffroad ? 0.94 : 0.82,
    metalness: 0.05,
  });
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  group.add(tire);

  const rimRadiusRatio = isOffroad ? 0.54 : isSport ? 0.74 : isChrome ? 0.7 : 0.65;
  const rimR = radius * rimRadiusRatio;

  // Inner dark barrel + ventilated brake rotor behind spokes
  const barrelGeo = new THREE.CylinderGeometry(rimR * 0.97, rimR * 0.97, width * 0.9, 24);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrelMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.55,
    metalness: 0.6,
  });
  group.add(new THREE.Mesh(barrelGeo, barrelMat));

  const rotorGeo = new THREE.CylinderGeometry(rimR * 0.78, rimR * 0.78, width * 0.42, 22);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.34,
    metalness: 0.88,
  });
  group.add(new THREE.Mesh(rotorGeo, rotorMat));

  // Painted brake caliper (yellow PCCB / red sport style)
  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.52, rimR * 0.46, rimR * 0.28),
    new THREE.MeshStandardMaterial({ color: caliperColor, roughness: 0.28, metalness: 0.45 }),
  );
  caliper.position.set(0, rimR * 0.25, -rimR * 0.46);
  group.add(caliper);

  // Outer alloy lip ring
  const lipGeo = new THREE.TorusGeometry(rimR, width * 0.08, 10, 28);
  lipGeo.rotateY(Math.PI / 2);
  const lipColor = isSport ? 0x52525b : isChrome ? 0xf8fafc : isOffroad ? 0x52525b : 0xd4d4d8;
  const rimMat = new THREE.MeshStandardMaterial({
    color: lipColor,
    roughness: isChrome ? 0.08 : 0.2,
    metalness: isChrome ? 0.98 : 0.88,
  });
  const lipL = new THREE.Mesh(lipGeo, rimMat);
  lipL.position.x = -width * 0.44;
  const lipR = new THREE.Mesh(lipGeo, rimMat);
  lipR.position.x = width * 0.44;
  group.add(lipL, lipR);

  // Multi-spoke forged pattern (Y-spokes for sport, classic spokes otherwise)
  const spokeCount = isSport ? 10 : isChrome ? 7 : isOffroad ? 5 : 6;
  const spokeColor = isSport ? 0xa1a1aa : isChrome ? 0xffffff : isOffroad ? 0x71717a : 0xd4d4d8;
  const spokeMat = new THREE.MeshStandardMaterial({
    color: spokeColor,
    roughness: 0.2,
    metalness: 0.9,
  });
  const spokeLen = rimR * 1.9;
  const spokeGeo = new THREE.BoxGeometry(width * 0.96, spokeLen, isSport ? 0.019 : 0.032);
  for (let i = 0; i < spokeCount; i++) {
    const spoke = new THREE.Mesh(spokeGeo, spokeMat);
    spoke.rotation.x = (i * Math.PI) / spokeCount;
    group.add(spoke);
  }

  // Center-lock or alloy hub cap
  const hubGeo = new THREE.CylinderGeometry(radius * 0.19, radius * 0.19, width + 0.02, 16);
  hubGeo.rotateZ(Math.PI / 2);
  const hubMat = new THREE.MeshStandardMaterial({
    color: isSport ? 0x18181b : 0x3f3f46,
    roughness: 0.28,
    metalness: 0.82,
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

  const isSupercar = model === 'supercar';
  const isSuv = model === 'suv';
  const isSport = model === 'sport';
  const isHatch = model === 'hatchback';
  const isPickup = model === 'pickup';
  const isPolice = model === 'police';
  const isTaxi = model === 'taxi';
  const isBus = model === 'bus';

  const bodyLift = isBus
    ? 0.28
    : isPickup
      ? 0.18
      : isSuv
        ? 0.14
        : isSupercar
          ? -0.06
          : isSport
            ? -0.04
            : 0;
  const chassisWidth = isBus
    ? 2.26
    : isSupercar
      ? 1.98
      : isPickup
        ? 1.98
        : isSport || isSuv
          ? 1.94
          : 1.88;
  const chassisLength = isBus
    ? 8.2
    : isPickup
      ? 5.15
      : isHatch
        ? 3.96
        : isSuv
          ? 4.58
          : isSupercar || isSport
            ? 4.52
            : 4.5;

  // Ground contact shadow
  const shadowGeo = new THREE.PlaneGeometry(chassisWidth + 0.6, chassisLength + 0.6);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getShadowTex(),
    transparent: true,
    depthWrite: false,
    opacity: 0.75,
  });
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.position.y = 0.02;
  root.add(shadowPlane);

  const basePaintHex = isPolice
    ? '#f8fafc'
    : isTaxi
      ? '#facc15'
      : custom.color || DEFAULT_CAR_CUSTOMIZATION.color;
  const paintColor = new THREE.Color(basePaintHex);
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintColor,
    metalness: isBus ? 0.28 : isSupercar ? 0.76 : 0.65,
    roughness: isBus ? 0.38 : isSupercar ? 0.18 : 0.24,
    clearcoat: isBus ? 0.45 : 1.0,
    clearcoatRoughness: isSupercar ? 0.07 : 0.11,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x16171a,
    roughness: 0.7,
    metalness: 0.2,
  });

  const glossBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x09090b,
    roughness: 0.14,
    metalness: 0.4,
    clearcoat: 1.0,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe4e4e7,
    roughness: 0.16,
    metalness: 0.94,
  });

  const plateMat = new THREE.MeshStandardMaterial({
    map: getPlateTexture(isSupercar ? 'S GO 4313' : 'AA 2570 KA'),
    roughness: 0.35,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    roughness: 0.06,
    metalness: 0.12,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });

  const axleZ = isBus ? 2.45 : isPickup ? 1.58 : isHatch ? 1.24 : 1.42;

  const headlightLenses = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xfffbeb,
    emissiveIntensity: 0.7,
    roughness: 0.08,
  });

  const brakeLights = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.42,
    roughness: 0.16,
  });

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

  const roofHeight = isBus
    ? 2.52
    : isSupercar
      ? 1.24
      : isPickup
        ? 1.56 + bodyLift
        : isSuv
          ? 1.54 + bodyLift
          : isSport
            ? 1.28 + bodyLift
            : 1.41 + bodyLift;

  const dashZ = isBus ? -3.35 : -0.58;
  const wheelZ = isBus ? -3.05 : -0.3;
  const dashY = isBus ? 1.48 : isSupercar ? 0.71 : 0.77 + bodyLift * 0.4;

  if (isBus) {
    // Detailed passenger bus body
    const chassis = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth, 0.96, chassisLength),
      paintMat,
    );
    chassis.position.set(0, 0.5 + bodyLift, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    bodyGroup.add(chassis);

    const busStripe = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth + 0.02, 0.18, chassisLength - 0.12),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }),
    );
    busStripe.position.set(0, 1.15, 0);
    bodyGroup.add(busStripe);

    const busRoof = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth - 0.08, 0.18, chassisLength - 0.1),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 }),
    );
    busRoof.position.set(0, roofHeight, 0);
    busRoof.castShadow = true;
    bodyGroup.add(busRoof);

    const acPod = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.18, 2.2), chromeMat);
    acPod.position.set(0, roofHeight + 0.17, 0.5);
    bodyGroup.add(acPod);

    const destBoard = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.2, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x09090b, emissive: 0xf59e0b, emissiveIntensity: 0.9 }),
    );
    destBoard.position.set(0, roofHeight - 0.18, -chassisLength * 0.5 + 0.03);
    bodyGroup.add(destBoard);

    const pillarGeo = new THREE.BoxGeometry(0.1, 1.25, 0.12);
    for (const pz of [-chassisLength * 0.48, -1.6, 0.8, chassisLength * 0.48]) {
      const pL = new THREE.Mesh(pillarGeo, darkTrimMat);
      pL.position.set(-(chassisWidth * 0.47), 1.88, pz);
      const pR = new THREE.Mesh(pillarGeo, darkTrimMat);
      pR.position.set(chassisWidth * 0.47, 1.88, pz);
      bodyGroup.add(pL, pR);
    }

    const busWindshield = new THREE.Mesh(new THREE.PlaneGeometry(chassisWidth - 0.24, 1.1), glassMat);
    busWindshield.position.set(0, 1.86, -chassisLength * 0.49);
    bodyGroup.add(busWindshield);
  } else if (isPickup) {
    // 4x4 Pickup truck with open bed
    const lowerGeo = createExtrudedProfile(
      [
        [-2.52, 0.36],
        [-2.48, 0.78],
        [-2.05, 0.94],
        [-1.08, 0.98],
        [2.5, 0.98],
        [2.54, 0.4],
      ],
      chassisWidth - 0.14,
      0.08,
      0.06,
      3,
    );
    const lower = new THREE.Mesh(lowerGeo, paintMat);
    lower.castShadow = true;
    lower.receiveShadow = true;
    bodyGroup.add(lower);

    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(chassisWidth - 0.28, 0.06, 1.72), darkTrimMat);
    bedFloor.position.set(0, 0.99, 1.56);
    const sideWallGeo = new THREE.BoxGeometry(0.12, 0.22, 1.74);
    const bedL = new THREE.Mesh(sideWallGeo, paintMat);
    bedL.position.set(-(chassisWidth * 0.5 - 0.08), 1.1, 1.56);
    const bedR = new THREE.Mesh(sideWallGeo, paintMat);
    bedR.position.set(chassisWidth * 0.5 - 0.08, 1.1, 1.56);
    bodyGroup.add(bedFloor, bedL, bedR);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(chassisWidth - 0.36, 0.09, 1.54), paintMat);
    roof.position.set(0, roofHeight, -0.18);
    roof.castShadow = true;
    bodyGroup.add(roof);
  } else if (isSupercar) {
    // === PORSCHE 911 TURBO S (992) SCULPTED BODY ===
    // 1. Sculpted beveled main fuselage (low nose, pronounced fender arch, wide tail)
    const hullGeo = createExtrudedProfile(
      [
        [-2.22, 0.19],
        [-2.25, 0.38],
        [-2.1, 0.56],
        [-1.62, 0.72],
        [-0.96, 0.78],
        [1.15, 0.85],
        [1.92, 0.88],
        [2.24, 0.82],
        [2.26, 0.34],
        [2.1, 0.22],
      ],
      chassisWidth - 0.16,
      0.11,
      0.08,
      4,
    );
    const hull = new THREE.Mesh(hullGeo, paintMat);
    hull.castShadow = true;
    hull.receiveShadow = true;
    bodyGroup.add(hull);

    // 2. Signature muscular rear Turbo haunches + side air intakes
    const haunchGeo = createExtrudedProfile(
      [
        [0.45, 0.26],
        [0.65, 0.76],
        [1.45, 0.88],
        [2.05, 0.83],
        [2.15, 0.32],
      ],
      chassisWidth + 0.04,
      0.09,
      0.07,
      3,
    );
    const haunch = new THREE.Mesh(haunchGeo, paintMat);
    haunch.castShadow = true;
    bodyGroup.add(haunch);

    const intakeGeo = new THREE.BoxGeometry(0.14, 0.28, 0.38);
    const intakeL = new THREE.Mesh(intakeGeo, glossBlackMat);
    intakeL.position.set(-(chassisWidth * 0.51), 0.58, 0.85);
    const intakeR = new THREE.Mesh(intakeGeo, glossBlackMat);
    intakeR.position.set(chassisWidth * 0.51, 0.58, 0.85);
    bodyGroup.add(intakeL, intakeR);

    // 3. Sculpted front fender pods housing iconic Porsche oval PDLS headlights
    const podGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.65, 18);
    podGeo.rotateX(Math.PI / 2);
    const podL = new THREE.Mesh(podGeo, paintMat);
    podL.scale.set(1.0, 0.62, 1.0);
    podL.position.set(-0.74, 0.58, -1.72);
    podL.rotation.x = 0.14;
    const podR = new THREE.Mesh(podGeo, paintMat);
    podR.scale.set(1.0, 0.62, 1.0);
    podR.position.set(0.74, 0.58, -1.72);
    podR.rotation.x = 0.14;
    bodyGroup.add(podL, podR);

    // Oval PDLS Matrix Headlights (bright LED ring + inner bezel)
    const ringGeo = new THREE.TorusGeometry(0.115, 0.018, 10, 22);
    const coreGeo = new THREE.CircleGeometry(0.105, 18);
    for (const sx of [-0.74, 0.74]) {
      const bezel = new THREE.Mesh(coreGeo, glossBlackMat);
      bezel.position.set(sx, 0.58, -2.06);
      bezel.rotation.y = Math.PI;
      bezel.rotation.x = -0.35;
      const ring = new THREE.Mesh(ringGeo, headlightLenses);
      ring.position.set(sx, 0.585, -2.065);
      ring.rotation.x = -0.35;
      bodyGroup.add(bezel, ring);
    }

    // 4. Aggressive 911 Turbo S front bumper air intakes & splitter
    const splitter = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth - 0.04, 0.06, 0.44),
      glossBlackMat,
    );
    splitter.position.set(0, 0.18, -2.12);
    const frontIntakeMesh = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth - 0.28, 0.22, 0.16),
      glossBlackMat,
    );
    frontIntakeMesh.position.set(0, 0.31, -2.2);
    const slatGeo = new THREE.BoxGeometry(chassisWidth - 0.34, 0.02, 0.18);
    const slatTop = new THREE.Mesh(slatGeo, darkTrimMat);
    slatTop.position.set(0, 0.34, -2.21);
    const slatBot = new THREE.Mesh(slatGeo, darkTrimMat);
    slatBot.position.set(0, 0.27, -2.21);
    bodyGroup.add(splitter, frontIntakeMesh, slatTop, slatBot);

    // 5. Sweeping 911 Fastback roof & C-pillar canopy shell (hollow inside so cockpit stays clear!)
    const roofCap = new THREE.Mesh(
      createExtrudedProfile(
        [
          [-0.36, 1.21],
          [0.2, 1.25],
          [0.75, 1.15],
          [1.22, 0.98],
          [1.75, 0.85],
          [1.6, 0.8],
          [0.7, 1.07],
          [-0.34, 1.14],
        ],
        chassisWidth - 0.46,
        0.06,
        0.04,
        3,
      ),
      paintMat,
    );
    roofCap.castShadow = true;
    bodyGroup.add(roofCap);

    // Fastback side C-pillars + side quarter glass strips
    const sidePillarGeo = createExtrudedProfile(
      [
        [0.45, 1.18],
        [1.15, 0.99],
        [1.78, 0.85],
        [1.45, 0.8],
        [0.42, 1.1],
      ],
      0.08,
      0.02,
      0.02,
      2,
    );
    const cpL = new THREE.Mesh(sidePillarGeo, paintMat);
    cpL.position.x = -(chassisWidth * 0.38);
    const cpR = new THREE.Mesh(sidePillarGeo, paintMat);
    cpR.position.x = chassisWidth * 0.38;
    bodyGroup.add(cpL, cpR);

    // Active Bi-Plane Turbo S Rear Wing
    const wingBlade = new THREE.Mesh(
      createExtrudedProfile(
        [
          [-0.14, 0.0],
          [0.16, 0.02],
          [0.14, 0.055],
          [-0.12, 0.035],
        ],
        chassisWidth - 0.24,
        0.025,
        0.02,
        2,
      ),
      paintMat,
    );
    wingBlade.position.set(0, 0.99, 2.04);
    wingBlade.rotation.x = -0.14;
    wingBlade.castShadow = true;
    const wingLip = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth - 0.22, 0.025, 0.09),
      glossBlackMat,
    );
    wingLip.position.set(0, 1.03, 2.18);
    const strutGeo = new THREE.BoxGeometry(0.055, 0.17, 0.14);
    const strutL = new THREE.Mesh(strutGeo, glossBlackMat);
    strutL.position.set(-0.52, 0.9, 2.0);
    const strutR = new THREE.Mesh(strutGeo, glossBlackMat);
    strutR.position.set(0.52, 0.9, 2.0);
    bodyGroup.add(wingBlade, wingLip, strutL, strutR);

    // 6. Full-width 992 Rear Lightbar + Rear Diffuser + Quad Exhaust Tips
    const lightbarHousing = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth - 0.16, 0.085, 0.07),
      glossBlackMat,
    );
    lightbarHousing.position.set(0, 0.67, 2.24);
    const fullLedBar = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth - 0.2, 0.032, 0.08),
      brakeLights,
    );
    fullLedBar.position.set(0, 0.67, 2.25);

    const diffuser = new THREE.Mesh(
      new THREE.BoxGeometry(chassisWidth - 0.16, 0.16, 0.2),
      glossBlackMat,
    );
    diffuser.position.set(0, 0.27, 2.21);

    const exhaustGeo = new THREE.BoxGeometry(0.14, 0.075, 0.16);
    for (const ex of [-0.66, -0.49, 0.49, 0.66]) {
      const tip = new THREE.Mesh(exhaustGeo, chromeMat);
      tip.position.set(ex, 0.26, 2.27);
      bodyGroup.add(tip);
    }
    bodyGroup.add(lightbarHousing, fullLedBar, diffuser);
  } else {
    // === SCULPTED SEDAN / SPORT GT / SUV / HATCHBACK / POLICE / TAXI ===
    const hoodY = isSuv ? 0.88 : isSport ? 0.72 : 0.79;
    const beltY = isSuv ? 0.92 : isSport ? 0.76 : 0.83;
    const halfL = chassisLength * 0.5;

    const profilePts: [number, number][] = isHatch
      ? [
          [-halfL + 0.05, 0.24],
          [-halfL, 0.48],
          [-halfL + 0.35, 0.72],
          [-0.95, beltY],
          [halfL - 0.1, beltY + 0.06],
          [halfL, 0.68],
          [halfL - 0.08, 0.26],
        ]
      : [
          [-halfL + 0.05, 0.22],
          [-halfL, 0.45],
          [-halfL + 0.38, hoodY - 0.06],
          [-0.92, beltY],
          [halfL - 0.12, beltY + 0.05],
          [halfL, 0.64],
          [halfL - 0.08, 0.24],
        ];

    const lowerHull = new THREE.Mesh(
      createExtrudedProfile(profilePts, chassisWidth - 0.14, 0.1, 0.07, 3),
      paintMat,
    );
    lowerHull.castShadow = true;
    lowerHull.receiveShadow = true;
    bodyGroup.add(lowerHull);

    // Sculpted wheel arch blisters
    const flareGeo = new THREE.BoxGeometry(chassisWidth + 0.06, 0.18, 0.86);
    const frontFlare = new THREE.Mesh(flareGeo, isSuv ? darkTrimMat : paintMat);
    frontFlare.position.set(0, 0.46 + bodyLift, -axleZ);
    const rearFlare = new THREE.Mesh(flareGeo, isSuv ? darkTrimMat : paintMat);
    rearFlare.position.set(0, 0.46 + bodyLift, axleZ);
    bodyGroup.add(frontFlare, rearFlare);

    // Roof cap & rear pillar slope
    const roofLen = isHatch || isSuv ? 2.15 : isSport ? 1.52 : 1.72;
    const roofZ = isHatch || isSuv ? 0.45 : 0.16;
    const roof = new THREE.Mesh(
      createExtrudedProfile(
        [
          [-roofLen * 0.5, roofHeight - 0.05],
          [0, roofHeight + 0.02],
          [roofLen * 0.5, roofHeight - 0.04],
          [roofLen * 0.45, roofHeight - 0.09],
          [-roofLen * 0.45, roofHeight - 0.09],
        ],
        chassisWidth - 0.42,
        0.05,
        0.03,
        2,
      ),
      paintMat,
    );
    roof.position.z = roofZ;
    roof.castShadow = true;
    bodyGroup.add(roof);

    if (isSport) {
      const wingBlade = new THREE.Mesh(
        new THREE.BoxGeometry(chassisWidth - 0.16, 0.05, 0.26),
        glossBlackMat,
      );
      wingBlade.position.set(0, 1.0 + bodyLift, chassisLength * 0.44);
      wingBlade.rotation.x = -0.12;
      wingBlade.castShadow = true;
      const strutGeo = new THREE.BoxGeometry(0.06, 0.18, 0.12);
      const strutL = new THREE.Mesh(strutGeo, glossBlackMat);
      strutL.position.set(-0.56, 0.89 + bodyLift, chassisLength * 0.44);
      const strutR = new THREE.Mesh(strutGeo, glossBlackMat);
      strutR.position.set(0.56, 0.89 + bodyLift, chassisLength * 0.44);
      bodyGroup.add(wingBlade, strutL, strutR);
    }

    if (isSuv) {
      const railGeo = new THREE.BoxGeometry(0.06, 0.06, roofLen - 0.25);
      const railL = new THREE.Mesh(railGeo, chromeMat);
      railL.position.set(-0.66, roofHeight + 0.05, roofZ);
      const railR = new THREE.Mesh(railGeo, chromeMat);
      railR.position.set(0.66, roofHeight + 0.05, roofZ);
      bodyGroup.add(railL, railR);
    }

    if (isPolice) {
      const blueStripe = new THREE.Mesh(
        new THREE.BoxGeometry(chassisWidth + 0.02, 0.16, chassisLength * 0.68),
        new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35 }),
      );
      blueStripe.position.set(0, 0.56 + bodyLift, 0.1);
      const yellowStripe = new THREE.Mesh(
        new THREE.BoxGeometry(chassisWidth + 0.025, 0.07, chassisLength * 0.62),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 }),
      );
      yellowStripe.position.set(0, 0.68 + bodyLift, 0.1);
      const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.07, 0.24), darkTrimMat);
      barBase.position.set(0, roofHeight + 0.05, roofZ);
      const blueBeacon = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.11, 0.2),
        new THREE.MeshStandardMaterial({
          color: 0x2563eb,
          emissive: 0x3b82f6,
          emissiveIntensity: 1.8,
        }),
      );
      blueBeacon.position.set(-0.32, roofHeight + 0.12, roofZ);
      const redBeacon = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.11, 0.2),
        new THREE.MeshStandardMaterial({
          color: 0xdc2626,
          emissive: 0xef4444,
          emissiveIntensity: 1.6,
        }),
      );
      redBeacon.position.set(0.32, roofHeight + 0.12, roofZ);
      bodyGroup.add(blueStripe, yellowStripe, barBase, blueBeacon, redBeacon);
    }

    if (isTaxi) {
      const checkerBand = new THREE.Mesh(
        new THREE.BoxGeometry(chassisWidth + 0.02, 0.12, chassisLength * 0.58),
        darkTrimMat,
      );
      checkerBand.position.set(0, 0.58 + bodyLift, 0.12);
      const taxiTopper = new THREE.Mesh(
        new THREE.BoxGeometry(0.58, 0.16, 0.24),
        new THREE.MeshStandardMaterial({
          color: 0xfef08a,
          emissive: 0xfacc15,
          emissiveIntensity: 1.25,
        }),
      );
      taxiTopper.position.set(0, roofHeight + 0.11, roofZ - 0.12);
      bodyGroup.add(checkerBand, taxiTopper);
    }

    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.2, 0.06), chromeMat);
    grille.position.set(0, 0.5 + bodyLift, -chassisLength * 0.5 - 0.01);
    bodyGroup.add(grille);
  }

  // Windshield, A-pillars, and rear pillars for non-bus vehicles
  if (!isBus) {
    const pillarBaseY = isSupercar ? 0.76 : 0.78 + bodyLift;
    const aPillarH = Math.max(0.42, roofHeight - pillarBaseY + 0.08);
    const aPillarGeo = new THREE.BoxGeometry(0.065, aPillarH, 0.075);
    const aPillarL = new THREE.Mesh(aPillarGeo, darkTrimMat);
    aPillarL.position.set(-(chassisWidth * 0.37), (roofHeight + pillarBaseY) * 0.5, -0.68);
    aPillarL.rotation.x = isSupercar ? 0.72 : 0.56;
    aPillarL.rotation.z = -0.14;
    const aPillarR = new THREE.Mesh(aPillarGeo, darkTrimMat);
    aPillarR.position.set(chassisWidth * 0.37, (roofHeight + pillarBaseY) * 0.5, -0.68);
    aPillarR.rotation.x = isSupercar ? 0.72 : 0.56;
    aPillarR.rotation.z = 0.14;
    bodyGroup.add(aPillarL, aPillarR);

    if (!isSupercar) {
      const cPillarZ = isHatch || isSuv ? chassisLength * 0.41 : isPickup ? 0.58 : 1.14;
      const cPillarGeo = new THREE.BoxGeometry(0.09, aPillarH * 0.92, 0.14);
      const cPillarL = new THREE.Mesh(cPillarGeo, paintMat);
      cPillarL.position.set(-(chassisWidth * 0.38), (roofHeight + pillarBaseY) * 0.5, cPillarZ);
      cPillarL.rotation.x = isHatch || isSuv || isPickup ? -0.3 : -0.58;
      const cPillarR = new THREE.Mesh(cPillarGeo, paintMat);
      cPillarR.position.set(chassisWidth * 0.38, (roofHeight + pillarBaseY) * 0.5, cPillarZ);
      cPillarR.rotation.x = isHatch || isSuv || isPickup ? -0.3 : -0.58;
      bodyGroup.add(cPillarL, cPillarR);
    }

    const windshield = new THREE.Mesh(new THREE.PlaneGeometry(chassisWidth - 0.44, 0.78), glassMat);
    windshield.position.set(0, 1.04 + bodyLift * 0.5, -0.72);
    windshield.rotation.x = isSupercar ? -1.04 : -0.96;
    bodyGroup.add(windshield);
  }

  // Plates & Mirrors
  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.03), plateMat);
  frontPlate.position.set(
    0,
    isSupercar ? 0.35 : 0.38 + bodyLift * 0.7,
    -chassisLength * 0.5 - 0.02,
  );
  const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.03), plateMat);
  rearPlate.position.set(
    0,
    isSupercar ? 0.45 : 0.44 + bodyLift * 0.7,
    chassisLength * 0.5 + 0.02,
  );
  bodyGroup.add(frontPlate, rearPlate);

  const interiorMirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.065, 0.045), darkTrimMat);
  interiorMirror.position.set(0, roofHeight - 0.11, isBus ? -3.65 : -0.42);
  bodyGroup.add(interiorMirror);

  const mirrorHousingGeo = new THREE.BoxGeometry(0.22, 0.11, 0.14);
  const leftMirror = new THREE.Mesh(mirrorHousingGeo, paintMat);
  leftMirror.position.set(
    -(chassisWidth * 0.51),
    isBus ? 1.55 : isSupercar ? 0.85 : 0.89 + bodyLift,
    isBus ? -3.65 : -0.6,
  );
  const rightMirror = new THREE.Mesh(mirrorHousingGeo, paintMat);
  rightMirror.position.set(
    chassisWidth * 0.51,
    isBus ? 1.55 : isSupercar ? 0.85 : 0.89 + bodyLift,
    isBus ? -3.65 : -0.6,
  );
  bodyGroup.add(leftMirror, rightMirror);

  // 4. Cockpit Dashboard & Animated 3D Steering Wheel
  const driverX = isBus ? -0.54 : -0.36;
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0x1c1d22,
    roughness: 0.88,
    metalness: 0.05,
  });
  const dash = new THREE.Mesh(new THREE.BoxGeometry(isBus ? 1.9 : 1.56, 0.24, 0.48), dashMat);
  dash.position.set(0, dashY, dashZ);
  bodyGroup.add(dash);

  const binnacle = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.24), darkTrimMat);
  binnacle.position.set(driverX, dashY + 0.13, dashZ + 0.02);
  bodyGroup.add(binnacle);

  const clusterFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.38, 0.11),
    new THREE.MeshBasicMaterial({ color: 0x0b1220 }),
  );
  clusterFace.position.set(driverX, dashY + 0.13, dashZ + 0.145);
  bodyGroup.add(clusterFace);

  const dashLeftArrow = new THREE.MeshBasicMaterial({ color: 0x14532d });
  const dashRightArrow = new THREE.MeshBasicMaterial({ color: 0x14532d });
  const arrowGeo = new THREE.PlaneGeometry(0.032, 0.024);
  const leftArrowMesh = new THREE.Mesh(arrowGeo, dashLeftArrow);
  leftArrowMesh.position.set(driverX - 0.1, dashY + 0.16, dashZ + 0.147);
  const rightArrowMesh = new THREE.Mesh(arrowGeo, dashRightArrow);
  rightArrowMesh.position.set(driverX + 0.1, dashY + 0.16, dashZ + 0.147);
  bodyGroup.add(leftArrowMesh, rightArrowMesh);

  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.28, 12), darkTrimMat);
  column.rotation.x = Math.PI / 2 - 0.35;
  column.position.set(driverX, dashY + 0.07, wheelZ - 0.12);
  bodyGroup.add(column);

  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(driverX, dashY + 0.12, wheelZ);
  steeringWheel.rotation.x = isBus ? -0.62 : -0.34;
  bodyGroup.add(steeringWheel);

  const wheelRadiusVis = isBus ? 0.21 : 0.175;
  const wheelRimMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.62,
    metalness: 0.1,
  });
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(wheelRadiusVis, 0.021, 14, 36), wheelRimMat);
  steeringWheel.add(wheelRim);

  const topStripe = new THREE.Mesh(
    new THREE.TorusGeometry(wheelRadiusVis, 0.0225, 10, 8, 0.22),
    new THREE.MeshStandardMaterial({
      color: isSupercar || isSport ? 0xef4444 : 0xf59e0b,
      roughness: 0.45,
    }),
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
  const spokeHoriz = new THREE.Mesh(new THREE.BoxGeometry(wheelRadiusVis * 1.82, 0.032, 0.018), spokeMat);
  steeringWheel.add(spokeHoriz);
  const spokeVert = new THREE.Mesh(new THREE.BoxGeometry(0.036, wheelRadiusVis * 0.9, 0.018), spokeMat);
  spokeVert.position.y = -wheelRadiusVis * 0.45;
  steeringWheel.add(spokeVert);

  // 5. Lights (standard rectangular lenses for non-911 cars; 911 already has PDLS rings + LED bar)
  if (!isSupercar) {
    const hlGeo = new THREE.BoxGeometry(0.32, 0.12, 0.08);
    const hlL = new THREE.Mesh(hlGeo, headlightLenses);
    hlL.position.set(-chassisWidth * 0.34, 0.56 + bodyLift, -chassisLength * 0.495);
    const hlR = new THREE.Mesh(hlGeo, headlightLenses);
    hlR.position.set(chassisWidth * 0.34, 0.56 + bodyLift, -chassisLength * 0.495);
    bodyGroup.add(hlL, hlR);

    const tlGeo = new THREE.BoxGeometry(0.36, 0.11, 0.06);
    const tlL = new THREE.Mesh(tlGeo, brakeLights);
    tlL.position.set(-chassisWidth * 0.34, 0.6 + bodyLift, chassisLength * 0.495);
    const tlR = new THREE.Mesh(tlGeo, brakeLights);
    tlR.position.set(chassisWidth * 0.34, 0.6 + bodyLift, chassisLength * 0.495);
    bodyGroup.add(tlL, tlR);
  }

  const blGeo = new THREE.BoxGeometry(0.11, 0.075, 0.08);
  const blFL = new THREE.Mesh(blGeo, leftBlinkerMat);
  blFL.position.set(-(chassisWidth * 0.44), 0.54 + bodyLift, -chassisLength * 0.48);
  const blRL = new THREE.Mesh(blGeo, leftBlinkerMat);
  blRL.position.set(-(chassisWidth * 0.44), 0.6 + bodyLift, chassisLength * 0.48);
  const blFR = new THREE.Mesh(blGeo, rightBlinkerMat);
  blFR.position.set(chassisWidth * 0.44, 0.54 + bodyLift, -chassisLength * 0.48);
  const blRR = new THREE.Mesh(blGeo, rightBlinkerMat);
  blRR.position.set(chassisWidth * 0.44, 0.6 + bodyLift, chassisLength * 0.48);
  bodyGroup.add(blFL, blRL, blFR, blRR);

  const headlightLeft = new THREE.SpotLight(0xfff7ed, 0, 75, Math.PI / 4.8, 0.55, 1.4);
  headlightLeft.position.set(-chassisWidth * 0.34, 0.62 + bodyLift, -chassisLength * 0.51);
  const headlightTargetLeft = new THREE.Object3D();
  headlightTargetLeft.position.set(-0.9, 0.0, -24);
  bodyGroup.add(headlightLeft, headlightTargetLeft);
  headlightLeft.target = headlightTargetLeft;

  const headlightRight = new THREE.SpotLight(0xfff7ed, 0, 75, Math.PI / 4.8, 0.55, 1.4);
  headlightRight.position.set(chassisWidth * 0.34, 0.62 + bodyLift, -chassisLength * 0.51);
  const headlightTargetRight = new THREE.Object3D();
  headlightTargetRight.position.set(0.9, 0.0, -24);
  bodyGroup.add(headlightRight, headlightTargetRight);
  headlightRight.target = headlightTargetRight;

  // 6. Wheels
  const wheelRadius =
    wheelStyle === 'offroad'
      ? 0.4
      : isBus
        ? 0.44
        : isPickup || isSuv
          ? 0.38
          : isSupercar
            ? 0.36
            : 0.34;
  const wheelWidth = isSupercar || isSport || isBus || wheelStyle === 'offroad' ? 0.28 : 0.23;
  const axleX = chassisWidth * 0.47;
  const caliperCol = isSupercar ? 0xeab308 : isSport ? 0xef4444 : 0x64748b;

  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(-axleX, wheelRadius, -axleZ);
  const flWheel = createStyledWheel(wheelRadius, wheelWidth, wheelStyle, caliperCol);
  frontLeftPivot.add(flWheel);
  root.add(frontLeftPivot);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(axleX, wheelRadius, -axleZ);
  const frWheel = createStyledWheel(wheelRadius, wheelWidth, wheelStyle, caliperCol);
  frontRightPivot.add(frWheel);
  root.add(frontRightPivot);

  const rlWheel = createStyledWheel(wheelRadius, wheelWidth, wheelStyle, caliperCol);
  rlWheel.position.set(-axleX, wheelRadius, axleZ);
  const rrWheel = createStyledWheel(wheelRadius, wheelWidth, wheelStyle, caliperCol);
  rrWheel.position.set(axleX, wheelRadius, axleZ);
  root.add(rlWheel, rrWheel);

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
    chassisLength,
    chassisWidth,
    cockpitEyeY: isBus ? 1.92 : isSupercar ? 1.09 : 1.18 + bodyLift * 0.65,
    cockpitFwdZ: isBus ? 2.75 : 0.05,
  };
}

const TRAFFIC_COLORS = [
  0x848b94, // GT Silver / Titanium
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
  const isSupercar = kind === 'supercar';
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: bodyColor,
    metalness: isHeavy ? 0.25 : isSupercar ? 0.76 : 0.64,
    roughness: isHeavy ? 0.42 : isSupercar ? 0.18 : 0.25,
    clearcoat: isHeavy ? 0.35 : 0.96,
    clearcoatRoughness: 0.11,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.75,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe4e4e7,
    roughness: 0.16,
    metalness: 0.92,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.06,
    metalness: 0.68,
    clearcoat: 1.0,
  });

  const plateMat = new THREE.MeshStandardMaterial({
    map: getPlateTexture(isSupercar ? 'S GO 4313' : 'AA 4108 CB'),
    roughness: 0.38,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 0.75,
  });

  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.35,
  });

  const length =
    kind === 'bus'
      ? 8.4
      : kind === 'pickup'
        ? 5.15
        : kind === 'van'
          ? 5.05
          : kind === 'suv'
            ? 4.62
            : isSupercar || kind === 'sedan' || kind === 'police' || kind === 'taxi'
              ? 4.48
              : 3.94;
  const width =
    kind === 'bus'
      ? 2.28
      : isSupercar || kind === 'van' || kind === 'pickup'
        ? 1.96
        : 1.88;

  const shadowGeo = new THREE.PlaneGeometry(width + 0.5, length + 0.5);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowPlane = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: getShadowTex(),
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    }),
  );
  shadowPlane.position.y = 0.02;
  root.add(shadowPlane);

  if (kind === 'bus') {
    const lowerBus = new THREE.Mesh(new THREE.BoxGeometry(width, 1.08, length), paintMat);
    lowerBus.position.y = 0.94;
    lowerBus.castShadow = true;
    lowerBus.receiveShadow = true;
    root.add(lowerBus);

    const busStripe = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.02, 0.22, length - 0.1),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 }),
    );
    busStripe.position.y = 1.32;
    root.add(busStripe);

    const winBand = new THREE.Mesh(new THREE.BoxGeometry(width - 0.02, 0.92, length - 0.22), glassMat);
    winBand.position.y = 1.92;
    root.add(winBand);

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

    const destBoard = new THREE.Mesh(
      new THREE.BoxGeometry(1.25, 0.2, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x09090b, emissive: 0xf59e0b, emissiveIntensity: 0.85 }),
    );
    destBoard.position.set(0, 2.26, -length * 0.5 + 0.04);
    root.add(destBoard);
  } else if (kind === 'pickup') {
    const frameH = 0.58;
    const lower = new THREE.Mesh(new THREE.BoxGeometry(width, frameH, length), paintMat);
    lower.position.y = 0.36 + frameH * 0.5;
    lower.castShadow = true;
    lower.receiveShadow = true;
    root.add(lower);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(width - 0.22, 0.58, 1.85), glassMat);
    cab.position.set(0, 1.2, -0.45);
    cab.castShadow = true;
    root.add(cab);

    const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(width - 0.24, 0.09, 1.68), paintMat);
    cabRoof.position.set(0, 1.52, -0.42);
    root.add(cabRoof);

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
  } else if (isSupercar) {
    // Realistic Porsche 911 Turbo S traffic model
    const fullCoupe = new THREE.Mesh(
      createExtrudedProfile(
        [
          [-2.2, 0.2],
          [-2.22, 0.42],
          [-1.7, 0.7],
          [-0.95, 0.78],
          [-0.35, 1.22],
          [0.25, 1.25],
          [1.05, 1.05],
          [1.92, 0.87],
          [2.22, 0.8],
          [2.24, 0.3],
        ],
        width - 0.16,
        0.1,
        0.07,
        3,
      ),
      paintMat,
    );
    fullCoupe.castShadow = true;
    fullCoupe.receiveShadow = true;
    root.add(fullCoupe);

    const glassCanopy = new THREE.Mesh(
      createExtrudedProfile(
        [
          [-0.85, 0.81],
          [-0.3, 1.19],
          [0.3, 1.21],
          [1.2, 0.96],
          [0.95, 0.82],
        ],
        width - 0.32,
        0.04,
        0.03,
        2,
      ),
      glassMat,
    );
    root.add(glassCanopy);

    const wing = new THREE.Mesh(new THREE.BoxGeometry(width - 0.24, 0.05, 0.24), paintMat);
    wing.position.set(0, 0.99, 2.02);
    wing.rotation.x = -0.14;
    const ledBar = new THREE.Mesh(new THREE.BoxGeometry(width - 0.2, 0.035, 0.06), brakeMat);
    ledBar.position.set(0, 0.67, 2.24);
    root.add(wing, ledBar);

    const splitter = new THREE.Mesh(new THREE.BoxGeometry(width - 0.06, 0.06, 0.38), trimMat);
    splitter.position.set(0, 0.19, -2.08);
    root.add(splitter);
  } else {
    // Sculpted ExtrudeGeometry cars for Sedan / SUV / Hatchback / Police / Taxi / Van
    const halfL = length * 0.5;
    const pts: [number, number][] =
      kind === 'van'
        ? [
            [-halfL, 0.28],
            [-halfL + 0.18, 0.92],
            [-1.35, 1.88],
            [halfL - 0.12, 1.9],
            [halfL, 0.32],
          ]
        : kind === 'suv'
          ? [
              [-halfL, 0.28],
              [-halfL + 0.28, 0.84],
              [-1.02, 0.92],
              [-0.48, 1.56],
              [1.75, 1.54],
              [halfL, 0.92],
              [halfL - 0.06, 0.3],
            ]
          : kind === 'hatchback'
            ? [
                [-halfL, 0.25],
                [-halfL + 0.25, 0.72],
                [-0.85, 0.82],
                [-0.25, 1.38],
                [1.38, 1.36],
                [halfL, 0.78],
                [halfL - 0.06, 0.26],
              ]
            : [
                [-halfL, 0.24],
                [-halfL + 0.28, 0.73],
                [-0.92, 0.83],
                [-0.36, 1.38],
                [0.82, 1.38],
                [1.46, 0.9],
                [halfL, 0.78],
                [halfL - 0.06, 0.26],
              ];

    const body = new THREE.Mesh(
      createExtrudedProfile(pts, width - 0.16, 0.09, 0.06, 3),
      paintMat,
    );
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    const glassLen = kind === 'van' ? length * 0.72 : kind === 'suv' ? 2.4 : 1.9;
    const glassH = kind === 'van' ? 0.56 : 0.44;
    const glassY = kind === 'van' ? 1.48 : kind === 'suv' ? 1.24 : 1.09;
    const glassZ = kind === 'van' ? -0.15 : kind === 'suv' ? 0.32 : 0.18;
    const glassBand = new THREE.Mesh(
      new THREE.BoxGeometry(width - 0.14, glassH, glassLen),
      glassMat,
    );
    glassBand.position.set(0, glassY, glassZ);
    root.add(glassBand);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.18, 0.06), chromeMat);
    grille.position.set(0, 0.52, -length * 0.5 - 0.01);
    root.add(grille);

    const mirrorGeo = new THREE.BoxGeometry(0.18, 0.1, 0.12);
    const mL = new THREE.Mesh(mirrorGeo, paintMat);
    mL.position.set(-(width * 0.51), 0.88, -0.52);
    const mR = new THREE.Mesh(mirrorGeo, paintMat);
    mR.position.set(width * 0.51, 0.88, -0.52);
    root.add(mL, mR);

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
      barBase.position.set(0, 1.44, 0.15);
      const blueBeacon = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.1, 0.2),
        new THREE.MeshStandardMaterial({
          color: 0x2563eb,
          emissive: 0x3b82f6,
          emissiveIntensity: 1.6,
        }),
      );
      blueBeacon.position.set(-0.32, 1.51, 0.15);
      const redBeacon = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.1, 0.2),
        new THREE.MeshStandardMaterial({
          color: 0xdc2626,
          emissive: 0xef4444,
          emissiveIntensity: 1.4,
        }),
      );
      redBeacon.position.set(0.32, 1.51, 0.15);
      root.add(barBase, blueBeacon, redBeacon);
    }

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
      taxiTopper.position.set(0, 1.5, 0.05);
      root.add(taxiTopper);
    }
  }

  const fPlate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.03), plateMat);
  fPlate.position.set(0, 0.36, -length * 0.5 - 0.02);
  const rPlate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.03), plateMat);
  rPlate.position.set(0, 0.42, length * 0.5 + 0.02);
  root.add(fPlate, rPlate);

  const hlGeo = isSupercar
    ? new THREE.CylinderGeometry(0.11, 0.11, 0.06, 16)
    : new THREE.BoxGeometry(0.3, 0.12, 0.06);
  if (isSupercar) hlGeo.rotateX(Math.PI / 2);
  const hlL = new THREE.Mesh(hlGeo, headlightMat);
  hlL.position.set(-width * 0.34, 0.56, -length * 0.5 + (isSupercar ? 0.12 : -0.01));
  const hlR = new THREE.Mesh(hlGeo, headlightMat);
  hlR.position.set(width * 0.34, 0.56, -length * 0.5 + (isSupercar ? 0.12 : -0.01));
  root.add(hlL, hlR);

  if (!isSupercar) {
    const blGeo = new THREE.BoxGeometry(0.34, 0.12, 0.06);
    const blL = new THREE.Mesh(blGeo, brakeMat);
    blL.position.set(-width * 0.33, 0.58, length * 0.5 + 0.01);
    const blR = new THREE.Mesh(blGeo, brakeMat);
    blR.position.set(width * 0.33, 0.58, length * 0.5 + 0.01);
    root.add(blL, blR);
  }

  const wheelR =
    kind === 'bus'
      ? 0.45
      : kind === 'suv' || kind === 'van' || kind === 'pickup'
        ? 0.37
        : isSupercar
          ? 0.355
          : 0.33;
  const axleZ = length * 0.32;
  const axleX = width * 0.47;
  const wStyle: WheelStyleType = isSupercar
    ? 'sport'
    : kind === 'pickup'
      ? 'offroad'
      : 'classic';
  const caliperC = isSupercar ? 0xeab308 : 0x64748b;

  const wFL = createStyledWheel(wheelR, 0.24, wStyle, caliperC);
  wFL.position.set(-axleX, wheelR, -axleZ);
  const wFR = createStyledWheel(wheelR, 0.24, wStyle, caliperC);
  wFR.position.set(axleX, wheelR, -axleZ);
  const wRL = createStyledWheel(wheelR, 0.24, wStyle, caliperC);
  wRL.position.set(-axleX, wheelR, axleZ);
  const wRR = createStyledWheel(wheelR, 0.24, wStyle, caliperC);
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
