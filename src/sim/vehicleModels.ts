import * as THREE from 'three';
import type { CarCustomization, CarModelType, WheelStyleType } from '../types/sim';

export const CAR_MODEL_OPTIONS: { value: CarModelType; label: string; desc: string }[] = [
  {
    value: 'supercar',
    label: 'GTS-911 Coupe (VE-911-992.2)',
    desc: '650 Н·м, 8-ст. PDK (0.05с), AWD 30/70, Active Aero, 4 LOD, 18-bone rig',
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
  { value: 'sport', label: 'Спорт (10-спиць Y)' },
  { value: 'classic', label: 'Класичні (срібло)' },
  { value: 'chrome', label: 'Хром (люкс)' },
  { value: 'offroad', label: 'Позашляхові (протектор)' },
];

export const DEFAULT_CAR_CUSTOMIZATION: CarCustomization = {
  model: 'supercar',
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
  calipers: THREE.Object3D[];
  doorLeftPivot: THREE.Group;
  doorRightPivot: THREE.Group;
  activeWing: THREE.Group;
  aeroFlapsLeft: THREE.Object3D[];
  aeroFlapsRight: THREE.Object3D[];
  exhaustSocketL: THREE.Object3D;
  exhaustSocketR: THREE.Object3D;
  wheelSockets: THREE.Object3D[];
  drlMat: THREE.MeshStandardMaterial;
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
  headlightHighBeam: THREE.SpotLight;
  headlightHighBeamTarget: THREE.Object3D;
  headlightNearFill: THREE.PointLight;
  headlightBeamGroup: THREE.Group;
  headlightBeamMat: THREE.MeshBasicMaterial;
  wheelRadius: number;
  chassisLength: number;
  chassisWidth: number;
  cockpitEyeY: number;
  cockpitFwdZ: number;
  cockpitDriverX?: number;
  hoodCamY?: number;
  hoodCamFwdZ?: number;
  bumperCamY?: number;
  bumperCamFwdZ?: number;
  hasDoors?: boolean;
  setDoorsRatio?: (ratio: number) => void;
  setCockpitViewMode?: (active: boolean) => void;
  updateCustomTransform?: (custom: CarCustomization) => void;
}

let cachedBeamTex: THREE.CanvasTexture | null = null;
function getHeadlightBeamTexture(): THREE.CanvasTexture {
  if (cachedBeamTex) return cachedBeamTex;
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, 'rgba(255, 253, 244, 0.95)');
  grad.addColorStop(0.28, 'rgba(240, 248, 255, 0.55)');
  grad.addColorStop(0.68, 'rgba(220, 238, 255, 0.16)');
  grad.addColorStop(1.0, 'rgba(210, 232, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { shared: true };
  cachedBeamTex = tex;
  return tex;
}

export function createCarHeadlightRig(
  bodyGroup: THREE.Group,
  chassisWidth: number,
  chassisLength: number,
  bodyLift = 0,
): {
  headlightLeft: THREE.SpotLight;
  headlightRight: THREE.SpotLight;
  headlightTargetLeft: THREE.Object3D;
  headlightTargetRight: THREE.Object3D;
  headlightHighBeam: THREE.SpotLight;
  headlightHighBeamTarget: THREE.Object3D;
  headlightNearFill: THREE.PointLight;
  headlightBeamGroup: THREE.Group;
  headlightBeamMat: THREE.MeshBasicMaterial;
} {
  const lightY = 0.62 + bodyLift;
  const lightZ = -chassisLength * 0.51;
  const lightX = chassisWidth * 0.34;

  const headlightLeft = new THREE.SpotLight(0xf8fbff, 0, 155, Math.PI / 3.1, 0.65, 0.9);
  headlightLeft.position.set(-lightX, lightY, lightZ);
  const headlightTargetLeft = new THREE.Object3D();
  headlightTargetLeft.position.set(-1.6, -0.35, -38);
  bodyGroup.add(headlightLeft, headlightTargetLeft);
  headlightLeft.target = headlightTargetLeft;

  const headlightRight = new THREE.SpotLight(0xf8fbff, 0, 155, Math.PI / 3.1, 0.65, 0.9);
  headlightRight.position.set(lightX, lightY, lightZ);
  const headlightTargetRight = new THREE.Object3D();
  headlightTargetRight.position.set(1.6, -0.35, -38);
  bodyGroup.add(headlightRight, headlightTargetRight);
  headlightRight.target = headlightTargetRight;

  // Long-range high-beam center spotlight illuminating distant road & signs
  const headlightHighBeam = new THREE.SpotLight(0xfffef2, 0, 230, Math.PI / 4.2, 0.52, 0.85);
  headlightHighBeam.position.set(0, lightY + 0.05, lightZ);
  const headlightHighBeamTarget = new THREE.Object3D();
  headlightHighBeamTarget.position.set(0, 0.2, -88);
  bodyGroup.add(headlightHighBeam, headlightHighBeamTarget);
  headlightHighBeam.target = headlightHighBeamTarget;

  // Soft near-bumper pool fill light so immediate road markings & curbs pop cleanly
  const headlightNearFill = new THREE.PointLight(0xf8fbff, 0, 19, 1.05);
  headlightNearFill.position.set(0, lightY + 0.14, lightZ - 1.65);
  bodyGroup.add(headlightNearFill);

  // Subtle volumetric headlight cones visible in night / dusk air
  const beamGeo = new THREE.ConeGeometry(3.2, 22, 20, 1, true);
  beamGeo.translate(0, -11, 0);
  beamGeo.rotateX(Math.PI / 2);

  const headlightBeamMat = new THREE.MeshBasicMaterial({
    map: getHeadlightBeamTexture(),
    color: 0xf8fbff,
    transparent: true,
    opacity: 0.09,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const headlightBeamGroup = new THREE.Group();
  headlightBeamGroup.visible = false;

  const beamL = new THREE.Mesh(beamGeo, headlightBeamMat);
  beamL.position.set(-lightX, lightY - 0.02, lightZ - 0.06);
  beamL.rotation.set(-0.055, 0.04, 0);

  const beamR = new THREE.Mesh(beamGeo, headlightBeamMat);
  beamR.position.set(lightX, lightY - 0.02, lightZ - 0.06);
  beamR.rotation.set(-0.055, -0.04, 0);

  headlightBeamGroup.add(beamL, beamR);
  bodyGroup.add(headlightBeamGroup);

  return {
    headlightLeft,
    headlightRight,
    headlightTargetLeft,
    headlightTargetRight,
    headlightHighBeam,
    headlightHighBeamTarget,
    headlightNearFill,
    headlightBeamGroup,
    headlightBeamMat,
  };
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

function markShared<T extends THREE.Texture>(tex: T): T {
  tex.userData.shared = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 128, 22, 64, 128, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.72)');
  grad.addColorStop(0.65, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return markShared(tex);
}

let sharedShadowTex: THREE.CanvasTexture | null = null;
export function getSharedShadowTexture(): THREE.CanvasTexture {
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
  ctx.fillRect(6, 14, 18, 12);
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);
  ctx.fillStyle = '#09090b';
  ctx.font = 'bold 34px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 144, 34);
  const tex = markShared(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  plateTextureCache.set(text, tex);
  return tex;
}

interface VehiclePbrMaps {
  paintNormal: THREE.CanvasTexture;
  paintRoughness: THREE.CanvasTexture;
  paintAo: THREE.CanvasTexture;
  carbonNormal: THREE.CanvasTexture;
  carbonRoughness: THREE.CanvasTexture;
  rotorAlbedo: THREE.CanvasTexture;
  tireBump: THREE.CanvasTexture;
  crestTex: THREE.CanvasTexture;
  tailBarTex: THREE.CanvasTexture;
  clusterTex: THREE.CanvasTexture;
  pcmTex: THREE.CanvasTexture;
  chronoTex: THREE.CanvasTexture;
  grilleTex: THREE.CanvasTexture;
}

let cachedPbrMaps: VehiclePbrMaps | null = null;
function getVehiclePbrMaps(): VehiclePbrMaps {
  if (cachedPbrMaps) return cachedPbrMaps;

  // 1. Clear-coat metallic flake Normal + Roughness + AO maps
  const nCan = document.createElement('canvas');
  nCan.width = 256;
  nCan.height = 256;
  const nCtx = nCan.getContext('2d')!;
  nCtx.fillStyle = 'rgb(128, 128, 255)';
  nCtx.fillRect(0, 0, 256, 256);

  const rCan = document.createElement('canvas');
  rCan.width = 256;
  rCan.height = 256;
  const rCtx = rCan.getContext('2d')!;
  rCtx.fillStyle = 'rgb(34, 34, 34)';
  rCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 4200; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 43758.5453) % 1;
    const px = Math.floor(Math.abs(x) * 256);
    const py = Math.floor(Math.abs(y) * 256);
    const nx = 123 + Math.floor(Math.abs(Math.sin(i * 3.1)) * 10);
    const ny = 123 + Math.floor(Math.abs(Math.cos(i * 5.3)) * 10);
    nCtx.fillStyle = `rgb(${nx},${ny},255)`;
    nCtx.fillRect(px, py, 1, 1);
    const rVal = 28 + Math.floor(Math.abs(Math.sin(i * 7.7)) * 14);
    rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
    rCtx.fillRect(px, py, 1, 1);
  }

  const paintNormal = markShared(new THREE.CanvasTexture(nCan));
  paintNormal.wrapS = THREE.RepeatWrapping;
  paintNormal.wrapT = THREE.RepeatWrapping;
  paintNormal.repeat.set(5, 5);

  const paintRoughness = markShared(new THREE.CanvasTexture(rCan));
  paintRoughness.wrapS = THREE.RepeatWrapping;
  paintRoughness.wrapT = THREE.RepeatWrapping;
  paintRoughness.repeat.set(5, 5);

  const aoCan = document.createElement('canvas');
  aoCan.width = 128;
  aoCan.height = 128;
  const aoCtx = aoCan.getContext('2d')!;
  const aoGrad = aoCtx.createLinearGradient(0, 0, 0, 128);
  aoGrad.addColorStop(0, '#ffffff');
  aoGrad.addColorStop(0.76, '#f4f4f5');
  aoGrad.addColorStop(1, '#c4c4cc');
  aoCtx.fillStyle = aoGrad;
  aoCtx.fillRect(0, 0, 128, 128);
  const paintAo = markShared(new THREE.CanvasTexture(aoCan));

  // 2. Carbon-fiber twill weave Normal + Roughness
  const cNCan = document.createElement('canvas');
  cNCan.width = 128;
  cNCan.height = 128;
  const cNCtx = cNCan.getContext('2d')!;
  const cRCan = document.createElement('canvas');
  cRCan.width = 128;
  cRCan.height = 128;
  const cRCtx = cRCan.getContext('2d')!;
  for (let y = 0; y < 128; y += 4) {
    for (let x = 0; x < 128; x += 4) {
      const diag = ((x + y) / 4) % 2 === 0;
      cNCtx.fillStyle = diag ? 'rgb(142,118,255)' : 'rgb(114,140,255)';
      cNCtx.fillRect(x, y, 4, 4);
      cRCtx.fillStyle = diag ? 'rgb(56,56,56)' : 'rgb(92,92,92)';
      cRCtx.fillRect(x, y, 4, 4);
    }
  }
  const carbonNormal = markShared(new THREE.CanvasTexture(cNCan));
  carbonNormal.wrapS = THREE.RepeatWrapping;
  carbonNormal.wrapT = THREE.RepeatWrapping;
  carbonNormal.repeat.set(8, 8);

  const carbonRoughness = markShared(new THREE.CanvasTexture(cRCan));
  carbonRoughness.wrapS = THREE.RepeatWrapping;
  carbonRoughness.wrapT = THREE.RepeatWrapping;
  carbonRoughness.repeat.set(8, 8);

  // 3. Cross-drilled PCCB Ceramic Brake Rotor
  const rotCan = document.createElement('canvas');
  rotCan.width = 256;
  rotCan.height = 256;
  const rotCtx = rotCan.getContext('2d')!;
  const rotGrad = rotCtx.createRadialGradient(128, 128, 28, 128, 128, 124);
  rotGrad.addColorStop(0, '#334155');
  rotGrad.addColorStop(0.32, '#475569');
  rotGrad.addColorStop(0.35, '#cbd5e1');
  rotGrad.addColorStop(0.75, '#94a3b8');
  rotGrad.addColorStop(1, '#64748b');
  rotCtx.fillStyle = rotGrad;
  rotCtx.fillRect(0, 0, 256, 256);

  rotCtx.strokeStyle = 'rgba(255,255,255,0.18)';
  rotCtx.lineWidth = 1.5;
  for (let r = 46; r <= 116; r += 7) {
    rotCtx.beginPath();
    rotCtx.arc(128, 128, r, 0, Math.PI * 2);
    rotCtx.stroke();
  }
  rotCtx.fillStyle = '#1e293b';
  for (let a = 0; a < 20; a++) {
    const ang = (a / 20) * Math.PI * 2;
    for (let rr = 54; rr <= 112; rr += 14) {
      rotCtx.beginPath();
      rotCtx.arc(
        128 + Math.cos(ang + rr * 0.015) * rr,
        128 + Math.sin(ang + rr * 0.015) * rr,
        3.2,
        0,
        Math.PI * 2,
      );
      rotCtx.fill();
    }
  }
  const rotorAlbedo = markShared(new THREE.CanvasTexture(rotCan));
  rotorAlbedo.colorSpace = THREE.SRGBColorSpace;

  // 4. Tire Tread & Ribbed Bump
  const tireCan = document.createElement('canvas');
  tireCan.width = 128;
  tireCan.height = 256;
  const tireCtx = tireCan.getContext('2d')!;
  tireCtx.fillStyle = '#b0b0b0';
  tireCtx.fillRect(0, 0, 128, 256);
  tireCtx.fillStyle = '#383838';
  for (const gx of [36, 56, 72, 92]) {
    tireCtx.fillRect(gx - 3, 0, 6, 256);
  }
  for (let y = 0; y < 256; y += 16) {
    tireCtx.fillRect(10, y, 22, 4);
    tireCtx.fillRect(96, y + 6, 22, 4);
  }
  const tireBump = markShared(new THREE.CanvasTexture(tireCan));
  tireBump.wrapS = THREE.RepeatWrapping;
  tireBump.wrapT = THREE.RepeatWrapping;
  tireBump.repeat.set(1, 5);

  // 5. Crest Badge Texture (hood & wheel center-lock cap)
  const crestCan = document.createElement('canvas');
  crestCan.width = 128;
  crestCan.height = 128;
  const crCtx = crestCan.getContext('2d')!;
  crCtx.fillStyle = '#18181b';
  crCtx.fillRect(0, 0, 128, 128);
  crCtx.fillStyle = '#eab308';
  crCtx.beginPath();
  crCtx.arc(64, 64, 52, 0, Math.PI * 2);
  crCtx.fill();
  crCtx.fillStyle = '#b91c1c';
  crCtx.fillRect(28, 28, 34, 34);
  crCtx.fillRect(66, 66, 34, 34);
  crCtx.fillStyle = '#09090b';
  crCtx.fillRect(66, 28, 34, 34);
  crCtx.fillRect(28, 66, 34, 34);
  crCtx.strokeStyle = '#facc15';
  crCtx.lineWidth = 6;
  crCtx.beginPath();
  crCtx.arc(64, 64, 46, 0, Math.PI * 2);
  crCtx.stroke();
  const crestTex = markShared(new THREE.CanvasTexture(crestCan));
  crestTex.colorSpace = THREE.SRGBColorSpace;

  // 6. Full-width 992.2 Rear LED Lightbar Strip
  const tbCan = document.createElement('canvas');
  tbCan.width = 512;
  tbCan.height = 64;
  const tbCtx = tbCan.getContext('2d')!;
  tbCtx.fillStyle = '#1c0505';
  tbCtx.fillRect(0, 0, 512, 64);
  const redGrad = tbCtx.createLinearGradient(0, 8, 0, 56);
  redGrad.addColorStop(0, '#991b1b');
  redGrad.addColorStop(0.42, '#ff3333');
  redGrad.addColorStop(0.58, '#ff4d4d');
  redGrad.addColorStop(1, '#7f1d1d');
  tbCtx.fillStyle = redGrad;
  tbCtx.fillRect(10, 18, 492, 26);
  tbCtx.fillStyle = '#ffffff';
  tbCtx.font = 'bold 15px sans-serif';
  tbCtx.textAlign = 'center';
  tbCtx.textBaseline = 'middle';
  tbCtx.fillText('G T S  ·  9 1 1', 256, 32);
  const tailBarTex = markShared(new THREE.CanvasTexture(tbCan));
  tailBarTex.colorSpace = THREE.SRGBColorSpace;

  // 7. 5-Dial Porsche Cockpit Instrument Cluster
  const clCan = document.createElement('canvas');
  clCan.width = 512;
  clCan.height = 192;
  const clCtx = clCan.getContext('2d')!;
  clCtx.fillStyle = '#07090e';
  clCtx.fillRect(0, 0, 512, 192);
  const drawDial = (cx: number, cy: number, r: number, ringCol: string, faceCol: string, label: string, val: string) => {
    clCtx.beginPath();
    clCtx.arc(cx, cy, r, 0, Math.PI * 2);
    clCtx.fillStyle = faceCol;
    clCtx.fill();
    clCtx.lineWidth = 4;
    clCtx.strokeStyle = ringCol;
    clCtx.stroke();
    for (let a = 0; a < 16; a++) {
      const ang = Math.PI * 0.75 + (a / 15) * Math.PI * 1.5;
      clCtx.strokeStyle = a >= 13 ? '#ef4444' : '#e4e4e7';
      clCtx.lineWidth = 2;
      clCtx.beginPath();
      clCtx.moveTo(cx + Math.cos(ang) * (r - 10), cy + Math.sin(ang) * (r - 10));
      clCtx.lineTo(cx + Math.cos(ang) * (r - 3), cy + Math.sin(ang) * (r - 3));
      clCtx.stroke();
    }
    clCtx.fillStyle = '#e2e8f0';
    clCtx.font = 'bold 12px monospace';
    clCtx.textAlign = 'center';
    clCtx.fillText(label, cx, cy - 12);
    clCtx.fillStyle = '#facc15';
    clCtx.font = 'bold 15px monospace';
    clCtx.fillText(val, cx, cy + 20);
  };
  drawDial(64, 102, 42, '#475569', '#0f172a', 'OIL', '92°C');
  drawDial(154, 98, 52, '#64748b', '#0f172a', 'KM/H', '000');
  drawDial(256, 94, 68, '#eab308', '#18181b', 'RPM x1000', 'D1');
  drawDial(358, 98, 52, '#64748b', '#0f172a', 'BOOST', '0.0');
  drawDial(448, 102, 42, '#475569', '#0f172a', 'FUEL', '96%');
  // Red needle on central tach
  clCtx.strokeStyle = '#ef4444';
  clCtx.lineWidth = 4;
  clCtx.beginPath();
  clCtx.moveTo(256, 94);
  clCtx.lineTo(212, 128);
  clCtx.stroke();
  const clusterTex = markShared(new THREE.CanvasTexture(clCan));
  clusterTex.colorSpace = THREE.SRGBColorSpace;

  // 8. Center PCM Infotainment Screen
  const pcmCan = document.createElement('canvas');
  pcmCan.width = 512;
  pcmCan.height = 256;
  const pCtx = pcmCan.getContext('2d')!;
  pCtx.fillStyle = '#090d16';
  pCtx.fillRect(0, 0, 512, 256);
  pCtx.fillStyle = '#111827';
  pCtx.fillRect(16, 16, 300, 224);
  pCtx.strokeStyle = '#38bdf8';
  pCtx.lineWidth = 5;
  pCtx.beginPath();
  pCtx.moveTo(50, 210);
  pCtx.bezierCurveTo(100, 140, 210, 160, 270, 52);
  pCtx.stroke();
  pCtx.fillStyle = '#facc15';
  pCtx.beginPath();
  pCtx.arc(145, 142, 8, 0, Math.PI * 2);
  pCtx.fill();
  pCtx.fillStyle = '#e2e8f0';
  pCtx.font = 'bold 20px sans-serif';
  pCtx.fillText('GTS-911 PCM', 332, 54);
  pCtx.fillStyle = '#94a3b8';
  pCtx.font = '15px monospace';
  pCtx.fillText('AWD: 30 / 70', 332, 95);
  pCtx.fillText('PDK: 8-SPEED', 332, 126);
  pCtx.fillText('AERO: ACTIVE', 332, 157);
  pCtx.fillStyle = '#22c55e';
  pCtx.fillText('SPORT PLUS', 332, 198);
  const pcmTex = markShared(new THREE.CanvasTexture(pcmCan));
  pcmTex.colorSpace = THREE.SRGBColorSpace;

  // 9. Sport Chrono Stopwatch Dial
  const chCan = document.createElement('canvas');
  chCan.width = 128;
  chCan.height = 128;
  const chCtx = chCan.getContext('2d')!;
  chCtx.fillStyle = '#18181b';
  chCtx.fillRect(0, 0, 128, 128);
  chCtx.beginPath();
  chCtx.arc(64, 64, 54, 0, Math.PI * 2);
  chCtx.fillStyle = '#fef3c7';
  chCtx.fill();
  chCtx.lineWidth = 4;
  chCtx.strokeStyle = '#d97706';
  chCtx.stroke();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    chCtx.strokeStyle = '#18181b';
    chCtx.lineWidth = 2.5;
    chCtx.beginPath();
    chCtx.moveTo(64 + Math.cos(a) * 42, 64 + Math.sin(a) * 42);
    chCtx.lineTo(64 + Math.cos(a) * 50, 64 + Math.sin(a) * 50);
    chCtx.stroke();
  }
  chCtx.strokeStyle = '#dc2626';
  chCtx.lineWidth = 3;
  chCtx.beginPath();
  chCtx.moveTo(64, 64);
  chCtx.lineTo(64, 18);
  chCtx.stroke();
  const chronoTex = markShared(new THREE.CanvasTexture(chCan));
  chronoTex.colorSpace = THREE.SRGBColorSpace;

  // 10. Honeycomb Front Cooling Mesh
  const gCan = document.createElement('canvas');
  gCan.width = 128;
  gCan.height = 128;
  const gCtx = gCan.getContext('2d')!;
  gCtx.fillStyle = '#09090b';
  gCtx.fillRect(0, 0, 128, 128);
  gCtx.strokeStyle = '#27272a';
  gCtx.lineWidth = 3;
  for (let y = 0; y < 128; y += 14) {
    for (let x = 0; x < 128; x += 16) {
      gCtx.strokeRect(x + (y % 28 === 0 ? 0 : 8), y, 12, 10);
    }
  }
  const grilleTex = markShared(new THREE.CanvasTexture(gCan));
  grilleTex.wrapS = THREE.RepeatWrapping;
  grilleTex.wrapT = THREE.RepeatWrapping;
  grilleTex.repeat.set(6, 2);

  cachedPbrMaps = {
    paintNormal,
    paintRoughness,
    paintAo,
    carbonNormal,
    carbonRoughness,
    rotorAlbedo,
    tireBump,
    crestTex,
    tailBarTex,
    clusterTex,
    pcmTex,
    chronoTex,
    grilleTex,
  };
  return cachedPbrMaps;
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
    curveSegments: 10,
  });
  geo.translate(0, 0, -innerDepth * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  if (geo.attributes.uv) {
    geo.setAttribute('uv2', geo.attributes.uv);
  }
  return geo;
}

/**
 * Parametric Cross-Section Lofted 3D Automotive Shell Builder.
 * Generates smooth curved automotive surfaces with rounded wheel-arch cutouts,
 * muscular rear hips, tumblehome cabin taper, and raised fender crests over a sunken hood.
 */
interface LoftStation {
  z: number;
  halfWBottom: number;
  halfWMid: number;
  halfWBelt: number;
  halfWCabin: number;
  yBottom: number;
  yMid: number;
  yBelt: number;
  yCrownCenter: number;
  yFenderCrest: number; // > yCrownCenter creates raised 911 fender pods!
  flareOut: number;
}

function createLoftedBodyGeometry(
  stations: LoftStation[],
  frontAxleZ: number,
  rearAxleZ: number,
  archRadius: number,
  totalLength: number,
): THREE.BufferGeometry {
  // Resample extra stations around front & rear wheel arches so lower side panels
  // remain full-height between axles and trace crisp circular wheel-arch cutouts.
  const zSet = new Set<number>();
  for (const st of stations) zSet.add(st.z);
  const zMin = stations[0].z;
  const zMax = stations[stations.length - 1].z;
  const archOffsets = [
    -archRadius - 0.05,
    -archRadius * 0.99,
    -archRadius * 0.85,
    -archRadius * 0.55,
    0,
    archRadius * 0.55,
    archRadius * 0.85,
    archRadius * 0.99,
    archRadius + 0.05,
  ];
  for (const centerZ of [frontAxleZ, rearAxleZ]) {
    for (const off of archOffsets) {
      const z = centerZ + off;
      if (z > zMin + 0.04 && z < zMax - 0.04) {
        zSet.add(z);
      }
    }
  }
  const sortedZs = Array.from(zSet).sort((a, b) => a - b);
  const dedupZs: number[] = [];
  for (const z of sortedZs) {
    if (dedupZs.length === 0 || z - dedupZs[dedupZs.length - 1] > 0.025) {
      dedupZs.push(z);
    }
  }
  if (dedupZs[dedupZs.length - 1] !== zMax) {
    dedupZs[dedupZs.length - 1] = zMax;
  }

  const denseStations: LoftStation[] = dedupZs.map((z) => {
    let hi = stations.findIndex((st) => st.z >= z);
    if (hi <= 0) return stations[0];
    if (hi >= stations.length) return stations[stations.length - 1];
    const a = stations[hi - 1];
    const b = stations[hi];
    const span = Math.max(1e-5, b.z - a.z);
    const t = THREE.MathUtils.clamp((z - a.z) / span, 0, 1);
    return {
      z,
      halfWBottom: THREE.MathUtils.lerp(a.halfWBottom, b.halfWBottom, t),
      halfWMid: THREE.MathUtils.lerp(a.halfWMid, b.halfWMid, t),
      halfWBelt: THREE.MathUtils.lerp(a.halfWBelt, b.halfWBelt, t),
      halfWCabin: THREE.MathUtils.lerp(a.halfWCabin, b.halfWCabin, t),
      yBottom: THREE.MathUtils.lerp(a.yBottom, b.yBottom, t),
      yMid: THREE.MathUtils.lerp(a.yMid, b.yMid, t),
      yBelt: THREE.MathUtils.lerp(a.yBelt, b.yBelt, t),
      yCrownCenter: THREE.MathUtils.lerp(a.yCrownCenter, b.yCrownCenter, t),
      yFenderCrest: THREE.MathUtils.lerp(a.yFenderCrest, b.yFenderCrest, t),
      flareOut: THREE.MathUtils.lerp(a.flareOut, b.flareOut, t),
    };
  });

  // Cross-section ring has 15 points from Right Bottom -> Right Top -> Center Top -> Left Top -> Left Bottom
  const ringPts = 15;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const getArchLift = (z: number): { lift: number; flare: number } => {
    const df = Math.abs(z - frontAxleZ);
    const dr = Math.abs(z - rearAxleZ);
    let lift = 0;
    let flare = 0;
    if (df < archRadius) {
      const h = Math.sqrt(Math.max(0, archRadius * archRadius - df * df));
      lift = Math.max(lift, h);
      flare = Math.max(flare, (h / archRadius) * 0.055);
    }
    if (dr < archRadius) {
      const h = Math.sqrt(Math.max(0, archRadius * archRadius - dr * dr));
      lift = Math.max(lift, h);
      flare = Math.max(flare, (h / archRadius) * 0.068);
    }
    return { lift, flare };
  };

  for (let s = 0; s < denseStations.length; s++) {
    const st = denseStations[s];
    const { lift, flare } = getArchLift(st.z);
    const skirtY = Math.min(st.yBelt - 0.08, st.yBottom + lift * 0.94);
    const midY = Math.max(skirtY + 0.04, st.yMid + lift * 0.36);

    const wBot = st.halfWBottom + flare * 0.5 + st.flareOut * 0.25;
    const wMid = st.halfWMid + flare + st.flareOut;
    const wBelt = st.halfWBelt + flare * 0.45 + st.flareOut * 0.5;
    const wCab = st.halfWCabin;

    // Half profile (7 pts on +X side + 1 center crown + 7 pts mirrored on -X side)
    const rightHalf: [number, number][] = [
      [wBot * 0.72, skirtY - 0.02], // 0: underbody edge
      [wBot, skirtY + 0.025], // 1: lower rocker
      [wMid, midY], // 2: lower door/arch bulge
      [wBelt, st.yBelt - 0.04], // 3: mid shoulder
      [wBelt * 0.95, st.yBelt], // 4: upper beltline
      [wCab * 0.92 + (wBelt - wCab) * 0.35, (st.yBelt + st.yFenderCrest) * 0.52], // 5: tumblehome / fender flank
      [wCab * 0.68, st.yFenderCrest], // 6: fender ridge / roof shoulder
    ];

    const ring: [number, number][] = [
      ...rightHalf,
      [0, st.yCrownCenter], // 7: center hood / roof peak
    ];
    for (let k = rightHalf.length - 1; k >= 0; k--) {
      ring.push([-rightHalf[k][0], rightHalf[k][1]]);
    }

    const v = (st.z + totalLength * 0.5) / totalLength;
    for (let p = 0; p < ringPts; p++) {
      const [rx, ry] = ring[p];
      positions.push(rx, ry, st.z);
      uvs.push(p / (ringPts - 1), v);
    }
  }

  for (let s = 0; s < denseStations.length - 1; s++) {
    const rowA = s * ringPts;
    const rowB = (s + 1) * ringPts;
    for (let p = 0; p < ringPts - 1; p++) {
      const a = rowA + p;
      const b = rowA + p + 1;
      const c = rowB + p;
      const d = rowB + p + 1;
      // Outward-facing CCW winding: (b - a) x (c - a) points outward (+X on right, +Y on top, -X on left)
      indices.push(a, b, c, b, d, c);
    }
    // Bottom undertray quad (normal points -Y downward)
    const b0 = rowA + (ringPts - 1);
    const b1 = rowA;
    const b2 = rowB + (ringPts - 1);
    const b3 = rowB;
    indices.push(b0, b1, b2, b1, b3, b2);
  }

  // Front & rear end caps (outward normals: -Z at front, +Z at rear)
  const frontCenterIdx = positions.length / 3;
  const fSt = denseStations[0];
  positions.push(0, (fSt.yBottom + fSt.yCrownCenter) * 0.5, fSt.z - 0.025);
  uvs.push(0.5, 0);
  for (let p = 0; p < ringPts; p++) {
    const next = (p + 1) % ringPts;
    indices.push(frontCenterIdx, next, p);
  }

  const rearCenterIdx = positions.length / 3;
  const rSt = denseStations[denseStations.length - 1];
  const rBase = (denseStations.length - 1) * ringPts;
  positions.push(0, (rSt.yBottom + rSt.yCrownCenter) * 0.5, rSt.z + 0.02);
  uvs.push(0.5, 1);
  for (let p = 0; p < ringPts; p++) {
    const next = (p + 1) % ringPts;
    indices.push(rearCenterIdx, rBase + p, rBase + next);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('uv2', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createLoftedCanopyGeometry(
  stations: { z: number; halfWBase: number; halfWTop: number; yBase: number; yTop: number }[],
): THREE.BufferGeometry {
  const ringPts = 7; // +base, +mid, +top, 0-top, -top, -mid, -base
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < stations.length; s++) {
    const st = stations[s];
    const pts: [number, number][] = [
      [st.halfWBase, st.yBase],
      [(st.halfWBase + st.halfWTop) * 0.54, (st.yBase + st.yTop) * 0.55],
      [st.halfWTop * 0.72, st.yTop - 0.02],
      [0, st.yTop],
      [-st.halfWTop * 0.72, st.yTop - 0.02],
      [-(st.halfWBase + st.halfWTop) * 0.54, (st.yBase + st.yTop) * 0.55],
      [-st.halfWBase, st.yBase],
    ];
    const v = s / Math.max(1, stations.length - 1);
    for (let p = 0; p < ringPts; p++) {
      positions.push(pts[p][0], pts[p][1], st.z);
      uvs.push(p / (ringPts - 1), v);
    }
  }

  for (let s = 0; s < stations.length - 1; s++) {
    const rowA = s * ringPts;
    const rowB = (s + 1) * ringPts;
    for (let p = 0; p < ringPts - 1; p++) {
      const a = rowA + p;
      const b = rowA + p + 1;
      const c = rowB + p;
      const d = rowB + p + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function addWheelWellLiners(
  parent: THREE.Group,
  axleX: number,
  axleZ: number,
  wheelRadius: number,
  wheelWidth: number,
  _linerMat: THREE.Material,
): void {
  const archR = wheelRadius + 0.075;
  const linerGeo = new THREE.CylinderGeometry(
    archR,
    archR,
    wheelWidth + 0.14,
    20,
    1,
    true,
    0,
    Math.PI,
  );
  // rotateZ(PI/2) aligns cylinder along X axis with semi-circle arching over +Y
  linerGeo.rotateZ(Math.PI / 2);

  const wellMat = new THREE.MeshStandardMaterial({
    color: 0x0f1014,
    roughness: 0.9,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  for (const sx of [-axleX * 0.94, axleX * 0.94]) {
    for (const sz of [-axleZ, axleZ]) {
      const liner = new THREE.Mesh(linerGeo, wellMat);
      liner.position.set(sx, wheelRadius + 0.01, sz);
      parent.add(liner);
    }
  }
}

function createStyledWheel(
  radius = 0.34,
  width = 0.24,
  style: WheelStyleType = 'sport',
  caliperColor = 0xeab308,
  includeCaliper = true,
  isLeftSide = true,
): { wheelGroup: THREE.Group; caliperGroup: THREE.Group } {
  const group = new THREE.Group();
  const caliperGroup = new THREE.Group();
  const pbr = getVehiclePbrMaps();

  const isOffroad = style === 'offroad';
  const isSport = style === 'sport';
  const isChrome = style === 'chrome';

  const rimRadiusRatio = isOffroad ? 0.56 : isSport ? 0.75 : isChrome ? 0.71 : 0.66;
  const rimR = radius * rimRadiusRatio;
  const hw = width * 0.5;
  const outSign = isLeftSide ? -1 : 1;

  // 1. Sculpted Rounded-Shoulder Tire Carcass via LatheGeometry
  const tirePts: THREE.Vector2[] = [
    new THREE.Vector2(rimR * 0.96, -hw * 0.88),
    new THREE.Vector2(rimR + (radius - rimR) * 0.42, -hw * 1.03),
    new THREE.Vector2(radius * 0.975, -hw * 0.94),
    new THREE.Vector2(radius, -hw * 0.72),
    new THREE.Vector2(radius, 0),
    new THREE.Vector2(radius, hw * 0.72),
    new THREE.Vector2(radius * 0.975, hw * 0.94),
    new THREE.Vector2(rimR + (radius - rimR) * 0.42, hw * 1.03),
    new THREE.Vector2(rimR * 0.96, hw * 0.88),
  ];
  const tireGeo = new THREE.LatheGeometry(tirePts, isOffroad ? 20 : 32);
  tireGeo.rotateZ(Math.PI / 2);

  const tireMat = new THREE.MeshStandardMaterial({
    color: isOffroad ? 0x141416 : 0x17181c,
    roughness: isOffroad ? 0.92 : 0.78,
    metalness: 0.06,
    bumpMap: pbr.tireBump,
    bumpScale: isOffroad ? 0.024 : 0.01,
  });
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  group.add(tire);

  // 2. Concave Alloy Barrel + Cross-drilled Ceramic Brake Rotor
  const barrelGeo = new THREE.CylinderGeometry(rimR * 0.97, rimR * 0.97, width * 0.86, 28, 1, true);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrelMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.42,
    metalness: 0.72,
    side: THREE.DoubleSide,
  });
  group.add(new THREE.Mesh(barrelGeo, barrelMat));

  const rotorGeo = new THREE.CylinderGeometry(rimR * 0.81, rimR * 0.81, width * 0.16, 28);
  rotorGeo.rotateZ(Math.PI / 2);
  const rotorMat = new THREE.MeshStandardMaterial({
    map: pbr.rotorAlbedo,
    roughness: 0.3,
    metalness: 0.88,
  });
  const rotorMesh = new THREE.Mesh(rotorGeo, rotorMat);
  rotorMesh.position.x = -outSign * width * 0.08;
  group.add(rotorMesh);

  // 3. Curved 6-Piston PCCB Brake Caliper (arc ExtrudeGeometry)
  const calShape = new THREE.Shape();
  const calInner = rimR * 0.56;
  const calOuter = rimR * 0.86;
  const a0 = -0.52;
  const a1 = 0.52;
  calShape.absarc(0, 0, calOuter, a0, a1, false);
  calShape.absarc(0, 0, calInner, a1, a0, true);
  calShape.closePath();
  const calGeo = new THREE.ExtrudeGeometry(calShape, {
    depth: width * 0.34,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 10,
  });
  calGeo.translate(0, 0, -width * 0.17);
  calGeo.rotateY(Math.PI / 2);
  const calMesh = new THREE.Mesh(
    calGeo,
    new THREE.MeshPhysicalMaterial({
      color: caliperColor,
      roughness: 0.2,
      metalness: 0.45,
      clearcoat: 0.9,
    }),
  );
  calMesh.position.x = outSign * width * 0.02;
  calMesh.rotation.x = 0.45;
  if (includeCaliper) {
    caliperGroup.add(calMesh);
  } else {
    group.add(calMesh);
  }

  // 4. Stepped Machined Outer Alloy Lip
  const lipColor = isSport ? 0x9ca3af : isChrome ? 0xf8fafc : isOffroad ? 0x52525b : 0xd4d4d8;
  const rimMat = new THREE.MeshPhysicalMaterial({
    color: lipColor,
    roughness: isChrome ? 0.08 : 0.18,
    metalness: isChrome ? 0.98 : 0.92,
    clearcoat: 0.65,
  });

  const lipGeo = new THREE.TorusGeometry(rimR * 0.965, width * 0.055, 10, 32);
  lipGeo.rotateY(Math.PI / 2);
  const outerLip = new THREE.Mesh(lipGeo, rimMat);
  outerLip.position.x = outSign * (hw * 0.84);
  group.add(outerLip);

  // 5. Concave Forged Split-Y Spokes (GTS 911 Forged Wheel Look!)
  const spokeMat = new THREE.MeshPhysicalMaterial({
    color: isSport ? 0x52525b : isChrome ? 0xf4f4f5 : isOffroad ? 0x3f3f46 : 0xcbd5e1,
    roughness: isSport ? 0.22 : 0.16,
    metalness: 0.9,
    clearcoat: 0.5,
  });

  if (isSport) {
    // 5 split-Y pairs (10 forged spokes radiating from concave center to outer lip)
    const spokeLen = rimR * 0.84;
    const spokeGeo = new THREE.BoxGeometry(0.024, spokeLen, 0.017);
    for (let i = 0; i < 5; i++) {
      const baseAngle = (i / 5) * Math.PI * 2;
      for (const splay of [-0.17, 0.17]) {
        const spoke = new THREE.Mesh(spokeGeo, spokeMat);
        const ang = baseAngle + splay;
        const midR = rimR * 0.54;
        spoke.position.set(
          outSign * (hw * 0.55),
          Math.sin(ang) * midR,
          Math.cos(ang) * midR,
        );
        spoke.rotation.x = -ang + Math.PI / 2;
        spoke.rotation.z = outSign * -0.15; // Concave dish toward center!
        group.add(spoke);
      }
    }
  } else {
    const spokeCount = isChrome ? 7 : isOffroad ? 5 : 6;
    const spokeLen = rimR * 1.86;
    const spokeGeo = new THREE.BoxGeometry(0.03, spokeLen, isOffroad ? 0.044 : 0.026);
    for (let i = 0; i < spokeCount; i++) {
      const spoke = new THREE.Mesh(spokeGeo, spokeMat);
      spoke.position.x = outSign * (hw * 0.54);
      spoke.rotation.x = (i * Math.PI) / spokeCount;
      group.add(spoke);
    }
  }

  // 6. Center-Lock Hub + Crest Cap
  const hubGeo = new THREE.CylinderGeometry(radius * 0.18, radius * 0.21, width * 0.58, 20);
  hubGeo.rotateZ(Math.PI / 2);
  const hubMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.28,
    metalness: 0.84,
  });
  const hub = new THREE.Mesh(hubGeo, hubMat);
  hub.position.x = outSign * hw * 0.34;
  group.add(hub);

  const capGeo = new THREE.CircleGeometry(radius * 0.125, 20);
  capGeo.rotateY(isLeftSide ? -Math.PI / 2 : Math.PI / 2);
  const capMat = new THREE.MeshStandardMaterial({
    map: pbr.crestTex,
    roughness: 0.22,
    metalness: 0.72,
  });
  const cap = new THREE.Mesh(capGeo, capMat);
  cap.position.x = outSign * (hw * 0.65);
  group.add(cap);

  return { wheelGroup: group, caliperGroup };
}

function buildInteriorCockpit(
  bodyGroup: THREE.Group,
  isBus: boolean,
  isSupercar: boolean,
  isSport: boolean,
  bodyLift: number,
  dashZ: number,
  wheelZ: number,
  dashY: number,
  darkTrimMat: THREE.Material,
  chromeMat: THREE.Material,
): {
  steeringWheel: THREE.Group;
  dashLeftArrow: THREE.MeshBasicMaterial;
  dashRightArrow: THREE.MeshBasicMaterial;
} {
  const pbr = getVehiclePbrMaps();
  const driverX = isBus ? -0.54 : -0.36;

  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x18191d,
    roughness: 0.72,
    metalness: 0.08,
  });
  const alcantaraMat = new THREE.MeshStandardMaterial({
    color: 0x222329,
    roughness: 0.94,
    metalness: 0.02,
  });

  // Sculpted Dashboard Wing + Lower Knee Bolster
  const dashWidth = isBus ? 1.92 : 1.54;
  const dashMain = new THREE.Mesh(new THREE.BoxGeometry(dashWidth, 0.2, 0.44), leatherMat);
  dashMain.position.set(0, dashY, dashZ);
  bodyGroup.add(dashMain);

  const dashBrow = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.14, 0.5, 16, 1, false, 0, Math.PI),
    leatherMat,
  );
  dashBrow.rotation.z = Math.PI / 2;
  dashBrow.position.set(driverX, dashY + 0.1, dashZ + 0.06);
  bodyGroup.add(dashBrow);

  // Instrument Cluster Display (5-Dial Porsche Gauge Tex)
  const clusterFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.145),
    new THREE.MeshBasicMaterial({ map: pbr.clusterTex }),
  );
  clusterFace.position.set(driverX, dashY + 0.115, dashZ + 0.185);
  clusterFace.rotation.x = -0.14;
  bodyGroup.add(clusterFace);

  const dashLeftArrow = new THREE.MeshBasicMaterial({ color: 0x14532d });
  const dashRightArrow = new THREE.MeshBasicMaterial({ color: 0x14532d });
  const arrowGeo = new THREE.PlaneGeometry(0.028, 0.02);
  const leftArrowMesh = new THREE.Mesh(arrowGeo, dashLeftArrow);
  leftArrowMesh.position.set(driverX - 0.13, dashY + 0.165, dashZ + 0.187);
  const rightArrowMesh = new THREE.Mesh(arrowGeo, dashRightArrow);
  rightArrowMesh.position.set(driverX + 0.13, dashY + 0.165, dashZ + 0.187);
  bodyGroup.add(leftArrowMesh, rightArrowMesh);

  if (!isBus) {
    // Center Console Tunnel + PCM Infotainment Screen + Aluminum Trim
    const consoleTunnel = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.24, 1.32),
      leatherMat,
    );
    consoleTunnel.position.set(0, 0.38 + bodyLift * 0.4, 0.02);
    const consoleSlope = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.32, 0.34), leatherMat);
    consoleSlope.position.set(0, dashY - 0.11, dashZ + 0.14);
    consoleSlope.rotation.x = -0.45;
    bodyGroup.add(consoleTunnel, consoleSlope);

    const trimL = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.02, 1.24), chromeMat);
    trimL.position.set(-0.13, 0.505 + bodyLift * 0.4, 0.02);
    const trimR = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.02, 1.24), chromeMat);
    trimR.position.set(0.13, 0.505 + bodyLift * 0.4, 0.02);
    const pdkNub = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.055, 0.045), chromeMat);
    pdkNub.position.set(0, 0.53 + bodyLift * 0.4, -0.18);
    bodyGroup.add(trimL, trimR, pdkNub);

    const pcmFrame = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.16, 0.03), darkTrimMat);
    pcmFrame.position.set(0.02, dashY + 0.03, dashZ + 0.21);
    pcmFrame.rotation.x = -0.15;
    const pcmScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.265, 0.135),
      new THREE.MeshBasicMaterial({ map: pbr.pcmTex }),
    );
    pcmScreen.position.set(0.02, dashY + 0.03, dashZ + 0.227);
    pcmScreen.rotation.x = -0.15;
    bodyGroup.add(pcmFrame, pcmScreen);

    // Sport Chrono Stopwatch Pod on top center of dash
    if (isSupercar || isSport) {
      const chronoPod = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.052, 0.055, 18), darkTrimMat);
      chronoPod.rotation.x = Math.PI / 2 - 0.22;
      chronoPod.position.set(0.02, dashY + 0.125, dashZ - 0.02);
      const chronoDial = new THREE.Mesh(
        new THREE.CircleGeometry(0.04, 18),
        new THREE.MeshBasicMaterial({ map: pbr.chronoTex }),
      );
      chronoDial.position.set(0.02, dashY + 0.132, dashZ + 0.008);
      chronoDial.rotation.x = -0.22;
      bodyGroup.add(chronoPod, chronoDial);
    }

    // Two Sculpted Sport Bucket Seats
    const seatBaseY = isSupercar ? 0.34 : 0.4 + bodyLift * 0.4;
    for (const sx of [-0.36, 0.36]) {
      const seat = new THREE.Group();
      seat.position.set(sx, seatBaseY, 0.28);

      const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.5), leatherMat);
      const cushionCenter = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.11, 0.46), alcantaraMat);
      const bolsterL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.15, 0.46), leatherMat);
      bolsterL.position.set(-0.2, 0.04, 0);
      const bolsterR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.15, 0.46), leatherMat);
      bolsterR.position.set(0.2, 0.04, 0);

      const backrest = new THREE.Group();
      backrest.position.set(0, 0.06, 0.22);
      backrest.rotation.x = 0.24;
      const backMain = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.58, 0.09), leatherMat);
      backMain.position.y = 0.28;
      const backInsert = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.5, 0.1), alcantaraMat);
      backInsert.position.y = 0.26;
      const headRest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.09), leatherMat);
      headRest.position.y = 0.64;
      backrest.add(backMain, backInsert, headRest);

      seat.add(cushion, cushionCenter, bolsterL, bolsterR, backrest);
      bodyGroup.add(seat);
    }
  }

  // Steering Column + GT Sport Steering Wheel with Shift Paddles & Crest
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.28, 12), darkTrimMat);
  column.rotation.x = Math.PI / 2 - 0.35;
  column.position.set(driverX, dashY + 0.06, wheelZ - 0.12);
  bodyGroup.add(column);

  const steeringWheel = new THREE.Group();
  steeringWheel.name = 'Steering_Wheel';
  steeringWheel.position.set(driverX, dashY + 0.11, wheelZ);
  steeringWheel.rotation.x = isBus ? -0.62 : -0.34;
  bodyGroup.add(steeringWheel);

  const wheelRadiusVis = isBus ? 0.21 : 0.172;
  const wheelRim = new THREE.Mesh(
    new THREE.TorusGeometry(wheelRadiusVis, 0.021, 16, 40),
    leatherMat,
  );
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

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.036, 20), leatherMat);
  hub.rotation.x = Math.PI / 2;
  steeringWheel.add(hub);

  const wheelCrest = new THREE.Mesh(
    new THREE.CircleGeometry(0.024, 16),
    new THREE.MeshStandardMaterial({ map: pbr.crestTex, roughness: 0.25, metalness: 0.65 }),
  );
  wheelCrest.position.z = 0.02;
  steeringWheel.add(wheelCrest);

  const spokeHoriz = new THREE.Mesh(
    new THREE.BoxGeometry(wheelRadiusVis * 1.82, 0.03, 0.016),
    chromeMat,
  );
  const spokeVert = new THREE.Mesh(
    new THREE.BoxGeometry(0.034, wheelRadiusVis * 0.9, 0.016),
    chromeMat,
  );
  spokeVert.position.y = -wheelRadiusVis * 0.45;
  steeringWheel.add(spokeHoriz, spokeVert);

  // Shift Paddles behind GT wheel
  if (!isBus) {
    const paddleGeo = new THREE.BoxGeometry(0.026, 0.088, 0.008);
    const padL = new THREE.Mesh(paddleGeo, chromeMat);
    padL.position.set(-0.095, 0.01, -0.022);
    padL.rotation.z = 0.18;
    const padR = new THREE.Mesh(paddleGeo, chromeMat);
    padR.position.set(0.095, 0.01, -0.022);
    padR.rotation.z = -0.18;
    steeringWheel.add(padL, padR);
  }

  return { steeringWheel, dashLeftArrow, dashRightArrow };
}

function buildSculptedGts911(
  bodyGroup: THREE.Group,
  paintMat: THREE.MeshPhysicalMaterial,
  darkTrimMat: THREE.Material,
  glossBlackMat: THREE.Material,
  chromeMat: THREE.Material,
  glassMat: THREE.Material,
  drlMat: THREE.MeshStandardMaterial,
  headlightLenses: THREE.MeshStandardMaterial,
  brakeLights: THREE.MeshStandardMaterial,
  doorLeftPivot: THREE.Group,
  doorRightPivot: THREE.Group,
  activeWing: THREE.Group,
  aeroFlapsLeft: THREE.Object3D[],
  aeroFlapsRight: THREE.Object3D[],
  exhaustSocketL: THREE.Object3D,
  exhaustSocketR: THREE.Object3D,
  chassisWidth: number,
  chassisLength: number,
  axleZ: number,
  wheelRadius: number,
): void {
  const pbr = getVehiclePbrMaps();

  // 1. High-Detail Parametric Lofted 992.2 Body Shell across 26 longitudinal stations
  const stations: LoftStation[] = [
    { z: -2.26, halfWBottom: 0.66, halfWMid: 0.72, halfWBelt: 0.64, halfWCabin: 0.44, yBottom: 0.18, yMid: 0.28, yBelt: 0.36, yCrownCenter: 0.35, yFenderCrest: 0.38, flareOut: 0.0 },
    { z: -2.14, halfWBottom: 0.80, halfWMid: 0.88, halfWBelt: 0.83, halfWCabin: 0.62, yBottom: 0.18, yMid: 0.35, yBelt: 0.47, yCrownCenter: 0.45, yFenderCrest: 0.54, flareOut: 0.02 },
    { z: -1.94, halfWBottom: 0.85, halfWMid: 0.94, halfWBelt: 0.91, halfWCabin: 0.70, yBottom: 0.17, yMid: 0.40, yBelt: 0.58, yCrownCenter: 0.53, yFenderCrest: 0.66, flareOut: 0.04 },
    { z: -1.68, halfWBottom: 0.86, halfWMid: 0.96, halfWBelt: 0.94, halfWCabin: 0.73, yBottom: 0.17, yMid: 0.44, yBelt: 0.65, yCrownCenter: 0.60, yFenderCrest: 0.73, flareOut: 0.05 },
    { z: -1.42, halfWBottom: 0.86, halfWMid: 0.98, halfWBelt: 0.96, halfWCabin: 0.75, yBottom: 0.17, yMid: 0.47, yBelt: 0.70, yCrownCenter: 0.65, yFenderCrest: 0.75, flareOut: 0.06 },
    { z: -1.14, halfWBottom: 0.86, halfWMid: 0.96, halfWBelt: 0.95, halfWCabin: 0.74, yBottom: 0.17, yMid: 0.47, yBelt: 0.74, yCrownCenter: 0.70, yFenderCrest: 0.76, flareOut: 0.04 },
    { z: -0.86, halfWBottom: 0.85, halfWMid: 0.94, halfWBelt: 0.93, halfWCabin: 0.75, yBottom: 0.17, yMid: 0.46, yBelt: 0.77, yCrownCenter: 0.77, yFenderCrest: 0.78, flareOut: 0.01 },
    { z: -0.42, halfWBottom: 0.84, halfWMid: 0.92, halfWBelt: 0.91, halfWCabin: 0.77, yBottom: 0.17, yMid: 0.45, yBelt: 0.79, yCrownCenter: 0.79, yFenderCrest: 0.79, flareOut: 0.0 },
    { z: 0.15, halfWBottom: 0.85, halfWMid: 0.93, halfWBelt: 0.92, halfWCabin: 0.77, yBottom: 0.17, yMid: 0.45, yBelt: 0.80, yCrownCenter: 0.80, yFenderCrest: 0.80, flareOut: 0.01 },
    { z: 0.68, halfWBottom: 0.87, halfWMid: 0.96, halfWBelt: 0.95, halfWCabin: 0.78, yBottom: 0.17, yMid: 0.47, yBelt: 0.83, yCrownCenter: 0.82, yFenderCrest: 0.83, flareOut: 0.03 },
    { z: 1.08, halfWBottom: 0.89, halfWMid: 1.01, halfWBelt: 0.99, halfWCabin: 0.80, yBottom: 0.17, yMid: 0.50, yBelt: 0.86, yCrownCenter: 0.85, yFenderCrest: 0.87, flareOut: 0.06 },
    { z: 1.42, halfWBottom: 0.89, halfWMid: 1.02, halfWBelt: 1.00, halfWCabin: 0.81, yBottom: 0.18, yMid: 0.52, yBelt: 0.88, yCrownCenter: 0.87, yFenderCrest: 0.89, flareOut: 0.07 },
    { z: 1.76, halfWBottom: 0.87, halfWMid: 0.99, halfWBelt: 0.97, halfWCabin: 0.79, yBottom: 0.19, yMid: 0.51, yBelt: 0.87, yCrownCenter: 0.87, yFenderCrest: 0.88, flareOut: 0.04 },
    { z: 2.04, halfWBottom: 0.82, halfWMid: 0.93, halfWBelt: 0.90, halfWCabin: 0.73, yBottom: 0.21, yMid: 0.49, yBelt: 0.83, yCrownCenter: 0.84, yFenderCrest: 0.84, flareOut: 0.01 },
    { z: 2.24, halfWBottom: 0.70, halfWMid: 0.80, halfWBelt: 0.78, halfWCabin: 0.62, yBottom: 0.24, yMid: 0.44, yBelt: 0.72, yCrownCenter: 0.73, yFenderCrest: 0.73, flareOut: 0.0 },
  ];

  const lod = new THREE.LOD();
  lod.name = 'GTS911_Body_LOD';
  bodyGroup.add(lod);

  const shellGeo = createLoftedBodyGeometry(stations, -axleZ, axleZ, wheelRadius + 0.085, chassisLength);

  // Sculpted fastback roof & C-pillar spine (teardrop 911 silhouette)
  const roofGeo = createLoftedCanopyGeometry([
    { z: -0.92, halfWBase: 0.74, halfWTop: 0.63, yBase: 0.75, yTop: 0.79 },
    { z: -0.34, halfWBase: 0.72, halfWTop: 0.56, yBase: 0.98, yTop: 1.21 },
    { z: 0.22, halfWBase: 0.74, halfWTop: 0.56, yBase: 1.01, yTop: 1.25 },
    { z: 0.76, halfWBase: 0.76, halfWTop: 0.54, yBase: 0.96, yTop: 1.15 },
    { z: 1.32, halfWBase: 0.78, halfWTop: 0.51, yBase: 0.89, yTop: 0.99 },
    { z: 1.88, halfWBase: 0.74, halfWTop: 0.46, yBase: 0.83, yTop: 0.86 },
  ]);

  const tintedCanopyMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    roughness: 0.05,
    metalness: 0.18,
    transparent: true,
    opacity: 0.36,
    clearcoat: 1.0,
    depthWrite: false,
  });

  // Painted Roof Crown Skin (leaves windshield, side windows & rear glass clear!)
  const roofCapGeo = createLoftedCanopyGeometry([
    { z: -0.38, halfWBase: 0.60, halfWTop: 0.54, yBase: 1.16, yTop: 1.215 },
    { z: 0.22, halfWBase: 0.61, halfWTop: 0.54, yBase: 1.19, yTop: 1.255 },
    { z: 0.76, halfWBase: 0.59, halfWTop: 0.52, yBase: 1.10, yTop: 1.155 },
    { z: 1.32, halfWBase: 0.58, halfWTop: 0.49, yBase: 0.96, yTop: 0.995 },
    { z: 1.86, halfWBase: 0.56, halfWTop: 0.44, yBase: 0.85, yTop: 0.87 },
  ]);

  const makeLodGroup = (highDetail: boolean): THREE.Group => {
    const g = new THREE.Group();
    const hullMesh = new THREE.Mesh(shellGeo, paintMat);
    hullMesh.castShadow = true;
    hullMesh.receiveShadow = true;
    g.add(hullMesh);

    const roofSkin = new THREE.Mesh(roofCapGeo, paintMat);
    roofSkin.castShadow = true;
    g.add(roofSkin);

    const canopyGlass = new THREE.Mesh(roofGeo, tintedCanopyMat);
    g.add(canopyGlass);

    if (highDetail) {
      // Sculpted C-pillars framing side quarter windows
      const cPillarGeo = createExtrudedProfile(
        [
          [0.45, 1.17],
          [1.15, 0.99],
          [1.82, 0.85],
          [1.46, 0.80],
          [0.42, 1.09],
        ],
        0.09,
        0.025,
        0.02,
        2,
      );
      const cpL = new THREE.Mesh(cPillarGeo, paintMat);
      cpL.position.x = -0.71;
      const cpR = new THREE.Mesh(cPillarGeo, paintMat);
      cpR.position.x = 0.71;
      g.add(cpL, cpR);

      // Black B-pillar window dividers
      const bPillarGeo = new THREE.BoxGeometry(0.03, 0.38, 0.08);
      for (const sx of [-0.67, 0.67]) {
        const bp = new THREE.Mesh(bPillarGeo, glossBlackMat);
        bp.position.set(sx, 0.99, 0.24);
        bp.rotation.z = sx < 0 ? -0.32 : 0.32;
        g.add(bp);
      }

      // Rear Turbo/GTS side air-intake scoops ahead of rear hips
      const scoopGeo = createExtrudedProfile(
        [
          [0.64, 0.45],
          [1.04, 0.46],
          [1.06, 0.76],
          [0.70, 0.73],
        ],
        0.09,
        0.02,
        0.015,
        2,
      );
      const scL = new THREE.Mesh(scoopGeo, glossBlackMat);
      scL.position.x = -0.985;
      const scR = new THREE.Mesh(scoopGeo, glossBlackMat);
      scR.position.x = 0.985;
      g.add(scL, scR);
    }

    return g;
  };

  lod.addLevel(makeLodGroup(true), 0);
  lod.addLevel(makeLodGroup(true), 15);
  lod.addLevel(makeLodGroup(false), 40);
  lod.addLevel(makeLodGroup(false), 100);

  // Dark inner wheel wells so tires sit cleanly in recessed arches
  addWheelWellLiners(bodyGroup, chassisWidth * 0.46, axleZ, wheelRadius, 0.3, darkTrimMat);

  // Porsche Crest Badge on sunken frunk nose
  const crestPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.075, 0.085),
    new THREE.MeshStandardMaterial({ map: pbr.crestTex, roughness: 0.25, metalness: 0.65 }),
  );
  crestPlane.position.set(0, 0.465, -2.14);
  crestPlane.rotation.x = -1.24;
  bodyGroup.add(crestPlane);

  // Sculpted Front 992.2 PDLS+ Oval Headlight Buckets nestled on raised fender slopes
  const bucketGeo = new THREE.CylinderGeometry(0.135, 0.145, 0.07, 24);
  bucketGeo.rotateX(Math.PI / 2);
  const lensDomeGeo = new THREE.SphereGeometry(0.125, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.42);
  lensDomeGeo.rotateX(Math.PI / 2);
  const drlDotGeo = new THREE.BoxGeometry(0.026, 0.016, 0.022);

  for (const sx of [-0.69, 0.69]) {
    const hlGroup = new THREE.Group();
    hlGroup.position.set(sx, 0.59, -1.94);
    hlGroup.rotation.x = -0.48;
    hlGroup.rotation.y = sx < 0 ? 0.16 : -0.16;
    hlGroup.scale.set(0.95, 1.18, 0.9);

    const innerHousing = new THREE.Mesh(bucketGeo, glossBlackMat);
    const projectorRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.082, 0.011, 10, 22),
      headlightLenses,
    );
    projectorRing.position.z = -0.025;
    const centerProjector = new THREE.Mesh(
      new THREE.CylinderGeometry(0.044, 0.044, 0.04, 16),
      chromeMat,
    );
    centerProjector.rotation.x = Math.PI / 2;
    centerProjector.position.z = -0.015;
    const glassCover = new THREE.Mesh(lensDomeGeo, glassMat);
    glassCover.position.z = -0.02;

    hlGroup.add(innerHousing, projectorRing, centerProjector, glassCover);

    for (const [dx, dy] of [
      [-0.052, 0.046],
      [0.052, 0.046],
      [-0.052, -0.046],
      [0.052, -0.046],
    ]) {
      const dot = new THREE.Mesh(drlDotGeo, drlMat);
      dot.position.set(dx, dy, -0.036);
      hlGroup.add(dot);
    }
    bodyGroup.add(hlGroup);
  }

  // Sculpted Front Splitter + Mesh Intake + 5-Slat Active Cooling Aero Flaps (Aero_Flaps_L / R)
  const splitterMesh = new THREE.Mesh(
    createExtrudedProfile(
      [
        [-2.29, 0.155],
        [-2.28, 0.195],
        [-1.96, 0.21],
        [-1.94, 0.16],
      ],
      chassisWidth - 0.14,
      0.04,
      0.04,
      2,
    ),
    glossBlackMat,
  );
  bodyGroup.add(splitterMesh);

  const frontIntakeMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.66, 0.19, 0.08),
    new THREE.MeshStandardMaterial({ map: pbr.grilleTex, roughness: 0.55, metalness: 0.4 }),
  );
  frontIntakeMesh.position.set(0, 0.295, -2.17);
  bodyGroup.add(frontIntakeMesh);

  const flapGeo = new THREE.BoxGeometry(0.022, 0.19, 0.085);
  for (let k = 0; k < 5; k++) {
    const fL = new THREE.Mesh(flapGeo, darkTrimMat);
    fL.name = `Aero_Flaps_L_${k}`;
    fL.position.set(-0.79 + k * 0.105, 0.295, -2.21);
    bodyGroup.add(fL);
    aeroFlapsLeft.push(fL);

    const fR = new THREE.Mesh(flapGeo, darkTrimMat);
    fR.name = `Aero_Flaps_R_${k}`;
    fR.position.set(0.37 + k * 0.105, 0.295, -2.21);
    bodyGroup.add(fR);
    aeroFlapsRight.push(fR);
  }

  // Contoured Flush Side Doors (Door_L, Door_R) + Handles + Teardrop Wing Mirrors
  const doorSkinGeo = createExtrudedProfile(
    [
      [0.0, -0.18],
      [1.14, -0.17],
      [1.16, 0.22],
      [0.02, 0.20],
    ],
    0.055,
    0.02,
    0.015,
    2,
  );
  const handleGeo = new THREE.BoxGeometry(0.035, 0.025, 0.16);

  const doorMeshL = new THREE.Mesh(doorSkinGeo, paintMat);
  const handleL = new THREE.Mesh(handleGeo, chromeMat);
  handleL.position.set(-0.022, 0.14, 0.88);
  doorLeftPivot.position.set(-0.925, 0.56, -0.58);
  doorLeftPivot.add(doorMeshL, handleL);

  const doorMeshR = new THREE.Mesh(doorSkinGeo, paintMat);
  const handleR = new THREE.Mesh(handleGeo, chromeMat);
  handleR.position.set(0.022, 0.14, 0.88);
  doorRightPivot.position.set(0.925, 0.56, -0.58);
  doorRightPivot.add(doorMeshR, handleR);
  bodyGroup.add(doorLeftPivot, doorRightPivot);

  // Teardrop Side Mirrors on aerodynamic stalks
  const mirrorCapGeo = new THREE.SphereGeometry(0.082, 16, 12);
  mirrorCapGeo.scale(1.25, 0.72, 1.55);
  const mirrorStalkGeo = new THREE.BoxGeometry(0.11, 0.035, 0.05);
  for (const sx of [-1, 1]) {
    const cap = new THREE.Mesh(mirrorCapGeo, paintMat);
    cap.position.set(sx * 0.99, 0.84, -0.52);
    cap.castShadow = true;
    const stalk = new THREE.Mesh(mirrorStalkGeo, glossBlackMat);
    stalk.position.set(sx * 0.90, 0.81, -0.53);
    stalk.rotation.z = sx * 0.25;
    bodyGroup.add(cap, stalk);
  }

  // Rear Decklid Engine Cooling Louvers (black vertical slats behind rear glass)
  const louverGeo = new THREE.BoxGeometry(0.018, 0.022, 0.36);
  for (let i = -5; i <= 5; i++) {
    const lv = new THREE.Mesh(louverGeo, glossBlackMat);
    lv.position.set(i * 0.072, 0.865, 1.72);
    lv.rotation.x = 0.14;
    bodyGroup.add(lv);
  }

  // Active Bi-Plane Rear Wing (Active_Wing bone — lifts & tilts at speed / airbrake)
  activeWing.position.set(0, 0.94, 2.02);
  const wingBlade = new THREE.Mesh(
    createExtrudedProfile(
      [
        [-0.14, 0.0],
        [0.17, 0.02],
        [0.15, 0.055],
        [-0.12, 0.035],
      ],
      chassisWidth - 0.30,
      0.025,
      0.02,
      2,
    ),
    paintMat,
  );
  wingBlade.position.set(0, 0.05, 0.02);
  wingBlade.rotation.x = -0.13;
  wingBlade.castShadow = true;
  const wingLip = new THREE.Mesh(
    new THREE.BoxGeometry(chassisWidth - 0.30, 0.022, 0.085),
    glossBlackMat,
  );
  wingLip.position.set(0, 0.088, 0.16);
  const strutGeo = new THREE.BoxGeometry(0.048, 0.16, 0.13);
  const strutL = new THREE.Mesh(strutGeo, glossBlackMat);
  strutL.position.set(-0.52, -0.04, -0.02);
  const strutR = new THREE.Mesh(strutGeo, glossBlackMat);
  strutR.position.set(0.52, -0.04, -0.02);
  activeWing.add(wingBlade, wingLip, strutL, strutR);
  bodyGroup.add(activeWing);

  // Full-Width 992.2 Rear LED Lightbar + Smoked Lens + Diffuser Fins + Quad Exhausts
  const lightbarHousing = new THREE.Mesh(
    new THREE.BoxGeometry(1.56, 0.088, 0.065),
    glossBlackMat,
  );
  lightbarHousing.position.set(0, 0.65, 2.21);
  brakeLights.map = pbr.tailBarTex;
  brakeLights.emissiveMap = pbr.tailBarTex;
  brakeLights.needsUpdate = true;

  const fullLedBar = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.044, 0.075), brakeLights);
  fullLedBar.position.set(0, 0.65, 2.22);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.17, 0.22), glossBlackMat);
  diffuser.position.set(0, 0.27, 2.16);
  const strakeGeo = new THREE.BoxGeometry(0.022, 0.14, 0.24);
  for (const fx of [-0.62, -0.22, 0.0, 0.22, 0.62]) {
    const strake = new THREE.Mesh(strakeGeo, darkTrimMat);
    strake.position.set(fx, 0.24, 2.17);
    bodyGroup.add(strake);
  }

  const exhaustGeo = new THREE.CylinderGeometry(0.05, 0.056, 0.16, 18);
  exhaustGeo.rotateX(Math.PI / 2);
  const tipInnerMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.9 });
  const tipHoleGeo = new THREE.CircleGeometry(0.042, 14);
  for (const ex of [-0.46, -0.32, 0.32, 0.46]) {
    const tip = new THREE.Mesh(exhaustGeo, chromeMat);
    tip.position.set(ex, 0.255, 2.24);
    const inner = new THREE.Mesh(tipHoleGeo, tipInnerMat);
    inner.position.set(ex, 0.255, 2.322);
    bodyGroup.add(tip, inner);
  }
  exhaustSocketL.position.set(-0.39, 0.255, 2.35);
  exhaustSocketR.position.set(0.39, 0.255, 2.35);
  bodyGroup.add(lightbarHousing, fullLedBar, diffuser, exhaustSocketL, exhaustSocketR);
}

export function createPlayerVehicle(
  custom: CarCustomization = DEFAULT_CAR_CUSTOMIZATION,
): PlayerVehicleRig {
  const root = new THREE.Group();
  root.name = 'Root';
  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'Chassis';
  root.add(bodyGroup);

  const pbr = getVehiclePbrMaps();

  const doorLeftPivot = new THREE.Group();
  doorLeftPivot.name = 'Door_L';
  const doorRightPivot = new THREE.Group();
  doorRightPivot.name = 'Door_R';
  const activeWing = new THREE.Group();
  activeWing.name = 'Active_Wing';
  const aeroFlapsLeft: THREE.Object3D[] = [];
  const aeroFlapsRight: THREE.Object3D[] = [];
  const exhaustSocketL = new THREE.Object3D();
  exhaustSocketL.name = 'Socket_Exhaust_L';
  const exhaustSocketR = new THREE.Object3D();
  exhaustSocketR.name = 'Socket_Exhaust_R';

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
      ? 2.02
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
  const axleZ = isBus ? 2.45 : isPickup ? 1.58 : isHatch ? 1.24 : 1.42;

  // Ground contact shadow
  const shadowGeo = new THREE.PlaneGeometry(chassisWidth + 0.6, chassisLength + 0.65);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getSharedShadowTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.78,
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
    metalness: isBus ? 0.28 : isSupercar ? 0.84 : 0.68,
    roughness: isBus ? 0.38 : isSupercar ? 0.15 : 0.22,
    clearcoat: isBus ? 0.45 : 1.0,
    clearcoatRoughness: isSupercar ? 0.045 : 0.09,
    normalMap: isBus ? null : pbr.paintNormal,
    normalScale: new THREE.Vector2(0.14, 0.14),
    roughnessMap: isBus ? null : pbr.paintRoughness,
    aoMap: isBus ? null : pbr.paintAo,
    aoMapIntensity: 0.28,
    envMapIntensity: isSupercar ? 1.45 : 1.18,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x16171a,
    roughness: 0.66,
    metalness: 0.22,
    normalMap: pbr.carbonNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughnessMap: pbr.carbonRoughness,
  });

  const glossBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0x09090b,
    roughness: 0.12,
    metalness: 0.46,
    clearcoat: 1.0,
    normalMap: pbr.carbonNormal,
    normalScale: new THREE.Vector2(0.2, 0.2),
    envMapIntensity: 1.25,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe4e4e7,
    roughness: 0.12,
    metalness: 0.96,
    envMapIntensity: 1.35,
  });

  const plateMat = new THREE.MeshStandardMaterial({
    map: getPlateTexture(isSupercar ? 'S GO 4313' : 'AA 2570 KA'),
    roughness: 0.35,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    roughness: 0.05,
    metalness: 0.14,
    transparent: true,
    opacity: 0.18,
    clearcoat: 1.0,
    depthWrite: false,
  });

  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xf8fafc,
    emissiveIntensity: 1.95,
    roughness: 0.08,
  });

  const headlightLenses = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xfffbeb,
    emissiveIntensity: 0.72,
    roughness: 0.08,
  });

  const brakeLights = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.45,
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
  const dashY = isBus ? 1.48 : isSupercar ? 0.69 : 0.77 + bodyLift * 0.4;

  if (isBus) {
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
    buildSculptedGts911(
      bodyGroup,
      paintMat,
      darkTrimMat,
      glossBlackMat,
      chromeMat,
      glassMat,
      drlMat,
      headlightLenses,
      brakeLights,
      doorLeftPivot,
      doorRightPivot,
      activeWing,
      aeroFlapsLeft,
      aeroFlapsRight,
      exhaustSocketL,
      exhaustSocketR,
      chassisWidth,
      chassisLength,
      axleZ,
      wheelRadius,
    );
  } else {
    // === LOFTED SCULPTED SEDAN / SPORT GT / SUV / HATCHBACK / POLICE / TAXI ===
    const hoodY = isSuv ? 0.88 : isSport ? 0.72 : 0.79;
    const beltY = isSuv ? 0.93 : isSport ? 0.77 : 0.84;
    const halfL = chassisLength * 0.5;
    const halfW = chassisWidth * 0.5;

    const stations: LoftStation[] = [
      { z: -halfL, halfWBottom: halfW * 0.74, halfWMid: halfW * 0.82, halfWBelt: halfW * 0.76, halfWCabin: halfW * 0.55, yBottom: 0.22 + bodyLift, yMid: 0.38 + bodyLift, yBelt: 0.5 + bodyLift, yCrownCenter: 0.51 + bodyLift, yFenderCrest: 0.52 + bodyLift, flareOut: 0 },
      { z: -halfL + 0.35, halfWBottom: halfW * 0.88, halfWMid: halfW * 0.94, halfWBelt: halfW * 0.91, halfWCabin: halfW * 0.72, yBottom: 0.21 + bodyLift, yMid: 0.48 + bodyLift, yBelt: hoodY + bodyLift * 0.7, yCrownCenter: hoodY + bodyLift * 0.72, yFenderCrest: hoodY + bodyLift * 0.71, flareOut: 0.02 },
      { z: -axleZ, halfWBottom: halfW * 0.9, halfWMid: halfW * 0.97, halfWBelt: halfW * 0.95, halfWCabin: halfW * 0.76, yBottom: 0.2 + bodyLift, yMid: 0.52 + bodyLift, yBelt: beltY + bodyLift * 0.65, yCrownCenter: beltY + 0.02 + bodyLift * 0.65, yFenderCrest: beltY + 0.01 + bodyLift * 0.65, flareOut: 0.03 },
      { z: -0.78, halfWBottom: halfW * 0.89, halfWMid: halfW * 0.96, halfWBelt: halfW * 0.95, halfWCabin: halfW * 0.78, yBottom: 0.2 + bodyLift, yMid: 0.52 + bodyLift, yBelt: beltY + 0.02 + bodyLift * 0.65, yCrownCenter: beltY + 0.04 + bodyLift * 0.65, yFenderCrest: beltY + 0.03 + bodyLift * 0.65, flareOut: 0.01 },
      { z: 0.1, halfWBottom: halfW * 0.89, halfWMid: halfW * 0.96, halfWBelt: halfW * 0.95, halfWCabin: halfW * 0.78, yBottom: 0.2 + bodyLift, yMid: 0.52 + bodyLift, yBelt: beltY + 0.03 + bodyLift * 0.65, yCrownCenter: beltY + 0.05 + bodyLift * 0.65, yFenderCrest: beltY + 0.04 + bodyLift * 0.65, flareOut: 0 },
      { z: axleZ, halfWBottom: halfW * 0.9, halfWMid: halfW * 0.98, halfWBelt: halfW * 0.96, halfWCabin: halfW * 0.77, yBottom: 0.21 + bodyLift, yMid: 0.54 + bodyLift, yBelt: beltY + 0.05 + bodyLift * 0.65, yCrownCenter: beltY + 0.06 + bodyLift * 0.65, yFenderCrest: beltY + 0.05 + bodyLift * 0.65, flareOut: 0.035 },
      { z: halfL - 0.22, halfWBottom: halfW * 0.86, halfWMid: halfW * 0.93, halfWBelt: halfW * 0.91, halfWCabin: halfW * 0.71, yBottom: 0.23 + bodyLift, yMid: 0.52 + bodyLift, yBelt: beltY + 0.03 + bodyLift * 0.65, yCrownCenter: beltY + 0.04 + bodyLift * 0.65, yFenderCrest: beltY + 0.03 + bodyLift * 0.65, flareOut: 0.01 },
      { z: halfL, halfWBottom: halfW * 0.74, halfWMid: halfW * 0.81, halfWBelt: halfW * 0.78, halfWCabin: halfW * 0.6, yBottom: 0.25 + bodyLift, yMid: 0.48 + bodyLift, yBelt: 0.72 + bodyLift * 0.65, yCrownCenter: 0.73 + bodyLift * 0.65, yFenderCrest: 0.72 + bodyLift * 0.65, flareOut: 0 },
    ];

    const lowerHull = new THREE.Mesh(
      createLoftedBodyGeometry(stations, -axleZ, axleZ, wheelRadius + 0.08, chassisLength),
      paintMat,
    );
    lowerHull.castShadow = true;
    lowerHull.receiveShadow = true;
    bodyGroup.add(lowerHull);

    addWheelWellLiners(bodyGroup, halfW * 0.92, axleZ, wheelRadius, 0.26, darkTrimMat);

    // Roof cap & rear pillar slope
    const roofLen = isHatch || isSuv ? 2.15 : isSport ? 1.52 : 1.72;
    const roofZ = isHatch || isSuv ? 0.45 : 0.16;
    const roof = new THREE.Mesh(
      createExtrudedProfile(
        [
          [-roofLen * 0.5, roofHeight - 0.05],
          [0, roofHeight + 0.025],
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
        new THREE.BoxGeometry(chassisWidth + 0.01, 0.16, chassisLength * 0.68),
        new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35 }),
      );
      blueStripe.position.set(0, 0.56 + bodyLift, 0.1);
      const yellowStripe = new THREE.Mesh(
        new THREE.BoxGeometry(chassisWidth + 0.015, 0.07, chassisLength * 0.62),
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
        new THREE.BoxGeometry(chassisWidth + 0.01, 0.12, chassisLength * 0.58),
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

    const grille = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 0.2, 0.06),
      new THREE.MeshStandardMaterial({ map: pbr.grilleTex, roughness: 0.45, metalness: 0.6 }),
    );
    grille.position.set(0, 0.48 + bodyLift, -chassisLength * 0.5 - 0.01);
    bodyGroup.add(grille);
  }

  // Windshield, A-pillars, and rear pillars for non-bus, non-911 vehicles
  if (!isBus) {
    const pillarBaseY = isSupercar ? 0.76 : 0.78 + bodyLift;
    const aPillarH = Math.max(0.42, roofHeight - pillarBaseY + 0.08);
    const aPillarGeo = new THREE.BoxGeometry(0.055, aPillarH, 0.065);
    const aPillarL = new THREE.Mesh(aPillarGeo, darkTrimMat);
    aPillarL.position.set(-(chassisWidth * 0.345), (roofHeight + pillarBaseY) * 0.5, -0.68);
    aPillarL.rotation.x = isSupercar ? 0.76 : 0.56;
    aPillarL.rotation.z = -0.16;
    const aPillarR = new THREE.Mesh(aPillarGeo, darkTrimMat);
    aPillarR.position.set(chassisWidth * 0.345, (roofHeight + pillarBaseY) * 0.5, -0.68);
    aPillarR.rotation.x = isSupercar ? 0.76 : 0.56;
    aPillarR.rotation.z = 0.16;
    bodyGroup.add(aPillarL, aPillarR);

    if (!isSupercar) {
      const cPillarZ = isHatch || isSuv ? chassisLength * 0.41 : isPickup ? 0.58 : 1.14;
      const cPillarGeo = new THREE.BoxGeometry(0.09, aPillarH * 0.92, 0.14);
      const cPillarL = new THREE.Mesh(cPillarGeo, paintMat);
      cPillarL.position.set(-(chassisWidth * 0.36), (roofHeight + pillarBaseY) * 0.5, cPillarZ);
      cPillarL.rotation.x = isHatch || isSuv || isPickup ? -0.3 : -0.58;
      const cPillarR = new THREE.Mesh(cPillarGeo, paintMat);
      cPillarR.position.set(chassisWidth * 0.36, (roofHeight + pillarBaseY) * 0.5, cPillarZ);
      cPillarR.rotation.x = isHatch || isSuv || isPickup ? -0.3 : -0.58;
      bodyGroup.add(cPillarL, cPillarR);

      const windshield = new THREE.Mesh(new THREE.PlaneGeometry(chassisWidth - 0.48, 0.78), glassMat);
      windshield.position.set(0, 1.04 + bodyLift * 0.5, -0.72);
      windshield.rotation.x = -0.96;
      bodyGroup.add(windshield);
    }
  }

  // Plates & Mirrors
  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.03), plateMat);
  frontPlate.position.set(
    0,
    isSupercar ? 0.33 : 0.38 + bodyLift * 0.7,
    isSupercar ? -2.23 : -chassisLength * 0.5 - 0.02,
  );
  const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.03), plateMat);
  rearPlate.position.set(
    0,
    isSupercar ? 0.44 : 0.44 + bodyLift * 0.7,
    chassisLength * 0.5 + 0.01,
  );
  bodyGroup.add(frontPlate, rearPlate);

  const interiorMirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.04), darkTrimMat);
  interiorMirror.position.set(0, roofHeight - 0.11, isBus ? -3.65 : -0.42);
  bodyGroup.add(interiorMirror);

  if (!isSupercar) {
    const mirrorCapGeo = new THREE.SphereGeometry(0.078, 12, 10);
    mirrorCapGeo.scale(1.2, 0.72, 1.5);
    const leftMirror = new THREE.Mesh(mirrorCapGeo, paintMat);
    leftMirror.position.set(
      -(chassisWidth * 0.5),
      isBus ? 1.55 : 0.89 + bodyLift,
      isBus ? -3.65 : -0.6,
    );
    const rightMirror = new THREE.Mesh(mirrorCapGeo, paintMat);
    rightMirror.position.set(
      chassisWidth * 0.5,
      isBus ? 1.55 : 0.89 + bodyLift,
      isBus ? -3.65 : -0.6,
    );
    bodyGroup.add(leftMirror, rightMirror);
  }

  // Cockpit Dashboard, Sport Seats, PCM & GT Sport Steering Wheel
  const { steeringWheel, dashLeftArrow, dashRightArrow } = buildInteriorCockpit(
    bodyGroup,
    isBus,
    isSupercar,
    isSport,
    bodyLift,
    dashZ,
    wheelZ,
    dashY,
    darkTrimMat,
    chromeMat,
  );

  // Lights & Exhaust Sockets for non-911 vehicles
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

    exhaustSocketL.position.set(-0.45, 0.25 + bodyLift, chassisLength * 0.5 + 0.06);
    exhaustSocketR.position.set(0.45, 0.25 + bodyLift, chassisLength * 0.5 + 0.06);
    bodyGroup.add(exhaustSocketL, exhaustSocketR);

    if (!isBus) {
      const doorGeo = new THREE.BoxGeometry(0.05, 0.45, 1.05);
      const dL = new THREE.Mesh(doorGeo, paintMat);
      dL.position.set(0, 0, 0.52);
      doorLeftPivot.position.set(-(chassisWidth * 0.46), 0.56 + bodyLift, -0.58);
      doorLeftPivot.add(dL);
      const dR = new THREE.Mesh(doorGeo, paintMat);
      dR.position.set(0, 0, 0.52);
      doorRightPivot.position.set(chassisWidth * 0.46, 0.56 + bodyLift, -0.58);
      doorRightPivot.add(dR);
      bodyGroup.add(doorLeftPivot, doorRightPivot);
    }
  }

  const blGeo = new THREE.BoxGeometry(0.11, 0.065, 0.075);
  const blFL = new THREE.Mesh(blGeo, leftBlinkerMat);
  blFL.position.set(-(chassisWidth * 0.41), 0.44 + bodyLift, -chassisLength * 0.47);
  const blRL = new THREE.Mesh(blGeo, leftBlinkerMat);
  blRL.position.set(-(chassisWidth * 0.39), 0.6 + bodyLift, chassisLength * 0.475);
  const blFR = new THREE.Mesh(blGeo, rightBlinkerMat);
  blFR.position.set(chassisWidth * 0.41, 0.44 + bodyLift, -chassisLength * 0.47);
  const blRR = new THREE.Mesh(blGeo, rightBlinkerMat);
  blRR.position.set(chassisWidth * 0.39, 0.6 + bodyLift, chassisLength * 0.475);
  bodyGroup.add(blFL, blRL, blFR, blRR);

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
  } = createCarHeadlightRig(bodyGroup, chassisWidth, chassisLength, bodyLift);

  // 6. Wheels & Non-Spinning Caliper Carriers + 4 Ground VFX Sockets
  const wheelWidth = isSupercar || isSport || isBus || wheelStyle === 'offroad' ? 0.28 : 0.23;
  const axleX = isSupercar ? 0.84 : chassisWidth * 0.46;
  const caliperCol = isSupercar ? 0xeab308 : isSport ? 0xef4444 : 0x64748b;

  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.name = 'Front_Steer_L';
  frontLeftPivot.position.set(-axleX, wheelRadius, -axleZ);
  const flPair = createStyledWheel(wheelRadius, wheelWidth, wheelStyle, caliperCol, true, true);
  flPair.wheelGroup.name = 'Wheel_FL';
  flPair.caliperGroup.name = 'Caliper_FL';
  frontLeftPivot.add(flPair.wheelGroup, flPair.caliperGroup);
  root.add(frontLeftPivot);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.name = 'Front_Steer_R';
  frontRightPivot.position.set(axleX, wheelRadius, -axleZ);
  const frPair = createStyledWheel(wheelRadius, wheelWidth, wheelStyle, caliperCol, true, false);
  frPair.wheelGroup.name = 'Wheel_FR';
  frPair.caliperGroup.name = 'Caliper_FR';
  frontRightPivot.add(frPair.wheelGroup, frPair.caliperGroup);
  root.add(frontRightPivot);

  const rearLeftCarrier = new THREE.Group();
  rearLeftCarrier.position.set(-axleX - (isSupercar ? 0.025 : 0), wheelRadius, axleZ);
  const rlPair = createStyledWheel(
    wheelRadius,
    isSupercar ? wheelWidth + 0.04 : wheelWidth,
    wheelStyle,
    caliperCol,
    true,
    true,
  );
  rlPair.wheelGroup.name = 'Wheel_RL';
  rlPair.caliperGroup.name = 'Caliper_RL';
  rearLeftCarrier.add(rlPair.wheelGroup, rlPair.caliperGroup);
  root.add(rearLeftCarrier);

  const rearRightCarrier = new THREE.Group();
  rearRightCarrier.position.set(axleX + (isSupercar ? 0.025 : 0), wheelRadius, axleZ);
  const rrPair = createStyledWheel(
    wheelRadius,
    isSupercar ? wheelWidth + 0.04 : wheelWidth,
    wheelStyle,
    caliperCol,
    true,
    false,
  );
  rrPair.wheelGroup.name = 'Wheel_RR';
  rrPair.caliperGroup.name = 'Caliper_RR';
  rearRightCarrier.add(rrPair.wheelGroup, rrPair.caliperGroup);
  root.add(rearRightCarrier);

  const wheelSocketFL = new THREE.Object3D();
  wheelSocketFL.name = 'Socket_Wheel_FL';
  wheelSocketFL.position.set(-axleX, 0.04, -axleZ);
  const wheelSocketFR = new THREE.Object3D();
  wheelSocketFR.name = 'Socket_Wheel_FR';
  wheelSocketFR.position.set(axleX, 0.04, -axleZ);
  const wheelSocketRL = new THREE.Object3D();
  wheelSocketRL.name = 'Socket_Wheel_RL';
  wheelSocketRL.position.set(-axleX, 0.04, axleZ);
  const wheelSocketRR = new THREE.Object3D();
  wheelSocketRR.name = 'Socket_Wheel_RR';
  wheelSocketRR.position.set(axleX, 0.04, axleZ);
  root.add(wheelSocketFL, wheelSocketFR, wheelSocketRL, wheelSocketRR);

  return {
    root,
    bodyGroup,
    steeringWheel,
    frontLeftPivot,
    frontRightPivot,
    wheels: [flPair.wheelGroup, frPair.wheelGroup, rlPair.wheelGroup, rrPair.wheelGroup],
    calipers: [flPair.caliperGroup, frPair.caliperGroup, rlPair.caliperGroup, rrPair.caliperGroup],
    doorLeftPivot,
    doorRightPivot,
    activeWing,
    aeroFlapsLeft,
    aeroFlapsRight,
    exhaustSocketL,
    exhaustSocketR,
    wheelSockets: [wheelSocketFL, wheelSocketFR, wheelSocketRL, wheelSocketRR],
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
    wheelRadius,
    chassisLength,
    chassisWidth,
    cockpitEyeY: isBus ? 1.92 : isSupercar ? 1.07 : 1.18 + bodyLift * 0.65,
    cockpitFwdZ: isBus ? 2.75 : 0.06,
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
  const pbr = getVehiclePbrMaps();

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
    metalness: isHeavy ? 0.25 : isSupercar ? 0.8 : 0.66,
    roughness: isHeavy ? 0.42 : isSupercar ? 0.16 : 0.24,
    clearcoat: isHeavy ? 0.35 : 1.0,
    clearcoatRoughness: 0.09,
    envMapIntensity: isSupercar ? 1.35 : 1.12,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.72,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe4e4e7,
    roughness: 0.14,
    metalness: 0.94,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.05,
    metalness: 0.72,
    clearcoat: 1.0,
    envMapIntensity: 1.35,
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
        ? 1.98
        : 1.88;

  const wheelR =
    kind === 'bus'
      ? 0.45
      : kind === 'suv' || kind === 'van' || kind === 'pickup'
        ? 0.37
        : isSupercar
          ? 0.355
          : 0.33;
  const axleZ = isSupercar ? 1.42 : length * 0.32;
  const axleX = isSupercar ? 0.83 : width * 0.46;

  const shadowGeo = new THREE.PlaneGeometry(width + 0.5, length + 0.55);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowPlane = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: getSharedShadowTexture(),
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
    // Lofted Porsche 911 Turbo S / GTS traffic coupe
    const stations: LoftStation[] = [
      { z: -2.24, halfWBottom: 0.66, halfWMid: 0.72, halfWBelt: 0.64, halfWCabin: 0.44, yBottom: 0.19, yMid: 0.28, yBelt: 0.36, yCrownCenter: 0.35, yFenderCrest: 0.38, flareOut: 0 },
      { z: -1.94, halfWBottom: 0.85, halfWMid: 0.94, halfWBelt: 0.91, halfWCabin: 0.7, yBottom: 0.18, yMid: 0.4, yBelt: 0.58, yCrownCenter: 0.53, yFenderCrest: 0.66, flareOut: 0.04 },
      { z: -1.42, halfWBottom: 0.86, halfWMid: 0.98, halfWBelt: 0.96, halfWCabin: 0.75, yBottom: 0.18, yMid: 0.47, yBelt: 0.7, yCrownCenter: 0.65, yFenderCrest: 0.75, flareOut: 0.05 },
      { z: -0.82, halfWBottom: 0.85, halfWMid: 0.94, halfWBelt: 0.93, halfWCabin: 0.75, yBottom: 0.18, yMid: 0.46, yBelt: 0.77, yCrownCenter: 0.77, yFenderCrest: 0.78, flareOut: 0.01 },
      { z: 0.2, halfWBottom: 0.85, halfWMid: 0.93, halfWBelt: 0.92, halfWCabin: 0.77, yBottom: 0.18, yMid: 0.46, yBelt: 0.8, yCrownCenter: 0.8, yFenderCrest: 0.8, flareOut: 0.01 },
      { z: 1.42, halfWBottom: 0.89, halfWMid: 1.01, halfWBelt: 0.99, halfWCabin: 0.8, yBottom: 0.18, yMid: 0.52, yBelt: 0.87, yCrownCenter: 0.86, yFenderCrest: 0.88, flareOut: 0.06 },
      { z: 2.22, halfWBottom: 0.7, halfWMid: 0.8, halfWBelt: 0.78, halfWCabin: 0.62, yBottom: 0.24, yMid: 0.44, yBelt: 0.72, yCrownCenter: 0.73, yFenderCrest: 0.73, flareOut: 0 },
    ];
    const hull = new THREE.Mesh(
      createLoftedBodyGeometry(stations, -axleZ, axleZ, wheelR + 0.08, length),
      paintMat,
    );
    hull.castShadow = true;
    hull.receiveShadow = true;
    root.add(hull);
    addWheelWellLiners(root, axleX * 0.96, axleZ, wheelR, 0.26, trimMat);

    const canopy = new THREE.Mesh(
      createLoftedCanopyGeometry([
        { z: -0.9, halfWBase: 0.72, halfWTop: 0.61, yBase: 0.75, yTop: 0.79 },
        { z: -0.34, halfWBase: 0.71, halfWTop: 0.55, yBase: 0.98, yTop: 1.2 },
        { z: 0.22, halfWBase: 0.72, halfWTop: 0.55, yBase: 1.01, yTop: 1.24 },
        { z: 0.85, halfWBase: 0.75, halfWTop: 0.53, yBase: 0.95, yTop: 1.12 },
        { z: 1.85, halfWBase: 0.72, halfWTop: 0.45, yBase: 0.83, yTop: 0.86 },
      ]),
      glassMat,
    );
    root.add(canopy);

    const wing = new THREE.Mesh(new THREE.BoxGeometry(width - 0.3, 0.045, 0.22), paintMat);
    wing.position.set(0, 0.98, 2.02);
    wing.rotation.x = -0.13;
    const ledBar = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.04, 0.06), brakeMat);
    ledBar.position.set(0, 0.65, 2.22);
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(width - 0.2, 0.055, 0.36), trimMat);
    splitter.position.set(0, 0.18, -2.06);
    root.add(wing, ledBar, splitter);
  } else {
    // Lofted Sedan / SUV / Hatchback / Police / Taxi / Van
    const halfL = length * 0.5;
    const halfW = width * 0.5;
    const beltY = kind === 'van' ? 1.02 : kind === 'suv' ? 0.94 : 0.83;
    const hoodY = kind === 'van' ? 0.94 : kind === 'suv' ? 0.88 : 0.77;

    const stations: LoftStation[] = [
      { z: -halfL, halfWBottom: halfW * 0.76, halfWMid: halfW * 0.84, halfWBelt: halfW * 0.78, halfWCabin: halfW * 0.58, yBottom: 0.24, yMid: 0.42, yBelt: 0.54, yCrownCenter: 0.55, yFenderCrest: 0.54, flareOut: 0 },
      { z: -halfL + 0.34, halfWBottom: halfW * 0.88, halfWMid: halfW * 0.94, halfWBelt: halfW * 0.92, halfWCabin: halfW * 0.74, yBottom: 0.23, yMid: 0.5, yBelt: hoodY, yCrownCenter: hoodY + 0.02, yFenderCrest: hoodY + 0.01, flareOut: 0.02 },
      { z: -axleZ, halfWBottom: halfW * 0.9, halfWMid: halfW * 0.97, halfWBelt: halfW * 0.95, halfWCabin: halfW * 0.76, yBottom: 0.22, yMid: 0.53, yBelt: beltY, yCrownCenter: beltY + 0.02, yFenderCrest: beltY + 0.01, flareOut: 0.03 },
      { z: 0.1, halfWBottom: halfW * 0.9, halfWMid: halfW * 0.96, halfWBelt: halfW * 0.95, halfWCabin: halfW * 0.78, yBottom: 0.22, yMid: 0.53, yBelt: beltY + 0.03, yCrownCenter: beltY + 0.04, yFenderCrest: beltY + 0.03, flareOut: 0 },
      { z: axleZ, halfWBottom: halfW * 0.9, halfWMid: halfW * 0.98, halfWBelt: halfW * 0.96, halfWCabin: halfW * 0.77, yBottom: 0.23, yMid: 0.55, yBelt: beltY + 0.04, yCrownCenter: beltY + 0.05, yFenderCrest: beltY + 0.04, flareOut: 0.03 },
      { z: halfL, halfWBottom: halfW * 0.76, halfWMid: halfW * 0.84, halfWBelt: halfW * 0.8, halfWCabin: halfW * 0.62, yBottom: 0.26, yMid: 0.5, yBelt: 0.74, yCrownCenter: 0.75, yFenderCrest: 0.74, flareOut: 0 },
    ];

    const body = new THREE.Mesh(
      createLoftedBodyGeometry(stations, -axleZ, axleZ, wheelR + 0.075, length),
      paintMat,
    );
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);
    addWheelWellLiners(root, axleX * 0.96, axleZ, wheelR, 0.25, trimMat);

    const roofTopY = kind === 'van' ? 1.88 : kind === 'suv' ? 1.56 : 1.39;
    const canopyZ0 = kind === 'van' ? -1.45 : -0.92;
    const canopyZ1 = kind === 'van' ? halfL - 0.14 : kind === 'suv' || kind === 'hatchback' ? halfL - 0.25 : 1.38;
    const canopy = new THREE.Mesh(
      createLoftedCanopyGeometry([
        { z: canopyZ0, halfWBase: halfW * 0.78, halfWTop: halfW * 0.66, yBase: beltY, yTop: beltY + 0.05 },
        { z: canopyZ0 + 0.55, halfWBase: halfW * 0.76, halfWTop: halfW * 0.6, yBase: roofTopY - 0.22, yTop: roofTopY },
        { z: canopyZ1 - 0.45, halfWBase: halfW * 0.76, halfWTop: halfW * 0.6, yBase: roofTopY - 0.22, yTop: roofTopY },
        { z: canopyZ1, halfWBase: halfW * 0.78, halfWTop: halfW * 0.64, yBase: beltY + 0.02, yTop: beltY + 0.08 },
      ]),
      glassMat,
    );
    root.add(canopy);

    const roofSkin = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.62, 0.06, Math.max(0.8, canopyZ1 - canopyZ0 - 0.95)),
      paintMat,
    );
    roofSkin.position.set(0, roofTopY - 0.01, (canopyZ0 + canopyZ1) * 0.5);
    root.add(roofSkin);

    // Side B-pillars and C-pillars for clean side silhouette on traffic vehicles
    const pillarH = Math.max(0.32, roofTopY - beltY);
    const bPillarGeo = new THREE.BoxGeometry(0.04, pillarH, 0.09);
    for (const sx of [-halfW * 0.69, halfW * 0.69]) {
      const bp = new THREE.Mesh(bPillarGeo, trimMat);
      bp.position.set(sx, (beltY + roofTopY) * 0.5, (canopyZ0 + canopyZ1) * 0.48);
      bp.rotation.z = sx < 0 ? -0.22 : 0.22;
      root.add(bp);
    }
    const cPillarGeo = new THREE.BoxGeometry(0.06, pillarH * 1.05, 0.18);
    for (const sx of [-halfW * 0.69, halfW * 0.69]) {
      const cp = new THREE.Mesh(cPillarGeo, paintMat);
      cp.position.set(sx, (beltY + roofTopY) * 0.5, canopyZ1 - 0.24);
      cp.rotation.x = kind === 'van' || kind === 'suv' || kind === 'hatchback' ? -0.26 : -0.52;
      cp.rotation.z = sx < 0 ? -0.2 : 0.2;
      root.add(cp);
    }

    const grille = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.18, 0.06),
      new THREE.MeshStandardMaterial({ map: pbr.grilleTex, roughness: 0.45, metalness: 0.6 }),
    );
    grille.position.set(0, 0.5, -length * 0.5 - 0.01);
    root.add(grille);

    const mirrorGeo = new THREE.SphereGeometry(0.072, 10, 8);
    mirrorGeo.scale(1.2, 0.72, 1.5);
    const mL = new THREE.Mesh(mirrorGeo, paintMat);
    mL.position.set(-(width * 0.5), 0.88, -0.52);
    const mR = new THREE.Mesh(mirrorGeo, paintMat);
    mR.position.set(width * 0.5, 0.88, -0.52);
    root.add(mL, mR);

    if (kind === 'police') {
      const blueStripe = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.01, 0.16, length * 0.68),
        new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35 }),
      );
      blueStripe.position.set(0, 0.56, 0.1);
      root.add(blueStripe);

      const yellowStripe = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.015, 0.07, length * 0.62),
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
        new THREE.BoxGeometry(width + 0.01, 0.12, length * 0.56),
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
      taxiTopper.position.set(0, 1.48, 0.05);
      root.add(taxiTopper);
    }
  }

  const fPlate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.03), plateMat);
  fPlate.position.set(0, 0.35, -length * 0.5 - 0.01);
  const rPlate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.03), plateMat);
  rPlate.position.set(0, 0.42, length * 0.5 + 0.01);
  root.add(fPlate, rPlate);

  const hlGeo = isSupercar
    ? new THREE.CylinderGeometry(0.115, 0.115, 0.06, 18)
    : new THREE.BoxGeometry(0.3, 0.11, 0.06);
  if (isSupercar) hlGeo.rotateX(Math.PI / 2);
  const hlL = new THREE.Mesh(hlGeo, headlightMat);
  hlL.position.set(-width * 0.34, 0.58, -length * 0.5 + (isSupercar ? 0.28 : -0.01));
  if (isSupercar) hlL.rotation.x = -0.45;
  const hlR = new THREE.Mesh(hlGeo, headlightMat);
  hlR.position.set(width * 0.34, 0.58, -length * 0.5 + (isSupercar ? 0.28 : -0.01));
  if (isSupercar) hlR.rotation.x = -0.45;
  root.add(hlL, hlR);

  if (!isSupercar) {
    const blGeo = new THREE.BoxGeometry(0.34, 0.11, 0.06);
    const blL = new THREE.Mesh(blGeo, brakeMat);
    blL.position.set(-width * 0.33, 0.58, length * 0.5 + 0.01);
    const blR = new THREE.Mesh(blGeo, brakeMat);
    blR.position.set(width * 0.33, 0.58, length * 0.5 + 0.01);
    root.add(blL, blR);
  }

  const wStyle: WheelStyleType = isSupercar
    ? 'sport'
    : kind === 'pickup'
      ? 'offroad'
      : 'classic';
  const caliperC = isSupercar ? 0xeab308 : 0x64748b;

  const wFL = createStyledWheel(wheelR, 0.24, wStyle, caliperC, false, true).wheelGroup;
  wFL.position.set(-axleX, wheelR, -axleZ);
  const wFR = createStyledWheel(wheelR, 0.24, wStyle, caliperC, false, false).wheelGroup;
  wFR.position.set(axleX, wheelR, -axleZ);
  const wRL = createStyledWheel(wheelR, 0.24, wStyle, caliperC, false, true).wheelGroup;
  wRL.position.set(-axleX, wheelR, axleZ);
  const wRR = createStyledWheel(wheelR, 0.24, wStyle, caliperC, false, false).wheelGroup;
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

const raceNumberCache = new Map<string, THREE.CanvasTexture>();
function getRaceNumberTexture(raceNumber: string): THREE.CanvasTexture {
  const cached = raceNumberCache.get(raceNumber);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.arc(64, 64, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.fillStyle = '#09090b';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(raceNumber, 64, 68);
  const tex = markShared(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  raceNumberCache.set(raceNumber, tex);
  return tex;
}

export function createRaceSportsCar(opts: {
  bodyColor: number;
  stripeColor: number;
  caliperColor: number;
  raceNumber: string;
}): TrafficVehicleRig {
  const root = new THREE.Group();
  const pbr = getVehiclePbrMaps();

  const length = 4.56;
  const width = 2.02;
  const wheelR = 0.36;
  const axleZ = 1.42;
  const axleX = 0.855;

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: opts.bodyColor,
    metalness: 0.78,
    roughness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.45,
  });

  const stripeMat = new THREE.MeshPhysicalMaterial({
    color: opts.stripeColor,
    metalness: 0.45,
    roughness: 0.2,
    clearcoat: 0.9,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    normalMap: pbr.carbonNormal,
    roughnessMap: pbr.carbonRoughness,
    roughness: 0.42,
    metalness: 0.25,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe4e4e7,
    roughness: 0.14,
    metalness: 0.95,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x090d16,
    roughness: 0.04,
    metalness: 0.78,
    clearcoat: 1.0,
    envMapIntensity: 1.4,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xf0f9ff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 1.25,
  });

  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.55,
  });

  // Ground contact shadow
  const shadowGeo = new THREE.PlaneGeometry(width + 0.55, length + 0.65);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowPlane = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({
      map: getSharedShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    }),
  );
  shadowPlane.position.y = 0.02;
  root.add(shadowPlane);

  // Widebody GT3 Sculpted Coupe Hull
  const stations: LoftStation[] = [
    { z: -2.28, halfWBottom: 0.68, halfWMid: 0.74, halfWBelt: 0.66, halfWCabin: 0.45, yBottom: 0.16, yMid: 0.26, yBelt: 0.35, yCrownCenter: 0.34, yFenderCrest: 0.38, flareOut: 0 },
    { z: -1.96, halfWBottom: 0.88, halfWMid: 0.97, halfWBelt: 0.93, halfWCabin: 0.72, yBottom: 0.16, yMid: 0.39, yBelt: 0.57, yCrownCenter: 0.52, yFenderCrest: 0.65, flareOut: 0.05 },
    { z: -1.42, halfWBottom: 0.89, halfWMid: 1.01, halfWBelt: 0.99, halfWCabin: 0.76, yBottom: 0.16, yMid: 0.46, yBelt: 0.69, yCrownCenter: 0.64, yFenderCrest: 0.74, flareOut: 0.06 },
    { z: -0.82, halfWBottom: 0.88, halfWMid: 0.97, halfWBelt: 0.95, halfWCabin: 0.76, yBottom: 0.16, yMid: 0.45, yBelt: 0.76, yCrownCenter: 0.76, yFenderCrest: 0.77, flareOut: 0.02 },
    { z: 0.22, halfWBottom: 0.88, halfWMid: 0.96, halfWBelt: 0.95, halfWCabin: 0.78, yBottom: 0.16, yMid: 0.45, yBelt: 0.79, yCrownCenter: 0.79, yFenderCrest: 0.79, flareOut: 0.02 },
    { z: 1.42, halfWBottom: 0.92, halfWMid: 1.04, halfWBelt: 1.02, halfWCabin: 0.82, yBottom: 0.16, yMid: 0.51, yBelt: 0.86, yCrownCenter: 0.85, yFenderCrest: 0.87, flareOut: 0.07 },
    { z: 2.26, halfWBottom: 0.72, halfWMid: 0.83, halfWBelt: 0.8, halfWCabin: 0.64, yBottom: 0.22, yMid: 0.43, yBelt: 0.71, yCrownCenter: 0.72, yFenderCrest: 0.72, flareOut: 0 },
  ];
  const hull = new THREE.Mesh(
    createLoftedBodyGeometry(stations, -axleZ, axleZ, wheelR + 0.08, length),
    paintMat,
  );
  hull.castShadow = true;
  hull.receiveShadow = true;
  root.add(hull);
  addWheelWellLiners(root, axleX * 0.96, axleZ, wheelR, 0.28, carbonMat);

  // Tinted aero glass canopy + painted roof panel
  const canopy = new THREE.Mesh(
    createLoftedCanopyGeometry([
      { z: -0.92, halfWBase: 0.74, halfWTop: 0.62, yBase: 0.74, yTop: 0.78 },
      { z: -0.34, halfWBase: 0.72, halfWTop: 0.55, yBase: 0.97, yTop: 1.18 },
      { z: 0.22, halfWBase: 0.73, halfWTop: 0.55, yBase: 1.0, yTop: 1.22 },
      { z: 0.86, halfWBase: 0.76, halfWTop: 0.53, yBase: 0.94, yTop: 1.1 },
      { z: 1.88, halfWBase: 0.73, halfWTop: 0.45, yBase: 0.82, yTop: 0.85 },
    ]),
    glassMat,
  );
  root.add(canopy);

  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.04, 0.86), paintMat);
  roofCap.position.set(0, 1.22, 0.05);
  root.add(roofCap);

  // Twin GT Racing Stripes (hood + roof + rear deck)
  for (const sx of [-0.14, 0.14]) {
    const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 1.22), stripeMat);
    hoodStripe.position.set(sx, 0.63, -1.52);
    hoodStripe.rotation.x = 0.24;
    const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.92), stripeMat);
    roofStripe.position.set(sx, 1.242, 0.05);
    const deckStripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.72), stripeMat);
    deckStripe.position.set(sx, 0.85, 1.62);
    deckStripe.rotation.x = -0.18;
    root.add(hoodStripe, roofStripe, deckStripe);
  }

  // Carbon Front Splitter + Dive Planes (Canards)
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(width - 0.1, 0.045, 0.42), carbonMat);
  splitter.position.set(0, 0.155, -2.14);
  root.add(splitter);
  for (const side of [-1, 1]) {
    const canard = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.025, 0.24), carbonMat);
    canard.position.set(side * (width * 0.47), 0.28, -2.02);
    canard.rotation.z = side * -0.28;
    const sideSkirt = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.055, 2.3), carbonMat);
    sideSkirt.position.set(side * 0.94, 0.16, 0.0);
    const mirrorCap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), stripeMat);
    mirrorCap.scale.set(1.2, 0.65, 1.5);
    mirrorCap.position.set(side * 0.96, 0.84, -0.58);
    root.add(canard, sideSkirt, mirrorCap);
  }

  // Sculpted Pedestal GT Rear Wing + Uprights + Endplates
  const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(width - 0.14, 0.048, 0.28), carbonMat);
  wingBlade.position.set(0, 1.12, 2.08);
  wingBlade.rotation.x = -0.14;
  root.add(wingBlade);

  const wingTrim = new THREE.Mesh(new THREE.BoxGeometry(width - 0.16, 0.016, 0.06), stripeMat);
  wingTrim.position.set(0, 1.148, 2.18);
  wingTrim.rotation.x = -0.14;
  root.add(wingTrim);

  for (const side of [-1, 1]) {
    const upright = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.34, 0.15), carbonMat);
    upright.position.set(side * 0.42, 0.95, 2.04);
    upright.rotation.x = 0.2;
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.38), paintMat);
    endplate.position.set(side * ((width - 0.14) * 0.5), 1.1, 2.08);
    root.add(upright, endplate);
  }

  // Rear Carbon Diffuser + Quad Chrome Exhausts + Full-Width LED Tailbar + F1 Rain Light
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.16, 0.24), carbonMat);
  diffuser.position.set(0, 0.24, 2.2);
  root.add(diffuser);
  for (const fx of [-0.45, -0.15, 0.15, 0.45]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.15, 0.28), carbonMat);
    fin.position.set(fx, 0.23, 2.21);
    root.add(fin);
  }
  const exhaustGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.14, 14);
  exhaustGeo.rotateX(Math.PI / 2);
  for (const ex of [-0.62, -0.5, 0.5, 0.62]) {
    const pipe = new THREE.Mesh(exhaustGeo, chromeMat);
    pipe.position.set(ex, 0.25, 2.26);
    root.add(pipe);
  }

  const ledBar = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.048, 0.06), brakeMat);
  ledBar.position.set(0, 0.65, 2.25);
  const f1RainLight = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.04), brakeMat);
  f1RainLight.position.set(0, 0.25, 2.31);
  root.add(ledBar, f1RainLight);

  // LED Sport Headlights
  const hlGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.06, 18);
  hlGeo.rotateX(Math.PI / 2);
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(hlGeo, headlightMat);
    hl.position.set(side * width * 0.34, 0.57, -length * 0.5 + 0.3);
    hl.rotation.x = -0.45;
    root.add(hl);
  }

  // Racing Number Roundels on both doors & hood
  const numMat = new THREE.MeshBasicMaterial({
    map: getRaceNumberTexture(opts.raceNumber),
    transparent: true,
  });
  const doorNumGeo = new THREE.PlaneGeometry(0.46, 0.46);
  const doorNumL = new THREE.Mesh(doorNumGeo, numMat);
  doorNumL.rotation.y = -Math.PI / 2;
  doorNumL.position.set(-0.985, 0.55, 0.15);
  const doorNumR = new THREE.Mesh(doorNumGeo, numMat);
  doorNumR.rotation.y = Math.PI / 2;
  doorNumR.position.set(0.985, 0.55, 0.15);
  const hoodNum = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.44), numMat);
  hoodNum.rotation.x = -Math.PI / 2 + 0.24;
  hoodNum.position.set(0, 0.675, -1.42);
  root.add(doorNumL, doorNumR, hoodNum);

  // 10-Spoke Sport Alloy Wheels + Painted Calipers
  const wheelW = 0.28;
  const fl = createStyledWheel(wheelR, wheelW, 'sport', opts.caliperColor, true, true);
  fl.wheelGroup.position.set(-axleX, wheelR, -axleZ);
  fl.caliperGroup.position.set(-axleX, wheelR, -axleZ);
  const fr = createStyledWheel(wheelR, wheelW, 'sport', opts.caliperColor, true, false);
  fr.wheelGroup.position.set(axleX, wheelR, -axleZ);
  fr.caliperGroup.position.set(axleX, wheelR, -axleZ);
  const rl = createStyledWheel(wheelR, wheelW + 0.04, 'sport', opts.caliperColor, true, true);
  rl.wheelGroup.position.set(-axleX - 0.02, wheelR, axleZ);
  rl.caliperGroup.position.set(-axleX - 0.02, wheelR, axleZ);
  const rr = createStyledWheel(wheelR, wheelW + 0.04, 'sport', opts.caliperColor, true, false);
  rr.wheelGroup.position.set(axleX + 0.02, wheelR, axleZ);
  rr.caliperGroup.position.set(axleX + 0.02, wheelR, axleZ);
  root.add(
    fl.wheelGroup,
    fl.caliperGroup,
    fr.wheelGroup,
    fr.caliperGroup,
    rl.wheelGroup,
    rl.caliperGroup,
    rr.wheelGroup,
    rr.caliperGroup,
  );

  return {
    root,
    wheels: [fl.wheelGroup, fr.wheelGroup, rl.wheelGroup, rr.wheelGroup],
    brakeMat,
    headlightMat,
    length,
    width,
  };
}

